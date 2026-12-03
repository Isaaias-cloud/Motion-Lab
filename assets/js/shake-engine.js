import { CONFIG } from './config.js';
import { finite } from './geometry.js';

export class ShakeEngine {
  constructor(options = {}) {
    this.params = { threshold: CONFIG.shakeThresholdMps2, minMs: CONFIG.shakeWindowMinMs, maxMs: CONFIG.shakeWindowMaxMs, lockoutMs: CONFIG.shakeLockoutMs, ...options };
    this.state = 'IDLE';
    this.direction = 0;
    this.startedAt = null;
    this.unlockAt = 0;
    this.reason = 'Listo';
  }

  reset() {
    this.state = 'IDLE'; this.direction = 0; this.startedAt = null; this.unlockAt = 0; this.reason = 'Reiniciado';
  }

  update({ verticalAcceleration, quality = 'good' } = {}, now = performance.now()) {
    if (!finite(verticalAcceleration) || quality === 'insufficient') {
      this.reason = 'Calidad insuficiente para sacudida';
      return { code: null, busy: this.state !== 'IDLE', reason: this.reason, source: 'shake' };
    }
    const value = verticalAcceleration;
    if (this.state === 'LOCKED') {
      if (now < this.unlockAt) return { code: null, busy: true, reason: 'Bloqueo entre sacudidas', source: 'shake' };
      if (Math.abs(value) < this.params.threshold * 0.35) {
        this.state = 'IDLE'; this.reason = 'Neutral posterior a sacudida';
      } else return { code: null, busy: true, reason: 'Se requiere retorno a neutral', source: 'shake' };
    }
    if (this.state === 'IDLE') {
      if (Math.abs(value) >= this.params.threshold) {
        this.state = 'PULSE'; this.direction = value > 0 ? 1 : -1; this.startedAt = now;
        this.reason = this.direction > 0 ? 'Aceleración ascendente iniciada' : 'Aceleración descendente iniciada';
        return { code: null, busy: true, reason: this.reason, source: 'shake' };
      }
      return { code: null, busy: false, reason: this.reason, source: 'shake' };
    }
    const elapsed = now - this.startedAt;
    if (elapsed > this.params.maxMs) {
      this.reset();
      return { code: null, busy: false, reason: 'Ventana de sacudida vencida', source: 'shake' };
    }
    const braking = value * this.direction <= 0 || Math.abs(value) < this.params.threshold * 0.35;
    if (elapsed >= this.params.minMs && braking) {
      const code = this.direction > 0 ? 12 : 13;
      this.state = 'LOCKED'; this.unlockAt = now + this.params.lockoutMs;
      this.reason = code === 12 ? 'Sacudida ascendente reconocida' : 'Sacudida descendente reconocida';
      return { code, name: code === 12 ? 'MIRAR_ARRIBA' : 'MIRAR_ABAJO', busy: true, stable: true, reason: this.reason, source: 'shake' };
    }
    return { code: null, busy: true, reason: 'Fase de frenado pendiente', source: 'shake' };
  }
}
