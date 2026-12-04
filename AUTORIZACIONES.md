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

- REST de escritura real: bloqueado por `CONFIG.remoteCommandsEnabled: false`.
- Diagnóstico, login, catálogo y observación WSS: permitidos únicamente por acción explícita del usuario y con tokens en memoria.
- REST de comandos y renovaciones: bloqueados por `CONFIG.remoteCommandsEnabled: false`.
- `demo-remota`: no implementado.
- RDS/AWS/CORS/firmware/hardware: sin cambios.
- GitHub remoto y publicación: no ejecutados.

La barrera de escritura está codificada en `CONFIG.remoteCommandsEnabled`, `ApiClient`, `RemoteCommandAdapter` y `WsClient`; el acceso diagnóstico requiere además una sesión iniciada por el usuario.

Una fase posterior autorizada debe actualizar este archivo antes de habilitar cualquier llamada real y debe definir usuario de prueba, ventana, vehículo, endpoints permitidos, evidencia y criterio de reversión.
