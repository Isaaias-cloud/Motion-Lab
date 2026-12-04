# Estado actual — ES-05.1

**Fecha:** 2026-12-03
**Fase:** ES-05.1 preparada localmente; validación autenticada de usuario y WSS de producción pendiente
**Modo:** simulación local; transporte remoto bloqueado
**Hardware:** no conectado
**Producción:** solo se intentaron GET públicos de diagnóstico; sin autenticación, escrituras ni WSS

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
- REST/WSS preparados mediante habilitación diagnóstica explícita, con tokens únicamente en memoria y flags separados para diagnóstico, observación y escritura.
- Cliente WSS observador usa JWT de usuario, filtra vehículo/evento, no usa `device_token`, reconecta cierres recuperables y trata 4401/4403 con renovación de sesión.
- La sesión consulta identidad, vehículos autorizados, catálogo real, estado e historial; los recursos se mantienen separados de la simulación local.
- La interfaz distingue API, RDS, WSS, identidad, catálogo, estado declarado del dispositivo, historial, último evento WSS y modo simulado.
- SensorManager exige contexto seguro cuando el navegador lo reporta, solicita permisos desde interacción explícita y detiene estado/listeners correctamente.
- `.nojekyll` y rutas relativas preparadas para un subdirectorio de GitHub Pages.
- Renderizador 3D basado en `Rz(alpha) · Rx(beta) · Ry(gamma)`, conversión explícita a CSS `matrix3d` y representación frontal/posterior del teléfono.
- Feedback visible para permisos, calibración, candidato/gesto confirmado, habilitación local explícita, aceptación local y bloqueos.
- Reconocimiento de gestos desacoplado de la habilitación: candidato, confirmación, estabilidad y motivo permanecen visibles aunque el comando esté bloqueado.
- Bloqueo de comandos con motivo visible, neutral que conserva la habilitación local y deduplicación de `reading` en el log de diagnóstico.
- Direcciones corregidas en la interpretación: beta y alpha invertidos respecto al sentido anterior; gamma conservado.
- Sacudida horizontal basada en aceleración lineal transformada al mundo, alternancia de dirección, rechazo de ambigüedad y código local 5.
- Feedback de candidato, dirección, aceleración horizontal/vertical, confirmación, motivo y bloqueo.
- Diagnóstico persistente de la última sacudida vertical con máximos, duración, umbral, resultado, motivo, comando aceptado y hora.
- Botones manuales `MIRAR_ARRIBA` y `MIRAR_ABAJO` integrados al mismo catálogo/controlador y pulso local temporizado con retorno a DETENER.
- Máquina pura de modos VERTICAL/TRANSICION/HORIZONTAL/ORIENTACION_NO_VALIDA, con estabilidad, histéresis y referencias independientes.
- En transición se cancela el comando activo, se prioriza STOP, se invalidan candidatos y se exige neutral antes de aceptar gestos del modo nuevo.
- Guía de movimientos e indicadores de modo y calibración actualizados en la interfaz.
- Corrección de la base CSS de orientación: beta y gamma invierten su sentido visual sin cambiar alpha.
- Pruebas unitarias e integración aisladas.

## Pendiente de ES-05.1

- Validación en teléfono Android/iOS real.
- Nueva confirmación física de signos beta, gamma y alpha después de la corrección.
- Validación de permisos en navegadores reales.
- Medición de sensibilidad y frecuencia de eventos.
- El diagnóstico REST/WSS real requiere acción explícita del usuario y credenciales introducidas en el formulario; las pruebas automatizadas usan adaptadores falsos.
- Confirmación visual desde el teléfono de alpha, beta, gamma y rotaciones combinadas.
- Confirmación desde el teléfono de la secuencia activar sensores → calibrar → habilitar → gesto sin mantener pulsado → deshabilitar.
- Validación física de AVANZAR/RETROCEDER, pala izquierda/derecha y sacudidas horizontal/vertical.
- Validación física de sacudida vertical ascendente y descendente.
- Validación física del cambio vertical/horizontal y de las asignaciones contextuales de gamma/beta.

## No realizado

- Nueva sesión autenticada desde el teléfono y observación WSS de producción.
- Comandos remotos, renovaciones, `demo-remota`, `device_token` y handshake de hardware.
- Acceso directo a RDS/AWS, cambios de CORS, Caddy, EC2, firmware o hardware.
- Git push o publicación.

## Verificación ES-05.1

- Suite automatizada: 54 pruebas aprobadas; se conservaron las 49 previas y se agregaron regresiones de auth, catálogo, redacción, bloqueo remoto y WSS.
- `npm run check`: aprobado.
- Teléfono Android/iOS real: el usuario reportó como aprobados los diez comandos 0,1,2,3,4,5,6,8,9,10; 12 y 13 no se activaron durante su prueba. Los modos ES-04.6 aún no se han validado físicamente.
- Precisión absoluta/magnética: no garantizada por el navegador.
- Endpoints públicos de producción: no verificables desde este entorno; las solicitudes HTTPS expiraron por resolución/conectividad externa. No se usaron credenciales ni se ejecutaron escrituras.
- WSS de producción: no probado; únicamente se probó el adaptador con WebSocket falso.
- Hardware y movimiento físico: no conectados ni verificados.
