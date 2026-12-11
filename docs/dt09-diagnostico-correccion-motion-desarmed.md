# DT09 — Diagnóstico y corrección mínima de Motion DESARMED

## Causa raíz demostrada

El flujo real es:

`SensorManager.onSample` → `processSample` → `CommandController.critical()` ante una lectura inválida/atrasada → neutral posterior → `tryAutoArm()`.

Después de calibrar, Motion quedaba armado con `autoArmPending=false`. Cuando el watchdog detectaba una lectura atrasada, `processSample()` desarmaba el `CommandController`, reiniciaba orientación y sacudida, pero no volvía a activar `autoArmPending`. Las lecturas neutrales posteriores eran válidas, pero `tryAutoArm()` salía por esa condición y el estado permanecía `DESARMED`.

No dependía de ESP, `device_ready`, WSS, publicación ni backend; el bloqueo ocurría antes de publicar.

## Diagnóstico visible

Con `debugMotion=1`, `arming` expone:

- `requirements`: sensores activos, lectura válida/reciente, edad, calibración, neutral, orientación y habilitación del controlador;
- `blockReason`: por ejemplo `lectura atrasada (2000 ms)`, `esperando lectura válida`, `calibración pendiente` o `neutral todavía no estable`;
- `pending`, `armed` y el motivo de la última llamada de armado.

## Corrección mínima

En una lectura inválida, si los sensores siguen activos y existe calibración, Motion vuelve a marcar `autoArmPending=true` y conserva el motivo explícito del bloqueo. La siguiente lectura neutral válida puede llamar nuevamente a `CommandController.enable()` y pasar a `ARMED`.

No se modificaron otros módulos, transportes, comandos, backend, AWS, firmware, CORS, responsive ni la política de publicación.

## Regresión

`tests/dt09-diagnosis.test.js` valida:

1. activar sensores → lecturas válidas → calibrar → lectura atrasada → neutral posterior → `ARMED`;
2. repetición determinista del ciclo 20 veces;
3. `ARMED` → `DETENER` por pérdida de WSS → neutral estable → `ARMED`;
4. diagnóstico explícito del bloqueo;
5. sin publicación real durante la prueba.

Resultado: **97/97 pruebas aprobadas**.

## Validación de publicación

- `npm test -- --test-reporter=spec`: 97/97.
- `npm run check`: correcto.
- `npm run pack:check`: correcto.
- `git diff --check`: correcto.
- Versión del paquete: `0.2.4`.
- El commit publicado es el `HEAD` que contiene este documento; verificar con `git rev-parse HEAD`.
