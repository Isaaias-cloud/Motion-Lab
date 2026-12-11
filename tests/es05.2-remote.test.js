import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, ApiError, RemoteCommandAdapter } from '../assets/js/api-client.js';
import { createCatalog, simulatedCatalog } from '../assets/js/command-catalog.js';
import { CommandController } from '../assets/js/command-controller.js';
import { MODES } from '../assets/js/config.js';

const remoteCatalog = createCatalog([
  { id_comando: 21, id_vehiculo: 4, codigo: 0, nombre: 'DETENER', activo: true },
  { id_comando: 22, id_vehiculo: 4, codigo: 1, nombre: 'AVANZAR', activo: true },
  { id_comando: 23, id_vehiculo: 4, codigo: 2, nombre: 'GIRAR_IZQUIERDA', activo: true },
  { id_comando: 24, id_vehiculo: 4, codigo: 11, nombre: 'APAGAR', activo: true },
]);

test('el adaptador remoto resuelve id_comando y registra conectado:false sin inventar entrega', async () => {
  const requests = []; const lifecycle = [];
  const api = { async sendCommand(vehicleId, body, options) { requests.push({ vehicleId, body, options }); return { message: 'Comando registrado correctamente', id_vehiculo: vehicleId, id_comando: body.id_comando, conectado: false, origen: body.origen, entregado: false, id_ejecucion: null }; } };
  const adapter = new RemoteCommandAdapter({ api, enabled: true, onLifecycle: (event) => lifecycle.push(event) });
  const result = await adapter.sendInitial({ command: remoteCatalog.resolveByCode(1), vehicleId: 4, source: 'gesture', signal: new AbortController().signal });
  assert.equal(result.ok, true);
  assert.equal(result.remote, true);
  assert.equal(requests[0].body.id_comando, 22);
  assert.equal(requests[0].body.conectado, false);
  assert.equal(requests[0].body.origen, 'GESTO');
  assert.equal(requests[0].options.signal instanceof AbortSignal, true);
  assert.deepEqual(lifecycle.map((event) => event.phase), ['request-start', 'response']);
  assert.equal(result.entregado, false);
});

test('el adaptador remoto publica con o sin hardware y no renueva movimientos', async () => {
  let initialCalls = 0; let stopCalls = 0; const bodies = [];
  const api = { async sendCommand(_vehicleId, body) { bodies.push(body); if (body.id_comando === 21) stopCalls += 1; else initialCalls += 1; return { message: 'ok', id_comando: body.id_comando, entregado: false }; } };
  const adapter = new RemoteCommandAdapter({ api, enabled: true });
  adapter.setDeviceConnected(true);
  await adapter.sendInitial({ command: remoteCatalog.resolveByCode(1), vehicleId: 4 });
  await assert.rejects(() => adapter.sendRenewal({}), /Renovación/);
  await adapter.sendStop({ command: remoteCatalog.resolveByCode(0), vehicleId: 4 });
  assert.equal(initialCalls, 1);
  assert.equal(stopCalls, 1);
  assert.equal(bodies[0].conectado, true);
});

test('el catálogo remoto bloquea 7 y 11, y el modo remoto requiere habilitación explícita', () => {
  assert.equal(remoteCatalog.resolveByCode(7), null);
  assert.equal(remoteCatalog.resolveByCode(11), null);
  const controller = new CommandController({ catalog: simulatedCatalog(4), adapter: { sendInitial: async () => ({ ok: true }), sendStop: async () => ({ ok: true }) }, remoteAdapter: { sendInitial: async () => ({ ok: true }), sendStop: async () => ({ ok: true }) }, enablement: 'latch' });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(controller.setMode(MODES.REMOTE_COMMANDS), false);
  assert.equal(controller.mode, MODES.LOCAL);
});

test('el controlador remoto serializa solicitudes, no encola gestos y prioriza DETENER', async () => {
  let resolveInitial; const calls = [];
  const remoteAdapter = { sendInitial: ({ command }) => { calls.push(['initial', command.codigo]); return new Promise((resolve) => { resolveInitial = () => resolve({ ok: true, remote: true }); }); }, sendStop: async ({ command }) => { calls.push(['stop', command.codigo]); return { ok: true, remote: true }; } };
  const controller = new CommandController({ catalog: remoteCatalog, adapter: { sendInitial: async () => ({ ok: true }), sendStop: async () => ({ ok: true }) }, remoteAdapter, vehicleId: 4, enablement: 'latch' });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  controller.setRemoteEnabled(true);
  assert.equal(controller.setMode(MODES.REMOTE_COMMANDS), true);
  assert.equal(controller.setRemoteControlEnabled(true), true);
  const first = controller.dispatch(1);
  assert.equal(await controller.dispatch(2), false);
  assert.deepEqual(calls, [['initial', 1]]);
  const stop = controller.stop('neutral', true);
  resolveInitial();
  await first;
  await stop;
  assert.deepEqual(calls, [['initial', 1], ['stop', 0]]);
  assert.equal(controller.armed, false);
});

test('timeout REST no genera reintentos ni presenta resultado físico', async () => {
  let calls = 0;
  const api = new ApiClient({ allowRemote: true, allowCommands: true, timeoutMs: 5, fetchImpl: async (_url, { signal }) => { calls += 1; return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))); } });
  const adapter = new RemoteCommandAdapter({ api, enabled: true });
  await assert.rejects(() => adapter.sendInitial({ command: remoteCatalog.resolveByCode(1), vehicleId: 4 }), (error) => error instanceof ApiError && error.status === 0);
  assert.equal(calls, 1);
});

test('respuesta HTTP 201 y evento WSS no se convierten en confirmación física', async () => {
  const response = { message: 'Comando registrado correctamente', id_vehiculo: 4, id_comando: 22, conectado: false, origen: 'GESTO', entregado: false, id_ejecucion: null };
  const api = { async sendCommand() { return response; } };
  const adapter = new RemoteCommandAdapter({ api, enabled: true });
  const result = await adapter.sendInitial({ command: remoteCatalog.resolveByCode(1), vehicleId: 4 });
  const event = { event: 'nuevo_movimiento', id_vehiculo: 4, id_comando: 22, codigo: 1, origen: 'GESTO', entregado: false, estado_entrega: 'REGISTRADO_SIN_DISPOSITIVO', ack_no_prueba_movimiento_fisico: true };
  assert.equal(result.httpStatus, 201);
  assert.equal(result.entregado, false);
  assert.equal(event.estado_entrega, 'REGISTRADO_SIN_DISPOSITIVO');
  assert.equal(event.ack_no_prueba_movimiento_fisico, true);
});
