# Historial del alquiler en contratos finalizados

Ventana nueva, de solo lectura. No cambia plata guardada, `firestore.rules`, impresión ni el modelo de datos, y no guarda copia del resumen.

## Cómo funciona

- Botón "Historial del alquiler" en la ficha del contrato finalizado, en Contratos → Finalizados y en "Contratos finalizados" de la propiedad.
- Al tocarlo se piden al servidor los cobros, gastos, arreglos y boletas de ese contrato (`historialDeContrato`, con `porContratos`). Entrar en las pantallas no lee nada nuevo. Si una de las cuatro lecturas falla no se muestra nada: avisa y ofrece Reintentar.
- El cálculo es una función pura, `domain/historial-alquiler.js`. Lo pagado y los cargos salen de `conCargos`; la deuda, de `deudas` (la de Deudores); los totales por moneda, de `totalGastos`.

## Impacto (graphify affected)

`porContratos` lo usa solo `historiasContratosDelServidor` (editar contrato e importar) y no cambió. `deudas`, `cobrosDelMes` y `cargosDelMes` los usan muchas pantallas: se llaman tal cual.

## Decisiones

- **Meses pagados:** los que están completos por montos, con sus cargos. A término o con atraso, según el cobro que completó el mes. Si a un cobro del mes le falta la fecha, o al mes el vencimiento, es "sin dato".
- **Sin pagar:** los meses que cuenta Deudores; se aclara cuántos están pagados en parte. Sin la fecha en que se finalizó, "sin dato": Deudores tampoco lo calcula.
- **Meses que sacó "Corregir deuda":** en su propio renglón, ni pagados ni impagos.
- **Meses sin ningún cobro registrado:** los que tienen datos de la app alrededor y la app no cuenta como deuda (por ejemplo, el último, si no había vencido al finalizar).
- **Datos desde:** el primero entre "Controlar deuda desde" y el primer cobro, gasto o arreglo. Los años anteriores no aparecen en la tabla.
- **Primer alquiler:** es seguro solo si el contrato se cargó en su mes de inicio o antes. Si no, dice "Primer alquiler conocido" y desde cuándo está cargado.
- **Aumentos:** los que llegaron a regir antes de irse. Las renovaciones son las que quedaron en `historial` ("Renovaciones registradas").
- **Duración:** meses cumplidos, contando el primer día y el último, hasta la fecha en que se finalizó en la app.
- **Por año:** lo cobrado va en el año del mes de alquiler (como Cobranzas) y suma los pagos en parte; gastos y arreglos, en el año en que se pagaron. Lo que está a cargo del inquilino va en su columna, aclarando que ya está dentro de lo que se le cobra.
- **Regla 14:** el empleado ve cantidades, fechas, el alquiler y el depósito (ya lo ve en la ficha). No ve la deuda en plata, las boletas en plata ni los totales por año.
- Sin links adentro: es una ventana.

## Límites conocidos

- La fecha de finalización es la del día en que se tocó "Finalizar contrato": si se hizo tarde, la duración y la salida anticipada salen de esa fecha.
- Las renovaciones anteriores a que la app las anotara no se cuentan.

## Pruebas

- Dominio: `historial-alquiler.test.js` (nueva).
- E2E: `flujo-historial` (nueva: tres lugares, administrador y empleado, celular claro y oscuro, error y Reintentar) y `flujo-cortes` (los tres lugares y la ventana, con textos largos).
- Prueba cambiada: `flujo-cortes` abre "ficha de persona" desde la ficha del propietario. Era el primer link de la ficha de la propiedad, que ahora lleva a otro lado; se mide la misma persona que antes.

## /ponytail-debt

No shortcut debt. Clean ledger.
