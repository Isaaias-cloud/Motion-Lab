import test from 'node:test';
import assert from 'node:assert/strict';
import { SensorManager } from '../assets/js/sensor-manager.js';
import { neutralStats, relativeOrientation } from '../assets/js/calibration.js';
import { OrientationEngine } from '../assets/js/orientation-engine.js';
import { ShakeEngine } from '../assets/js/shake-engine.js';
import { simulatedCatalog } from '../assets/js/command-catalog.js';
import { SimulationAdapter } from '../assets/js/simulation-adapter.js';
import { CommandController } from '../assets/js/command-controller.js';

class Target {
  constructor() { this.listeners = new Map(); }
  addEventListener(name, listener) { this.listeners.set(name, listener); }
  removeEventListener(name) { this.listeners.delete(name); }
  emit(name, event) { this.listeners.get(name)?.(event); }
}

function tick() { return new Promise((resolve) => setImmediate(resolve)); }

test('recorre sensor → calibración → candidato → gesto confirmado → simulación local', async () => {
  const target = new Target(); const samples = []; let now = 0;
  const sensor = new SensorManager({ orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), now: () => now, onSample: (sample) => { if (sample.valid) samples.push(sample); } });
  assert.equal(await sensor.start({ requestPermission: false }), true);
  for (let index = 0; index < 20; index += 1) {
    now = index * 50;
    target.emit('deviceorientation', { alpha: 0, beta: 0, gamma: 0 });
    target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  }
  const calibrationResult = neutralStats(samples.map((sample) => sample.orientation));
  assert.equal(calibrationResult.valid, true);
  const calibration = { neutral: calibrationResult.neutral };
  const events = []; const states = [];
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter: new SimulationAdapter({ onEvent: (event) => events.push(event) }), enablement: 'latch', onState: (state) => states.push(state) });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(controller.setLocalEnabled(true), true);
  const orientation = new OrientationEngine(); const shake = new ShakeEngine(); let candidateSeen = false; let confirmed = null;
  for (let index = 0; index < 20; index += 1) {
    now += 50;
    target.emit('deviceorientation', { alpha: 0, beta: -25, gamma: 0 });
    target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
    const sample = samples.at(-1); const relative = relativeOrientation(sample.orientation, calibration); const result = orientation.update(relative, sample.at);
    const shakeResult = shake.update(sample.vertical, sample.at);
    if (result.candidateCode === 13 && !result.stable) candidateSeen = true;
    if (result.stable && result.code === 13 && !shakeResult.busy) { confirmed = result; controller.onInterpretation(result); }
  }
  await tick();
  assert.equal(candidateSeen, true);
  assert.equal(confirmed.code, 13);
  assert.equal(events.some((event) => event.codigo === 13 && event.simulated === true && event.origen === 'SIMULADO'), true);
  assert.match(states.at(-1).reason, /simulado|MIRAR_ABAJO/i);
  sensor.stop();
});

test('valida catálogo local, botones auxiliares, pérdida de sensores y salida segura', async () => {
  const catalog = simulatedCatalog(1); const events = [];
  const controller = new CommandController({ catalog, adapter: new SimulationAdapter({ onEvent: (event) => events.push(event) }), enablement: 'latch', onState: () => {} });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(controller.setLocalEnabled(true), true);
  for (const code of [5, 6, 8]) assert.equal(await controller.requestButton(code), true);
  for (const code of [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 13]) assert.ok(catalog.resolveByCode(code));
  assert.equal(catalog.resolveByCode(7), null);
  await controller.stop('DETENER manual', true);
  assert.equal(controller.armed, false);
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(controller.setLocalEnabled(true), true);
  controller.critical('Pérdida de sensores');
  assert.equal(controller.armed, false);
  controller.setContext({ sensorActive: false, calibrated: false, neutral: false });
  assert.equal(controller.setLocalEnabled(true), false);
  await tick();
  assert.equal(events.filter((event) => event.codigo === 0).length >= 2, true);
});

test('despacha todos los gestos locales confirmados sin cambiar sus códigos', async () => {
  const events = [];
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter: new SimulationAdapter({ onEvent: (event) => events.push(event) }), enablement: 'latch' });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(controller.setLocalEnabled(true), true);
  for (const code of [1, 2, 3, 4, 9, 10, 12, 13]) {
    controller.onInterpretation({ code, name: catalogName(code), stable: true, source: code >= 12 ? 'shake' : 'orientation' });
    await tick();
  }
  assert.deepEqual(events.filter((event) => event.codigo !== 0).map((event) => event.codigo), [1, 2, 3, 4, 9, 10, 12, 13]);
  assert.ok(events.filter((event) => event.simulated === true && event.origen === 'SIMULADO').length >= 8);
  await controller.stop('DETENER manual', true);
});

function catalogName(code) {
  return simulatedCatalog(1).resolveByCode(code).nombre;
}

test('bloquea sacudida horizontal deshabilitada y prioriza DETENER', async () => {
  const events = []; const states = [];
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter: new SimulationAdapter({ onEvent: (event) => events.push(event) }), enablement: 'latch', onState: (state) => states.push(state) });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  controller.onInterpretation({ code: 5, name: 'ACTIVAR_RUIDO', stable: true, source: 'shake' });
  await tick();
  assert.equal(events.some((event) => event.codigo === 5), false);
  assert.match(states.at(-1).reason, /control deshabilitado/);
  assert.equal(controller.setLocalEnabled(true), true);
  controller.onInterpretation({ code: 5, name: 'ACTIVAR_RUIDO', stable: true, source: 'shake' });
  await tick();
  assert.equal(events.some((event) => event.codigo === 5), true);
  await controller.requestButton(0);
  assert.equal(controller.armed, false);
  assert.equal(events.at(-1).codigo, 0);
});

test('usa botones manuales 12 y 13 con el mismo controlador y pulso temporizado', async () => {
  const events = []; let scheduled = null;
  const controller = new CommandController({
    catalog: simulatedCatalog(1),
    adapter: new SimulationAdapter({ onEvent: (event) => events.push(event) }),
    enablement: 'latch',
    schedule: (callback) => { scheduled = callback; return callback; },
    cancelSchedule: () => {},
  });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(await controller.requestButton(12), false);
  assert.equal(controller.setLocalEnabled(true), true);
  assert.equal(await controller.requestButton(12), true);
  assert.equal(events.at(-1).codigo, 12);
  scheduled();
  await tick();
  assert.equal(events.at(-1).codigo, 0);
  assert.equal(controller.armed, true);
  assert.equal(await controller.requestButton(13), true);
  assert.equal(events.at(-1).codigo, 13);
  await controller.requestButton(0);
  assert.equal(events.at(-1).codigo, 0);
  assert.equal(controller.armed, false);
});

test('cancela comandos y bloquea herencia durante una transición de modo', async () => {
  const events = []; const states = [];
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter: new SimulationAdapter({ onEvent: (event) => events.push(event) }), enablement: 'latch', onState: (state) => states.push(state) });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(controller.setLocalEnabled(true), true);
  assert.equal(await controller.dispatch(1), true);
  assert.equal(controller.setOrientationReady(false, 'Transición a horizontal'), false);
  await tick();
  assert.equal(events.at(-1).codigo, 0);
  assert.equal(controller.active, null);
  assert.equal(await controller.dispatch(3), false);
  assert.match(states.at(-1).reason, /orientación|horizontal/i);
  controller.setOrientationReady(true, 'Modo horizontal listo');
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(await controller.dispatch(3), true);
  assert.equal(events.at(-1).codigo, 3);
  await controller.stop('DETENER manual', true);
});
