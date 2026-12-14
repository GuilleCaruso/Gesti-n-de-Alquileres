# Liquidaciones: redondeo del importe a pagar

Pedido de la oficina (14/12/2026). Toca plata e impresión: no se mergea sin la revisión de Mariano.

## Qué cambió

- En pesos, "A pagar" es el neto redondeado al múltiplo de $ 1.000 más cercano; la mitad exacta (500) va hacia arriba. No se redondean los US$ ni un neto en cero o negativo.
- La diferencia queda en el saldo del propietario (cobros − gastos − arreglos − pagos de liquidaciones) y entra en la liquidación siguiente como saldo anterior.
- Con redondeo, en el papel, la vista y la ventana "Emitir": **Neto a favor del propietario**, **Redondeo** ("+ $ 400" o "− $ 150") y **A pagar**. Sin redondeo (US$, múltiplo de 1.000, negativo) queda el renglón del neto solo, como antes. La lista de la ficha muestra "A pagar".
- El pago se hace por el importe redondeado; "Usar" completa ese importe.
- Las liquidaciones ya emitidas no cambian: no tienen los campos nuevos y se ven, se imprimen y se pagan como antes.

## Cómo se imprime (antes → ahora)

Con los datos de la referencia de impresión:

| Antes | Ahora |
|---|---|
| **Neto a favor del propietario · $ 463.150** | Neto a favor del propietario · $ 463.150 |
| | Redondeo · − $ 150 |
| | **A pagar · $ 463.000** |
| **Neto a favor del propietario · US$ 1.140** | **Neto a favor del propietario · US$ 1.140** (igual) |

Las demás referencias quedan idénticas.

## Decisiones

- Primero se pidió redondear a $ 5.000; el mismo día, antes de publicar, pasó a $ 1.000.
- `totales.<moneda>` guarda además `redondeo` y `aPagar`. `neto` sigue siendo el saldo. `firestore.rules` no cambia (no compara montos con el neto).
- El "saldo anterior" se compara contra el neto menos lo pagado, no contra lo redondeado: si no, el redondeo aparecería como "ajuste por operaciones anuladas".
- El control antes de pagar compara los movimientos con el neto y además revisa que "A pagar" sea su redondeo.
- Compensación entre cuentas: con una liquidación redondeada pagada entera, el propietario no queda en 0 sino en ± el redondeo. Se llevan a 0 las demás cuentas igual que antes y ese resto queda en una sola. Con pago parcial, o sin redondeo, no cambia nada.
- Un neto a favor de menos de $ 500 redondea a $ 0: no hay nada que pagar (la ventana "Emitir" lo dice), y sus arreglos **no** figuran "Pagado" hasta que se pague una liquidación posterior (regla 22).
- El aviso "más de lo que hay de este propietario en esa cuenta" no sale cuando el exceso es solo el redondeo.
- El Excel de la copia suma las columnas "Redondeo" y "A pagar" (A pagar − Pagado = Pendiente).

## Límites (en `docs/pendientes.md`)

- Después de redondear hacia arriba, Propietarios muestra un saldo negativo de unos pesos hasta la liquidación siguiente.
- En "Incluida en la N° X", el "falta" se muestra contra lo redondeado; lo que pasa a la siguiente es el neto menos lo pagado.

## Pruebas cambiadas

Nueva: `tests/domain/redondeo.test.js`.

Cambiadas porque esperaban montos sin redondear (o columnas de antes):

| Prueba | Antes → ahora |
|---|---|
| `liquidaciones.test.js` | los totales esperados suman `redondeo` y `aPagar` (54.999,85 → a pagar 55.000) |
| `compensacion.test.js` | "más de 8 cuentas": cobros de 10 → 10.000 (90 redondea a 0) |
| `copia.test.js` | dos columnas nuevas en la hoja Liquidaciones |
| `flujo-liquidacion.mjs` | segundo gasto 1.000 → 1.150 para que la segunda redondee (766.850 → 767.000); suma el caso de una emitida antes del cambio y el pago con "Usar" |
| `referencias/impresion/liquidacion.html` y `.png` | "Redondeo" y "A pagar" en pesos |
