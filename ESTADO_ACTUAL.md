# Estado actual — ES-04.4

**Fecha:** 2026-12-03
**Fase:** ES-04.4 preparada localmente; validación física de direcciones y sacudidas pendiente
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
- Máquina de estados segura con habilitación local explícita por pulsación; la variante mantenida queda disponible para el modo físico futuro.
- STOP local prioritario.
- Catálogo local explícitamente simulado.
- REST/WSS preparados pero bloqueados mediante flags separados para diagnóstico, observación y escritura.
- Cliente WSS observador valida vehículo/evento, evita sesiones anteriores y trata expiración JWT sin reconexión automática.
- SensorManager exige contexto seguro cuando el navegador lo reporta, solicita permisos desde interacción explícita y detiene estado/listeners correctamente.
- `.nojekyll` y rutas relativas preparadas para un subdirectorio de GitHub Pages.
- Renderizador 3D basado en `Rz(alpha) · Rx(beta) · Ry(gamma)`, conversión explícita a CSS `matrix3d` y representación frontal/posterior del teléfono.
- Feedback visible para permisos, calibración, candidato/gesto confirmado, habilitación local explícita, aceptación local y bloqueos.
- Reconocimiento de gestos desacoplado de la habilitación: candidato, confirmación, estabilidad y motivo permanecen visibles aunque el comando esté bloqueado.
- Bloqueo de comandos con motivo visible, neutral que conserva la habilitación local y deduplicación de `reading` en el log de diagnóstico.
- Direcciones corregidas en la interpretación: beta y alpha invertidos respecto al sentido anterior; gamma conservado.
- Sacudida horizontal basada en aceleración lineal transformada al mundo, alternancia de dirección, rechazo de ambigüedad y código local 5.
- Feedback de candidato, dirección, aceleración horizontal/vertical, confirmación, motivo y bloqueo.
- Corrección de la base CSS de orientación: beta y gamma invierten su sentido visual sin cambiar alpha.
- Pruebas unitarias e integración aisladas.

## Pendiente de ES-04.4

- Validación en teléfono Android/iOS real.
- Nueva confirmación física de signos beta, gamma y alpha después de la corrección.
- Validación de permisos en navegadores reales.
- Medición de sensibilidad y frecuencia de eventos.
- Cualquier sesión REST/WSS autenticada requiere autorización posterior; las pruebas de esta fase usan mocks.
- Confirmación visual desde el teléfono de alpha, beta, gamma y rotaciones combinadas.
- Confirmación desde el teléfono de la secuencia activar sensores → calibrar → habilitar → gesto sin mantener pulsado → deshabilitar.
- Validación física de AVANZAR/RETROCEDER, pala izquierda/derecha y sacudidas horizontal/vertical.

## No realizado

- Login real y WSS real.
- Comandos remotos.
- RDS, AWS, CORS, firmware o hardware.
- Git push o publicación.

## Verificación ES-04.4

- Suite automatizada: 40 pruebas aprobadas después de las correcciones locales.
- `npm run check`: aprobado.
- Teléfono Android/iOS real: el usuario reportó las inversiones de beta/alpha y que gamma/modelo 3D/habilitación funcionan; la corrección ES-04.4 aún no se ha validado físicamente en una nueva prueba.
- Precisión absoluta/magnética: no garantizada por el navegador.
- WSS de producción: no probado; únicamente se probó el adaptador con WebSocket falso.
- Hardware y movimiento físico: no conectados ni verificados.
