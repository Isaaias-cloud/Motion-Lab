import { CONFIG, MODES } from './config.js';
import { EventLog } from './event-log.js';
import { SensorManager } from './sensor-manager.js';
import { neutralStats, relativeOrientation } from './calibration.js';
import { OrientationEngine } from './orientation-engine.js';
import { ShakeEngine } from './shake-engine.js';
import { simulatedCatalog } from './command-catalog.js';
import { SimulationAdapter } from './simulation-adapter.js';
import { CommandController } from './command-controller.js';
import { MotionUI } from './ui.js';
import { renderPhone } from './phone-renderer.js';
import { ApiClient } from './api-client.js';
import { AuthSession } from './auth-session.js';
import { Connectivity } from './connectivity.js';
import { WsClient } from './ws-client.js';

const ui = new MotionUI(document);
const log = new EventLog();
const writeLog = (level, message, details) => { const item = log.add(level, message, details); ui.log(item); };
const catalog = simulatedCatalog(CONFIG.vehicleId);
const adapter = new SimulationAdapter({ onEvent: (event) => { ui.text('#last-wss', `${event.event} · SIMULADO`); writeLog('info', `Evento local: ${event.event}`, event); } });
const controller = new CommandController({ catalog, adapter, log, onState: (state) => updateController(state) });
const orientationEngine = new OrientationEngine();
const shakeEngine = new ShakeEngine();
const api = new ApiClient({ allowRemote: false, getAccessToken: () => null, log });
const session = new AuthSession({ api, onChange: () => {} });
const connectivity = new Connectivity({ api, log, onChange: (state) => { ui.badge('#api-status', state.api === 'AVAILABLE' ? 'Disponible' : 'Sin verificar', state.api === 'AVAILABLE' ? 'success' : 'secondary'); ui.badge('#rds-status', state.rds === 'CONNECTED' ? 'Conectado' : 'Sin verificar', state.rds === 'CONNECTED' ? 'success' : 'secondary'); } });
const observer = new WsClient({ vehicleId: CONFIG.vehicleId, tokenProvider: () => session.getAccessToken(), enabled: false, log, onState: (state) => { const connected = state.state === 'online'; ui.badge('#wss-status', connected ? 'Observando' : state.state === 'blocked' ? 'Bloqueado' : 'Sin verificar', connected ? 'success' : 'secondary'); } });
let calibration = null;
let sampleHistory = [];
let simulatorActive = true;
let lastSample = null;
let syntheticValues = { alpha: 0, beta: 0, gamma: 0, acceleration: { x: 0, y: 0, z: 0 } };

function fmt(value, digits = 1) { return Number.isFinite(value) ? Number(value).toFixed(digits) : '—'; }
function updateController(state) {
  ui.setControl(state.state);
  ui.text('#command-name', state.active?.nombre ?? 'DETENER');
  ui.text('#command-code', `código ${state.active?.codigo ?? 0}`);
  ui.text('#safety-message', state.armed ? 'Habilitación mantenida; solo existe un comando activo.' : 'El transporte remoto está bloqueado durante ES-03.');
}
function updateReadouts(sample) {
  const o = sample?.orientation;
  const a = sample?.acceleration;
  ui.text('#alpha-value', fmt(o?.alpha)); ui.text('#beta-value', fmt(o?.beta)); ui.text('#gamma-value', fmt(o?.gamma));
  ui.text('#acc-x', fmt(a?.x)); ui.text('#acc-y', fmt(a?.y)); ui.text('#acc-z', fmt(a?.z)); ui.text('#vertical-value', fmt(sample?.vertical?.value)); ui.text('#sample-age', fmt(sample?.ageMs ?? 0, 0));
  renderPhone(document.querySelector('#phone-visual'), { alpha: o?.alpha, beta: o?.beta, gamma: o?.gamma, source: sample?.source === 'real' ? 'REAL' : 'SINTÉTICA' });
  ui.text('#phone-source', sample?.source === 'real' ? 'REAL' : 'SINTÉTICA'); ui.text('#sample-mode', sample?.source === 'real' ? 'REAL' : 'SINTÉTICA');
}
function processSample(sample) {
  lastSample = sample;
  if (sample?.valid) {
    sampleHistory.push(sample.orientation);
    if (sampleHistory.length > 80) sampleHistory.shift();
    updateReadouts(sample);
    if (calibration) {
      const relative = relativeOrientation(sample.orientation, calibration);
      if (relative?.ambiguous) { calibration = null; orientationEngine.reset(); controller.critical(relative.reason); ui.text('#calibration-state', 'Invalidada'); writeLog('warn', relative.reason); return; }
      const orientation = orientationEngine.update(relative, sample.at);
      const shake = shakeEngine.update(sample.vertical, sample.at);
      if (shake.code) { orientationEngine.reset(); ui.text('#gesture-name', shake.name); ui.text('#gesture-reason', shake.reason); controller.onInterpretation(shake); }
      else if (shake.busy) { ui.text('#gesture-name', 'SACUDIDA'); ui.text('#gesture-reason', shake.reason); }
      else { ui.text('#gesture-name', orientation.name); ui.text('#gesture-reason', orientation.reason); controller.onInterpretation(orientation); }
      const neutral = orientation.code === 0 && orientation.stable === true && !shake.busy;
      controller.setContext({ sensorActive: simulatorActive || sensor.active, calibrated: true, neutral });
      ui.text('#neutral-state', neutral ? 'Confirmado' : 'No confirmado');
    }
    return;
  }
  ui.setSensorState(sample?.stale ? 'ATRASADOS' : 'SIN DATOS', sample?.reason ?? 'Lectura no válida');
  controller.critical(sample?.reason ?? 'Sensores no disponibles');
  orientationEngine.reset(); shakeEngine.reset();
}
const sensor = new SensorManager({ onSample: processSample, onStatus: (status) => {
  const active = status.state === 'active' || status.state === 'reading';
  ui.setSensorState(active ? 'ACTIVOS' : status.state === 'stale' ? 'ATRASADOS' : status.state === 'denied' ? 'DENEGADOS' : status.state === 'insecure' ? 'REQUIERE HTTPS' : 'SIN VERIFICAR', status.reason ?? (active ? 'Lecturas recibidas' : '')); writeLog(status.state === 'error' || status.state === 'denied' || status.state === 'insecure' ? 'warn' : 'info', `Sensores: ${status.state}`, status);
} });

function clearCalibration(reason = 'Calibración pendiente') {
  calibration = null;
  sampleHistory = [];
  orientationEngine.reset();
  shakeEngine.reset();
  ui.text('#calibration-state', 'Pendiente');
  ui.text('#neutral-state', 'No confirmado');
  writeLog('info', reason);
}

function simulatorSample() {
  const now = performance.now();
  const orientation = { ...syntheticValues, screenAngle: 0, at: now };
  processSample({ valid: true, at: now, ageMs: 0, source: 'synthetic', orientation, acceleration: { ...syntheticValues.acceleration }, vertical: { value: Number(syntheticValues.acceleration.y), source: 'synthetic', quality: 'good' } });
}
function setSimulatorActive(value) { simulatorActive = Boolean(value); clearCalibration(simulatorActive ? 'Simulador local activado; calibración reiniciada' : 'Simulador local desactivado; calibración reiniciada'); if (simulatorActive) { sensor.stop('Simulador seleccionado'); ui.text('#simulator-state', 'ACTIVO'); ui.text('#btn-sim-toggle', 'Desactivar simulador'); } else { ui.text('#simulator-state', 'INACTIVO'); ui.text('#btn-sim-toggle', 'Activar simulador'); } controller.setContext({ sensorActive: simulatorActive || sensor.active, calibrated: Boolean(calibration), neutral: false }); }
function calibrate() { const result = neutralStats(sampleHistory, { minSamples: 12 }); if (!result.valid) { ui.text('#calibration-state', 'Inválida'); writeLog('warn', `Calibración rechazada: ${result.reason}`, result); return; } calibration = { neutral: result.neutral }; orientationEngine.reset(); shakeEngine.reset(); ui.text('#calibration-state', `Válida · ${result.count} muestras`); ui.text('#neutral-state', 'Confirmado'); controller.setContext({ sensorActive: simulatorActive || sensor.active, calibrated: true, neutral: true }); writeLog('info', 'Neutral calibrada', result.spread); }
function releaseHold() { controller.setEnabledHold(false); }
function setupHoldButton() { const button = document.querySelector('#btn-hold'); button.addEventListener('pointerdown', (event) => { event.preventDefault(); button.setPointerCapture?.(event.pointerId); controller.setEnabledHold(true); controller.arm(); }); ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave'].forEach((type) => button.addEventListener(type, releaseHold)); }
function setupSimulator() { for (const id of ['alpha', 'beta', 'gamma', 'accel']) { const input = document.querySelector(`#sim-${id}`); input.addEventListener('input', () => { const value = Number(input.value); if (id === 'accel') syntheticValues.acceleration.y = value; else syntheticValues[id] = value; ui.text(`#sim-${id}-output`, `${value}${id === 'accel' ? ' m/s²' : '°'}`); if (simulatorActive) simulatorSample(); }); } document.querySelector('#btn-sim-toggle').addEventListener('click', () => setSimulatorActive(!simulatorActive)); document.querySelector('#btn-sim-neutral').addEventListener('click', () => { syntheticValues = { alpha: 0, beta: 0, gamma: 0, acceleration: { x: 0, y: 0, z: 0 } }; for (const id of ['alpha', 'beta', 'gamma', 'accel']) { const input = document.querySelector(`#sim-${id}`); input.value = 0; ui.text(`#sim-${id}-output`, `0${id === 'accel' ? ' m/s²' : '°'}`); } simulatorSample(); }); const shake = (value) => { if (!simulatorActive) return; syntheticValues.acceleration.y = value; simulatorSample(); setTimeout(() => { syntheticValues.acceleration.y = 0; simulatorSample(); }, 150); }; document.querySelector('#btn-shake-up').addEventListener('click', () => shake(8)); document.querySelector('#btn-shake-down').addEventListener('click', () => shake(-8)); }
function stopForLifecycle(reason) { sensor.stop(reason); controller.critical(reason); }
function setupEvents() { document.querySelector('#btn-sensors').addEventListener('click', async (event) => { if (sensor.active) { sensor.stop(); controller.critical('Sensores desactivados'); event.currentTarget.textContent = 'Activar sensores'; return; } setSimulatorActive(false); const ok = await sensor.start({ requestPermission: true }); event.currentTarget.textContent = ok ? 'Desactivar sensores' : 'Activar sensores'; controller.setContext({ sensorActive: ok, calibrated: Boolean(calibration), neutral: false }); }); document.querySelector('#btn-calibrate').addEventListener('click', calibrate); document.querySelector('#btn-stop').addEventListener('click', () => void controller.stop('DETENER manual', true)); document.querySelectorAll('[data-command-code]').forEach((button) => button.addEventListener('click', () => void controller.requestButton(Number(button.dataset.commandCode)))); document.querySelector('#btn-clear-log').addEventListener('click', () => { log.clear(); document.querySelector('#event-log').replaceChildren(); }); document.querySelector('#login-form').addEventListener('submit', (event) => { event.preventDefault(); document.querySelector('#login-message').textContent = 'Bloqueado durante ES-03: no se enviaron credenciales ni se ejecutó login real.'; writeLog('warn', 'Login remoto bloqueado durante ES-03'); }); document.querySelector('#vehicle-select').addEventListener('change', (event) => { if (event.target.value !== '1') { event.target.value = '1'; } controller.critical('Cambio de vehículo no disponible sin catálogo remoto'); }); window.addEventListener('blur', () => controller.critical('Pérdida de foco')); document.addEventListener('visibilitychange', () => { if (document.hidden) stopForLifecycle('Página oculta'); }); window.addEventListener('pagehide', () => stopForLifecycle('Página cerrada')); }

setupHoldButton(); setupSimulator(); setupEvents(); connectivity.check({ allowRemote: false }); observer.connect(); controller.setContext({ sensorActive: true, calibrated: false, neutral: false }); simulatorSample(); writeLog('info', 'IoT Motion Lab iniciado en modo local');
