# Pruebas

Ejecutar:

```powershell
npm test
npm run check
```

La suite utiliza Node.js `node:test` y adaptadores inyectados. Cubre geometría, calibración vertical/horizontal, máquina de modos, orientación contextual, conflictos, sacudidas verticales y horizontales, bloqueo temporal, catálogo, controlador, limpieza y contexto seguro de sensores, contrato REST aislado, matriz 3D CSS independiente, filtro WSS, expiración JWT, integración sintética y el flujo local completo sensor → calibración → modo → candidato → gesto confirmado → simulación. También verifica histéresis, neutral independiente, transición con STOP, ausencia de comandos heredados y conservación de alpha/beta/gamma.

Estas pruebas no equivalen a validación Android/iOS, login real, REST/WSS de producción, hardware, ACK físico ni ejecución de la excavadora.
