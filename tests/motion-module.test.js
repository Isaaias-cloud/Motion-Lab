import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotionModule } from '../assets/js/motion-module.js';

class Target {
  constructor() { this.listeners = new Map(); }
  addEventListener(name, listener) { this.listeners.set(name, listener); }
  removeEventListener(name) { this.listeners.delete(name); }
  emit(name, event) { this.listeners.get(name)?.(event); }
}

class FakeElement {
  constructor(documentRef) { this.ownerDocument = documentRef; this.nodes = new Map(); this.children = []; this.parentNode = null; }
  querySelector(selector) {
    if (!this.nodes.has(selector)) this.nodes.set(selector, new FakeElement(this.ownerDocument));
    return this.nodes.get(selector);
  }
  addEventListener() {}
  replaceChildren(...children) { this.children = children; children.filter((child) => child && typeof child === 'object').forEach((child) => { child.parentNode = this; }); }
  appendChild(child) { this.children.push(child); child.parentNode = this; return child; }
  removeChild(child) { this.children = this.children.filter((item) => item !== child); child.parentNode = null; }
  set textContent(value) { this.value = value; }
  get textContent() { return this.value ?? ''; }
}

function services() {
  return {
    sessionContext: { getSelectedVehicleId: () => 4 },
    eventBus: { subscribe: () => () => {} },
    controlBroker: { publish: async () => ({ published: false }), stop: async () => ({ published: false }) },
    catalogAdapter: { list: () => [
      { id_comando: 1, codigo: 0, nombre: 'DETENER' },
      { id_comando: 2, codigo: 1, nombre: 'AVANZAR' },
    ] },
    modalityManager: { activate: async () => {}, deactivate: async () => {} },
  };
}

test('Motion integrado activa sensores solo tras la interacción explícita y expone diagnóstico', async () => {
  const documentRef = { createElement: () => new FakeElement(documentRef) };
  const container = new FakeElement(documentRef);
  const target = new Target();
  const module = createMotionModule({
    mode: 'integrated',
    services: services(),
    options: {
      debugMotion: true,
      orientationTarget: target,
      motionTarget: target,
      screenProvider: () => ({ orientation: { angle: 0 } }),
      secureContextProvider: () => true,
    },
  });

  await module.mount(container);
  assert.equal(module.sensorsActive, false);
  assert.equal(module.root.querySelector('[data-motion-debug-output]') instanceof FakeElement, true);
  await module.activate({ requestSensors: true });
  assert.equal(module.sensorsActive, true);
  assert.equal(target.listeners.size, 4);
  target.emit('deviceorientation', { alpha: 0, beta: 0, gamma: 0 });
  target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  assert.equal(module.debugDiagnostics().sensor.orientationEvents, 1);
  assert.equal(module.debugDiagnostics().sensor.motionEvents, 1);
  await module.deactivate('test');
  assert.equal(target.listeners.size, 0);
});

test('Motion integrado arma automáticamente tras calibrar lecturas parciales válidas', async () => {
  const documentRef = { createElement: () => new FakeElement(documentRef) };
  const container = new FakeElement(documentRef);
  const target = new Target();
  let now = 0;
  const module = createMotionModule({
    mode: 'integrated',
    services: services(),
    options: {
      debugMotion: true,
      orientationTarget: target,
      motionTarget: target,
      screenProvider: () => ({ orientation: { angle: 0 } }),
      secureContextProvider: () => true,
      now: () => now,
    },
  });

  await module.mount(container);
  await module.activate({ requestSensors: true });
  for (let index = 0; index < 12; index += 1) {
    now += 50;
    target.emit('deviceorientation', { alpha: null, beta: 0, gamma: 0 });
    target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  }
  assert.equal(module.debugDiagnostics().sensor.orientationEvents, 12);
  assert.equal(module.root.querySelector('[data-motion-calibrate]').disabled, false);
  assert.equal(module.calibrate(), true);
  assert.equal(module.controller.armed, true);
  assert.match(module.debugDiagnostics().arming.reason, /Armado automático/);
  await module.stop('DETENER global', { explicit: true });
  assert.equal(module.controller.armed, false);
  now += 100;
  target.emit('deviceorientation', { alpha: null, beta: 0, gamma: 0 });
  target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  now += 250;
  target.emit('deviceorientation', { alpha: null, beta: 0, gamma: 0 });
  target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  assert.equal(module.controller.armed, true);
  await module.deactivate('test');
});

test('DT09.1 calibra la ventana reciente y excluye transitorios iniciales', async () => {
  const documentRef = { createElement: () => new FakeElement(documentRef) };
  const target = new Target();
  let now = 0;
  const module = createMotionModule({
    mode: 'integrated',
    services: services(),
    options: { debugMotion: true, orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), secureContextProvider: () => true, now: () => now },
  });
  await module.mount(new FakeElement(documentRef));
  await module.activate({ requestSensors: true });
  for (let index = 0; index < 12; index += 1) {
    now = index * 50;
    target.emit('deviceorientation', { alpha: null, beta: 12, gamma: 10 });
    target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  }
  for (let index = 0; index < 24; index += 1) {
    now = 2000 + index * 50;
    target.emit('deviceorientation', { alpha: null, beta: (index % 3) - 1, gamma: (index % 2) - 0.5 });
    target.emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } });
  }
  assert.equal(module.calibrate(), true);
  assert.equal(module.controller.armed, true);
  assert.equal(module.debugDiagnostics().calibration.diagnostics.discarded, 0);
  assert.equal(module.debugDiagnostics().calibration.diagnostics.windowDurationMs, 550);
  assert.equal(module.debugDiagnostics().calibration.diagnostics.count, 12);
  await module.dispose();
});

test('DT07.2 publica sin habilitación manual ni dependencia del ESP', async () => {
  const documentRef = { createElement: () => new FakeElement(documentRef) };
  const container = new FakeElement(documentRef);
  const target = new Target();
  const calls = [];
  const servicesForFlow = {
    sessionContext: { getSelectedVehicleId: () => 4, isAuthenticated: () => true, getConnectivity: () => ({ wss: 'online', device: 'offline' }), createOperationGuard: () => ({ isCurrent: () => true }) },
    eventBus: { subscribe: () => () => {} },
    controlBroker: {
      async publish(input) { calls.push({ type: 'publish', input }); return { published: true, delivered: false, response: { entregado: false } }; },
      async stop(input) { calls.push({ type: 'stop', input }); return { published: true, delivered: false, response: { entregado: false } }; },
    },
    catalogAdapter: { list: () => [
      { id_comando: 40, codigo: 0, nombre: 'DETENER' },
      { id_comando: 41, codigo: 1, nombre: 'AVANZAR' },
    ] },
    modalityManager: { activate: async () => {}, deactivate: async () => {} },
  };
  const module = createMotionModule({
    mode: 'integrated',
    services: servicesForFlow,
    options: { orientationTarget: target, motionTarget: target, screenProvider: () => ({ orientation: { angle: 0 } }), secureContextProvider: () => true },
  });

  await module.mount(container);
  await module.activate({ requestSensors: true });
  for (let index = 0; index < 12; index += 1) module.processSample({ valid: true, at: index, orientation: { alpha: 0, beta: 0, gamma: 0, screenAngle: 0 }, vertical: { value: 0 } });
  assert.equal(module.calibrate(), true);
  assert.equal(module.controller.armed, true);
  module.controller.onInterpretation({ code: 1, stable: true, source: 'orientation', reason: 'Avanzar validado' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls[0].type, 'publish');
  assert.equal(calls[0].input.source, 'MOTION');
  assert.equal(calls[0].input.code, 1);
  assert.equal(module.lastPublication, 'Publicado · código 1');
  module.handleHostEvent({ event: 'device_disconnected' });
  assert.equal(module.active, true);
  await module.stop('DETENER DT07.2', { explicit: true });
  assert.equal(calls.at(-1).type, 'stop');
  await module.dispose();
});
