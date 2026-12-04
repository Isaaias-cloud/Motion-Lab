import { CONFIG, apiPath } from './config.js';
import { sanitize } from './event-log.js';

export class ApiError extends Error {
  constructor(message, { status = 0, details = null } = {}) { super(message); this.name = 'ApiError'; this.status = status; this.details = details; }
}

function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }

export function validateCommandResponse(payload, expectedId) {
  return record(payload) && Number(payload.id_comando) === Number(expectedId) && typeof payload.message === 'string' && (payload.entregado === undefined || typeof payload.entregado === 'boolean');
}

export class ApiClient {
  constructor({ baseUrl = CONFIG.apiBaseUrl, fetchImpl = globalThis.fetch?.bind(globalThis), timeoutMs = CONFIG.requestTimeoutMs, getAccessToken = () => null, allowRemote = CONFIG.remoteDiagnosticsEnabled, allowCommands = CONFIG.remoteCommandsEnabled, log = { add() {} }, onTrace = () => {} } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('Fetch no disponible');
    this.baseUrl = String(baseUrl).replace(/\/$/, ''); this.fetchImpl = fetchImpl; this.timeoutMs = timeoutMs; this.getAccessToken = getAccessToken; this.allowRemote = Boolean(allowRemote); this.allowCommands = Boolean(allowCommands); this.log = log; this.onTrace = onTrace;
  }

  setRemoteEnabled(value) { this.allowRemote = Boolean(value); return this.allowRemote; }
  setCommandsEnabled(value) { this.allowCommands = Boolean(value); return this.allowCommands; }
  requireRemote(operation) { if (!this.allowRemote) throw new ApiError(`${operation} remoto bloqueado: requiere habilitación diagnóstica explícita`); }

  async request(path, { method = 'GET', body, auth = true, signal } = {}) {
    const trace = { path, method };
    this.onTrace({ ...trace, state: 'started' });
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const forward = () => controller.abort(); signal?.addEventListener?.('abort', forward, { once: true });
    try {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) { headers['Content-Type'] = 'application/json'; }
      if (auth) { const token = this.getAccessToken(); if (token) headers.Authorization = `Bearer ${token}`; }
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
      this.onTrace({ ...trace, state: 'completed', status: response.status });
      const text = await response.text(); let payload = null; try { payload = text ? JSON.parse(text) : null; } catch { payload = { detail: text }; }
      if (!response.ok) throw new ApiError(`La API respondió HTTP ${response.status}`, { status: response.status, details: sanitize(payload) });
      return payload;
    } catch (error) {
      this.onTrace({ ...trace, state: 'failed', status: error?.status ?? 0 });
      if (error.name === 'AbortError') throw new ApiError('Solicitud cancelada o agotó el tiempo', { status: 0 });
      if (error instanceof ApiError) throw error;
      throw new ApiError('No se pudo comunicar con la API', { details: error?.message });
    } finally { clearTimeout(timeout); signal?.removeEventListener?.('abort', forward); }
  }

  async health() { this.requireRemote('Diagnóstico de API'); return this.request('/health', { auth: false }); }
  async healthDb() { this.requireRemote('Diagnóstico de RDS'); return this.request('/health/db', { auth: false }); }
  async login(email, password) { if (!this.allowRemote) throw new ApiError('Login remoto bloqueado: requiere habilitación diagnóstica explícita'); return this.request('/auth/login', { method: 'POST', auth: false, body: { email: String(email).trim(), password: String(password) } }); }
  async refresh(refreshToken) { if (!this.allowRemote) throw new ApiError('Renovación remota bloqueada: requiere habilitación diagnóstica explícita'); return this.request('/auth/refresh', { method: 'POST', auth: false, body: { refresh_token: refreshToken } }); }
  async logout(refreshToken) { if (!this.allowRemote) return null; return this.request('/auth/logout', { method: 'POST', body: refreshToken ? { refresh_token: refreshToken } : {} }); }
  async me() { this.requireRemote('Sesión'); return this.request('/auth/me'); }
  async authorizedVehicles() { this.requireRemote('Consulta de vehículos'); return this.request('/me/vehiculos'); }
  async commands(vehicleId, options = {}) { this.requireRemote('Consulta de catálogo'); return this.request(`/comandos/vehiculo/${encodeURIComponent(vehicleId)}`, options); }
  async state(vehicleId, options = {}) { this.requireRemote('Consulta de estado'); return this.request(`/estado/vehiculo/${encodeURIComponent(vehicleId)}`, options); }
  async history(vehicleId, options = {}) { this.requireRemote('Consulta de historial'); return this.request(`/vehiculos/${encodeURIComponent(vehicleId)}/historial`, options); }

  async sendCommand(vehicleId, { id_comando, conectado, origen } = {}, options = {}) {
    if (!this.allowRemote) throw new ApiError('Escrituras remotas bloqueadas: requieren sesión diagnóstica habilitada');
    if (!this.allowCommands) throw new ApiError('Escrituras remotas bloqueadas: habilita explícitamente la prueba remota');
    if (!Number.isInteger(Number(id_comando)) || Number(id_comando) <= 0 || typeof conectado !== 'boolean' || typeof origen !== 'string' || !origen.trim()) {
      throw new ApiError('Cuerpo de comando inválido');
    }
    return this.request(`/vehiculos/${encodeURIComponent(vehicleId)}/comando`, { method: 'POST', body: { id_comando: Number(id_comando), conectado, origen }, signal: options.signal });
  }
}

export class RemoteCommandAdapter {
  constructor({ api, enabled = CONFIG.remoteCommandsEnabled, onLifecycle = () => {}, onError = () => {} } = {}) { this.api = api; this.enabled = Boolean(enabled); this.deviceConnected = false; this.onLifecycle = onLifecycle; this.onError = onError; }
  setEnabled(value) { this.enabled = Boolean(value); return this.enabled; }
  setDeviceConnected(value) { this.deviceConnected = Boolean(value); return this.deviceConnected; }
  async sendInitial({ command, vehicleId = CONFIG.vehicleId, source = 'gesture', signal } = {}) {
    if (!this.enabled) throw new ApiError('Transporte remoto bloqueado: prueba remota no habilitada');
    if (this.api.allowRemote === false) throw new ApiError('Transporte remoto requiere sesión diagnóstica habilitada');
    if (this.deviceConnected) throw new ApiError('Transporte remoto bloqueado: dispositivo conectado');
    const origin = source === 'button' ? 'BOTON' : 'GESTO';
    this.onLifecycle({ phase: 'request-start', vehicleId: Number(vehicleId), id_comando: command?.id_comando, codigo: command?.codigo, origen: origin });
    try {
      const response = await this.api.sendCommand(vehicleId, { id_comando: command?.id_comando, conectado: false, origen: origin }, { signal });
      if (!validateCommandResponse(response, command?.id_comando)) throw new ApiError('Respuesta REST de comando inválida');
      this.onLifecycle({ phase: 'response', vehicleId: Number(vehicleId), id_comando: command?.id_comando, codigo: command?.codigo, origen: origin, response });
      return { ok: true, remote: true, httpStatus: 201, ...response };
    } catch (error) {
      this.onLifecycle({ phase: 'failure', vehicleId: Number(vehicleId), id_comando: command?.id_comando, codigo: command?.codigo, origen: origin, status: error?.status ?? 0 });
      this.onError(error);
      throw error;
    }
  }
  sendRenewal() { return Promise.reject(new ApiError('Renovación de movimiento remoto no implementada en ES-05.2')); }
  async sendStop({ command, vehicleId = CONFIG.vehicleId, signal } = {}) {
    if (!this.enabled) throw new ApiError('STOP remoto no disponible: prueba remota no habilitada');
    if (this.api.allowRemote === false) throw new ApiError('STOP remoto requiere sesión diagnóstica habilitada');
    this.onLifecycle({ phase: 'request-start', vehicleId: Number(vehicleId), id_comando: command?.id_comando, codigo: command?.codigo, origen: 'DETENER' });
    try {
      const response = await this.api.sendCommand(vehicleId, { id_comando: command?.id_comando, conectado: false, origen: 'DETENER' }, { signal });
      if (!validateCommandResponse(response, command?.id_comando)) throw new ApiError('Respuesta REST de DETENER inválida');
      this.onLifecycle({ phase: 'response', vehicleId: Number(vehicleId), id_comando: command?.id_comando, codigo: command?.codigo, origen: 'DETENER', response });
      return { ok: true, remote: true, httpStatus: 201, ...response };
    } catch (error) {
      this.onLifecycle({ phase: 'failure', vehicleId: Number(vehicleId), id_comando: command?.id_comando, codigo: command?.codigo, origen: 'DETENER', status: error?.status ?? 0 });
      this.onError(error);
      throw error;
    }
  }
}
