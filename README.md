# IoT Motion Lab

Aplicación web mobile-first para la Práctica 5.2 — Electrónica Sensorial para IoT. Interpreta orientación y aceleración de un teléfono, reconoce gestos de inclinación, rotación y sacudida, y ofrece un simulador de escritorio con los mismos motores puros.

## Estado de ES-05.2

La aplicación está preparada para validación móvil y visualización tridimensional de orientación absoluta, con beta/gamma corregidos respecto a CSS. La ejecución local sigue siendo el modo seguro. Los sensores reales se solicitan únicamente desde una interacción explícita y el simulador es el modo predeterminado. El reconocimiento de gestos se muestra aunque el control local esté deshabilitado; el despacho requiere una habilitación explícita por pulsación. ES-04.6 separa el control en modos VERTICAL y HORIZONTAL según la orientación relativa del teléfono.

La integración HTTPS/WSS y REST está preparada en dos modalidades explícitas. Simulación local es el modo predeterminado y no escribe en RDS. Prueba remota sin carrito requiere autenticación, catálogo real, API/WSS disponibles, sensores reales calibrados, dispositivo declarado apagado y habilitación manual. Registra comandos y DETENER mediante REST, pero no confirma movimiento físico. No se implementan renovaciones, `demo-remota`, `device_token` ni control de hardware.

## Ejecución local

Requiere Node.js 20 o superior.

```powershell
npm test
npm run check
npm run serve
```

Abre `http://127.0.0.1:5500/`. Para sensores reales se requiere `localhost` o HTTPS; en GitHub Pages la URL debe servirse bajo HTTPS. El navegador puede requerir permiso de movimiento y orientación.

## Flujo local

1. Usa el simulador o pulsa **Activar sensores** desde una interacción del usuario.
2. Mantén el teléfono neutral y pulsa **Calibrar neutral**.
3. Pulsa **Habilitar control** una vez; no es necesario mantenerlo presionado.
4. Mueve los controles del simulador o el teléfono.
5. Pulsa **DETENER** para cancelar, o **Deshabilitar control** para salir del control local.

## Diagnóstico remoto opcional

1. Pulsa **Verificar API/RDS** para solicitar únicamente `GET /health` y `GET /health/db`.
2. Escribe tus credenciales en el formulario y pulsa **Iniciar sesión**. No se incluyen credenciales en pruebas, archivos, bitácora ni almacenamiento persistente.
3. La sesión consulta `/auth/me`, `/me/vehiculos`, catálogo, estado e historial; los tokens permanecen solo en memoria.
4. El WSS observador usa `wss://api-iot-26.duckdns.org/ws/vehiculo/{id}?token=JWT`, filtra el vehículo y reconecta cierres recuperables. Un cierre `1006` se informa sin atribuir una causa única.
5. **Cerrar sesión** desconecta WSS, descarta tokens y vuelve al catálogo simulado.

## Prueba remota sin carrito

1. Mantén la excavadora apagada y desconectada durante toda la sesión.
2. Inicia sesión, verifica API/RDS, selecciona un vehículo autorizado y espera WSS conectado.
3. Activa sensores reales, calibra neutral y confirma la casilla de dispositivo apagado.
4. Cambia **Modalidad de operación** a **Prueba remota sin carrito** y pulsa **Habilitar control**.
5. Cada gesto confirmado genera como máximo una solicitud REST serializada. La respuesta `HTTP 201` y el evento WSS `nuevo_movimiento` prueban registro/comunicación, no movimiento físico.
6. Observa en Postman el mismo WSS y comprueba `REGISTRADO SIN DISPOSITIVO` cuando `entregado:false`.
7. Pulsa **Cerrar prueba remota**. El sistema deshabilita gestos, registra DETENER, consulta el estado final y deja una advertencia si no puede confirmar el código 0.

Si llega `device_connected` o `device_ready`, el modo remoto se deshabilita, se cancela el control y no se rearma automáticamente. El frontend no puede garantizar aislamiento absoluto frente a una conexión concurrente del hardware.

Esta fase no confirma disponibilidad de producción ni movimiento físico. Una respuesta REST, un evento WSS o un ACK no equivale a ejecución del vehículo.

El simulador modifica alpha, beta, gamma y aceleración vertical; también ofrece sacudidas ascendentes/descendentes. Las muestras sintéticas se marcan como `SINTÉTICA` y los eventos como `SIMULADO`.

## Gestos

| Modo | Gesto / condición | Código | Comando |
|---|---|---:|---|
| Cualquier modo | Neutral / conflicto | 0 | DETENER |
| VERTICAL | Beta positiva | 12 | MIRAR_ARRIBA |
| VERTICAL | Beta negativa | 13 | MIRAR_ABAJO |
| VERTICAL | Gamma negativa | 2 | GIRAR_IZQUIERDA |
| VERTICAL | Gamma positiva | 4 | GIRAR_DERECHA |
| VERTICAL | Alpha positiva | 9 | GIRAR_PALA_IZQUIERDA |
| VERTICAL | Alpha negativa | 10 | GIRAR_PALA_DERECHA |
| HORIZONTAL | Gamma > −25° | 1 | AVANZAR |
| HORIZONTAL | Gamma < −40° | 3 | RETROCEDER |
| HORIZONTAL | Beta negativa | 2 | GIRAR_IZQUIERDA |
| HORIZONTAL | Beta positiva | 4 | GIRAR_DERECHA |
| Cualquier modo | Botón | 5 | ACTIVAR_RUIDO |
| Cualquier modo | Botón | 6 | VELOCIDAD |
| Cualquier modo | Botón | 8 | LUZ |
| Cualquier modo | Sacudida vertical ascendente | 12 | MIRAR_ARRIBA |
| Cualquier modo | Sacudida vertical descendente | 13 | MIRAR_ABAJO |

El código 7 queda reservado. El código 11 no se envía remotamente; cualquier representación local debe conservar la etiqueta `SIMULADO`.

## Documentación

- [Arquitectura](docs/arquitectura.md)
- [Convenciones matemáticas](docs/matematicas.md)
- [Contratos REST](docs/contratos-api.md)
- [Contratos WSS](docs/contratos-wss.md)
- [Pruebas](docs/pruebas.md)
- [Guía de validación en teléfono](docs/guia-telefono.md)
- [ES-03: GitHub Pages, móvil y observación WSS](docs/es03-validacion.md)
- [ES-04.1: orientación 3D y feedback visual](docs/es04.1-orientacion.md)
- [ES-04.2: corrección de beta y gamma](docs/es04.2-orientacion.md)
- [ES-04.3: diagnóstico y habilitación local de gestos](docs/es04.3-gestos.md)
- [ES-04.4: direcciones y sacudidas](docs/es04.4-direcciones-sacudidas.md)
- [ES-04.5: sacudidas verticales y controles auxiliares](docs/es04.5-sacudidas-verticales.md)
- [ES-04.6: modos de orientación](docs/es04.6-modos-orientacion.md)
- [ES-05.1: diagnóstico AWS, autenticación y WSS](docs/es05.1-aws-wss.md)
- [ES-05.2: integración final REST/WSS sin dispositivo](docs/es05.2-integracion-final.md)
- [Seguridad y autorizaciones](docs/seguridad.md)
- [Integración futura con CONTROL](docs/integracion-control.md)

Créditos: Isaaias Arrieta Prado · 2026.
