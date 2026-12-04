# Contratos WSS

Ruta futura: `wss://api-iot-26.duckdns.org/ws/vehiculo/{id}?token=JWT`.

El cliente de navegador debe usar JWT, nunca `device_token`. Los eventos conocidos incluyen `estado_actual`, `nuevo_movimiento`, `device_connected`, `device_disconnected`, `device_ready`, `estado_ack`, `telemetria_dispositivo`, `error`, `auto_stop`, `demo_stop`, `demo_remota_comando` y `renovacion_autorizacion`.

Un evento WSS indica publicación o entrega de transporte, no ejecución física. Los ACK físicos no se fabrican y no se simulan como reales.

`WsClient.connect()` queda bloqueado hasta una acción diagnóstica explícita y una sesión JWT válida. El cierre 1006 se registra como cierre anormal sin diagnóstico concluyente; para atribuirlo se requieren observaciones de handshake, TLS, proxy, `Upgrade` y logs del servidor en una fase autorizada.
