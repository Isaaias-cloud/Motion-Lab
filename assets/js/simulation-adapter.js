import { CONFIG } from './config.js';

export class SimulationAdapter {
  constructor({ onEvent = () => {}, clock = () => Date.now() } = {}) { this.onEvent = onEvent; this.clock = clock; this.active = null; this.sequence = 0; this.inFlight = false; }
  async perform(kind, { command, vehicleId = CONFIG.vehicleId } = {}) { if (this.inFlight) throw new Error('Solicitud local superpuesta'); this.inFlight = true; try { await Promise.resolve(); const event = { event: kind === 'stop' ? 'simulated_stop' : 'simulated_command', id_vehiculo: Number(vehicleId), id_comando: command.id_comando, codigo: command.codigo, comando: command.nombre, origen: 'SIMULADO', timestamp: new Date(this.clock()).toISOString(), simulated: true, entregado: false, estado_entrega: 'SIMULADO_SIN_DISPOSITIVO' }; if (kind === 'stop') this.active = null; else this.active = command; this.onEvent(event); return { ok: true, simulated: true, id_comando: command.id_comando, codigo: command.codigo, entregado: false, httpStatus: 201, event }; } finally { this.inFlight = false; } }
  sendInitial(payload) { return this.perform('initial', payload); }
  sendStop(payload) { return this.perform('stop', payload); }
  sendRenewal() { return Promise.resolve({ ok: false, simulated: true, reason: 'La simulación no renueva una ejecución remota' }); }
}
