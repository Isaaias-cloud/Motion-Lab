import { circularDifferenceDegrees, finite, meanCircularDegrees, standardDeviation } from './geometry.js';

export const CALIBRATION_DEFAULTS = Object.freeze({
  minSamples: 12,
  windowMs: 1500,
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
  const input = Array.isArray(samples) ? samples : [];
  const valid = input.filter(validOrientation);
  const discarded = input.length - valid.length;
  const discardedReasons = {
    missingSample: input.filter((sample) => !sample).length,
    nonFiniteOrientation: input.filter((sample) => Boolean(sample) && !validOrientation(sample)).length,
  };
  const sourceValues = [...new Set(valid.map((sample) => sample.source ?? sample.eventType).filter(Boolean))];
  const timestamps = valid.map((sample) => Number(sample.at)).filter(Number.isFinite);
  const windowStart = timestamps.length ? Math.min(...timestamps) : null;
  const windowEnd = timestamps.length ? Math.max(...timestamps) : null;
  const windowDurationMs = windowStart !== null ? Math.max(0, windowEnd - windowStart) : null;
  const metadata = {
    inputCount: input.length,
    count: valid.length,
    discarded,
    discardedReasons,
    source: sourceValues.length === 1 ? sourceValues[0] : sourceValues.length ? 'mixta' : null,
    sources: sourceValues,
    windowLimitMs: params.windowMs,
    windowDurationMs,
    windowStart,
    windowEnd,
  };
  if (valid.length < params.minSamples) {
    return { ...metadata, valid: false, reason: `Muestras válidas insuficientes: ${valid.length}/${params.minSamples}`, thresholds: { alpha: params.maxAlphaSpreadDegrees, tilt: params.maxTiltSpreadDegrees, variance: params.stableVariance } };
  }
  if (sourceValues.length > 1) {
    return { ...metadata, valid: false, reason: `Fuentes mezcladas: ${sourceValues.join(' + ')}`, thresholds: { alpha: params.maxAlphaSpreadDegrees, tilt: params.maxTiltSpreadDegrees, variance: params.stableVariance } };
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
  const ranges = {
    beta: { min: Math.min(...valid.map((sample) => sample.beta)), max: Math.max(...valid.map((sample) => sample.beta)) },
    gamma: { min: Math.min(...valid.map((sample) => sample.gamma)), max: Math.max(...valid.map((sample) => sample.gamma)) },
  };
  const spread = { alpha: alphaSpread, beta: betaSpread, gamma: gammaSpread, variance };
  const thresholds = { alpha: params.maxAlphaSpreadDegrees, tilt: params.maxTiltSpreadDegrees, variance: params.stableVariance };
  const stable = alphaSpread <= thresholds.alpha
    && betaSpread <= thresholds.tilt
    && gammaSpread <= thresholds.tilt
    && variance <= thresholds.variance;
  const reason = stable
    ? 'Neutral estable'
    : alphaSpread > thresholds.alpha
      ? `alpha Δ=${alphaSpread.toFixed(2)}°, límite=${thresholds.alpha.toFixed(2)}°`
      : betaSpread > thresholds.tilt
        ? `beta Δ=${betaSpread.toFixed(2)}°, límite=${thresholds.tilt.toFixed(2)}°`
        : gammaSpread > thresholds.tilt
          ? `gamma Δ=${gammaSpread.toFixed(2)}°, límite=${thresholds.tilt.toFixed(2)}°`
          : `ruido σ=${variance.toFixed(2)}°, límite=${thresholds.variance.toFixed(2)}°`;
  return {
    ...metadata,
    valid: stable,
    reason,
    neutral: stable ? { alpha, beta, gamma, screenAngle: valid.at(-1).screenAngle } : null,
    spread,
    ranges,
    thresholds,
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
