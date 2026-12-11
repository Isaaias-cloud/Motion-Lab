export function normalizeVehicles(payload) {
  if (!Array.isArray(payload)) throw new TypeError('Lista de vehículos inválida');
  return payload.filter((item) => Number(item?.id_vehiculo) > 0).map((item) => ({ id_vehiculo: Number(item.id_vehiculo), nombre: String(item.vehiculo_nombre ?? item.nombre ?? `Vehículo ${item.id_vehiculo}`), estado: String(item.estado ?? 'SIN_VERIFICAR') }));
}

export function remoteAuthorizationState({ authenticated = false, vehicles = [], catalog = null, api = false, rds = false, ws = false, commandsEnabled = false } = {}) {
  const ready = Boolean(authenticated && vehicles.length > 0 && catalog && api && rds && ws);
  return { authenticated, vehicleAuthorized: vehicles.length > 0, catalogLoaded: Boolean(catalog), api: api ? 'AVAILABLE' : 'UNVERIFIED', rds: rds ? 'CONNECTED' : 'UNVERIFIED', wss: ws ? 'AUTHENTICATED' : 'UNVERIFIED', commandsEnabled: Boolean(commandsEnabled && ready), reason: ready ? 'Precondiciones completas; Motion publica después de calibrar' : 'Control bloqueado hasta completar autenticación, API, catálogo y WSS' };
}

export function selectInitialVehicle(vehicles, preferredId = null) {
  const list = Array.isArray(vehicles) ? vehicles.filter((vehicle) => Number.isInteger(Number(vehicle?.id_vehiculo)) && Number(vehicle.id_vehiculo) > 0) : [];
  if (preferredId !== null) return list.find((vehicle) => Number(vehicle.id_vehiculo) === Number(preferredId)) ?? list[0] ?? null;
  return list[0] ?? null;
}

export function isWssReadyForRemote({ authenticated = false, wssState = 'UNVERIFIED', socketOpen = false, selectedVehicleId = null, socketVehicleId = null } = {}) {
  return Boolean(authenticated && wssState === 'CONNECTED' && socketOpen && Number(selectedVehicleId) === Number(socketVehicleId));
}
