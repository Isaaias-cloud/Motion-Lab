# Autorizaciones

## ES-02 autorizada

Autorizado escribir únicamente dentro de `IoT_Motion_Lab`, crear commits locales, ejecutar pruebas aisladas y preparar la aplicación para GitHub Pages.

## ES-03 preparada localmente, sin autorización remota

Se permite corregir compatibilidad móvil, preparar rutas estáticas, documentar GitHub Pages y probar contratos con mocks dentro del workspace. No se autoriza iniciar sesión real, consultar API/RDS de producción, abrir WSS real ni ejecutar `POST /vehiculos/{id_vehiculo}/comando`.

## ES-04.1 preparada localmente

La corrección de orientación 3D, el feedback visual y sus pruebas matemáticas son cambios locales autorizados. No habilitan login, WSS, REST de comandos, hardware ni publicación.

## ES-04.2 preparada localmente

La corrección de la base visual beta/gamma y sus regresiones matemáticas son cambios locales autorizados. No habilitan transporte remoto ni sustituyen una nueva validación física desde el teléfono.

## ES-04.3 preparada localmente

El diagnóstico del reconocimiento de gestos, la habilitación local explícita y sus pruebas integradas son cambios locales autorizados. Se conserva la habilitación mantenida para una futura fase física, pero esta fase no habilita login, WSS, REST de comandos, hardware ni publicación.

## ES-04.4 preparada localmente

El ajuste de direcciones de beta/alpha, la conservación de gamma, la sacudida horizontal local para `ACTIVAR_RUIDO` y sus pruebas son cambios locales autorizados. No habilitan login, WSS, REST de comandos, hardware ni publicación.

## ES-04.5 preparada localmente

La corrección local de sacudidas verticales, el diagnóstico persistente y los botones auxiliares 12/13 son cambios autorizados dentro del workspace. No habilitan login, WSS, REST de comandos, hardware ni publicación.

## ES-04.6 preparada localmente

La máquina local de modos VERTICAL/HORIZONTAL, sus calibraciones relativas y sus pruebas son cambios autorizados dentro del workspace. No habilitan login, WSS, REST de comandos, hardware ni publicación.

## ES-05.1 — Diagnóstico AWS, autenticación de usuario y observación WSS

Se autoriza dentro de este workspace preparar y validar de forma no destructiva la integración HTTPS/WSS de usuario: consultas GET de salud, autenticación iniciada por el usuario, renovación y cierre de sesión en memoria, identidad, vehículos autorizados, catálogo, estado, historial y observación WSS filtrada por vehículo. También se autoriza inspeccionar el backend de referencia en `Proyecto_carrito\python-apis` sin modificarlo.

No se autoriza enviar `POST /vehiculos/{id_vehiculo}/comando`, ejecutar renovaciones de comandos, publicar `demo-remota`, usar `device_token`, conectar hardware, acceder directamente a RDS/AWS, cambiar Caddy/EC2/CORS/firmware ni hacer `git push`. Las credenciales deben ser introducidas por el usuario y no persistirse ni registrarse.

## Bloqueos vigentes

- REST de escritura real: bloqueado por defecto por `CONFIG.remoteCommandsEnabled: false`; ES-05.2 permite una activación runtime únicamente desde la modalidad remota explícita y bajo sus precondiciones.
- Diagnóstico, login, catálogo y observación WSS: permitidos únicamente por acción explícita del usuario y con tokens en memoria.
- Renovaciones de movimiento: bloqueadas permanentemente en esta fase. Los comandos iniciales y `DETENER` solo se preparan para pruebas manuales del usuario en modalidad remota.
- `demo-remota`: no implementado.
- RDS/AWS/CORS/firmware/hardware: sin cambios.
- GitHub remoto y publicación: no ejecutados.

La barrera de escritura está codificada en `CONFIG.remoteCommandsEnabled`, `ApiClient`, `RemoteCommandAdapter` y `WsClient`; el acceso diagnóstico requiere además una sesión iniciada por el usuario.

La activación manual de ES-05.2 queda limitada a la cuenta, vehículo, ventana y endpoints que el usuario confirme. Cualquier operación remota adicional debe actualizar este archivo antes de ejecutarse.

## ES-05.2 — Integración REST/WSS sin dispositivo físico

Se autoriza preparar dentro de este workspace un modo explícito de prueba remota sin carrito. El modo puede registrar comandos mediante `POST /vehiculos/{id_vehiculo}/comando` cuando el usuario lo habilite manualmente después de autenticar, seleccionar un vehículo autorizado, cargar el catálogo real, verificar API/WSS, confirmar dispositivo desconectado, calibrar y habilitar el control.

Codex no ejecutará comandos contra producción durante la implementación. No se enciende ni conecta hardware. No se modifica backend, firmware, AWS, RDS, Caddy, CORS, esquema de base de datos ni otros proyectos. No se implementa ni ejecuta `demo-remota/comando`, no se usa `device_token`, no se envían renovaciones de movimiento ni se hace `git push`.

El transporte remoto de comandos debe permanecer desactivado por defecto mediante `CONFIG.remoteCommandsEnabled: false`; la activación runtime debe exigir una acción explícita en la interfaz y no puede cambiar automáticamente desde simulación local. Las pruebas automatizadas usan únicamente transporte simulado y nunca escriben en producción.

## ES-05.3 — Inicio de sesión y conectividad automática

Se autoriza dentro de este workspace simplificar la entrada mediante autenticación obligatoria y comprobar automáticamente API, RDS, identidad, vehículos autorizados, catálogo real y WSS autenticado después del login. La interfaz puede copiar la URL WSS temporal del vehículo seleccionado usando únicamente el JWT de usuario vigente.

La simulación local continúa siendo la modalidad predeterminada después de iniciar sesión. La conexión automática de servicios no habilita movimientos ni cambia `CONFIG.remoteCommandsEnabled: false`; la modalidad `Prueba remota sin carrito` y la habilitación manual del control permanecen explícitas.

No se autoriza modificar backend, AWS, RDS, Caddy, CORS, firmware u otros proyectos; usar `device_token`; ejecutar comandos contra producción durante el desarrollo; ni hacer `git push`. Las pruebas automatizadas usan mocks y no conservan credenciales.

## ES-05.3.2 — Corrección local de disponibilidad WSS

Se autoriza corregir dentro de este workspace la condición frontend que bloqueaba la prueba remota por ausencia de mensajes WSS recientes aunque el socket autenticado permaneciera abierto. La corrección no habilita por sí misma el transporte remoto, no realiza llamadas contra producción, no usa `device_token`, no conecta hardware y no cambia backend, AWS, RDS, Caddy, CORS, firmware ni otros proyectos.

Continúan vigentes la autenticación, el vehículo seleccionado, el catálogo real, API/RDS, sensores reales, calibración, declaración de dispositivo apagado, bloqueo ante `device_connected`/`device_ready`, cierre WSS, DETENER prioritario, ausencia de rearme automático y `CONFIG.remoteCommandsEnabled: false` por defecto. La validación publicada y desde teléfono requiere confirmación del usuario.

## ES-05.3.3 — Deduplicación local de comandos

Se autoriza únicamente dentro de este workspace corregir la deduplicación frontend de solicitudes por transición de gesto validada, centralizar el despacho en `CommandController`, agregar pruebas con transportes simulados y actualizar documentación. Se permite un arnés local de navegador con respuestas artificialmente lentas para contar solicitudes.

Esta fase no autoriza login real por Codex, `POST /vehiculos/{id_vehiculo}/comando`, ejecución contra producción, uso de `device_token`, conexión de hardware, cambios en backend/AWS/RDS/Caddy/CORS/firmware, publicación ni `git push`. WSS permanece observador; sus eventos no generan REST. `CONFIG.remoteCommandsEnabled: false` sigue siendo el valor predeterminado y las pruebas no contienen credenciales.

La confirmación en teléfono, página publicada o Postman queda pendiente del usuario y no se sustituye por el arnés local.

## ES-05.3.4 — Estabilización local WSS y mapeo final de gestos

Se autoriza únicamente dentro de este workspace estabilizar el cliente WSS observador, agregar diagnósticos sanitizados de generación/estado/readyState/cierre/reconexión, corregir el mapeo vertical de pala y simplificar la detección local de sacudida a código 5. También se autoriza actualizar pruebas, interfaz y documentación con transportes simulados.

Esta fase no autoriza backend, AWS, RDS, Caddy, CORS, firmware, hardware, `device_token`, comandos contra producción, publicación ni `git push`. El transporte remoto sigue bloqueado por `CONFIG.remoteCommandsEnabled: false`, la habilitación remota continúa siendo explícita y los eventos WSS no generan REST. La confirmación real desde teléfono y cliente WSS externo queda pendiente del usuario.

## DT07.2 — Unificación de Motion con Vision y Voice

El usuario autoriza preparar y publicar el flujo unificado de Motion en este workspace: autenticación de usuario, catálogo real, WSS autenticado y publicación mediante `POST /vehiculos/{id_vehiculo}/comando` a través del transporte estándar. La conexión del ESP8266 es informativa; `entregado:false` puede ser una publicación aceptada y no se inventan `id_ejecucion`, ACK ni ejecución física.

La activación automática ocurre únicamente después de interacción explícita para sensores, lecturas válidas, calibración neutral y WSS vigente. Se conservan DETENER prioritario, neutral posterior a interrupciones, deduplicación, cancelación por pérdida de sensores/WSS, cambio de modalidad/vehículo/sesión y liberación de listeners. No se ejecutan comandos reales durante las pruebas automatizadas y no se modifican backend, AWS, RDS, Caddy, CORS, firmware, hardware, Vision, Voice ni Digital Twin. Se autoriza crear el tag y commit de Motion, actualizar la dependencia inmutable del host, hacer `git push` de ambos repositorios y publicar GitHub Pages; la validación física desde Android queda pendiente del usuario.
