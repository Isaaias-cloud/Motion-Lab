# Arquitectura

```text
SensorManager / simulador
        ↓ muestras normalizadas
calibration + geometry
        ↓ orientación relativa / vertical mundial
orientation-mode-engine + orientation-engine + shake-engine
        ↓ interpretación determinista
CommandController
        ├── SimulationAdapter (activo)
        └── RemoteCommandAdapter (bloqueado en ES-03)
        ↓
ui + EventLog + diagnóstico
```

`SensorManager`, `geometry.js`, `calibration.js`, `orientation-engine.js` y `shake-engine.js` no importan DOM ni transporte. El simulador crea exactamente el mismo formato de muestra que la adquisición real.

El controlador aplica una única generación de operación, un único comando activo, habilitación local explícita por pulsación (conservando la variante mantenida para el modo físico futuro), STOP prioritario y cancelación ante pérdida de contexto. Las respuestas tardías no pueden reactivar una generación anterior.

## Módulos

- `sensor-manager.js`: permisos, listeners, watchdog y muestras.
- `geometry.js`: ángulos, matrices, transformación a mundo y vertical.
- `calibration.js`: neutral estable y diferencias relativas.
- `orientation-engine.js`: beta/gamma/alpha con zona muerta, histéresis y estabilidad.
- `orientation-mode-engine.js`: VERTICAL/TRANSICION/HORIZONTAL/ORIENTACION_NO_VALIDA, estabilidad, histéresis y referencias independientes.
- `shake-engine.js`: ciclos de aceleración/frenado/bloqueo vertical y alternancia horizontal, sin DOM ni red.
- `command-controller.js`: arbitraje y seguridad; separa reconocimiento de gestos de la habilitación local, conserva el modo de botón mantenido para una integración física futura y temporiza pulsos manuales locales.
- `api-client.js`, `auth-session.js`, `ws-client.js`: contratos futuros, con escritura remota bloqueada.
- `simulation-adapter.js`: transporte local sin red.
- `ui.js`, `phone-renderer.js`: presentación, feedback de estados y matriz 3D CSS basada en orientación absoluta.
