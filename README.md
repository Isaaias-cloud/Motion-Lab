# IoT Motion Lab

Aplicación web mobile-first para la Práctica 5.2 — Electrónica Sensorial para IoT. Interpreta orientación y aceleración de un teléfono, reconoce gestos de inclinación, rotación y sacudida, y ofrece un simulador de escritorio con los mismos motores puros.

## Estado de ES-02

La aplicación está implementada y funciona en modo local. Los sensores reales se solicitan únicamente desde una interacción explícita. El simulador es el modo predeterminado y nunca usa red.

El transporte REST/WSS real está preparado mediante adaptadores, pero bloqueado centralmente durante ES-02. No se realizan login real, conexiones WSS, comandos, escrituras de producción ni conexiones de hardware.

## Ejecución local

Requiere Node.js 20 o superior.

```powershell
npm test
npm run check
npm run serve
```

Abre `http://127.0.0.1:5500/`. Para sensores reales se requiere `localhost` o HTTPS; el navegador puede requerir permiso de movimiento y orientación.

## Flujo local

1. Usa el simulador o pulsa **Activar sensores** desde una interacción del usuario.
2. Mantén el teléfono neutral y pulsa **Calibrar neutral**.
3. Mantén pulsado **Mantener para habilitar**.
4. Mueve los controles del simulador o el teléfono.
5. Pulsa **DETENER** para cancelar y desarmar.

El simulador modifica alpha, beta, gamma y aceleración vertical; también ofrece sacudidas ascendentes/descendentes. Las muestras sintéticas se marcan como `SINTÉTICA` y los eventos como `SIMULADO`.

## Gestos

| Gesto | Código | Comando |
|---|---:|---|
| Neutral / conflicto | 0 | DETENER |
| Beta hacia adelante | 1 | AVANZAR |
| Gamma hacia izquierda | 2 | GIRAR_IZQUIERDA |
| Beta hacia atrás | 3 | RETROCEDER |
| Gamma hacia derecha | 4 | GIRAR_DERECHA |
| Botón | 5 | ACTIVAR_RUIDO |
| Botón | 6 | VELOCIDAD |
| Botón | 8 | LUZ |
| Alpha hacia izquierda | 9 | GIRAR_PALA_IZQUIERDA |
| Alpha hacia derecha | 10 | GIRAR_PALA_DERECHA |
| Sacudida vertical ascendente | 12 | MIRAR_ARRIBA |
| Sacudida vertical descendente | 13 | MIRAR_ABAJO |

El código 7 queda reservado. El código 11 no se envía remotamente; cualquier representación local debe conservar la etiqueta `SIMULADO`.

## Documentación

- [Arquitectura](docs/arquitectura.md)
- [Convenciones matemáticas](docs/matematicas.md)
- [Contratos REST](docs/contratos-api.md)
- [Contratos WSS](docs/contratos-wss.md)
- [Pruebas](docs/pruebas.md)
- [Guía de validación en teléfono](docs/guia-telefono.md)
- [Seguridad y autorizaciones](docs/seguridad.md)
- [Integración futura con CONTROL](docs/integracion-control.md)

Créditos: Isaaias Arrieta Prado · 2026.
