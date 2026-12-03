# IoT Motion Lab — continuidad

- Este workspace es independiente de CONTROL, `python-apis` e `IoT_Vision_Lab`.
- El transporte real permanece bloqueado mientras `CONFIG.remoteCommandsEnabled` sea `false`.
- No introducir `device_token`, secretos, credenciales ni llamadas reales en pruebas.
- Los motores de sensores, geometría, orientación y sacudidas deben permanecer puros y sin DOM/red.
- La simulación usa `SimulationAdapter` y debe conservar las marcas `simulated: true` y `origen: "SIMULADO"`.
- No confundir `id_comando` con `codigo`.
- No presentar HTTP 201, `entregado`, WSS o ACK como movimiento físico.
- Antes de cualquier cambio remoto, actualizar `AUTORIZACIONES.md` y solicitar una fase autorizada.
