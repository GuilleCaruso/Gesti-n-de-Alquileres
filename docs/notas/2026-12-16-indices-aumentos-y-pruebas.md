# Índices sin leer en Aumentos y pruebas intermitentes

Cambio de tipo PLATA/IMPRESIÓN/REGLAS (por Aumentos). No cambia cálculos, textos impresos, datos guardados ni `firestore.rules`.

## Qué cambió

### A) Estado de lectura de `config/indices` (`app/src/services/datos.js`, `app/src/ui/modulos/aumentos.js`)
- `estado` en `datos.js` agrega `indicesListos` y `errorIndices` (agrupados en `indicesVacios()`), con el mismo patrón que `caja` y `cuentas`. Al detener la sesión (`detenerDatos`, al salir o cambiar de usuario) vuelve a `{ indices: { ICL: 0, IPC: 0 }, indicesListos: false, errorIndices: false }`.
- La escucha de `config/indices` usa `{ includeMetadataChanges: true }` e ignora instantáneas de memoria mientras `!estado.indicesListos` (para no confundir caché vacía/sin leer con 0). Cuando el servidor responde: si el documento no existe todavía, cuenta como leído en `{ ICL: 0, IPC: 0 }` (`indicesListos: true`); si ya se leyeron y después se corta la conexión, la pantalla sigue funcionando con los valores leídos. Si la lectura falla, marca `errorIndices: true` y avisa.
- En `aumentos.js`:
  - Mientras `!d.indicesListos`, muestra solo el título "Aumentos" y `Cargando…`, sin casillas en 0, sin lista manual ni cantidades.
  - Si `d.errorIndices`, muestra el título "Aumentos" y `No se pudieron leer los índices. Revisá la conexión y volvé a entrar.`, sin botones de guardar ni aplicar.
  - Las acciones `guardar-indices`, `aplicar-aumento` (también al confirmar), `actualizar-pendientes` (también al confirmar), `nota-aumento`, `notas-pendientes` y `whatsapp-aumento` (cuando no es uno ya aplicado) verifican `sinIndices(d)` antes de ejecutar.
- Otras pantallas relevadas (Inicio, Carmencita, ficha del contrato, Contratos, Cobranzas, recibos): ninguna lee `d.indices` ni depende de los valores de ICL/IPC, por lo que no requieren cambios.

### B) Pruebas que fallan solas
- `flujo-tanda2.mjs`: la falla intermitente ("los trimestrales no están en la lista manual") venía de A. Se agregaron comprobaciones que demoran la lectura de `config/indices`, simulan falla de lectura, prueban ausencia inicial del documento, desconexión posterior y reinicio al salir (`detenerDatos`), confirmando primero que las comprobaciones nuevas fallaban con el código anterior. Además se esperó explícitamente a que aparezca `#modalOverlay.show .receipt-box` antes de cerrar el recibo al cobrar un finalizado (evitaba cerrar el modal de cobro antes de que abriera el recibo).
- `flujo-carmencita.mjs`: se corrió 10 veces seguidas antes de tocar nada y dio 10/10 en verde (0 fallas), por lo que no se modificó.

## Decisiones de textos y ubicación
- Textos en la misma convención que `entrada.js`, `gastos.js`, `cobros.js` y `base.js`:
  - Carga en vista: `Cargando…` (dentro de `.empty-state`, debajo del título `Aumentos`).
  - Error en vista y aviso de acción: `No se pudieron leer los índices. Revisá la conexión y volvé a entrar.`
  - Aviso en acción mientras cargan: `Todavía se están leyendo los índices. Intentá de nuevo.`
- Se retiró el punto 63 de `docs/pendientes.md`.

## Pruebas
- `app/tests/domain/guardado-lote.test.js`: se agregó `indicesListos: true` al fixture sintético de `C1` (que armaba `d` a mano antes de existir la bandera) y se sumó una prueba unitaria para carga/error en `vista` y bloqueo de todas las acciones de `aumentos.js`.
- `app/tests/e2e/flujo-tanda2.mjs`: 10/10 corridas seguidas en verde con el arreglo.
- `app/tests/e2e/flujo-carmencita.mjs`: 10/10 corridas seguidas en verde (sin cambios).
- `app/tests/e2e/flujo-aumentos-proximo.mjs` y `app/tests/e2e/flujo-operacion.mjs`: en verde.
