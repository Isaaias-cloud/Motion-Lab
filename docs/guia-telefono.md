# Guía de validación en teléfono

Esta guía prepara ES-03 sin cambiar AWS, CORS, la API ni el firmware. ES-03 no ejecuta login, REST de comandos ni WSS real.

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

La aplicación no transmite lecturas crudas. En ES-03 todos los comandos continúan siendo locales/simulados, aun cuando los sensores reales estén activos.

## GitHub Pages

La aplicación usa rutas relativas (`./assets/...`) y contiene `.nojekyll`, por lo que es compatible con el subdirectorio propuesto `/Motion-Lab/`.

1. Crea o confirma el repositorio `Isaaias-cloud/Motion-Lab` en GitHub; no se confirmó su existencia desde este entorno.
2. Copia el contenido de este workspace a la rama que GitHub Pages vaya a publicar.
3. En **Settings → Pages**, selecciona **Deploy from a branch**, la rama publicada y la carpeta `/ (root)`.
4. Espera el despliegue y abre `https://isaaias-cloud.github.io/Motion-Lab/`.
5. Verifica que la URL mantenga `https://`, que el favicon cargue y que no haya solicitudes a `localhost`.

No ejecutes `git push` ni cambies CORS desde esta fase.

## Checklist Android/iPhone

1. Abre la URL HTTPS desde Chrome en Android o Safari en iPhone.
2. Confirma que el origen sea HTTPS y pulsa **Activar sensores** mediante interacción directa.
3. Acepta los permisos de movimiento/orientación; si se deniegan, corrige permisos del sitio y vuelve a cargar.
4. Comprueba alpha, beta, gamma, aceleración X/Y/Z, representación del teléfono y etiqueta `REAL`.
5. Mantén el teléfono quieto y pulsa **Calibrar neutral**.
6. Comprueba neutral, beta adelante/atrás, gamma izquierda/derecha, alpha izquierda/derecha y las dos sacudidas.
7. Comprueba que cambiar la orientación de pantalla invalide la neutral, que perder foco/pestaña desarme y que el botón **DETENER** sea siempre accesible.
8. Confirma que los eventos locales indiquen `SIMULADO` y que no aparezcan POST de comandos ni credenciales en consola.

## Observación WSS futura

La observación de `wss://api-iot-26.duckdns.org/ws/vehiculo/{id}?token=JWT` requiere una fase autorizada, JWT válido y un cliente externo capaz de registrar handshake, cierre, vehículo y tipo de evento sin enviar comandos. Nunca usar `device_token`. Registrar el cierre 1006 como hecho observado, sin atribuirle causa hasta contar con logs de handshake/TLS/proxy/Upgrade. Esta observación no se ejecuta durante ES-03 sin autorización escrita y ventana de prueba.
