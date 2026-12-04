import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, ApiError } from '../assets/js/api-client.js';
import { AuthSession } from '../assets/js/auth-session.js';
import { EventLog } from '../assets/js/event-log.js';
import { WsClient } from '../assets/js/ws-client.js';

test('la sesión mantiene tokens en memoria, consulta identidad y limpia al salir', async () => {
  const calls = [];
  const api = {
    async login(email, password) { calls.push(['login', email, password]); return { access_token: 'access-test-value', refresh_token: 'refresh-test-value', token_type: 'bearer', expires_in: 900 }; },
    async refresh(token) { calls.push(['refresh', token]); return { access_token: 'access-test-value-2', refresh_token: 'refresh-test-value-2', token_type: 'bearer', expires_in: 900 }; },
    async me() { calls.push(['me']); return { id_usuario: 7, email: 'usuario@example.invalid', nombre: 'Usuario de prueba', roles: ['USUARIO'], activo: true, email_verificado: true }; },
    async logout(token) { calls.push(['logout', token]); },
  };
  const session = new AuthSession({ api, schedule: () => 1, cancelSchedule: () => {} });
  const profile = await session.login('usuario@example.invalid', 'valor-solo-prueba');
  assert.equal(profile.nombre, 'Usuario de prueba');
  assert.equal(session.isAuthenticated(), true);
  assert.equal(session.getAccessToken(), 'access-test-value');
  await session.refresh();
  assert.equal(session.getAccessToken(), 'access-test-value-2');
  await session.logout();
  assert.equal(session.isAuthenticated(), false);
  assert.equal(session.getAccessToken(), null);
  assert.deepEqual(calls.map(([name]) => name), ['login', 'me', 'refresh', 'logout']);
});

test('los recursos autenticados usan GET separados y nunca envían codigo como id_comando', async () => {
  const requests = [];
  const api = new ApiClient({ allowRemote: true, getAccessToken: () => 'access-test-value', fetchImpl: async (url, options) => {
    requests.push({ url, options });
    const path = new URL(url).pathname;
    const payload = path === '/me/vehiculos' ? [{ id_vehiculo: 4, vehiculo_nombre: 'Unidad de prueba', acceso_tipo: 'PROPIETARIO' }]
      : path.includes('/comandos/') ? [{ id_comando: 41, id_vehiculo: 4, codigo: 0, nombre: 'DETENER', activo: true }, { id_comando: 42, id_vehiculo: 4, codigo: 1, nombre: 'AVANZAR', activo: true }]
        : path.includes('/estado/') ? { id_vehiculo: 4, id_comando: 41, conectado: false }
          : [{ id_historial: 1, id_vehiculo: 4, codigo: 0 }];
    return new Response(JSON.stringify(payload), { status: 200 });
  } });
  assert.equal((await api.authorizedVehicles())[0].id_vehiculo, 4);
  assert.equal((await api.commands(4))[1].id_comando, 42);
  assert.equal((await api.state(4)).conectado, false);
  assert.equal((await api.history(4))[0].codigo, 0);
  assert.deepEqual(requests.map(({ url }) => new URL(url).pathname), ['/me/vehiculos', '/comandos/vehiculo/4', '/estado/vehiculo/4', '/vehiculos/4/historial']);
  assert.ok(requests.every(({ options }) => options.method === 'GET' && options.headers.Authorization === 'Bearer access-test-value'));
});

test('la escritura remota permanece bloqueada aunque el diagnóstico esté habilitado', async () => {
  const api = new ApiClient({ allowRemote: true, allowCommands: false, fetchImpl: async () => { throw new Error('No debe llamarse'); } });
  await assert.rejects(() => api.sendCommand(4, { id_comando: 41, conectado: false, origen: 'DIAGNOSTICO' }), (error) => error instanceof ApiError && /bloqueadas/.test(error.message));
});

test('la bitácora elimina credenciales de prueba y no conserva claves sensibles', () => {
  const log = new EventLog();
  const item = log.add('warn', 'fallo de autenticación', { email: 'usuario@example.invalid', password: 'valor-solo-prueba', access_token: 'access-test-value', detail: 'diagnostic-only' });
  assert.equal(item.details.password, undefined);
  assert.equal(item.details.access_token, undefined);
  assert.equal(item.details.detail, 'diagnostic-only');
});

class FakeWebSocket {
  static instances = [];
  constructor(url) { this.url = url; this.listeners = new Map(); this.readyState = 0; FakeWebSocket.instances.push(this); }
  addEventListener(name, listener) { this.listeners.set(name, listener); }
  emit(name, value = {}) { this.listeners.get(name)?.(value); }
  close() { this.readyState = 3; }
}

test('WSS observador usa solo JWT, filtra vehículo y reconecta un cierre 1006 sin atribuir causa', () => {
  FakeWebSocket.instances = [];
  const events = []; const states = [];
  const ws = new WsClient({ vehicleId: 4, enabled: true, tokenProvider: () => 'access-test-value', WebSocketImpl: FakeWebSocket, schedule: (callback) => { callback(); return 1; }, cancelSchedule: () => {}, onEvent: (event) => events.push(event), onState: (state) => states.push(state) });
  assert.equal(ws.connect(), true);
  const first = FakeWebSocket.instances[0];
  assert.match(first.url, /\/ws\/vehiculo\/4\?token=access-test-value$/);
  assert.doesNotMatch(first.url, /device_token/);
  first.emit('open');
  first.emit('message', { data: JSON.stringify({ event: 'demo_remota_comando', id_vehiculo: 4, id_comando: 42 }) });
  first.emit('message', { data: JSON.stringify({ event: 'estado_actual', id_vehiculo: 9 }) });
  first.emit('close', { code: 1006 });
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'demo_remota_comando');
  assert.equal(states.some((state) => state.state === 'closed' && state.code === 1006), true);
  assert.equal(FakeWebSocket.instances.length, 2);
  ws.setEnabled(false);
});
