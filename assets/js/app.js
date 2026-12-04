import { CONFIG, MODES, STATES } from './config.js';
import { EventLog } from './event-log.js';
import { SensorManager } from './sensor-manager.js';
import { neutralStats, relativeOrientation } from './calibration.js';
import { OrientationEngine } from './orientation-engine.js';
import { ORIENTATION_MODES, OrientationModeEngine } from './orientation-mode-engine.js';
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
const controller = new CommandController({ catalog, adapter, enablement: 'latch', log, onState: (state) => updateController(state) });
const orientationEngine = new OrientationEngine();
const modeEngine = new OrientationModeEngine();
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
let latestShakeDiagnostic = null;
let lastAcceptedCommand = '—';

function fmt(value, digits = 1) { return Number.isFinite(value) ? Number(value).toFixed(digits) : '—'; }
function timeLabel() { return new Date().toLocaleTimeString(); }
function shakeDiagnosticText(diagnostic) {
  if (!diagnostic) return `Última sacudida vertical: sin registro · último comando ${lastAcceptedCommand}`;
  const recognizedAt = diagnostic.recognizedAt ? new Date(diagnostic.recognizedAt).toLocaleTimeString() : 'en curso';
  return `Última vertical: +${fmt(diagnostic.verticalPositiveMax)} / ${fmt(diagnostic.verticalNegativeMin)} m/s² · ${fmt(diagnostic.durationMs, 0)} ms · umbral ${fmt(diagnostic.thresholdMps2)} · ${diagnostic.direction ?? '—'} · ${diagnostic.result} · ${diagnostic.reason} · comando ${lastAcceptedCommand} · ${recognizedAt}`;
}
function updateModeUI(modeState) {
  const state = modeState?.state ?? ORIENTATION_MODES.INVALID;
  const modeLabel = state === ORIENTATION_MODES.TRANSITION ? 'TRANSICIÓN' : state;
  ui.text('#orientation-mode', modeLabel);
  ui.text('#orientation-mode-detail', modeState?.reason ?? 'Orientación no válida');
  ui.text('#mode-calibration', `Vertical: ${modeState?.verticalCalibrated ? 'lista' : 'pendiente'} · Horizontal: ${modeState?.horizontalCalibrated ? 'lista' : 'pendiente'}`);
  const guide = state === ORIENTATION_MODES.HORIZONTAL
    ? 'Horizontal: gamma > −25° AVANZAR · gamma < −40° RETROCEDER · beta − GIRAR_IZQUIERDA / beta + GIRAR_DERECHA.'
    : state === ORIENTATION_MODES.VERTICAL
      ? 'Vertical: beta − MIRAR_ABAJO · beta + MIRAR_ARRIBA · gamma gira · alpha controla la pala.'
      : 'Coloca el teléfono en la posición estable indicada y espera la confirmación de transición.';
  ui.text('#orientation-guide', guide);
}
function updateController(state) {
  const labels = { [STATES.DISARMED]: 'DESARMADO', [STATES.CALIBRATING]: 'CALIBRANDO', [STATES.ARMED]: 'HABILITADO', [STATES.CONFIRMING]: 'ESPERANDO GESTO', [STATES.EXECUTING]: 'EJECUTANDO LOCAL', [STATES.STOPPING]: 'DETENIENDO', [STATES.FAILED]: 'BLOQUEADO' };
  const tones = { [STATES.ARMED]: 'success', [STATES.EXECUTING]: 'info', [STATES.CONFIRMING]: 'warning', [STATES.STOPPING]: 'danger', [STATES.FAILED]: 'danger' };
  ui.setControl(labels[state.state] ?? state.state, tones[state.state] ?? 'secondary');
  ui.text('#command-name', state.active?.nombre ?? 'DETENER');
  ui.text('#command-code', `código ${state.active?.codigo ?? 0}`);
  ui.text('#command-acceptance', state.active ? state.reason === 'comando simulado' ? 'Aceptado localmente · SIMULADO · no enviado' : 'Solicitud local en curso · no enviado' : state.state === STATES.STOPPING ? 'DETENER local prioritario' : 'Sin aceptación local');
  if (state.reason === 'comando simulado' && state.active) { lastAcceptedCommand = state.active.nombre; ui.text('#shake-diagnostic', shakeDiagnosticText(latestShakeDiagnostic)); }
  ui.setHoldState(state.armed ? 'habilitado; pulsa para deshabilitar' : state.hold ? 'esperando neutral' : 'deshabilitado', state.armed ? 'success' : state.hold ? 'warning' : 'muted');
  ui.text('#safety-message', state.armed ? 'Control local habilitado; solo existe un comando activo.' : 'El transporte remoto está bloqueado durante ES-03.');
  if (state.reason && state.reason !== 'contexto actualizado') ui.text('#last-action', `${state.reason} · ${timeLabel()}`);
}
function updateReadouts(sample) {
  const o = sample?.orientation;
  const a = sample?.acceleration;
  ui.text('#alpha-value', fmt(o?.alpha)); ui.text('#beta-value', fmt(o?.beta)); ui.text('#gamma-value', fmt(o?.gamma));
  ui.text('#acc-x', fmt(a?.x)); ui.text('#acc-y', fmt(a?.y)); ui.text('#acc-z', fmt(a?.z)); ui.text('#vertical-value', fmt(sample?.vertical?.value)); ui.text('#sample-age', fmt(sample?.ageMs ?? 0, 0));
  renderPhone(document.querySelector('#phone-visual'), { alpha: o?.alpha, beta: o?.beta, gamma: o?.gamma, screenAngle: o?.screenAngle, source: sample?.source === 'real' ? 'REAL' : 'SINTÉTICA' });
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
      const modeState = modeEngine.update({ relative, sample: sample.orientation }, sample.at);
      updateModeUI(modeState);
      if (modeState.state === ORIENTATION_MODES.TRANSITION || modeState.state === ORIENTATION_MODES.INVALID || !modeState.ready) {
        orientationEngine.reset(); shakeEngine.reset(modeState.reason);
        controller.setOrientationReady(false, modeState.reason);
        ui.text('#gesture-candidate', modeState.state === ORIENTATION_MODES.TRANSITION ? 'TRANSICIÓN' : 'DETENER');
        ui.text('#gesture-stability', `${modeState.reason} · ${Math.round(modeState.stabilityMs)} ms`);
        ui.text('#gesture-name', 'DETENER');
        ui.text('#gesture-reason', 'Comandos bloqueados hasta confirmar modo y neutral');
        controller.setContext({ sensorActive: simulatorActive || sensor.active, calibrated: true, neutral: false });
        ui.text('#neutral-state', 'No confirmado');
        return;
      }
      controller.setOrientationReady(true, modeState.reason);
      orientationEngine.setMode(modeState.mode);
      const orientation = orientationEngine.update(modeState.modeRelative ?? relative, sample.at, { mode: modeState.mode, sample: sample.orientation });
      const shake = shakeEngine.update(sample.vertical, sample.at);
      latestShakeDiagnostic = shake.diagnostic;
      const shakeCandidate = shake.candidateName && shake.candidateName !== 'SACUDIDA' ? shake.candidateName : null;
      const shakeVisible = shake.busy || Boolean(shakeCandidate);
      ui.text('#shake-readout', `Sacudida · horizontal ${fmt(shake.horizontalAcceleration)} m/s² · vertical ${fmt(shake.verticalAcceleration)} m/s²${shake.lockoutMs ? ` · bloqueo ${Math.ceil(shake.lockoutMs)} ms` : ''}`);
      ui.text('#shake-diagnostic', shakeDiagnosticText(latestShakeDiagnostic));
      ui.text('#relative-angles', `Relativo: α ${fmt(relative.alpha)}° · β ${fmt(relative.beta)}° · γ ${fmt(relative.gamma)}°`);
      ui.text('#gesture-candidate', shakeVisible ? shake.candidateName : orientation.candidateName);
      ui.text('#gesture-stability', shakeVisible ? `${shake.reason}${shake.direction ? ` · ${shake.direction}` : ''}` : `Estabilidad: ${Math.round(orientation.stabilityMs)} / ${CONFIG.gestureStableMs} ms${orientation.stable ? ' · CONFIRMADO' : ''}`);
      if (shake.code) { orientationEngine.reset(); ui.text('#gesture-name', shake.name); ui.text('#gesture-reason', `${shake.reason} · confirmado`); controller.onInterpretation(shake); }
      else if (shake.busy) { ui.text('#gesture-name', 'ESPERANDO'); ui.text('#gesture-reason', shake.reason); }
      else if (shakeVisible) { ui.text('#gesture-name', 'RECHAZADA'); ui.text('#gesture-reason', shake.reason); }
      else { ui.text('#gesture-name', orientation.stable ? orientation.name : 'ESPERANDO'); ui.text('#gesture-reason', orientation.stable ? `${orientation.reason} · confirmado` : `${orientation.reason} · candidato`); controller.onInterpretation(orientation); }
      const neutral = orientation.code === 0 && orientation.stable === true && !shake.busy;
      controller.setContext({ sensorActive: simulatorActive || sensor.active, calibrated: true, neutral });
      ui.text('#neutral-state', neutral ? 'Confirmado' : 'No confirmado');
    } else {
      ui.text('#relative-angles', 'Ángulos relativos: calibra neutral');
      ui.text('#gesture-candidate', 'CALIBRA NEUTRAL');
      ui.text('#gesture-stability', 'Estabilidad: no disponible');
    }
    return;
  }
  ui.setSensorState(sample?.stale ? 'ATRASADOS' : 'SIN DATOS', sample?.reason ?? 'Lectura no válida');
  controller.critical(sample?.reason ?? 'Sensores no disponibles');
  orientationEngine.reset(); shakeEngine.reset();
}
let lastSensorLog = '';
const sensor = new SensorManager({ onSample: processSample, onStatus: (status) => {
  const active = status.state === 'active' || status.state === 'reading';
  const buttonState = { active: ['Desactivar sensores', 'success'], reading: ['Sensores activos', 'success'], granted: ['Permisos concedidos', 'success'], denied: ['Permiso denegado', 'warning'], insecure: ['Requiere HTTPS', 'warning'], unavailable: ['Sensores no disponibles', 'warning'], error: ['Reintentar sensores', 'warning'], inactive: ['Activar sensores', 'primary'], stale: ['Revisar sensores', 'warning'] }[status.state];
  ui.setSensorState(active ? 'ACTIVOS' : status.state === 'stale' ? 'ATRASADOS' : status.state === 'denied' ? 'DENEGADOS' : status.state === 'insecure' ? 'REQUIERE HTTPS' : 'SIN VERIFICAR', status.reason ?? (active ? 'Lecturas recibidas' : ''));
  if (buttonState) ui.setSensorAction(...buttonState);
  if (status.state === 'granted') ui.feedback('#sensor-feedback', 'Permisos concedidos; esperando lecturas.', 'pending');
  if (status.state === 'denied' || status.state === 'insecure' || status.state === 'unavailable' || status.state === 'error') ui.feedback('#sensor-feedback', status.reason ?? 'Sensores no disponibles.', 'warning');
  if (active) ui.feedback('#sensor-feedback', 'Sensores activos; las lecturas son locales.', 'success');
  const logKey = `${status.state}:${status.reason ?? ''}`;
  if (status.state !== 'reading' && logKey !== lastSensorLog) { lastSensorLog = logKey; writeLog(status.state === 'error' || status.state === 'denied' || status.state === 'insecure' ? 'warn' : 'info', `Sensores: ${status.state}`, status); }
} });

function clearCalibration(reason = 'Calibración pendiente') {
  calibration = null;
  sampleHistory = [];
  orientationEngine.reset();
  shakeEngine.reset();
  modeEngine.reset();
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
function calibrate() { if (controller.armed) controller.critical('Nueva calibración'); ui.feedback('#calibration-feedback', 'Tomando muestras de neutral…', 'pending'); const result = neutralStats(sampleHistory, { minSamples: 12 }); if (!result.valid) { ui.text('#calibration-state', 'Inválida'); ui.feedback('#calibration-feedback', `No aceptada: ${result.reason}`, 'warning'); writeLog('warn', `Calibración rechazada: ${result.reason}`, result); return false; } calibration = { neutral: result.neutral }; orientationEngine.reset(); shakeEngine.reset(); modeEngine.setVerticalReference(result.neutral); controller.setOrientationReady(true, 'Modo vertical calibrado'); ui.text('#calibration-state', `Válida · ${result.count} muestras`); ui.text('#neutral-state', 'Confirmado'); ui.feedback('#calibration-feedback', `Neutral completada con ${result.count} muestras.`, 'success'); controller.setContext({ sensorActive: simulatorActive || sensor.active, calibrated: true, neutral: true }); writeLog('info', 'Neutral calibrada', result.spread); return true; }
function setupLocalEnableButton() { const button = document.querySelector('#btn-local-toggle'); button.addEventListener('click', async () => { if (controller.armed) { ui.feedback('#button-feedback', 'Deshabilitando control local…', 'warning'); await controller.setLocalEnabled(false); return; } ui.feedback('#button-feedback', 'Comprobando sensores, calibración y neutral…', 'pending'); const enabled = controller.setLocalEnabled(true); ui.feedback('#button-feedback', enabled ? 'Control habilitado; mueve el teléfono sin mantener presionado el botón.' : 'Control bloqueado; confirma sensores, calibración y neutral.', enabled ? 'success' : 'warning'); }); }
function setupSimulator() { for (const id of ['alpha', 'beta', 'gamma', 'accel']) { const input = document.querySelector(`#sim-${id}`); input.addEventListener('input', () => { const value = Number(input.value); if (id === 'accel') syntheticValues.acceleration.y = value; else syntheticValues[id] = value; ui.text(`#sim-${id}-output`, `${value}${id === 'accel' ? ' m/s²' : '°'}`); if (simulatorActive) simulatorSample(); }); } document.querySelector('#btn-sim-toggle').addEventListener('click', () => setSimulatorActive(!simulatorActive)); document.querySelector('#btn-sim-neutral').addEventListener('click', () => { syntheticValues = { alpha: 0, beta: 0, gamma: 0, acceleration: { x: 0, y: 0, z: 0 } }; for (const id of ['alpha', 'beta', 'gamma', 'accel']) { const input = document.querySelector(`#sim-${id}`); input.value = 0; ui.text(`#sim-${id}-output`, `0${id === 'accel' ? ' m/s²' : '°'}`); } simulatorSample(); }); const shake = (value) => { if (!simulatorActive) return; syntheticValues.acceleration.y = value; simulatorSample(); setTimeout(() => { syntheticValues.acceleration.y = 0; simulatorSample(); }, 150); }; document.querySelector('#btn-shake-up').addEventListener('click', () => shake(8)); document.querySelector('#btn-shake-down').addEventListener('click', () => shake(-8)); }
function stopForLifecycle(reason) { sensor.stop(reason); controller.critical(reason); }
function setupEvents() {
  const sensorButton = document.querySelector('#btn-sensors');
  sensorButton.addEventListener('click', async () => {
    if (sensor.active) {
      sensor.stop();
      controller.critical('Sensores desactivados');
      ui.setSensorAction('Activar sensores', 'primary');
      ui.feedback('#sensor-feedback', 'Sensores desactivados; control local detenido.', 'muted');
      return;
    }
    setSimulatorActive(false);
    ui.setSensorAction('Solicitando permisos…', 'warning');
    ui.feedback('#sensor-feedback', 'Solicitando permisos de movimiento y orientación…', 'pending');
    const ok = await sensor.start({ requestPermission: true });
    if (!ok) ui.setSensorAction('Activar sensores', 'warning');
    controller.setContext({ sensorActive: ok, calibrated: Boolean(calibration), neutral: false });
  });
  document.querySelector('#btn-calibrate').addEventListener('click', calibrate);
  document.querySelector('#btn-stop').addEventListener('click', () => {
    ui.feedback('#button-feedback', 'DETENER solicitado; desarmando control local…', 'warning');
    void controller.stop('DETENER manual', true).then(() => ui.feedback('#button-feedback', 'DETENER aplicado localmente; no enviado.', 'success'));
  });
  document.querySelectorAll('[data-command-code]').forEach((button) => button.addEventListener('click', async () => {
    const code = Number(button.dataset.commandCode);
    const name = button.textContent.trim();
    ui.feedback('#button-feedback', `${name}: comprobando habilitación…`, 'pending');
    const accepted = await controller.requestButton(code);
    ui.feedback('#button-feedback', accepted ? `${name}: aceptado localmente; no enviado.` : `${name}: bloqueado; habilita el control local y confirma neutral.`, accepted ? 'success' : 'warning');
  }));
  document.querySelector('#btn-clear-log').addEventListener('click', () => { log.clear(); document.querySelector('#event-log').replaceChildren(); });
  document.querySelector('#login-form').addEventListener('submit', (event) => { event.preventDefault(); document.querySelector('#login-message').textContent = 'Bloqueado durante ES-03: no se enviaron credenciales ni se ejecutó login real.'; writeLog('warn', 'Login remoto bloqueado durante ES-03'); });
  document.querySelector('#vehicle-select').addEventListener('change', (event) => { if (event.target.value !== '1') event.target.value = '1'; controller.critical('Cambio de vehículo no disponible sin catálogo remoto'); });
  window.addEventListener('blur', () => controller.critical('Pérdida de foco'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopForLifecycle('Página oculta'); });
  window.addEventListener('pagehide', () => stopForLifecycle('Página cerrada'));
}

setupLocalEnableButton(); setupSimulator(); setupEvents(); connectivity.check({ allowRemote: false }); observer.connect(); controller.setContext({ sensorActive: true, calibrated: false, neutral: false }); simulatorSample(); writeLog('info', 'IoT Motion Lab iniciado en modo local');
