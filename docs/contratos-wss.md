# Contratos WSS

Ruta futura: `wss://api-iot-26.duckdns.org/ws/vehiculo/{id}?token=JWT`.

El cliente de navegador debe usar JWT, nunca `device_token`. Los eventos conocidos incluyen `estado_actual`, `nuevo_movimiento`, `device_connected`, `device_disconnected`, `device_ready`, `estado_ack`, `telemetria_dispositivo`, `error`, `auto_stop` y `demo_stop`.

Un evento WSS indica publicación o entrega de transporte, no ejecución física. Los ACK físicos no se fabrican y no se simulan como reales.

Durante ES-03 `WsClient.connect()` queda bloqueado por defecto. El cierre 1006 permanece sin diagnóstico concluyente; se requiere observar handshake, TLS, proxy, `Upgrade` y logs en una fase autorizada.
