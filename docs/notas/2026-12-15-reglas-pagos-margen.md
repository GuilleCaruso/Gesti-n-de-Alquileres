# Regla de `pagos` más liviana

Pendiente 12 de `docs/pendientes.md`. Cambio de tipo PLATA/REGLAS: **no cambia qué se permite y qué se rechaza**, solo cuántas expresiones gasta la regla. No se tocó la app ni las reglas de otras colecciones.

## Margen (expresiones libres de las 1000, peor lote de cada caso)

Método: se agrega relleno a una copia en memoria de las reglas (al final de cada `allow create/update` de `pagos`) y se busca con búsqueda binaria el relleno más grande con el que el lote todavía entra. Está en `app/tests/rules/margen.js`; precisión de ±4. Mismo método antes y después.

| Lote | Antes | Después |
|---|---|---|
| 6 a 12 cobros con movimiento (empleado) | 50 | 123 |
| 6 a 12 cobros con movimiento (administrador) | 50 | 123 |
| 0 a 6 cobros con movimiento (empleado) | 58 | 131 |
| 6 a 12 cobros sin movimiento (administrador) | 69 | 143 |
| Un cobro normal (empleado y administrador) | 530 | 596 |
| Quitar 6 de 12 con movimiento (empleado y administrador) | 507 | 534 |
| Quitar 6 de 12 sin movimiento (administrador) | 619 | 647 |

El peor caso pasa de 50 a 123. No se llegó a 200 (ver abajo).

## Qué se simplificó (y cuánto liberó, en el peor lote)

1. `cobros` se lee una vez y `completa()` se arma una vez por escritura (antes dos): +27. Se pasan a `cambioValido` y `pagadoCuadra` (nueva función `mesValido`).
2. `agregados` y `distintos` trabajan sobre un tramo de 6 (`c[n:n+6]`) en vez de sumar `n + k` en cada posición, y la primera posición ya no pregunta si existe (siempre hay al menos una): +27. Los valores por defecto de `distintos` siguen siendo `n + k` (con 0..5 salían 12 más, pero cambiaba la respuesta en un caso raro de un `movimientoId` numérico; dos pruebas nuevas lo fijan).
3. Dentro de `pagos`, `activoLiviano()` en lugar de `activo()` en `create` y `update`: lee el perfil y pide `activo == true`. Es lo mismo en un permiso: sin sesión, sin perfil o sin el campo, la lectura falla y no se permite. `activo()` y las funciones comunes no se tocaron (las usan otras reglas): +19.

Probado y descartado (no liberó o empeoró): guardar `c.fecha` y `c.movimientoId` en `let` dentro de `cobroNuevo` (empeoró 16: un `let` solo conviene cuando lo que guarda es caro, como `completa`); pasar `nuevo()` ya leído (0).

## Por qué no se llega a 200

Lo que queda pesa por los controles, que se mantienen todos. En el lote de 6 a 12 cobros con movimiento: `conMovimiento` por cobro unas 53 expresiones × 6 = unas 318; `pagadoCuadra` unas 73 (suma de 12 posiciones); `distintos` unas 46; el resto, guardas, la fecha y el rol. Bajar más obligaría a sacar controles (por ejemplo, el `is string` de la fecha, que hoy el `matches` ya haría fallar igual) o a volver ilegible la regla; no se hizo.

## Pruebas

- Las pruebas de reglas que existían no se modificaron y pasan todas.
- Nuevas: `tests/rules/pagos-mal-formados.test.js` (99 casos de datos mal formados: `cobros` que no es lista, cobro sin `monto` o con `monto` de texto o negativo, `movimientoId` vacío o de otro tipo, `fecha` inválida, `pagado` que no es número, datos viejos mal cargados y quitar). Se escribieron y se fijaron contra la regla anterior; con la nueva dan igual.
- `tests/rules/margen-pagos.test.js`: mide el margen de los lotes de arriba y falla si el peor baja de 110 (el piso está un poco debajo de lo logrado). `MEDIR_REGLAS=ruta` mide otra versión; `MEDIR_SOLO=regex` elige casos.
- El emulador tarda unos 45 segundos en contestar con un error de aplicación cuando un cobro de la lista no es un mapa; la prueba corta a los 8 segundos y lo cuenta como rechazo.
