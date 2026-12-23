# Arreglos: el arreglo terminado y el pago al técnico, por separado

23/12/2026. Tipo: PLATA + REGLAS. Pedido de Mariano, que también pidió cambiar la regla 22 de `PROJECT_RULES.md`.

## Qué cambió

- Arreglos tiene cuatro pestañas: **Pendientes, En curso, Arreglados y A pagar** (esta con su cantidad).
- **Arreglado** es el trabajo terminado: pide la fecha y, si se saben, el técnico y el costo. No mueve plata ni necesita la fecha de arranque de la caja. Tiene Deshacer.
- **A pagar** junta los arreglados a los que falta pagarle al técnico, de cualquier mes, el más viejo primero: "Registrar pago", "Editar", "Volver a En curso" y, para el administrador, "Borrar" o, si alguna vez tuvo un pago, "Anular arreglo".
- Al **registrar el pago** sale el egreso con la fecha de pago y entra en la liquidación del dueño o en el alquiler del inquilino, como antes.
- **Anular pago** devuelve la plata a la cuenta y el arreglo a A pagar, en un solo lote. Conserva la descripción, la fecha del arreglo, el técnico y el costo, y se puede volver a pagar.
- **Anular arreglo** (solo el administrador, con motivo) cierra uno que tuvo un pago ya anulado: sale de A pagar y queda en Arreglados como anulado. No toca la caja.
- La ficha del propietario muestra los que están a pagar junto con los abiertos, sin restarlos del saldo. La copia de seguridad suma la columna "Fecha de pago".

## Modelo, sin migración

`etapa` sigue con sus tres valores. `Arreglado` sin `movimientoId` es a pagar; con `movimientoId`, pagado. Campo nuevo `fechaPago`; en los pagados antes de este cambio falta y vale `fechaArreglado`. Los anulados viejos se ven igual que antes. Campo nuevo `tuvoPago: true`: lo pone la anulación del pago y no se saca más. `anulado {por, en, motivo}` se escribe ahora solo con "Anular arreglo".

## Impacto (graphify affected)

- `domain/arreglos.js`: la pantalla Arreglos, la tarjeta de Inicio y la ficha del propietario.
- `domain/cargos.js` (`cargosDelMes`): Cobranzas, la ventana de cobro, Deudores, adelantos, caja, copia, Inicio, liquidaciones y resumen. Es lo más delicado: un arreglo del inquilino sin pagar le habría sumado deuda.
- `firestore.rules` no tiene nodo en el grafo: se revisó a mano.

Lugares que tomaban "Arreglado" como pagado y ahora miran `movimientoId`: cargos del inquilino, movimientos del mes en la ficha del propietario, copia, el estado que se muestra y el permiso para anular. Las liquidaciones, el saldo y el resumen del mes ya miraban los movimientos y no se tocaron. La tarjeta de Inicio y Carmencita siguen con Pendiente y En curso; Carmencita ya no ofrece los anulados para empezar una reparación (antes uno abierto nunca estaba anulado).

## Reglas

- `arreglos`: sin `movimientoId` se admiten las tres etapas (Arreglado exige `fechaArreglado`) y ninguna admite los campos del pago. El pago parte de Arreglado sin pagar y exige lo de antes más `fechaPago`, con su egreso en el mismo lote. Al anular solo se van `movimientoId`, `cuentaId`, `fechaPago` y `periodoCargo`, y el historial crece en un renglón firmado por quien anula; el egreso tiene que quedar anulado en el mismo lote y ese mes del inquilino no puede tener cobros. Pagado no se edita ni se borra.
- La anulación del pago deja la marca `tuvoPago` y ninguna otra escritura la puede poner en `true`, cambiar ni sacar. Con esa marca no se borra: el administrador solo puede agregarle `anulado`, con motivo y firma.
- Un arreglo con `anulado` no admite ningún cambio ni se borra, tampoco los viejos.
- `seAnulaConSuDocumento` acepta además que el arreglo que tenía ese movimiento lo suelte en el mismo lote. Solo para arreglos: un gasto no puede soltar el suyo (hay prueba).
- **Margen** (de 1000 expresiones), en el peor caso (empleado, caja chica, a cargo del inquilino), medido igual con las reglas de antes y con estas:

| Escritura | Antes | Ahora |
|---|---|---|
| Pagar, el movimiento (el más justo) | 340 | 340 |
| Pagar, el arreglo | 565 | 476 |
| Anular el pago, el movimiento | 604 | 588 |
| Anular el pago, el arreglo | 755 | 627 |

El mínimo no bajó; las otras tres gastan un poco más por los controles nuevos y quedan lejos del límite. `margen-arreglos.test.js` lo vigila con un piso de 320. El de `pagos` no cambió.

## Decisiones

- El historial suma los renglones "Pago al técnico" y "Pago anulado" (quién y qué día). No son etapas. La hora exacta y el motivo quedan en el `anulado` del movimiento.
- **El que alguna vez tuvo un pago no se borra nunca** (regla 12), lo controlan la app y la base: si no, quedaría un movimiento anulado sin su arreglo. Lo marcó el arquitecto y Mariano definió la marca y "Anular arreglo" (23/12).
- "Anular arreglo" aparece donde iría "Borrar", también en Pendientes y En curso si se lo volvió atrás. Uno anulado sin fecha de arreglado se ve en Arreglados en el mes en que se anuló. No tiene Deshacer, porque un anulado no cambia más.
- Los que nunca tuvieron un pago se borran como siempre, con Deshacer.
- El pago puede ser anterior al arreglo y al aviso (por ejemplo, si se pagó por adelantado).
- En Arreglados, los que faltan pagar muestran su estado pero no llevan botones: se manejan desde A pagar.
- "Volver a En curso" le saca la fecha de arreglado y tiene Deshacer.
- El freno por liquidación reutiliza `frenadoPorLiquidacion` de Gastos (solo se exportó): pregunta al abrir y otra vez al confirmar, y dice el número.

## Límites conocidos

- Al publicar, una ventana abierta con la versión anterior no puede pagar ni anular arreglos hasta recargar: la base lo rechaza entero (pendiente 91).
- El freno por liquidación vigente y que `fechaPago` sea la fecha del movimiento los controla la app, no la base (pendiente 92).
- Si el contrato termina entre el arreglo y el pago, ya no se le puede cargar al inquilino: la ventana pasa a "Propietario" y avisa que no hay contrato activo.
- Si se vuelve atrás esta versión con arreglos a pagar ya cargados, la versión anterior los muestra como arreglados y pagados, y no deja registrar su pago. No mueven plata ni le suman a ningún mes del inquilino (no tienen mes de cargo).

## Pruebas

Nuevas: marcar arreglado sin costo, pagar (propietario e inquilino), a pagar no suma cargo ni baja el saldo, uno viejo sin `fechaPago`, anular y volver a pagar; en reglas, pago sin egreso, soltar el movimiento sin anularlo, editar uno pagado, empleado con caja chica y mes con cobros; borrar uno con pago anulado, sacarle la marca, anularlo (administrador sí, empleado no) y cambiar uno anulado; `margen-arreglos.test.js`; y `flujo-arreglos` completo hasta la liquidación, con pagar, anular el pago y anular el arreglo.

Cambiadas, porque esperaban pagar al marcar "Arreglado" (ahora hacen los dos pasos y controlan lo mismo):

- Dominio: `arreglos` y `pagos-liquidacion` (además, "Pagado" pasa a "Liquidado" o "Cobrado al inquilino"), `anular` (el permiso mira quién pagó, no quién lo marcó arreglado) y `copia` (columna nueva).
- Reglas: `reglas.test.js`, bloque de arreglos y anulaciones: en vez de agregar `anulado` al arreglo, se sueltan los campos del pago junto con la anulación del egreso. `margen.js` acepta otra colección además de `pagos`.
- E2E: `flujo-arreglos`, `flujo-mes`, `flujo-pagos` y `flujo-resumen` (dos pasos y textos nuevos), `flujo-propietarios` (los a pagar en la ficha), `flujo-cortes` (pestañas y ventanas nuevas), `flujo-carmencita` (un anulado no se ofrece) y `semilla.mjs` (dos arreglos a pagar).

En Windows, `flujo-impresion` coincide en todo el HTML; las capturas de referencia son de Linux y las compara Actions.

## Arquitecto

Primera vuelta: CAMBIOS (se podía borrar uno con un pago anulado). Segunda, con la marca y "Anular arreglo": APROBADO, con el filtro de los anulados en Carmencita, que ya está incluido.

## /ponytail-debt

No shortcut debt. Clean ledger.
