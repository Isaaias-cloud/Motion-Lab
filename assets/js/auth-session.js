export class AuthSession {
  constructor({ api, onChange = () => {}, onExpired = () => {}, schedule = setTimeout, cancelSchedule = clearTimeout } = {}) {
    this.api = api; this.onChange = onChange; this.onExpired = onExpired; this.schedule = schedule; this.cancelSchedule = cancelSchedule; this.tokens = null; this.profile = null; this.refreshing = null; this.timer = null; this.generation = 0;
  }
  getAccessToken() { return this.tokens?.access_token ?? null; }
  isAuthenticated() { return Boolean(this.tokens?.access_token); }
  setTokens(tokens) { if (!tokens?.access_token) throw new Error('Sesión incompleta'); this.tokens = { ...tokens, issuedAt: Date.now() }; this.scheduleRefresh(); this.onChange('tokens'); }
  scheduleRefresh() { if (this.timer !== null) this.cancelSchedule(this.timer); const ms = Math.max(1000, (Number(this.tokens?.expires_in) || 0) * 1000 - 30000); if (!this.tokens?.refresh_token || !Number.isFinite(ms)) return; this.timer = this.schedule(() => this.refresh().catch((error) => { this.clear(); this.onExpired(error); }), ms); }
  async login(email, password) { try { const tokens = await this.api.login(email, password); this.setTokens(tokens); this.profile = await this.api.me(); this.onChange('login'); return this.profile; } catch (error) { this.clear(); throw error; } }
  async refresh() { if (this.refreshing) return this.refreshing; const token = this.tokens?.refresh_token; if (!token) throw new Error('Refresh token ausente'); const generation = this.generation; this.refreshing = this.api.refresh(token).then((tokens) => { if (generation !== this.generation) return null; this.setTokens(tokens); return tokens; }).finally(() => { this.refreshing = null; }); return this.refreshing; }
  async logout() { try { if (this.tokens) await this.api.logout(this.tokens.refresh_token); } finally { this.clear(); } }
  clear() { if (this.timer !== null) this.cancelSchedule(this.timer); this.timer = null; this.generation += 1; this.tokens = null; this.profile = null; this.onChange('cleared'); }
}
