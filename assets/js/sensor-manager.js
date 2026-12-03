import { CONFIG } from './config.js';
import { finite, finiteVector, normalizeDegrees, worldVerticalAcceleration } from './geometry.js';

function permissionFor(type) {
  const ctor = globalThis[type];
  return typeof ctor?.requestPermission === 'function' ? ctor.requestPermission() : Promise.resolve('granted');
}

export class SensorManager {
  constructor({ orientationTarget = globalThis, motionTarget = globalThis, screenProvider = () => globalThis.screen, now = () => performance.now(), onSample = () => {}, onStatus = () => {} } = {}) {
    this.orientationTarget = orientationTarget;
    this.motionTarget = motionTarget;
    this.screenProvider = screenProvider;
    this.now = now;
    this.onSample = onSample;
    this.onStatus = onStatus;
    this.active = false;
    this.permission = 'unknown';
    this.latestOrientation = null;
    this.latestSample = null;
    this.lastEventAt = 0;
    this.watchdog = null;
    this.onOrientation = (event) => this.handleOrientation(event);
    this.onMotion = (event) => this.handleMotion(event);
    this.screenListener = () => this.invalidate('Cambió la orientación de pantalla');
  }

  screenAngle() {
    const angle = this.screenProvider?.()?.orientation?.angle;
    return finite(angle) ? normalizeDegrees(angle) : 0;
  }

  async requestPermissions() {
    try {
      const [orientation, motion] = await Promise.all([permissionFor('DeviceOrientationEvent'), permissionFor('DeviceMotionEvent')]);
      if ([orientation, motion].some((value) => value === 'denied')) {
        this.permission = 'denied'; this.onStatus({ state: 'denied', reason: 'Permiso de sensores denegado' }); return false;
      }
      this.permission = 'granted'; this.onStatus({ state: 'granted' }); return true;
    } catch (error) {
      this.permission = 'error'; this.onStatus({ state: 'error', reason: error?.message ?? 'No se pudieron solicitar permisos' }); return false;
    }
  }

  async start({ requestPermission = true } = {}) {
    if (this.active) return true;
    if (requestPermission && !(await this.requestPermissions())) return false;
    if (typeof this.orientationTarget?.addEventListener !== 'function' || typeof this.motionTarget?.addEventListener !== 'function') {
      this.onStatus({ state: 'unavailable', reason: 'APIs de sensores no disponibles' }); return false;
    }
    this.active = true;
    this.orientationTarget.addEventListener('deviceorientation', this.onOrientation, { passive: true });
    this.motionTarget.addEventListener('devicemotion', this.onMotion, { passive: true });
    this.orientationTarget.addEventListener('orientationchange', this.screenListener, { passive: true });
    this.watchdog = setInterval(() => this.checkFreshness(), CONFIG.watchdogMs);
    this.onStatus({ state: 'active', permission: this.permission });
    return true;
  }

  stop(reason = 'Sensores desactivados') {
    if (!this.active) return;
    this.active = false;
    this.orientationTarget.removeEventListener?.('deviceorientation', this.onOrientation);
    this.motionTarget.removeEventListener?.('devicemotion', this.onMotion);
    this.orientationTarget.removeEventListener?.('orientationchange', this.screenListener);
    if (this.watchdog !== null) clearInterval(this.watchdog);
    this.watchdog = null;
    this.onStatus({ state: 'inactive', reason });
  }

  invalidate(reason) {
    this.latestOrientation = null;
    this.onSample({ valid: false, reason, at: this.now(), source: 'sensor' });
  }

  handleOrientation(event) {
    const sample = { alpha: event?.alpha, beta: event?.beta, gamma: event?.gamma, screenAngle: this.screenAngle(), at: this.now() };
    if (![sample.alpha, sample.beta, sample.gamma].every(finite)) {
      this.onStatus({ state: 'invalid', reason: 'Orientación nula o no finita' }); return;
    }
    this.latestOrientation = sample;
    this.lastEventAt = sample.at;
    this.onStatus({ state: 'reading', sampleAgeMs: 0 });
  }

  handleMotion(event) {
    const acceleration = event?.acceleration;
    const accelerationIncludingGravity = event?.accelerationIncludingGravity;
    const hasVector = finiteVector(acceleration) || finiteVector(accelerationIncludingGravity);
    if (!hasVector || !this.latestOrientation) {
      this.onSample({ valid: false, reason: !hasVector ? 'Aceleración ausente o inválida' : 'Orientación aún no disponible', at: this.now(), source: 'sensor' }); return;
    }
    const at = this.now();
    const vertical = worldVerticalAcceleration({ acceleration, accelerationIncludingGravity, orientation: this.latestOrientation, screenAngle: this.latestOrientation.screenAngle });
    const sample = { valid: true, at, orientation: { ...this.latestOrientation }, acceleration: finiteVector(acceleration) ? { ...acceleration } : null, accelerationIncludingGravity: finiteVector(accelerationIncludingGravity) ? { ...accelerationIncludingGravity } : null, vertical, ageMs: Math.max(0, at - this.latestOrientation.at), source: 'real' };
    this.latestSample = sample;
    this.lastEventAt = at;
    this.onSample(sample);
  }

  checkFreshness() {
    if (!this.active) return;
    const ageMs = this.now() - this.lastEventAt;
    if (!this.lastEventAt || ageMs > CONFIG.sensorStaleMs) {
      this.onSample({ valid: false, stale: true, ageMs, reason: 'Muestras atrasadas o sensores silenciosos', at: this.now(), source: 'sensor' });
      this.onStatus({ state: 'stale', sampleAgeMs: ageMs });
    }
  }
}
