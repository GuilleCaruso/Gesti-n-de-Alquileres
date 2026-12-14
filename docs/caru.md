# Carmencita — asistente de flujos de trabajo (módulo Caru)

Estado: **versión 3, aprobado por Guillermo (10/12/2026)**; **etapas 1 a 6 implementadas** (11/12/2026, ver `notas.md`). Incorpora la revisión del arquitecto y las decisiones de Guillermo (sección 8). Respeta `PROJECT_RULES.md`: si algo de acá choca con esas reglas, mandan las reglas y se consulta.

---

## 1. Decisiones de partida

| # | Tema | Decisión |
|---|---|---|
| 1 | Servidor | Versión 1 **sin servidor**: Carmencita genera las tareas y revisa los plazos cuando alguien abre la app. La lógica va en funciones puras (`domain/caru.js`) para poder moverla después a un servidor (plan Blaze) sin rehacerla. |
| 2 | Regla 23 | Carmencita gestiona **tareas** de tasación y ventas y una **memoria de ventas** propia (leads). No crea propiedades en venta. La regla 23 no cambia (anotado en `notas.md`). |
| 3 | Plazos | Días corridos. Si un plazo cae **domingo**, pasa al lunes. El sábado es laborable. |
| 4 | Contratos al arrancar | (Cambiado el 13/12/2026) La renovación automática toma **todo contrato activo a 60 días o menos del final** cuyo fin no pasó, haya cruzado la marca antes o después del arranque. Los vencidos sin renovar no generan tarea. También se puede iniciar a mano desde la ficha, con el mismo id. |
| 5 | Fin de cada flujo | Tasación sin respuesta tras 3 seguimientos → **lead inactivo**. Renovación aceptada → los pasos de papeles de la renovación (redacción, firmas, avisos a las dos partes). Entrega de llaves → la resuelve Administración y queda registrado quién hizo qué y cuándo. El depósito siempre se entrega al propietario. |
| 6 | Reparaciones | Se arrancan a mano (desde el arreglo o desde Carmencita). Id fijo `rep_<arregloId>`. |
| 7 | Recurrentes | Avisos de portales: lunes. Aumentos del mes siguiente: día 25 (cambiado el 13/12/2026; antes, día 1). Deudores: día 11. Facturación ARCA: día 25, al administrador, que la **deriva**. Liquidaciones: checklist que se arranca a mano. |
| 8 | Dispositivo | Computadora. Para las visitas de tasación, una **planilla imprimible** con los mismos campos que después se cargan en la app. |
| 9 | Grupos | Editables por el admin en Usuarios. En la versión 1, uno solo: "Administración". |
| 10 | Editor | Pasos con pregunta, tipo, responsable, plazo y destino de cada respuesta. Los arranques automáticos (renovación) quedan fijos en la app; sus pasos sí se editan. |
| 11 | Visibilidad | Los usuarios activos ven **todos** los casos y tareas, Tasación incluida. Un flujo puede marcarse "Solo lo ve el administrador" (campo `soloAdmin`, el mismo patrón que en cuentas y movimientos); en la versión 1 ninguno lo está. La memoria de ventas la ven y usan todos los usuarios activos. |
| 12 | Tareas del grupo | Responder una tarea del grupo la **toma** automáticamente (en la misma escritura). Para cambiarle la fecha, primero hay que tomarla. |
| 13 | Alerta de 3 | Solo cuentan las postergaciones que hace una persona ("Reprogramar"). Los "No → recordatorio en N días" del flujo no cuentan. |
| 14 | Forma de trabajo | Un PR para las etapas 1 a 6, como en el PR #24 (anotado en `notas.md`). |

## 2. Cómo funciona

- **Flujo** = la receta que edita el admin (por ejemplo, "Tasación"). Es un dato, no código.
- **Caso** = cada vez que se usa la receta ("Tasación – Av. Rivadavia 1200"). Guarda una copia de los pasos con los que arrancó, así editar el flujo no rompe los casos en curso.
- **Tarea** = el paso pendiente de un caso, con fecha y responsable. Es lo que aparece en "Hoy" y lo que pregunta Carmencita.
- **Evento** = cada cosa que pasó en un caso: una respuesta, un cambio de fecha, una derivación, un cierre. Solo se agregan, nunca se cambian ni se borran (regla 12).

Al responder, el motor lee el paso y su destino y, en **una sola escritura**, marca la tarea como hecha, agrega el evento y crea la tarea siguiente o cierra el caso.

## 3. Modelo de datos (Firestore)

Los nombres técnicos conservan el prefijo caru; el nombre visible es Carmencita.

### `config/grupos` (escribe solo el admin)
`{ grupos: { administracion: { nombre: "Administración", miembros: [uid, …] } } }`

### `config/caru`
`{ fechaArranque: "aaaa-mm-dd", ultimaCorrida: "aaaa-mm-dd" }`.
- El admin escribe todo. `fechaArranque` no se puede adelantar una vez puesta: si no, el motor generaría de golpe todas las renovaciones atrasadas.
- El empleado puede cambiar **solo** `ultimaCorrida` (más `actualizadoPor` y `actualizadoEn`), y solo con el día de hoy en Argentina según el servidor.
- Bloque propio en las reglas: se agrega `id != 'caru'` al bloque general de `config`.
- Sin `fechaArranque`, el motor no genera nada.

### `caruFlujos/{id}` (escribe solo el admin; nunca se borran, se desactivan)
```
{ nombre, descripcion, activo, version, soloAdmin: bool,
  arranque: 'manual' | 'recurrente' | 'renovacion' | 'reparacion',
  recurrencia?: { frecuencia: 'semanal'|'mensual', dia, responsable: Responsable },
  pasos: [Paso], actualizadoPor, actualizadoEn }

Paso = { id, titulo, pregunta,
  tipo: 'sino'|'fecha'|'fechaHora'|'texto'|'monto'|'usuario'|'opciones'|'formulario'|'checklist'|'tilde',
  opcional?: bool,                       // la respuesta puede quedar vacía: igual deja su evento y sigue por `luego`
  campos?: [{ id, etiqueta, tipo: 'texto'|'numero'|'monto'|'fecha'|'telefono', obligatorio }],  // formulario
  crearLead?: bool,                      // formulario que crea o vincula el lead
  opciones?: [{ valor, destino: Destino }],
  items?: [texto],                       // checklist
  enlace?: { modulo: 'contratos'|'arreglos'|'cobranzas'|'aumentos'|'deudores'|'propietarios'|'gastos', accion?: 'nuevo'|'editar' },
  responsable: Responsable,
  plazo: { dias, desde: 'creacion'|'pasoAnterior'|'respuesta:<pasoId>'|'finContrato' },   // finContrato admite días negativos
  si?: Destino, no?: Destino, luego?: Destino,
  reintentos?: { max, cadaDias, alAgotar: Destino } }

Responsable = { tipo: 'admin'|'grupo'|'usuario'|'iniciador'|'respuesta', valor? }
Destino = { accion: 'ir', paso }
        | { accion: 'recordatorio', dias }        // lo posterga el motor; no suma a la alerta
        | { accion: 'reprogramar' }               // pide una fecha nueva a la persona; suma a la alerta
        | { accion: 'terminar', resultado, lead?: 'inactivo'|'convertido' }
```
- `tipo: 'usuario'` es **un usuario de la app** (quién va a la firma). Un técnico o una persona de afuera es `texto`.
- **Solo lo ve el administrador** (`soloAdmin`): es una opción del editor, solo para flujos con `arranque: 'manual'`; el editor no la ofrece en recurrentes, renovación ni reparación (a esos casos los crea el motor o un empleado, que no podrían crearlos). En esos flujos el editor fija el responsable `admin` en todos los pasos.
- **Plazo vencido al arrancar:** si al iniciar un caso a mano la fecha de un paso ya pasó (por ejemplo, el paso de −45 días en un contrato a −30), la tarea vence **hoy** y se marca "atrasada".

### `caruCasos/{id}`
```
{ flujoId, flujoVersion, pasos: [copia], titulo, soloAdmin, grupo?,
  estado: 'abierto'|'cerrado'|'cancelado', resultado?,
  origen: { tipo: 'manual'|'recurrente'|'renovacion'|'reparacion', id? },
  contractId?, arregloId?, leadId?, creadoPor, creadoEn }
```
- Ids fijos para que no se dupliquen: `renov_<contractId>_<fin>` (automático y a mano), `rep_<arregloId>`, `rec_<flujoId>_<aaaa-mm>` (mensual) y `rec_<flujoId>_<aaaa-Wss>` (semanal). Si cambia el día de una recurrente, no se crea un segundo caso en el mismo período.
- Después de creado no cambian `pasos`, `flujoId`, `origen`, `creadoPor` ni `creadoEn`. Solo el admin cancela un caso.
- Reglas: la copia de `pasos` se valida solo como lista con tamaño máximo, para no gastar expresiones.

### `caruCasos/{id}/eventos/{auto}` (solo se crean)
`{ tareaId?, pasoId?, tipo: 'respuesta'|'reprogramacion'|'derivacion'|'toma'|'deshacer'|'cierre'|'cancelacion'|'pedidoAyuda', valor?, por: uid, en: request.time }`. La lectura hace un `get()` del caso padre para respetar `soloAdmin`.

### `caruTareas/{id}`
```
{ casoId, pasoId, titulo, pregunta, soloAdmin, grupo?, responsableUid: uid | null,
  vence: 'aaaa-mm-dd', hora?, atrasada?: bool,
  estado: 'pendiente'|'hecha'|'cancelada', respondidaPor?, respondidaEn?,
  reprogramaciones: n, alerta: bool, intento? }
```
- `responsableUid` **siempre se escribe** (en `null` si es del grupo sin tomar): una consulta por `null` no encuentra documentos que no tengan el campo.
- **Tomar:** se cambia solo `responsableUid`, de `null` a uno mismo, siendo miembro del grupo. Si dos la toman a la vez, la segunda escritura la rechaza la regla.
- **Reprogramar:** el responsable cambia solo `vence`, `reprogramaciones` (anterior + 1) y `alerta` (= reprogramaciones ≥ 3).
- **Derivar** (admin): cambia `responsableUid`, con su evento.
- **Responder:** en un lote, la tarea pasa a `hecha`, se escribe el evento y se crea la tarea siguiente o se cierra el caso. **Límite conocido:** la base no puede verificar que la tarea siguiente sea la que dice el flujo; lo garantiza la app (se anota en `notas.md`).
- **Deshacer una respuesta** (regla 5): la tarea vuelve a `pendiente`, la siguiente pasa a `cancelada` y queda un evento. El empleado puede deshacer lo suyo y del mismo día; el admin, siempre.

### `caruLeads/{id}` (leen y escriben los usuarios activos; nunca se borran)
`{ direccion, contacto: { nombre, telefono }, origen: 'tasacion'|'manual', estado: 'activo'|'inactivo'|'convertido', motivo, casos: [casoId] }`, con notas en la subcolección `caruLeads/{id}/notas/{auto}` (solo se crean, con `por` y `en`). El teléfono del contacto lo ven todos. El lead lo ven todos aunque lo haya creado un flujo "Solo lo ve el administrador". No crea propiedades (regla 23).

Carmencita no duplica datos de otros módulos (regla 8): guarda ids (`contractId`, `arregloId`) y solo lo que esos módulos no tienen (presupuesto, aprobación del propietario, lecturas de medidores).

## 4. Permisos (`firestore.rules`, regla 16)

| | Admin | Empleado |
|---|---|---|
| Flujos, grupos, `fechaArranque` | Edita | Lee |
| `config/caru.ultimaCorrida` | Sí | Sí, solo con el día de hoy |
| Casos y tareas que no son soloAdmin (todos los de la versión 1, Tasación incluida) | Ve y responde todo; deriva y cancela | Ve todo; crea, responde, toma y reprograma según la sección 3 |
| Casos y tareas "Solo lo ve el administrador" (flujos futuros) | Sí | No los ve ni los crea |
| Eventos | Crea a su nombre | Crea a su nombre, en casos que ve |
| Memoria de ventas (leads y notas) | Lee y escribe | Lee y escribe |
| Perfiles del equipo (nombre, mail, rol, activo) | Lee y modifica | Lee; no modifica |
| Borrar | Nunca | Nunca |

**Consultas:** las del empleado llevan el filtro que exige la regla (`soloAdmin == false`); si no, la base las rechaza enteras.

**Límites de Firestore a respetar:**
- 1.000 expresiones por regla;
- 10 lecturas de otros documentos por escritura suelta y 20 por lote: perfil, `config/grupos` y caso. El motor escribe **un lote o una transacción por caso**, nunca todo junto, y se mide en el emulador.

## 5. Motor sin servidor

Corre en el navegador de cualquier usuario activo **cada vez que abre la app** (desde el 13/12/2026; antes, una vez por día):

1. **Recurrentes:** por cada flujo, como máximo **una** tarea: la de la semana en curso (semanal) o la del mes en curso (mensual), si su día ya pasó o es hoy. Las semanas y los meses anteriores no se acumulan. El día puede ser anterior a la fecha de arranque. Si el próximo día hábil ya nace la siguiente (un domingo, con las de los lunes), la anterior no se crea.
2. **Renovación:** todo contrato activo con `fin − 60 días ≤ hoy ≤ fin`, sin una renovación abierta.
3. Cada caso se crea con una transacción por su id fijo (`get`: si existe, abierto o cerrado, sigue de largo): correrlo muchas veces no duplica. Si la fecha cae domingo, vence el lunes; lo creado tarde queda marcado como atrasado, y se muestra así desde el día en que vence (nunca antes).
4. Al terminar sin errores, anota `ultimaCorrida = hoy` si todavía no estaba. Ya no decide si el motor corre. **No se silencia ningún error.**

**Lo que viene (no se guarda):** Hoy muestra (en el calendario, punteado) lo que los flujos programados van a crear esos días, calculado al vuelo con el mismo motor, con la leyenda "Se crea el lunes 14/12" y sin botones. "Mías" son las del usuario y las de sus grupos.

El motor nunca crea casos soloAdmin (la opción es solo para flujos con `arranque: 'manual'`), por eso el empleado puede leer cada id que verifica.

**Avisos dentro de la app:**
- **Hoy** y el **badge** comparten una escucha de las tareas pendientes (desde el 14/12/2026 sin tope de fecha: el empleado, todas las que puede ver; el administrador, todas). Cada pantalla filtra: el badge cuenta las mías que vencen hasta hoy.
- **Aviso en pantalla** cuando llega una tarea nueva.
- **Notificación del navegador**, si se permite y la app está abierta.
- **Alerta:** la tarea queda en rojo para todos, y la lista "Alertas" la ve solo el administrador.

**Índices** (`firestore.indexes.json`, en la misma etapa que su consulta; el emulador no los exige, así que se prueban en el link):

| Pantalla | Consulta | Índice |
|---|---|---|
| Hoy, badge y casos del panel (empleado) | soloAdmin == false, estado == pendiente; filtro en pantalla | — (dos igualdades) |
| Hoy del admin | estado == pendiente; filtro en pantalla | — |
| Casos del empleado | soloAdmin == false, estado, ordenado por fecha | compuesto |
| Casos cerrados | estado en [cerrado, cancelado], por fecha, con límite (el empleado suma soloAdmin == false) | (estado, creadoEn) y (soloAdmin, estado, creadoEn) |
| Resumen del mes → Uso | eventos de todos los casos con `en` dentro del mes (solo admin) | índice de `eventos.en` para toda la colección (`fieldOverrides`) |

## 6. Pantallas

- **Carmencita → Hoy** (todos; desde el 14/12/2026 es un calendario, antes una lista): semana de lunes a domingo, con flechas y "Esta semana", o mes. Las atrasadas van arriba, en una franja roja, con "desde el dd/mm". Una tarjeta por tipo (flujo), responsable y día, con un color por tipo (rojo y naranja no se usan); un flujo nuevo recibe uno solo. Las que todavía no existen van punteadas y sin botones. Deudores (con la cantidad de deudas) y aumentos llevan a su pantalla y tienen además "Responder"; las demás abren sus tareas. Cada tarea abierta es una tarjeta con la pregunta de Carmencita ("¿Enviaste la tasación al propietario?"), sus botones o campos, y además Reprogramar, Tomar (si es del grupo), Ver caso y, si tiene, el acceso directo al módulo. Responder pide confirmación o muestra "Deshacer" (regla 5). El administrador tiene un selector "Mías / de cada persona / Todos" y la lista de **Alertas**.
- **Carmencita → Casos:** abiertos y cerrados, con filtros; "Ver caso" muestra los eventos.
- **Carmencita → Nuevo:** arranca un flujo manual. Los flujos "Solo lo ve el administrador" aparecen solo para el admin.
- **Carmencita → Ventas** (todos): leads activos, inactivos y convertidos; reactivar un lead y arrancar una tasación nueva. A un empleado no se le abren los casos que no puede ver ("Solo lo ve el administrador").
- **Carmencita → Flujos** (admin): el editor (lista de pasos, tipo, responsable, plazo, destino de cada respuesta, reintentos, reordenar, activar o desactivar, y la opción "Solo lo ve el administrador"). Valida que cada "ir a" apunte a un paso que existe y avisa si un paso queda inalcanzable.
- **Planilla de tasación:** "Imprimir planilla de visita" arma una hoja A4 con los campos del formulario de la visita.
- **Integraciones:** "Iniciar renovación" en la ficha del contrato; "Seguir con Carmencita" en el arreglo; la campana de arriba (hasta el 14/12/2026, un botón verde con una "C"), que abre el panel (pestañas Hoy, Casos y Ventas, "+ Nuevo" y el selector "Mías / Todas" del administrador; Hoy es la agenda por día con las mismas tarjetas del calendario) (desde el 13/12/2026 reemplaza a la tarjeta "Carmencita: hoy" de Inicio y a la entrada del menú).
- **Usuarios:** edición de grupos (etapa 1).
- **Configuración** (solo admin): fecha de arranque de Carmencita; no se puede adelantar una vez puesta (etapa 3).

## 7. Flujos de la versión 1 (se cargan como datos)

En el código no van nombres ni UID de personas (regla 17). La carga inicial pide al admin el responsable de cada flujo; por defecto, "el administrador" o "el grupo Administración".

### Tasación (manual, la ven y usan todos; responsable: el administrador)
1. **Pedido** (formulario, `crearLead`): dirección, contacto (nombre, teléfono), tipo de propiedad y motivo (venta, alquiler, sucesión).
2. **Fecha y hora de la visita** → recordatorio para ese día.
3. **¿Se hizo la visita?** Sí → 4. No → reprogramar.
4. **Datos de la visita** (formulario = la planilla): m² cubiertos y totales, ambientes, dormitorios, baños, antigüedad, estado, cochera, servicios, observaciones y valor estimado.
5. **¿Está el informe?** (plazo: 2 días desde la visita). Sí → 6. No → recordatorio en 1 día.
6. **¿Enviaste la tasación al propietario?** Sí → 7 (en 3 días). No → recordatorio en 1 día.
7. **¿Respondió el propietario?** Sí → 8. No → reintento cada 3 días, máximo 3; al agotarse, terminar "Sin respuesta" con el lead **inactivo**.
8. **¿Qué decidió?** (opciones): Trabaja con nosotros → terminar "Aceptada", lead convertido · No → terminar "No aceptó", lead inactivo · Lo piensa → recordatorio en 7 días.

### Renovación y entrega de llaves (automática a 60 días o a mano; responsable: grupo Administración)
1. (fin −60) **¿El propietario renueva?** Sí → 2. No → E1.
2. **¿A qué precio?** (monto) → 3.
3. (fin −45) **¿El inquilino acepta renovar en esas condiciones?** Sí → 4. No → E1.
4. **¿Está redactado el contrato nuevo?** Sí → 5. No → recordatorio en 2 días.
5. **Fecha, hora y quién va a la firma** (usuario) → recordatorio para ese día.
6. **¿Firmaron las dos partes?** Sí → 7. No → reprogramar.
7. **Registrar la renovación en la app** (tilde + acceso a Contratos → editar): editando el mismo contrato (nueva fecha de fin y nuevo alquiler).
8. **¿Se avisó al propietario y al inquilino?** Sí → terminar "Renovado".

Entrega de llaves:
- E1. **Fecha, hora y quién va a la entrega** (usuario).
- E2. **¿Se hizo la inspección?** + estado de la propiedad (texto).
- E3. **Lecturas de medidores** (formulario: luz, gas, agua).
- E4. **¿Se recibieron las llaves?** Sí → E5. No → reprogramar.
- E5. (opcional) **¿Queda algo por resolver al final del contrato (descuentos, daños)?** (texto). El depósito siempre se entrega al propietario.
- E6. **Finalizar el contrato en la app** (tilde + acceso) → terminar "Entregado".

### Reparación (a mano, `rep_<arregloId>`; responsable: grupo Administración)
1. **¿Cuál es la causa?** (texto).
2. **Técnico** (texto) **y fecha de visita.**
3. **Presupuesto** (monto).
4. **¿El propietario aprobó?** (opciones): Sí → 5 · No → terminar "No aprobado" · Todavía no respondió → recordatorio en 2 días.
5. **¿El trabajo está terminado?** Sí → 6. No → recordatorio en 3 días.
6. **Pasar el arreglo a "Arreglado" en Arreglos** (tilde + acceso) → terminar "Resuelto".

### Recurrentes y checklists
| Tarea | Cuándo | Responsable | Pasos (checklist, editables) |
|---|---|---|---|
| Mejorar avisos publicados | Lunes | El que elija el admin | Revisar fotos y títulos · actualizar precios · dar de baja lo alquilado · responder consultas |
| Aumentos del mes siguiente | Día 25 | Grupo Administración | Cargar ICL/IPC · revisar Aumentos → Próximo mes · aplicar los que rigen el mes que viene · avisar por WhatsApp · imprimir notas |
| Revisión de deudores | Día 11 | Grupo Administración | Revisar Deudores · mandar reclamos · anotar promesas de pago |
| Facturación ARCA | Día 25 | El administrador (deriva) | Derivar · emitir facturas · confirmar |
| Liquidaciones del mes | A mano | Grupo Administración | Cobros del mes cargados · gastos y arreglos cargados · emitir liquidaciones · imprimir y firmar · avisar al administrador para pagar · retiro de honorarios |

## 8. Decisiones de Guillermo (10/12/2026)
1. **Perfiles del equipo.** Los empleados leen los perfiles (nombre, mail, rol y si está activo) pero no los modifican; modificar, solo el administrador.
2. **Tasación y memoria de ventas.** Las ven y usan todos los usuarios activos, incluido el teléfono del contacto. Tasación deja de ser "solo administrador"; los leads nunca se borran. El campo `soloAdmin` queda en el modelo y en el editor como la opción "Solo lo ve el administrador", para flujos futuros.
3. **Depósito.** Siempre se entrega al propietario: se saca el paso del depósito y en su lugar va un paso opcional de texto, "¿Queda algo por resolver al final del contrato (descuentos, daños)?".
4. **Renovación.** Se registra editando el mismo contrato; los papeles (redacción, firmas, avisos) se siguen en Carmencita.
5. **Pasos y planilla** de tasación y de las recurrentes: aprobados.
6. **Fecha de arranque de Carmencita:** se había fijado el lunes 14/12/2026; quedó cargada el **domingo 13/12/2026** (la pone el administrador en Configuración).

## 9. Fuera de alcance (versión 1)
WhatsApp o mail automáticos, servidor, adjuntos, arranques automáticos nuevos desde el editor, propiedades en venta (regla 23), depósitos en Caja y días hábiles con feriados.

## 10. Plan por etapas (un PR para las etapas 1 a 6; diseño aprobado)

| Etapa | Qué | Cómo se verifica en el link |
|---|---|---|
| 0 | Este diseño al repo (PR #29) | Aprobado por Guillermo |
| 1 ✅ | Grupos (la única pantalla: en Usuarios), colecciones, reglas (incluida la lectura de los perfiles del equipo), índices, motor puro (`domain/caru.js`) y copia de seguridad de las colecciones nuevas, incluidas las subcolecciones (`collectionGroup`) | Pruebas de reglas y de dominio; editar el grupo |
| 2 ✅ | Hoy, tarjeta de Carmencita (responder con confirmación o Deshacer, reprogramar, tomar, derivar), badge, avisos, tarjeta en Inicio, arranque manual y carga de los flujos de la versión 1 (eligiendo responsables) | Arrancar una reparación y recorrerla entera |
| 3 ✅ | Fecha de arranque de Carmencita en Configuración; motor diario (ponerse al día, recurrentes, renovación automática); "Iniciar renovación" desde el contrato y "Seguir con Carmencita" desde el arreglo | Un contrato que cruza los 60 días aparece en Hoy |
| 4 ✅ | Editor de flujos | El administrador crea un flujo y lo usa |
| 5 ✅ | Tasación con memoria de ventas, planilla imprimible, alertas de 3 reprogramaciones y vista de todos para el administrador | Una tasación sin respuesta termina como lead inactivo |
| 6 ✅ | Repaso: README, guías, `notas.md` y e2e de una semana simulada | Recorrido completo |

**Implementadas las etapas 1 a 6.** Lo que cambió respecto de este diseño al hacerlas:
- Etapa 4: el editor reemplaza al botón provisorio "Cambiar responsables" ("Quién se ocupa"). En renovación y reparación se editan solo los pasos. El día de las mensuales va de 1 a 28.
- Etapa 5: si el Pedido trae una dirección que ya está en Ventas, avisa y se agrega a esa ficha. La planilla se imprime desde la tarea, el caso o la ficha. No hay alta ni cambio de estado de fichas a mano.
- Etapa 6: la hoja de uso lista los casos abiertos "a hoy", aunque se baje un mes anterior.

## 11. Detalles de implementación (de la revisión del arquitecto)
1. Lectura de casos y tareas: la regla admite que el documento no exista (resource == null || esAdmin() || resource.data.soloAdmin == false), así el motor puede comprobar si un caso rec_ o renov_ ya existe.
2. Recordatorio y reprogramar: la tarea es la misma y sigue pendiente con otra fecha. El recordatorio del flujo (y el reintento) cambia solo vence (e intento), sin sumar a reprogramaciones; tiene su propia forma permitida en la regla. Reprogramar (persona) suma 1 y actualiza alerta.
3. Consultas del empleado: siempre con soloAdmin == false. Índices: (soloAdmin, responsableUid, estado, vence) y (soloAdmin, grupo, responsableUid, estado, vence). Reemplazan los de la tabla de la sección 5.
4. Deshacer la respuesta que cerró un caso: en el mismo lote el caso vuelve a abierto, sin resultado. Solo se puede deshacer si la tarea siguiente sigue pendiente (o si la respuesta cerró el caso).
5. Cancelar un caso (solo admin): en el mismo lote, sus tareas pendientes pasan a cancelada, con su evento.
6. Crear casos: la regla comprueba con un get de caruFlujos que el soloAdmin del caso sea igual al del flujo; las tareas, que su soloAdmin sea igual al del caso. Dentro del límite de 20 lecturas por lote.
7. Derivar: una tarea soloAdmin no se puede derivar a un empleado.
8. La respuesta se guarda solo en el evento (regla 8). La tarea guarda estado, respondidaPor y respondidaEn; "Ver caso" y la tarjeta leen la respuesta del evento.
9. El editor no permite el responsable "iniciador" en flujos recurrentes ni de renovación.
10. Renovación: el motor saltea los contratos que ya tienen un caso de renovación abierto (aunque haya cambiado la fecha de fin), con una consulta de casos abiertos de origen renovación.

## 12. Medición de uso (para decidir después dónde sumar IA)
- `caruTareas` lleva `creadaEn == request.time` (hora del servidor). Etapa 1.
- En cada tarjeta de tarea, un botón **"Carmencita, esto me cuesta"**: un clic más un texto opcional de una línea; se guarda como evento de tipo `'pedidoAyuda'` en `caruCasos/{id}/eventos` (mismas reglas que los demás eventos). Sin pantalla aparte. Etapa 2.
- En el Excel del "Resumen del mes" (solo admin), hoja **"Uso de Carmencita"**, calculada de los eventos del mes (nada se guarda aparte): por flujo y paso, cantidad, mediana de días entre creada y respondida, reprogramaciones, respuestas "No" y pedidos de ayuda (con su texto); y los casos abiertos hace más de 14 días. Etapa 6.
