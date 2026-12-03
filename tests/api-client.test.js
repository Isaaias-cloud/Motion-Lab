import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, ApiError } from '../assets/js/api-client.js';

test('valida respuestas de salud con fetch inyectado', async () => {
  const api = new ApiClient({ fetchImpl: async () => new Response(JSON.stringify({ status: 'ok', version: '2.1.0' }), { status: 200 }) });
  assert.equal((await api.health()).status, 'ok');
});

test('bloquea escrituras remotas independientemente de la interfaz', async () => {
  const api = new ApiClient({ fetchImpl: async () => { throw new Error('No debe llamarse'); }, allowRemote: false });
  await assert.rejects(() => api.sendCommand(1, { id_comando: 1 }), (error) => error instanceof ApiError && /bloqueadas/.test(error.message));
});
