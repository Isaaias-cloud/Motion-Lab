import test from 'node:test';
import assert from 'node:assert/strict';
import { OrientationEngine } from '../assets/js/orientation-engine.js';

function stable(engine, relative, start = 0) { engine.update(relative, start); return engine.update(relative, start + 250); }

test('reconoce inclinación y rotación después de estabilidad', () => {
  const engine = new OrientationEngine();
  assert.equal(stable(engine, { alpha: 0, beta: -20, gamma: 0, ambiguous: false }).code, 13);
  engine.reset();
  assert.equal(stable(engine, { alpha: 0, beta: 0, gamma: -20, ambiguous: false }).code, 9);
  engine.reset();
  assert.equal(stable(engine, { alpha: 25, beta: 0, gamma: 0, ambiguous: false }).code, 9);
  engine.reset();
  assert.equal(stable(engine, { alpha: 0, beta: 20, gamma: 0, ambiguous: false }).code, 12);
  engine.reset();
  assert.equal(stable(engine, { alpha: 0, beta: 0, gamma: 20, ambiguous: false }).code, 10);
  engine.reset();
  assert.equal(stable(engine, { alpha: -25, beta: 0, gamma: 0, ambiguous: false }).code, 10);
});

test('neutral, conflicto y ambigüedad son seguros', () => {
  const engine = new OrientationEngine();
  assert.equal(stable(engine, { alpha: 0, beta: 0, gamma: 0, ambiguous: false }).code, 0);
  engine.reset();
  assert.equal(stable(engine, { alpha: 0, beta: 20, gamma: 20, ambiguous: false }).code, 0);
  assert.equal(engine.update({ ambiguous: true, reason: 'pantalla' }, 600).code, 0);
});

test('modo vertical dirige gamma a la pala y consolida alpha coincidente', () => {
  const engine = new OrientationEngine();
  assert.equal(stable(engine, { alpha: 0, beta: 0, gamma: -20, ambiguous: false }).code, 9);
  engine.reset();
  assert.equal(stable(engine, { alpha: 0, beta: 0, gamma: 20, ambiguous: false }).code, 10);
  engine.reset();
  assert.equal(stable(engine, { alpha: 25, beta: 0, gamma: -20, ambiguous: false }).code, 9);
  engine.reset();
  assert.equal(stable(engine, { alpha: -25, beta: 0, gamma: 20, ambiguous: false }).code, 10);
  engine.reset();
  assert.equal(stable(engine, { alpha: 25, beta: 0, gamma: 20, ambiguous: false }).code, 0);
  engine.reset();
  assert.equal(stable(engine, { alpha: 0, beta: 0, gamma: -20, ambiguous: false }).code === 2, false);
  assert.equal(stable(engine, { alpha: 0, beta: 0, gamma: 20, ambiguous: false }).code === 4, false);
});
