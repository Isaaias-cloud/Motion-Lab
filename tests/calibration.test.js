import test from 'node:test';
import assert from 'node:assert/strict';
import { neutralStats, relativeOrientation } from '../assets/js/calibration.js';

function samples(alpha = 0) { return Array.from({ length: 20 }, () => ({ alpha, beta: 0, gamma: 0, screenAngle: 0 })); }

test('calibra neutral estable y acepta cruce circular', () => {
  const result = neutralStats([...samples(359), ...samples(0)]);
  assert.equal(result.valid, true);
  assert.ok(result.neutral.alpha < 1 || result.neutral.alpha > 359);
});

test('rechaza pocas muestras y dispersión', () => {
  assert.equal(neutralStats(samples().slice(0, 5)).valid, false);
  const noisy = samples().map((sample, index) => ({ ...sample, beta: index % 2 ? 20 : -20 }));
  assert.equal(neutralStats(noisy).valid, false);
});

test('invalida orientación cuando cambia la pantalla', () => {
  const calibration = { neutral: { alpha: 0, beta: 0, gamma: 0, screenAngle: 0 } };
  assert.equal(relativeOrientation({ alpha: 1, beta: 2, gamma: 3, screenAngle: 0 }, calibration).ambiguous, false);
  assert.equal(relativeOrientation({ alpha: 1, beta: 2, gamma: 3, screenAngle: 90 }, calibration).ambiguous, true);
});

test('calibra beta y gamma cuando alpha no está disponible sin inventarlo', () => {
  const neutralSamples = Array.from({ length: 12 }, () => ({ alpha: null, beta: 2, gamma: -1, screenAngle: 0 }));
  const result = neutralStats(neutralSamples);
  assert.equal(result.valid, true);
  assert.equal(result.neutral.alpha, null);
  const relative = relativeOrientation({ alpha: null, beta: 7, gamma: -1, screenAngle: 0 }, result);
  assert.equal(relative.alpha, null);
  assert.equal(relative.beta, 5);
});
