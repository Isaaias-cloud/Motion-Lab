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
  async commands(vehicleId) { this.requireRemote('Consulta de catálogo'); return this.request(`/comandos/vehiculo/${encodeURIComponent(vehicleId)}`); }
  async state(vehicleId) { this.requireRemote('Consulta de estado'); return this.request(`/estado/vehiculo/${encodeURIComponent(vehicleId)}`); }
  async history(vehicleId) { this.requireRemote('Consulta de historial'); return this.request(`/vehiculos/${encodeURIComponent(vehicleId)}/historial`); }

  async sendCommand(vehicleId, { id_comando, conectado, origen } = {}, options = {}) {
    if (!this.allowCommands) throw new ApiError('Escrituras remotas bloqueadas permanentemente en ES-05.1');
    if (!Number.isInteger(Number(id_comando)) || Number(id_comando) <= 0 || typeof conectado !== 'boolean' || typeof origen !== 'string' || !origen.trim()) {
      throw new ApiError('Cuerpo de comando inválido');
    }
    return this.request(`/vehiculos/${encodeURIComponent(vehicleId)}/comando`, { method: 'POST', body: { id_comando: Number(id_comando), conectado, origen }, signal: options.signal });
  }
}

export class RemoteCommandAdapter {
  constructor({ api, enabled = CONFIG.remoteCommandsEnabled } = {}) { this.api = api; this.enabled = Boolean(enabled); }
  sendInitial() { if (!this.enabled) return Promise.reject(new ApiError('Transporte remoto bloqueado permanentemente en ES-05.1')); return this.api.sendCommand(...arguments); }
  sendRenewal() { if (!this.enabled) return Promise.reject(new ApiError('Renovación remota bloqueada permanentemente en ES-05.1')); return this.api.sendCommand(...arguments); }
  sendStop() { if (!this.enabled) return Promise.reject(new ApiError('STOP remoto bloqueado permanentemente en ES-05.1')); return this.api.sendCommand(...arguments); }
}
