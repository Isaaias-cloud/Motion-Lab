import test from 'node:test';
import assert from 'node:assert/strict';
import { simulatedCatalog } from '../assets/js/command-catalog.js';
import { SimulationAdapter } from '../assets/js/simulation-adapter.js';
import { OrientationEngine } from '../assets/js/orientation-engine.js';

test('flujo sintético neutral → gesto → evento local', async () => {
  const events = []; const adapter = new SimulationAdapter({ onEvent: (event) => events.push(event) }); const orientation = new OrientationEngine(); const catalog = simulatedCatalog(1);
  orientation.update({ alpha: 0, beta: 20, gamma: 0, ambiguous: false }, 0);
  const result = orientation.update({ alpha: 0, beta: 20, gamma: 0, ambiguous: false }, 250);
  const response = await adapter.sendInitial({ command: catalog.resolveByCode(result.code), vehicleId: 1 });
  assert.equal(response.simulated, true); assert.equal(events.at(-1).origen, 'SIMULADO'); assert.equal(events.at(-1).entregado, false);
});
