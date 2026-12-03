# Seguridad y limitaciones

- Tokens solamente en memoria.
- No hay credenciales, secretos ni `device_token` en el repositorio.
- No se envían lecturas crudas al backend.
- Los mensajes remotos deberán renderizarse con `textContent`.
- El simulador nunca selecciona un transporte remoto.
- API, RDS y WSS no se muestran como disponibles sin comprobación.
- El código 7 está reservado.
- El código 11 queda bloqueado para transporte remoto.
- El botón DETENER cancela y desarma en local.
- No se reproducen comandos después de reconectar.

La seguridad del frontend no reemplaza la autorización del backend. La integración remota debe habilitarse únicamente en una fase posterior y autorizada.
