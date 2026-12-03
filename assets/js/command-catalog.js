import { COMMANDS, CONFIG } from './config.js';

export function simulatedCatalog(vehicleId = CONFIG.vehicleId) {
  return createCatalog(COMMANDS.map(({ code, name }) => ({ id_comando: 9000 + code, id_vehiculo: Number(vehicleId), codigo: code, nombre: name, activo: code !== 7 })), { simulated: true });
}

export function createCatalog(payload, { simulated = false } = {}) {
  const items = Array.isArray(payload) ? payload : payload?.items;
  if (!Array.isArray(items)) throw new TypeError('El catálogo debe ser una lista');
  const byCode = new Map(); const byId = new Map(); const byName = new Map();
  for (const raw of items) {
    const id = Number(raw?.id_comando); const code = Number(raw?.codigo); const name = String(raw?.nombre ?? '').trim().toUpperCase();
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(code) || code < 0 || code > 13 || !name || raw?.activo === false) continue;
    if (CONFIG.reservedCodes.includes(code)) continue;
    if (!simulated && CONFIG.remoteBlockedCodes.includes(code)) continue;
    const command = Object.freeze({ id_comando: id, codigo: code, nombre: name, descripcion: raw.descripcion ?? null, id_vehiculo: raw.id_vehiculo ?? null, activo: true, simulated });
    byCode.set(code, command); byId.set(id, command); byName.set(name, command);
  }
  if (!byCode.has(0)) throw new Error('El catálogo debe contener DETENER');
  return Object.freeze({ simulated, byCode, byId, byName, list: () => [...byId.values()], resolveByCode: (code) => byCode.get(Number(code)) ?? null, resolveByName: (name) => byName.get(String(name ?? '').trim().toUpperCase()) ?? null, resolveById: (id) => byId.get(Number(id)) ?? null });
}

export function assertUsableCommand(command, vehicleId, { simulated = false } = {}) {
  if (!command || command.activo !== true) throw new Error('Comando no autorizado');
  if (CONFIG.reservedCodes.includes(command.codigo)) throw new Error('Código reservado');
  if (!simulated && CONFIG.remoteBlockedCodes.includes(command.codigo)) throw new Error('Código bloqueado para transporte remoto');
  if (command.id_vehiculo !== null && command.id_vehiculo !== undefined && Number(command.id_vehiculo) !== Number(vehicleId)) throw new Error('Comando de otro vehículo');
  return command;
}
