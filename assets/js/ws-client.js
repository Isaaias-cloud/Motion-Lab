import { CONFIG, wsPath } from './config.js';
import { sanitize } from './event-log.js';

export const KNOWN_EVENTS = Object.freeze(['estado_actual', 'nuevo_movimiento', 'device_connected', 'device_disconnected', 'device_ready', 'estado_ack', 'telemetria_dispositivo', 'error', 'auto_stop', 'demo_stop', 'demo_remota_comando', 'renovacion_autorizacion', 'handshake_ack']);

function readyStateName(value) {
  return ({ 0: 'CONNECTING', 1: 'OPEN', 2: 'CLOSING', 3: 'CLOSED' })[Number(value)] ?? 'UNKNOWN';
}

export class WsClient {
  constructor({ vehicleId = CONFIG.vehicleId, tokenProvider = () => null, WebSocketImpl = globalThis.WebSocket, enabled = CONFIG.remoteDiagnosticsEnabled, onEvent = () => {}, onState = () => {}, onExpired = () => {}, schedule = setTimeout, cancelSchedule = clearTimeout, log = { add() {} } } = {}) {
    this.vehicleId = Number(vehicleId);
    this.tokenProvider = tokenProvider;
    this.WebSocketImpl = WebSocketImpl;
    this.enabled = Boolean(enabled);
    this.onEvent = onEvent;
    this.onState = onState;
    this.onExpired = onExpired;
    this.schedule = schedule === globalThis.setTimeout ? schedule.bind(globalThis) : schedule;
    this.cancelSchedule = cancelSchedule === globalThis.clearTimeout ? cancelSchedule.bind(globalThis) : cancelSchedule;
    this.log = log;
    this.socket = null;
    this.generation = 0;
    this.reconnectTimer = null;
    this.attempt = 0;
    this.lastEvent = null;
    this.lastState = 'blocked';
  }

  remember(type, details = {}) {
    this.lastEvent = { type, at: new Date().toISOString(), ...details };
  }

  diagnostics() {
    const readyState = this.socket?.readyState ?? 3;
    return {
      generation: this.generation,
      readyState,
      readyStateName: readyStateName(readyState),
      attempt: this.attempt,
      reconnectScheduled: this.reconnectTimer !== null,
      lastEvent: this.lastEvent,
      state: this.lastState,
    };
  }

  emitState(state, details = {}) {
    this.lastState = state;
    this.onState({ state, generation: this.generation, readyState: this.socket?.readyState ?? 3, readyStateName: readyStateName(this.socket?.readyState ?? 3), attempt: this.attempt, lastEvent: this.lastEvent, ...details });
  }

  setEnabled(value) { this.enabled = Boolean(value); if (!this.enabled) this.disconnect(); return this.enabled; }

  setVehicle(vehicleId) {
    const next = Number(vehicleId);
    if (!Number.isInteger(next) || next <= 0) throw new Error('Vehículo WSS inválido');
    if (next === this.vehicleId) return this.vehicleId;
    const reconnect = this.enabled;
    this.disconnect(true);
    this.vehicleId = next;
    if (reconnect) this.connect();
    return this.vehicleId;
  }

  connect() {
    if (!this.enabled) { this.emitState('blocked', { reason: 'WSS observador requiere habilitación diagnóstica explícita' }); return false; }
    if (this.socket && this.socket.readyState !== 3) return false;
    if (this.reconnectTimer !== null) { this.cancelSchedule(this.reconnectTimer); this.reconnectTimer = null; }
    if (typeof this.WebSocketImpl !== 'function') throw new Error('WebSocket no disponible');
    let token;
    try { token = this.tokenProvider(); } catch (error) { this.emitState('error', { reason: 'No se pudo obtener el JWT', error: sanitize(error?.message) }); return false; }
    if (!token) { this.emitState('error', { reason: 'JWT ausente' }); return false; }
    this.disconnect(true);
    const generation = ++this.generation;
    this.remember('connect', { generation });
    this.emitState('connecting', { generation });
    let socket;
    try { socket = new this.WebSocketImpl(wsPath(this.vehicleId, token)); } catch (error) {
      this.remember('constructor-error', { generation, reason: sanitize(error?.message) });
      this.emitState('error', { generation, reason: 'No se pudo crear el WebSocket' });
      this.scheduleReconnect();
      return false;
    }
    this.socket = socket;
    socket.addEventListener?.('open', () => {
      if (generation !== this.generation) return;
      this.attempt = 0;
      this.remember('open', { generation, readyState: socket.readyState });
      this.emitState('online', { generation, readyState: socket.readyState });
    });
    socket.addEventListener?.('message', (event) => {
      if (generation !== this.generation) return;
      this.handle(event.data, generation);
    });
    socket.addEventListener?.('error', () => {
      if (generation !== this.generation) return;
      this.remember('error', { generation, readyState: socket.readyState, readyStateName: readyStateName(socket.readyState) });
      this.log.add('warn', 'Error de transporte WSS', this.diagnostics());
      this.emitState('error', { generation, reason: 'Error de transporte', readyState: socket.readyState, readyStateName: readyStateName(socket.readyState) });
    });
    socket.addEventListener?.('close', (event) => {
      if (generation !== this.generation) return;
      const code = Number(event?.code ?? 0);
      const reason = typeof event?.reason === 'string' ? event.reason.slice(0, 160) : '';
      this.remember('close', { generation, code, reason, readyState: socket.readyState, readyStateName: readyStateName(socket.readyState) });
      this.socket = null;
      this.emitState('closed', { generation, code, reason, readyState: 3, readyStateName: 'CLOSED' });
      if ([4401, 4403].includes(code)) { this.onExpired({ code }); return; }
      if (code !== 4409) this.scheduleReconnect();
    });
    return true;
  }

  handle(raw, generation = this.generation) {
    if (generation !== this.generation) return;
    let payload;
    try { payload = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch {
      this.remember('message-invalid-json', { generation });
      this.log.add('warn', 'Evento WSS no JSON descartado', this.diagnostics());
      return;
    }
    if (!payload || typeof payload !== 'object' || typeof payload.event !== 'string' || !Number.isFinite(Number(payload.id_vehiculo)) || Number(payload.id_vehiculo) !== this.vehicleId || !KNOWN_EVENTS.includes(payload.event)) {
      this.remember('message-discarded', { generation, event: payload?.event ?? null });
      this.log.add('warn', 'Evento WSS descartado', { payload: sanitize(payload), wss: this.diagnostics() });
      return;
    }
    this.lastEvent = { type: 'message', event: payload.event, at: new Date().toISOString(), generation };
    try { this.onEvent(payload); } catch (error) {
      this.remember('message-handler-error', { generation, event: payload.event, reason: sanitize(error?.message) });
      this.log.add('error', 'Excepción al procesar evento WSS', { event: payload.event, reason: sanitize(error?.message), wss: this.diagnostics() });
      this.emitState('message-error', { generation, reason: 'Excepción al procesar evento WSS', readyState: this.socket?.readyState ?? 3 });
    }
  }

  scheduleReconnect() {
    if (!this.enabled || this.reconnectTimer !== null || this.attempt >= CONFIG.wsReconnectMaxAttempts) return;
    const delay = Math.min(CONFIG.wsReconnectBaseMs * 2 ** this.attempt, CONFIG.wsReconnectMaxMs);
    this.attempt += 1;
    this.remember('reconnect-scheduled', { delayMs: delay, attempt: this.attempt });
    this.emitState('reconnecting', { delayMs: delay, attempt: this.attempt, readyState: 3, readyStateName: 'CLOSED' });
    let firedSynchronously = false;
    const reconnect = () => { firedSynchronously = true; this.reconnectTimer = null; this.connect(); };
    const timer = this.schedule(reconnect, delay);
    if (!firedSynchronously) this.reconnectTimer = timer;
  }

  disconnect(silent = false) {
    this.generation += 1;
    if (this.reconnectTimer !== null) this.cancelSchedule(this.reconnectTimer);
    this.reconnectTimer = null;
    const socket = this.socket;
    this.socket = null;
    try { socket?.close?.(1000, 'cierre local'); } catch { /* no-op */ }
    this.remember('disconnect', { reason: 'Cierre local' });
    if (!silent) this.emitState('closed', { reason: 'Cierre local', readyState: 3, readyStateName: 'CLOSED' });
  }

  isOpen() { return this.socket?.readyState === 1; }
}
