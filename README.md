# IoT Motion Lab

Aplicación web mobile-first para la Práctica 5.2 — Electrónica Sensorial para IoT. Interpreta orientación y aceleración de un teléfono, reconoce gestos de inclinación, rotación y sacudida, y ofrece un simulador de escritorio con los mismos motores puros.

## Estado de ES-05.3.4

La aplicación está preparada para validación móvil y visualización tridimensional de orientación absoluta, con beta/gamma corregidos respecto a CSS. La ejecución local sigue siendo el modo seguro. Los sensores reales se solicitan únicamente desde una interacción explícita y el simulador es el modo predeterminado. El reconocimiento de gestos se muestra aunque el control local esté deshabilitado; el despacho requiere una habilitación explícita por pulsación. ES-04.6 separa el control en modos VERTICAL y HORIZONTAL según la orientación relativa del teléfono.

La autenticación es obligatoria para entrar al panel principal. Después de un login válido, la aplicación comprueba automáticamente API, RDS, identidad, vehículos autorizados, catálogo y WSS. Los tokens permanecen en memoria y su renovación usa la expiración real entregada por el servidor. Simulación local continúa siendo el modo predeterminado y no escribe en RDS. Prueba remota sin carrito sigue requiriendo selección explícita y habilitación manual; no confirma movimiento físico.

ES-05.3.1 corrige la pérdida de contexto de `setTimeout` nativo en navegador durante la programación de renovación JWT. La autenticación y las comprobaciones simuladas fueron verificadas en Chrome; no se modificaron backend, contratos, motores de movimiento ni transporte real.

ES-05.3.2 corrige el bloqueo interno de la prueba remota cuando el WSS autenticado permanece abierto sin mensajes recientes por ausencia de hardware. La autorización usa el socket abierto, la sesión vigente y el vehículo seleccionado, mientras que el estado físico del dispositivo continúa siendo una barrera separada. Esta corrección fue verificada con un harness local en Chrome; aún requiere confirmación del usuario desde la página publicada y el teléfono.

ES-05.3.3 centraliza las solicitudes en `CommandController` y deduplica el despacho por transición de gesto validada. Neutral sostenido, eventos WSS y polling no generan tormentas de `DETENER`; solo se permite una solicitud de transporte en vuelo y el control remoto se deshabilita una sola vez ante un incidente. La corrección fue verificada con pruebas automatizadas y un arnés local en Chrome con respuesta REST lenta; aún requiere confirmación del usuario desde la página publicada y Postman.

ES-05.3.4 estabiliza el diagnóstico WSS sin confundir un evento `error` con una pérdida cuando el socket sigue `OPEN`, conserva generaciones para ignorar callbacks obsoletos y muestra diagnóstico compacto sin credenciales. En vertical, beta controla arriba/abajo y alpha/gamma controlan la pala; en horizontal se conservan los ejes aprobados. La sacudida es un único gesto de magnitud dinámica que solicita código 5, usa un pulso temporizado y exige neutral antes de aceptar orientación posterior.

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

## Inicio de sesión y conectividad automática

1. Al abrir la página, introduce tus credenciales y pulsa **Iniciar sesión**. No se incluyen credenciales en pruebas, archivos, bitácora ni almacenamiento persistente.
2. Tras autenticar, la aplicación ejecuta `GET /health`, `GET /health/db`, `GET /auth/me`, `GET /me/vehiculos` y carga automáticamente catálogo, estado e historial del vehículo seleccionado.
3. Si hay un solo vehículo se selecciona automáticamente; si hay varios, se selecciona el primero y puedes cambiarlo. El WSS se conecta automáticamente al vehículo vigente.
4. Los indicadores API, RDS y WSS muestran `Verificando` durante la comprobación, verde solo ante respuesta/conexión válida y rojo ante error, desconexión o falta de verificación. API y RDS se revisan cada 15 segundos sin acumular solicitudes.
5. El WSS usa `wss://api-iot-26.duckdns.org/ws/vehiculo/{id}?token=JWT`, solo con el access token vigente, y reconecta con espera progresiva sin reenviar movimientos. Un cierre `1006` se informa sin atribuir una causa única.
6. **Cerrar sesión** detiene el polling, desconecta WSS, descarta tokens y regresa a la pantalla de inicio de sesión.

La URL WSS autenticada se puede copiar desde **Copiar URL WSS autenticada**. Contiene una credencial temporal cuya vigencia depende de `expires_in`/la expiración entregada por el servidor; no se muestra ni almacena permanentemente.

## Prueba remota sin carrito

1. Mantén la excavadora apagada y desconectada durante toda la sesión.
2. Inicia sesión, verifica API/RDS, selecciona un vehículo autorizado y espera WSS conectado.
3. Activa sensores reales, calibra neutral y confirma la casilla de dispositivo apagado.
4. Cambia **Modalidad de operación** a **Prueba remota sin carrito** y pulsa **Habilitar control**.
5. Cada transición de gesto confirmada genera como máximo una solicitud REST serializada. Neutral sostenido no repite `DETENER`; la respuesta `HTTP 201` y el evento WSS `nuevo_movimiento` prueban registro/comunicación, no movimiento físico.
6. Observa en Postman el mismo WSS y comprueba `REGISTRADO SIN DISPOSITIVO` cuando `entregado:false`.
7. Pulsa **Cerrar prueba remota**. El sistema deshabilita gestos, registra DETENER, consulta el estado final y deja una advertencia si no puede confirmar el código 0.

Si llega `device_connected` o `device_ready`, el modo remoto se deshabilita, se cancela el control y no se rearma automáticamente. El frontend no puede garantizar aislamiento absoluto frente a una conexión concurrente del hardware.

Esta fase no confirma disponibilidad de producción ni movimiento físico. Una respuesta REST, un evento WSS o un ACK no equivale a ejecución del vehículo.

El simulador modifica alpha, beta, gamma y aceleración dinámica; también ofrece una sacudida sintética única. Las muestras sintéticas se marcan como `SINTÉTICA` y los eventos como `SIMULADO`.

## Gestos

| Modo | Gesto / condición | Código | Comando |
|---|---|---:|---|
| Cualquier modo | Neutral / conflicto | 0 | DETENER |
| VERTICAL | Beta positiva | 12 | MIRAR_ARRIBA |
| VERTICAL | Beta negativa | 13 | MIRAR_ABAJO |
| VERTICAL | Gamma negativa | 9 | GIRAR_PALA_IZQUIERDA |
| VERTICAL | Gamma positiva | 10 | GIRAR_PALA_DERECHA |
| VERTICAL | Alpha positiva | 9 | GIRAR_PALA_IZQUIERDA |
| VERTICAL | Alpha negativa | 10 | GIRAR_PALA_DERECHA |
| HORIZONTAL | Gamma > −25° | 1 | AVANZAR |
| HORIZONTAL | Gamma < −40° | 3 | RETROCEDER |
| HORIZONTAL | Beta negativa | 2 | GIRAR_IZQUIERDA |
| HORIZONTAL | Beta positiva | 4 | GIRAR_DERECHA |
| Cualquier modo | Botón | 5 | ACTIVAR_RUIDO |
| Cualquier modo | Botón | 6 | VELOCIDAD |
| Cualquier modo | Botón | 8 | LUZ |
| Cualquier modo | Sacudida de magnitud dinámica | 5 | ACTIVAR_RUIDO |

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
- [ES-05.3: inicio de sesión y conectividad automática](docs/es05.3-login-conectividad.md)
- [ES-05.3.1: corrección de Illegal invocation](docs/es05.3.1-illegal-invocation.md)
- [ES-05.3.2: disponibilidad WSS para prueba remota](docs/es05.3.2-wss-remoto.md)
- [ES-05.3.3: deduplicación de comandos por transición](docs/es05.3.3-deduplicacion-comandos.md)
- [ES-05.3.4: WSS y gestos finales](docs/es05.3.4-wss-gestos-finales.md)
- [Seguridad y autorizaciones](docs/seguridad.md)
- [Integración futura con CONTROL](docs/integracion-control.md)

Créditos: Isaaias Arrieta Prado · 2026.
