import { CONFIG, MODES, STATES, wsPath } from './config.js';
import { EventLog } from './event-log.js';
import { SensorManager } from './sensor-manager.js';
import { neutralStats, relativeOrientation } from './calibration.js';
import { OrientationEngine } from './orientation-engine.js';
import { ORIENTATION_MODES, OrientationModeEngine } from './orientation-mode-engine.js';
import { ShakeEngine } from './shake-engine.js';
import { createCatalog, simulatedCatalog } from './command-catalog.js';
import { SimulationAdapter } from './simulation-adapter.js';
import { CommandController } from './command-controller.js';
import { MotionUI } from './ui.js';
import { renderPhone } from './phone-renderer.js';
import { ApiClient, RemoteCommandAdapter } from './api-client.js';
import { AuthSession } from './auth-session.js';
import { Connectivity, serviceIndicatorTone } from './connectivity.js';
import { WsClient } from './ws-client.js';
import { isWssReadyForRemote, selectInitialVehicle } from './authorization.js';

const ui = new MotionUI(document);
const log = new EventLog();
const writeLog = (level, message, details) => { const item = log.add(level, message, details); ui.log(item); };
let catalog = simulatedCatalog(CONFIG.vehicleId);
const adapter = new SimulationAdapter({ onEvent: (event) => { ui.text('#last-simulation-event', `${event.event} · SIMULADO`); writeLog('info', `Evento local: ${event.event}`, event); } });
const controller = new CommandController({ catalog, adapter, enablement: 'latch', authorize: () => operationMode !== MODES.REMOTE_COMMANDS || remoteReadinessReasons().length === 0, log, onState: (state) => updateController(state), onSafety: (reason) => { if (!remoteSafetyInProgress) void safetyShutdown(reason, { sendStop: true }); } });
const orientationEngine = new OrientationEngine();
const modeEngine = new OrientationModeEngine();
const shakeEngine = new ShakeEngine();
const api = new ApiClient({ allowRemote: false, getAccessToken: () => session.getAccessToken(), log, onTrace: (trace) => { ui.text('#last-rest', `${trace.method} ${trace.path}`); if (trace.status) ui.text('#last-http', `${trace.status}`); } });
const remoteAdapter = new RemoteCommandAdapter({ api, enabled: false, onLifecycle: (event) => handleRemoteLifecycle(event), onError: (error) => handleRemoteTransportError(error) });
controller.setRemoteAdapter(remoteAdapter);
const session = new AuthSession({ api, onChange: (reason) => updateAuthUI(reason), onExpired: (error) => { connectivity.stopPolling(); ui.feedback('#login-feedback', 'La sesión expiró; vuelve a iniciar sesión.', 'warning'); ui.feedback('#remote-feedback', 'La sesión expiró; se borró de memoria.', 'warning'); writeLog('warn', 'Sesión remota expirada', { status: error?.status ?? 0 }); observer.setEnabled(false); } });
const connectivity = new Connectivity({ api, log, intervalMs: 15000, onChange: (state) => updateServiceIndicators(state) });
const observer = new WsClient({ vehicleId: CONFIG.vehicleId, tokenProvider: () => session.getAccessToken(), enabled: false, log, onEvent: (event) => handleWssEvent(event), onState: (state) => handleWssState(state), onExpired: async () => { if (!session.isAuthenticated()) return; try { await session.refresh(); observer.connect(); } catch (error) { session.clear(); observer.setEnabled(false); ui.feedback('#remote-feedback', 'La sesión WSS expiró y no pudo renovarse; vuelve a iniciar sesión.', 'warning'); writeLog('warn', 'Renovación de sesión WSS fallida', { detail: error?.message }); } } });
let calibration = null;
let sampleHistory = [];
let simulatorActive = true;
let lastSample = null;
let syntheticValues = { alpha: 0, beta: 0, gamma: 0, acceleration: { x: 0, y: 0, z: 0 } };
let latestShakeDiagnostic = null;
let lastAcceptedCommand = '—';
let operationMode = MODES.LOCAL;
let deviceStatus = 'UNKNOWN';
let deviceDeclaredDisconnected = false;
let remoteResourcesReady = false;
let remoteRequest = null;
let lastRemoteWssEvent = null;
let remoteSafetyInProgress = false;
let vehicleLoadGeneration = 0;
let vehicleLoadAbort = null;
const debugMotion = new URLSearchParams(globalThis.location?.search ?? '').get('debugMotion') === '1';
let autoArmPending = false;
let armingReason = 'Pendiente de sensores y calibración';
let lastSensorRejection = null;
let lastSensorStatus = null;

function fmt(value, digits = 1) { return Number.isFinite(value) ? Number(value).toFixed(digits) : '—'; }
function timeLabel() { return new Date().toLocaleTimeString(); }
function updateCalibrationControl() {
  const button = document.querySelector('#btn-calibrate');
  if (!button) return;
  const recent = lastSample?.valid === true && lastSample.stale !== true && Number(lastSample.ageMs ?? Infinity) <= CONFIG.sensorStaleMs;
  button.disabled = !((sensor?.active || simulatorActive) && recent && sampleHistory.length >= 12);
  button.title = button.disabled ? 'Activa sensores y espera 12 lecturas válidas y recientes.' : 'Calibrar la posición neutral actual.';
}
function updateMotionDebug() {
  if (!debugMotion) return;
  const panel = document.querySelector('#motion-debug-panel');
  if (panel) panel.hidden = false;
  ui.text('#motion-debug-output', JSON.stringify({
    https: globalThis.isSecureContext === true,
    sensor: sensor?.diagnostics?.() ?? null,
    lastStatus: lastSensorStatus,
    lastRejection: lastSensorRejection,
    lastSample,
    calibration: calibration ? { valid: true, sampleCount: sampleHistory.length, neutral: calibration.neutral } : { valid: false, sampleCount: sampleHistory.length },
    arming: { armed: Boolean(controller.armed), pending: autoArmPending, reason: armingReason },
    movement: { state: controller.state, candidate: controller.gestureCandidate, active: controller.active?.codigo ?? null },
    publication: remoteRequestSummary(),
  }, null, 2));
}
function tryAutoArm(reason = 'Neutral válida') {
  if (!autoArmPending || !(sensor?.active || simulatorActive) || !calibration) return false;
  const armed = controller.setEnabled(true);
  armingReason = armed ? `Armado automático: ${reason}` : `Armado bloqueado: ${controller.lastCriticalReason ?? 'faltan precondiciones'}`;
  if (armed) {
    autoArmPending = false;
    ui.feedback('#button-feedback', 'Neutral válida; Motion armado automáticamente.', 'success');
  }
  updateMotionDebug();
  return armed;
}
function operationModeLabel() { return operationMode === MODES.REMOTE_COMMANDS ? 'PRUEBA REMOTA · SIN CARRITO' : 'LOCAL · SIMULADO'; }
function updateOperationUI(reason = '') {
  ui.text('#mode-chip', operationModeLabel());
  ui.text('#operation-mode-detail', operationMode === MODES.REMOTE_COMMANDS ? 'REST registra en RDS; WSS observa; no confirma movimiento físico.' : 'Los comandos usan SimulationAdapter y no escriben en RDS.');
  ui.text('#operation-mode-reason', reason || (operationMode === MODES.REMOTE_COMMANDS ? 'Prueba remota habilitada explícitamente.' : 'Modo local predeterminado.'));
  ui.text('#safety-message', operationMode === MODES.REMOTE_COMMANDS ? 'Prueba remota activa: dispositivo declarado apagado; sin confirmación física.' : 'El transporte remoto de comandos está deshabilitado.');
}
function updateServiceIndicator(name, state, labels) {
  const dot = document.querySelector(`#${name}-indicator`);
  const text = document.querySelector(`#${name}-status`);
  const status = state[name];
  const tone = { success: 'dot-success', verifying: 'dot-warning', error: 'dot-danger' }[serviceIndicatorTone(status, labels.available)];
  if (dot) dot.className = `status-dot ${tone}`;
  if (text) text.textContent = status === 'VERIFYING' ? 'Verificando' : status === labels.available ? labels.ready : status === 'ERROR' ? 'Error' : 'Desconectada';
}
function updateServiceIndicators(state) {
  updateServiceIndicator('api', state, { available: 'AVAILABLE', ready: 'Disponible' });
  updateServiceIndicator('rds', state, { available: 'CONNECTED', ready: 'Conectado' });
  updateServiceIndicator('wss', state, { available: 'CONNECTED', ready: 'Conectado' });
}
function setDeviceStatus(status, detail = '') {
  deviceStatus = status;
  remoteAdapter.setDeviceConnected(status === 'CONNECTED' || status === 'READY');
  const labels = { UNKNOWN: 'Desconocido; no habilita remoto', DECLARED_DISCONNECTED: 'Declarado apagado por usuario', DISCONNECTED: 'Desconectado según evento WSS', CONNECTED: 'CONECTADO · remoto bloqueado', READY: 'LISTO · remoto bloqueado' };
  ui.text('#device-state', labels[status] ?? status);
  if (detail) ui.text('#device-state-detail', detail);
  if (status === 'CONNECTED' || status === 'READY') {
    deviceDeclaredDisconnected = false;
    const checkbox = document.querySelector('#remote-device-confirm');
    if (checkbox) checkbox.checked = false;
    ui.feedback('#remote-feedback', 'Se detectó una conexión física; la prueba remota fue bloqueada y no se rearma automáticamente.', 'warning');
    if (operationMode === MODES.REMOTE_COMMANDS && !remoteSafetyInProgress) void safetyShutdown('Conexión física detectada', { sendStop: true });
  }
}
function remoteRequestSummary() {
  if (!remoteRequest) return null;
  return {
    phase: remoteRequest.phase ?? null,
    vehicleId: remoteRequest.vehicleId ?? null,
    id_comando: remoteRequest.id_comando ?? null,
    codigo: remoteRequest.codigo ?? null,
    origen: remoteRequest.origen ?? null,
  };
}
function wssDiagnostic(state = null) {
  const diagnostic = state ? { ...state } : observer.diagnostics();
  return { generation: diagnostic.generation, readyState: diagnostic.readyState, readyStateName: diagnostic.readyStateName, attempt: diagnostic.attempt, reconnectScheduled: diagnostic.reconnectScheduled, lastEvent: diagnostic.lastEvent, state: diagnostic.state, rest: remoteRequestSummary() };
}
function correlateWssEvent(event) {
  if (!remoteRequest) return 'Evento WSS sin solicitud REST local correlacionable.';
  const same = Number(event.id_vehiculo) === Number(remoteRequest.vehicleId) && Number(event.id_comando) === Number(remoteRequest.id_comando) && Number(event.codigo) === Number(remoteRequest.codigo) && String(event.origen ?? '') === String(remoteRequest.origen ?? '');
  if (!same || Date.now() - remoteRequest.startedAt > 15000) return 'Evento WSS recibido; no se atribuye a este cliente.';
  if (remoteRequest.phase === 'request-start') return 'WSS anterior a HTTP; correlación temporal provisional, no inequívoca.';
  return 'REST y WSS coinciden por vehículo/id_comando/codigo/origen; correlación temporal no inequívoca.';
}
function handleRemoteLifecycle(event) {
  if (!event) return;
  if (event.phase === 'request-start') {
    remoteRequest = { ...event, startedAt: Date.now() };
    ui.text('#last-rest-command', `POST /vehiculos/${event.vehicleId}/comando · pendiente`);
    ui.text('#correlation-status', 'Solicitud REST enviada; esperando HTTP/WSS.');
    ui.text('#delivery-status', 'Sin respuesta REST');
    writeLog('info', 'Solicitud REST iniciada', { rest: remoteRequestSummary(), wss: wssDiagnostic() });
    return;
  }
  if (event.phase === 'response') {
    remoteRequest = { ...(remoteRequest ?? {}), ...event, phase: 'response', respondedAt: Date.now() };
    const registered = event.response?.entregado === false;
    ui.text('#last-rest-command', `POST /vehiculos/${event.vehicleId}/comando · HTTP 201`);
    ui.text('#delivery-status', registered ? 'REGISTRADO SIN DISPOSITIVO' : 'Registro REST aceptado; entrega física no confirmada');
    ui.text('#correlation-status', lastRemoteWssEvent ? correlateWssEvent(lastRemoteWssEvent) : 'HTTP 201 recibido; esperando evento WSS.');
    writeLog('info', 'Solicitud REST aceptada; WSS sigue siendo observación', { rest: remoteRequestSummary(), wss: wssDiagnostic() });
    return;
  }
  if (event.phase === 'failure') {
    ui.text('#correlation-status', 'Solicitud REST fallida o de resultado desconocido; no se reintentará.');
    ui.text('#delivery-status', 'No confirmado');
    writeLog('warn', 'Solicitud REST fallida o de resultado desconocido', { rest: { phase: event.phase, vehicleId: event.vehicleId, id_comando: event.id_comando, codigo: event.codigo, origen: event.origen, status: event.status ?? 0 }, wss: wssDiagnostic() });
  }
}
function handleRemoteTransportError(error) {
  if (operationMode !== MODES.REMOTE_COMMANDS || remoteSafetyInProgress) return;
  ui.feedback('#remote-feedback', `Transporte REST deshabilitado: ${error?.message ?? 'resultado desconocido'}. No se reintentará el movimiento.`, 'warning');
  ui.text('#correlation-status', 'Resultado REST desconocido; no se afirma si llegó al backend.');
  writeLog('warn', 'Error REST sin cambiar estado WSS', { status: error?.status ?? 0, rest: remoteRequestSummary(), wss: wssDiagnostic() });
  void safetyShutdown('Fallo de transporte REST', { sendStop: false });
}
function handleWssEvent(event) {
  controller.recordWssEvent(event);
  lastRemoteWssEvent = { ...event, receivedAt: Date.now() };
  const timestamp = event.timestamp ?? 'sin timestamp de servidor';
  ui.text('#last-wss', `${event.event} · vehículo ${event.id_vehiculo}`);
  ui.text('#wss-timestamp', timestamp);
  if (event.event === 'nuevo_movimiento') {
    ui.text('#delivery-status', event.estado_entrega === 'REGISTRADO_SIN_DISPOSITIVO' || event.entregado === false ? 'REGISTRADO SIN DISPOSITIVO' : 'Evento recibido; entrega física no confirmada');
    ui.text('#correlation-status', correlateWssEvent(event));
  }
  if (event.event === 'device_connected') setDeviceStatus('CONNECTED', 'Evento WSS de dispositivo; no es ACK físico.');
  if (event.event === 'device_ready') setDeviceStatus('READY', 'Evento WSS de dispositivo listo; prueba remota bloqueada.');
  if (event.event === 'device_disconnected') setDeviceStatus('DISCONNECTED', 'El backend notificó desconexión; requiere nueva declaración del usuario.');
  writeLog('info', `Evento WSS observado: ${event.event}`, { event, wss: wssDiagnostic() });
}
function handleWssState(state) {
  const socketOpen = observer.isOpen() || Number(state.readyState) === 1;
  const connected = socketOpen;
  const wssStatus = connected ? 'CONNECTED' : ['connecting', 'reconnecting'].includes(state.state) ? 'VERIFYING' : state.state === 'blocked' ? 'UNVERIFIED' : 'ERROR';
  connectivity.set('wss', wssStatus, state.reason ?? (state.code ? `código ${state.code}` : ''));
  if (state.state === 'closed' && state.code === 1006) { ui.feedback('#remote-feedback', 'WSS cerrado con 1006; el cliente no puede atribuir una causa única.', 'warning'); writeLog('warn', 'WSS cerrado con código 1006; causa no concluyente'); }
  if (['online', 'error', 'message-error', 'closed', 'reconnecting'].includes(state.state)) {
    writeLog(state.state === 'online' ? 'info' : 'warn', `Estado WSS: ${state.state}`, { wss: wssDiagnostic(state), reason: state.reason ?? null, code: state.code ?? null });
  }
  const connectionLost = !connected && ['error', 'closed', 'reconnecting', 'connecting'].includes(state.state);
  if (operationMode === MODES.REMOTE_COMMANDS && connectionLost && !remoteSafetyInProgress) void safetyShutdown(`WSS no disponible: ${state.state}`, { sendStop: true, keepWss: true });
}
function remoteReadinessReasons() {
  const reasons = [];
  if (!session.isAuthenticated()) reasons.push('inicia sesión');
  if (!remoteResourcesReady || catalog.simulated) reasons.push('carga el catálogo real');
  if (connectivity.state.api !== 'AVAILABLE') reasons.push('verifica API');
  const selectedVehicleId = Number(document.querySelector('#vehicle-select')?.value);
  if (!isWssReadyForRemote({ authenticated: session.isAuthenticated(), wssState: connectivity.state.wss, socketOpen: observer.isOpen(), selectedVehicleId, socketVehicleId: observer.vehicleId })) reasons.push('espera WSS conectado para el vehículo seleccionado');
  if (deviceStatus === 'CONNECTED' || deviceStatus === 'READY') reasons.push('desconecta el dispositivo');
  if (!deviceDeclaredDisconnected) reasons.push('confirma que el dispositivo está apagado y desconectado');
  if (!calibration || !lastSample || lastSample.source !== 'real' || simulatorActive || !sensor.active) reasons.push('activa sensores reales y calibra neutral');
  return reasons;
}
async function safetyShutdown(reason, { sendStop = true, keepWss = false } = {}) {
  if (remoteSafetyInProgress) return false;
  remoteSafetyInProgress = true;
  try {
    writeLog('warn', 'Control deshabilitado', { reason, wss: wssDiagnostic(), rest: remoteRequestSummary() });
    const wasRemote = operationMode === MODES.REMOTE_COMMANDS;
    if (wasRemote && sendStop && api.allowCommands && remoteAdapter.enabled) {
      ui.feedback('#remote-feedback', `${reason}; registrando DETENER de seguridad…`, 'warning');
      await controller.stop(`DETENER de seguridad: ${reason}`, true);
    }
    controller.setOrientationReady(false, reason);
    if (!keepWss) observer.setEnabled(false);
    remoteAdapter.setEnabled(false);
    api.setCommandsEnabled(false);
    api.setRemoteEnabled(session.isAuthenticated());
    controller.setRemoteEnabled(false);
    operationMode = MODES.LOCAL;
    const mode = document.querySelector('#operation-mode');
    if (mode) mode.value = MODES.LOCAL;
    updateOperationUI(`${reason}. No se rearma automáticamente.`);
    ui.text('#remote-mode-status', 'Prueba remota deshabilitada');
    return true;
  } finally { remoteSafetyInProgress = false; }
}
async function enterRemoteMode() {
  const reasons = remoteReadinessReasons();
  if (reasons.length) { ui.feedback('#remote-feedback', `No se habilitó la prueba remota: ${reasons.join(', ')}.`, 'warning'); return false; }
  if (controller.armed || controller.active) await controller.stop('Cambio a prueba remota', true);
  remoteAdapter.setEnabled(true);
  api.setCommandsEnabled(true);
  controller.setRemoteEnabled(true);
  if (!controller.setMode(MODES.REMOTE_COMMANDS)) { remoteAdapter.setEnabled(false); api.setCommandsEnabled(false); controller.setRemoteEnabled(false); return false; }
  operationMode = MODES.REMOTE_COMMANDS;
  updateOperationUI('Prueba remota explícita; cada gesto confirmado registra una solicitud REST.');
  ui.text('#remote-mode-status', 'Prueba remota lista; habilita el control para registrar comandos.');
  return true;
}
async function switchOperationMode(nextMode) {
  if (nextMode === MODES.REMOTE_COMMANDS) { const entered = await enterRemoteMode(); if (!entered) document.querySelector('#operation-mode').value = operationMode; return; }
  if (operationMode === MODES.REMOTE_COMMANDS) await safetyShutdown('Cambio a simulación local', { sendStop: true });
  else { operationMode = MODES.LOCAL; updateOperationUI('Modo local predeterminado.'); }
}
async function copyWssUrl() {
  const token = session.getAccessToken();
  if (!token) { ui.feedback('#remote-feedback', 'Inicia sesión antes de copiar la URL WSS.', 'warning'); return; }
  const url = wsPath(observer.vehicleId, token);
  try { await navigator.clipboard.writeText(url); ui.text('#wss-url-status', 'URL WSS copiada; contiene una credencial temporal según la expiración del servidor. No la compartas.'); } catch { ui.text('#wss-url-status', 'No se pudo copiar la URL WSS; no se muestra para evitar exponer el JWT.'); }
}
async function safeCloseRemoteTest() {
  if (operationMode !== MODES.REMOTE_COMMANDS) { ui.text('#final-state-status', 'La prueba remota no está activa.'); return; }
  await safetyShutdown('Cierre seguro solicitado', { sendStop: true });
  const vehicleId = Number(document.querySelector('#vehicle-select').value);
  try {
    const state = await api.state(vehicleId);
    const stop = catalog.resolveByCode(0);
    const confirmed = Number(state?.id_comando) === Number(stop?.id_comando);
    ui.text('#final-state-status', confirmed ? 'DETENER registrado según API; no confirma parada física.' : 'El estado final no corresponde a DETENER; mantener la excavadora apagada.');
    ui.feedback('#remote-feedback', confirmed ? 'Cierre seguro completado en REST; WSS y control remoto deshabilitados.' : 'Cierre incompleto: estado REST no confirmado como DETENER.', confirmed ? 'success' : 'warning');
  } catch (error) {
    ui.text('#final-state-status', 'No se pudo consultar el estado final; mantener la excavadora apagada.');
    ui.feedback('#remote-feedback', `Cierre seguro incompleto: ${remoteErrorMessage(error)}.`, 'warning');
  }
}
function updateAuthUI(reason = '') {
  const authenticated = session.isAuthenticated() && Boolean(session.profile);
  const profile = session.profile;
  const gate = document.querySelector('#auth-gate');
  const appShell = document.querySelector('#app-shell');
  if (gate) gate.hidden = authenticated;
  if (appShell) appShell.hidden = !authenticated;
  ui.badge('#auth-status', authenticated ? 'Autenticada' : 'No autenticada', authenticated ? 'success' : 'secondary');
  ui.text('#identity-status', authenticated ? `${profile?.nombre ?? 'Usuario'} · ${profile?.email ?? 'identidad confirmada'}` : 'Sin identidad remota');
  ui.text('#session-message', authenticated ? 'Sesión activa; tokens únicamente en memoria.' : 'Sesión cerrada; inicia sesión para continuar.');
  if (!authenticated) {
    connectivity.stopPolling();
    observer.setEnabled(false);
    ui.text('#login-message', reason === 'cleared' ? 'Sesión cerrada; credenciales y tokens se descartaron de memoria.' : 'No hay una sesión activa.');
    ui.text('#vehicle-label', `Excavadora IoT · ${CONFIG.vehicleId} · local`);
  }
  if (!authenticated && operationMode === MODES.REMOTE_COMMANDS && !remoteSafetyInProgress) void safetyShutdown('Sesión no autenticada', { sendStop: true });
}
function resetLocalVehicleSelector() {
  const select = document.querySelector('#vehicle-select');
  if (select) select.replaceChildren(Object.assign(document.createElement('option'), { value: String(CONFIG.vehicleId), textContent: 'Excavadora IoT · 1 · local' }));
}
function remoteErrorMessage(error) { return error?.status ? `API HTTP ${error.status}` : error?.message ?? 'Error remoto no identificado'; }
async function loadRemoteVehicle(vehicle) {
  const vehicleId = Number(vehicle.id_vehiculo);
  const generation = ++vehicleLoadGeneration;
  vehicleLoadAbort?.abort();
  const abort = new AbortController();
  vehicleLoadAbort = abort;
  try {
    const [commands, state, history] = await Promise.all([api.commands(vehicleId, { signal: abort.signal }), api.state(vehicleId, { signal: abort.signal }), api.history(vehicleId, { signal: abort.signal })]);
    if (generation !== vehicleLoadGeneration) return false;
    const nextCatalog = createCatalog(commands);
    catalog = nextCatalog;
    controller.setCatalog(nextCatalog, vehicleId);
    remoteResourcesReady = true;
    ui.text('#vehicle-label', `${vehicle.vehiculo_nombre ?? 'Vehículo'} · ${vehicleId}`);
    ui.text('#device-state', state?.conectado === true ? 'Conectado según API' : 'No conectado según API');
    ui.text('#catalog-status', `${nextCatalog.list().length} comandos autorizados · id_comando separado de codigo`);
    ui.text('#history-status', Array.isArray(history) ? `${history.length} registros consultados` : 'Historial consultado');
    ui.feedback('#remote-feedback', 'Identidad, vehículo, catálogo, estado e historial consultados; WSS sigue siendo solo observación.', 'success');
    writeLog('info', `Recursos remotos cargados para vehículo ${vehicleId}`, { commands: nextCatalog.list().length, history: Array.isArray(history) ? history.length : null });
    return true;
  } catch (error) {
    if (generation !== vehicleLoadGeneration) return false;
    ui.feedback('#remote-feedback', `No se cargaron los recursos del vehículo: ${remoteErrorMessage(error)}`, 'warning');
    writeLog('warn', 'Carga de recursos remotos fallida', { status: error?.status ?? 0 });
    return false;
  } finally {
    if (vehicleLoadAbort === abort) vehicleLoadAbort = null;
  }
}
async function beginRemoteSession(email, password) {
  api.setRemoteEnabled(true);
  ui.feedback('#login-feedback', 'Iniciando sesión y comprobando servicios…', 'pending');
  try {
    const profile = await session.login(email, password);
    updateAuthUI('login');
    await connectivity.check({ allowRemote: true });
    connectivity.startPolling({ intervalMs: 15000, immediate: false });
    try {
      const vehicles = await api.authorizedVehicles();
      const list = Array.isArray(vehicles) ? vehicles : [];
      const select = document.querySelector('#vehicle-select');
      select.replaceChildren(...list.map((vehicle) => { const option = document.createElement('option'); option.value = String(vehicle.id_vehiculo); option.textContent = `${vehicle.vehiculo_nombre} · ${vehicle.id_vehiculo} · ${vehicle.acceso_tipo ?? 'autorizado'}`; return option; }));
      const selectedVehicle = selectInitialVehicle(list);
      if (!selectedVehicle) throw new Error('La identidad no tiene vehículos autorizados');
      select.value = String(selectedVehicle.id_vehiculo);
      observer.setVehicle(Number(selectedVehicle.id_vehiculo));
      const loaded = await loadRemoteVehicle(selectedVehicle);
      setDeviceStatus('UNKNOWN', 'Aún no existe confirmación WSS de hardware.');
      deviceDeclaredDisconnected = false;
      document.querySelector('#remote-device-confirm').checked = false;
      observer.setEnabled(true);
      observer.connect();
      ui.text('#session-message', `Sesión activa: ${profile?.nombre ?? profile?.email ?? 'usuario'} · tokens solo en memoria.`);
      ui.feedback('#remote-feedback', loaded ? 'Servicios comprobados; WSS conectándose automáticamente.' : 'Sesión válida; algunos recursos remotos no están disponibles.', loaded ? 'success' : 'warning');
      return loaded;
    } catch (error) {
      observer.setEnabled(false);
      remoteResourcesReady = false;
      ui.feedback('#remote-feedback', `Sesión válida, pero falló la carga automática: ${remoteErrorMessage(error)}`, 'warning');
      writeLog('warn', 'Carga automática de recursos remotos fallida', { status: error?.status ?? 0 });
      return false;
    }
  } catch (error) {
    observer.setEnabled(false);
    if (session.isAuthenticated()) session.clear();
    api.setRemoteEnabled(false);
    remoteResourcesReady = false;
    resetLocalVehicleSelector();
    ui.feedback('#login-feedback', `No se inició la sesión: ${remoteErrorMessage(error)}`, 'warning');
    ui.text('#login-message', 'No se inició la sesión; no se conservaron credenciales ni tokens.');
    writeLog('warn', 'Inicio de sesión remoto fallido', { status: error?.status ?? 0 });
    return false;
  }
}
async function endRemoteSession() {
  if (operationMode === MODES.REMOTE_COMMANDS) await safetyShutdown('Cierre de sesión remota', { sendStop: true });
  vehicleLoadGeneration += 1;
  vehicleLoadAbort?.abort();
  vehicleLoadAbort = null;
  connectivity.stopPolling();
  observer.setEnabled(false);
  await session.logout();
  api.setRemoteEnabled(false);
  catalog = simulatedCatalog(CONFIG.vehicleId);
  remoteResourcesReady = false;
  setDeviceStatus('UNKNOWN', 'Sin sesión autenticada ni confirmación WSS de hardware.');
  deviceDeclaredDisconnected = false;
  controller.setCatalog(catalog, CONFIG.vehicleId);
  resetLocalVehicleSelector();
  ui.text('#catalog-status', 'Catálogo simulado local');
  ui.text('#history-status', 'No consultado');
  ui.text('#remote-feedback', 'Sesión cerrada; transporte de comandos remoto bloqueado.');
  updateOperationUI('Sesión remota cerrada.');
}
function shakeDiagnosticText(diagnostic) {
  if (!diagnostic) return `Última sacudida: sin registro · último comando ${lastAcceptedCommand}`;
  const recognizedAt = diagnostic.recognizedAt ? new Date(diagnostic.recognizedAt).toLocaleTimeString() : 'en curso';
  return `Última sacudida: pico ${fmt(diagnostic.peakMagnitude)} m/s² · ${fmt(diagnostic.durationMs, 0)} ms · umbral ${fmt(diagnostic.thresholdMps2)} · ${diagnostic.result} · ${diagnostic.reason} · comando ${lastAcceptedCommand} · ${recognizedAt}`;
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
      ? 'Vertical: beta + MIRAR_ARRIBA · beta − MIRAR_ABAJO · gamma − PALA_IZQUIERDA · gamma + PALA_DERECHA · alpha controla la pala.'
      : 'Coloca el teléfono en la posición estable indicada y espera la confirmación de transición.';
  ui.text('#orientation-guide', guide);
}
function updateController(state) {
  const labels = { [STATES.DISARMED]: 'DESARMADO', [STATES.CALIBRATING]: 'CALIBRANDO', [STATES.ARMED]: 'HABILITADO', [STATES.CONFIRMING]: 'ESPERANDO GESTO', [STATES.EXECUTING]: 'EJECUTANDO LOCAL', [STATES.STOPPING]: 'DETENIENDO', [STATES.FAILED]: 'BLOQUEADO' };
  const tones = { [STATES.ARMED]: 'success', [STATES.EXECUTING]: 'info', [STATES.CONFIRMING]: 'warning', [STATES.STOPPING]: 'danger', [STATES.FAILED]: 'danger' };
  ui.setControl(labels[state.state] ?? state.state, tones[state.state] ?? 'secondary');
  ui.text('#command-name', state.active?.nombre ?? 'DETENER');
  ui.text('#command-code', `código ${state.active?.codigo ?? 0}`);
  ui.text('#command-acceptance', state.active ? state.reason === 'comando simulado' ? 'Aceptado localmente · SIMULADO · no enviado' : state.mode === MODES.REMOTE_COMMANDS ? 'REST aceptado; esperando WSS · no prueba física' : 'Solicitud local en curso · no enviado' : state.state === STATES.STOPPING ? `${state.mode === MODES.REMOTE_COMMANDS ? 'DETENER REST' : 'DETENER local'} prioritario` : 'Sin aceptación');
  if ((state.reason === 'comando simulado' || state.reason?.includes('respuesta REST')) && state.active) { lastAcceptedCommand = state.active.nombre; ui.text('#shake-diagnostic', shakeDiagnosticText(latestShakeDiagnostic)); }
  ui.setHoldState(state.armed ? `habilitado; pulsa para deshabilitar (${state.mode === MODES.REMOTE_COMMANDS ? 'remoto' : 'local'})` : state.hold ? 'esperando neutral' : 'deshabilitado', state.armed ? 'success' : state.hold ? 'warning' : 'muted');
  ui.text('#safety-message', state.armed ? state.mode === MODES.REMOTE_COMMANDS ? 'Prueba remota habilitada; solo se registran comandos REST.' : 'Control local habilitado; solo existe un comando activo.' : operationMode === MODES.REMOTE_COMMANDS ? 'Prueba remota seleccionada; habilitación explícita pendiente.' : 'El transporte remoto de comandos está deshabilitado.');
  if (state.reason && state.reason !== 'contexto actualizado') ui.text('#last-action', `${state.reason} · ${timeLabel()}`);
  updateMotionDebug();
}
function updateReadouts(sample) {
  const o = sample?.orientation;
  const a = sample?.acceleration;
  ui.text('#alpha-value', fmt(o?.alpha)); ui.text('#beta-value', fmt(o?.beta)); ui.text('#gamma-value', fmt(o?.gamma));
  ui.text('#acc-x', fmt(a?.x)); ui.text('#acc-y', fmt(a?.y)); ui.text('#acc-z', fmt(a?.z)); ui.text('#vertical-value', fmt(sample?.vertical?.value)); ui.text('#sample-age', fmt(sample?.ageMs ?? 0, 0));
  renderPhone(document.querySelector('#phone-visual'), { alpha: o?.alpha, beta: o?.beta, gamma: o?.gamma, screenAngle: o?.screenAngle, source: sample?.source === 'real' ? 'REAL' : 'SINTÉTICA' });
  ui.text('#phone-source', sample?.source === 'real' ? 'REAL' : 'SINTÉTICA'); ui.text('#sample-mode', sample?.source === 'real' ? 'REAL' : 'SINTÉTICA');
  updateCalibrationControl();
  updateMotionDebug();
}
function processSample(sample) {
  lastSample = sample;
  if (sample?.valid) {
    lastSensorRejection = null;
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
      if (neutral) tryAutoArm('neutral estable');
      ui.text('#neutral-state', neutral ? 'Confirmado' : 'No confirmado');
    } else {
      ui.text('#relative-angles', 'Ángulos relativos: calibra neutral');
      ui.text('#gesture-candidate', 'CALIBRA NEUTRAL');
      ui.text('#gesture-stability', 'Estabilidad: no disponible');
    }
    return;
  }
  lastSensorRejection = sample?.reason ?? 'Lectura no válida';
  ui.setSensorState(sample?.stale ? 'ATRASADOS' : 'SIN DATOS', sample?.reason ?? 'Lectura no válida');
  controller.critical(sample?.reason ?? 'Sensores no disponibles');
  orientationEngine.reset(); shakeEngine.reset();
  updateCalibrationControl();
  updateMotionDebug();
}
let lastSensorLog = '';
const sensor = new SensorManager({ onSample: processSample, onStatus: (status) => {
  lastSensorStatus = status;
  const active = status.state === 'active' || status.state === 'reading';
  const buttonState = { active: ['Desactivar sensores', 'success'], reading: ['Sensores activos', 'success'], granted: ['Permisos concedidos', 'success'], denied: ['Permiso denegado', 'warning'], insecure: ['Requiere HTTPS', 'warning'], unavailable: ['Sensores no disponibles', 'warning'], error: ['Reintentar sensores', 'warning'], inactive: ['Activar sensores', 'primary'], stale: ['Revisar sensores', 'warning'] }[status.state];
  ui.setSensorState(active ? 'ACTIVOS' : status.state === 'stale' ? 'ATRASADOS' : status.state === 'denied' ? 'DENEGADOS' : status.state === 'insecure' ? 'REQUIERE HTTPS' : 'SIN VERIFICAR', status.reason ?? (active ? 'Lecturas recibidas' : ''));
  if (buttonState) ui.setSensorAction(...buttonState);
  if (status.state === 'granted') ui.feedback('#sensor-feedback', 'Permisos concedidos; esperando lecturas.', 'pending');
  if (status.state === 'denied' || status.state === 'insecure' || status.state === 'unavailable' || status.state === 'error') ui.feedback('#sensor-feedback', status.reason ?? 'Sensores no disponibles.', 'warning');
  if (active) ui.feedback('#sensor-feedback', 'Sensores activos; las lecturas son locales.', 'success');
  const logKey = `${status.state}:${status.reason ?? ''}`;
  if (status.state !== 'reading' && logKey !== lastSensorLog) { lastSensorLog = logKey; writeLog(status.state === 'error' || status.state === 'denied' || status.state === 'insecure' ? 'warn' : 'info', `Sensores: ${status.state}`, status); }
  updateCalibrationControl();
  updateMotionDebug();
} });

function clearCalibration(reason = 'Calibración pendiente') {
  calibration = null;
  sampleHistory = [];
  autoArmPending = false;
  armingReason = reason;
  orientationEngine.reset();
  shakeEngine.reset();
  modeEngine.reset();
  ui.text('#calibration-state', 'Pendiente');
  ui.text('#neutral-state', 'No confirmado');
  writeLog('info', reason);
  updateCalibrationControl();
  updateMotionDebug();
}

function simulatorSample() {
  const now = performance.now();
  const orientation = { ...syntheticValues, screenAngle: 0, at: now };
  processSample({ valid: true, at: now, ageMs: 0, source: 'synthetic', orientation, acceleration: { ...syntheticValues.acceleration }, vertical: { value: Number(syntheticValues.acceleration.y), source: 'synthetic', quality: 'good' } });
}
function setSimulatorActive(value) { simulatorActive = Boolean(value); clearCalibration(simulatorActive ? 'Simulador local activado; calibración reiniciada' : 'Simulador local desactivado; calibración reiniciada'); if (simulatorActive) { sensor.stop('Simulador seleccionado'); ui.text('#simulator-state', 'ACTIVO'); ui.text('#btn-sim-toggle', 'Desactivar simulador'); } else { ui.text('#simulator-state', 'INACTIVO'); ui.text('#btn-sim-toggle', 'Activar simulador'); } controller.setContext({ sensorActive: simulatorActive || sensor.active, calibrated: Boolean(calibration), neutral: false }); }
function calibrate() { if (!(sensor.active || simulatorActive) || !lastSample?.valid || lastSample.stale || sampleHistory.length < 12) { armingReason = 'Calibración bloqueada: espera 12 lecturas válidas y recientes'; ui.feedback('#calibration-feedback', armingReason, 'warning'); updateCalibrationControl(); updateMotionDebug(); return false; } if (controller.armed) controller.critical('Nueva calibración'); ui.feedback('#calibration-feedback', 'Tomando muestras de neutral…', 'pending'); const result = neutralStats(sampleHistory, { minSamples: 12 }); if (!result.valid) { armingReason = `Calibración rechazada: ${result.reason}`; ui.text('#calibration-state', 'Inválida'); ui.feedback('#calibration-feedback', armingReason, 'warning'); writeLog('warn', `Calibración rechazada: ${result.reason}`, result); updateMotionDebug(); return false; } calibration = { neutral: result.neutral }; autoArmPending = true; orientationEngine.reset(); shakeEngine.reset(); modeEngine.setVerticalReference(result.neutral); controller.setOrientationReady(true, 'Modo vertical calibrado'); ui.text('#calibration-state', `Válida · ${result.count} muestras`); ui.text('#neutral-state', 'Confirmado'); ui.feedback('#calibration-feedback', `Neutral completada con ${result.count} muestras.`, 'success'); controller.setContext({ sensorActive: simulatorActive || sensor.active, calibrated: true, neutral: true }); tryAutoArm('neutral calibrada'); writeLog('info', 'Neutral calibrada', result.spread); updateMotionDebug(); return true; }
function setupLocalEnableButton() { const button = document.querySelector('#btn-local-toggle'); button.addEventListener('click', async () => { if (controller.armed) { ui.feedback('#button-feedback', `Deshabilitando control ${operationMode === MODES.REMOTE_COMMANDS ? 'remoto' : 'local'}…`, 'warning'); await controller.setEnabled(false); return; } ui.feedback('#button-feedback', 'Comprobando sensores, calibración, neutral, API, WSS y dispositivo…', 'pending'); if (operationMode === MODES.REMOTE_COMMANDS) { const reasons = remoteReadinessReasons(); if (reasons.length) { ui.feedback('#button-feedback', `Control remoto bloqueado: ${reasons.join(', ')}.`, 'warning'); return; } } const enabled = controller.setEnabled(true); ui.feedback('#button-feedback', enabled ? operationMode === MODES.REMOTE_COMMANDS ? 'Control remoto habilitado; los gestos confirmados se registrarán en RDS.' : 'Control local habilitado; mueve el teléfono sin mantener presionado el botón.' : 'Control bloqueado; confirma sensores, calibración y neutral.', enabled ? 'success' : 'warning'); }); }
function setupSimulator() { for (const id of ['alpha', 'beta', 'gamma', 'accel']) { const input = document.querySelector(`#sim-${id}`); input.addEventListener('input', () => { const value = Number(input.value); if (id === 'accel') syntheticValues.acceleration.y = value; else syntheticValues[id] = value; ui.text(`#sim-${id}-output`, `${value}${id === 'accel' ? ' m/s²' : '°'}`); if (simulatorActive) simulatorSample(); }); } document.querySelector('#btn-sim-toggle').addEventListener('click', () => setSimulatorActive(!simulatorActive)); document.querySelector('#btn-sim-neutral').addEventListener('click', () => { syntheticValues = { alpha: 0, beta: 0, gamma: 0, acceleration: { x: 0, y: 0, z: 0 } }; for (const id of ['alpha', 'beta', 'gamma', 'accel']) { const input = document.querySelector(`#sim-${id}`); input.value = 0; ui.text(`#sim-${id}-output`, `0${id === 'accel' ? ' m/s²' : '°'}`); } simulatorSample(); }); const shake = () => { if (!simulatorActive) return; syntheticValues.acceleration.y = 8; simulatorSample(); setTimeout(() => { syntheticValues.acceleration.y = 0; simulatorSample(); }, 150); }; document.querySelector('#btn-shake').addEventListener('click', shake); }
function stopForLifecycle(reason) { sensor.stop(reason); controller.critical(reason); }
function setupEvents() {
  const sensorButton = document.querySelector('#btn-sensors');
  sensorButton.addEventListener('click', async () => {
    if (sensor.active) {
      sensor.stop();
      clearCalibration('Sensores desactivados; calibración reiniciada');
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
    updateCalibrationControl();
    updateMotionDebug();
  });
  document.querySelector('#btn-calibrate').addEventListener('click', calibrate);
  document.querySelector('#btn-stop').addEventListener('click', () => {
    ui.feedback('#button-feedback', `DETENER solicitado; desarmando control ${operationMode === MODES.REMOTE_COMMANDS ? 'remoto' : 'local'}…`, 'warning');
    void controller.stop('DETENER manual', true).then(() => { autoArmPending = Boolean(calibration && sensor.active); armingReason = autoArmPending ? 'DETENER recibido; espera neutral estable antes de reanudar' : 'DETENER recibido; requiere nueva calibración'; updateMotionDebug(); ui.feedback('#button-feedback', operationMode === MODES.REMOTE_COMMANDS ? 'DETENER registrado por REST si la respuesta fue válida; no confirma parada física.' : 'DETENER aplicado localmente; no enviado.', 'success'); });
  });
  document.querySelectorAll('[data-command-code]').forEach((button) => button.addEventListener('click', async () => {
    const code = Number(button.dataset.commandCode);
    const name = button.textContent.trim();
    ui.feedback('#button-feedback', `${name}: comprobando habilitación…`, 'pending');
    const accepted = await controller.requestButton(code);
    ui.feedback('#button-feedback', accepted ? operationMode === MODES.REMOTE_COMMANDS ? `${name}: REST aceptado; esperando WSS, sin confirmación física.` : `${name}: aceptado localmente; no enviado.` : `${name}: bloqueado; habilita el control y confirma neutral.`, accepted ? 'success' : 'warning');
  }));
  document.querySelector('#btn-clear-log').addEventListener('click', () => { log.clear(); document.querySelector('#event-log').replaceChildren(); });
  document.querySelector('#login-form').addEventListener('submit', async (event) => { event.preventDefault(); const email = document.querySelector('#login-email').value.trim(); const password = document.querySelector('#login-password').value; if (!email || !password) { ui.feedback('#login-feedback', 'Escribe correo y contraseña para iniciar sesión.', 'warning'); return; } const button = event.currentTarget.querySelector('button[type="submit"]'); button.disabled = true; ui.feedback('#login-feedback', 'Iniciando sesión; la contraseña no se registra.', 'pending'); try { await beginRemoteSession(email, password); } finally { document.querySelector('#login-password').value = ''; button.disabled = false; } });
  document.querySelector('#btn-session-logout').addEventListener('click', () => { void endRemoteSession(); });
  document.querySelector('#operation-mode').addEventListener('change', async (event) => { event.target.disabled = true; await switchOperationMode(event.target.value); event.target.disabled = false; });
  document.querySelector('#remote-device-confirm').addEventListener('change', (event) => { deviceDeclaredDisconnected = Boolean(event.target.checked) && deviceStatus !== 'CONNECTED' && deviceStatus !== 'READY'; if (deviceDeclaredDisconnected) setDeviceStatus('DECLARED_DISCONNECTED', 'Declaración local; no equivale a telemetría física.'); else setDeviceStatus('UNKNOWN', 'Sin declaración de desconexión.'); });
  document.querySelector('#btn-copy-wss').addEventListener('click', copyWssUrl);
  document.querySelector('#btn-safe-close').addEventListener('click', safeCloseRemoteTest);
  document.querySelector('#vehicle-select').addEventListener('change', async (event) => { const vehicleId = Number(event.target.value); const vehicle = [...event.target.options].find((option) => Number(option.value) === vehicleId); if (!session.isAuthenticated() || !vehicle) { event.target.value = String(CONFIG.vehicleId); controller.critical('Cambio de vehículo requiere sesión autorizada'); return; } if (operationMode === MODES.REMOTE_COMMANDS) await safetyShutdown('Cambio de vehículo', { sendStop: true }); remoteResourcesReady = false; observer.setVehicle(vehicleId); await loadRemoteVehicle({ id_vehiculo: vehicleId, vehiculo_nombre: vehicle.textContent }); observer.connect(); });
  window.addEventListener('blur', () => controller.critical('Pérdida de foco'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopForLifecycle('Página oculta'); });
  window.addEventListener('pagehide', () => stopForLifecycle('Página cerrada'));
}

setupLocalEnableButton(); setupSimulator(); setupEvents(); updateAuthUI(); updateOperationUI(); connectivity.check({ allowRemote: false }); controller.setContext({ sensorActive: true, calibrated: false, neutral: false }); simulatorSample(); writeLog('info', 'IoT Motion Lab espera autenticación; la simulación se habilitará después del login');
