import test from 'node:test';
import assert from 'node:assert/strict';
import { CALIBRATION_DEFAULTS, neutralStats, relativeOrientation } from '../assets/js/calibration.js';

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

test('DT09.1 acepta jitter físico pequeño y expone ventana, rangos y umbrales', () => {
  const neutralSamples = Array.from({ length: 24 }, (_, index) => ({
    alpha: null,
    beta: [-1, 0, 1, 0][index % 4],
    gamma: [-0.8, 0, 0.7][index % 3],
    screenAngle: 0,
    at: index * 50,
    source: 'deviceorientation',
  }));
  const result = neutralStats(neutralSamples);
  assert.equal(result.valid, true);
  assert.equal(result.source, 'deviceorientation');
  assert.equal(result.windowDurationMs, 1150);
  assert.equal(result.discarded, 0);
  assert.equal(result.thresholds.tilt, CALIBRATION_DEFAULTS.maxTiltSpreadDegrees);
  assert.ok(result.ranges.beta.max - result.ranges.beta.min <= 2);
  assert.ok(result.spread.gamma < 2);
});

test('DT09.1 rechaza inclinación clara, ruido, muestras inválidas y fuentes mezcladas con motivo exacto', () => {
  const tilt = Array.from({ length: 20 }, (_, index) => ({ alpha: 0, beta: index < 10 ? 0 : 18, gamma: 0, screenAngle: 0 }));
  const noisy = Array.from({ length: 20 }, (_, index) => ({ alpha: 0, beta: 0, gamma: index % 2 ? -6 : 6, screenAngle: 0 }));
  const mixed = Array.from({ length: 24 }, (_, index) => ({ alpha: 0, beta: 0, gamma: 0, screenAngle: 0, source: index % 2 ? 'deviceorientation' : 'deviceorientationabsolute' }));
  const invalid = [...Array.from({ length: 8 }, () => ({ alpha: 0, beta: 0, gamma: 0, screenAngle: 0 })), { alpha: 0, beta: NaN, gamma: 0, screenAngle: 0 }];
  assert.match(neutralStats(tilt).reason, /beta Δ=/);
  assert.match(neutralStats(noisy).reason, /gamma Δ=/);
  assert.match(neutralStats(mixed).reason, /Fuentes mezcladas/);
  assert.match(neutralStats(invalid).reason, /insuficientes/);
  assert.equal(neutralStats(invalid).discarded, 1);
});
