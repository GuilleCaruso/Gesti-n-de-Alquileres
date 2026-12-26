# Caruso Propiedades — app real

Versión real del sistema, construida a partir del prototipo aprobado (`../caruso-propiedades.html`).
Reglas obligatorias: `../PROJECT_RULES.md`. Notas: índice en `../notas.md` y una por cambio en `../docs/notas/`; pendientes y límites conocidos en `../docs/pendientes.md`.

## Estructura

| Carpeta | Qué hay |
|---|---|
| `src/domain/` | Reglas de negocio puras (honorarios, arreglos, liquidaciones, permisos, formatos). Sin base de datos. |
| `src/services/` | Acceso a Firebase (sesión, usuarios y datos de cada módulo). |
| `src/ui/` | Pantallas. Estilos en `styles.css`; **todos los colores están en `tema.css`** (tema claro por defecto y oscuro desde el menú de usuario, que se recuerda por computadora; la impresión no depende del tema). |
| `tests/domain/` | Pruebas de las reglas de negocio. |
| `tests/rules/` | Pruebas de las reglas de seguridad (`../firestore.rules`) contra el emulador. |
| `tests/e2e/` | Pruebas de punta a punta en el navegador contra los emuladores (usuarios, operación, caja, cobro con cuenta, transferencias, gastos, cargos al inquilino, arreglos, propietarios, liquidaciones, pagos de liquidaciones, compensación entre cuentas, los aumentos del mes siguiente, un mes completo y la tarjeta de arreglos con el resumen mensual, el tema claro/oscuro con la impresión, el nuevo Inicio, el N° de operación, las correcciones de la revisión general, Carmencita, su panel lateral, su calendario, una semana simulada de Carmencita, la barra de arriba, cambiar de usuario, el "Pago del mes" de la ficha del propietario y el historial de un alquiler terminado). |

**Barra de arriba** (`src/ui/shell.js`). Logo (Inicio), buscador global (una lupa hasta 600 px), los grupos de secciones (Cobranza, Administración y Propietarios con su nombre, juntos en un ☰ hasta 900 px, y Sistema como ícono; `GRUPOS` en `src/domain/permisos.js`), la campana de Carmencita y el menú de usuario (nombre, rol, tema, Cambiar de usuario y Salir). Los desplegables y su teclado, en `src/ui/menu.js`. Una sección nueva se agrega a `SECCIONES` y a un grupo (si falta en el grupo, `tests/domain/menu.test.js` avisa).

**Computadora compartida.** La pantalla de ingreso recuerda los últimos 5 usuarios (solo nombre y mail, `src/domain/equipo-reciente.js` y `src/ui/recientes.js`). Salir y Cambiar de usuario preguntan si hay datos sin guardar (`src/ui/salida.js`); cuando la sesión cambia, `src/main.js` recarga la página para que no quede nada del anterior.

## Comandos

```
npm install
npm test             # reglas de negocio
npm run test:rules   # seguridad (requiere Java)
npm run test:e2e     # punta a punta (requiere Java y Chromium; en Windows o Mac, con SIN_CAPTURAS=1)
VITE_EMULADOR=1 npm run dev   # app local contra emuladores
npm run build        # genera dist/ para Firebase Hosting
```

### Red de seguridad

Cinco recorridos usan los mismos datos ficticios y la misma fecha (15/12/2026, `tests/e2e/semilla.mjs`): que nada quede cortado a 1366×768 (`flujo-cortes`), la referencia de impresión (`flujo-impresion`), cerrar una ventana con datos, renovar un contrato vencido y los números que calculan Cobranzas y Deudores.

Lo que hoy no pasa está marcado como **falla conocida** (sale como `CONOCIDA`). Si se arregla, la prueba falla y pide sacar la marca.

**Impresión.** En `tests/e2e/referencias/impresion/` están el HTML impreso y una captura de cada hoja. Las capturas válidas son las de Linux (GitHub Actions).

| Variable | Para qué |
|---|---|
| `SIN_CAPTURAS=1` | compara solo el HTML. Usala en Windows o Mac |
| `ACTUALIZAR_REFERENCIAS=1` | vuelve a escribir las referencias (en Actions no se puede) |

Si un cambio de impresión es a propósito: actualizá el HTML con `ACTUALIZAR_REFERENCIAS=1 SIN_CAPTURAS=1`, subí la rama, y cuando Actions falle por las capturas bajá el artifact (`gh run download <id> -n capturas-de-impresion -D <carpeta>`) y copiá los `.png` a `referencias/impresion/`. Las capturas también pueden cambiar si GitHub actualiza su imagen de Ubuntu (tipografías del sistema).

## Datos en Firestore

| Colección | Contenido | Quién la ve |
|---|---|---|
| `usuarios/{uid}` | nombre, email, rol (`admin` / `empleado`), activo | Los lee todo usuario activo; los modifica solo el administrador |
| `personas/{id}` | nombre, apellido, dni, cuit, telefono, email, domicilio, tratamiento, nacionalidad, estadoCivil, roles `[...]` y observaciones | Usuarios activos; no se pueden vaciar nombre ni apellido. Solo el administrador borra (la app no deja si figura en gastos, arreglos o movimientos) |
| `propiedades/{id}` | direccion, localidad, partido, tipo, estado, ownerId, descripcionContrato, instalaciones, servicios `[{tipo, nombre, tiene, paga (inmobiliaria / propietario / inquilino), dia, desde, nro}]` y el resto de la ficha | Usuarios activos; `ownerId` lo cambia solo el administrador y no se vacían dirección, localidad ni propietario. Solo el administrador borra (la app no deja si tiene contratos, gastos o arreglos) |
| `contratos/{id}` | numero, propertyId, ownerId, tenantId, estado, moneda, alquilerActual, tenantId2, guarantorId, guarantorIds `[...]`, garantias `[{personaId, tipo, detalle}]` (opcional), destino, inicio, plazoMeses, fin, proxAct, frecuencia, tipoAumento, pctFijo (tipoAumento: ICL, IPC, Fijo, Personalizado o SinAumento; con SinAumento, proxAct queda vacío), diaPagoDesde, diaVencimiento, multaDiariaPct, expensas `{aplica, monto}`, serviciosMes, serviciosACargo, deposito, primerMesFirma, honorarios `{tipo, valor}`, deudaDesde, entradaId, obs | Usuarios activos; `ownerId` y `honorarios` los cambia solo el administrador (el contrato que crea un empleado lleva el dueño de la propiedad); no se vacían propiedad, inquilino, fechas, estado, alquiler ni propietario. Solo el administrador borra (la app no deja si tiene cobros, gastos, arreglos o movimientos) |
| `entradas/{id}` | Carga completa de alquileres nuevos (pasos 1 a 6): estado (`borrador` / `para_confirmar` / `confirmada` / `descartada`), `version` (control de concurrencia), propiedad, propietario, inquilinos, garantes, condiciones, creadoPor/En, enviadoPor/En, devolucion, confirmadoPor/En, resultado, descartada | Usuarios activos leen, crean y editan mientras no esté confirmada ni descartada. Solo el administrador confirma (en un lote atómico junto con el contrato) o devuelve con comentario. Nadie la borra |
| `pagos/{contratoId_aaaa-mm}` | contractId, periodo, moneda, importe (el alquiler de ese mes), vencimiento, expensas, servicios, pagado, estado, fechaPago, medio, cobros `[{monto, fecha, medio, operacion, cuentaId, movimientoId, cargos}]` | Usuarios activos; no se borran. `contractId` y `periodo` no cambian. `pagado` tiene que ser la suma de `cobros[].monto`; la app calcula lo pagado y el estado desde esos montos y no usa el `estado` guardado. `cobros` solo crece por el final, o se le quitan los últimos anulando sus movimientos en el mismo lote; cada cobro nuevo exige su movimiento (salvo sin `config/caja`; con ella, sin movimiento solo lo carga el administrador y sin fecha de arranque o con fecha anterior). Hasta 6 cobros por escritura y 12 por mes |
| `deudasServicios/{id}` | Deudas de servicios de las propiedades (la app no la usa) | Usuarios activos la leen; nadie la escribe |
| `avisosAumento/{contractId}_{fecha}` | A quién se le avisó un aumento por WhatsApp (contractId, fecha, nuevo, moneda, por, en) | Usuarios activos leen y crean con su firma; no se edita; se borra (desmarcar) el mismo día, después solo el administrador |
| `serviciosNoVino/{id}` | "Este mes no vino" de Servicios para pagar: clave, periodo, nombre, propertyId, por, en, anulado `{por, en}` (al deshacer) | Usuarios activos leen, crean con su firma y anulan; no se edita ni se borra |
| `boletasServicios/{id}` | Boletas de servicios de la calculadora: propertyId, contractId (el que se fue), contratoNuevoId, tipo, nombre, desde, hasta, vencimiento, total, deudaAnterior, incluida, parte / partes, lecturas, quien (`anterior` / `propietario` / `nuevo`), gastoId, anulado | Usuarios activos leen y crean con su firma, en el mismo lote que la deuda (`boletasFinalizados/bs_{id}`) o el gasto; se anulan junto con ellos; no se editan ni se borran |
| `boletasFinalizados/{id}` | Constancia de boletas impagas de contratos finalizados (contractId, concepto, periodoDesde, periodoHasta, monto, moneda, detalle, pagada, anulada); sin relación con caja ni cobros | Usuarios activos leen, crean (contrato finalizado), marcan pagada, deshacen pago y anulan con motivo y firma; campos base inmutables; anulada no cambia; nadie borra |
| `liquidaciones/{numero}` | ownerId, numero (correlativo; es el id), fecha, creadaPor, movimientos `[ids]`, totales `{ARS, USD: {cobrado, honorarios, gastos, arreglos, saldoAnterior, neto}}`, pagos `[{fecha, cuentaId, moneda, monto, movimientoId, por}]`, estado (`Emitida` / `Pagada parcial` / `Pagada` / `Anulada`), anulada | Usuarios activos las leen y las emiten (`Emitida`, sin pagos, número menor que 1.000.000). Pagar, deshacer el último pago y anular (solo sin pagos): solo el administrador; la base exige que cada pago entre con su egreso y que al deshacerlo el egreso quede anulado. Nunca se borran ni se pisa un número |
| `arreglos/{id}` | propertyId, ownerId (de la propiedad; `null` si no tiene), contractId, descripcion, especialista, urgente, etapa (`Pendiente` / `En curso` / `Arreglado`), costo, moneda, pagaQuien (`propietario` / `inquilino`), fechaAviso, obs, historial `[{etapa, fecha, por}]` (también `Pago al técnico` y `Pago anulado`); en Arreglado: fechaArreglado; al pagarle al técnico: fechaPago (si falta, vale fechaArreglado), cuentaId, movimientoId y, si paga el inquilino, periodoCargo; `tuvoPago: true` si alguna vez se le anuló un pago; anulado `{por, en, motivo}` | Usuarios activos. Sin movimientoId no admite los campos del pago. El pago entra desde Arreglado sin pagar, con su egreso en el mismo lote y nunca desde cuentas `soloAdmin`. Pagado no se edita: solo se le sacan los campos del pago, junto con la anulación de su egreso y si ese mes del inquilino no tiene cobros. Solo el administrador borra, y solo si nunca tuvo un pago; con `tuvoPago` (que no se puede sacar) solo le agrega `anulado`, con motivo. Uno anulado no cambia más |
| `serviciosPagados/{id}` | **Gastos de propiedades**: propertyId, ownerId (copiado de la propiedad; `null` si no tiene), contractId (el contrato de la propiedad en esa fecha, o `null`), tipo (`Luz` / `Gas` / `Agua` / `Municipal` / `Inmobiliario` / `Expensas` / `Otro`), detalle, monto, moneda (la de la cuenta), fecha, cuentaId, movimientoId, aCargo (`propietario` / `inquilino`; si es inquilino, contractId y periodoCargo `aaaa-mm` obligatorios), obs, grupoComplejo (opcional: id común de los gastos de un mismo pago de complejo; se anulan juntos), creadoPor, creadoEn, anulado `{por, en, motivo}` | Usuarios activos. Nunca desde cuentas `soloAdmin`. Solo se les puede agregar `anulado` (un cargo al inquilino, solo si ese mes no tiene cobros); no se borran |
| `cuentas/{id}` | nombre, tipo (`banco` / `billetera` / `efectivo`), efectivo (según el tipo), moneda (`ARS` / `USD`), soloAdmin, activa, orden | Empleado: solo las que no son `soloAdmin` (las consultas deben filtrar por ese campo). Escribe solo el administrador; no se borran |
| `movimientos/{id}` | cuentaId, moneda y soloAdmin (copiados de la cuenta), tipo (`ingreso` / `egreso`), monto (positivo; 0 solo en las compensaciones), fecha, reparto `[{titular, monto}]` (`prop:<personaId>` / `honorarios` / `sinAsignar` / `compensacion`), origen `{tipo, id, detalle}` (en `compensacion`, además `pago`: el id del egreso), propertyId / contractId / periodo (en los cobros), creadoPor, anulado `{por, en, motivo}` | Empleado: solo `soloAdmin == false` (las consultas deben filtrar por ese campo); desde una cuenta de efectivo solo saca plata por gastos y arreglos, cargados y anulados en el mismo lote que su documento. `creadoEn` es la hora del servidor y `fecha` va como `aaaa-mm-dd`. Monto menor que 1e12; en cobros, gastos y arreglos el reparto suma el monto. Solo se les puede agregar `anulado` `{por: quien anula, en: hora del servidor}`; el empleado, solo lo que cargó él ese día; el de un cobro, gasto o arreglo, solo junto con su origen (el arreglo lo suelta en el mismo lote). No se borran |
| `config/indices` | ICL e IPC del mes | Usuarios activos; los dos son números entre -100 y 1000; no se borra |
| `config/caja` | fechaArranque | La leen los usuarios activos; la escribe el administrador |
| `config/grupos` | grupos `{ administracion: { nombre, miembros [uid] } }` | La leen los usuarios activos; la escribe el administrador (Usuarios) |
| `config/caru` | fechaArranque y ultimaCorrida de Carmencita | La leen los usuarios activos. El administrador escribe todo (la fecha de arranque no se adelanta ni se quita); el empleado solo `ultimaCorrida`, con el día de hoy |
| `caruFlujos/{id}` | nombre, descripcion, activo, version, soloAdmin, arranque (`manual` / `recurrente` / `renovacion` / `reparacion`), recurrencia `{frecuencia, dia, responsable}`, pasos `[{id, titulo, pregunta, tipo, responsable, plazo {dias, desde}, si / no / luego / opciones (destinos), reintentos, campos, items, enlace, opcional, crearLead}]` | Los leen los usuarios activos; los escribe el administrador (Carmencita → Flujos). Cada guardado sube `version`. No se borran: se desactivan |
| `caruCasos/{id}` | flujoId, flujoVersion, pasos (copia), titulo, soloAdmin, grupo, estado (`abierto` / `cerrado` / `cancelado`), resultado, cerradoPor, cerradoEn, origen, contractId, arregloId, leadId | Usuarios activos; los `soloAdmin`, solo el administrador. Cancela solo el administrador; no se borran. `eventos/{id}` (respuesta, reprogramacion, derivacion, toma, deshacer, cierre, cancelacion, pedidoAyuda; con `por` y `en`) solo se agregan |
| `caruTareas/{id}` | casoId, pasoId, titulo, pregunta, soloAdmin, grupo, responsableUid (`null` = del grupo, sin tomar), vence, hora, atrasada, estado (`pendiente` / `hecha` / `cancelada`), respondidaPor, respondidaEn, reprogramaciones, alerta, intento, anteriorId, creadaEn | Usuarios activos (con `soloAdmin == false` en las consultas). El empleado toma, responde, reprograma y deshace solo lo que le toca |
| `caruLeads/{id}` | Memoria de ventas: direccion, contacto `{nombre, telefono}`, origen, estado (`activo` / `inactivo` / `convertido`), motivo, casos `[ids]`. Notas en `notas/{id}` (texto, por, en) | Usuarios activos; nunca se borran (no son propiedades: PROJECT_RULES 23). Las notas solo se agregan |

**Carmencita** (`../docs/caru.md`; los nombres técnicos van como `caru`). El motor está en `src/domain/caru.js`: sin base de datos, recibe la tarea y la respuesta y devuelve qué escribir. Los flujos de la versión 1, como datos, en `src/domain/caru-flujos.js`; las escrituras (un lote por acción) en `src/services/caru.js`; la pantalla (Hoy, Casos, Nuevo), el conteo y los avisos en `src/ui/modulos/carmencita.js`; el calendario de Hoy y sus tarjetas en `carmencita-calendario.js` (con `src/domain/caru-calendario.js`: agrupar, color por tipo, desde cuándo está atrasada, semana y mes); la campana de arriba y el panel lateral en `src/ui/carmencita-panel.js` (no está en los grupos del menú; las rutas `#/carmencita…` siguen); el editor de flujos en `carmencita-flujos.js` (con `src/domain/caru-editor.js`: validar y preparar lo que se guarda); Ventas y la planilla de visita en `carmencita-ventas.js` (con `src/domain/caru-ventas.js`). La hoja "Uso de Carmencita" del Resumen del mes sale de `src/domain/caru-uso.js`: se calcula de los eventos del mes, no se guarda nada. Las tareas pendientes y los grupos se escuchan siempre; los casos abiertos y el equipo, en Carmencita o con el panel abierto; lo demás, solo en su pantalla. El motor diario (`src/domain/caru-motor.js`) corre al abrir la app desde `config/caru.fechaArranque` (se pone en Configuración): crea las recurrentes y las renovaciones a 60 días, y anota `ultimaCorrida` solo si todo salió bien. Desde el contrato ("Iniciar renovación") y desde el arreglo ("Seguir con Carmencita") se arrancan con el mismo id. La copia de seguridad la incluye entera en el `.json` (con `caruEventos` y `caruNotas`).

La copia de seguridad (Configuración, solo el administrador) baja todas estas colecciones menos `usuarios` y `deudasServicios` (que la app no usa): un `.json` completo y un Excel para leer.

**Cobros que se leen al entrar.** Los de un año para atrás o, si algún contrato activo controla la deuda desde antes, desde ese mes (`periodoDesdeNecesario`). Mientras no llegan, las pantallas que muestran deuda dicen "Cargando…".

El saldo de una cuenta y lo de cada titular se calculan desde los movimientos no anulados (`src/domain/caja.js`); no se guardan. **Resumen del mes** (`src/domain/resumen.js`, solo administrador, en Caja y bancos): Excel de un mes con saldo inicial, entradas, salidas y saldo final por cuenta, los movimientos del mes y lo de cada titular al cierre; y la hoja Resumen para imprimir. Si hay algo que contar, suma la hoja "Uso de Carmencita". Se calcula de los movimientos ya leídos; no se guarda nada. **Inicio** lee solo los arreglos abiertos (`etapa in [Pendiente, En curso]`) para su tarjeta de Arreglos. Para la tarjeta **Caja y bancos** y el gráfico, Inicio (`src/domain/inicio.js`, `src/ui/inicio.js`) usa los movimientos: **solo el administrador los lee** al entrar en Inicio y los conserva mientras dure la sesión; el empleado nunca. Nada de Inicio se guarda (salvo la selección de la tarjeta de caja, por computadora en `localStorage`).

Los movimientos se leen al entrar en Caja y bancos y en Propietarios, en Inicio (solo el administrador) y, en Configuración → Cuentas, los saldos iniciales. Una cuenta con movimientos no cambia de moneda ni de `soloAdmin` (lo controla la app).

**Renovación.** Se hace editando el contrato. Si el fin se corre en un contrato vencido o a 60 días o menos, se anota en `contratos.historial` una línea `renovacion: true` que rige desde el día siguiente al fin anterior (`lineaRenovacion`, en `src/domain/consultas.js`): es el mismo mecanismo de los aumentos, así que cada mes se calcula con el alquiler de ese mes.

**Carátula.** Vista previa e impresión en oficio desde la ficha del contrato: qué dice, en `src/domain/caratula.js`; cómo se ve, en `src/ui/modulos/caratula.js`. `imprimir(paginas, { oficio: true })` cambia el papel solo de esa impresión; todo lo demás sigue en A4.

**Servicios para pagar.** `src/domain/servicios.js` calcula qué falta pagar con lo configurado en cada propiedad, los gastos del mes (o su `periodoServicio`) y los "no vino"; la pantalla, el aviso y la configuración, en `src/ui/modulos/servicios.js`.

**Cierre de contrato.** `src/domain/cierre.js` (entrega de llaves en `contratos.entrega`, seguimiento de las últimas boletas y servicios de la desocupada) y `src/domain/calculadora.js` (de quién es cada día de una boleta). La fecha de llaves no cambia `finalizadoEl` ni la deuda de alquiler. Pantallas en `src/ui/modulos/cierre.js`.

**Cobranzas.** La pantalla está en `src/ui/modulos/cobranzas.js`, la ventana de cobro en `cobro-modal.js` y lo que se imprime en `recibo.js`; guardar, deshacer y restaurar un cobro, en `src/services/cobros.js`; las cuentas, en `src/domain/cobranzas.js`.

**Cargos al inquilino** (`src/domain/cargos.js`). Un gasto a cargo del inquilino, o un arreglo ya pagado al técnico (con `movimientoId`) a cargo del inquilino, se suma al total del mes `periodoCargo` de su contrato en Cobranzas, Deudores, Inicio y recibos. No se copia al pago: se calcula desde los gastos y los arreglos (se leen siempre, solo los que son a cargo del inquilino). Lo pagado y el estado de un mes (con o sin cargos) salen siempre de los montos de sus cobros. Cada elemento de `pagos.cobros[]` guarda `cargos` = cuánto de ese pago fue a cargos (solo si algo fue): se reparte en proporción entre lo que faltaba de la base y de los cargos; los honorarios salen solo de la base y la parte de cargos vuelve a quien adelantó el gasto.

**Cuentas solo del administrador.** Los movimientos de origen `cobro`, `gasto` y `arreglo` nunca van a una cuenta `soloAdmin` (app y reglas): reciben transferencias y pagan liquidaciones y retiros.

**N° de operación** (`src/domain/operacion.js`). Cada cobro por transferencia lleva en `cobros[].operacion` el número del comprobante, de 4 a 40 letras o números (lo exige la app, no las reglas). No se copia al movimiento: se busca por `movimientoId`. Un número repetido entre cobros vigentes pide confirmación.

**Cobro con cuenta.** Desde `config/caja.fechaArranque` (según la fecha de pago), Cobranzas pide la cuenta y escribe el pago y su movimiento en un solo lote; cada elemento de `pagos.cobros[]` guarda `cuentaId` y `movimientoId`. El reparto es propietario del contrato = cobrado − honorarios, y `honorarios`: porcentaje sobre lo cobrado, o monto fijo, del que cada cobro del mes de alquiler descuenta lo que falte para completarlo (se calcula desde los movimientos no anulados de los cobros anteriores). Sin propietario en el contrato, todo va a `sinAsignar`. Deshacer o revertir un cobro anula sus movimientos en el mismo lote; restaurarlo crea movimientos nuevos. Sin fecha de arranque, o con fecha de pago anterior, el cobro no genera movimientos; con la caja configurada, ese cobro lo carga solo el administrador (al empleado le dice "Ese cobro lo carga el administrador").

**Transferencias y retiro de honorarios.** Desde Caja y bancos. Una transferencia son dos movimientos (egreso en el origen, ingreso en el destino) con el mismo `reparto`, el mismo `transferenciaId` (también en `origen.id`) y la misma fecha; se crean y se anulan en un solo lote. Sus ids son `<transferenciaId>-egreso` y `<transferenciaId>-ingreso`: la base exige las dos mitades iguales (las transferencias anteriores, con ids al azar, las anula solo el administrador). El nombre de la otra cuenta no se guarda: se busca por `transferenciaId` entre los movimientos que el usuario puede leer. En la transferencia de "todo", el `reparto` puede tener partes negativas (un titular que debía en esa cuenta). El retiro de honorarios es un egreso con reparto `honorarios`, solo del administrador.

**Gastos de propiedades.** Menú Gastos, desde la fecha de arranque (fecha del gasto entre ese día y hoy). El gasto y su movimiento (egreso, reparto `prop:<ownerId>` o `sinAsignar`, `origen {tipo:'gasto', id, detalle: "<Tipo> – <dirección>"}`) se crean y se anulan en un solo lote (`src/domain/gastos.js`). Se leen solo al entrar en Gastos. Una propiedad con gastos no se borra, ni un contrato con gastos o movimientos, ni una persona que figura en ellos.

**Historial del alquiler.** Resumen de solo lectura de un contrato finalizado (`src/domain/historial-alquiler.js`, ventana en `src/ui/modulos/historial-alquiler.js`). Se calcula al abrirlo con lo que devuelve el servidor para ese contrato (`historialDeContrato`) y no se guarda. Lo que no se sabe con certeza dice "sin dato".

**Links a las fichas.** Un nombre, una dirección o un N° de contrato en una lista o ficha se arma con `src/ui/enlaces.js`; en ventanas, formularios y lo impreso no van links.

**Arreglos.** Menú Arreglos (`src/domain/arreglos.js`). Pendiente → En curso → Arreglado. "Arreglado" es el trabajo terminado y no mueve plata. Mientras no tenga `movimientoId` está **a pagar** (`faltaPagar`): no resta del saldo del propietario ni suma al mes del inquilino. "Registrar pago" (pestaña A pagar) guarda en un solo lote el arreglo y su movimiento (egreso con la fecha de pago, reparto `prop:<ownerId>` o `sinAsignar`, `origen {tipo:'arreglo'}`); "Anular pago" también en un lote: anula el movimiento y el arreglo vuelve a A pagar, con la marca `tuvoPago`: ese ya no se borra, el administrador lo cierra con "Anular arreglo". No se anula si ese mes del inquilino tiene cobros o si el movimiento está en una liquidación vigente (esto último lo controla la app; la lista dice en cuál, `liquidacionDelPago`, y no ofrece el botón). "Liquidado" y "Cobrado al inquilino" se calculan: a cargo del propietario, cuando su movimiento está en una liquidación saldada; del inquilino, cuando ese mes no tiene saldo. Una propiedad, un contrato o una persona con arreglos no se borran.

**Propietarios** (`src/domain/propietarios.js`). Saldo de un propietario = su parte `prop:<id>` en los movimientos no anulados de origen `cobro`, `gasto` y `arreglo`, menos los `pagos` de sus liquidaciones no anuladas. Las transferencias no lo cambian. Como esos movimientos nunca están en cuentas `soloAdmin`, el empleado llega al mismo número que el administrador; lo que está en cuentas que no ve aparece como "Otras cuentas". Los movimientos y las liquidaciones se leen solo mientras se está en estas pantallas.

**Liquidaciones** (`src/domain/liquidaciones.js`). Se emiten desde la ficha del propietario con sus cobros, gastos y arreglos no anulados que no estén en otra liquidación suya vigente. El neto de cada moneda es su saldo en ese momento; el saldo anterior es la diferencia con lo nuevo (lo pendiente de la anterior, corregido si después se anuló algo ya liquidado). Los totales quedan guardados porque el propietario firma ese papel. Una liquidación con otra posterior vigente figura como "Incluida en la N° X". Emitir no mueve plata.

**Pago del mes.** La tabla "Propiedades" de la ficha dice si el mes elegido está cobrado (`pagoDelMes`, en `src/domain/consultas.js`, con el criterio de Cobranzas y Deudores).

**Pendiente de pago.** "Ver sin emitir" arma la liquidación sin guardarla. Una emitida que todavía se debe se muestra "Emitida, pendiente de pago" y el administrador la ve como aviso en Inicio. Las pestañas de Propietarios por mes (A liquidar, Liquidados, Emitida sin pagar, Pagados con faltantes, Pagado) se calculan en `src/domain/propietarios-pestanas.js`.

**Instalable.** La app se puede instalar desde Chrome y Edge (`public/manifest.webmanifest`, íconos en `public/iconos/`, generados con `node scripts/iconos.mjs`). No hay service worker y el hosting responde `Cache-Control: no-cache`. En pruebas se llama "Caruso PRUEBAS".

**Adelantos.** El administrador o un empleado pueden agregar a una liquidación meses que el inquilino debe (`src/domain/adelantos.js`; si es un empleado, en el mismo lote nace una tarea de Carmencita `adel_<N°>` para el administrador): un movimiento de monto 0 deja el titular `adelantos` en negativo, y el cobro posterior de ese mes devuelve ahí la parte del propietario.

**Redondeo.** En pesos el neto a favor va siempre al múltiplo de $ 1.000 anterior (con menos de $ 1.000, $ 0) y el papel muestra solo ese importe. La diferencia pasa del propietario a honorarios con un movimiento `red-<N°>` de monto 0 (origen `ajusteHonorarios`) que se guarda y se anula junto con la liquidación; el saldo del propietario queda igual al neto. Las emitidas antes con `totales.<moneda>.redondeo` y `aPagar` se ven y se pagan como se firmaron. **Resumen total** (solo en la moneda con más de un contrato, `totales.<moneda>.variosAlquileres`): al pie del papel, los totales de todo el desglose; las liquidaciones guardan para eso `alquileres`, `expensas` y `reintegros`.

**Pagos.** Solo en la última liquidación vigente del propietario, con hasta 4 cuentas por vez (cualquiera, incluida la caja grande), en la moneda de cada cuenta y sin pasarse de lo pendiente. Antes de registrar, la app rehace lo pendiente desde los movimientos, avisa si no coincide y dice quién emitió la liquidación. Cada línea es un egreso con origen `liquidacion` y la parte del propietario, guardado en el mismo lote que el pago. Estados: Emitida → Pagada parcial → Pagada.

**Compensación entre cuentas** (`src/domain/compensacion.js`). Si se paga desde una cuenta donde el propietario no tenía esa plata, en el mismo lote va, por cada cuenta afectada, un movimiento `<egreso>-c-<cuentaId>` de origen `compensacion`: monto 0 y reparto `prop:<id>` ±x / `compensacion` ∓x (el saldo de la cuenta no cambia). La línea guarda sus ids en `pagos[].compensaciones` y se anulan junto con el pago; las crea solo el administrador. Al quedar el propietario en 0 se llevan a 0 todas sus cuentas; con un pago parcial, solo el negativo que dejó la línea. "Compensación entre cuentas" (Caja y bancos) se calcula de lo que hay de `compensacion` en cada cuenta y se salda con una transferencia de ese titular. Un arreglo a cargo del propietario figura "Pagado" cuando su liquidación quedó saldada, o una posterior que arrastró su saldo.

Nada con historia se borra: se marca `anulado` (PROJECT_RULES, regla 12).

## Conexión

- Proyecto de Firebase: `caruso-propiedades` (`src/firebase-config.js`, `../.firebaserc`).
- Administrador inicial: el UID de `ADMIN_INICIAL_UID` y `adminInicial()` en `../firestore.rules` (deben coincidir).
- Publicación: secreto `FIREBASE_SERVICE_ACCOUNT` en GitHub (`.github/workflows/firebase.yml`).

Los links de vista previa de cada pull request usan el proyecto `caruso-pruebas`, con datos de mentira: no tocan la base de la app publicada.

## Dos proyectos de Firebase

| | Proyecto | Cuándo se usa |
|---|---|---|
| Real | `caruso-propiedades` | App definitiva (`main`). Datos reales. |
| Pruebas | `caruso-pruebas` | Links de vista previa de cada pull request. Datos de mentira. |

`src/firebase-config.js` elige el proyecto con `VITE_ENTORNO` (`pruebas` o `produccion`); el workflow lo define solo.
Secretos de GitHub: `FIREBASE_SERVICE_ACCOUNT` (real) y `FIREBASE_SERVICE_ACCOUNT_PRUEBAS` (pruebas).
