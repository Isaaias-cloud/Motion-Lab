import { circularDifferenceDegrees, finite, meanCircularDegrees, standardDeviation } from './geometry.js';

export const CALIBRATION_DEFAULTS = Object.freeze({
  minSamples: 12,
  maxAlphaSpreadDegrees: 8,
  maxTiltSpreadDegrees: 5,
  stableVariance: 2.5,
});

export function validOrientation(sample) {
  return Boolean(sample)
    && finite(sample.beta) && finite(sample.gamma)
    && finite(sample.screenAngle);
}

export function neutralStats(samples, options = {}) {
  const params = { ...CALIBRATION_DEFAULTS, ...options };
  const valid = samples.filter(validOrientation);
  if (valid.length < params.minSamples) {
    return { valid: false, reason: `Se requieren ${params.minSamples} muestras válidas`, count: valid.length };
  }
  const alphaValues = valid.filter((sample) => finite(sample.alpha)).map((sample) => sample.alpha);
  const alpha = alphaValues.length ? meanCircularDegrees(alphaValues) : null;
  const beta = valid.reduce((sum, sample) => sum + sample.beta, 0) / valid.length;
  const gamma = valid.reduce((sum, sample) => sum + sample.gamma, 0) / valid.length;
  const alphaSpread = alpha !== null && alphaValues.length ? Math.max(...alphaValues.map((value) => Math.abs(circularDifferenceDegrees(value, alpha)))) : 0;
  const betaSpread = Math.max(...valid.map((sample) => Math.abs(sample.beta - beta)));
  const gammaSpread = Math.max(...valid.map((sample) => Math.abs(sample.gamma - gamma)));
  const variance = Math.max(
    standardDeviation(valid.map((sample) => sample.beta)) ?? Infinity,
    standardDeviation(valid.map((sample) => sample.gamma)) ?? Infinity,
  );
  const stable = alphaSpread <= params.maxAlphaSpreadDegrees
    && betaSpread <= params.maxTiltSpreadDegrees
    && gammaSpread <= params.maxTiltSpreadDegrees
    && variance <= params.stableVariance;
  return {
    valid: stable,
    reason: stable ? 'Neutral estable' : 'Neutral inestable o con ruido excesivo',
    count: valid.length,
    neutral: stable ? { alpha, beta, gamma, screenAngle: valid.at(-1).screenAngle } : null,
    spread: { alpha: alphaSpread, beta: betaSpread, gamma: gammaSpread, variance },
  };
}

export function relativeOrientation(sample, calibration) {
  if (!validOrientation(sample) || !calibration?.neutral) return null;
  if (sample.screenAngle !== calibration.neutral.screenAngle) return { ambiguous: true, reason: 'Cambió la orientación de pantalla' };
  return {
    alpha: finite(sample.alpha) && finite(calibration.neutral.alpha) ? circularDifferenceDegrees(sample.alpha, calibration.neutral.alpha) : null,
    beta: sample.beta - calibration.neutral.beta,
    gamma: sample.gamma - calibration.neutral.gamma,
    screenAngle: sample.screenAngle,
    ambiguous: false,
  };
}

export function lowPass(previous, current, factor = 0.2) {
  if (!finite(current)) return previous ?? null;
  if (!finite(previous)) return current;
  return previous + (current - previous) * factor;
}
