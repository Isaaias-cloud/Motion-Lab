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

test('exige contexto seguro y solicita permisos en los targets móviles', async () => {
  const target = new Target(); const calls = [];
  target.DeviceOrientationEvent = { requestPermission: async () => { calls.push('orientation'); return 'granted'; } };
  target.DeviceMotionEvent = { requestPermission: async () => { calls.push('motion'); return 'granted'; } };
  const manager = new SensorManager({ orientationTarget: target, motionTarget: target, secureContextProvider: () => false });
  assert.equal(await manager.start(), false);
  assert.deepEqual(calls, []);
  const secureManager = new SensorManager({ orientationTarget: target, motionTarget: target, secureContextProvider: () => true });
  assert.equal(await secureManager.start(), true);
  assert.deepEqual(calls.sort(), ['motion', 'orientation']);
  secureManager.stop();
});

test('rechaza orientación atrasada y reinicia el estado al detener', async () => {
  const target = new Target(); const samples = []; let now = 100;
  const manager = new SensorManager({ orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), now: () => now, onSample: (sample) => samples.push(sample) });
  assert.equal(await manager.start({ requestPermission: false }), true);
  target.emit('deviceorientation', { alpha: 0, beta: 0, gamma: 0 });
  now = 1205;
  target.emit('devicemotion', { acceleration: { x: 1, y: 2, z: 3 } });
  assert.equal(samples.at(-1).stale, true);
  manager.stop();
  assert.equal(manager.latestOrientation, null);
  assert.equal(manager.lastEventAt, 0);
});

test('filtra ruido sin romper el cruce circular de alpha', async () => {
  const target = new Target(); const samples = [];
  const manager = new SensorManager({ orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), onSample: (sample) => samples.push(sample) });
  assert.equal(await manager.start({ requestPermission: false }), true);
  target.emit('deviceorientation', { alpha: 359, beta: 0, gamma: 0 });
  target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  target.emit('deviceorientation', { alpha: 1, beta: 20, gamma: 0 });
  target.emit('devicemotion', { acceleration: { x: 0, y: 10, z: 0 } });
  assert.ok(samples.at(-1).orientation.alpha < 2 || samples.at(-1).orientation.alpha > 358);
  assert.ok(samples.at(-1).orientation.beta < 20);
  assert.ok(samples.at(-1).acceleration.y < 10);
  const diagnostics = manager.diagnostics();
  assert.equal(diagnostics.active, true);
  assert.equal(diagnostics.orientationEvents, 2);
  assert.equal(diagnostics.motionEvents, 2);
  assert.deepEqual(diagnostics.listeners, ['deviceorientation', 'deviceorientationabsolute', 'devicemotion', 'orientationchange']);
  manager.stop();
  assert.equal(manager.diagnostics().listeners.length, 0);
});

test('acepta deviceorientationabsolute y beta/gamma válidos con alpha nulo', async () => {
  const target = new Target(); const samples = [];
  const manager = new SensorManager({ orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), onSample: (sample) => samples.push(sample) });
  assert.equal(await manager.start({ requestPermission: false }), true);
  target.emit('deviceorientationabsolute', { alpha: null, beta: 2, gamma: -1 });
  target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  assert.equal(samples.at(-1).valid, true);
  assert.equal(samples.at(-1).orientation.alpha, null);
  assert.equal(manager.diagnostics().orientationAbsoluteEvents, 1);
  assert.equal(manager.diagnostics().lastRejection, null);
  manager.stop();
});

test('rechaza un evento con timestamp atrasado y explica la causa', async () => {
  const target = new Target(); const samples = [];
  const manager = new SensorManager({ orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), now: () => 2000, onSample: (sample) => samples.push(sample) });
  assert.equal(await manager.start({ requestPermission: false }), true);
  target.emit('deviceorientation', { alpha: 0, beta: 0, gamma: 0, timeStamp: 500 });
  assert.equal(samples.at(-1).stale, true);
  assert.match(manager.diagnostics().lastRejection, /atrasada/);
  manager.stop();
});

test('DT09.1 conserva una sola fuente de orientación por sesión', async () => {
  const target = new Target(); const samples = [];
  const manager = new SensorManager({ orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), onSample: (sample) => samples.push(sample) });
  assert.equal(await manager.start({ requestPermission: false }), true);
  target.emit('deviceorientation', { alpha: 0, beta: 1, gamma: 2 });
  target.emit('deviceorientationabsolute', { alpha: 180, beta: 40, gamma: 40 });
  target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  assert.equal(samples.at(-1).orientation.eventType, 'deviceorientation');
  assert.equal(manager.diagnostics().orientationSource, 'deviceorientation');
  assert.equal(manager.diagnostics().mixedSourceEvents, 1);
  assert.match(manager.diagnostics().lastRejection, /Fuente de orientación ignorada/);
  manager.stop();
});
