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

## Bloqueos vigentes

- REST de escritura real: bloqueado por `CONFIG.remoteCommandsEnabled: false`.
- Diagnóstico, login y catálogo remotos: bloqueados por `CONFIG.remoteDiagnosticsEnabled: false`.
- WSS observador real: bloqueado por la configuración de observación desactivada.
- `demo-remota`: no implementado.
- RDS/AWS/CORS/firmware/hardware: sin cambios.
- GitHub remoto y publicación: no ejecutados.

La barrera está codificada en `CONFIG.remoteCommandsEnabled`, `CONFIG.remoteDiagnosticsEnabled`, `ApiClient`, `RemoteCommandAdapter` y `WsClient`.

Una fase posterior autorizada debe actualizar este archivo antes de habilitar cualquier llamada real y debe definir usuario de prueba, ventana, vehículo, endpoints permitidos, evidencia y criterio de reversión.
