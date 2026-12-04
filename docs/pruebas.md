# Pruebas

Ejecutar:

```powershell
npm test
npm run check
```

La suite utiliza Node.js `node:test` y adaptadores inyectados. Cubre geometría, diferencia circular, calibración estable/inválida, orientación, conflictos, sacudidas, bloqueo temporal, catálogo, controlador, limpieza y contexto seguro de sensores, contrato REST aislado, matriz 3D CSS independiente, filtro WSS, expiración JWT, integración sintética y el flujo local completo sensor → calibración → candidato → gesto confirmado → simulación. También verifica que un gesto se reconozca y muestre su motivo cuando el control está deshabilitado, que la habilitación explícita no requiere mantener pulsado el botón, que neutral conserve la sesión local y que la pérdida de sensores emita STOP seguro.

Estas pruebas no equivalen a validación Android/iOS, login real, REST/WSS de producción, hardware, ACK físico ni ejecución de la excavadora.
