# Deshacer cobros sin cuenta, control de deuda desde el inicio y guardado en lote

Cambio de tipo PLATA/IMPRESIÓN/REGLAS. No toca `firestore.rules`, datos guardados ni impresión (las referencias de impresión quedan idénticas).

## Qué cambia

### A) Deshacer cobros sin cuenta (`domain/caja.js`, `services/cobros.js`, `ui/modulos/cobranzas.js`)
- Con la caja configurada (`config/caja`), si el mes incluye algún cobro sin `movimientoId` (también cuando mezcla cobros con y sin movimiento), solo el administrador puede deshacerlo (mismo criterio que `cobroSinCuentaSoloAdmin`).
- Si lo intenta un empleado, se muestra un aviso claro y no se escribe nada.
- Si lo hace el administrador, se pide confirmación indicando el inquilino, el mes y el importe (`exacto`).
- Si todavía no se leyó la configuración de caja (o hubo error al leerla), no se deshace y se avisa.
- Sin caja configurada, y para meses donde todos los cobros tienen movimiento, el comportamiento no cambia.

### B) «Controlar deuda desde» anterior al inicio del contrato y adelantos (`domain/consultas.js`, `domain/adelantos.js`, `ui/modulos/contratos.js`, `ui/modulos/liquidaciones.js`)
- `deudaDesde` nunca devuelve un mes anterior al inicio del contrato, aunque el documento guardado tenga un mes anterior (no se modifican datos guardados).
- El formulario de Contrato (`mesesDeudaPosibles` y `selectorDeuda`) no ofrece meses anteriores a la fecha de inicio, recuerda la preferencia de «Controlar deuda desde» (el mes elegido a mano o el que tenía el contrato al abrir la ventana, también al volver de «Nueva» persona con borrador) y recalcula desde esa preferencia en cada cambio de inicio: si el inicio se adelanta y después se corrige, vuelve al mes preferido y no escribe `deudaDesde` si nadie tocó el selector y el inicio quedó igual.
- `evaluarCandidatos` en `domain/adelantos.js` aísla el cálculo por contrato: si un contrato no se puede calcular (por ejemplo, honorarios fijos con un cobro parcial en una cuenta solo del administrador mientras emite un empleado), lo omite de la lista de adelantos e informa cuál es, sin cortar los demás.
- «Emitir liquidación» (`ui/modulos/liquidaciones.js`) se abre igual, sin ese contrato en la lista de adelantos y con un aviso visible indicando el contrato omitido (`#lqAdelantosAviso`). Si no hay nada más para liquidar ni otros adelantos disponibles, el aviso al usuario incluye también qué contrato quedó afuera.

### C) Escrituras en lote y doble clic (`ui/modulos/aumentos.js`, `ui/modulos/contratos.js`, `ui/modulos/propiedades.js`, `ui/modulos/personas.js`)
- «Actualizar todos» en Aumentos y su «Deshacer» guardan todos los contratos en un solo lote con `actualizarLote` (todo o nada).
- Los botones de guardar de Contrato (`#ctGuardar`), Propiedad (`#prGuardar`) y Persona (`#peGuardar`) se deshabilitan mientras se guarda (evitando envíos duplicados) y vuelven a habilitarse si falla la escritura; si falta un dato obligatorio, quedan habilitados.

## Decisiones de textos y ubicación
- Lógica pura nueva en `domain/` (regla 25): `controlDeshacerCobro` y `mensajeConfirmarDeshacerSinCuenta` en `domain/caja.js`; `mesesDeudaPosibles` y `selectorDeuda` en `domain/consultas.js`; `evaluarCandidatos` y `textoOmitidosAdelanto` en `domain/adelantos.js` (`candidatos` se mantiene compatible devolviendo `disponibles`).
- Textos elegidos en el mismo tono de la app:
  - Aviso a empleado en A: `Este mes tiene cobros sin cuenta de caja: lo tiene que deshacer el administrador.`
  - Aviso sin configuración de caja en A (mismo texto que `cobro-modal.js`): `Todavía no se pudo leer la configuración de caja. Revisá la conexión e intentá de nuevo.`
  - Confirmación al administrador en A: `¿Deshacer el cobro de <inquilino> de <mes> (<importe>)? Es un cobro sin cuenta de caja.` (o `Incluye cobros sin cuenta de caja y movimientos que se van a anular.` cuando es mixto). Al confirmar se verifica que el cobro no haya cambiado en el medio (`mismosCobros`); si cambió, se avisa y no se revierte. Si el cobro ya no existe en la base, se avisa.
  - Aviso en «Emitir liquidación» en B (banner `#lqAdelantosAviso` dentro de la ventana): `No se pudo calcular el adelanto del contrato N° <número> (<dirección>): no figura en la lista de adelantos.` (y en plural si hay más de uno).
- Aclaraciones y límites:
  - En A, la restricción se aplica en la app (sin cambios en `firestore.rules`).
  - En B, acotar `deudaDesde` al mes de inicio hace que los contratos que tenían guardado un mes anterior dejen de mostrar deuda de meses previos al inicio en Deudores (sin modificar datos guardados; las renovaciones conservan `inicio`).
  - En B, el aviso en «Emitir liquidación» nombra el contrato omitido sin exponer el mensaje interno del error.
  - En C, `actualizarLote` escribe de a 400 contratos por tanda (es un solo lote atómico hasta 400 contratos, por encima de la cantidad de contratos activos de la oficina).
  - En `docs/pendientes.md` se sumaron dos límites de baja prioridad (puntos 85 y 86) relevados en la misma revisión.

## Pruebas
- Nuevas pruebas de dominio/servicios: `tests/domain/deshacer-cobro.test.js` (A), `tests/domain/guardado-lote.test.js` (B y C), y casos nuevos en `tests/domain/caja.test.js`, `tests/domain/consultas.test.js` y `tests/domain/adelantos.test.js`.
- Nueva prueba de reglas: `tests/rules/lote-aumentos.test.js` (un solo lote de 100 contratos con los campos de «Actualizar todos», como empleado y como administrador).
- **Prueba existente modificada a propósito:** `app/tests/e2e/flujo-cobro.mjs` (sección «con la caja en marcha, un cobro sin cuenta lo carga el administrador»): antes comprobaba el comportamiento viejo de A (que el empleado revertía un cobro sin movimiento y luego no podía restaurarlo); ahora comprueba que el empleado recibe el aviso sin modificar el pago, que al administrador se le pide confirmación con inquilino, mes e importe, y que solo al confirmar se revierte.
- En `app/tests/e2e/flujo-adelantos.mjs` se agregó el caso de un empleado abriendo «Emitir liquidación» con un contrato de honorarios fijos con pago parcial en una cuenta solo del administrador, y en `app/tests/e2e/flujo-renovacion.mjs` el caso de editar la fecha de inicio a un mes posterior y corregirla comprobando qué queda guardado.
