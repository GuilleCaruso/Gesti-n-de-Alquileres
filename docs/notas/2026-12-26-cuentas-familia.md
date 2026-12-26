# Cuentas de la familia y aprobación de pagos

Etapa 4 de 4 (26/12/2026). Tipo GRANDE.

## Plan

- `domain/familia.js`: tipos, renglones, saldo, pedidos, gastos fijos y alquileres a cuenta corriente. `domain/familia-importar.js`: la planilla de Excel.
- `ui/modulos/familia.js` y `familia-importar.js`: la pantalla "Cuentas de la familia" (menú Propietarios).
- Se reutiliza: los adelantos (movimiento de monto 0 en una cuenta de banco), "Nuevo gasto", el cobro y su Deshacer, "Servicios para pagar", el importador de Excel.

## Cómo queda anotado

- **Dueño:** el movimiento sale de la cuenta con titular `honorarios`.
- **Cuenta corriente:** titular nuevo `cc:<persona>`. En negativo, nos debe. En pantalla y en el Excel, "Cuenta corriente – Nombre".
- **Lo que paga desde su banco y los alquileres que van a su cuenta** no mueven plata nuestra: movimiento de monto 0 con el importe en `valor`, y el reparto suma 0. Queda en la primera cuenta de banco o billetera que ven todos, como los adelantos.
- **`familiaRenglones`**: lo que ve la persona en su cuenta. El renglón y su movimiento tienen el mismo id, nacen en el mismo lote y se anulan juntos: las reglas no aceptan uno sin el otro.
- **El saldo no se guarda**: se suma desde los renglones y lo importado.
- **`config/cuentasReservadas`**: nombre, moneda y si está activa cada cuenta solo del administrador. Es lo único que lee el empleado; se actualiza con cada cambio de cuenta y con cada alta.

## Qué se puede romper (graphify affected)

- `honorariosRetirables` (Caja y bancos) y `composicion` (Resumen total de la liquidación): cambian solo si hay movimientos de la familia.
- `registrarCobro`, `revertir` y `tandasRevertir` (Cobranzas, Deudores): suman el renglón a crear o anular.
- `guardarGastos` y `anularGastos` (Gastos, complejos, calculadora): lo mismo, solo con `pagadoPor`.
- `todoParaPagar` (Inicio, Carmencita, Servicios): suma los gastos fijos de la familia.
- `datosRecibo` y el recibo: cambian solo los cobros a cuenta corriente.
- `hojasCopia` y `hojasResumen`: columnas y hojas nuevas solo si hay algo de la familia.

## Decisiones

- **Honorarios retirables:** no más que lo que queda de honorarios sumando todas las cuentas de esa moneda, menos lo que nos deben las cuentas corrientes. Esa plata la puso la inmobiliaria y todavía no volvió.
- **"Honorarios del mes"** sigue siendo lo ganado: un gasto de un dueño no lo baja.
- **Pagó algo nuestro desde su banco:** baja su deuda y se descuenta de honorarios.
- **Fecha al aprobar:** viene la que puso el empleado y el administrador la puede cambiar por la del pago real. La del pedido queda guardada.
- **El pedido se aprueba o rechaza una sola vez.** Si dos aprueban a la vez, la base acepta el primero.
- **Lo ya aprobado** no lo anula el empleado, aunque lo haya pedido.
- **Alquiler que ya estaba en la planilla** ("en ese mes no se suma la deuda de nuevo: avisá y marcá solo el cobro"): vale el importe de la planilla. Se calcula al mostrar: si se deshace la importación o el cobro, el saldo se acomoda solo.
- **Cargar a su cuenta** cobra siempre lo que falta del mes.
- **Deshacer** un mes a cuenta corriente anula todo junto, de a 3 cobros por vez. Para volver a cobrarlo hay que cargarlo de nuevo.
- **La importación es un solo documento**, con un id que sale de su contenido: la misma planilla no entra dos veces, y se deshace entera. Con un solo error en la planilla no se importa nada.
- **Gasto fijo:** el pago deja una marca del mes en `serviciosNoVino` (`fam_<renglón>`), que no dice cuánto ni desde dónde. Un pedido la deja recién al aprobarse; mientras tanto dice "Pendiente de aprobar".
- **El tipo de cuenta** (Dueño o Cuenta corriente) no se cambia después del alta. La persona se desactiva, no se borra.
- Reglas del proyecto cambiadas: 14, 15 y 24.

## Límites

- Si un alquiler y la planilla tienen importes distintos, el saldo de la cuenta toma el de la planilla y la caja, el del alquiler.
- "Cobrado por mes" de Inicio cuenta también los alquileres a cuenta corriente: el mes figura cobrado, aunque no entró plata.
- Un técnico pagado desde su banco se carga como gasto "Otro" de la propiedad, no desde Arreglos.
- Un gasto de complejo no se puede pagar desde su banco: se carga uno por propiedad.
- Si paga deuda que vino de la planilla, esa plata queda en Caja como "Cuenta corriente – Nombre", no como honorarios para retirar: la caja no sabe de la planilla.
- El empleado no ve los gastos de un dueño que el administrador cargó desde una cuenta reservada.
- Para anotar lo que paga desde su banco tiene que haber una cuenta de banco o billetera activa en esa moneda, que no sea solo del administrador.
- La planilla admite hasta 2.000 renglones por vez y una moneda por archivo.

## Límites de Firestore

- `margen-pagos` no baja de su piso. Un cobro a cuenta corriente deja 604 expresiones libres (631 en el segundo caso).
- `margen-arreglos` 399 (piso 320).
- Medidos con las reglas de antes y con las nuevas, en la regla que más ajusta: emisión de un empleado con 24 adelantos, 387 antes y 391 ahora; pago de la liquidación más grande, 325 antes y 325 ahora. La medición tiene ±4: no bajan.
- Las 20 lecturas por lote están calculadas, no medidas: el emulador no las informa. Por eso los cobros a cuenta corriente se deshacen de a 3 y no de a 6.

## Arquitecto

Pidió dos arreglos: que la fecha escrita pase a "Nuevo gasto" cuando paga desde su banco, y que un gasto fijo no se ofrezca para pagar hasta tener leídos los pedidos. Hechos, con su prueba. APROBADO.

## Pruebas

- Dominio: `familia.test.js` (que cada cuenta cierre con sus titulares, propietarios sin cambios, pedidos, alquiler, planilla, retirables, resumen, copia) y `familia-importar.test.js`. `menu.test.js` suma la sección.
- Reglas: `familia.test.js` (administrador, empleado e inactivo; aprobar, leer lo reservado y saltearse el renglón por fuera de la app) y dos casos en `margen-pagos.test.js`.
- E2E: `flujo-familia` y `flujo-familia-importar`. `flujo-barra` suma la sección. `flujo-servicios` fallaba a veces en "un día fuera de 1 a 28": rellenaba el campo mientras se guardaba lo anterior. Ahora espera y escribe con el teclado. Con teclado, lo escrito se guarda aunque la pantalla se redibuje (comprobado aparte).

## /ponytail-debt

Sin pendientes en el código.
