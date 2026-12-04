export const MODES = Object.freeze({
  LOCAL: 'LOCAL_SIMULATION',
  REMOTE_DIAGNOSTIC: 'REMOTE_DIAGNOSTIC',
  REMOTE_COMMANDS: 'REMOTE_COMMANDS',
});

export const STATES = Object.freeze({
  DISARMED: 'DESARMED',
  CALIBRATING: 'CALIBRATING',
  ARMED: 'ARMED',
  CONFIRMING: 'CONFIRMING',
  EXECUTING: 'EXECUTING',
  STOPPING: 'STOPPING',
  FAILED: 'FAILED',
});

export const CONFIG = Object.freeze({
  appName: 'IoT Motion Lab',
  subtitle: 'Electrónica sensorial para IoT',
  apiBaseUrl: 'https://api-iot-26.duckdns.org',
  wsBaseUrl: 'wss://api-iot-26.duckdns.org',
  vehicleId: 1,
  vehicleName: 'Excavadora IoT',
  expectedApiVersion: '2.1.0',
  remoteDiagnosticsEnabled: false,
  remoteCommandsEnabled: false,
  requestTimeoutMs: 8000,
  sensorStaleMs: 1000,
  sensorFilterFactor: 0.2,
  watchdogMs: 250,
  gestureStableMs: 250,
  tiltDeadZoneDegrees: 10,
  rotationDeadZoneDegrees: 15,
  hysteresisDegrees: 3,
  shakeThresholdMps2: 5,
  shakeHorizontalThresholdMps2: 5,
  shakeWindowMinMs: 100,
  shakeWindowMaxMs: 300,
  shakeLockoutMs: 800,
  simulatedPulseMs: 500,
  wsReconnectBaseMs: 1000,
  wsReconnectMaxMs: 15000,
  wsReconnectMaxAttempts: 6,
  stopCode: 0,
  reservedCodes: Object.freeze([7]),
  remoteBlockedCodes: Object.freeze([7, 11]),
  initialMode: MODES.LOCAL,
  initialArmed: false,
});

export const COMMANDS = Object.freeze([
  { code: 0, name: 'DETENER' },
  { code: 1, name: 'AVANZAR' },
  { code: 2, name: 'GIRAR_IZQUIERDA' },
  { code: 3, name: 'RETROCEDER' },
  { code: 4, name: 'GIRAR_DERECHA' },
  { code: 5, name: 'ACTIVAR_RUIDO' },
  { code: 6, name: 'VELOCIDAD' },
  { code: 7, name: 'DEMO' },
  { code: 8, name: 'LUZ' },
  { code: 9, name: 'GIRAR_PALA_IZQUIERDA' },
  { code: 10, name: 'GIRAR_PALA_DERECHA' },
  { code: 11, name: 'APAGAR' },
  { code: 12, name: 'MIRAR_ARRIBA' },
  { code: 13, name: 'MIRAR_ABAJO' },
]);

export function apiPath(path) {
  return `${CONFIG.apiBaseUrl}${path}`;
}

export function wsPath(vehicleId, token = '') {
  const base = `${CONFIG.wsBaseUrl}/ws/vehiculo/${encodeURIComponent(vehicleId)}`;
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}
