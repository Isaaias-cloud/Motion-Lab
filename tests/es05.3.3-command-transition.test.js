import test from 'node:test';
import assert from 'node:assert/strict';
import { CommandController } from '../assets/js/command-controller.js';
import { MODES } from '../assets/js/config.js';
import { simulatedCatalog } from '../assets/js/command-catalog.js';

const tick = () => new Promise((resolve) => setImmediate(resolve));

function createRemoteController({ sendInitial, sendStop, onSafety = () => {}, authorize = () => true } = {}) {
  const calls = [];
  const adapter = {
    async sendInitial(payload) {
      calls.push({ kind: 'initial', code: payload.command.codigo });
      return sendInitial ? sendInitial(payload) : { ok: true };
    },
    async sendStop(payload) {
      calls.push({ kind: 'stop', code: payload.command.codigo });
      return sendStop ? sendStop(payload) : { ok: true };
    },
  };
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter, remoteAdapter: adapter, enablement: 'latch', authorize, onSafety });
  controller.setRemoteEnabled(true);
  controller.setMode(MODES.REMOTE_COMMANDS);
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  controller.setRemoteControlEnabled(true);
  return { controller, calls };
}

test('neutral sostenido durante 60 muestras genera un único DETENER inicial', async () => {
  const { controller, calls } = createRemoteController();
  for (let index = 0; index < 60; index += 1) {
    controller.onInterpretation({ code: 0, stable: true, reason: 'Neutral' });
    await tick();
  }
  assert.deepEqual(calls.map((call) => call.code), [0]);
});

test('AVANZAR sostenido durante 10 segundos genera una única solicitud', async () => {
  const { controller, calls } = createRemoteController();
  controller.onInterpretation({ code: 0, stable: true, reason: 'Neutral' });
  await tick();
  for (let index = 0; index < 600; index += 1) {
    controller.onInterpretation({ code: 1, stable: true, reason: 'Avanzar validado' });
    await tick();
  }
  assert.deepEqual(calls.map((call) => call.code), [0, 1]);
});

test('las transiciones neutral → avanzar → neutral → avanzar producen 0, 1, 0, 1', async () => {
  const { controller, calls } = createRemoteController();
  for (const code of [0, 1, 0, 1, 0]) {
    controller.onInterpretation({ code, stable: true, reason: code === 0 ? 'Neutral' : 'Gesto validado' });
    await tick();
  }
  assert.deepEqual(calls.map((call) => call.code), [0, 1, 0, 1, 0]);
});

test('las muestras repetidas no duplican una solicitud REST pendiente y DETENER tiene prioridad', async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const { controller, calls } = createRemoteController({ sendInitial: () => pending });
  controller.onInterpretation({ code: 1, stable: true, reason: 'Avanzar validado' });
  for (let index = 0; index < 20; index += 1) controller.onInterpretation({ code: 1, stable: true, reason: 'Avanzar sostenido' });
  assert.deepEqual(calls.map((call) => call.code), [1]);
  controller.onInterpretation({ code: 0, stable: true, reason: 'Neutral' });
  for (let index = 0; index < 20; index += 1) controller.onInterpretation({ code: 0, stable: true, reason: 'Neutral sostenido' });
  assert.deepEqual(calls.map((call) => call.code), [1]);
  release({ ok: true });
  await tick();
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [1, 0]);
});

test('candidatos transitorios y eventos WSS no generan solicitudes REST', async () => {
  const { controller, calls } = createRemoteController();
  for (let index = 0; index < 50; index += 1) controller.onInterpretation({ code: 1, candidateCode: 1, stable: false, reason: 'confirmando' });
  for (let index = 0; index < 50; index += 1) controller.recordWssEvent({ event: 'nuevo_movimiento', id_vehiculo: 1, codigo: 1 });
  await tick();
  assert.deepEqual(calls, []);
});

test('cada nuevo envío remoto reevalúa la autorización vigente', async () => {
  let authorized = false;
  const { controller, calls } = createRemoteController({ authorize: () => authorized });
  controller.onInterpretation({ code: 1, stable: true, reason: 'bloqueado' });
  await tick();
  assert.deepEqual(calls, []);
  authorized = true;
  controller.onInterpretation({ code: 1, stable: true, reason: 'autorizado' });
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [1]);
});

test('un botón temporizado envía una orden y un DETENER, y permite otra activación posterior', async () => {
  let scheduled;
  const { controller, calls } = createRemoteController();
  controller.schedule = (callback) => { scheduled = callback; return callback; };
  assert.equal(await controller.requestButton(12), true);
  assert.deepEqual(calls.map((call) => call.code), [12]);
  scheduled();
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [12, 0]);
  assert.equal(await controller.requestButton(12), true);
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [12, 0, 12]);
});

test('una sacudida remota usa código 5, finaliza con un DETENER y exige neutral', async () => {
  let scheduled;
  const { controller, calls } = createRemoteController();
  controller.schedule = (callback) => { scheduled = callback; return callback; };
  controller.onInterpretation({ code: 5, name: 'ACTIVAR_RUIDO', stable: true, source: 'shake', reason: 'Sacudida reconocida' });
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [5]);
  assert.equal(controller.neutralRequired, true);
  controller.onInterpretation({ code: 1, stable: true, source: 'orientation', reason: 'Movimiento previo' });
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [5]);
  scheduled();
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [5, 0]);
  controller.onInterpretation({ code: 0, stable: true, source: 'orientation', reason: 'Neutral' });
  controller.onInterpretation({ code: 1, stable: true, source: 'orientation', reason: 'Nuevo movimiento' });
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [5, 0, 1]);
});

test('una pérdida crítica deshabilita una sola vez y la recuperación permite habilitación manual sin rearme', async () => {
  let safetyCalls = 0;
  const { controller, calls } = createRemoteController({ onSafety: () => { safetyCalls += 1; } });
  assert.equal(controller.armed, true);
  assert.equal(controller.critical('WSS cerrado'), true);
  assert.equal(controller.critical('WSS cerrado nuevamente'), false);
  assert.equal(controller.armed, false);
  assert.equal(safetyCalls, 1);
  assert.deepEqual(calls, []);
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  controller.setOrientationReady(true, 'WSS recuperado');
  assert.equal(controller.armed, false);
  assert.equal(controller.setRemoteControlEnabled(true), true);
  controller.onInterpretation({ code: 0, stable: true, reason: 'Neutral requerido' });
  await tick();
  controller.onInterpretation({ code: 1, stable: true, reason: 'Avanzar posterior a recuperación' });
  await tick();
  assert.deepEqual(calls.map((call) => call.code), [0, 1]);
});

test('el estado expuesto diferencia candidato, validación, solicitud, aceptación y evento WSS', async () => {
  const states = [];
  const { controller } = createRemoteController();
  controller.onState = (state) => states.push(state);
  controller.onInterpretation({ code: 1, candidateCode: 1, stable: false, reason: 'confirmando' });
  assert.equal(states.at(-1).candidate, 1);
  assert.equal(states.at(-1).validated, null);
  controller.onInterpretation({ code: 1, candidateCode: 1, stable: true, reason: 'validado' });
  assert.equal(controller.lastRequestedCode, 1);
  assert.equal(controller.inFlight !== null, true);
  await tick();
  assert.equal(controller.lastAcceptedCode, 1);
  controller.recordWssEvent({ event: 'nuevo_movimiento', id_vehiculo: 1, codigo: 1 });
  assert.equal(controller.lastWssEvent.event, 'nuevo_movimiento');
});
