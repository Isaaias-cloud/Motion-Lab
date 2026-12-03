const SENSITIVE = /token|password|authorization|secret|device_token|jwt/i;

export function sanitize(value, depth = 0) {
  if (depth > 3) return '[truncated]';
  if (typeof value === 'string') return SENSITIVE.test(value) ? '[redacted]' : value.slice(0, 300);
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitize(item, depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => !SENSITIVE.test(key)).slice(0, 30).map(([key, item]) => [key, sanitize(item, depth + 1)]));
  return value;
}

export class EventLog {
  constructor(limit = 200) { this.limit = limit; this.items = []; this.listeners = new Set(); }
  add(level, message, details = null, at = new Date()) {
    const item = Object.freeze({ at: at.toISOString(), level, message: String(message), details: sanitize(details) });
    this.items.push(item); if (this.items.length > this.limit) this.items.shift(); this.listeners.forEach((listener) => listener(item)); return item;
  }
  subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  clear() { this.items.length = 0; }
}
