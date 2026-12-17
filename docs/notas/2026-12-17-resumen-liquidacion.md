# Resumen de liquidaciones emitidas antes de pagar

**Fecha:** 17/12/2026  
**Tipo de cambio:** PLATA / IMPRESIÓN / REGLAS (solo lectura: no cambia cálculos, datos guardados, `firestore.rules` ni la impresión).

## Qué cambió
- **`app/src/domain/resumen-liquidacion.js`** (nuevo): función pura `resumenLiquidacion(l, d, { hoy, listaDeudas })` y `estadoDatosResumen(d, l)` para contar por contrato qué alquileres se pagan en una liquidación emitida, cuáles quedaron afuera y por qué, sin sumar pesos con dólares y con los mismos importes del papel.
- **`app/src/domain/liquidaciones.js`**: se exportaron `duenoDelAlquiler` y `columnas` sin cambiar su comportamiento.
- **`app/src/ui/inicio.js`**: en `#avisoSinPagar` (solo administrador) se sumó debajo de cada fila la línea corta de resumen y el botón "Ver resumen", reutilizando `listaDeudas` calculada una sola vez por dibujo. Se amplió la altura máxima de la lista para ver 5 o 6 filas enteras también en celular.
- **`app/src/ui/modulos/liquidaciones.js`**:
  - Nuevo modal "Ver resumen" (`data-accion="resumen-liquidacion"`, solo administrador) con propietario, N°, fecha, importe a pagar o pendiente, un renglón por contrato (primero los que necesitan explicación, con ícono y texto), conceptos del pie (honorarios, gastos, arreglos, saldo anterior solo si tienen importe) y botones "Cerrar", "Ver liquidación completa" y "Registrar pago".
  - En la ventana "Pagar liquidación" (`pagar`), la misma línea corta debajo de `#pgPendiente`, sin botón.
- **`app/src/ui/styles.css`**: estilos responsivos con variables de `tema.css` para la lista de `#avisoSinPagar` y el modal de resumen (claro, oscuro y celular).

## Decisiones tomadas
- **Cobros sin `contractId`**: si existe un cobro antiguo sin `contractId`, se agrupa por `propertyId` o `id` del movimiento para que siga contando como alquiler pagado sin mezclar cobros distintos.
- **Orden en el modal**: primero contratos en la liquidación que necesitan explicación (adelanto, cobro parcial, deuda de otros meses o cobro anulado), luego los que quedaron afuera, y al final los cobrados normales; dentro de cada grupo, orden alfabético por dirección.
- **Año en nombres de meses**: cuando un mes adeudado es del mismo año que `hoy` se muestra solo el mes en minúsculas ("noviembre"); si es de otro año, agrega el año ("diciembre 2025").
- **Período de referencia para contratos que quedaron afuera**: `mesRef` es el menor entre el último período incluido en la liquidación y el mes de `l.fecha`, así un pago anticipado del mes siguiente no deja como sin cobro a otros contratos ya liquidados este mes. En el paso 3 también se contemplan adelantos de `mesRef` o posteriores en otra liquidación vigente aunque ya estén recuperados total o parcialmente; en el paso 6 se nombra el mes y, si existe cobro de ese mes sin haber entrado en ningún motivo anterior, avisa para revisar.
- **Contraste en Inicio**: `.aviso-liq-resumen` usa `--warn-600` sobre `--warn-100` (par ya verificado por la prueba de contraste).
- **Estados de carga y error**: si falta leer cualquiera de las colecciones necesarias o `faltanMovimientos`, se muestra "Cargando resumen…" sin botón "Ver resumen"; si hubo error en alguna lectura, "No se pudo armar el resumen". Los botones de pago siguen disponibles.

## Pruebas
- `app/tests/domain/resumen-liquidacion.test.js` (nueva, 14 casos): todos cobrados (1 y 4), 3 de 4 con deuda/adelanto/parcial, adelanto recuperado y parcial, varios meses de un contrato, motivos de afuera (cobro posterior, ya adelantado en otra pendiente/recuperado/parcial, ya cobrado en otra, sin caja, sin cobro con nombre de mes, cobro del mes anterior en contrato no vencido, y liquidación con pago anticipado del mes siguiente), reintegro ajeno, contrato finalizado con cobro, pesos y dólares, solo saldo anterior y gastos/arreglos, cobro anulado después, datos sin cargar y error.
- `app/tests/e2e/flujo-pendiente-pago.mjs` (ampliada): línea corta en Inicio, modal "Ver resumen", paso a "Ver liquidación completa" y a "Registrar pago", línea corta en "Pagar liquidación", caso con adelanto y verificación de que el empleado no ve nada.
- Corrieron en verde: `resumen-liquidacion.test.js`, `contraste.test.js`, `liquidaciones.test.js`, `adelantos.test.js`, `hoy.test.js`, `flujo-pendiente-pago.mjs`, `flujo-adelantos.mjs`, `flujo-impresion.mjs`, `flujo-inicio.mjs` y `npm run build`.
