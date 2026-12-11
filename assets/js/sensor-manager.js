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
    this.orientationAbsoluteEvents = 0;
    this.orientationSource = null;
    this.mixedSourceEvents = 0;
    this.motionEvents = 0;
    this.lastOrientationEvent = null;
    this.lastMotionEvent = null;
    this.lastRejection = null;
    this.lastStatus = { state: 'inactive' };
    this.watchdog = null;
    this.onOrientation = (event) => this.handleOrientation(event, 'deviceorientation');
    this.onOrientationAbsolute = (event) => this.handleOrientation(event, 'deviceorientationabsolute');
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
    this.orientationTarget.addEventListener('deviceorientationabsolute', this.onOrientationAbsolute, { passive: true });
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
    this.orientationTarget.removeEventListener?.('deviceorientationabsolute', this.onOrientationAbsolute);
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
    this.orientationSource = null;
    this.mixedSourceEvents = 0;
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

  eventAgeMs(event, receivedAt) {
    const timestamp = Number(event?.timeStamp);
    if (!finite(timestamp)) return null;
    const age = receivedAt - timestamp;
    return age >= 0 && age <= 60000 ? age : null;
  }

  handleOrientation(event, eventType = 'deviceorientation') {
    this.orientationEvents += 1;
    if (eventType === 'deviceorientationabsolute') this.orientationAbsoluteEvents += 1;
    const receivedAt = this.now();
    const eventAgeMs = this.eventAgeMs(event, receivedAt);
    const sample = { alpha: event?.alpha, beta: event?.beta, gamma: event?.gamma, screenAngle: this.screenAngle(), at: receivedAt, eventType, eventAgeMs };
    const raw = { alpha: event?.alpha ?? null, beta: event?.beta ?? null, gamma: event?.gamma ?? null };
    this.lastOrientationEvent = { type: eventType, raw, at: receivedAt, eventTimeStamp: finite(event?.timeStamp) ? Number(event.timeStamp) : null, eventAgeMs };
    if (!finite(sample.beta) || !finite(sample.gamma)) {
      this.lastRejection = 'Beta y gamma son necesarios; alpha puede no estar disponible.';
      this.emitStatus({ state: 'invalid', reason: this.lastRejection, eventType }); return;
    }
    if (eventAgeMs !== null && eventAgeMs > CONFIG.sensorStaleMs) {
      this.lastRejection = `Lectura de orientación atrasada (${Math.round(eventAgeMs)} ms)`;
      this.emitStatus({ state: 'stale', reason: this.lastRejection, sampleAgeMs: eventAgeMs, eventType });
      this.onSample({ valid: false, stale: true, ageMs: eventAgeMs, reason: this.lastRejection, at: receivedAt, source: 'sensor' });
      return;
    }
    if (this.orientationSource && this.orientationSource !== eventType) {
      this.mixedSourceEvents += 1;
      this.lastRejection = `Fuente de orientación ignorada: ${eventType}; sesión usa ${this.orientationSource}`;
      this.emitStatus({ state: 'ignored', reason: this.lastRejection, eventType });
      return;
    }
    this.orientationSource ??= eventType;
    const previous = this.filteredOrientation;
    const factor = CONFIG.sensorFilterFactor;
    this.filteredOrientation = previous ? {
      ...sample,
      alpha: finite(sample.alpha)
        ? (finite(previous.alpha) ? normalizeDegrees(previous.alpha + circularDifferenceDegrees(sample.alpha, previous.alpha) * factor) : normalizeDegrees(sample.alpha))
        : null,
      beta: previous.beta + (sample.beta - previous.beta) * factor,
      gamma: previous.gamma + (sample.gamma - previous.gamma) * factor,
    } : sample;
    this.latestOrientation = this.filteredOrientation;
    this.lastEventAt = sample.at;
    this.lastRejection = null;
    this.lastOrientationEvent.valuesUsed = { ...this.filteredOrientation };
    this.emitStatus({ state: 'reading', sampleAgeMs: 0, eventType, reason: finite(sample.alpha) ? 'Orientación completa' : 'Orientación parcial; se usan beta y gamma' });
  }

  handleMotion(event) {
    this.motionEvents += 1;
    const receivedAt = this.now();
    const eventAgeMs = this.eventAgeMs(event, receivedAt);
    this.lastMotionEvent = { type: 'devicemotion', at: receivedAt, eventTimeStamp: finite(event?.timeStamp) ? Number(event.timeStamp) : null, eventAgeMs, hasAcceleration: finiteVector(event?.acceleration), hasAccelerationIncludingGravity: finiteVector(event?.accelerationIncludingGravity) };
    const acceleration = event?.acceleration;
    const accelerationIncludingGravity = event?.accelerationIncludingGravity;
    const hasVector = finiteVector(acceleration) || finiteVector(accelerationIncludingGravity);
    const now = receivedAt;
    const orientationAge = this.latestOrientation ? Math.max(0, now - this.latestOrientation.at) : Infinity;
    if (!hasVector || eventAgeMs !== null && eventAgeMs > CONFIG.sensorStaleMs || !this.latestOrientation || orientationAge > CONFIG.sensorStaleMs) {
      this.lastRejection = !hasVector ? 'Aceleración ausente o inválida' : eventAgeMs !== null && eventAgeMs > CONFIG.sensorStaleMs ? `Evento de movimiento atrasado (${Math.round(eventAgeMs)} ms)` : !this.latestOrientation ? 'Orientación aún no disponible' : `Orientación atrasada (${Math.round(orientationAge)} ms)`;
      this.onSample({ valid: false, stale: Boolean(eventAgeMs !== null && eventAgeMs > CONFIG.sensorStaleMs || this.latestOrientation && orientationAge > CONFIG.sensorStaleMs), ageMs: eventAgeMs ?? orientationAge, reason: this.lastRejection, at: now, source: 'sensor' }); return;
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
    const sample = { valid: true, at, orientation: { ...this.latestOrientation }, acceleration: filteredAcceleration ? { ...filteredAcceleration } : null, accelerationIncludingGravity: filteredAccelerationIncludingGravity ? { ...filteredAccelerationIncludingGravity } : null, vertical, ageMs: Math.max(0, at - this.latestOrientation.at), eventAgeMs, eventType: this.lastOrientationEvent?.type ?? 'deviceorientation', source: 'real' };
    this.latestSample = sample;
    this.lastEventAt = at;
    this.onSample(sample);
  }

  checkFreshness() {
    if (!this.active) return;
    const ageMs = this.now() - this.lastEventAt;
    if (!this.lastEventAt || ageMs > CONFIG.sensorStaleMs) {
      this.lastRejection = `Muestras atrasadas o sensores silenciosos (${Math.round(ageMs)} ms)`;
      this.onSample({ valid: false, stale: true, ageMs, reason: 'Muestras atrasadas o sensores silenciosos', at: this.now(), source: 'sensor' });
      this.emitStatus({ state: 'stale', sampleAgeMs: ageMs });
    }
  }

  diagnostics() {
    return {
      active: this.active,
      permission: this.permission,
      secureContext: this.secureContextProvider?.() !== false,
      apis: {
        orientationEvents: typeof this.orientationTarget?.addEventListener === 'function',
        motionEvents: typeof this.motionTarget?.addEventListener === 'function',
        orientationPermission: typeof (this.orientationTarget?.DeviceOrientationEvent ?? globalThis.DeviceOrientationEvent)?.requestPermission === 'function',
        motionPermission: typeof (this.motionTarget?.DeviceMotionEvent ?? globalThis.DeviceMotionEvent)?.requestPermission === 'function',
      },
      orientationEvents: this.orientationEvents,
      orientationAbsoluteEvents: this.orientationAbsoluteEvents,
      orientationSource: this.orientationSource,
      mixedSourceEvents: this.mixedSourceEvents,
      motionEvents: this.motionEvents,
      lastEventAt: this.lastEventAt,
      lastOrientation: this.lastOrientationEvent ? { ...this.lastOrientationEvent } : null,
      lastMotion: this.lastMotionEvent ? { ...this.lastMotionEvent } : null,
      sampleAgeMs: this.lastEventAt ? Math.max(0, this.now() - this.lastEventAt) : null,
      lastRejection: this.lastRejection,
      lastStatus: { ...this.lastStatus },
      listeners: this.active ? ['deviceorientation', 'deviceorientationabsolute', 'devicemotion', 'orientationchange'] : [],
    };
  }
}
