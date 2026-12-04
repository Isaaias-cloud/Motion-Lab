# Pruebas

Ejecutar:

```powershell
npm test
npm run check
```

La suite utiliza Node.js `node:test` y adaptadores inyectados. Cubre geometría, diferencia circular, calibración estable/inválida, orientación, conflictos, sacudidas verticales y horizontales, bloqueo temporal, catálogo, controlador, limpieza y contexto seguro de sensores, contrato REST aislado, matriz 3D CSS independiente, filtro WSS, expiración JWT, integración sintética y el flujo local completo sensor → calibración → candidato → gesto confirmado → simulación. También verifica direcciones beta/alpha, gamma sin regresión, alternancia horizontal, ruido, ambigüedad, bloqueo, DETENER prioritario y pérdida de sensores.

Estas pruebas no equivalen a validación Android/iOS, login real, REST/WSS de producción, hardware, ACK físico ni ejecución de la excavadora.
