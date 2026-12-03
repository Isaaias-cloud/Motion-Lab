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

test('el adaptador remoto no puede enviar durante ES-02', async () => {
  const controller = new CommandController({ catalog: simulatedCatalog(1), adapter: new SimulationAdapter(), onState: () => {} });
  controller.setMode('REMOTE_COMMANDS');
  assert.equal(controller.mode, 'LOCAL_SIMULATION');
});
