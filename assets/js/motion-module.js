/** Entry point reusable de Motion Lab. No solicita permisos ni abre transporte al importar. */

import { CONFIG, MODES, STATES } from './config.js';
import { createCatalog, simulatedCatalog } from './command-catalog.js';
import { CommandController } from './command-controller.js';
import { SensorManager } from './sensor-manager.js';
import { neutralStats, relativeOrientation } from './calibration.js';
import { OrientationEngine } from './orientation-engine.js';
import { OrientationModeEngine, ORIENTATION_MODES } from './orientation-mode-engine.js';
import { ShakeEngine } from './shake-engine.js';
import { SimulationAdapter } from './simulation-adapter.js';

const MODES_SUPPORTED = new Set(['independent', 'integrated']);

function catalogFor(adapter, vehicleId) {
  const list = typeof adapter?.list === 'function' ? adapter.list() : [];
  return createCatalog(list.map((item) => ({
    id_comando: item.id_comando ?? item.id,
    codigo: item.codigo ?? item.code,
    nombre: item.nombre ?? item.name,
    activo: item.available !== false,
    id_vehiculo: vehicleId,
  })));
}

function statusText(root, selector, value) {
  root?.querySelector(selector)?.replaceChildren(String(value));
}

function debugEnabled(options = {}) {
  if (typeof options.debugMotion === 'boolean') return options.debugMotion;
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('debugMotion') === '1';
  } catch {
    return false;
  }
}

function assertIntegrated(services) {
  for (const key of ['sessionContext', 'eventBus', 'controlBroker', 'catalogAdapter', 'modalityManager']) {
    if (!services?.[key]) throw new TypeError(`Motion integrado requiere services.${key}`);
  }
}

export function createMotionModule({ mode = 'independent', services = null, independent = {}, options = {} } = {}) {
  if (!MODES_SUPPORTED.has(mode)) throw new TypeError(`Modo de Motion no soportado: ${mode}`);
  if (mode === 'integrated') assertIntegrated(services);

  const module = {
    mode,
    mounted: false,
    active: false,
    sensorsActive: false,
    calibrated: false,
    vehicleId: null,
    container: null,
    root: null,
    catalog: null,
    sensor: null,
    controller: null,
    orientationEngine: null,
    modeEngine: null,
    shakeEngine: null,
    calibration: null,
    sampleHistory: [],
    eventUnsubscribe: null,
    localAdapter: null,
    remoteAdapter: null,
    debug: debugEnabled(options),
    lastPublication: 'Sin publicación',
    lastSample: null,
    lastCommand: null,

    setStatus(message) { statusText(this.root, '[data-motion-status]', message); options.onStatus?.(message); this.renderDebug(); },

    renderState(state = {}) {
      const labels = {
        [STATES.DISARMED]: 'Desarmado',
        [STATES.ARMED]: 'Habilitado',
        [STATES.CONFIRMING]: 'Esperando gesto',
        [STATES.EXECUTING]: 'Comando aceptado',
        [STATES.STOPPING]: 'Deteniendo',
        [STATES.FAILED]: 'Bloqueado',
      };
      statusText(this.root, '[data-motion-command]', state.active?.nombre ?? labels[state.state] ?? 'Sin comando');
      statusText(this.root, '[data-motion-candidate]', state.candidate === null ? 'Neutral' : `Código ${state.candidate}`);
      this.lastCommand = state.active ? { code: state.active.codigo, name: state.active.nombre, state: state.state } : { code: state.candidate, name: null, state: state.state };
      if (state.reason) this.setStatus(state.reason);
      this.renderDebug();
    },

    debugDiagnostics() {
      return {
        mode,
        vehicleId: this.vehicleId,
        active: this.active,
        sensorsActive: this.sensorsActive,
        sensor: this.sensor?.diagnostics?.() ?? null,
        calibration: this.calibration ? { valid: true, sampleCount: this.sampleHistory.length } : { valid: false, sampleCount: this.sampleHistory.length },
        lastOrientation: this.lastSample?.orientation ?? null,
        movement: this.lastCommand,
        publication: this.lastPublication,
      };
    },

    renderDebug() {
      if (!this.debug) return;
      const output = this.root?.querySelector('[data-motion-debug-output]');
      if (output) output.textContent = JSON.stringify(this.debugDiagnostics(), null, 2);
    },

    buildRoot(container) {
      const documentRef = container.ownerDocument;
      const root = documentRef.createElement('section');
      root.className = 'motion-module';
      root.innerHTML = `
        <div class="motion-module__heading"><div><p class="eyebrow mb-1">MOTION LAB · CONTROL INTEGRADO</p><h2 class="motion-module__title">Control por movimiento</h2></div><span data-motion-status role="status" aria-live="polite">Sensores apagados</span></div>
        <div class="motion-module__actions">
          <button class="btn btn-sm btn-outline-info" data-motion-sensors type="button">Activar sensores</button>
          <button class="btn btn-sm btn-outline-secondary" data-motion-calibrate type="button">Calibrar neutral</button>
          <button class="btn btn-sm btn-outline-danger" data-motion-stop type="button">DETENER</button>
        </div>
        <p class="motion-module__detail" data-motion-permission>Permisos bajo demanda; no se solicitan al cambiar de modalidad.</p>
        <p class="motion-module__detail">Candidato: <strong data-motion-candidate>Neutral</strong> · Comando: <strong data-motion-command>Sin comando</strong></p>
        ${this.debug ? '<details class="motion-debug" open><summary>Diagnóstico Motion · debugMotion=1</summary><pre data-motion-debug-output aria-live="polite"></pre></details>' : ''}`;
      container.replaceChildren(root);
      return root;
    },

    async mount(container) {
      if (this.mounted) return this;
      if (!container?.appendChild || !container?.ownerDocument) throw new TypeError('Motion requiere un contenedor DOM del host.');
      this.container = container;
      this.root = this.buildRoot(container);
      this.vehicleId = mode === 'integrated' ? services.sessionContext.getSelectedVehicleId() : Number(independent.vehicleId ?? CONFIG.vehicleId);
      this.catalog = mode === 'integrated' ? catalogFor(services.catalogAdapter, this.vehicleId) : (independent.catalog ?? simulatedCatalog(this.vehicleId));
      if (!this.catalog) throw new Error('Motion requiere catálogo vigente.');

      this.orientationEngine = new OrientationEngine(options.orientation ?? {});
      this.modeEngine = new OrientationModeEngine(options.orientationMode ?? {});
      this.shakeEngine = new ShakeEngine(options.shake ?? {});
      this.localAdapter = independent.adapter ?? new SimulationAdapter({ onEvent: options.onLocalEvent });
      this.remoteAdapter = {
        sendInitial: async ({ command, vehicleId, signal }) => {
          try {
            const result = await services.controlBroker.publish({ source: 'MOTION', vehicleId, commandId: command.id_comando, code: command.codigo, signal });
            this.lastPublication = result.published === true ? `Publicado · código ${command.codigo}` : 'Publicación rechazada';
            this.renderDebug();
            return { ok: result.published === true, id_comando: command.id_comando, codigo: command.codigo, entregado: result.delivered, response: result.response ?? null };
          } catch (error) {
            this.lastPublication = `Error de publicación · ${error?.message ?? 'desconocido'}`;
            this.renderDebug();
            throw error;
          }
        },
        sendStop: async ({ command, vehicleId }) => {
          const result = await services.controlBroker.stop({ vehicleId, source: 'MOTION', reason: 'DETENER Motion' });
          this.lastPublication = result.published === true ? 'DETENER publicado' : 'DETENER rechazado';
          this.renderDebug();
          return { ok: result.published === true, id_comando: command?.id_comando ?? null, codigo: CONFIG.stopCode, entregado: result.delivered, response: result.response ?? null };
        },
      };
      const adapter = mode === 'integrated' ? this.remoteAdapter : this.localAdapter;
      this.controller = new CommandController({
        catalog: this.catalog,
        adapter,
        remoteAdapter: this.remoteAdapter,
        mode: mode === 'integrated' ? MODES.REMOTE_COMMANDS : MODES.LOCAL,
        vehicleId: this.vehicleId,
        enablement: 'latch',
        onState: (state) => this.renderState(state),
        onSafety: (reason) => this.setStatus(`Seguridad: ${reason}`),
        authorize: () => mode === 'integrated' && services.sessionContext.getSelectedVehicleId() === this.vehicleId,
        log: { add: (...args) => options.onLog?.(...args) },
      });
      if (mode === 'integrated') {
        this.controller.setRemoteEnabled(true);
        this.controller.setMode(MODES.REMOTE_COMMANDS);
      }
      this.sensor = new SensorManager({
        orientationTarget: options.orientationTarget ?? globalThis,
        motionTarget: options.motionTarget ?? globalThis,
        screenProvider: options.screenProvider,
        secureContextProvider: options.secureContextProvider,
        now: options.now,
        onSample: (sample) => this.processSample(sample),
        onStatus: (state) => this.handleSensorStatus(state),
      });
      this.root.querySelector('[data-motion-sensors]').addEventListener('click', () => { void (this.sensorsActive ? this.disableSensors() : this.enableSensors()); });
      this.root.querySelector('[data-motion-calibrate]').addEventListener('click', () => this.calibrate());
      this.root.querySelector('[data-motion-stop]').addEventListener('click', () => { void this.stop('DETENER Motion', { explicit: true }); });
      if (mode === 'integrated') this.eventUnsubscribe = services.eventBus.subscribe('*', (event) => this.handleHostEvent(event));
      this.mounted = true;
      this.controller.setContext({ sensorActive: false, calibrated: false, neutral: false });
      this.renderDebug();
      return this;
    },

    async activate(input = {}) {
      if (!this.mounted) throw new Error('Motion debe montarse antes de activarse.');
      if (this.active) return this;
      if (mode === 'integrated' && input?.fromManager !== true) await services.modalityManager.activate('MOTION', { requestedBy: this });
      if (this.active) return this;
      this.active = true;
      this.setStatus(this.sensorsActive ? 'Activo; sensores encendidos' : input?.requestSensors ? 'Activando sensores…' : 'Activo; activa sensores bajo demanda');
      if (input?.requestSensors === true && !this.sensorsActive) await this.enableSensors();
      return this;
    },

    async deactivate(input = 'Motion desactivado') {
      const reason = typeof input === 'object' ? input.reason ?? 'Motion desactivado' : input;
      if (mode === 'integrated' && input?.fromManager !== true) {
        await services.modalityManager.deactivate('MOTION', reason);
        if (!this.active) return;
      }
      if (!this.active) return;
      this.generation = (this.generation ?? 0) + 1;
      await this.disableSensors(reason);
      this.active = false;
      this.setStatus('Desactivado');
    },

    async enableSensors() {
      if (!this.active) throw new Error('Activa la modalidad Motion antes de encender sensores.');
      const ok = await this.sensor.start({ requestPermission: true });
      this.sensorsActive = ok;
      this.controller.setContext({ sensorActive: ok, calibrated: Boolean(this.calibration), neutral: false });
      statusText(this.root, '[data-motion-permission]', ok ? 'Sensores activos; calibra una posición neutral estable.' : 'Sensores no disponibles o permiso denegado.');
      statusText(this.root, '[data-motion-sensors]', ok ? 'Desactivar sensores' : 'Activar sensores');
      return ok;
    },

    async disableSensors(reason = 'Sensores desactivados') {
      this.sensor?.stop(reason);
      this.sensorsActive = false;
      if (this.controller) {
        this.controller.critical(reason);
        this.controller.setContext({ sensorActive: false, calibrated: Boolean(this.calibration), neutral: false });
      }
      statusText(this.root, '[data-motion-sensors]', 'Activar sensores');
      return true;
    },

    handleSensorStatus(state = {}) {
      const labels = { active: 'Sensores activos', reading: 'Lecturas recibidas', granted: 'Permisos concedidos', denied: 'Permiso denegado', insecure: 'Requiere HTTPS', unavailable: 'Sensores no disponibles', error: 'Error de sensores', inactive: 'Sensores apagados', stale: 'Lecturas atrasadas' };
      this.setStatus(labels[state.state] ?? state.state ?? 'Estado de sensores');
      if (state.reason) statusText(this.root, '[data-motion-permission]', state.reason);
      options.onSensorStatus?.(state);
      this.renderDebug();
    },

    processSample(sample) {
      if (!sample?.valid) {
        this.controller?.critical(sample?.reason ?? 'Sensores no disponibles');
        this.orientationEngine?.reset();
        this.shakeEngine?.reset();
        this.lastSample = sample;
        this.renderDebug();
        return;
      }
      this.lastSample = { ...sample, orientation: sample.orientation ? { ...sample.orientation } : null };
      this.sampleHistory.push(sample.orientation);
      if (this.sampleHistory.length > 80) this.sampleHistory.shift();
      if (!this.calibration) {
        statusText(this.root, '[data-motion-permission]', 'Lecturas recibidas; reúne una posición neutral y calibra.');
        return;
      }
      const relative = relativeOrientation(sample.orientation, this.calibration);
      if (relative?.ambiguous) {
        this.calibration = null;
        this.orientationEngine.reset();
        this.modeEngine.reset();
        this.controller.critical(relative.reason);
        return;
      }
      const modeState = this.modeEngine.update({ relative, sample: sample.orientation }, sample.at);
      if (modeState.state === ORIENTATION_MODES.TRANSITION || modeState.state === ORIENTATION_MODES.INVALID || !modeState.ready) {
        this.orientationEngine.reset();
        this.shakeEngine.reset(modeState.reason);
        this.controller.setOrientationReady(false, modeState.reason);
        this.controller.setContext({ sensorActive: this.sensorsActive, calibrated: true, neutral: false });
        statusText(this.root, '[data-motion-candidate]', 'DETENER');
        return;
      }
      this.controller.setOrientationReady(true, modeState.reason);
      this.orientationEngine.setMode(modeState.mode);
      const orientation = this.orientationEngine.update(modeState.modeRelative ?? relative, sample.at, { mode: modeState.mode, sample: sample.orientation });
      const shake = this.shakeEngine.update(sample.vertical, sample.at);
      if (shake.code) {
        this.orientationEngine.reset();
        this.controller.onInterpretation(shake);
      } else if (!shake.busy) {
        this.controller.onInterpretation(orientation);
      }
      const neutral = orientation.code === 0 && orientation.stable === true && !shake.busy;
      this.controller.setContext({ sensorActive: this.sensorsActive, calibrated: true, neutral });
      statusText(this.root, '[data-motion-candidate]', orientation.candidateName ?? 'Neutral');
      this.renderDebug();
    },

    calibrate() {
      const result = neutralStats(this.sampleHistory, { minSamples: 12 });
      if (!result.valid) { this.setStatus(`Calibración rechazada: ${result.reason}`); return false; }
      this.calibration = { neutral: result.neutral };
      this.orientationEngine.reset();
      this.shakeEngine.reset();
      this.modeEngine.setVerticalReference(result.neutral);
      this.controller.setOrientationReady(true, 'Modo vertical calibrado');
      this.controller.setContext({ sensorActive: this.sensorsActive, calibrated: true, neutral: true });
      this.setStatus(`Neutral calibrada · ${result.count} muestras`);
      this.renderDebug();
      return true;
    },

    async stop(reason = 'DETENER Motion', { explicit = false } = {}) {
      this.generation = (this.generation ?? 0) + 1;
      if (!this.controller) return false;
      const result = await this.controller.stop(reason, explicit, { force: true });
      this.lastPublication = `DETENER ${result ? 'procesado' : 'rechazado'}`;
      this.setStatus(reason);
      return result;
    },

    handleHostEvent(event) {
      const name = event?.event ?? event?.type ?? event?.payload?.type;
      if (['logout', 'invalidated', 'vehicle_changed'].includes(name)) void this.deactivate(`Host: ${name}`).catch(() => {});
      if (name === 'connectivity_changed' && (event.payload?.state === 'disconnected' || event.payload?.payload?.state === 'disconnected')) void this.stop('WSS desconectado', { explicit: true }).catch(() => {});
      if (name === 'device_disconnected') void this.stop('Dispositivo desconectado', { explicit: true });
    },

    async dispose() {
      if (this.active) await this.deactivate('Motion liberado');
      this.eventUnsubscribe?.();
      this.eventUnsubscribe = null;
      this.sensor?.stop('Motion liberado');
      this.controller?.dispose();
      if (this.root?.parentNode) this.root.parentNode.removeChild(this.root);
      this.root = null;
      this.container = null;
      this.mounted = false;
    },
  };
  return module;
}

export const createMotionModuleEntry = createMotionModule;
