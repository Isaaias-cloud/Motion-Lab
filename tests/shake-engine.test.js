import test from 'node:test';
import assert from 'node:assert/strict';
import { ShakeEngine } from '../assets/js/shake-engine.js';

test('reconoce una sacudida ascendente y bloquea el doble conteo', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: 8, quality: 'good' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: 0, quality: 'good' }, 150).code, 12);
  assert.equal(engine.update({ verticalAcceleration: -8, quality: 'good' }, 200).code, null);
  assert.match(engine.update({ verticalAcceleration: 0, quality: 'good' }, 1100).reason, /neutral|Neutral/);
});

test('descarta calidad insuficiente y frenado fuera de ventana', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: 8, quality: 'insufficient' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: 8, quality: 'good' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: -8, quality: 'good' }, 400).code, null);
  assert.equal(engine.state, 'IDLE');
});

test('reconoce una sacudida horizontal alternada como ACTIVAR_RUIDO', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: 0, horizontalX: 8, horizontalZ: 0, quality: 'good' }, 0).code, null);
  const result = engine.update({ verticalAcceleration: 0, horizontalX: -8, horizontalZ: 0, quality: 'good' }, 150);
  assert.equal(result.code, 5);
  assert.equal(result.name, 'ACTIVAR_RUIDO');
  assert.match(result.reason, /horizontal/);
  assert.equal(engine.update({ verticalAcceleration: 0, horizontalX: 8, horizontalZ: 0, quality: 'good' }, 200).code, null);
  assert.match(engine.update({ verticalAcceleration: 0, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 1100).reason, /neutral|Neutral/);
});

test('conserva sacudida vertical descendente y no duplica activaciones', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: -8, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: 0, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 150).code, 13);
  assert.equal(engine.update({ verticalAcceleration: 8, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 200).code, null);
});

test('rechaza ruido y movimientos ambiguos sin generar comandos', () => {
  const noise = new ShakeEngine();
  assert.equal(noise.update({ verticalAcceleration: 1, horizontalX: 2, horizontalZ: 1, quality: 'good' }, 0).code, null);
  assert.match(noise.update({ verticalAcceleration: 0, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 100).reason, /Listo|neutral/i);
  const ambiguous = new ShakeEngine();
  const result = ambiguous.update({ verticalAcceleration: 8, horizontalX: 8, horizontalZ: 0, quality: 'good' }, 0);
  assert.equal(result.code, null);
  assert.equal(ambiguous.state, 'IDLE');
  assert.match(result.reason, /ambigua/);
});
