import test from 'node:test';
import assert from 'node:assert/strict';
import { cssOrientationMatrix, orientationCssMatrix3d } from '../assets/js/phone-renderer.js';

const DEG = Math.PI / 180;

function multiply(left, right) {
  const result = Array(9).fill(0);
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      for (let index = 0; index < 3; index += 1) result[row * 3 + column] += left[row * 3 + index] * right[index * 3 + column];
    }
  }
  return result;
}

function rz(degrees) {
  const angle = degrees * DEG; const c = Math.cos(angle); const s = Math.sin(angle);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

function rx(degrees) {
  const angle = degrees * DEG; const c = Math.cos(angle); const s = Math.sin(angle);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

function ry(degrees) {
  const angle = degrees * DEG; const c = Math.cos(angle); const s = Math.sin(angle);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

function independentExpected({ alpha = 0, beta = 0, gamma = 0, screenAngle = 0 }) {
  const basis = [1, 0, 0, 0, -1, 0, 0, 0, 1];
  return multiply(rz(-screenAngle), multiply(basis, multiply(rz(alpha), multiply(rx(beta), multiply(ry(gamma), basis)))));
}

function legacyExpected({ alpha = 0, beta = 0, gamma = 0, screenAngle = 0 }) {
  const basis = [1, 0, 0, 0, -1, 0, 0, 0, -1];
  return multiply(rz(-screenAngle), multiply(basis, multiply(rz(alpha), multiply(rx(beta), multiply(ry(gamma), basis)))));
}

function determinant(matrix) {
  return matrix[0] * (matrix[4] * matrix[8] - matrix[5] * matrix[7])
    - matrix[1] * (matrix[3] * matrix[8] - matrix[5] * matrix[6])
    + matrix[2] * (matrix[3] * matrix[7] - matrix[4] * matrix[6]);
}

function vector(matrix, value) {
  return [
    matrix[0] * value[0] + matrix[1] * value[1] + matrix[2] * value[2],
    matrix[3] * value[0] + matrix[4] * value[1] + matrix[5] * value[2],
    matrix[6] * value[0] + matrix[7] * value[1] + matrix[8] * value[2],
  ];
}

test('usa Rz(alpha) · Rx(beta) · Ry(gamma) y la conversión CSS explícita', () => {
  const cases = [
    { alpha: 0, beta: 0, gamma: 0 }, { alpha: 45, beta: 0, gamma: 0 },
    { alpha: 90, beta: 0, gamma: 0 }, { alpha: 180, beta: 0, gamma: 0 },
    { alpha: 270, beta: 0, gamma: 0 }, { alpha: 359, beta: 0, gamma: 0 },
    { alpha: 0, beta: 30, gamma: 0 }, { alpha: 0, beta: -30, gamma: 0 },
    { alpha: 0, beta: 0, gamma: 30 }, { alpha: 0, beta: 0, gamma: -30 },
    { alpha: 45, beta: 25, gamma: -35 }, { alpha: 270, beta: -20, gamma: 40, screenAngle: 90 },
  ];
  for (const sample of cases) {
    const actual = cssOrientationMatrix(sample);
    const expected = independentExpected(sample);
    actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-12, `${JSON.stringify(sample)} index ${index}`));
  }
});

test('mantiene continuidad al cruzar alpha 359°/0°', () => {
  const before = cssOrientationMatrix({ alpha: 359, beta: 15, gamma: -12 });
  const after = cssOrientationMatrix({ alpha: 0, beta: 15, gamma: -12 });
  const beforeAxis = vector(before, [1, 0, 0]);
  const afterAxis = vector(after, [1, 0, 0]);
  const distance = Math.hypot(...beforeAxis.map((value, index) => value - afterAxis[index]));
  assert.ok(distance < 0.03);
});

test('produce rotaciones válidas y conserva longitudes para pantalla vertical y horizontal', () => {
  for (const screenAngle of [0, 90, 180, 270]) {
    const matrix = cssOrientationMatrix({ alpha: 137, beta: -31, gamma: 22, screenAngle });
    assert.ok(Math.abs(determinant(matrix) - 1) < 1e-12);
    for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [2, -3, 4]]) {
      const transformed = vector(matrix, axis);
      assert.ok(Math.abs(Math.hypot(...transformed) - Math.hypot(...axis)) < 1e-12);
    }
  }
});

test('convierte la matriz row-major a los 16 valores column-major de CSS', () => {
  const matrix = cssOrientationMatrix({ alpha: 90 });
  const css = orientationCssMatrix3d({ alpha: 90 });
  assert.deepEqual(css, [matrix[0], matrix[3], matrix[6], 0, matrix[1], matrix[4], matrix[7], 0, matrix[2], matrix[5], matrix[8], 0, 0, 0, 0, 1]);
});

test('conserva alpha y corrige los sentidos visuales de beta y gamma', () => {
  for (const alpha of [0, 90, 180, 270]) {
    const fixed = cssOrientationMatrix({ alpha });
    const legacy = legacyExpected({ alpha });
    fixed.forEach((value, index) => assert.ok(Math.abs(value - legacy[index]) < 1e-12, `alpha ${alpha} index ${index}`));
  }
  const betaFixed = cssOrientationMatrix({ beta: 30 });
  const betaLegacy = legacyExpected({ beta: 30 });
  assert.ok(Math.abs(betaFixed[5] + betaLegacy[5]) < 1e-12);
  assert.ok(Math.abs(betaFixed[7] + betaLegacy[7]) < 1e-12);
  const gammaFixed = cssOrientationMatrix({ gamma: 30 });
  const gammaLegacy = legacyExpected({ gamma: 30 });
  assert.ok(Math.abs(gammaFixed[2] + gammaLegacy[2]) < 1e-12);
  assert.ok(Math.abs(gammaFixed[6] + gammaLegacy[6]) < 1e-12);
});

test('las caras y ejes siguen direcciones visuales definidas para beta y gamma', () => {
  const front = [0, 0, 1];
  const back = [0, 0, -1];
  const betaPositive = vector(cssOrientationMatrix({ beta: 30 }), front);
  const betaNegative = vector(cssOrientationMatrix({ beta: -30 }), front);
  const gammaPositive = vector(cssOrientationMatrix({ gamma: 30 }), front);
  const gammaNegative = vector(cssOrientationMatrix({ gamma: -30 }), front);
  assert.ok(betaPositive[1] > 0, 'beta positivo inclina la cara frontal hacia abajo');
  assert.ok(betaNegative[1] < 0, 'beta negativo inclina la cara frontal hacia arriba');
  assert.ok(gammaPositive[0] > 0, 'gamma positivo inclina la cara frontal hacia la derecha');
  assert.ok(gammaNegative[0] < 0, 'gamma negativo inclina la cara frontal hacia la izquierda');
  const transformedBack = vector(cssOrientationMatrix({ alpha: 90, beta: 30, gamma: -30 }), back);
  const transformedFront = vector(cssOrientationMatrix({ alpha: 90, beta: 30, gamma: -30 }), front);
  assert.ok(Math.abs(transformedFront[0] + transformedBack[0]) < 1e-12);
  assert.ok(Math.abs(transformedFront[1] + transformedBack[1]) < 1e-12);
  assert.ok(Math.abs(transformedFront[2] + transformedBack[2]) < 1e-12);
});
