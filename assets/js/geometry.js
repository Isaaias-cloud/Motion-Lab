export const EPSILON = 1e-6;
export const STANDARD_GRAVITY_MPS2 = 9.80665;

export function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function finiteVector(vector) {
  return Boolean(vector) && finite(vector.x) && finite(vector.y) && finite(vector.z);
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeDegrees(value) {
  if (!finite(value)) return null;
  return ((value % 360) + 360) % 360;
}

export function circularDifferenceDegrees(value, reference) {
  const a = normalizeDegrees(value);
  const b = normalizeDegrees(reference);
  if (a === null || b === null) return null;
  return ((a - b + 540) % 360) - 180;
}

export function meanCircularDegrees(values) {
  const valid = values.filter(finite).map((value) => value * Math.PI / 180);
  if (!valid.length) return null;
  const x = valid.reduce((sum, value) => sum + Math.cos(value), 0) / valid.length;
  const y = valid.reduce((sum, value) => sum + Math.sin(value), 0) / valid.length;
  if (Math.hypot(x, y) < EPSILON) return null;
  return normalizeDegrees(Math.atan2(y, x) * 180 / Math.PI);
}

export function rotateScreenPlane(vector, screenAngle = 0) {
  const radians = normalizeDegrees(screenAngle) * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: vector.x * cos - vector.y * sin, y: vector.x * sin + vector.y * cos, z: vector.z };
}

export function eulerMatrix({ alpha = 0, beta = 0, gamma = 0 } = {}) {
  const a = alpha * Math.PI / 180;
  const b = beta * Math.PI / 180;
  const g = gamma * Math.PI / 180;
  const ca = Math.cos(a), sa = Math.sin(a);
  const cb = Math.cos(b), sb = Math.sin(b);
  const cg = Math.cos(g), sg = Math.sin(g);
  // Device orientation convention: Rz(alpha) · Rx(beta) · Ry(gamma).
  return [
    ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg,
    sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg,
    -cb * sg, sb, cb * cg,
  ];
}

export function transformVector(matrix, vector) {
  return {
    x: matrix[0] * vector.x + matrix[1] * vector.y + matrix[2] * vector.z,
    y: matrix[3] * vector.x + matrix[4] * vector.y + matrix[5] * vector.z,
    z: matrix[6] * vector.x + matrix[7] * vector.y + matrix[8] * vector.z,
  };
}

export function deviceToWorld(vector, orientation, screenAngle = 0) {
  if (!finiteVector(vector) || !orientation) return null;
  const screenAdjusted = rotateScreenPlane(vector, -Number(screenAngle || 0));
  return transformVector(eulerMatrix(orientation), screenAdjusted);
}

export function worldAcceleration({ acceleration, accelerationIncludingGravity, orientation, screenAngle = 0 } = {}) {
  const source = finiteVector(acceleration)
    ? { vector: acceleration, source: 'acceleration' }
    : finiteVector(accelerationIncludingGravity)
      ? { vector: accelerationIncludingGravity, source: 'accelerationIncludingGravity' }
      : null;
  if (!source || !orientation) return { x: null, y: null, z: null, horizontalMagnitude: null, source: source?.source ?? 'unavailable', quality: 'insufficient' };
  const world = deviceToWorld(source.vector, orientation, screenAngle);
  if (!world || !finite(world.x) || !finite(world.y) || !finite(world.z)) return { x: null, y: null, z: null, horizontalMagnitude: null, source: source.source, quality: 'insufficient' };
  const gravity = source.source === 'acceleration'
    ? 0
    : Math.abs(world.y - STANDARD_GRAVITY_MPS2) <= Math.abs(world.y + STANDARD_GRAVITY_MPS2)
      ? STANDARD_GRAVITY_MPS2
      : -STANDARD_GRAVITY_MPS2;
  const dynamic = { x: world.x, y: world.y - gravity, z: world.z };
  return { x: dynamic.x, y: dynamic.y, z: dynamic.z, horizontalMagnitude: Math.hypot(dynamic.x, dynamic.z), source: source.source, quality: source.source === 'acceleration' ? 'good' : 'estimated', gravityCompensated: source.source === 'accelerationIncludingGravity' };
}

export function worldVerticalAcceleration(options = {}) {
  const result = worldAcceleration(options);
  return { ...result, value: result.y };
}

export function standardDeviation(values) {
  const valid = values.filter(finite);
  if (valid.length < 2) return null;
  const mean = valid.reduce((sum, value) => sum + value, 0) / valid.length;
  return Math.sqrt(valid.reduce((sum, value) => sum + (value - mean) ** 2, 0) / valid.length);
}
