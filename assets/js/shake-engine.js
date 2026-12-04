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
  const dynamicMagnitude = finite(input.dynamicMagnitude)
    ? input.dynamicMagnitude
    : finite(input.magnitude)
      ? input.magnitude
      : finite(verticalAcceleration) ? Math.hypot(verticalAcceleration, horizontalMagnitude) : null;
  return {
    verticalAcceleration,
    horizontalX,
    horizontalZ,
    horizontalMagnitude,
    dynamicMagnitude,
    quality: input.quality ?? 'good',
    gravityCompensated: Boolean(input.gravityCompensated || input.source === 'acceleration'),
  };
}

export class ShakeEngine {
  constructor(options = {}) {
    const { wallClock = () => new Date().toISOString(), ...params } = options;
    this.params = {
      threshold: CONFIG.shakeThresholdMps2,
      rearmFactor: 0.35,
      minMs: CONFIG.shakeWindowMinMs,
      maxMs: CONFIG.shakeWindowMaxMs,
      lockoutMs: CONFIG.shakeLockoutMs,
      ...params,
    };
    this.wallClock = wallClock;
    this.state = 'IDLE';
    this.startedAt = null;
    this.unlockAt = 0;
    this.peakMagnitude = 0;
    this.reason = 'Listo';
    this.activeDiagnostic = null;
    this.lastDiagnostic = null;
  }

  reset(reason = 'Reiniciado') {
    if (this.activeDiagnostic) this.finishDiagnostic('RECHAZADA', reason, null, this.activeDiagnostic.lastAt ?? performance.now());
    this.state = 'IDLE';
    this.startedAt = null;
    this.unlockAt = 0;
    this.peakMagnitude = 0;
    this.reason = reason;
  }

  beginDiagnostic(values, now) {
    this.activeDiagnostic = { peakMagnitude: values.dynamicMagnitude, startedAt: now, lastAt: now, thresholdMps2: this.params.threshold };
  }

  observeDiagnostic(values, now) {
    if (!this.activeDiagnostic) return;
    this.activeDiagnostic.peakMagnitude = Math.max(this.activeDiagnostic.peakMagnitude, values.dynamicMagnitude);
    this.activeDiagnostic.lastAt = now;
  }

  finishDiagnostic(result, reason, code, now) {
    if (!this.activeDiagnostic) return;
    const diagnostic = this.activeDiagnostic;
    this.lastDiagnostic = {
      peakMagnitude: diagnostic.peakMagnitude,
      durationMs: Math.max(0, now - diagnostic.startedAt),
      thresholdMps2: diagnostic.thresholdMps2,
      result,
      reason,
      command: code === 5 ? 'ACTIVAR_RUIDO' : null,
      recognizedAt: this.wallClock(),
    };
    this.activeDiagnostic = null;
  }

  recordRejectedDiagnostic(values, reason, now) {
    this.lastDiagnostic = {
      peakMagnitude: values.dynamicMagnitude,
      durationMs: 0,
      thresholdMps2: this.params.threshold,
      result: 'RECHAZADA',
      reason,
      command: null,
      recognizedAt: this.wallClock(),
      at: now,
    };
  }

  diagnosticSnapshot() {
    if (!this.activeDiagnostic) return this.lastDiagnostic;
    return {
      peakMagnitude: this.activeDiagnostic.peakMagnitude,
      durationMs: Math.max(0, (this.activeDiagnostic.lastAt ?? this.activeDiagnostic.startedAt) - this.activeDiagnostic.startedAt),
      thresholdMps2: this.activeDiagnostic.thresholdMps2,
      result: 'EN CURSO',
      reason: this.reason,
      command: null,
      recognizedAt: null,
    };
  }

  result({ code = null, busy = this.state !== 'IDLE', reason = this.reason, candidateName = 'SACUDIDA', lockoutMs = 0, values }) {
    return {
      code,
      name: code === 5 ? 'ACTIVAR_RUIDO' : candidateName,
      busy,
      reason,
      candidateName,
      direction: null,
      lockoutMs,
      dynamicMagnitude: values?.dynamicMagnitude ?? null,
      verticalAcceleration: values?.verticalAcceleration ?? null,
      horizontalAcceleration: values?.horizontalMagnitude ?? 0,
      diagnostic: this.diagnosticSnapshot(),
      source: 'shake',
    };
  }

  update(input = {}, now = performance.now()) {
    const values = kinematics(input);
    const { threshold, rearmFactor } = this.params;
    const rearmThreshold = threshold * rearmFactor;
    if (!finite(values.dynamicMagnitude) || values.quality === 'insufficient' || (values.quality === 'estimated' && !values.gravityCompensated)) {
      this.reason = 'Calidad insuficiente para sacudida';
      return this.result({ busy: this.state !== 'IDLE', reason: this.reason, values });
    }

    const lockoutRemaining = Math.max(0, this.unlockAt - now);
    if (this.state === 'LOCKED') {
      if (lockoutRemaining > 0) {
        this.reason = 'Bloqueo entre sacudidas';
        return this.result({ busy: true, reason: this.reason, lockoutMs: lockoutRemaining, values });
      }
      if (values.dynamicMagnitude < rearmThreshold) {
        this.reset('Neutral posterior a sacudida');
        return this.result({ busy: false, reason: this.reason, values });
      }
      this.reason = 'Se requiere retorno a neutral';
      return this.result({ busy: true, reason: this.reason, values });
    }

    if (this.state === 'IDLE') {
      if (values.dynamicMagnitude >= threshold) {
        this.state = 'PULSE';
        this.startedAt = now;
        this.peakMagnitude = values.dynamicMagnitude;
        this.reason = 'Sacudida iniciada; espera recuperación';
        this.beginDiagnostic(values, now);
        return this.result({ busy: true, reason: this.reason, values });
      }
      this.reason = 'Listo';
      return this.result({ busy: false, reason: this.reason, values });
    }

    const elapsed = now - this.startedAt;
    this.observeDiagnostic(values, now);
    this.peakMagnitude = Math.max(this.peakMagnitude, values.dynamicMagnitude);
    if (elapsed > this.params.maxMs) {
      this.finishDiagnostic('RECHAZADA', 'Ventana de sacudida vencida', null, now);
      this.reset('Ventana de sacudida vencida');
      return this.result({ busy: false, reason: this.reason, values });
    }
    if (elapsed >= this.params.minMs && values.dynamicMagnitude < rearmThreshold) {
      this.state = 'LOCKED';
      this.unlockAt = now + this.params.lockoutMs;
      this.reason = 'Sacudida reconocida';
      this.finishDiagnostic('CONFIRMADA', this.reason, 5, now);
      return this.result({ code: 5, busy: true, reason: this.reason, lockoutMs: this.params.lockoutMs, values });
    }
    this.reason = 'Recuperación de sacudida pendiente';
    return this.result({ busy: true, reason: this.reason, values });
  }
}
