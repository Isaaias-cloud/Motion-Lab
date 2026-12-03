import test from 'node:test';
import assert from 'node:assert/strict';
import { SensorManager } from '../assets/js/sensor-manager.js';

class Target {
  constructor() { this.listeners = new Map(); }
  addEventListener(name, listener) { this.listeners.set(name, listener); }
  removeEventListener(name) { this.listeners.delete(name); }
  emit(name, event) { this.listeners.get(name)?.(event); }
}

test('valida muestras y limpia listeners al desactivar', async () => {
  const target = new Target(); const samples = []; const manager = new SensorManager({ orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), now: () => 100, onSample: (sample) => samples.push(sample) });
  assert.equal(await manager.start({ requestPermission: false }), true);
  target.emit('deviceorientation', { alpha: 0, beta: 0, gamma: 0 });
  target.emit('devicemotion', { acceleration: { x: 1, y: 2, z: 3 } });
  assert.equal(samples.at(-1).valid, true);
  target.emit('devicemotion', { acceleration: { x: null, y: 2, z: 3 } });
  assert.equal(samples.at(-1).valid, false);
  manager.stop();
  assert.equal(target.listeners.size, 0);
});
