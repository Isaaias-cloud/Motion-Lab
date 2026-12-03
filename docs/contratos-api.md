# Contratos REST

Base documentada desde el backend local revisado en ES-01:

- API: `https://api-iot-26.duckdns.org`
- Salud: `GET /health`
- RDS: `GET /health/db`
- Login: `POST /auth/login`
- Refresh: `POST /auth/refresh`
- Perfil: `GET /auth/me`
- Vehículos: `GET /me/vehiculos`
- Catálogo: `GET /comandos/vehiculo/{id}`
- Comando: `POST /vehiculos/{id}/comando`
- Estado: `GET /estado/vehiculo/{id}`
- Historial: `GET /vehiculos/{id}/historial`

El cuerpo de comando requiere `id_comando`, `conectado` y `origen`; `id_ejecucion` solo pertenece a una renovación emitida por el servidor. El frontend nunca genera ese identificador.

El POST de comando puede modificar estado e historial aunque no haya hardware. Por eso `ApiClient.sendCommand` y `RemoteCommandAdapter` rechazan escrituras durante ES-03; el contrato queda cubierto únicamente con mocks.

Las respuestas simuladas se marcan con `simulated: true`, `origen: "SIMULADO"` y no se presentan como producción.
