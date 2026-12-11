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
  constructor(documentRef) { this.ownerDocument = documentRef; this.nodes = new Map(); this.children = []; }
  querySelector(selector) { if (!this.nodes.has(selector)) this.nodes.set(selector, new FakeElement(this.ownerDocument)); return this.nodes.get(selector); }
  addEventListener() {}
  replaceChildren(...children) { this.children = children; }
  appendChild(child) { this.children.push(child); child.parentNode = this; return child; }
  removeChild(child) { this.children = this.children.filter((item) => item !== child); }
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

function neutralSample(at, valid = true) {
  return valid
    ? { valid: true, at, ageMs: 0, orientation: { alpha: 0, beta: 0, gamma: 0, screenAngle: 0 }, vertical: { value: 0 } }
    : { valid: false, stale: true, ageMs: 2000, reason: 'Muestras atrasadas o sensores silenciosos' };
}

async function createArmedModule() {
  const documentRef = { createElement: () => new FakeElement(documentRef) };
  const target = new Target();
  let now = 0;
  const module = createMotionModule({ mode: 'integrated', services: services(), options: { debugMotion: true, orientationTarget: target, motionTarget: target, secureContextProvider: () => true, now: () => now } });
  await module.mount(new FakeElement(documentRef));
  await module.activate({ requestSensors: true });
  for (let index = 0; index < 12; index += 1) { now = index * 50; module.processSample(neutralSample(now)); }

  assert.equal(module.calibrate(), true);
  assert.equal(module.controller.armed, true);
  assert.equal(module.autoArmPending, false);
  return { module, setNow: (value) => { now = value; } };
}

test('DT09 rearma después de una lectura inválida posterior a calibrar y expone el bloqueo', async () => {
  const { module, setNow } = await createArmedModule();
  setNow(700);
  module.processSample(neutralSample(700, false));
  assert.equal(module.controller.armed, false);
  assert.equal(module.autoArmPending, true);
  const blocked = module.debugDiagnostics();
  assert.match(blocked.arming.reason, /lectura atrasada/i);
  assert.match(blocked.arming.blockReason, /lectura atrasada/i);
  assert.equal(blocked.arming.requirements.readingValid, false);

  setNow(1000);
  module.processSample(neutralSample(1000));
  setNow(1300);
  module.processSample(neutralSample(1300));
  assert.equal(module.debugDiagnostics().arming.armed, true);
  assert.equal(module.debugDiagnostics().arming.pending, false);
  assert.match(module.debugDiagnostics().arming.reason, /Armado automático/);
  await module.dispose();
});

test('DT09 repite rearme determinista y recupera tras DETENER por WSS', async () => {
  const { module, setNow } = await createArmedModule();
  let now = 1300;
  for (let cycle = 0; cycle < 20; cycle += 1) {
    now += 50;
    setNow(now);
    module.processSample(neutralSample(now, false));
    assert.equal(module.controller.armed, false);
    assert.equal(module.autoArmPending, true);
    now += 250;
    setNow(now);
    module.processSample(neutralSample(now));
    now += 250;
    setNow(now);
    module.processSample(neutralSample(now));
    assert.equal(module.controller.armed, true);
  }

  await module.stop('WSS desconectado', { explicit: true });
  assert.equal(module.controller.armed, false);
  assert.equal(module.autoArmPending, true);
  now += 250;
  setNow(now);
  module.processSample(neutralSample(now));
  now += 250;
  setNow(now);
  module.processSample(neutralSample(now));
  assert.equal(module.controller.armed, true);
  await module.dispose();
});
