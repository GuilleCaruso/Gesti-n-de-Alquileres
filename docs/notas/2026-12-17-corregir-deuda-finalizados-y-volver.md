# Corregir deuda de contratos finalizados y botón "Volver" en la barra de escritorio

Cambio de tipo PLATA/IMPRESIÓN/REGLAS en dos commits sobre `mariano/corregir-deuda-finalizados` (creada desde `origin/mariano/resumen-liquidacion`, que incluye el #69 y el resumen de liquidaciones). No modifica caja, pagos, liquidaciones, impresión ni el cálculo de deuda de contratos activos.

## Qué cambió

### 1. Corregir o cerrar deuda de contratos finalizados
- **Campo `deudaCerrada` en `contratos/{id}`**: `{ hasta: 'aaaa-mm', motivo, detalle, por, en }`. No crea pagos ni movimientos ni modifica los existentes.
- **Cálculo (`app/src/domain/consultas.js`, `app/src/domain/cobranzas.js`)**: en contratos no activos con `deudaCerrada`, `deudas()`, `mesesDeFinalizado()` y `cobrosDelMes()` ignoran meses impagos, saldos parciales y cargos al inquilino con período `<= hasta`. Los períodos posteriores siguen visibles. En contratos activos el campo no tiene efecto. Los cobros ya registrados siguen visibles con su recibo en Cobranzas y en la ficha, con `falta = 0` y sin ofrecer "Cobrar" / "Seguir cobrando" sobre el saldo cerrado.
- **Botón y ventana "Corregir deuda" (`app/src/ui/modulos/deudores.js`, `app/src/ui/modulos/contratos.js`, `app/src/ui/modulos/boletas-finalizados.js`, `app/src/services/datos.js`)**: visible solo para el administrador en Deudores → "Ya se fueron" y en la ficha del contrato finalizado. Exige motivo (`Pagó antes de usar la app`, `Se arregló con el inquilino`, `Incobrable`, `Error de carga`, `Otro` con detalle obligatorio) y ofrece:
  - **A) "Ya no debe nada"**: cierra los meses calculados y anula las boletas/deudas pendientes con el mismo motivo, mostrando antes de confirmar qué meses, boletas e importes se van y avisando que las anuladas no se reactivan.
  - **B) "Debe otra cosa"**: cierra los meses calculados y permite cargar una o más deudas nuevas con los campos de "Agregar deuda", dejando intactas las boletas existentes.
  - Cada opción se guarda en un solo lote (`writeBatch`), con freno al doble clic, verificación previa de que pagos, cargos, adelantos y boletas estén leídos (cero lecturas nuevas en Inicio) y control de huella (`huellaCierreDeuda`) al confirmar: si cambiaron los meses/saldos o las boletas pendientes desde que se abrió la ventana, avisa `"Los datos cambiaron mientras confirmabas. Cerrá y volvé a intentarlo."` y no guarda (para ambas opciones).
  - Avisos no bloqueantes cuando algún mes a cerrar tiene un adelanto sin recuperar o cargos al inquilino sin cobrar.
- **Historial plegado "Deudas cerradas" y "Deshacer"**: en Deudores → "Ya se fueron" (y aviso en la ficha del contrato) con contrato, inquilino, motivo, quién, cuándo y "Deshacer" con confirmación. Deshacer quita `deudaCerrada` (`deleteField()`) y vuelve la deuda calculada, aclarando que no revive boletas anuladas ni borra deudas cargadas a mano.
- **Concepto `"Alquiler"` en "Agregar deuda" (`app/src/domain/boletas-finalizados.js`, `firestore.rules`)**: sumado para alquileres viejos como constancia sin caja. Cuando hay un concepto `"Alquiler"`, ni la pantalla ni WhatsApp usan la palabra "boleta" (se usa "otras deudas" / "deuda"); los mensajes sin `"Alquiler"` quedan idénticos. Si la app ya calcula deuda de alquiler para ese mismo período, avisa antes de guardar (`Guardar igual`).
- **Reglas (`firestore.rules`)**: `deudaCerrada` solo la crea, cambia o quita el administrador en un contrato no activo, con claves y formatos exactos, `por == request.auth.uid` y `en == request.time`. El empleado no puede tocar ese campo (tampoco al crear) y sigue editando contratos con `deudaCerrada` sin perderla. Al recuperar un contrato borrado (`restaurarContrato`), se re-firma `por` y `en` si tenía `deudaCerrada`. No se modificó la regla de `pagos` (su margen de expresiones no cambió).

### 2. Botón "Volver" en la barra de escritorio
- **Barra superior (`app/src/ui/shell.js`, `app/src/ui/styles.css`)**: botón `#volverBtn` a la izquierda del logo con ícono `back`, `aria-label="Volver"` y `title="Volver"`, visible solo en computadora (`@media (hover: hover) and (pointer: fine)`).
- Usa `history.back()`. Cuando el navegador expone `navigation.canGoBack`, queda deshabilitado sin ocultar ni mover la barra cuando no hay historial previo.
- Conserva filtros y pestaña de la pantalla anterior (siguen usando `replaceState`).
- Con una Entrada sin guardar, pregunta antes de salir igual que el resto de la navegación, sin alterar el historial si el usuario decide quedarse.
- Ajuste leve de relleno en `<= 1024 px` para mantener la barra en una línea y el buscador ancho a `901 px` incluso con el cartel `PRUEBAS`.

## Decisiones tomadas
- Al anular `deudaCerrada` con "Deshacer" se elimina el campo con `deleteField()` (en lugar de guardarlo en `null`), dejando la regla más estricta y el documento limpio.
- En "Corregir deuda", al recuperar un contrato borrado con `deudaCerrada`, `restaurarContrato()` re-firma `por` y `en` con `serverTimestamp()` para cumplir `por == uid && en == request.time` sin relajar la regla de creación.
- En `resumenCobros()` se conservó exactamente el mismo objeto de retorno (`total`, `cobrado`, `falta`, `pagados`, `vencidos`) para no romper pruebas existentes; `falta` y `vencidos` ignoran filas con `deudaCerrada: true`, y se compartió `cantidadPorCobrar(cobros)` entre `app/src/ui/modulos/cobranzas.js` y la tarjeta `"Alquileres cobrados este mes"` de `app/src/ui/inicio.js`.
- En `corregirDeudaModal`, la huella (`huellaCierreDeuda` en `domain/boletas-finalizados.js`) serializa períodos/saldos calculados y `id`/`monto` de boletas pendientes al abrir y al confirmar, bloqueando el guardado si difieren.
- Al usar el botón "Volver" desde una Entrada con cambios sin guardar, se consulta `confirmarSalidaEntrada()` antes de llamar a `history.back()`, evitando que cancelar ("Quedarse") consuma el paso del historial.

## Pruebas ejecutadas
- Dominio: `npm test` (48 archivos, 974 pruebas en verde; incluye nuevas pruebas en `tests/domain/boletas-finalizados.test.js`, incluyendo `cantidadPorCobrar` con parcial cerrado del mes actual y `huellaCierreDeuda`).
- Reglas: `npm run test:rules` (10 archivos, 338 pruebas en verde; incluye nuevas pruebas en `tests/rules/boletas-finalizados.test.js`).
- E2E: `tests/e2e/flujo-boletas-finalizados.mjs` (incluyendo alta concurrente de boleta por empleado con la ventana abierta), `tests/e2e/flujo-inicio.mjs` y `tests/e2e/flujo-barra.mjs` en verde contra emuladores.
- Compilación: `npm run build` en verde.
