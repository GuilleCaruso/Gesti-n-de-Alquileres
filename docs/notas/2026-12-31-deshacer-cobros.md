# Deshacer cobros: siempre se puede y todo vuelve a como estaba (31/12/2026)

Pedido de Mariano: corregir lo que falla cuando alguien carga algo mal y lo quiere deshacer. Va en dos partes; esta es la primera (puntos 1 y 2). Autorizó publicar con el arquitecto aprobado y Actions en verde. No cambian reglas, permisos, cálculos ni lo impreso.

## Qué pasaba

- Un pago parcial común no mostraba "Deshacer" en ningún lado, y en la ficha del contrato no estaba nunca.
- Si al cobrar se había cambiado el alquiler, las expensas o los servicios, deshacer desde la fila dejaba el mes con el importe equivocado y el contrato con las expensas nuevas (pendiente 27).

## Qué hay ahora

- **"Deshacer" en todo mes con algún pago**, en Cobranzas y en los cobros de la ficha, también en contratos finalizados. En Deudores, el mes con pago parcial dice cuánto se pagó y lleva a su cobro.
- **Siempre una ventana antes**: inquilino, mes, y de cada pago su importe, fecha, cuenta y quién lo cargó. Con varios, "Solo el último pago" (marcado) o "Todos los pagos del mes". Dice cómo queda el mes y cuánto debe.
- **Quien no puede deshacerlo** ve por qué y quién puede, sin el botón de confirmar.
- **Cada cobro nuevo guarda lo que había antes**: `importeAntes` (ya existía para la cuenta corriente), `expensasAntes`, `serviciosAntes` y, si cambió el contrato, `contratoAntes` y `contratoDespues`. Al deshacer vuelve lo de los pagos que se quitan, no lo de los anteriores. El mes, los movimientos y el contrato se guardan juntos; con muchos pagos va en tandas, y cada una devuelve lo de los pagos que quita, así que un corte a mitad de camino no deja nada mal.
- **Si alguien cambió el contrato después**, no se pisa y se avisa.
- **Cobros de antes, sin ese dato**: si lo guardado no coincide con el contrato, la ventana muestra los dos importes y deja elegir, con el del contrato marcado.
- **Meses que ya quedaron mal**: un mes sin pagos con otro importe que el del contrato lleva un aviso en Cobranzas y Deudores, y el administrador tiene "Usar el importe del contrato", con confirmación y Deshacer.

## Los dos ejemplos (en `flujo-deshacer.mjs`)

- A: 400.000 con 5%, pagos de 150.000 y 100.000 en noviembre. Deshecho el último: Parcial, 150.000 pagados, debe 250.000; la caja baja 100.000, el propietario 95.000 y los honorarios 5.000. Deshecho el otro: debe 400.000 y la caja como al principio. Diciembre no cambia.
- B: 495.000 sin expensas, cobrado por error con 4.500.000 y 77.000. Antes quedaba debiendo 5.149.000; ahora, 990.000 entre los dos meses, y el contrato sin expensas.

## Decisiones

- El dato de antes se guarda siempre, aunque no haya cambiado nada: así se distingue un cobro nuevo de uno viejo.
- "Quién lo cargó" sale del movimiento de caja. Un cobro sin cuenta ahora lo guarda en el mismo cobro (`por`); en los viejos dice que no quedó anotado.
- Anular un alquiler desde la cuenta corriente de alguien de la familia abre la misma ventana. Si ese pago no es el último, se deshacen también los posteriores, y lo dice.
- Lo cobrado con la firma se sigue anulando entero; su confirmación ahora también dice inquilino, cuenta y quién lo cargó.
- La ficha sigue mostrando los últimos 12 meses (más los futuros ya pagados) y aclara que los anteriores están en Cobranzas.
- El aviso de importe distinto no aparece en un mes con pagos, ni en uno de solo reintegros en el que el alquiler no se controla.

## Qué se puede romper (graphify affected)

`services/cobros.js`: Cobranzas, cuentas de la familia, firma, Inicio y Caja. `cobranzas.js`: ficha de la propiedad, Deudores, contratos, propietarios.

## Pruebas

- Reglas: `margen-pagos.test.js` prueba los lotes que llevan además el contrato, como empleado y como administrador.
- Dominio: `deshacer-cobro.test.js`. E2E nueva: `flujo-deshacer.mjs` (administrador y empleado, computadora y celular).
- **Pruebas viejas que cambiaron a propósito**: antes de deshacer ahora hay una ventana, así que confirman `flujo-cobro`, `flujo-operacion`, `flujo-numero-operacion`, `flujo-cargos`, `flujo-arreglos`, `flujo-adelantos`, `flujo-familia-alquiler` y `flujo-firma`; donde había varios pagos eligen "Todos". Lo que antes era un aviso al empleado ahora está en la ventana. En `caja.test.js` salieron las dos funciones que ya no existen; el importe de antes se prueba en `deshacer-cobro.test.js`.

## Límites

- Una ventana abierta con la versión anterior sigue cobrando sin guardar lo de antes hasta que se recargue: esos cobros se tratan como los viejos.
- En un cobro viejo no se puede saber qué expensas tenía el contrato: si se cargaron por error, hay que corregirlas en Editar contrato.

- Las lecturas de las reglas están contadas a mano, no medidas: quitar 6 pagos de una vez y devolver además lo del contrato da 20, justo el tope. Si la base real lo rechazara, no cambia nada y se puede deshacer de a un pago.

## /ponytail-debt

Sin pendientes en el código (0 marcas).
