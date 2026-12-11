import { CONFIG } from './config.js';
import { circularDifferenceDegrees, finite, finiteVector, normalizeDegrees, worldVerticalAcceleration } from './geometry.js';

function permissionFor(target, type) {
  const ctor = target?.[type] ?? globalThis[type];
  return typeof ctor?.requestPermission === 'function' ? ctor.requestPermission() : Promise.resolve('granted');
}

export class SensorManager {
  constructor({ orientationTarget = globalThis, motionTarget = globalThis, screenProvider = () => globalThis.screen, secureContextProvider = () => globalThis.isSecureContext, now = () => performance.now(), onSample = () => {}, onStatus = () => {} } = {}) {
    this.orientationTarget = orientationTarget;
    this.motionTarget = motionTarget;
    this.screenProvider = screenProvider;
    this.secureContextProvider = secureContextProvider;
    this.now = now;
    this.onSample = onSample;
    this.onStatus = onStatus;
    this.active = false;
    this.permission = 'unknown';
    this.latestOrientation = null;
    this.latestSample = null;
    this.filteredOrientation = null;
    this.filteredAcceleration = null;
    this.filteredAccelerationIncludingGravity = null;
    this.lastEventAt = 0;
    this.orientationEvents = 0;
    this.motionEvents = 0;
    this.lastOrientationEvent = null;
    this.lastMotionEvent = null;
    this.lastStatus = { state: 'inactive' };
    this.watchdog = null;
    this.onOrientation = (event) => this.handleOrientation(event);
    this.onMotion = (event) => this.handleMotion(event);
    this.screenListener = () => this.invalidate('Cambió la orientación de pantalla');
  }

  emitStatus(state = {}) {
    this.lastStatus = { ...state };
    this.onStatus(this.lastStatus);
  }

  screenAngle() {
    const angle = this.screenProvider?.()?.orientation?.angle;
    return finite(angle) ? normalizeDegrees(angle) : 0;
  }

  async requestPermissions() {
    try {
      const [orientation, motion] = await Promise.all([permissionFor(this.orientationTarget, 'DeviceOrientationEvent'), permissionFor(this.motionTarget, 'DeviceMotionEvent')]);
      if ([orientation, motion].some((value) => value === 'denied')) {
        this.permission = 'denied'; this.emitStatus({ state: 'denied', reason: 'Permiso de sensores denegado' }); return false;
      }
      this.permission = 'granted'; this.emitStatus({ state: 'granted' }); return true;
    } catch (error) {
      this.permission = 'error'; this.emitStatus({ state: 'error', reason: error?.message ?? 'No se pudieron solicitar permisos' }); return false;
    }
  }

  async start({ requestPermission = true } = {}) {
    if (this.active) return true;
    if (this.secureContextProvider?.() === false) {
      this.emitStatus({ state: 'insecure', reason: 'Los sensores requieren HTTPS o localhost' }); return false;
    }
    if (requestPermission && !(await this.requestPermissions())) return false;
    if (typeof this.orientationTarget?.addEventListener !== 'function' || typeof this.motionTarget?.addEventListener !== 'function') {
      this.emitStatus({ state: 'unavailable', reason: 'APIs de sensores no disponibles' }); return false;
    }
    this.active = true;
    this.orientationTarget.addEventListener('deviceorientation', this.onOrientation, { passive: true });
    this.motionTarget.addEventListener('devicemotion', this.onMotion, { passive: true });
    this.orientationTarget.addEventListener('orientationchange', this.screenListener, { passive: true });
    this.watchdog = setInterval(() => this.checkFreshness(), CONFIG.watchdogMs);
    this.emitStatus({ state: 'active', permission: this.permission });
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
    this.latestOrientation = null;
    this.latestSample = null;
    this.filteredOrientation = null;
    this.filteredAcceleration = null;
    this.filteredAccelerationIncludingGravity = null;
    this.lastEventAt = 0;
    this.emitStatus({ state: 'inactive', reason });
  }

  invalidate(reason) {
    this.latestOrientation = null;
    this.filteredOrientation = null;
    this.filteredAcceleration = null;
    this.filteredAccelerationIncludingGravity = null;
    this.emitStatus({ state: 'invalid', reason });
    this.onSample({ valid: false, reason, at: this.now(), source: 'sensor' });
  }

  handleOrientation(event) {
    this.orientationEvents += 1;
    this.lastOrientationEvent = { alpha: event?.alpha, beta: event?.beta, gamma: event?.gamma, at: this.now() };
    const sample = { alpha: event?.alpha, beta: event?.beta, gamma: event?.gamma, screenAngle: this.screenAngle(), at: this.now() };
    if (![sample.alpha, sample.beta, sample.gamma].every(finite)) {
      this.emitStatus({ state: 'invalid', reason: 'Orientación nula o no finita' }); return;
    }
    const previous = this.filteredOrientation;
    const factor = CONFIG.sensorFilterFactor;
    this.filteredOrientation = previous ? {
      ...sample,
      alpha: normalizeDegrees(previous.alpha + circularDifferenceDegrees(sample.alpha, previous.alpha) * factor),
      beta: previous.beta + (sample.beta - previous.beta) * factor,
      gamma: previous.gamma + (sample.gamma - previous.gamma) * factor,
    } : sample;
    this.latestOrientation = this.filteredOrientation;
    this.lastEventAt = sample.at;
    this.emitStatus({ state: 'reading', sampleAgeMs: 0 });
  }

  handleMotion(event) {
    this.motionEvents += 1;
    this.lastMotionEvent = { at: this.now(), hasAcceleration: finiteVector(event?.acceleration), hasAccelerationIncludingGravity: finiteVector(event?.accelerationIncludingGravity) };
    const acceleration = event?.acceleration;
    const accelerationIncludingGravity = event?.accelerationIncludingGravity;
    const hasVector = finiteVector(acceleration) || finiteVector(accelerationIncludingGravity);
    const now = this.now();
    const orientationAge = this.latestOrientation ? Math.max(0, now - this.latestOrientation.at) : Infinity;
    if (!hasVector || !this.latestOrientation || orientationAge > CONFIG.sensorStaleMs) {
      this.onSample({ valid: false, stale: Boolean(this.latestOrientation && orientationAge > CONFIG.sensorStaleMs), reason: !hasVector ? 'Aceleración ausente o inválida' : !this.latestOrientation ? 'Orientación aún no disponible' : 'Orientación atrasada', at: now, source: 'sensor' }); return;
    }
    const at = now;
    const filterVector = (vector, previous) => finiteVector(vector) ? {
      x: previous ? previous.x + (vector.x - previous.x) * CONFIG.sensorFilterFactor : vector.x,
      y: previous ? previous.y + (vector.y - previous.y) * CONFIG.sensorFilterFactor : vector.y,
      z: previous ? previous.z + (vector.z - previous.z) * CONFIG.sensorFilterFactor : vector.z,
    } : null;
    this.filteredAcceleration = finiteVector(acceleration) ? filterVector(acceleration, this.filteredAcceleration) : null;
    this.filteredAccelerationIncludingGravity = finiteVector(accelerationIncludingGravity) ? filterVector(accelerationIncludingGravity, this.filteredAccelerationIncludingGravity) : null;
    const filteredAcceleration = this.filteredAcceleration;
    const filteredAccelerationIncludingGravity = this.filteredAccelerationIncludingGravity;
    const vertical = worldVerticalAcceleration({ acceleration: filteredAcceleration, accelerationIncludingGravity: filteredAccelerationIncludingGravity, orientation: this.latestOrientation, screenAngle: this.latestOrientation.screenAngle });
    const sample = { valid: true, at, orientation: { ...this.latestOrientation }, acceleration: filteredAcceleration ? { ...filteredAcceleration } : null, accelerationIncludingGravity: filteredAccelerationIncludingGravity ? { ...filteredAccelerationIncludingGravity } : null, vertical, ageMs: Math.max(0, at - this.latestOrientation.at), source: 'real' };
    this.latestSample = sample;
    this.lastEventAt = at;
    this.onSample(sample);
  }

  checkFreshness() {
    if (!this.active) return;
    const ageMs = this.now() - this.lastEventAt;
    if (!this.lastEventAt || ageMs > CONFIG.sensorStaleMs) {
      this.onSample({ valid: false, stale: true, ageMs, reason: 'Muestras atrasadas o sensores silenciosos', at: this.now(), source: 'sensor' });
      this.emitStatus({ state: 'stale', sampleAgeMs: ageMs });
    }
  }

  diagnostics() {
    return {
      active: this.active,
      permission: this.permission,
      secureContext: this.secureContextProvider?.() !== false,
      orientationEvents: this.orientationEvents,
      motionEvents: this.motionEvents,
      lastEventAt: this.lastEventAt,
      lastOrientation: this.lastOrientationEvent ? { ...this.lastOrientationEvent } : null,
      lastMotion: this.lastMotionEvent ? { ...this.lastMotionEvent } : null,
      lastStatus: { ...this.lastStatus },
      listeners: this.active ? ['deviceorientation', 'devicemotion', 'orientationchange'] : [],
    };
  }
}
