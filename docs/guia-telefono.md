# Guía de validación en teléfono

Esta guía prepara ES-03 sin cambiar AWS, CORS, la API ni el firmware. ES-02 no ejecuta login, REST de comandos ni WSS real.

## Servidor local

En el equipo de desarrollo:

```powershell
npm run serve
```

Para el simulador de escritorio basta `http://127.0.0.1:5500/`. Para sensores reales, el navegador debe considerar el contexto seguro: `localhost` o una URL HTTPS.

## HTTPS en la red local

1. Conecta el teléfono y el equipo a la misma red privada.
2. Obtén la IP LAN del equipo (`ipconfig`) y decide un nombre/IP que el certificado cubra.
3. Levanta un servidor estático HTTPS local con un certificado de desarrollo confiable para ese teléfono (por ejemplo, `mkcert` instalado y aprobado localmente). No uses certificados ni secretos de producción.
4. Sirve la raíz de este proyecto y abre `https://<host-o-ip>:<puerto>/` en el teléfono.
5. Instala o acepta el certificado únicamente en el dispositivo de prueba siguiendo las políticas del sistema; si el navegador marca el certificado como inseguro, no continúes con la validación.
6. Pulsa **Activar sensores**, concede permisos, mantén el teléfono neutral, pulsa **Calibrar neutral** y después mantén **Mantener para habilitar**.
7. Registra navegador, sistema operativo, orientación de pantalla, permisos, calidad y antigüedad de muestras. No afirmar compatibilidad hasta repetir la prueba en Android e iOS reales.

La aplicación no transmite lecturas crudas. En ES-02 todos los comandos continúan siendo locales/simulados, aun cuando los sensores reales estén activos.

## Observación WSS futura

La observación de `wss://api-iot-26.duckdns.org/ws/vehiculo/{id}?token=JWT` requiere una fase autorizada, JWT válido y un cliente externo capaz de registrar handshake, cierre, vehículo y tipo de evento sin enviar comandos. Nunca usar `device_token`. Registrar el cierre 1006 como hecho observado, sin atribuirle causa hasta contar con logs de handshake/TLS/proxy/Upgrade. Esta observación no se ejecuta durante ES-02.
