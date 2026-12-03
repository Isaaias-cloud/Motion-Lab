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
