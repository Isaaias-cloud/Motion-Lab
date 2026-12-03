# Estado actual — ES-04.2

**Fecha:** 2026-12-03
**Fase:** ES-04.2 preparada localmente; nueva validación visual real pendiente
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
- Renderizador 3D basado en `Rz(alpha) · Rx(beta) · Ry(gamma)`, conversión explícita a CSS `matrix3d` y representación frontal/posterior del teléfono.
- Feedback visible para permisos, calibración, candidato/gesto confirmado, habilitación mantenida, aceptación local y bloqueos.
- Corrección de la base CSS de orientación: beta y gamma invierten su sentido visual sin cambiar alpha.
- Pruebas unitarias e integración aisladas.

## Pendiente de ES-04.2

- Validación en teléfono Android/iOS real.
- Nueva confirmación física de signos beta, gamma y alpha después de la corrección.
- Validación de permisos en navegadores reales.
- Medición de sensibilidad y frecuencia de eventos.
- Cualquier sesión REST/WSS autenticada requiere autorización posterior; las pruebas de esta fase usan mocks.
- Confirmación visual desde el teléfono de alpha, beta, gamma y rotaciones combinadas.

## No realizado

- Login real y WSS real.
- Comandos remotos.
- RDS, AWS, CORS, firmware o hardware.
- Git push o publicación.

## Verificación ES-04.2

- Suite automatizada: 31 pruebas aprobadas después de las correcciones locales.
- `npm run check`: aprobado.
- Teléfono Android/iOS real: la adquisición y alpha fueron validadas por el usuario; esta corrección de beta/gamma aún requiere comprobación visual posterior.
- Precisión absoluta/magnética: no garantizada por el navegador.
- WSS de producción: no probado; únicamente se probó el adaptador con WebSocket falso.
- Hardware y movimiento físico: no conectados ni verificados.
