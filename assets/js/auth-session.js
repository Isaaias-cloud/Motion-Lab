export class AuthSession {
  constructor({ api, onChange = () => {}, onExpired = () => {}, schedule = setTimeout, cancelSchedule = clearTimeout } = {}) {
    this.api = api; this.onChange = onChange; this.onExpired = onExpired; this.schedule = schedule === globalThis.setTimeout ? schedule.bind(globalThis) : schedule; this.cancelSchedule = cancelSchedule === globalThis.clearTimeout ? cancelSchedule.bind(globalThis) : cancelSchedule; this.tokens = null; this.profile = null; this.refreshing = null; this.timer = null; this.generation = 0;
  }
  getAccessToken() { return this.tokens?.access_token ?? null; }
  isAuthenticated() { return Boolean(this.tokens?.access_token); }
  setTokens(tokens) { if (!tokens?.access_token) throw new Error('Sesión incompleta'); const issuedAt = Date.now(); const rawExpiry = Number(tokens.expires_at ?? tokens.exp_at ?? tokens.exp); const expiresAt = Number.isFinite(rawExpiry) ? (rawExpiry < 1e12 ? rawExpiry * 1000 : rawExpiry) : Number.isFinite(Number(tokens.expires_in)) && Number(tokens.expires_in) > 0 ? issuedAt + Number(tokens.expires_in) * 1000 : null; this.tokens = { ...tokens, issuedAt, expiresAt }; this.scheduleRefresh(); this.onChange('tokens'); }
  scheduleRefresh() { if (this.timer !== null) this.cancelSchedule(this.timer); if (!this.tokens?.refresh_token || !Number.isFinite(this.tokens?.expiresAt)) return; const ms = Math.max(1000, this.tokens.expiresAt - Date.now() - 30000); this.timer = this.schedule(() => this.refresh().catch((error) => { this.clear(); this.onExpired(error); }), ms); }
  async login(email, password) { try { const tokens = await this.api.login(email, password); this.setTokens(tokens); this.profile = await this.api.me(); this.onChange('login'); return this.profile; } catch (error) { this.clear(); throw error; } }
  async refresh() { if (this.refreshing) return this.refreshing; const token = this.tokens?.refresh_token; if (!token) throw new Error('Refresh token ausente'); const generation = this.generation; this.refreshing = this.api.refresh(token).then((tokens) => { if (generation !== this.generation) return null; this.setTokens(tokens); return tokens; }).finally(() => { this.refreshing = null; }); return this.refreshing; }
  async logout() { try { if (this.tokens) await this.api.logout(this.tokens.refresh_token); } finally { this.clear(); } }
  clear() { if (this.timer !== null) this.cancelSchedule(this.timer); this.timer = null; this.generation += 1; this.tokens = null; this.profile = null; this.onChange('cleared'); }
}
