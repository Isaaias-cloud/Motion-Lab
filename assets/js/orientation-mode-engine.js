import { CONFIG } from './config.js';
import { finite } from './geometry.js';

export const ORIENTATION_MODES = Object.freeze({
  VERTICAL: 'VERTICAL',
  TRANSITION: 'TRANSICION',
  HORIZONTAL: 'HORIZONTAL',
  INVALID: 'ORIENTACION_NO_VALIDA',
});

function validSample(sample) {
  return Boolean(sample)
    && finite(sample.beta) && finite(sample.gamma)
    && finite(sample.screenAngle);
}

export class OrientationModeEngine {
  constructor(options = {}) {
    this.params = {
      verticalAlphaMin: -20,
      verticalAlphaMax: 20,
      horizontalAlphaMin: 70,
      horizontalAlphaMax: 110,
      hysteresisDegrees: CONFIG.hysteresisDegrees,
      stableMs: CONFIG.gestureStableMs,
      neutralTiltDegrees: CONFIG.tiltDeadZoneDegrees,
      horizontalGammaNeutralMin: -40,
      horizontalGammaNeutralMax: -25,
      ...options,
    };
    this.verticalReference = null;
    this.horizontalReference = null;
    this.mode = ORIENTATION_MODES.VERTICAL;
    this.state = ORIENTATION_MODES.INVALID;
    this.candidate = null;
    this.candidateSince = null;
    this.ready = false;
    this.neutralSince = null;
    this.reason = 'Calibración vertical pendiente';
  }

  reset() {
    this.verticalReference = null;
    this.horizontalReference = null;
    this.mode = ORIENTATION_MODES.VERTICAL;
    this.state = ORIENTATION_MODES.INVALID;
    this.candidate = null;
    this.candidateSince = null;
    this.ready = false;
    this.neutralSince = null;
    this.reason = 'Calibración vertical pendiente';
  }

  setVerticalReference(reference) {
    this.verticalReference = reference ? { ...reference } : null;
    this.horizontalReference = null;
    this.mode = ORIENTATION_MODES.VERTICAL;
    this.state = this.verticalReference ? ORIENTATION_MODES.VERTICAL : ORIENTATION_MODES.INVALID;
    this.candidate = null;
    this.candidateSince = null;
    this.ready = Boolean(this.verticalReference);
    this.neutralSince = null;
    this.reason = this.verticalReference ? 'Modo vertical calibrado' : 'Calibración vertical pendiente';
  }

  targetForAlpha(alpha) {
    const p = this.params;
    if (!finite(alpha)) {
      if (this.mode === ORIENTATION_MODES.VERTICAL) return ORIENTATION_MODES.VERTICAL;
      if (this.mode === ORIENTATION_MODES.HORIZONTAL && this.horizontalReference) return ORIENTATION_MODES.HORIZONTAL;
      return null;
    }
    const horizontal = alpha >= p.horizontalAlphaMin && alpha <= p.horizontalAlphaMax;
    const horizontalWithHysteresis = alpha >= p.horizontalAlphaMin - p.hysteresisDegrees
      && alpha <= p.horizontalAlphaMax + p.hysteresisDegrees;
    const vertical = alpha >= p.verticalAlphaMin && alpha <= p.verticalAlphaMax;
    const verticalWithHysteresis = alpha >= p.verticalAlphaMin - p.hysteresisDegrees
      && alpha <= p.verticalAlphaMax + p.hysteresisDegrees;
    if (this.mode === ORIENTATION_MODES.VERTICAL) {
      if (horizontal) return ORIENTATION_MODES.HORIZONTAL;
      if (alpha > p.horizontalAlphaMax) return null;
      return ORIENTATION_MODES.VERTICAL;
    }
    if (this.mode === ORIENTATION_MODES.HORIZONTAL) {
      if (vertical) return ORIENTATION_MODES.VERTICAL;
      if (horizontalWithHysteresis) return ORIENTATION_MODES.HORIZONTAL;
      return null;
    }
    if (horizontal) return ORIENTATION_MODES.HORIZONTAL;
    if (vertical) return ORIENTATION_MODES.VERTICAL;
    if (verticalWithHysteresis && Math.abs(alpha) <= p.verticalAlphaMax + p.hysteresisDegrees) return ORIENTATION_MODES.VERTICAL;
    return null;
  }

  horizontalRelative(sample) {
    if (!this.horizontalReference) return null;
    return {
      alpha: finite(sample.alpha) && finite(this.horizontalReference.alpha) ? sample.alpha - this.horizontalReference.alpha : null,
      beta: sample.beta - this.horizontalReference.beta,
      gamma: sample.gamma - this.horizontalReference.gamma,
      horizontalGamma: sample.gamma,
      screenAngle: sample.screenAngle,
      ambiguous: false,
    };
  }

  isNeutral(mode, relative, sample) {
    const p = this.params;
    if (mode === ORIENTATION_MODES.VERTICAL) {
      const alphaNeutral = !finite(relative.alpha) || Math.abs(relative.alpha) <= p.verticalAlphaMax;
      return alphaNeutral
        && Math.abs(relative.beta) <= p.neutralTiltDegrees
        && Math.abs(relative.gamma) <= p.neutralTiltDegrees;
    }
    const horizontal = this.horizontalRelative(sample);
    return Boolean(horizontal)
      && Math.abs(horizontal.beta) <= p.neutralTiltDegrees
      && sample.gamma >= p.horizontalGammaNeutralMin
      && sample.gamma <= p.horizontalGammaNeutralMax;
  }

  completeTransition(target, sample, now) {
    this.mode = target;
    this.state = target;
    this.candidate = null;
    this.candidateSince = null;
    this.ready = false;
    this.neutralSince = now;
    if (target === ORIENTATION_MODES.HORIZONTAL && !this.horizontalReference) {
      this.horizontalReference = { ...sample };
      this.reason = 'Modo horizontal confirmado; referencia horizontal registrada';
    } else {
      this.reason = `Modo ${target.toLowerCase()} confirmado; neutral requerida`;
    }
  }

  update({ relative, sample } = {}, now = performance.now()) {
    if (!this.verticalReference || !relative || relative.ambiguous || !validSample(sample)) {
      this.state = ORIENTATION_MODES.INVALID;
      this.ready = false;
      this.reason = relative?.reason ?? 'Orientación no válida';
      return this.snapshot(now, relative, null);
    }

    const target = this.targetForAlpha(relative.alpha);
    if (!target) {
      this.state = ORIENTATION_MODES.INVALID;
      this.ready = false;
      this.reason = `Alpha relativo ${relative.alpha.toFixed(1)}° fuera de las bandas de modo`;
      return this.snapshot(now, relative, null);
    }

    if (target !== this.mode) {
      if (this.candidate !== target) { this.candidate = target; this.candidateSince = now; }
      this.state = ORIENTATION_MODES.TRANSITION;
      this.ready = false;
      const stabilityMs = Math.max(0, now - this.candidateSince);
      this.reason = `Transición a ${target.toLowerCase()}; estabilidad ${Math.round(stabilityMs)} / ${this.params.stableMs} ms`;
      if (stabilityMs < this.params.stableMs) return this.snapshot(now, relative, null);
      this.completeTransition(target, sample, now);
    }

    const modeRelative = this.mode === ORIENTATION_MODES.HORIZONTAL ? this.horizontalRelative(sample) : relative;
    const neutral = this.isNeutral(this.mode, relative, sample);
    if (!this.ready) {
      if (neutral) {
        if (this.neutralSince === null) this.neutralSince = now;
        const stabilityMs = Math.max(0, now - this.neutralSince);
        if (stabilityMs >= this.params.stableMs) { this.ready = true; this.reason = `Modo ${this.mode.toLowerCase()} listo; neutral confirmada`; }
        else this.reason = `Neutral de ${this.mode.toLowerCase()} en estabilización`;
      } else {
        this.neutralSince = null;
        this.reason = `Neutral de ${this.mode.toLowerCase()} requerida antes de aceptar gestos`;
      }
    } else if (this.mode === ORIENTATION_MODES.VERTICAL) {
      this.reason = 'Modo vertical activo';
    } else {
      this.reason = 'Modo horizontal activo';
    }
    this.state = this.mode;
    return this.snapshot(now, relative, modeRelative);
  }

  snapshot(now, relative, modeRelative) {
    return {
      mode: this.mode,
      state: this.state,
      ready: this.ready,
      candidate: this.candidate,
      stabilityMs: this.candidateSince === null ? 0 : Math.max(0, now - this.candidateSince),
      reason: this.reason,
      relative,
      modeRelative,
      verticalCalibrated: Boolean(this.verticalReference),
      horizontalCalibrated: Boolean(this.horizontalReference),
    };
  }
}
