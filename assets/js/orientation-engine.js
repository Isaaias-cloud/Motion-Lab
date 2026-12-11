import { CONFIG } from './config.js';
import { clamp, finite } from './geometry.js';

const NAMES = Object.freeze({
  0: 'DETENER', 1: 'AVANZAR', 2: 'GIRAR_IZQUIERDA', 3: 'RETROCEDER', 4: 'GIRAR_DERECHA',
  9: 'GIRAR_PALA_IZQUIERDA', 10: 'GIRAR_PALA_DERECHA',
  12: 'MIRAR_ARRIBA', 13: 'MIRAR_ABAJO',
});

export class OrientationEngine {
  constructor(options = {}) {
    this.params = {
      deadZoneTilt: CONFIG.tiltDeadZoneDegrees,
      deadZoneRotation: CONFIG.rotationDeadZoneDegrees,
      hysteresis: CONFIG.hysteresisDegrees,
      stableMs: CONFIG.gestureStableMs,
      // Device beta is physically positive in the opposite direction of the
      // local command convention used by the application.
      betaForwardSign: -1,
      gammaRightSign: 1,
      // Device alpha uses the opposite positive sense for pala commands.
      alphaRightSign: -1,
      mode: 'VERTICAL',
      horizontalGammaAdvanceUpper: -25,
      horizontalGammaReverseLower: -40,
      ...options,
    };
    this.mode = this.params.mode;
    this.candidate = null;
    this.candidateSince = null;
    this.lastStableCode = 0;
  }

  reset() {
    this.candidate = null;
    this.candidateSince = null;
    this.lastStableCode = 0;
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.reset();
  }

  evaluate(relative, { sample = null, mode = this.mode } = {}) {
    if (!relative || relative.ambiguous || !finite(relative.beta) || !finite(relative.gamma)) {
      return { code: 0, name: NAMES[0], reason: relative?.reason ?? 'Lectura ambigua' };
    }
    const p = this.params;
    if (mode === 'HORIZONTAL') return this.evaluateHorizontal(relative, sample);
    const beta = relative.beta * p.betaForwardSign;
    const gamma = relative.gamma * p.gammaRightSign;
    const alpha = finite(relative.alpha) ? relative.alpha * p.alphaRightSign : null;
    const tiltLimit = (this.lastStableCode === 0 ? p.deadZoneTilt : Math.max(0, p.deadZoneTilt - p.hysteresis));
    const rotationLimit = (this.lastStableCode === 0 ? p.deadZoneRotation : Math.max(0, p.deadZoneRotation - p.hysteresis));
    const rotationActive = finite(alpha) && Math.abs(alpha) > rotationLimit;
    const betaActive = Math.abs(beta) > tiltLimit;
    const gammaActive = Math.abs(gamma) > tiltLimit;
    const alphaCode = finite(alpha) ? (alpha > 0 ? 10 : 9) : null;
    const gammaCode = gamma > 0 ? 10 : 9;
    if (betaActive && (gammaActive || rotationActive)) return { code: 0, name: NAMES[0], reason: 'Conflicto entre ejes de inclinación y pala' };
    if (betaActive || gammaActive) {
      if (betaActive) {
        return beta > 0 ? { code: 13, name: NAMES[13], reason: 'Beta hacia abajo' }
          : { code: 12, name: NAMES[12], reason: 'Beta hacia arriba' };
      }
      if (rotationActive) return gammaCode === alphaCode
        ? { code: gammaCode, name: NAMES[gammaCode], reason: 'Gamma y alpha hacia la misma pala' }
        : { code: 0, name: NAMES[0], reason: 'Conflicto entre gamma y alpha de pala' };
      return gammaCode === 9
        ? { code: 9, name: NAMES[9], reason: 'Gamma hacia la pala izquierda' }
        : { code: 10, name: NAMES[10], reason: 'Gamma hacia la pala derecha' };
    }
    if (rotationActive) {
      return alphaCode === 9 ? { code: 9, name: NAMES[9], reason: 'Alpha hacia la pala izquierda' }
        : { code: 10, name: NAMES[10], reason: 'Alpha hacia la pala derecha' };
    }
    return { code: 0, name: NAMES[0], reason: 'Neutral' };
  }

  evaluateHorizontal(relative, sample) {
    const p = this.params;
    const beta = relative.beta;
    const gamma = Number.isFinite(relative.horizontalGamma) ? relative.horizontalGamma : sample?.gamma;
    if (!Number.isFinite(gamma)) return { code: 0, name: NAMES[0], reason: 'Gamma horizontal no disponible' };
    const betaLimit = this.lastStableCode === 0 ? p.deadZoneTilt : Math.max(0, p.deadZoneTilt - p.hysteresis);
    const gammaAdvance = gamma > p.horizontalGammaAdvanceUpper;
    const gammaReverse = gamma < p.horizontalGammaReverseLower;
    const gammaActive = gammaAdvance || gammaReverse;
    const betaActive = Math.abs(beta) > betaLimit;
    if (gammaActive && betaActive) return { code: 0, name: NAMES[0], reason: 'Conflicto entre gamma longitudinal y beta de giro' };
    if (gammaActive) return gammaAdvance ? { code: 1, name: NAMES[1], reason: 'Gamma horizontal hacia adelante' } : { code: 3, name: NAMES[3], reason: 'Gamma horizontal hacia atrás' };
    if (betaActive) return beta < 0 ? { code: 2, name: NAMES[2], reason: 'Beta horizontal hacia la izquierda' } : { code: 4, name: NAMES[4], reason: 'Beta horizontal hacia la derecha' };
    return { code: 0, name: NAMES[0], reason: 'Neutral horizontal' };
  }

  update(relative, now = performance.now(), options = {}) {
    const evaluated = this.evaluate(relative, options);
    const code = evaluated.code;
    if (code !== this.candidate) {
      this.candidate = code;
      this.candidateSince = now;
    }
    const elapsed = this.candidateSince === null ? 0 : Math.max(0, now - this.candidateSince);
    const stable = elapsed >= this.params.stableMs;
    if (stable) this.lastStableCode = code;
    return {
      ...evaluated,
      candidateCode: code,
      candidateName: NAMES[code] ?? 'DETENER',
      stable,
      stabilityMs: clamp(elapsed, 0, 60000),
      source: 'orientation',
    };
  }
}
