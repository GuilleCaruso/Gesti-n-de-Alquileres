# Cobro de la firma

29/12/2026. Tipo GRANDE, autorizado por Mariano para mergear con el arquitecto APROBADO y Actions en verde. Regla nueva: la 31.

## El ejemplo

Alquiler $ 400.000, honorarios 5%, 1 mes de depósito y 1,5 de honorarios de la firma:

| Concepto | Paga | Al propietario | A honorarios |
| --- | --- | --- | --- |
| Primer mes | 400.000 | 380.000 | 20.000 |
| Depósito | 400.000 | 400.000 | 0 |
| Honorarios de la firma | 600.000 | 0 | 600.000 |
| Total | 1.400.000 | 780.000 | 620.000 |

La liquidación muestra cobrado 400.000, depósito 400.000, honorarios -20.000 y neto 780.000, y se paga por ese importe.

## Cómo funciona

- Un cobro es un documento en `cobrosFirma`, con hasta dos cuentas. En el mismo lote nacen sus movimientos y, si incluye el primer mes, el cobro común de ese mes en `pagos`.
- Antes de guardar se relee del servidor. Si algo cambió desde que se abrió la ventana, no guarda y lo dice. El número del cobro es correlativo y la base no deja repetirlo: dos personas a la vez no cobran dos veces.
- Anular deshace todo junto. Si ya entró en una liquidación vigente, esa no cambia y la diferencia va a la próxima, como con un alquiler ya liquidado.

## Decisiones

- **Contrato de antes** (sin `honorariosFirma`): el depósito sigue siendo solo un dato. No figura como pendiente hasta que alguien cobra. En la ventana se escribe lo acordado, que queda guardado en el cobro y no cambia el contrato. Vale mientras quede algún cobro vigente, aunque se anule el que lo guardó.
- **Primer mes sin elegir:** se toma el mes de inicio, solo si se controla la deuda de ese mes o ya está registrado, y no más de 12 meses atrás.
- Desde la ventana no se cambian el alquiler ni las expensas: para eso está Cobranzas.
- Se cobra solo con contrato activo, caja configurada y fecha desde el arranque. No va a cuenta corriente.
- El primer mes no se lista en "Falta cobrar de la firma" de Cobranzas: ya está en su mes, y se vería dos veces.
- "Deshacer" en Cobranzas quita de a uno lo cobrado después. Al llegar a lo cobrado con la firma, ofrece anularla entera. Anular la firma pide deshacer antes los cobros posteriores de ese mes.
- Si el depósito o los honorarios suben después de cobrar, la diferencia queda pendiente. Si bajan, no queda nada negativo.
- Los honorarios de la firma los corrige en el contrato solo el administrador, como los mensuales.
- Entradas ya guardadas: no cambian; los campos nuevos quedan vacíos.
- Desde la ficha del dueño en Cuentas de la familia, deshacer un cobro de la firma avisa que se anula desde Cobranzas o la ficha del contrato.
- El recibo por WhatsApp sale con transferencia, igual que el del alquiler.

## De paso

El aviso de abajo (toast), aun cuando ya no se veía, tapaba en el celular el botón "Cobrar" de la ventana. Ya no recibe clics, salvo su "Deshacer".

## Límites

- **Redondeo:** el neto en pesos se redondea al $ 1.000 anterior y la diferencia pasa a honorarios, como siempre. Un depósito de $ 400.500 liquidado solo le deja $ 400.000 al propietario y $ 500 a honorarios. No se cambió porque es un cálculo actual.
- Pendientes 106, 107 y 108.
- Expresiones libres (de 1000) en el peor caso: `cobrosFirma` 240, `movimientos` 154, `pagos` 507. La regla de `/pagos` no se tocó y ningún piso bajó.
- **Volver atrás:** con la versión anterior los cobros de la firma no se ven ni se anulan, y no entran en su copia de seguridad. Hacer una copia antes.

## Pruebas

- Nuevas: `firma.test.js` (dominio y reglas), `margen-firma.test.js`, `flujo-firma` (administrador en computadora, empleado en celular).
- Referencias de impresión nuevas: `recibo-de-firma` y `liquidacion-con-deposito`. Las que había no cambiaron.
- Cambiadas: `flujo-entrada` (cierra la oferta de cobrar) y `flujo-impresion` (imprime las dos nuevas al final).
- `flujo-cargos` y `flujo-inicio` fallaban del 29 al 31 de cada mes por la fecha, no por este cambio: un contrato de ejemplo vencía el 28 y figuraba como deudor. Ahora vence el 31.
