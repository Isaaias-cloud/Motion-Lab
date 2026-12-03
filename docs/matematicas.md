# Convenciones matemáticas

La lectura de orientación se representa como alpha, beta y gamma en grados. Se normalizan a `[0, 360)` y las diferencias angulares se calculan como:

```text
Δ(a,b) = ((a - b + 540) mod 360) - 180
```

La transformación de aceleración utiliza la convención `Rz(alpha) · Rx(beta) · Ry(gamma)`. Antes de aplicar la matriz se corrige el plano del dispositivo con el ángulo de `screen.orientation`. La componente `Y` del vector resultante representa la aceleración vertical mundial adoptada por este laboratorio.

Esta convención permite una interpretación determinista y evita asumir que el eje Z del teléfono es siempre vertical. Los signos de beta, gamma y alpha están centralizados en `OrientationEngine` y deben verificarse en un teléfono real.

Si cambia el ángulo de pantalla, la calibración se invalida para evitar un cambio de signo artificial. Si faltan orientación o aceleración válidas, la salida segura es neutral/DETENER.
