import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, ApiError } from '../assets/js/api-client.js';

test('valida respuestas de salud con fetch inyectado', async () => {
  const api = new ApiClient({ allowRemote: true, fetchImpl: async () => new Response(JSON.stringify({ status: 'ok', version: '2.1.0' }), { status: 200 }) });
  assert.equal((await api.health()).status, 'ok');
});

test('bloquea diagnósticos remotos por defecto', async () => {
  const api = new ApiClient({ fetchImpl: async () => { throw new Error('No debe llamarse'); } });
  await assert.rejects(() => api.healthDb(), (error) => error instanceof ApiError && /bloqueado/.test(error.message));
});

test('prepara el contrato de comando usando id_comando y no codigo', async () => {
  let request;
  const api = new ApiClient({ allowRemote: true, allowCommands: true, fetchImpl: async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ message: 'Comando registrado correctamente', id_comando: 25, entregado: false }), { status: 201 });
  } });
  await api.sendCommand(1, { id_comando: 25, conectado: true, origen: 'MANUAL' });
  assert.match(request.url, /\/vehiculos\/1\/comando$/);
  assert.deepEqual(JSON.parse(request.options.body), { id_comando: 25, conectado: true, origen: 'MANUAL' });
});

test('bloquea escrituras remotas independientemente de la interfaz', async () => {
  const api = new ApiClient({ fetchImpl: async () => { throw new Error('No debe llamarse'); }, allowRemote: false });
  await assert.rejects(() => api.sendCommand(1, { id_comando: 1 }), (error) => error instanceof ApiError && /bloqueadas/.test(error.message));
});
