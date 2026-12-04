import { CONFIG } from './config.js';
import { finite } from './geometry.js';

function kinematics(input = {}) {
  const verticalAcceleration = finite(input.verticalAcceleration)
    ? input.verticalAcceleration
    : finite(input.value) ? input.value : null;
  const horizontalX = finite(input.horizontalX) ? input.horizontalX : finite(input.x) ? input.x : null;
  const horizontalZ = finite(input.horizontalZ) ? input.horizontalZ : finite(input.z) ? input.z : null;
  const horizontalMagnitude = finite(input.horizontalMagnitude)
    ? input.horizontalMagnitude
    : finite(horizontalX) && finite(horizontalZ) ? Math.hypot(horizontalX, horizontalZ) : 0;
  return { verticalAcceleration, horizontalX, horizontalZ, horizontalMagnitude, quality: input.quality ?? 'good' };
}

export class ShakeEngine {
  constructor(options = {}) {
    const { wallClock = () => new Date().toISOString(), ...params } = options;
    this.params = {
      threshold: CONFIG.shakeThresholdMps2,
      horizontalThreshold: CONFIG.shakeHorizontalThresholdMps2 ?? CONFIG.shakeThresholdMps2,
      minMs: CONFIG.shakeWindowMinMs,
      maxMs: CONFIG.shakeWindowMaxMs,
      lockoutMs: CONFIG.shakeLockoutMs,
      ...params,
    };
    this.wallClock = wallClock;
    this.state = 'IDLE';
    this.mode = null;
    this.direction = 0;
    this.horizontalDirection = null;
    this.startedAt = null;
    this.unlockAt = 0;
    this.reason = 'Listo';
    this.activeDiagnostic = null;
    this.lastDiagnostic = null;
  }

  reset(reason = 'Reiniciado') {
    if (this.activeDiagnostic) this.finishDiagnostic('RECHAZADA', reason, null, this.activeDiagnostic.lastAt ?? performance.now());
    this.state = 'IDLE'; this.mode = null; this.direction = 0; this.horizontalDirection = null;
    this.startedAt = null; this.unlockAt = 0; this.reason = reason;
  }

  beginDiagnostic(values, now, direction) {
    this.activeDiagnostic = {
      verticalPositiveMax: Math.max(0, values.verticalAcceleration),
      verticalNegativeMin: Math.min(0, values.verticalAcceleration),
      startedAt: now,
      lastAt: now,
      direction,
      thresholdMps2: this.params.threshold,
    };
  }

  observeDiagnostic(values, now) {
    if (!this.activeDiagnostic) return;
    this.activeDiagnostic.verticalPositiveMax = Math.max(this.activeDiagnostic.verticalPositiveMax, values.verticalAcceleration);
    this.activeDiagnostic.verticalNegativeMin = Math.min(this.activeDiagnostic.verticalNegativeMin, values.verticalAcceleration);
    this.activeDiagnostic.lastAt = now;
  }

  finishDiagnostic(result, reason, code, now) {
    if (!this.activeDiagnostic) return;
    const diagnostic = this.activeDiagnostic;
    this.lastDiagnostic = {
      verticalPositiveMax: diagnostic.verticalPositiveMax,
      verticalNegativeMin: diagnostic.verticalNegativeMin,
      durationMs: Math.max(0, now - diagnostic.startedAt),
      thresholdMps2: diagnostic.thresholdMps2,
      direction: diagnostic.direction,
      result,
      reason,
      command: code === 12 ? 'MIRAR_ARRIBA' : code === 13 ? 'MIRAR_ABAJO' : null,
      recognizedAt: this.wallClock(),
    };
    this.activeDiagnostic = null;
  }

  recordRejectedDiagnostic(values, reason, now, direction = 'ambigua') {
    this.lastDiagnostic = {
      verticalPositiveMax: Math.max(0, values.verticalAcceleration),
      verticalNegativeMin: Math.min(0, values.verticalAcceleration),
      durationMs: 0,
      thresholdMps2: this.params.threshold,
      direction,
      result: 'RECHAZADA',
      reason,
      command: null,
      recognizedAt: this.wallClock(),
    };
  }

  diagnosticSnapshot() {
    if (!this.activeDiagnostic) return this.lastDiagnostic;
    return {
      verticalPositiveMax: this.activeDiagnostic.verticalPositiveMax,
      verticalNegativeMin: this.activeDiagnostic.verticalNegativeMin,
      durationMs: Math.max(0, (this.activeDiagnostic.lastAt ?? this.activeDiagnostic.startedAt) - this.activeDiagnostic.startedAt),
      thresholdMps2: this.activeDiagnostic.thresholdMps2,
      direction: this.activeDiagnostic.direction,
      result: 'EN CURSO',
      reason: this.reason,
      command: null,
      recognizedAt: null,
    };
  }

  result({ code = null, busy = this.state !== 'IDLE', reason = this.reason, candidateName = 'SACUDIDA', direction = null, lockoutMs = 0, values }) {
    const names = { 5: 'ACTIVAR_RUIDO', 12: 'MIRAR_ARRIBA', 13: 'MIRAR_ABAJO' };
    return {
      code, name: names[code] ?? candidateName, busy, reason, candidateName, direction, lockoutMs,
      verticalAcceleration: values?.verticalAcceleration ?? null,
      horizontalAcceleration: values?.horizontalMagnitude ?? 0,
      diagnostic: this.diagnosticSnapshot(),
      source: 'shake',
    };
  }

  update(input = {}, now = performance.now()) {
    const values = kinematics(input);
    const { threshold, horizontalThreshold } = this.params;
    if (!finite(values.verticalAcceleration) || values.quality === 'insufficient') {
      this.reason = 'Calidad insuficiente para sacudida';
      return this.result({ busy: this.state !== 'IDLE', values });
    }

    const verticalMagnitude = Math.abs(values.verticalAcceleration);
    const horizontalActive = values.horizontalMagnitude >= horizontalThreshold;
    const verticalActive = verticalMagnitude >= threshold;
    const lockoutRemaining = Math.max(0, this.unlockAt - now);

    if (this.state === 'LOCKED') {
      if (lockoutRemaining > 0) {
        this.reason = 'Bloqueo entre sacudidas';
        return this.result({ busy: true, reason: this.reason, candidateName: this.mode === 'horizontal' ? 'SACUDIDA HORIZONTAL' : 'SACUDIDA VERTICAL', lockoutMs: lockoutRemaining, values });
      }
      if (verticalMagnitude < threshold * 0.35 && values.horizontalMagnitude < horizontalThreshold * 0.35) {
        this.reset('Neutral posterior a sacudida');
        return this.result({ busy: false, reason: this.reason, candidateName: 'SACUDIDA', values });
      } else {
        this.reason = 'Se requiere retorno a neutral';
        return this.result({ busy: true, reason: this.reason, candidateName: this.mode === 'horizontal' ? 'SACUDIDA HORIZONTAL' : 'SACUDIDA VERTICAL', values });
      }
    }

    if (this.state === 'IDLE') {
      if (verticalActive && horizontalActive) {
        this.reason = 'Sacudida ambigua: aceleración vertical y horizontal simultánea';
        this.recordRejectedDiagnostic(values, this.reason, now);
        return this.result({ busy: false, reason: this.reason, candidateName: 'SACUDIDA AMBIGUA', values });
      }
      if (verticalActive) {
        this.state = 'PULSE'; this.mode = 'vertical'; this.direction = values.verticalAcceleration > 0 ? 1 : -1; this.startedAt = now;
        this.reason = this.direction > 0 ? 'Aceleración ascendente iniciada' : 'Aceleración descendente iniciada';
        this.beginDiagnostic(values, now, this.direction > 0 ? 'ascendente' : 'descendente');
        return this.result({ busy: true, reason: this.reason, candidateName: 'SACUDIDA VERTICAL', direction: this.direction > 0 ? 'ascendente' : 'descendente', values });
      }
      if (horizontalActive) {
        if (!finite(values.horizontalX) || !finite(values.horizontalZ) || values.horizontalMagnitude <= 0) {
          this.reason = 'Dirección horizontal insuficiente';
          return this.result({ busy: false, reason: this.reason, candidateName: 'SACUDIDA HORIZONTAL', values });
        }
        this.state = 'PULSE'; this.mode = 'horizontal'; this.horizontalDirection = { x: values.horizontalX / values.horizontalMagnitude, z: values.horizontalZ / values.horizontalMagnitude }; this.startedAt = now;
        this.reason = 'Sacudida horizontal iniciada; requiere dirección opuesta';
        return this.result({ busy: true, reason: this.reason, candidateName: 'SACUDIDA HORIZONTAL', direction: 'horizontal', values });
      }
      this.reason = 'Listo';
      return this.result({ busy: false, reason: this.reason, candidateName: 'SACUDIDA', values });
    }

    const elapsed = now - this.startedAt;
    if (elapsed > this.params.maxMs) {
      const candidateName = this.mode === 'horizontal' ? 'SACUDIDA HORIZONTAL' : 'SACUDIDA VERTICAL';
      if (this.mode === 'vertical') this.finishDiagnostic('RECHAZADA', 'Ventana de sacudida vencida', null, now);
      this.reset('Ventana de sacudida vencida');
      return this.result({ busy: false, reason: this.reason, candidateName, values });
    }

    if (this.mode === 'vertical') {
      this.observeDiagnostic(values, now);
      if (horizontalActive && verticalMagnitude >= threshold * 0.35) {
        this.finishDiagnostic('RECHAZADA', 'Sacudida ambigua rechazada', null, now);
        this.reset('Sacudida ambigua rechazada');
        return this.result({ busy: false, reason: this.reason, candidateName: 'SACUDIDA AMBIGUA', values });
      }
      const braking = values.verticalAcceleration * this.direction <= 0 || verticalMagnitude < threshold * 0.35;
      if (elapsed >= this.params.minMs && braking) {
        const code = this.direction > 0 ? 12 : 13;
        this.state = 'LOCKED'; this.unlockAt = now + this.params.lockoutMs;
        this.reason = code === 12 ? 'Sacudida ascendente reconocida' : 'Sacudida descendente reconocida';
        this.finishDiagnostic('CONFIRMADA', this.reason, code, now);
        return this.result({ code, busy: true, reason: this.reason, candidateName: 'SACUDIDA VERTICAL', direction: this.direction > 0 ? 'ascendente' : 'descendente', lockoutMs: this.params.lockoutMs, values });
      }
      this.reason = 'Fase de frenado vertical pendiente';
      return this.result({ busy: true, reason: this.reason, candidateName: 'SACUDIDA VERTICAL', direction: this.direction > 0 ? 'ascendente' : 'descendente', values });
    }

    if (verticalActive) {
      this.reset('Sacudida ambigua rechazada');
      this.recordRejectedDiagnostic(values, this.reason, now);
      return this.result({ busy: false, reason: this.reason, candidateName: 'SACUDIDA AMBIGUA', values });
    }
    const dot = finite(values.horizontalX) && finite(values.horizontalZ) && this.horizontalDirection
      ? values.horizontalX * this.horizontalDirection.x + values.horizontalZ * this.horizontalDirection.z
      : 0;
    const reversed = values.horizontalMagnitude >= horizontalThreshold * 0.5 && dot <= -horizontalThreshold * 0.35;
    if (elapsed >= this.params.minMs && reversed) {
      this.state = 'LOCKED'; this.unlockAt = now + this.params.lockoutMs;
      this.reason = 'Sacudida horizontal reconocida';
      return this.result({ code: 5, busy: true, reason: this.reason, candidateName: 'SACUDIDA HORIZONTAL', direction: 'horizontal alternada', lockoutMs: this.params.lockoutMs, values });
    }
    this.reason = 'Fase horizontal pendiente: requiere aceleración opuesta';
    return this.result({ busy: true, reason: this.reason, candidateName: 'SACUDIDA HORIZONTAL', direction: 'horizontal', values });
  }
}
