# Estado actual — ES-03

**Fecha:** 2026-12-03
**Fase:** ES-03 preparada localmente; validación real pendiente
**Modo:** simulación local; transporte remoto bloqueado
**Hardware:** no conectado
**Producción:** no utilizada

## Implementado

- Interfaz mobile-first con representación dinámica del teléfono.
- Simulador de alpha, beta, gamma y aceleración vertical.
- `DeviceOrientationEvent` y `DeviceMotionEvent` con permisos explícitos.
- Validación de muestras, antigüedad, pérdida de eventos y limpieza de listeners.
- Calibración neutral con estabilidad y cruce circular de alpha.
- Motores puros de orientación y sacudidas.
- Máquina de estados segura y habilitación mantenida.
- STOP local prioritario.
- Catálogo local explícitamente simulado.
- REST/WSS preparados pero bloqueados mediante flags separados para diagnóstico, observación y escritura.
- Cliente WSS observador valida vehículo/evento, evita sesiones anteriores y trata expiración JWT sin reconexión automática.
- SensorManager exige contexto seguro cuando el navegador lo reporta, solicita permisos desde interacción explícita y detiene estado/listeners correctamente.
- `.nojekyll` y rutas relativas preparadas para un subdirectorio de GitHub Pages.
- Pruebas unitarias e integración aisladas.

## Pendiente de ES-03

- Validación en teléfono Android/iOS real.
- Confirmación física de signos beta, gamma y alpha.
- Validación de permisos en navegadores reales.
- Medición de sensibilidad y frecuencia de eventos.
- Cualquier sesión REST/WSS autenticada requiere autorización posterior; las pruebas de esta fase usan mocks.

## No realizado

- Login real y WSS real.
- Comandos remotos.
- RDS, AWS, CORS, firmware o hardware.
- Git push o publicación.

## Verificación ES-03

- Suite automatizada: 24 pruebas aprobadas después de las correcciones locales.
- `npm run check`: aprobado.
- Teléfono Android/iOS real: no probado desde este entorno.
- WSS de producción: no probado; únicamente se probó el adaptador con WebSocket falso.
- Hardware y movimiento físico: no conectados ni verificados.
