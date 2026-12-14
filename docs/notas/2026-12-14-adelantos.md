# Adelantos de alquileres sin cobrar

Pedido de Mariano (14/12/2026). **No está mergeado: el arquitecto dijo CONSULTAR** porque cambia el modelo de la plata. Falta que Mariano conteste lo de abajo.

## Preguntas que esperan respuesta

1. **¿Lo adelantado y sin recuperar se descuenta de los honorarios que se pueden retirar?** Quedó hecho que **sí** (si no, la cuenta puede quedar corta de la plata de otros): lo pendiente de todas las cuentas de esa moneda se descuenta de lo retirable de cada una. Si la respuesta es no, se saca de `honorariosRetirables` (`domain/caja.js`).
2. **¿Alcanza con que "Deshacer pago" no deshaga solo los adelantos?** Hoy deshace el pago y los adelantos siguen en la liquidación emitida; para deshacerlos hay que anularla (la confirmación lo dice). Las reglas no permiten deshacer el pago y anular en un mismo paso, y no se hizo un camino de dos escrituras.
3. Los adelantos los carga **solo el administrador**. ¿Está bien?

## Cómo funciona

- Al emitir, "Agregar alquileres sin cobrar" lista los meses de Deudores de los contratos del propietario. Recibe lo mismo que si el inquilino pagara ahora (mismos honorarios, cargos y redondeo sobre el total).
- Cada adelanto es un movimiento de **monto 0** con origen `adelanto`: la parte del propietario sube y el titular `adelantos` ("Gastos absorbidos") queda en negativo. Cada peso sigue teniendo dueño. Se anota en el primer banco o billetera activo de esa moneda que todos ven; no sale plata de ahí.
- Cuando el inquilino paga ese mes, la parte del propietario va a `adelantos` hasta cubrirlo (los honorarios, como siempre). Cada cobro anota en el pago cuánto recuperó (`cobros[].adelanto`); deshacer el cobro lo deja otra vez pendiente. Pendiente / Recuperado no se guarda: se calcula.
- El empleado no ve el titular "Gastos absorbidos" ni la tabla (como los honorarios); las observaciones sí.
- Un cobro que devolvió un adelanto no se puede "Restaurar": se carga de nuevo.
- Se ve en Caja y bancos ("Gastos absorbidos por la inmobiliaria", solo administrador) y la observación "Adelantado al propietario el dd/mm (liquidación N°)" en Deudores, la ficha del propietario y la del inquilino. El recibo no cambia.
- Con algo ya recuperado, la liquidación no se puede anular: primero se deshace el cobro. Para eso, un mes pagado en parte que recuperó algo ahora muestra "Deshacer" en Cobranzas.

## Qué cambia en lo impreso

Solo en liquidaciones con adelantos. Sin adelantos queda igual (las referencias de impresión no cambian).

Antes (no existían):

```
Cobrado                         $ X
Honorarios                      $ Y
...
```

Después, con adelantos: un renglón por mes en su propiedad, "Adelanto – <inquilino> – <mes> (no cobrado) · honorarios ya descontados" con el importe neto, y al pie:

```
Cobrado                         $ X
Adelantos (alquileres no cobrados)   $ Z
Honorarios                      $ Y
...
```

Cobrado y Honorarios no incluyen lo adelantado. En la copia en Excel aparece la columna "Adelantos" cuando alguna liquidación los tiene.

## Límites

- La base no puede obligar a que un cobro devuelva lo adelantado (no puede buscar), como pasa con los honorarios; tampoco calcular los honorarios retirables, ni exigir que al anular una liquidación se anulen sus adelantos.
- Un cobro sin cuenta (fecha anterior a la de arranque) no recupera el adelanto.
- Si se emite el adelanto en el mismo momento en que otra persona cobra ese mes, pueden pagarse las dos cosas al propietario: revisar "Gastos absorbidos".

## Reglas de la base

Cambia `movimientos` (origen `adelanto`: solo administrador, monto 0, nace con su liquidación y se anula con ella; `adelantos` permitido en el reparto de un cobro). La regla de `pagos` no se toca. Probado el lote con tres adelantos.

## Pruebas

Nuevas: `tests/domain/adelantos.test.js`, `tests/rules/adelantos.test.js` y `tests/e2e/flujo-adelantos.mjs`.
