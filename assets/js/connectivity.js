export function serviceIndicatorTone(value, available) {
  if (value === available) return 'success';
  if (value === 'VERIFYING') return 'verifying';
  return 'error';
}

export class Connectivity {
  constructor({ api, log = { add() {} }, onChange = () => {}, schedule = setTimeout, cancelSchedule = clearTimeout, intervalMs = 15000 } = {}) {
    this.api = api;
    this.log = log;
    this.onChange = onChange;
    this.schedule = schedule === globalThis.setTimeout ? schedule.bind(globalThis) : schedule;
    this.cancelSchedule = cancelSchedule === globalThis.clearTimeout ? cancelSchedule.bind(globalThis) : cancelSchedule;
    this.intervalMs = intervalMs;
    this.state = { api: 'UNVERIFIED', rds: 'UNVERIFIED', wss: 'UNVERIFIED' };
    this.inFlight = null;
    this.pollTimer = null;
    this.polling = false;
    this.pollGeneration = 0;
  }

  set(key, value, detail = '') { this.state[key] = value; this.onChange({ ...this.state, detail, changed: key }); }

  async check({ allowRemote = false } = {}) {
    if (!allowRemote) {
      this.set('api', 'UNVERIFIED', 'No se consultó la API: requiere sesión autenticada');
      this.set('rds', 'UNVERIFIED', 'No se consultó RDS: requiere sesión autenticada');
      return this.state;
    }
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.checkServices().finally(() => { this.inFlight = null; });
    return this.inFlight;
  }

  async checkServices() {
    this.set('api', 'VERIFYING', 'Verificando API…');
    this.set('rds', 'VERIFYING', 'Verificando RDS…');
    try {
      const health = await this.api.health();
      this.set('api', health?.status === 'ok' ? 'AVAILABLE' : 'ERROR', health?.status ?? 'respuesta inesperada');
    } catch (error) {
      this.set('api', 'ERROR', error?.message ?? 'fallo de API');
      this.log.add('warn', 'Diagnóstico de API fallido', { detail: error?.message });
    }
    try {
      const db = await this.api.healthDb();
      this.set('rds', db?.status === 'ok' && db?.rds === 'connected' ? 'CONNECTED' : 'ERROR', db?.rds ?? 'respuesta inesperada');
    } catch (error) {
      this.set('rds', 'ERROR', error?.message ?? 'fallo de RDS');
      this.log.add('warn', 'Diagnóstico de RDS fallido', { detail: error?.message });
    }
    return this.state;
  }

  startPolling({ intervalMs = this.intervalMs, immediate = true } = {}) {
    this.stopPolling();
    this.intervalMs = intervalMs;
    this.polling = true;
    const generation = ++this.pollGeneration;
    const tick = async () => {
      if (!this.polling || generation !== this.pollGeneration) return;
      await this.check({ allowRemote: true });
      if (this.polling && generation === this.pollGeneration) this.pollTimer = this.schedule(tick, this.intervalMs);
    };
    if (immediate) void tick(); else this.pollTimer = this.schedule(tick, this.intervalMs);
    return true;
  }

  stopPolling() {
    this.polling = false;
    this.pollGeneration += 1;
    if (this.pollTimer !== null) this.cancelSchedule(this.pollTimer);
    this.pollTimer = null;
    return true;
  }
}
