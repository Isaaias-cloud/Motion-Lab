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
    this.params = {
      threshold: CONFIG.shakeThresholdMps2,
      horizontalThreshold: CONFIG.shakeHorizontalThresholdMps2 ?? CONFIG.shakeThresholdMps2,
      minMs: CONFIG.shakeWindowMinMs,
      maxMs: CONFIG.shakeWindowMaxMs,
      lockoutMs: CONFIG.shakeLockoutMs,
      ...options,
    };
    this.state = 'IDLE';
    this.mode = null;
    this.direction = 0;
    this.horizontalDirection = null;
    this.startedAt = null;
    this.unlockAt = 0;
    this.reason = 'Listo';
  }

  reset(reason = 'Reiniciado') {
    this.state = 'IDLE'; this.mode = null; this.direction = 0; this.horizontalDirection = null;
    this.startedAt = null; this.unlockAt = 0; this.reason = reason;
  }

  result({ code = null, busy = this.state !== 'IDLE', reason = this.reason, candidateName = 'SACUDIDA', direction = null, lockoutMs = 0, values }) {
    const names = { 5: 'ACTIVAR_RUIDO', 12: 'MIRAR_ARRIBA', 13: 'MIRAR_ABAJO' };
    return {
      code, name: names[code] ?? candidateName, busy, reason, candidateName, direction, lockoutMs,
      verticalAcceleration: values?.verticalAcceleration ?? null,
      horizontalAcceleration: values?.horizontalMagnitude ?? 0,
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
        return this.result({ busy: false, reason: this.reason, candidateName: 'SACUDIDA AMBIGUA', values });
      }
      if (verticalActive) {
        this.state = 'PULSE'; this.mode = 'vertical'; this.direction = values.verticalAcceleration > 0 ? 1 : -1; this.startedAt = now;
        this.reason = this.direction > 0 ? 'Aceleración ascendente iniciada' : 'Aceleración descendente iniciada';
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
      this.reset('Ventana de sacudida vencida');
      return this.result({ busy: false, reason: this.reason, candidateName, values });
    }

    if (this.mode === 'vertical') {
      if (horizontalActive && verticalMagnitude >= threshold * 0.35) {
        this.reset('Sacudida ambigua rechazada');
        return this.result({ busy: false, reason: this.reason, candidateName: 'SACUDIDA AMBIGUA', values });
      }
      const braking = values.verticalAcceleration * this.direction <= 0 || verticalMagnitude < threshold * 0.35;
      if (elapsed >= this.params.minMs && braking) {
        const code = this.direction > 0 ? 12 : 13;
        this.state = 'LOCKED'; this.unlockAt = now + this.params.lockoutMs;
        this.reason = code === 12 ? 'Sacudida ascendente reconocida' : 'Sacudida descendente reconocida';
        return this.result({ code, busy: true, reason: this.reason, candidateName: 'SACUDIDA VERTICAL', direction: this.direction > 0 ? 'ascendente' : 'descendente', lockoutMs: this.params.lockoutMs, values });
      }
      this.reason = 'Fase de frenado vertical pendiente';
      return this.result({ busy: true, reason: this.reason, candidateName: 'SACUDIDA VERTICAL', direction: this.direction > 0 ? 'ascendente' : 'descendente', values });
    }

    if (verticalActive) {
      this.reset('Sacudida ambigua rechazada');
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
