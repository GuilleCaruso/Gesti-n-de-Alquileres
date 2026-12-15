# Liquidaciones: el redondeo va a honorarios y no se muestra; "Resumen total"

Decidido por Mariano y Guillermo (14/12/2026). Cambia el pedido anterior ([redondeo](2026-12-14-redondeo-liquidaciones.md)). Toca plata e impresión: no se mergea solo.

## Qué cambió

- Se fueron los renglones "Redondeo" y "A pagar": queda un solo renglón final, **Neto a favor del propietario**, ya redondeado.
- **Siempre para abajo**, a favor de la inmobiliaria: múltiplo de $ 1.000 anterior (579.225 → 579.000; 579.600 → 579.000), solo en pesos. La diferencia (hasta $ 999,99) va a **honorarios**, sin nombrarla, en la línea del contrato que más honorarios deja. Los honorarios nunca bajan por el redondeo.
- Con un neto a favor de menos de $ 1.000 no se paga nada: $ 0 y todo va a honorarios. Cero o negativo no se redondea.
- Después de pagar el neto, el saldo del propietario queda en 0.
- **Resumen total** al final del papel (pantalla, "Ver sin emitir" e impreso): solo en la moneda que tiene **más de un alquiler (contrato)** en esa liquidación; si ninguna tiene más de uno, no aparece. Alquileres cobrados, expensas y servicios, reintegros, adelantos, honorarios, gastos, arreglos, saldo anterior y neto; solo los renglones que tienen algo.

## Cómo se registra la plata

Al **emitir**, en el mismo lote que la liquidación: un movimiento `red-<N°>` de monto 0, origen `ajusteHonorarios`, con reparto propietario −d y honorarios +d (d = lo que sobra). Va en `liquidacion.movimientos`. El saldo de la cuenta no cambia; cambia de quién es la plata. Por eso Caja y bancos, "Retirar honorarios", "Honorarios del mes" y el saldo del propietario dan bien sin cuentas aparte.

- **Por qué al emitir y no al pagar:** con menos de $ 1.000 no hay pago; el neto sigue siendo igual al saldo; y una emitida sin pagar no se ajusta dos veces (la siguiente redondea solo lo nuevo).
- **Deshacer:** "Anular" lo anula junto con la liquidación. "Deshacer pago" lo deja: es de la liquidación, y el neto que se debe sigue siendo el mismo. La confirmación de "Anular" lo avisa.
- **Cuenta:** en pesos y que vean todos; donde más tiene el propietario.

## Las ya emitidas

No se tocan ni se migran. Las de antes del redondeo y las que salieron con "Redondeo / A pagar" se ven, se imprimen y se pagan como se firmaron, sin Resumen total. Las redondeadas dejaron unos pesos a favor o en contra en el saldo del propietario: van a aparecer como **Saldo anterior** en la próxima, y esa ya redondea para abajo. Para ellas el control de antes de pagar sigue usando "al más cercano" (así se emitieron).

## Cómo se imprime (antes → ahora)

Con los datos de la referencia `liquidacion` (contra `main`):

| Antes | Ahora |
|---|---|
| Honorarios · $ -25.350 (línea y total) | Honorarios · $ -25.500 |
| Neto a favor del propietario · $ 463.150 | **Neto a favor del propietario · $ 463.000** |
| Redondeo · − $ 150 | (no está) |
| **A pagar · $ 463.000** | (no está) |
| "Gasto – Luz – Las Lilas 640, PB A" bajo "Propiedad sin datos" | "Gasto – Luz" dentro de Las Lilas 640 |

No tiene Resumen total: hay un solo alquiler en pesos y uno en dólares. La referencia nueva `liquidacion-dos-alquileres` (dos contratos en pesos) lo muestra: Alquileres cobrados $ 1.450.000 · Expensas y servicios $ 185.000 · Honorarios $ -82.000 · Neto $ 1.553.000.

**"Propiedad sin datos" era la semilla de la prueba, no la app:** el movimiento del gasto no tenía `propertyId` (desde el 13/12, cuando se creó la referencia). La app lo guarda en cada gasto y arreglo desde que existen (05/12). Se corrigieron `mov05` y `mov06` de `tests/e2e/semilla.mjs`; no cambió ninguna otra referencia.

## Decisiones

- Los totales de cada moneda quedan como estaban y el Resumen total se suma al final.
- Un "alquiler" es un contrato cuyo alquiler cobra ese propietario en la liquidación (cobro o adelanto). Varios meses de un contrato cuentan uno; el reintegro que le toca de un alquiler ajeno no cuenta. Se guarda al emitir (`totales.<moneda>.variosAlquileres`), así la reimpresión no cambia.
- El subtítulo "En pesos" o "En dólares" aparece cuando la liquidación tiene las dos monedas.
- El renglón "Reintegros" (lo que el inquilino devuelve por gastos y arreglos) no estaba en la lista pedida; sin él el resumen no suma.
- Expensas y servicios de un cobro parcial: en proporción a lo que tenía el mes, en pesos enteros. Un cobro cuyo mes no está entre los leídos cuenta entero como alquiler.
- Las liquidaciones guardan `alquileres`, `expensas` y `reintegros` en sus totales: así la reimpresión no cambia aunque después cambie el cobro. Ya no guardan `redondeo` ni `aPagar`.
- Con menos de $ 1.000 la liquidación queda "Emitida" sin nada que pagar, cuenta como saldada y sus arreglos figuran "Pagado".
- En Caja y bancos el movimiento se lee "Ajuste de honorarios" (al empleado, "Ajuste").
- La lista de la ficha y el aviso de "Ver sin emitir" siguen diciendo "A pagar": no son renglones del papel.
- `firestore.rules`: origen nuevo en `movimientos` (`ajusteValido`: solo del propietario a honorarios, menos de $ 1.000); `pagos` no se toca. Margen de expresiones medido con relleno en la regla de movimientos: 48 antes y 48 después.

## Límites (en `docs/pendientes.md`)

- Sin ningún cobro con honorarios, la diferencia se ve en "Honorarios" del total pero en ninguna línea de propiedad.
- La base no puede verificar que el ajuste sea el redondeo: lo limita a menos de $ 1.000, del propietario a honorarios y uno por liquidación nueva.

## Pruebas cambiadas

Nuevas: `tests/rules/ajuste.test.js` y la referencia `liquidacion-dos-alquileres`. `tests/domain/redondeo.test.js` se reescribió con el comportamiento nuevo; conserva los casos de las emitidas con redondeo.

| Prueba | Antes → ahora |
|---|---|
| `liquidaciones.test.js` | totales sin `redondeo`/`aPagar` y con `alquileres`/`expensas`/`reintegros` (y `variosAlquileres`); 54.999,85 pasa a neto 54.000 con su movimiento de ajuste; se le pasan las cuentas |
| `adelantos.test.js` | "sin adelantos": el cobro de 10 pasa a 10.000 (10 ahora redondea a 0 y pide una cuenta) |
| `flujo-liquidacion.mjs` | la segunda muestra $ 766.000 con $ 850 más de honorarios y al pagarla el saldo queda en 0; suma Resumen total (solo pesos), "Ver sin emitir", deshacer pago y anular |
| `flujo-pendiente-pago.mjs` | la vista previa de Beto muestra el neto redondeado |
| `flujo-impresion.mjs`, `semilla.mjs` | suma la hoja de dos alquileres; el gasto de la semilla tiene propiedad |
| `referencias/impresion/liquidacion.html` y `.png` | ver arriba |
