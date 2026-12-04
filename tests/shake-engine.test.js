import test from 'node:test';
import assert from 'node:assert/strict';
import { ShakeEngine } from '../assets/js/shake-engine.js';

test('reconoce una sacudida ascendente y bloquea el doble conteo', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: 8, quality: 'good' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: 0, quality: 'good' }, 150).code, 12);
  assert.equal(engine.update({ verticalAcceleration: -8, quality: 'good' }, 200).code, null);
  assert.match(engine.update({ verticalAcceleration: 0, quality: 'good' }, 1100).reason, /neutral|Neutral/);
});

test('descarta calidad insuficiente y frenado fuera de ventana', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: 8, quality: 'insufficient' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: 8, quality: 'good' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: -8, quality: 'good' }, 400).code, null);
  assert.equal(engine.state, 'IDLE');
});

test('reconoce una sacudida horizontal alternada como ACTIVAR_RUIDO', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: 0, horizontalX: 8, horizontalZ: 0, quality: 'good' }, 0).code, null);
  const result = engine.update({ verticalAcceleration: 0, horizontalX: -8, horizontalZ: 0, quality: 'good' }, 150);
  assert.equal(result.code, 5);
  assert.equal(result.name, 'ACTIVAR_RUIDO');
  assert.match(result.reason, /horizontal/);
  assert.equal(engine.update({ verticalAcceleration: 0, horizontalX: 8, horizontalZ: 0, quality: 'good' }, 200).code, null);
  assert.match(engine.update({ verticalAcceleration: 0, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 1100).reason, /neutral|Neutral/);
});

test('registra máximos, duración, umbral y resultado de sacudida vertical', () => {
  const engine = new ShakeEngine({ wallClock: () => '2026-12-03T12:34:56.000Z' });
  engine.update({ verticalAcceleration: 7, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 100);
  const result = engine.update({ verticalAcceleration: -4, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 230);
  assert.equal(result.code, 12);
  assert.deepEqual(result.diagnostic, {
    verticalPositiveMax: 7,
    verticalNegativeMin: -4,
    durationMs: 130,
    thresholdMps2: 5,
    direction: 'ascendente',
    result: 'CONFIRMADA',
    reason: 'Sacudida ascendente reconocida',
    command: 'MIRAR_ARRIBA',
    recognizedAt: '2026-12-03T12:34:56.000Z',
  });
  assert.equal(engine.update({ verticalAcceleration: 0, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 1100).diagnostic.result, 'CONFIRMADA');
});

test('acepta distintas intensidades y frecuencias dentro de parámetros configurables', () => {
  const fast = new ShakeEngine({ threshold: 4, minMs: 80, maxMs: 220 });
  assert.equal(fast.update({ verticalAcceleration: 5, quality: 'good' }, 0).code, null);
  assert.equal(fast.update({ verticalAcceleration: 0, quality: 'good' }, 90).code, 12);
  const slow = new ShakeEngine({ threshold: 4, minMs: 80, maxMs: 220 });
  slow.update({ verticalAcceleration: -5, quality: 'good' }, 0);
  assert.equal(slow.update({ verticalAcceleration: 0, quality: 'good' }, 221).code, null);
  assert.match(slow.reason, /vencida/);
});

test('conserva sacudida vertical descendente y no duplica activaciones', () => {
  const engine = new ShakeEngine();
  assert.equal(engine.update({ verticalAcceleration: -8, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 0).code, null);
  assert.equal(engine.update({ verticalAcceleration: 0, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 150).code, 13);
  assert.equal(engine.update({ verticalAcceleration: 8, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 200).code, null);
});

test('rechaza ruido y movimientos ambiguos sin generar comandos', () => {
  const noise = new ShakeEngine();
  assert.equal(noise.update({ verticalAcceleration: 1, horizontalX: 2, horizontalZ: 1, quality: 'good' }, 0).code, null);
  assert.match(noise.update({ verticalAcceleration: 0, horizontalX: 0, horizontalZ: 0, quality: 'good' }, 100).reason, /Listo|neutral/i);
  const ambiguous = new ShakeEngine();
  const result = ambiguous.update({ verticalAcceleration: 8, horizontalX: 8, horizontalZ: 0, quality: 'good' }, 0);
  assert.equal(result.code, null);
  assert.equal(ambiguous.state, 'IDLE');
  assert.match(result.reason, /ambigua/);
  assert.equal(result.diagnostic.result, 'RECHAZADA');
});
