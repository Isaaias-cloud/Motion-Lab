import test from 'node:test';
import assert from 'node:assert/strict';
import { WsClient } from '../assets/js/ws-client.js';

test('WSS real permanece bloqueado en ES-02', () => {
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
