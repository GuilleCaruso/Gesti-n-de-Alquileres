# Corregir el alquiler del mes al cargarlo a una cuenta corriente

26/12/2026. Tipo PLATA/IMPRESIÓN/REGLAS. No cambia `firestore.rules` ni el formato del recibo.

## El problema

Un mes cargado a una cuenta corriente con un importe equivocado y después anulado queda pendiente, pero su documento en `pagos` conserva el importe viejo, y `cobroDelMes` devuelve lo guardado. Aunque se corrigiera el contrato, "Cargar a su cuenta corriente" volvía a cargar el importe viejo y no dejaba cambiarlo. Confirmado con una prueba que fallaba.

## Cómo queda

- La ventana tiene "Alquiler del mes", con la misma validación y la misma aclaración que "Registrar cobro".
- Si el mes no tiene cobros y lo guardado difiere de lo que corresponde hoy según el contrato (con proporcionales y aumentos), propone lo del contrato y muestra los dos importes.
- Con cobros parciales el campo no aparece: se carga lo que falta.
- Antes de confirmar se ve el total con el que queda cobrado el mes y cuánto sube la deuda.
- El importe del mes cambia recién al confirmar. Cobranzas y Deudores siguen mostrando lo guardado.

## Qué se puede romper (graphify affected)

- `tandasRevertir` (Deshacer de Cobranzas y anular desde la cuenta): cambia solo si un cobro trae `importeAntes`.
- `cobrarModal`: la aclaración bajo "Alquiler" pasó a una función (`notaAlquiler`) que usan las dos ventanas, con el mismo texto.
- `saldoRecibo` (todos los recibos): redondea el saldo a centavos. Sumar importes con centavos dejaba un resto invisible, y un mes cancelado podía imprimirse como "pago a cuenta". El formato no cambia.
- `cobroDelMes` y `alquilerACobrar`: no se tocaron.

## Decisiones

- **Deshacer.** El cobro guarda `importeAntes` cuando el alquiler confirmado no es el que tenía el mes. Al deshacer, desde el aviso, desde su cuenta o desde Cobranzas, vuelve ese importe. Es un campo dentro de `pagos.cobros[]`: las reglas lo aceptan sin cambios y no suma expresiones.
- **Un mes que no estaba registrado** vuelve al alquiler que mostraba al abrir la ventana.
- **Si el mes o el contrato cambian** con la ventana abierta, no se carga: pide volver a abrirla.
- **Alquiler que ya está en la planilla importada:** la deuda que sube es $ 0, y así se muestra.
- **Un mes de solo reintegros** no tiene alquiler que corregir: el campo no aparece.
- **Expensas y servicios** siguen siendo los guardados en el mes, aunque el contrato haya cambiado: no era parte del pedido.

## Límites

- El recibo imprime pesos enteros, como en cualquier cobro: con centavos, lo impreso va redondeado y lo guardado es exacto.
- Las cargas hechas antes de este cambio no tienen `importeAntes`: al deshacerlas el mes queda con el importe con el que se cargó, y la ventana ya propone el del contrato.
- Un mes de solo reintegros que se cobró y se deshizo queda guardado con alquiler 0: la ventana propone el del contrato y avisa "estaba guardado con $ 0". Antes no dejaba cargarlo (pendiente 102).
- Desde "Registrar cobro" sigue como antes: el Deshacer de la fila no devuelve el importe cambiado a mano (pendiente 27).

## Pruebas

- Dominio: `alquiler-para-cargar.test.js` y un caso con centavos en `cobranzas.test.js`.
- E2E: `flujo-familia-alquiler` (importe equivocado, anular, corregir el contrato y volver a cargar; mes sin registrar; cobro parcial; las tres formas de deshacer). Revisa saldo, propietario, honorarios y recibo.
- No se cambió ninguna prueba vieja.

## Arquitecto

Pidió un arreglo: con centavos, un mes cobrado entero podía imprimirse como pago parcial (`saldoRecibo` y `pagadoYa`). Hecho, con su prueba. APROBADO.

## /ponytail-debt

Sin pendientes en el código.
