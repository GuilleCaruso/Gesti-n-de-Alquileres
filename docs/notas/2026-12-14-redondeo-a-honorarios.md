# Liquidaciones: el redondeo va a honorarios y no se muestra; "Resumen total"

Decidido por Mariano y Guillermo (14/12/2026). Cambia el pedido anterior ([redondeo](2026-12-14-redondeo-liquidaciones.md)). Toca plata e impresión: no se mergea solo.

## Qué cambió

- Se fueron los renglones "Redondeo" y "A pagar": queda un solo renglón final, **Neto a favor del propietario**, ya redondeado (múltiplo de $ 1.000 más cercano, 500 exacto hacia arriba; solo pesos).
- La diferencia pasa a **honorarios**, sin nombrarla: suben si se redondea para abajo, bajan si se redondea para arriba. Se suma a la línea de honorarios del contrato que más honorarios deja en esa liquidación.
- Con un neto a favor de menos de $ 1.000 no se paga nada: $ 0 y todo va a honorarios. Cero o negativo no se redondea.
- Después de pagar el neto, el saldo del propietario queda en 0.
- Al final del papel (pantalla, "Ver sin emitir" e impreso), **Resumen total**: alquileres cobrados, expensas y servicios, reintegros, adelantos, honorarios, gastos, arreglos, saldo anterior y neto. Pesos y dólares por separado; solo los renglones que tienen algo.

## Cómo se registra la plata

Al **emitir**, en el mismo lote que la liquidación: un movimiento `red-<N°>` de monto 0, origen `ajusteHonorarios`, con reparto propietario −d y honorarios +d (d = lo que sobra; negativo si falta). Va en `liquidacion.movimientos`. El saldo de la cuenta no cambia; cambia de quién es la plata. Por eso Caja y bancos, "Retirar honorarios", "Honorarios del mes" y el saldo del propietario dan bien sin cuentas aparte.

- **Por qué al emitir y no al pagar:** con menos de $ 1.000 no hay pago; el neto sigue siendo igual al saldo; y una emitida sin pagar no se ajusta dos veces (la siguiente redondea solo lo nuevo).
- **Deshacer:** "Anular" lo anula junto con la liquidación. "Deshacer pago" lo deja: es de la liquidación, y el neto que se debe sigue siendo el mismo.
- **Cuenta:** en pesos y que vean todos; donde más tiene el propietario (si cede él) o donde más honorarios hay (si ceden los honorarios).

## Las ya emitidas

No se tocan ni se migran. Las de antes del redondeo y las que salieron con "Redondeo / A pagar" se ven, se imprimen y se pagan como se firmaron, sin Resumen total. Las redondeadas dejaron unos pesos a favor o en contra en el saldo del propietario: van a aparecer como **Saldo anterior** en la próxima, y esa ya redondea hacia honorarios.

## Cómo se imprime (antes → ahora)

Con los datos de la referencia de impresión:

| Antes | Ahora |
|---|---|
| Honorarios · $ -25.350 (línea y total) | Honorarios · $ -25.500 |
| Neto a favor del propietario · $ 463.150 | **Neto a favor del propietario · $ 463.000** |
| Redondeo · − $ 150 | (no está) |
| **A pagar · $ 463.000** | (no está) |
| | **Resumen total**, en pesos: Alquileres cobrados $ 450.000 · Expensas y servicios $ 57.000 · Honorarios $ -25.500 · Gastos $ -18.500 · Neto $ 463.000 |
| | En dólares: Alquileres cobrados US$ 1.200 · Honorarios US$ -60 · Neto US$ 1.140 |

Las demás referencias quedan idénticas.

## Decisiones

- La tabla de totales de cada moneda queda como estaba y el Resumen total se suma al final: con una sola moneda, los números se ven dos veces.
- El renglón "Reintegros" (lo que el inquilino devuelve por gastos y arreglos) no estaba en la lista pedida; sin él el resumen no suma.
- Expensas y servicios de un cobro parcial: en proporción a lo que tenía el mes, en pesos enteros. Un cobro cuyo mes no está entre los leídos cuenta entero como alquiler.
- Las liquidaciones guardan `alquileres`, `expensas` y `reintegros` en sus totales: así la reimpresión no cambia aunque después cambie el cobro. Ya no guardan `redondeo` ni `aPagar`.
- Con menos de $ 1.000 la liquidación queda "Emitida" sin nada que pagar, cuenta como saldada y sus arreglos figuran "Pagado".
- En Caja y bancos el movimiento se lee "Ajuste de honorarios" (al empleado, "Ajuste").
- La lista de la ficha y el aviso de "Ver sin emitir" siguen diciendo "A pagar": no son renglones del papel.
- `firestore.rules`: origen nuevo en `movimientos` (`ajusteValido`); `pagos` no se toca. Margen de expresiones medido con relleno en la regla de movimientos: 48 antes y 48 después.

## Límites (en `docs/pendientes.md`)

- Si los honorarios de la cuenta elegida no alcanzan para un redondeo hacia arriba, quedan en negativo ahí (hasta $ 500).
- Sin línea de honorarios, o con menos honorarios que la diferencia, "Honorarios" sale con el signo al revés.
- La base no puede verificar que el ajuste sea el redondeo: lo limita a menos de $ 1.000, uno por liquidación nueva.

## Pruebas cambiadas

Nueva: `tests/rules/ajuste.test.js`. `tests/domain/redondeo.test.js` se reescribió con el comportamiento nuevo; conserva los casos de las emitidas con redondeo.

| Prueba | Antes → ahora |
|---|---|
| `liquidaciones.test.js` | totales sin `redondeo`/`aPagar` y con `alquileres`/`expensas`/`reintegros`; 54.999,85 pasa a neto 55.000 con su movimiento de ajuste; se le pasan las cuentas |
| `adelantos.test.js` | "sin adelantos": el cobro de 10 pasa a 10.000 (10 ahora redondea a 0 y pide una cuenta) |
| `flujo-liquidacion.mjs` | la segunda muestra $ 767.000 con $ 150 a favor en honorarios y al pagarla el saldo queda en 0; suma Resumen total, "Ver sin emitir", deshacer pago y anular |
| `flujo-pendiente-pago.mjs` | la vista previa de Beto muestra el neto redondeado |
| `referencias/impresion/liquidacion.html` y `.png` | ver arriba |
