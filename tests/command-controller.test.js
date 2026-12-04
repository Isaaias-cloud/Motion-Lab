import test from 'node:test';
import assert from 'node:assert/strict';
import { CommandController } from '../assets/js/command-controller.js';
import { simulatedCatalog } from '../assets/js/command-catalog.js';
import { SimulationAdapter } from '../assets/js/simulation-adapter.js';

test('inicia desarmado, exige habilitación y ejecuta un único comando local', async () => {
  const events = []; const adapter = new SimulationAdapter({ onEvent: (event) => events.push(event) });
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter, onState: () => {} });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  assert.equal(controller.arm(), false);
  controller.setEnabledHold(true);
  assert.equal(controller.arm(), true);
  await controller.dispatch(1);
  await controller.dispatch(1);
  assert.equal(events.filter((event) => event.codigo === 1).length, 1);
  await controller.stop('test', true);
  assert.equal(controller.armed, false);
});

test('el adaptador remoto no puede enviar durante ES-03', async () => {
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter: new SimulationAdapter(), onState: () => {} });
  controller.setMode('REMOTE_COMMANDS');
  assert.equal(controller.mode, 'LOCAL_SIMULATION');
});

test('reconoce un gesto deshabilitado, habilita por pulsación y conserva neutral local', async () => {
  const events = []; const states = [];
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter: new SimulationAdapter({ onEvent: (event) => events.push(event) }), enablement: 'latch', onState: (state) => states.push(state) });
  controller.setContext({ sensorActive: true, calibrated: true, neutral: true });
  controller.onInterpretation({ code: 1, name: 'AVANZAR', stable: true, source: 'orientation' });
  await Promise.resolve();
  assert.equal(events.filter((event) => event.codigo === 1).length, 0);
  assert.match(states.at(-1).reason, /control deshabilitado/);
  assert.equal(controller.setLocalEnabled(true), true);
  controller.onInterpretation({ code: 1, name: 'AVANZAR', stable: true, source: 'orientation' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(events.filter((event) => event.codigo === 1).length, 1);
  controller.onInterpretation({ code: 0, name: 'DETENER', stable: true, reason: 'Neutral' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(controller.armed, true);
  await controller.setLocalEnabled(false);
  assert.equal(controller.armed, false);
});
