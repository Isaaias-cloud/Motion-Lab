# Autorizaciones

## ES-02 autorizada

Autorizado escribir únicamente dentro de `IoT_Motion_Lab`, crear commits locales, ejecutar pruebas aisladas y preparar la aplicación para GitHub Pages.

## Bloqueos vigentes

- REST de escritura real: bloqueado.
- Login real: bloqueado.
- WSS real: bloqueado.
- `demo-remota`: no implementado.
- RDS/AWS/CORS/firmware/hardware: sin cambios.
- GitHub remoto y publicación: no ejecutados.

La barrera está codificada en `CONFIG.remoteCommandsEnabled`, `ApiClient.sendCommand`, `RemoteCommandAdapter` y `WsClient`.
