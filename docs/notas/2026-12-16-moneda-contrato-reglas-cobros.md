# La moneda de un contrato con historia no se cambia y las reglas de cobros coinciden con la app

Cambio de tipo PLATA/IMPRESIÓN/REGLAS. No toca datos guardados ni lo que se imprime (las referencias de impresión quedan idénticas).

## Qué cambia

### A) La moneda de un contrato con historia no se cambia
- `motivoNoCambiarMoneda` (`app/src/domain/consultas.js`): función pura única que decide si se puede cambiar la moneda de un contrato.
  - Bloquea si el contrato tiene datos vigentes: cobros (`pagado > 0` o lista `cobros` no vacía), gastos no anulados, arreglos no anulados, adelantos no anulados, o aumentos/renovaciones en `historial`.
  - Lo anulado o deshecho, y la deuda calculada sin registros, no bloquean.
  - Si la moneda no cambió, devuelve `null`.
- `historiasContratosDelServidor` (`app/src/services/datos.js`): consulta al servidor (`getDocFromServer` / `getDocsFromServer`) el contrato, sus `pagos`, `serviciosPagados`, `arreglos` y los `movimientos` de origen `adelanto` con `soloAdmin == false` (misma consulta ya usada al iniciar, compatible con el empleado y sin índices compuestos nuevos). Si falla la consulta, no se guarda y se avisa.
- **Formulario de Contrato** (`app/src/ui/modulos/contratos.js`): solo consulta al servidor si la moneda cambió; si no cambió, quita `moneda` de los cambios para no pisar ediciones concurrentes. Si la ventana se cierra mientras se consulta, no guarda.
- **Importar → Actualizar contratos** (`app/src/domain/importar.js`, `app/src/ui/modulos/importar.js`): `contratosConCambioDeMoneda` detecta las filas que cambian moneda; solo si hay alguna, se consulta al servidor para la vista previa y de nuevo antes de `actualizarLote` (y antes de «Deshacer»). Las filas bloqueadas figuran en la vista previa con el motivo y no se aplican; las demás siguen. Se bloquean «Aplicar» y «Cancelar» mientras se aplica el lote.
- **Mes deshecho en otra moneda** (`app/src/domain/consultas.js`, `app/src/ui/modulos/cobro-modal.js`): tras deshacer un cobro y corregir la moneda del contrato, `sinCobrosDeOtraMoneda` ignora el documento vacío (`pagado === 0` y `cobros` vacío) que conservaba la moneda vieja en `pagos`, para que Cobranzas, Deudores, recibos del mes y Registrar cobro usen la moneda e importe nuevos del contrato y permitan volver a cobrar sin migrar documentos.

### B) Las reglas de cobros coinciden con la app (`firestore.rules`)
- En `match /pagos/{id}` → `quitado(c)`: cuando un cobro no tiene `movimientoId` y existe `config/caja`, exige rol `admin` (mismo criterio que `sinMovimiento`). Sin `config/caja` queda igual para ambos roles.
- Un cobro con `movimientoId` cuyo movimiento no existe o queda anulado se sigue pudiendo quitar como antes.
- Revisión histórica: la app nunca guardó un mes cobrado sin la lista `cobros` (verificado desde el primer commit de Cobranzas y confirmado en la revisión de la copia del 06/12: 0 meses), por lo que no se tocó nada fuera de `quitado`.
- **Margen de expresiones:** el peor lote (6 a 12 cobros con movimiento) sigue en **135** expresiones libres de 1000 (piso 110 sin cambios; punto 50 de `docs/pendientes.md` sin cambios). Caso nuevo «quitar 6 de 12 cobros sin movimiento (empleado, sin caja)»: 585 libres.

## Decisiones de textos y ubicación
- Función pura `motivoNoCambiarMoneda` y descarte `sinCobrosDeOtraMoneda` en `app/src/domain/consultas.js` (junto al resto de la lógica pura de contratos y cobros del mes); consulta al servidor `historiasContratosDelServidor` en `app/src/services/datos.js`; detección de filas con cambio de moneda `contratosConCambioDeMoneda` en `app/src/domain/importar.js`.
- Textos elegidos en el mismo tono de la app:
  - Bloqueo de cambio de moneda: `No se puede cambiar la moneda: este contrato tiene <motivos>. Si la moneda se cargó mal, deshacé eso primero; si el contrato cambió de moneda, finalizalo y cargá uno nuevo.`
  - Error de conexión al revisar (Contrato / Importar al aplicar): `No se pudo revisar si el contrato tiene historia. Revisá la conexión e intentá de nuevo.` / `No se pudo revisar si los contratos tienen historia. Revisá la conexión e intentá de nuevo.`
  - Error de conexión en vista previa de Importar: `No se pudo revisar el historial de los contratos para cambiar la moneda. Revisá la conexión e intentá de nuevo.` (con botón «Reintentar»).

## Pruebas
- Nuevas pruebas de dominio/pantallas: `app/tests/domain/moneda-contrato.test.js` (18 casos: función pura, `armarActualizacion`, formulario de Contrato, Importar y mes deshecho de otra moneda).
- Caso nuevo de margen en `app/tests/rules/margen-pagos.test.js`: quitar 6 de 12 cobros sin movimiento como empleado sin caja configurada.
- **Pruebas existentes actualizadas a propósito** (porque verificaban el comportamiento anterior en `quitado`):
  - `app/tests/rules/reglas.test.js`: la prueba «un cobro sin movimiento (anterior a la caja) se puede revertir» ahora verifica que con caja configurada solo el administrador puede quitarlo, sin caja ambos, y que un movimiento inexistente se sigue pudiendo quitar.
  - `app/tests/rules/pagos-mal-formados.test.js`: los dos casos de empleado quitando un cobro sin `movimientoId` con caja configurada («quitar un cobro con movimientoId null explícito» y «quitar un cobro sin movimiento, empleado») pasan de `true` a `false`, y se agregan los casos equivalentes para administrador con caja (`true`) y empleado sin caja (`true`).
- Cobertura e2e agregada en `app/tests/e2e/flujo-cobro.mjs` (empleado bloqueado con cobros vigentes, permitido tras deshacer y cobro posterior en la moneda nueva) y `app/tests/e2e/flujo-operacion.mjs` (Importar bloqueando el contrato con cobros y aplicando el que no tiene historia).
