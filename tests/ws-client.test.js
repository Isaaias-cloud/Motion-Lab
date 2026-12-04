import test from 'node:test';
import assert from 'node:assert/strict';
import { isWssReadyForRemote } from '../assets/js/authorization.js';
import { WsClient } from '../assets/js/ws-client.js';

class FakeWebSocket {
  static instances = [];
  constructor(url) { this.url = url; this.listeners = new Map(); this.readyState = 0; FakeWebSocket.instances.push(this); }
  addEventListener(name, listener) { this.listeners.set(name, listener); }
  emit(name, value = {}) { if (name === 'open') this.readyState = 1; if (name === 'close') this.readyState = 3; this.listeners.get(name)?.(value); }
  close() { this.readyState = 3; }
}

test('WSS real permanece bloqueado en ES-03', () => {
  const states = []; const ws = new WsClient({ enabled: false, onState: (state) => states.push(state) });
  assert.equal(ws.connect(), false);
  assert.equal(states.at(-1).state, 'blocked');
});

test('filtra eventos de otro vehículo', () => {
  const events = []; const ws = new WsClient({ enabled: false, onEvent: (event) => events.push(event) });
  ws.handle(JSON.stringify({ event: 'estado_actual', id_vehiculo: 2 }));
  ws.handle(JSON.stringify({ event: 'estado_actual', id_vehiculo: 1 }));
  assert.equal(events.length, 1);
});

test('observador WSS autenticado usa JWT, filtra mensajes y no reconecta por JWT expirado', () => {
  const events = []; const states = []; const expired = [];
  const ws = new WsClient({ enabled: true, vehicleId: 1, tokenProvider: () => 'test-jwt', WebSocketImpl: FakeWebSocket, onEvent: (event) => events.push(event), onState: (state) => states.push(state), onExpired: (info) => expired.push(info) });
  assert.equal(ws.connect(), true);
  const socket = FakeWebSocket.instances.at(-1);
  assert.match(socket.url, /\/ws\/vehiculo\/1\?token=test-jwt$/);
  socket.emit('open');
  socket.emit('message', { data: JSON.stringify({ event: 'estado_actual', id_vehiculo: 1, conectado: false }) });
  socket.emit('message', { data: JSON.stringify({ event: 'nuevo_movimiento', id_vehiculo: 2 }) });
  socket.emit('close', { code: 4401 });
  assert.equal(events.length, 1);
  assert.equal(expired.at(-1).code, 4401);
  assert.equal(states.at(-1).state, 'closed');
});

test('WSS abierto queda listo sin hardware ni mensajes recientes', () => {
  const events = []; const states = [];
  const ws = new WsClient({ vehicleId: 1, enabled: true, tokenProvider: () => 'test-jwt', WebSocketImpl: FakeWebSocket, onEvent: (event) => events.push(event), onState: (state) => states.push(state) });
  ws.connect();
  const socket = FakeWebSocket.instances.at(-1);
  socket.emit('open');
  assert.equal(ws.isOpen(), true);
  assert.equal(states.at(-1).state, 'online');
  assert.equal(events.length, 0);
  assert.equal(isWssReadyForRemote({ authenticated: true, wssState: 'CONNECTED', socketOpen: ws.isOpen(), selectedVehicleId: 1, socketVehicleId: ws.vehicleId }), true);
  socket.emit('message', { data: JSON.stringify({ event: 'estado_actual', id_vehiculo: 1, conectado: false }) });
  assert.equal(events.length, 1);
  assert.equal(ws.isOpen(), true);
});

test('un error WSS con socket OPEN queda diagnosticado sin marcar pérdida real', () => {
  FakeWebSocket.instances = [];
  const states = []; const logs = [];
  const ws = new WsClient({ vehicleId: 1, enabled: true, tokenProvider: () => 'test-jwt', WebSocketImpl: FakeWebSocket, onState: (state) => states.push(state), log: { add: (...entry) => logs.push(entry) } });
  ws.connect();
  const socket = FakeWebSocket.instances.at(-1);
  socket.emit('open');
  socket.emit('error');
  assert.equal(ws.isOpen(), true);
  assert.equal(states.at(-1).state, 'error');
  assert.equal(states.at(-1).readyStateName, 'OPEN');
  assert.equal(ws.diagnostics().lastEvent.type, 'error');
  assert.equal(logs.at(-1)[1], 'Error de transporte WSS');
});

test('callbacks de una generación anterior se ignoran después de cambiar vehículo', () => {
  FakeWebSocket.instances = [];
  const events = []; const states = [];
  const ws = new WsClient({ vehicleId: 1, enabled: true, tokenProvider: () => 'test-jwt', WebSocketImpl: FakeWebSocket, onEvent: (event) => events.push(event), onState: (state) => states.push(state) });
  ws.connect();
  const first = FakeWebSocket.instances[0];
  ws.setVehicle(2);
  const second = FakeWebSocket.instances[1];
  first.emit('open');
  first.emit('message', { data: JSON.stringify({ event: 'estado_actual', id_vehiculo: 1 }) });
  first.emit('close', { code: 1006, reason: 'stale' });
  assert.equal(events.length, 0);
  second.emit('open');
  second.emit('message', { data: JSON.stringify({ event: 'estado_actual', id_vehiculo: 2 }) });
  assert.equal(events.length, 1);
  assert.equal(states.filter((state) => state.state === 'online').length, 1);
});

test('reconexión pendiente no crea sockets duplicados al conectarse manualmente', () => {
  FakeWebSocket.instances = [];
  const scheduled = [];
  const ws = new WsClient({ vehicleId: 1, enabled: true, tokenProvider: () => 'test-jwt', WebSocketImpl: FakeWebSocket, schedule: (callback) => { scheduled.push(callback); return scheduled.length; }, cancelSchedule: () => {} });
  ws.connect();
  const first = FakeWebSocket.instances[0];
  first.emit('close', { code: 1006 });
  assert.equal(scheduled.length, 1);
  assert.equal(ws.connect(), true);
  assert.equal(FakeWebSocket.instances.length, 2);
  scheduled[0]();
  assert.equal(FakeWebSocket.instances.length, 2);
});

test('una excepción del callback de mensaje se diagnostica sin recrear el socket abierto', () => {
  FakeWebSocket.instances = [];
  const states = []; const logs = [];
  const ws = new WsClient({ vehicleId: 1, enabled: true, tokenProvider: () => 'test-jwt', WebSocketImpl: FakeWebSocket, onEvent: () => { throw new Error('fallo simulado de UI'); }, onState: (state) => states.push(state), log: { add: (...entry) => logs.push(entry) } });
  ws.connect();
  const socket = FakeWebSocket.instances[0];
  socket.emit('open');
  socket.emit('message', { data: JSON.stringify({ event: 'estado_actual', id_vehiculo: 1 }) });
  assert.equal(ws.isOpen(), true);
  assert.equal(FakeWebSocket.instances.length, 1);
  assert.equal(states.at(-1).state, 'message-error');
  assert.equal(logs.at(-1)[1], 'Excepción al procesar evento WSS');
});
