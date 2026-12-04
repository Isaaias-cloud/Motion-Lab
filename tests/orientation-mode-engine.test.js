import test from 'node:test';
import assert from 'node:assert/strict';
import { OrientationEngine } from '../assets/js/orientation-engine.js';
import { ORIENTATION_MODES, OrientationModeEngine } from '../assets/js/orientation-mode-engine.js';

function sample({ alpha = 0, beta = 0, gamma = 0 } = {}) {
  return { alpha, beta, gamma, screenAngle: 0 };
}

function relative({ alpha = 0, beta = 0, gamma = 0 } = {}) {
  return { alpha, beta, gamma, ambiguous: false };
}

test('confirma vertical, cambia a horizontal con neutral independiente y regresa con histéresis', () => {
  const modes = new OrientationModeEngine();
  modes.setVerticalReference(sample());
  assert.equal(modes.update({ relative: relative(), sample: sample() }, 0).state, ORIENTATION_MODES.VERTICAL);
  const transition = modes.update({ relative: relative({ alpha: 90 }), sample: sample({ alpha: 90, gamma: -30 }) }, 100);
  assert.equal(transition.state, ORIENTATION_MODES.TRANSITION);
  assert.equal(transition.ready, false);
  const horizontalPending = modes.update({ relative: relative({ alpha: 90 }), sample: sample({ alpha: 90, gamma: -30 }) }, 350);
  assert.equal(horizontalPending.state, ORIENTATION_MODES.HORIZONTAL);
  assert.equal(horizontalPending.horizontalCalibrated, true);
  assert.equal(horizontalPending.ready, false);
  const horizontal = modes.update({ relative: relative({ alpha: 90 }), sample: sample({ alpha: 90, gamma: -30 }) }, 600);
  assert.equal(horizontal.state, ORIENTATION_MODES.HORIZONTAL);
  assert.equal(horizontal.ready, true);
  const nearHorizontal = modes.update({ relative: relative({ alpha: 68 }), sample: sample({ alpha: 68, gamma: -30 }) }, 650);
  assert.equal(nearHorizontal.state, ORIENTATION_MODES.HORIZONTAL);
  const backTransition = modes.update({ relative: relative({ alpha: 0 }), sample: sample() }, 700);
  assert.equal(backTransition.state, ORIENTATION_MODES.TRANSITION);
  const verticalPending = modes.update({ relative: relative({ alpha: 0 }), sample: sample() }, 950);
  assert.equal(verticalPending.state, ORIENTATION_MODES.VERTICAL);
  assert.equal(verticalPending.ready, false);
  assert.equal(modes.update({ relative: relative({ alpha: 0 }), sample: sample() }, 1200).ready, true);
});

test('no confunde alpha de pala con transición hasta la banda horizontal', () => {
  const modes = new OrientationModeEngine();
  modes.setVerticalReference(sample());
  const verticalRotation = modes.update({ relative: relative({ alpha: 25 }), sample: sample({ alpha: 25 }) }, 0);
  assert.equal(verticalRotation.state, ORIENTATION_MODES.VERTICAL);
  assert.equal(verticalRotation.ready, true);
  const orientation = new OrientationEngine();
  const pala = orientation.update(relative({ alpha: 25 }), 0);
  assert.equal(pala.code, 9);
  assert.equal(modes.update({ relative: relative({ alpha: 90 }), sample: sample({ alpha: 90, gamma: -30 }) }, 100).state, ORIENTATION_MODES.TRANSITION);
});

test('horizontal usa gamma longitudinal y beta relativo sin aceptar alpha como pala', () => {
  const modes = new OrientationModeEngine();
  modes.setVerticalReference(sample());
  modes.update({ relative: relative({ alpha: 90 }), sample: sample({ alpha: 90, gamma: -30 }) }, 0);
  modes.update({ relative: relative({ alpha: 90 }), sample: sample({ alpha: 90, gamma: -30 }) }, 250);
  const ready = modes.update({ relative: relative({ alpha: 90 }), sample: sample({ alpha: 90, gamma: -30 }) }, 500);
  assert.equal(ready.ready, true);
  const orientation = new OrientationEngine(); orientation.setMode(ORIENTATION_MODES.HORIZONTAL);
  assert.equal(orientation.update(modes.horizontalRelative(sample({ alpha: 90, gamma: -20 })), 0, { mode: ORIENTATION_MODES.HORIZONTAL, sample: sample({ alpha: 90, gamma: -20 }) }).code, 1);
  assert.equal(orientation.update(modes.horizontalRelative(sample({ alpha: 90, gamma: -25 })), 100, { mode: ORIENTATION_MODES.HORIZONTAL, sample: sample({ alpha: 90, gamma: -25 }) }).code, 0);
  assert.equal(orientation.update(modes.horizontalRelative(sample({ alpha: 90, gamma: -50 })), 250, { mode: ORIENTATION_MODES.HORIZONTAL, sample: sample({ alpha: 90, gamma: -50 }) }).code, 3);
  assert.equal(orientation.update(modes.horizontalRelative(sample({ alpha: 90, gamma: -40 })), 350, { mode: ORIENTATION_MODES.HORIZONTAL, sample: sample({ alpha: 90, gamma: -40 }) }).code, 0);
  assert.equal(orientation.update(modes.horizontalRelative(sample({ alpha: 90, beta: -20, gamma: -30 })), 500, { mode: ORIENTATION_MODES.HORIZONTAL, sample: sample({ alpha: 90, beta: -20, gamma: -30 }) }).code, 2);
  assert.equal(orientation.update(modes.horizontalRelative(sample({ alpha: 90, beta: 20, gamma: -30 })), 750, { mode: ORIENTATION_MODES.HORIZONTAL, sample: sample({ alpha: 90, beta: 20, gamma: -30 }) }).code, 4);
  assert.equal(orientation.update(modes.horizontalRelative(sample({ alpha: 90, gamma: -30 })), 1000, { mode: ORIENTATION_MODES.HORIZONTAL, sample: sample({ alpha: 90, gamma: -30 }) }).code, 0);
});

test('orientación inválida bloquea el modo', () => {
  const modes = new OrientationModeEngine();
  modes.setVerticalReference(sample());
  const result = modes.update({ relative: relative({ alpha: 130 }), sample: sample({ alpha: 130 }) }, 0);
  assert.equal(result.state, ORIENTATION_MODES.INVALID);
  assert.equal(result.ready, false);
});
