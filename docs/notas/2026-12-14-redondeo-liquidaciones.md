# Liquidaciones: redondeo del importe a pagar

Pedido de la oficina (14/12/2026). Toca plata e impresión: no se mergea sin la revisión de Mariano.

## Qué cambió

- En pesos, "A pagar" es el total redondeado al múltiplo de $ 5.000 más cercano; la mitad exacta (2.500) va hacia arriba. No se redondean los US$ ni un total en cero o negativo.
- La diferencia queda en el saldo del propietario (cobros − gastos − arreglos − pagos de liquidaciones) y entra en la liquidación siguiente como saldo anterior.
- En el papel, en la ventana "Emitir" y en la vista: **Total**, **Redondeo** y **A pagar**. La lista de la ficha muestra "A pagar".
- El pago se hace por el importe redondeado; "Usar" completa ese importe.
- Las liquidaciones ya emitidas no cambian: no tienen los campos nuevos y se ven, se imprimen y se pagan como antes.

## Cómo se imprime (antes → ahora)

Con los datos de la referencia de impresión:

| Antes | Ahora |
|---|---|
| Neto a favor del propietario · $ 463.150 | Total · $ 463.150 |
| | Redondeo · $ +1.850 |
| | **A pagar · $ 465.000** |
| Neto a favor del propietario · US$ 1.140 | Total · US$ 1.140 |
| | Redondeo · US$ 0 |
| | **A pagar · US$ 1.140** |

Las demás referencias quedan idénticas.

## Decisiones

- `totales.<moneda>` guarda además `redondeo` y `aPagar`. `neto` sigue siendo el total (el saldo). `firestore.rules` no cambia (no compara montos con el neto).
- En las nuevas, US$ también muestra los tres renglones, con redondeo 0, para que las dos monedas se lean igual.
- El "saldo anterior" se compara contra el total menos lo pagado, no contra lo redondeado: si no, el redondeo aparecería como "ajuste por operaciones anuladas".
- El control antes de pagar compara los movimientos con el total y además revisa que "A pagar" sea su redondeo.
- Compensación entre cuentas: con una liquidación redondeada pagada entera, el propietario no queda en 0 sino en ± el redondeo. Se llevan a 0 las demás cuentas igual que antes y ese resto queda en una sola. Con pago parcial, o sin redondeo, no cambia nada.
- Un total a favor de menos de $ 2.500 redondea a $ 0: no hay nada que pagar (la ventana "Emitir" lo dice), y sus arreglos **no** figuran "Pagado" hasta que se pague una liquidación posterior (regla 22).
- El aviso "más de lo que hay de este propietario en esa cuenta" no sale cuando el exceso es solo el redondeo.
- El Excel de la copia suma las columnas "Redondeo" y "A pagar" (A pagar − Pagado = Pendiente).

## Límites (en `docs/pendientes.md`)

- Después de redondear hacia arriba, Propietarios muestra un saldo negativo de unos pesos hasta la liquidación siguiente.
- En "Incluida en la N° X", el "falta" se muestra contra lo redondeado; lo que pasa a la siguiente es el total menos lo pagado.

## Pruebas cambiadas

Nueva: `tests/domain/redondeo.test.js`.

Cambiadas porque esperaban montos sin redondear (o columnas de antes):

| Prueba | Antes → ahora |
|---|---|
| `liquidaciones.test.js` | los totales esperados suman `redondeo` y `aPagar` (Ana: 756.000 → a pagar 755.000; 54.999,85 → 55.000) |
| `pagos-liquidacion.test.js` | el ejemplo pasa a totalizar 755.000 (cobro de caja chica 285.000 → 284.000), para pagar múltiplos de 5.000: segunda línea 273.000 → 272.000 |
| `compensacion.test.js` | "más de 8 cuentas": cobros de 10 → 10.000 (90 redondeaba a 0) |
| `copia.test.js` | dos columnas nuevas en la hoja Liquidaciones |
| `flujo-liquidacion.mjs` | papel con tres renglones (756.000 → 755.000; 767.000 → 765.000); nuevo caso de una emitida antes del cambio |
| `flujo-pagos.mjs` | liquidación dice 755.000; "Usar" en caja chica 273.000 → 272.000; saldo final de Ana 0 → $ 1.000 |
| `flujo-mes.mjs` | 623.000 → a pagar 625.000; paga con "Usar" 445.000 + 180.000; saldo final de Ana 0 → −2.000 (Billetera), compensación 12.000 → 10.000 |
| `referencias/impresion/liquidacion.html` y `.png` | los tres renglones |
