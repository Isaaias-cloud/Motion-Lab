# Estado actual — ES-02

**Fecha:** 2026-12-03
**Fase:** ES-02 implementada localmente
**Modo:** simulación local; transporte remoto bloqueado
**Hardware:** no conectado
**Producción:** no utilizada

## Implementado

- Interfaz mobile-first con representación dinámica del teléfono.
- Simulador de alpha, beta, gamma y aceleración vertical.
- `DeviceOrientationEvent` y `DeviceMotionEvent` con permisos explícitos.
- Validación de muestras, antigüedad, pérdida de eventos y limpieza de listeners.
- Calibración neutral con estabilidad y cruce circular de alpha.
- Motores puros de orientación y sacudidas.
- Máquina de estados segura y habilitación mantenida.
- STOP local prioritario.
- Catálogo local explícitamente simulado.
- REST/WSS preparados pero bloqueados mediante adaptadores y API client.
- Pruebas unitarias e integración aisladas.

## Pendiente de ES-03

- Validación en teléfono Android/iOS real.
- Confirmación física de signos beta, gamma y alpha.
- Validación de permisos en navegadores reales.
- Medición de sensibilidad y frecuencia de eventos.
- Cualquier sesión REST/WSS autenticada requiere autorización posterior.

## No realizado

- Login real.
- WSS real.
- Comandos remotos.
- RDS, AWS, CORS, firmware o hardware.
- Git push o publicación.
