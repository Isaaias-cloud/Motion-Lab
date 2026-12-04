import { CONFIG, MODES, STATES } from './config.js';
import { assertUsableCommand } from './command-catalog.js';

export class CommandController {
  constructor({ catalog, adapter, remoteAdapter = null, mode = MODES.LOCAL, vehicleId = CONFIG.vehicleId, enablement = 'hold', clock = () => performance.now(), schedule = setTimeout, cancelSchedule = clearTimeout, onState = () => {}, onSafety = () => {}, authorize = () => true, log = { add() {} } } = {}) {
    this.catalog = catalog;
    this.localAdapter = adapter;
    this.remoteAdapter = remoteAdapter;
    this.adapter = adapter;
    this.mode = mode;
    this.vehicleId = Number(vehicleId);
    this.enablement = enablement === 'latch' ? 'latch' : 'hold';
    this.clock = clock;
    this.schedule = schedule === globalThis.setTimeout ? schedule.bind(globalThis) : schedule;
    this.cancelSchedule = cancelSchedule === globalThis.clearTimeout ? cancelSchedule.bind(globalThis) : cancelSchedule;
    this.onState = onState;
    this.onSafety = onSafety;
    this.authorize = authorize;
    this.log = log;
    this.state = STATES.DISARMED;
    this.armed = false;
    this.hold = false;
    this.sensorActive = false;
    this.calibrated = false;
    this.neutral = false;
    this.orientationReady = true;
    this.orientationBlockReason = '';
    this.gestureCandidate = null;
    this.validatedGesture = null;
    this.active = null;
    this.logicalActiveCode = null;
    this.lastRequestedCode = null;
    this.lastAcceptedCode = null;
    this.lastWssEvent = null;
    this.generation = 0;
    this.lastCode = 0;
    this.lastCriticalReason = null;
    this.pulseTimer = null;
    this.remoteEnabled = false;
    this.inFlight = null;
    this.inFlightAbort = null;
    this.stopInFlight = null;
    this.incidentActive = false;
    this.neutralRequired = false;
  }

  setCatalog(catalog, vehicleId = this.vehicleId) {
    if (!catalog?.resolveByCode || !catalog.resolveByCode(0)) throw new Error('Catálogo inválido');
    this.catalog = catalog;
    this.vehicleId = Number(vehicleId);
    this.critical('Catálogo actualizado; control detenido');
    return true;
  }

  setRemoteAdapter(adapter) { this.remoteAdapter = adapter; return adapter; }

  emit(reason = '') {
    this.onState({ state: this.state, armed: this.armed, hold: this.hold, candidate: this.gestureCandidate, validated: this.validatedGesture, active: this.active, activeCode: this.logicalActiveCode, requestInFlight: Boolean(this.inFlight || this.stopInFlight), lastAcceptedCode: this.lastAcceptedCode, lastWssEvent: this.lastWssEvent, neutralRequired: this.neutralRequired, generation: this.generation, reason, mode: this.mode });
  }

  resetGestureLatch() {
    this.gestureCandidate = null;
    this.validatedGesture = null;
    this.logicalActiveCode = null;
    this.neutralRequired = false;
  }

  requireNeutral(reason = 'Neutral requerida antes de continuar') {
    this.neutralRequired = true;
    this.gestureCandidate = null;
    this.validatedGesture = null;
    this.emit(reason);
    return true;
  }

  setContext({ sensorActive = this.sensorActive, calibrated = this.calibrated, neutral = this.neutral } = {}) {
    this.sensorActive = Boolean(sensorActive);
    this.calibrated = Boolean(calibrated);
    this.neutral = Boolean(neutral);
    if (!this.sensorActive || !this.calibrated) this.critical('Faltan sensores o calibración');
    else {
      this.incidentActive = false;
      this.emit('contexto actualizado');
    }
  }

  setEnabledHold(value) {
    this.hold = Boolean(value);
    if (!this.hold) this.critical('Habilitación liberada');
    else this.emit('habilitación mantenida');
  }

  setOrientationReady(value, reason = 'Orientación estable') {
    const ready = Boolean(value);
    if (this.orientationReady === ready) return ready;
    this.orientationReady = ready;
    this.orientationBlockReason = ready ? '' : reason;
    if (ready) this.incidentActive = false;
    if (!ready) {
      if (this.active || this.armed) void this.stop(reason, false, { keepEnabled: this.enablement === 'latch', force: true });
      else this.emit(reason);
    } else this.emit(reason);
    return ready;
  }

  setLocalEnabled(value) {
    if (this.mode !== MODES.LOCAL || this.enablement !== 'latch') { this.emit('Habilitación local explícita no disponible en este modo'); return false; }
    if (!value) return this.stop('Control local deshabilitado', true).then(() => false);
    if (!this.orientationReady) { this.emit(`No se puede habilitar: ${this.orientationBlockReason || 'orientación en transición'}`); return false; }
    if (!this.sensorActive || !this.calibrated || !this.neutral) { this.emit('No se puede habilitar: requiere sensores, calibración y neutral'); return false; }
    this.resetGestureLatch();
    this.incidentActive = false;
    this.armed = true;
    this.hold = false;
    this.state = STATES.ARMED;
    this.lastCriticalReason = null;
    this.emit('Control local habilitado');
    return true;
  }

  setRemoteControlEnabled(value) {
    if (this.mode !== MODES.REMOTE_COMMANDS || !this.remoteEnabled || this.enablement !== 'latch') { this.emit('Habilitación remota explícita no disponible'); return false; }
    if (!value) return this.stop('Prueba remota deshabilitada', true).then(() => false);
    if (!this.orientationReady) { this.emit(`No se puede habilitar: ${this.orientationBlockReason || 'orientación en transición'}`); return false; }
    if (!this.sensorActive || !this.calibrated || !this.neutral) { this.emit('No se puede habilitar: requiere sensores, calibración y neutral'); return false; }
    this.resetGestureLatch();
    this.incidentActive = false;
    this.armed = true;
    this.hold = false;
    this.state = STATES.ARMED;
    this.lastCriticalReason = null;
    this.emit('Prueba remota habilitada; registro REST activo');
    return true;
  }

  setEnabled(value) { return this.mode === MODES.REMOTE_COMMANDS ? this.setRemoteControlEnabled(value) : this.setLocalEnabled(value); }

  arm() {
    const holdRequired = this.enablement === 'hold';
    if (this.mode !== MODES.LOCAL || !this.orientationReady || (holdRequired && !this.hold) || !this.sensorActive || !this.calibrated || !this.neutral) { this.emit(`No se puede habilitar: requiere sensores, calibración, neutral${holdRequired ? ' y botón mantenido' : ''}`); return false; }
    this.resetGestureLatch();
    this.incidentActive = false;
    this.armed = true;
    this.state = STATES.ARMED;
    this.lastCriticalReason = null;
    this.emit(holdRequired ? 'armado local' : 'Control local habilitado');
    return true;
  }

  clearPulseTimer() { if (this.pulseTimer !== null) { this.cancelSchedule(this.pulseTimer); this.pulseTimer = null; } }

  schedulePulseStop(generation, command) {
    this.clearPulseTimer();
    this.pulseTimer = this.schedule(() => { this.pulseTimer = null; if (generation === this.generation && this.active?.codigo === command.codigo) void this.stop('Pulso local finalizado', false, { keepEnabled: this.enablement === 'latch' }); }, CONFIG.simulatedPulseMs);
  }

  async dispatch(code, source = 'gesture') {
    const command = assertUsableCommand(this.catalog.resolveByCode(code), this.vehicleId, { simulated: this.mode === MODES.LOCAL });
    if (Number(code) === CONFIG.stopCode) return this.stop('DETENER', false);
    if (!this.orientationReady) { this.emit(`Comando bloqueado: ${this.orientationBlockReason || 'orientación en transición'} · ${command.nombre}`); return false; }
    if (!this.armed || (this.enablement === 'hold' && !this.hold)) { this.emit(`Comando bloqueado: control deshabilitado · ${command.nombre}`); return false; }
    if (this.mode === MODES.REMOTE_COMMANDS && !this.remoteEnabled) { this.emit(`Comando remoto bloqueado: prueba remota no habilitada · ${command.nombre}`); return false; }
    if (this.mode === MODES.REMOTE_COMMANDS && !this.authorize()) { this.emit(`Comando remoto bloqueado: autorización no vigente · ${command.nombre}`); return false; }
    if (this.logicalActiveCode === Number(code)) return false;
    if (this.inFlight || this.stopInFlight) { this.emit(`Candidato descartado: solicitud anterior pendiente · ${command.nombre}`); return false; }
    this.clearPulseTimer();
    const generation = ++this.generation;
    const abort = new AbortController();
    this.inFlightAbort = abort;
    this.active = command;
    this.logicalActiveCode = Number(code);
    this.lastRequestedCode = Number(code);
    this.lastCode = Number(code);
    this.state = STATES.EXECUTING;
    this.lastCriticalReason = null;
    const operation = (async () => {
      try {
        const response = await this.adapter.sendInitial({ command, vehicleId: this.vehicleId, source, signal: abort.signal });
        if (generation !== this.generation) return false;
        if (!response?.ok) throw new Error('Respuesta de transporte inválida');
        this.lastAcceptedCode = Number(code);
        if (source === 'button' || source === 'shake') this.schedulePulseStop(generation, command);
        this.emit(this.mode === MODES.LOCAL ? 'comando simulado' : 'respuesta REST recibida; evento WSS pendiente');
        return true;
      } catch (error) {
        if (generation === this.generation) this.critical(error?.message ?? 'Fallo de transporte');
        return false;
      } finally {
        if (this.inFlight === operation) { this.inFlight = null; this.inFlightAbort = null; }
      }
    })();
    this.inFlight = operation;
    this.emit(`${source}: ${command.nombre}`);
    return operation;
  }

  onInterpretation(result) {
    if (!result) return;
    this.gestureCandidate = Number.isFinite(Number(result.candidateCode ?? result.code)) ? Number(result.candidateCode ?? result.code) : null;
    if (result.stable === false || result.busy) { this.state = this.armed ? STATES.CONFIRMING : STATES.DISARMED; this.emit(result.reason ?? 'confirmando'); return; }
    const code = Number(result.code ?? result.candidateCode);
    if (!Number.isInteger(code)) return;
    this.validatedGesture = code;
    if (this.neutralRequired && code !== CONFIG.stopCode && !result.explicit) {
      this.emit('Neutral requerida antes de aceptar otro gesto');
      return;
    }
    if (code === CONFIG.stopCode || result.stop || result.interpretation === 'CONFLICT') {
      if (this.neutralRequired && code === CONFIG.stopCode && result.stable !== false) this.neutralRequired = false;
      if (result.stable !== false && (this.active || this.armed || result.explicit)) void this.stop(result.reason ?? 'DETENER', Boolean(result.explicit), { keepEnabled: this.enablement === 'latch' && !result.explicit });
      return;
    }
    if (result.source === 'shake') this.requireNeutral('Sacudida completada; neutral requerida antes de continuar');
    void this.dispatch(code, result.source ?? 'gesture');
  }

  async requestButton(code) { if (code === CONFIG.stopCode) return this.stop('DETENER manual', true); return this.dispatch(code, 'button'); }

  async stop(reason = 'DETENER', explicit = false, { keepEnabled = false, force = false } = {}) {
    const shouldSend = Boolean(explicit || force || this.logicalActiveCode === null || this.logicalActiveCode !== CONFIG.stopCode || this.active);
    if (this.stopInFlight) return this.stopInFlight;
    if (!shouldSend && !this.inFlight) return false;
    this.clearPulseTimer();
    const previous = this.active;
    const pending = this.inFlight;
    const generation = ++this.generation;
    this.active = null;
    this.logicalActiveCode = CONFIG.stopCode;
    this.lastRequestedCode = CONFIG.stopCode;
    this.lastCode = CONFIG.stopCode;
    const operation = (async () => {
      if (pending) await pending.catch(() => {});
      this.state = STATES.STOPPING;
      this.emit(reason);
      try {
        const response = await this.adapter.sendStop({ command: this.catalog.resolveByCode(CONFIG.stopCode), vehicleId: this.vehicleId });
        if (response?.ok) this.lastAcceptedCode = CONFIG.stopCode;
      } catch (error) {
        this.log.add('error', this.mode === MODES.LOCAL ? 'STOP local falló' : 'STOP REST falló', { detail: error?.message });
      } finally {
        this.state = keepEnabled ? STATES.ARMED : STATES.DISARMED;
        if (!keepEnabled) { this.armed = false; this.hold = false; }
        this.emit(keepEnabled ? 'neutral local; control habilitado' : explicit ? 'STOP manual y desarmado' : 'STOP seguro');
      }
      return Boolean(previous || explicit || force || shouldSend);
    })();
    this.stopInFlight = operation;
    try { return await operation; } finally { if (this.stopInFlight === operation) this.stopInFlight = null; }
  }

  recordWssEvent(event) { this.lastWssEvent = event ? { ...event } : null; this.emit('evento WSS recibido; no genera REST'); }

  critical(reason) {
    if (this.incidentActive && (this.stopInFlight || (!this.armed && !this.active))) return false;
    this.incidentActive = true;
    this.clearPulseTimer();
    this.inFlightAbort?.abort();
    const remote = this.mode === MODES.REMOTE_COMMANDS;
    this.orientationReady = false;
    this.orientationBlockReason = reason;
    this.lastCriticalReason = reason;
    this.gestureCandidate = null;
    this.validatedGesture = null;
    this.generation += 1;
    this.active = null;
    this.logicalActiveCode = CONFIG.stopCode;
    this.lastRequestedCode = CONFIG.stopCode;
    this.armed = false;
    this.hold = false;
    this.state = STATES.DISARMED;
    this.emit(reason);
    if (remote) this.onSafety(reason, this.mode);
    else void this.stop(reason, false, { force: true }).catch(() => {});
    return true;
  }

  setRemoteEnabled(value) {
    this.remoteEnabled = Boolean(value);
    if (!this.remoteEnabled && this.mode === MODES.REMOTE_COMMANDS) { this.mode = MODES.LOCAL; this.adapter = this.localAdapter; this.armed = false; this.hold = false; this.emit('Prueba remota deshabilitada; modo local bloqueado hasta nueva selección'); }
    return this.remoteEnabled;
  }

  setMode(mode) {
    if (mode === MODES.LOCAL) { this.mode = MODES.LOCAL; this.adapter = this.localAdapter; this.remoteEnabled = false; this.emit('modo local'); return true; }
    if (mode === MODES.REMOTE_COMMANDS && this.remoteEnabled && this.remoteAdapter) { this.mode = mode; this.adapter = this.remoteAdapter; this.emit('modo remoto sin carrito'); return true; }
    this.critical('Modo remoto requiere autorización explícita y transporte preparado');
    return false;
  }

  dispose() { this.critical('dispose'); }
}
