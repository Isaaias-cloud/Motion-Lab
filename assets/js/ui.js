export class MotionUI {
  constructor(root = document) { this.root = root; this.logList = root.querySelector('#event-log'); }
  text(selector, value) { const element = this.root.querySelector(selector); if (element) element.textContent = value ?? '—'; }
  badge(selector, value, tone = 'secondary') { const element = this.root.querySelector(selector); if (!element) return; element.textContent = value; element.className = `badge text-bg-${tone}`; }
  log(item) { if (!this.logList) return; const li = document.createElement('li'); li.className = `event event-${item.level}`; li.textContent = `${new Date(item.at).toLocaleTimeString()} · ${item.message}`; this.logList.prepend(li); while (this.logList.children.length > 30) this.logList.lastElementChild.remove(); }
  setSensorState(state, detail = '') { this.badge('#sensor-state', state, state === 'ACTIVOS' ? 'success' : state === 'SIN VERIFICAR' ? 'secondary' : 'warning'); this.text('#sensor-detail', detail); }
  setControl(state) { this.text('#control-state', state); }
}
