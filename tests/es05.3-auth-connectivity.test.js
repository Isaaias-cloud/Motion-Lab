import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthSession } from '../assets/js/auth-session.js';
import { Connectivity, serviceIndicatorTone } from '../assets/js/connectivity.js';
import { isWssReadyForRemote, selectInitialVehicle } from '../assets/js/authorization.js';
import { WsClient } from '../assets/js/ws-client.js';

test('el login conserva la sesión en memoria y programa la expiración dinámica del servidor', async () => {
  let scheduledMs = null;
  const api = {
    async login() { return { access_token: 'access-test-value', refresh_token: 'refresh-test-value', expires_in: 240 }; },
    async me() { return { id_usuario: 7, email: 'usuario@example.invalid', nombre: 'Usuario de prueba' }; },
  };
  const session = new AuthSession({ api, schedule: (_callback, ms) => { scheduledMs = ms; return 1; }, cancelSchedule: () => {} });
  await session.login('usuario@example.invalid', 'valor-solo-prueba');
  assert.equal(session.isAuthenticated(), true);
  assert.equal(session.getAccessToken(), 'access-test-value');
  assert.ok(scheduledMs > 200000 && scheduledMs < 220000);
  assert.equal(Object.prototype.hasOwnProperty.call(session.tokens, 'password'), false);
});

test('el login conserva el contexto de setTimeout nativo del navegador', async () => {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  let nativeCalls = 0; let clearCalls = 0;
  function strictNativeSetTimeout() {
    if (this !== globalThis) throw new TypeError('Illegal invocation');
    nativeCalls += 1;
    return 1;
  }
  function strictNativeClearTimeout() {
    if (this !== globalThis) throw new TypeError('Illegal invocation');
    clearCalls += 1;
  }
  globalThis.setTimeout = strictNativeSetTimeout;
  globalThis.clearTimeout = strictNativeClearTimeout;
  try {
    const api = { async login() { return { access_token: 'access-test-value', refresh_token: 'refresh-test-value', expires_in: 240 }; }, async me() { return { id_usuario: 7 }; } };
    const session = new AuthSession({ api });
    await session.login('usuario@example.invalid', 'valor-solo-prueba');
    assert.equal(nativeCalls, 1);
    session.clear();
    assert.equal(clearCalls, 1);
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
});

test('un login inválido no deja tokens ni acceso autenticado', async () => {
  const api = { async login() { throw new Error('Credenciales inválidas'); } };
  const session = new AuthSession({ api, schedule: () => 1, cancelSchedule: () => {} });
  await assert.rejects(() => session.login('usuario@example.invalid', 'incorrecta'), /Credenciales inválidas/);
  assert.equal(session.isAuthenticated(), false);
  assert.equal(session.getAccessToken(), null);
});

test('la comprobación automática separa API y RDS y evita solicitudes simultáneas', async () => {
  const calls = []; let releaseHealth;
  const api = {
    health: async () => { calls.push('health'); return new Promise((resolve) => { releaseHealth = resolve; }); },
    healthDb: async () => { calls.push('healthDb'); return { status: 'ok', rds: 'connected' }; },
  };
  const changes = [];
  const connectivity = new Connectivity({ api, onChange: (state) => changes.push({ ...state }) });
  const first = connectivity.check({ allowRemote: true });
  const second = connectivity.check({ allowRemote: true });
  assert.deepEqual(calls, ['health']);
  releaseHealth({ status: 'ok' });
  await Promise.all([first, second]);
  assert.deepEqual(calls, ['health', 'healthDb']);
  assert.equal(connectivity.state.api, 'AVAILABLE');
  assert.equal(connectivity.state.rds, 'CONNECTED');
  assert.equal(changes.some((state) => state.api === 'VERIFYING'), true);
  assert.equal(changes.some((state) => state.api === 'AVAILABLE' && state.rds === 'CONNECTED'), true);
});

test('el polling de API/RDS no invalida un WSS abierto durante silencio de mensajes', async () => {
  const api = {
    async health() { return { status: 'ok' }; },
    async healthDb() { return { status: 'ok', rds: 'connected' }; },
  };
  const connectivity = new Connectivity({ api });
  connectivity.set('wss', 'CONNECTED');
  await connectivity.check({ allowRemote: true });
  assert.equal(connectivity.state.wss, 'CONNECTED');
});

test('RDS permanece rojo si falla aunque API esté disponible, y el polling usa 15 segundos', async () => {
  const scheduled = []; let healthCalls = 0;
  const api = {
    async health() { healthCalls += 1; return { status: 'ok' }; },
    async healthDb() { throw new Error('RDS no disponible'); },
  };
  const connectivity = new Connectivity({ api, schedule: (callback, ms) => { scheduled.push({ callback, ms }); return scheduled.length; }, cancelSchedule: () => {} });
  connectivity.startPolling();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(connectivity.state.api, 'AVAILABLE');
  assert.equal(connectivity.state.rds, 'ERROR');
  assert.equal(scheduled[0].ms, 15000);
  assert.equal(healthCalls, 1);
  connectivity.stopPolling();
});

test('el polling conserva el contexto de setTimeout nativo al programar la siguiente comprobación', async () => {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  let nativeCalls = 0; let clearCalls = 0;
  function strictNativeSetTimeout() {
    if (this !== globalThis) throw new TypeError('Illegal invocation');
    nativeCalls += 1;
    return 1;
  }
  function strictNativeClearTimeout() {
    if (this !== globalThis) throw new TypeError('Illegal invocation');
    clearCalls += 1;
  }
  globalThis.setTimeout = strictNativeSetTimeout;
  globalThis.clearTimeout = strictNativeClearTimeout;
  try {
    const api = { async health() { return { status: 'ok' }; }, async healthDb() { return { status: 'ok', rds: 'connected' }; } };
    const connectivity = new Connectivity({ api });
    connectivity.startPolling({ immediate: false });
    assert.equal(nativeCalls, 1);
    connectivity.stopPolling();
    assert.equal(clearCalls, 1);
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
});

test('los indicadores solo son verdes ante estados comprobados', () => {
  assert.equal(serviceIndicatorTone('AVAILABLE', 'AVAILABLE'), 'success');
  assert.equal(serviceIndicatorTone('CONNECTED', 'CONNECTED'), 'success');
  assert.equal(serviceIndicatorTone('VERIFYING', 'AVAILABLE'), 'verifying');
  assert.equal(serviceIndicatorTone('UNVERIFIED', 'AVAILABLE'), 'error');
});

test('selecciona automáticamente el primer vehículo autorizado sin inventar uno', () => {
  const vehicles = [{ id_vehiculo: 8, vehiculo_nombre: 'Unidad 8' }, { id_vehiculo: 9, vehiculo_nombre: 'Unidad 9' }];
  assert.equal(selectInitialVehicle(vehicles).id_vehiculo, 8);
  assert.equal(selectInitialVehicle([{ id_vehiculo: 9 }], 9).id_vehiculo, 9);
  assert.equal(selectInitialVehicle([]), null);
});

test('la autorización WSS coincide con el indicador conectado y no exige mensajes recientes', () => {
  assert.equal(isWssReadyForRemote({ authenticated: true, wssState: 'CONNECTED', socketOpen: true, selectedVehicleId: 4, socketVehicleId: 4 }), true);
  assert.equal(isWssReadyForRemote({ authenticated: true, wssState: 'CONNECTED', socketOpen: false, selectedVehicleId: 4, socketVehicleId: 4 }), false);
  assert.equal(isWssReadyForRemote({ authenticated: true, wssState: 'CONNECTED', socketOpen: true, selectedVehicleId: 4, socketVehicleId: 5 }), false);
  assert.equal(isWssReadyForRemote({ authenticated: true, wssState: 'ERROR', socketOpen: true, selectedVehicleId: 4, socketVehicleId: 4 }), false);
});

test('autenticar y conectar servicios no despacha movimientos automáticamente', async () => {
  let commandCalls = 0;
  const api = {
    async login() { return { access_token: 'access-test-value', refresh_token: 'refresh-test-value', expires_in: 240 }; },
    async me() { return { id_usuario: 7 }; },
    async health() { return { status: 'ok' }; },
    async healthDb() { return { status: 'ok', rds: 'connected' }; },
    async sendCommand() { commandCalls += 1; },
  };
  const session = new AuthSession({ api, schedule: () => 1, cancelSchedule: () => {} });
  const connectivity = new Connectivity({ api });
  await session.login('usuario@example.invalid', 'valor-solo-prueba');
  await connectivity.check({ allowRemote: true });
  assert.equal(commandCalls, 0);
});

class FakeWebSocket {
  static instances = [];
  constructor(url) { this.url = url; this.readyState = 0; this.listeners = new Map(); FakeWebSocket.instances.push(this); }
  addEventListener(name, listener) { this.listeners.set(name, listener); }
  emit(name, value = {}) { if (name === 'open') this.readyState = 1; if (name === 'close') this.readyState = 3; this.listeners.get(name)?.(value); }
  close() { this.readyState = 3; }
}

test('WSS conecta sin dispositivo físico y evita conexiones duplicadas', () => {
  FakeWebSocket.instances = [];
  const states = [];
  const ws = new WsClient({ vehicleId: 4, enabled: true, tokenProvider: () => 'access-test-value', WebSocketImpl: FakeWebSocket, onState: (state) => states.push(state) });
  assert.equal(ws.connect(), true);
  assert.equal(ws.connect(), false);
  assert.equal(FakeWebSocket.instances.length, 1);
  FakeWebSocket.instances[0].emit('open');
  assert.equal(states.at(-1).state, 'online');
  assert.equal(ws.isOpen(), true);
  assert.equal(ws.setVehicle(5), 5);
  assert.equal(FakeWebSocket.instances.length, 2);
  assert.match(FakeWebSocket.instances[1].url, /\/ws\/vehiculo\/5\?token=access-test-value$/);
  ws.setEnabled(false);
});
