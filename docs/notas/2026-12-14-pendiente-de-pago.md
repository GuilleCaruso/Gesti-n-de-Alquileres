# Liquidaciones: ver sin emitir, pendiente de pago, aviso en Inicio y pestañas en Propietarios

Pedido de Mariano (14/12/2026). Autorizó mergearlo sin prueba manual (excepción a la regla 29 para este PR). No se migra ni reescribe nada guardado, y `firestore.rules` no cambia.

## Qué cambió

- **Ver sin emitir** (ficha del propietario): muestra la liquidación como saldría ahora, con lo que hay que pagar. No guarda nada y no se imprime; desde ahí se puede emitir (con la ventana de siempre).
- Una emitida a la que todavía se le debe algo dice **"Emitida, pendiente de pago"**. Lo guardado sigue siendo `Emitida`.
- **Al ver una liquidación** (también la recién emitida) están a mano Registrar pago, Deshacer pago y Anular, para quien ya podía hacerlo. Las confirmaciones nombran la acción y el propietario.
- **Aviso en Inicio** (solo administrador): una línea por liquidación que todavía se debe, también las viejas: "Sí, registrar pago" abre la ventana de pago; "Todavía no" deja el aviso.
- **Pestañas en Propietarios:** Todos (como antes), Liquidados este mes, A liquidar y Falta pagar. La pestaña y el mes van en la dirección.

Lo impreso no cambia.

## Decisiones

- El aviso incluye las **pagadas en parte** ("falta pagarle $ X"): todavía se deben. Las "Incluida en la N° X" no avisan: se paga la posterior, que ya avisa. Una sin nada que pagar (redondea a $ 0 o en contra) tampoco.
- **Liquidados:** una fila por propietario, con la última del mes. Además de los tres estados pedidos puede decir "Emitida, sin importe a pagar" o "Incluida en la N° X".
- **A liquidar:** cobros, gastos o arreglos con fecha del mes que no están en una liquidación vigente. El saldo no cuenta.
- **Falta pagar:** lo de Deudores, filtrado por el mes. Como allí, el mes actual no incluye lo que todavía no venció.
- El número de cada pestaña respeta la búsqueda. El mes se elige solo en las pestañas por mes.
- El administrador lee las liquidaciones al entrar en Inicio y las conserva, como los movimientos.

## Pruebas

Nuevas: `tests/domain/pendiente-pago.test.js` y `tests/e2e/flujo-pendiente-pago.mjs`. `flujo-cortes` suma las pestañas, Inicio con el aviso y la ventana "Ver sin emitir". Las demás no cambian.
