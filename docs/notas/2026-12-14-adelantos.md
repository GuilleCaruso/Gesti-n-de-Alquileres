# Adelantos de alquileres sin cobrar

Pedido de Mariano (14/12/2026). El arquitecto dijo CONSULTAR la primera vez, porque cambia el modelo de la plata. Mariano contestó lo mismo día.

## Las respuestas de Mariano

1. "Honorarios: sí. Lo adelantado y no recuperado se descuenta de lo que la inmobiliaria puede retirar. Dejalo como está."
2. "Deshacer pago: alcanza así. Los adelantos quedan en la liquidación, que vuelve a "pendiente de pago" con su aviso en Inicio; para sacarlos se anula."
3. "Quién adelanta: el administrador Y los empleados. Cuando un empleado agrega un adelanto, se crea una tarea de Carmencita para el administrador."

Sobre la 2: "Deshacer pago" deja la liquidación **"Emitida, pendiente de pago"**, vuelve el aviso "¿Se le pagó?" de Inicio y los adelantos siguen adentro. Para sacarlos hay que **anularla** (la confirmación lo dice).

## Cómo funciona

- Lo pueden hacer el administrador y los empleados; pagar y anular, solo el administrador. Hasta 24 meses por liquidación (es lo que las pruebas aseguran que entra en un lote).
- Al emitir, "Agregar alquileres sin cobrar" lista los meses de Deudores de los contratos del propietario. Recibe lo mismo que si el inquilino pagara ahora (mismos honorarios, cargos y redondeo sobre el total).
- Cada adelanto es un movimiento de **monto 0** con origen `adelanto`: la parte del propietario sube y el titular `adelantos` ("Gastos absorbidos") queda en negativo. Cada peso sigue teniendo dueño. Se anota en el primer banco o billetera activo de esa moneda que todos ven; no sale plata de ahí.
- Cuando el inquilino paga ese mes, la parte del propietario va a `adelantos` hasta cubrirlo (los honorarios, como siempre). Cada cobro anota en el pago cuánto recuperó (`cobros[].adelanto`); deshacer el cobro lo deja otra vez pendiente. Pendiente / Recuperado no se guarda: se calcula.
- **Cuando adelanta un empleado**, en el mismo lote nace una tarea de Carmencita para el administrador: "<empleado> adelantó $ X a <propietario> (<inquilino>, <mes>)", con "Ver liquidación →" y una sola acción, "Visto" (no se reprograma ni se deriva). Es **una por liquidación** (id `adel_<N°>`): con varios meses van todos en la misma línea, con el total. Una por mes no entraba: un lote admite pocas lecturas de la base. Si hay varios administradores, le llega al primero por nombre; si no hay ninguno activo, el empleado no puede adelantar y no se guarda nada. Sin la tarea, la base rechaza el adelanto de un empleado.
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

- Si la liquidación se anula, la tarea queda hasta que se marque "Visto".
- La base no verifica el monto de un adelanto ni el texto de la tarea: los calcula la app.
- La base no puede obligar a que un cobro devuelva lo adelantado (no puede buscar), como pasa con los honorarios; tampoco calcular los honorarios retirables, ni exigir que al anular una liquidación se anulen sus adelantos.
- Un cobro sin cuenta (fecha anterior a la de arranque) no recupera el adelanto.
- Si se emite el adelanto en el mismo momento en que otra persona cobra ese mes, pueden pagarse las dos cosas al propietario: revisar "Gastos absorbidos".

## Reglas de la base

- `movimientos`: origen `adelanto` (monto 0, nace con su liquidación y se anula con ella; si lo carga un empleado, exige la tarea en el mismo lote; el empleado no lo anula); `adelantos` permitido en el reparto de un cobro.
- `caruCasos`: el aviso de un adelanto no tiene flujo; solo nace junto con su liquidación.
- `caruTareas`: un id `adel_…` solo sirve para ese aviso, y le llega a un administrador activo.
- La regla de `pagos` no se toca.

**Margen del límite de 1000 expresiones** (medido agregando relleno a una copia de las reglas hasta que el lote deja de entrar):

| Lote | Antes | Después |
|---|---|---|
| Emisión de un empleado con 24 meses y su tarea | no existía | 398 libres |
| 12 cobros en dos tandas | 48 libres | 48 libres |
| Pago de liquidación más grande | 319 libres | 319 libres |
| Carmencita, lotes más grandes | 735 libres | 735 libres |

Las 48 de los cobros ya estaban en `main` (medido con sus reglas y pruebas): este cambio no las mueve, y ningún margen baja. El arquitecto aprobó el merge con ese criterio.

## Pruebas

Nuevas: `tests/domain/adelantos.test.js`, `tests/rules/adelantos.test.js` y `tests/e2e/flujo-adelantos.mjs`.
