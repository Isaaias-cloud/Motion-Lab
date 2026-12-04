import test from 'node:test';
import assert from 'node:assert/strict';
import { ShakeEngine } from '../assets/js/shake-engine.js';

function pulse(engine, input, start = 0) {
  assert.equal(engine.update(input, start).code, null);
  return engine.update({ dynamicMagnitude: 0, verticalAcceleration: 0, horizontalMagnitude: 0, quality: 'good' }, start + 150);
}

test('una sacudida vertical genera ACTIVAR_RUIDO una sola vez', () => {
  const engine = new ShakeEngine();
  const result = pulse(engine, { verticalAcceleration: 8, quality: 'good' });
  assert.equal(result.code, 5);
  assert.equal(result.name, 'ACTIVAR_RUIDO');
  assert.equal(engine.update({ verticalAcceleration: -8, quality: 'good' }, 200).code, null);
  assert.equal(engine.update({ verticalAcceleration: 0, quality: 'good' }, 1100).code, null);
  assert.equal(engine.state, 'IDLE');
});

test('reconoce sacudidas horizontales y diagonales sin dirección', () => {
  for (const input of [
    { horizontalX: 8, horizontalZ: 0, verticalAcceleration: 0 },
    { horizontalX: -6, horizontalZ: 6, verticalAcceleration: 0 },
    { horizontalX: 4, horizontalZ: 4, verticalAcceleration: 4 },
  ]) {
    const result = pulse(new ShakeEngine(), { ...input, quality: 'good' });
    assert.equal(result.code, 5);
  }
});

test('gravedad estática compensada no activa la sacudida', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: 0, horizontalMagnitude: 0, quality: 'estimated', gravityCompensated: true }, 0).code, null);
  assert.equal(engine.state, 'IDLE');
});

test('calidad estimada sin compensación y muestras inválidas se rechazan', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: 8, quality: 'estimated' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: null, quality: 'good' }, 100).code, null);
  assert.equal(engine.state, 'IDLE');
});

test('umbral, ventana y recuperación evitan activaciones repetidas', () => {
  const engine = new ShakeEngine({ threshold: 4, minMs: 80, maxMs: 220, lockoutMs: 800 });
  assert.equal(pulse(engine, { dynamicMagnitude: 5, quality: 'good' }, 0).code, 5);
  assert.equal(engine.update({ dynamicMagnitude: 5, quality: 'good' }, 200).code, null);
  assert.equal(engine.update({ dynamicMagnitude: 0, quality: 'good' }, 899).code, null);
  assert.equal(engine.update({ dynamicMagnitude: 0, quality: 'good' }, 1000).code, null);
  assert.equal(pulse(engine, { dynamicMagnitude: 5, quality: 'good' }, 1100).code, 5);
});

test('una sacudida sostenida fuera de ventana no genera comando', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ dynamicMagnitude: 8, quality: 'good' }, 0).code, null);
  assert.equal(engine.update({ dynamicMagnitude: 8, quality: 'good' }, 400).code, null);
  assert.equal(engine.state, 'IDLE');
  assert.match(engine.lastDiagnostic.reason, /vencida/);
});

test('diagnóstico registra pico, duración, umbral y código 5', () => {
  const engine = new ShakeEngine({ wallClock: () => '2026-12-03T12:34:56.000Z' });
  engine.update({ dynamicMagnitude: 7, quality: 'good' }, 100);
  const result = engine.update({ dynamicMagnitude: 0, quality: 'good' }, 230);
  assert.equal(result.code, 5);
  assert.deepEqual(result.diagnostic, {
    peakMagnitude: 7,
    durationMs: 130,
    thresholdMps2: 5,
    result: 'CONFIRMADA',
    reason: 'Sacudida reconocida',
    command: 'ACTIVAR_RUIDO',
    recognizedAt: '2026-12-03T12:34:56.000Z',
  });
});
