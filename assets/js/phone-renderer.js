import { eulerMatrix, finite } from './geometry.js';

const IDENTITY3 = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);

// Sensor axes: x right, y top of the device, z out of the screen.
// CSS axes: x right, y down, z toward the viewer. CSS is left-handed while
// Device Orientation is right-handed, so this is a reflection of y only.
// Conjugation preserves det(R)=1 while correcting the rotation senses:
// alpha -> -, beta -> -, gamma -> +. Alpha therefore keeps ES-04.1 behavior.
const SENSOR_TO_CSS_BASIS = Object.freeze([1, 0, 0, 0, -1, 0, 0, 0, 1]);

function multiply3(left, right) {
  return [
    left[0] * right[0] + left[1] * right[3] + left[2] * right[6],
    left[0] * right[1] + left[1] * right[4] + left[2] * right[7],
    left[0] * right[2] + left[1] * right[5] + left[2] * right[8],
    left[3] * right[0] + left[4] * right[3] + left[5] * right[6],
    left[3] * right[1] + left[4] * right[4] + left[5] * right[7],
    left[3] * right[2] + left[4] * right[5] + left[5] * right[8],
    left[6] * right[0] + left[7] * right[3] + left[8] * right[6],
    left[6] * right[1] + left[7] * right[4] + left[8] * right[7],
    left[6] * right[2] + left[7] * right[5] + left[8] * right[8],
  ];
}

function validAngle(value) {
  return finite(Number(value)) ? Number(value) : 0;
}

export function cssOrientationMatrix({ alpha = 0, beta = 0, gamma = 0, screenAngle = 0 } = {}) {
  const sensor = eulerMatrix({ alpha: validAngle(alpha), beta: validAngle(beta), gamma: validAngle(gamma) });
  const converted = multiply3(multiply3(SENSOR_TO_CSS_BASIS, sensor), SENSOR_TO_CSS_BASIS);
  const screenCompensation = eulerMatrix({ alpha: -validAngle(screenAngle), beta: 0, gamma: 0 });
  return multiply3(screenCompensation, converted);
}

export function cssMatrix3dValues(matrix = IDENTITY3) {
  return [
    matrix[0], matrix[3], matrix[6], 0,
    matrix[1], matrix[4], matrix[7], 0,
    matrix[2], matrix[5], matrix[8], 0,
    0, 0, 0, 1,
  ];
}

export function orientationCssMatrix3d(options = {}) {
  return cssMatrix3dValues(cssOrientationMatrix(options));
}

export function renderPhone(element, { alpha = 0, beta = 0, gamma = 0, screenAngle = 0, source = '—' } = {}) {
  const values = orientationCssMatrix3d({ alpha, beta, gamma, screenAngle });
  if (!element) return values;
  const formatted = values.map((value) => Number(value.toFixed(6))).join(',');
  element.style.setProperty('--phone-transform', `matrix3d(${formatted})`);
  element.dataset.source = source;
  return values;
}
