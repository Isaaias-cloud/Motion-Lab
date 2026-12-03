# Convenciones matemáticas

La lectura de orientación se representa como alpha, beta y gamma en grados. Se normalizan a `[0, 360)` y las diferencias angulares se calculan como:

```text
Δ(a,b) = ((a - b + 540) mod 360) - 180
```

La transformación de aceleración utiliza la convención `Rz(alpha) · Rx(beta) · Ry(gamma)`. Antes de aplicar la matriz se corrige el plano del dispositivo con el ángulo de `screen.orientation`. La componente `Y` del vector resultante representa la aceleración vertical mundial adoptada por este laboratorio.

Esta convención permite una interpretación determinista y evita asumir que el eje Z del teléfono es siempre vertical. Los signos de beta, gamma y alpha están centralizados en `OrientationEngine` y deben verificarse en un teléfono real.

Si cambia el ángulo de pantalla, la calibración se invalida para evitar un cambio de signo artificial. Si faltan orientación o aceleración válidas, la salida segura es neutral/DETENER.

## Renderizado tridimensional

El renderizador no reutiliza la resta de ángulos relativos ni aplica escalas independientes. Para representar la medición absoluta utiliza:

```text
R_sensor = Rz(alpha) · Rx(beta) · Ry(gamma)
R_css = Rz(-screenAngle) · C · R_sensor · C⁻¹
```

`C = diag(1, -1, 1)` convierte x derecha, y arriba, z hacia fuera de la pantalla del sensor a x derecha, y abajo, z hacia el observador en CSS. CSS usa una convención izquierda frente a la convención derecha de Device Orientation, por lo que la conversión es una reflexión de base; al conjugar la matriz, `det(R_css)` sigue siendo 1. Los sentidos efectivos son `alpha−`, `beta−`, `gamma+`. La matriz row-major se transpone al serializar los 16 valores column-major que exige `matrix3d(...)`.

La compensación de `screenAngle` se aplica una sola vez en el renderizador. La calibración y los gestos continúan usando sus ángulos relativos independientes.
