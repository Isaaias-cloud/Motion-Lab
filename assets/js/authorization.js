export function normalizeVehicles(payload) {
  if (!Array.isArray(payload)) throw new TypeError('Lista de vehículos inválida');
  return payload.filter((item) => Number(item?.id_vehiculo) > 0).map((item) => ({ id_vehiculo: Number(item.id_vehiculo), nombre: String(item.vehiculo_nombre ?? item.nombre ?? `Vehículo ${item.id_vehiculo}`), estado: String(item.estado ?? 'SIN_VERIFICAR') }));
}

export function remoteAuthorizationState({ authenticated = false, vehicles = [], catalog = null, api = false, rds = false, ws = false } = {}) {
  return { authenticated, vehicleAuthorized: vehicles.length > 0, catalogLoaded: Boolean(catalog), api: api ? 'AVAILABLE' : 'UNVERIFIED', rds: rds ? 'CONNECTED' : 'UNVERIFIED', wss: ws ? 'AUTHENTICATED' : 'UNVERIFIED', commandsEnabled: false, reason: 'Transporte real bloqueado durante ES-02' };
}
