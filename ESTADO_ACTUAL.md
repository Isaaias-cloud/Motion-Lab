# Estado actual — ES-05.3.4

**Fecha:** 2026-12-04
**Fase:** ES-05.3.4 corregida localmente; WSS y mapeo final confirmados en pruebas
**Modo:** login obligatorio; simulación local por defecto después de autenticarse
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
- REST/WSS preparados mediante habilitación diagnóstica explícita, con tokens únicamente en memoria y flags separados para diagnóstico y escritura.
- Modalidad remota sin carrito: exige sesión, vehículo autorizado, catálogo real, API/WSS disponibles, sensores reales calibrados, neutral, declaración de dispositivo apagado y habilitación explícita.
- Adaptador REST registra comandos iniciales y DETENER con `id_comando` real, `conectado:false` y origen controlado; no genera renovaciones ni colas.
- La UI correlaciona REST/WSS por vehículo, `id_comando`, `codigo`, `origen` y ventana temporal, mostrando que la correlación no es inequívoca sin identificador de solicitud.
- Cierre seguro visible: deshabilita control, espera solicitudes, registra DETENER, consulta estado final y advierte que DETENER registrado no prueba parada física.
- Cliente WSS observador usa JWT de usuario, filtra vehículo/evento, no usa `device_token`, reconecta cierres recuperables y trata 4401/4403 con renovación de sesión.
- La sesión consulta identidad, vehículos autorizados, catálogo real, estado e historial; los recursos se mantienen separados de la simulación local.
- La pantalla de login es obligatoria; el panel principal permanece oculto hasta completar login y `GET /auth/me`, y cerrar sesión regresa a la pantalla de acceso.
- Después del login se comprueban automáticamente API, RDS, vehículos, catálogo y WSS; un único vehículo se selecciona automáticamente y varios comienzan con el primero autorizado.
- API/RDS se supervisan cada 15 segundos sin comprobaciones simultáneas ni acumuladas; WSS conserva espera progresiva y evita sockets duplicados.
- Los indicadores API, RDS y WSS son independientes: `Verificando` no es verde; verde requiere respuesta/conexión comprobada y rojo representa error, desconexión o falta de verificación.
- `CommandController` concentra las solicitudes y separa candidato, gesto validado, comando lógico activo, último solicitado/aceptado, solicitud en vuelo, último evento WSS e incidente atendido.
- Neutral estable inicial produce como máximo un `DETENER`; neutral sostenido no repite; una transición movimiento → neutral produce uno; una nueva activación deliberada tras neutral vuelve a permitirse.
- Solo hay una solicitud de transporte en vuelo, sin cola ni reintento automático de resultado desconocido; `DETENER` conserva prioridad y los botones/pulsos usan la misma deduplicación.
- Los eventos WSS se registran como observación y nunca originan REST. Una pérdida WSS invalida candidatos, deshabilita control una vez y conserva la reconexión sin rearme ni replay automático.
- `WsClient` conserva una sola conexión vigente, generaciones para callbacks obsoletos, backoff sin timers duplicados, `readyState`, código/motivo de cierre, último evento y número de intento en un diagnóstico compacto sin JWT ni URLs autenticadas.
- Un evento WSS `error` con socket `OPEN` queda registrado como diagnóstico y no marca pérdida; el control solo se bloquea cuando el socket realmente deja de estar abierto. REST, API, RDS y WSS permanecen separados.
- Los errores REST no cambian artificialmente el indicador WSS. Las excepciones de procesamiento de mensajes se registran sin cerrar ni recrear la conexión automáticamente.
- La renovación de sesión usa `expires_in` o la expiración real del servidor; no se fija una vigencia de 900 ni 14400 segundos.
- Se corrigió la invocación de temporizadores nativos almacenados como callbacks: `AuthSession`, `Connectivity`, `WsClient` y `CommandController` preservan el contexto global al usar `setTimeout`/`clearTimeout`.
- La autorización de prueba remota ya no exige un mensaje WSS recibido durante los últimos 30 segundos: exige sesión autenticada, estado WSS `CONNECTED`, socket abierto y correspondencia con el vehículo seleccionado.
- `estado_actual`, el silencio del WSS y las comprobaciones periódicas de API/RDS se mantienen separados del estado físico del dispositivo; no se exige `device_ready`, ACK ni telemetría para una prueba sin carrito.
- La interfaz distingue API, RDS, WSS, identidad, catálogo, estado declarado del dispositivo, historial, último evento WSS y modo simulado.
- SensorManager exige contexto seguro cuando el navegador lo reporta, solicita permisos desde interacción explícita y detiene estado/listeners correctamente.
- `.nojekyll` y rutas relativas preparadas para un subdirectorio de GitHub Pages.
- Renderizador 3D basado en `Rz(alpha) · Rx(beta) · Ry(gamma)`, conversión explícita a CSS `matrix3d` y representación frontal/posterior del teléfono.
- Feedback visible para permisos, calibración, candidato/gesto confirmado, habilitación local explícita, aceptación local y bloqueos.
- Reconocimiento de gestos desacoplado de la habilitación: candidato, confirmación, estabilidad y motivo permanecen visibles aunque el comando esté bloqueado.
- Bloqueo de comandos con motivo visible, neutral que conserva la habilitación local y deduplicación de `reading` en el log de diagnóstico.
- Direcciones corregidas en la interpretación: beta y alpha invertidos respecto al sentido anterior; gamma conservado.
- En modo VERTICAL, beta positiva/negativa conserva 12/13 y gamma negativa/positiva produce 9/10 para la pala. Alpha conserva 9/10; alpha y gamma coincidentes se consolidan y los conflictos producen DETENER.
- En modo HORIZONTAL se conservan gamma > −25°/gamma < −40° para 1/3 y beta relativo para 2/4, con transición y neutral sin cambios.
- `ShakeEngine` reconoce una sola magnitud dinámica en cualquier eje, diagonal y modo; usa umbral 5 m/s², recuperación por debajo de 35% y bloqueo de 800 ms. La gravedad estática se compensa cuando solo existe `accelerationIncludingGravity`.
- La sacudida genera únicamente código 5, activa el pulso temporizado del `CommandController`, produce un solo DETENER al finalizar y exige neutral antes de aceptar orientación posterior. LUZ 8, VELOCIDAD 6 y DETENER 0 permanecen como botones.
- Feedback y diagnóstico muestran magnitud dinámica, pico, duración, umbral, resultado, motivo y comando aceptado.
- Botones manuales `MIRAR_ARRIBA` y `MIRAR_ABAJO` integrados al mismo catálogo/controlador y pulso local temporizado con retorno a DETENER.
- Máquina pura de modos VERTICAL/TRANSICION/HORIZONTAL/ORIENTACION_NO_VALIDA, con estabilidad, histéresis y referencias independientes.
- En transición se cancela el comando activo, se prioriza STOP, se invalidan candidatos y se exige neutral antes de aceptar gestos del modo nuevo.
- Guía de movimientos e indicadores de modo y calibración actualizados en la interfaz.
- Corrección de la base CSS de orientación: beta y gamma invierten su sentido visual sin cambiar alpha.
- Pruebas unitarias e integración aisladas.

## Pendiente de ES-05.3.3

- Validación en teléfono Android/iOS real.
- Nueva confirmación física de signos beta, gamma y alpha después de la corrección.
- Validación de permisos en navegadores reales.
- Medición de sensibilidad y frecuencia de eventos.
- Prueba manual del usuario desde HTTPS con login, selección de vehículo, catálogo real, API/WSS, sensores y dispositivo apagado.
- Confirmación del usuario de recepción de `nuevo_movimiento` en Postman y de la respuesta REST 201; no implica movimiento físico.
- Confirmación visual desde el teléfono de alpha, beta, gamma y rotaciones combinadas.
- Confirmación desde el teléfono de la secuencia activar sensores → calibrar → habilitar → gesto sin mantener pulsado → deshabilitar.
- Validación física de AVANZAR/RETROCEDER, pala izquierda/derecha y sacudidas horizontal/vertical.
- Validación física de sacudida vertical ascendente y descendente.
- Validación física del cambio vertical/horizontal y de las asignaciones contextuales de gamma/beta.
- Validación manual desde la página publicada con credenciales del usuario; el harness local en Chrome ya confirmó login y verificaciones simuladas.
- Confirmación del usuario desde el teléfono de que la prueba remota sin carrito puede habilitarse con WSS abierto y sin mensajes posteriores. Esta confirmación no se sustituye por la prueba local.
- Confirmación del usuario desde la página publicada/Postman de exactamente un evento REST/WSS por cada transición deliberada, incluyendo neutral inicial, movimiento → neutral y una nueva activación posterior.
- Confirmación del usuario de comportamiento ante una desconexión WSS real; la causa de la desconexión sigue sin determinarse.

## Pendiente de ES-05.3.4

- Confirmación del usuario desde teléfono y cliente WSS externo de una sesión prolongada con WSS estable durante varios comandos.
- Confirmación del usuario de que el cliente WSS interno conserva su conexión real después de movimientos y de que una desconexión real se recupera sin rearme automático.
- Medición en dispositivos concretos de la disponibilidad de aceleración lineal y de la adecuación del umbral de 5 m/s²; la prueba local no sustituye sensores físicos.
- Confirmación del usuario desde la página publicada/Postman de las secuencias verticales 9/10, beta 12/13, sacudida 5 y botones 6/8.

## No realizado

- Prueba remota manual y escritura real derivada de las APIs, aún no ejecutadas por Codex.
- Renovaciones, `demo-remota`, `device_token` y handshake de hardware.
- Acceso directo a RDS/AWS, cambios de CORS, Caddy, EC2, firmware o hardware.
- Git push o publicación.

## Verificación ES-05.3.4

- Suite automatizada previa: 82 pruebas aprobadas; se conservaron y ampliaron con las regresiones ES-05.3.4.
- `npm run check`: aprobado.
- `git diff --check`: aprobado.
- Arnés local en Chrome con 60 muestras neutrales y respuesta simulada de 20 ms: antes de la corrección, 60 solicitudes/60 `DETENER`; después, 1 solicitud/1 `DETENER`, máximo 1 en vuelo.
- Secuencia local `neutral → AVANZAR → neutral → AVANZAR → neutral`: `[0, 1, 0, 1, 0]`.
- Suite ES-05.3.4: 89 pruebas aprobadas; se agregaron regresiones WSS, generación/callbacks obsoletos, readyState, excepciones de mensajes, gamma vertical, consolidación alpha/gamma, sacudidas por magnitud, diagonales, gravedad estática, pulso remoto y neutral posterior.
- Chrome local con respuestas simuladas: `auth: ok`, `API: AVAILABLE`, `RDS: CONNECTED`; el error reproducido desapareció.
- Harness local WSS en Chrome: `socket_open: true`, `authenticated: true`, `vehicle: 4`, `old_message_freshness_gate_would_block: true`, `new_open_auth_vehicle_gate_allows: true`, `device_required: false`; se recibió `estado_actual` sin convertirlo en prueba física.
- Stack sanitizado previo: `TypeError: Illegal invocation` en `AuthSession.scheduleRefresh` durante `AuthSession.setTokens`, antes de `GET /auth/me`.
- Teléfono Android/iOS real: el usuario reportó como aprobados los diez comandos 0,1,2,3,4,5,6,8,9,10; 12 y 13 no se activaron durante su prueba. Los modos ES-04.6 aún no se han validado físicamente.
- Precisión absoluta/magnética: no garantizada por el navegador.
- El usuario reportó DNS, `/health`, `/health/db`, login y WSS de producción correctos; Codex no repitió login, WSS ni POST de comando durante la implementación ES-05.3.2.
- El backend local confirma que los comandos sin dispositivo se registran y se publican a clientes WSS con entrega falsa; no se reproducen automáticamente al reconectar el hardware.
- No hay firmware definitivo disponible en los proyectos inspeccionados; la seguridad ante reconexión física no puede garantizarse desde el frontend.
- Hardware y movimiento físico: no conectados ni verificados.
- La corrección no se declara validada en producción ni físicamente hasta que el usuario confirme la prueba desde el teléfono/página publicada y Postman.
- No se ejecutaron comandos contra producción ni se conectó hardware durante ES-05.3.4.
