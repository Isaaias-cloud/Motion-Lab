export class Connectivity {
  constructor({ api, log = { add() {} }, onChange = () => {} } = {}) { this.api = api; this.log = log; this.onChange = onChange; this.state = { api: 'UNVERIFIED', rds: 'UNVERIFIED', wss: 'UNVERIFIED' }; }
  set(key, value, detail = '') { this.state[key] = value; this.onChange({ ...this.state, detail }); }
  async check({ allowRemote = false } = {}) { if (!allowRemote) { this.set('api', 'UNVERIFIED', 'No se consultó la API durante ES-02'); this.set('rds', 'UNVERIFIED', 'No se consultó RDS durante ES-02'); return this.state; } try { const health = await this.api.health(); this.set('api', health?.status === 'ok' ? 'AVAILABLE' : 'ERROR'); const db = await this.api.healthDb(); this.set('rds', db?.status === 'ok' && db?.rds === 'connected' ? 'CONNECTED' : 'ERROR'); } catch (error) { this.log.add('warn', 'Diagnóstico de conectividad fallido', { detail: error?.message }); } return this.state; }
}
