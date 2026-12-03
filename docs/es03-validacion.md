# ES-03 — Validación móvil y preparación WSS

## Alcance realizado

- La interfaz conserva el simulador local y añade tolerancia para pantallas estrechas: no hay desplazamiento horizontal y los controles táctiles tienen un área mínima.
- Las rutas son relativas y `.nojekyll` evita que GitHub Pages procese archivos estáticos como Jekyll.
- El cliente de sensores solicita permisos desde la acción del usuario, comprueba contexto seguro cuando está disponible, rechaza orientación atrasada, invalida ante cambio de pantalla y limpia listeners/estado al detenerse.
- El cliente WSS es observador, usa exclusivamente el JWT entregado por una sesión futura, filtra vehículo y eventos, evita reconectar en expiración de autenticación y no fabrica eventos ni ACK.
- El catálogo remoto conserva `id_comando` separado de `codigo` y filtra códigos 7 y 11 para transporte remoto.

## Límites de esta entrega

No se probó un teléfono real, GitHub Pages, CORS, API/RDS, login, WSS de producción, Postman contra producción, hardware ni movimiento físico. Las pruebas de red usan `fetch` y WebSocket falsos.

Una respuesta HTTP 201, `entregado`, un evento WSS o un ACK no se interpreta como movimiento físico. En ausencia de hardware, el backend puede registrar estado/historial en RDS; por eso el POST de comandos sigue bloqueado.

## Publicación manual

Repositorio propuesto: `https://github.com/Isaaias-cloud/Motion-Lab`.

Después de confirmar que el repositorio existe y que el destino es correcto, el propietario puede ejecutar desde este directorio:

```powershell
git remote add origin https://github.com/Isaaias-cloud/Motion-Lab.git
git push -u origin main
```

Luego debe activar GitHub Pages desde **Settings → Pages**, rama `main`, carpeta `/ (root)`. Estas instrucciones no fueron ejecutadas por Codex.

## Observador Postman/WebSocket

En una fase autorizada, el usuario obtiene su JWT mediante el flujo aprobado y lo pega solo en el cliente temporal. En Postman se crea una solicitud WebSocket a:

```text
wss://api-iot-26.duckdns.org/ws/vehiculo/1?token=<JWT_DE_SESION>
```

Se registra únicamente apertura, cierre, código de cierre, vehículo y tipo de evento. No se envían mensajes, comandos, renovaciones ni `device_token`. Un cierre 1006 se documenta como hecho observado, sin atribuirle causa sin evidencia del handshake/TLS/proxy.
