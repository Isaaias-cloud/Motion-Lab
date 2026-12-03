# Integración futura con CONTROL

La integración futura debe reutilizar los contratos ya documentados:

1. Obtener JWT mediante el flujo autorizado.
2. Consultar `/auth/me` y `/me/vehiculos`.
3. Resolver el catálogo autorizado del vehículo.
4. Abrir WSS con JWT, nunca `device_token`.
5. Habilitar comandos solo después de revisar autorización, contrato, CORS, API, WSS y condiciones de seguridad.

El frontend no debe asumir que `id_comando` equivale a `codigo`. Tampoco debe interpretar `HTTP 201`, `entregado`, WSS o ACK como ejecución física.

La integración queda intencionalmente bloqueada en ES-02.
