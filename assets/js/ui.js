export class MotionUI {
  constructor(root = document) { this.root = root; this.logList = root.querySelector('#event-log'); }
  text(selector, value) { const element = this.root.querySelector(selector); if (element) element.textContent = value ?? '—'; }
  badge(selector, value, tone = 'secondary') { const element = this.root.querySelector(selector); if (!element) return; element.textContent = value; element.className = `badge text-bg-${tone}`; }
  log(item) { if (!this.logList) return; const li = document.createElement('li'); li.className = `event event-${item.level}`; li.textContent = `${new Date(item.at).toLocaleTimeString()} · ${item.message}`; this.logList.prepend(li); while (this.logList.children.length > 30) this.logList.lastElementChild.remove(); }
  setSensorState(state, detail = '') { this.badge('#sensor-state', state, state === 'ACTIVOS' ? 'success' : state === 'SIN VERIFICAR' ? 'secondary' : 'warning'); this.text('#sensor-detail', detail); }
  setControl(state, tone = 'secondary') { this.badge('#control-state', state, tone); }
  setSensorAction(label, tone = 'muted') { const button = this.root.querySelector('#btn-sensors'); if (button) { button.classList.remove('btn-primary', 'btn-success', 'btn-warning', 'btn-secondary'); button.classList.add(`btn-${tone}`); } this.text('#sensor-button-label', label); }
  setHoldState(label, tone = 'muted') { this.text('#hold-state', `Control local: ${label}`); const button = this.root.querySelector('#btn-local-toggle'); if (button) { button.classList.remove('hold-active', 'hold-warning', 'btn-success', 'btn-warning', 'btn-secondary'); if (tone === 'success') { button.classList.add('hold-active', 'btn-success'); button.textContent = 'Deshabilitar control'; } else if (tone === 'warning') { button.classList.add('hold-warning', 'btn-warning'); button.textContent = 'Habilitar control'; } else { button.classList.add('btn-secondary'); button.textContent = 'Habilitar control'; } } }
  feedback(selector, message, tone = 'muted') { const element = this.root.querySelector(selector); if (!element) return; element.textContent = message; element.className = `action-feedback feedback-${tone}`; }
}
