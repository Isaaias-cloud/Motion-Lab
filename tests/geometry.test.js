import test from 'node:test';
import assert from 'node:assert/strict';
import { circularDifferenceDegrees, meanCircularDegrees, worldVerticalAcceleration } from '../assets/js/geometry.js';

test('diferencia circular cruza 359/0 sin salto', () => {
  assert.equal(circularDifferenceDegrees(1, 359), 2);
  assert.equal(circularDifferenceDegrees(359, 1), -2);
  assert.equal(meanCircularDegrees([359, 0, 1]), 0);
});

test('aceleración vertical requiere orientación y distingue fuente', () => {
  const good = worldVerticalAcceleration({ acceleration: { x: 0, y: 6, z: 0 }, orientation: { alpha: 0, beta: 0, gamma: 0 }, screenAngle: 0 });
  assert.equal(good.source, 'acceleration');
  assert.equal(good.quality, 'good');
  assert.equal(good.value, 6);
  const unavailable = worldVerticalAcceleration({ acceleration: { x: null, y: 0, z: 0 }, orientation: null });
  assert.equal(unavailable.value, null);
});

test('expone magnitud horizontal después de la transformación al mundo', () => {
  const result = worldVerticalAcceleration({ acceleration: { x: 6, y: 0, z: 0 }, orientation: { alpha: 0, beta: 0, gamma: 0 }, screenAngle: 0 });
  assert.equal(result.horizontalMagnitude, 6);
  assert.equal(result.x, 6);
  assert.equal(result.y, 0);
  assert.equal(result.z, 0);
});

test('compensa gravedad estática cuando solo existe accelerationIncludingGravity', () => {
  for (const gravity of [9.80665, -9.80665]) {
    const result = worldVerticalAcceleration({ accelerationIncludingGravity: { x: 0, y: gravity, z: 0 }, orientation: { alpha: 0, beta: 0, gamma: 0 }, screenAngle: 0 });
    assert.equal(result.source, 'accelerationIncludingGravity');
    assert.equal(result.gravityCompensated, true);
    assert.ok(Math.abs(result.value) < 1e-12);
    assert.equal(result.horizontalMagnitude, 0);
  }
});

test('identifica el eje vertical mundial en distintas orientaciones', () => {
  const cases = [
    { acceleration: { x: 0, y: 6, z: 0 }, orientation: { alpha: 0, beta: 0, gamma: 0 } },
    { acceleration: { x: 6, y: 0, z: 0 }, orientation: { alpha: 90, beta: 0, gamma: 0 } },
    { acceleration: { x: 0, y: 0, z: -6 }, orientation: { alpha: 0, beta: 90, gamma: 0 } },
    { acceleration: { x: 0, y: 6, z: 0 }, orientation: { alpha: 0, beta: 0, gamma: 90 } },
  ];
  for (const sample of cases) assert.ok(Math.abs(worldVerticalAcceleration(sample).value - 6) < 1e-12);
});
