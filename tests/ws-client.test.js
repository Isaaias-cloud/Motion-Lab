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
