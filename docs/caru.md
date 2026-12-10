# Caru — asistente de flujos de trabajo

Estado: **propuesta para aprobar por Guillermo** (10/12/2026). Respeta `PROJECT_RULES.md`. Si algo de acá choca con esas reglas, mandan las reglas y se consulta.

---

## 1. Decisiones de partida (Mariano y Guillermo, 10/12/2026)

| # | Tema | Decisión |
|---|---|---|
| 1 | Servidor | Versión 1 **sin servidor**: Caru genera las tareas y revisa los plazos cuando alguien abre la app. La lógica queda en funciones puras para poder moverla después a un servidor (plan Blaze) sin rehacerla. |
| 2 | Regla 23 | Caru gestiona **tareas** de tasación y ventas, no propiedades en venta. Lleva una **memoria de ventas** propia (leads), separada del módulo Propiedades. La regla 23 no cambia; se anota en `notas.md`. |
| 3 | Plazos | Días corridos. Si un plazo cae **domingo**, pasa al lunes. El sábado es laborable. |
| 4 | Contratos al arrancar | La renovación automática toma solo los contratos que cruzan los 60 días **después** de la fecha de arranque de Caru. Para los que ya están más cerca, se puede iniciar la renovación **a mano** desde la ficha del contrato. |
| 5 | Fin de cada flujo | Tasación sin respuesta tras 3 seguimientos → **lead inactivo** en la memoria de ventas. Renovación aceptada → los pasos de un contrato nuevo (redacción, firmas, alta, avisos a las dos partes). Entrega de llaves → la resuelve Administración y queda registrado quién hizo qué y cuándo, incluido el depósito. |
| 6 | Reparaciones | El seguimiento se arranca **a mano** (desde un arreglo o desde Caru), y Caru acompaña los pasos. |
| 7 | Recurrentes | Avisos de portales: lunes, Juan. Aumentos: día 1. Deudores: día 11. Facturación ARCA: día 25, a Guillermo, que la **deriva**. Liquidaciones: checklist que se arranca a mano al empezar, para que no se olvide ningún paso. |
| 8 | Dispositivo | Computadora. Para tasaciones sin buena conexión, una **planilla imprimible** con los mismos campos que después se cargan en la app. |
| 9 | Grupos | Editables por el admin en Usuarios. En la versión 1, uno solo: "Administración" (Anto y Juan). |
| 10 | Editor | Pasos con pregunta, tipo de respuesta, responsable, plazo y qué pasa con cada respuesta. Los arranques automáticos (renovación) están fijos en la app; sus pasos sí se editan. |

## 2. Cómo funciona (idea central)

- **Flujo** = la receta, que Guillermo edita (por ejemplo, "Tasación"). Es un dato, no código.
- **Caso** = una vez que se usa la receta (por ejemplo, "Tasación – Av. Rivadavia 1200").
- **Tarea** = el paso pendiente de un caso, con fecha y responsable. Es lo que aparece en "Hoy" y lo que pregunta Caru.

Al responder una tarea (Sí/No, una fecha, un monto, un formulario), el motor mira el flujo y decide qué sigue: crear la tarea siguiente con su plazo, un recordatorio para dentro de N días o cerrar el caso con un resultado. Todo eso queda en el historial del caso, con quién lo hizo y cuándo (regla 12).

## 3. Modelo de datos (Firestore)

### `config/grupos` (escribe solo el admin)
`{ grupos: { administracion: { nombre: "Administración", miembros: [uid, uid] } } }`

### `config/caru` (escribe solo el admin, salvo `ultimaCorrida`)
`{ fechaArranque: "aaaa-mm-dd", ultimaCorrida: "aaaa-mm-dd" }`. Sin `fechaArranque`, el motor no genera nada.

### `caruFlujos/{id}` (escribe solo el admin)
```
{ nombre, descripcion, activo: bool, version: n,
  arranque: 'manual' | 'recurrente' | 'renovacion' | 'reparacion',
  recurrencia?: { frecuencia: 'semanal'|'mensual', dia: 1-7 | 1-31, responsable },
  pasos: [{ id, titulo, pregunta,
            tipo: 'sino'|'fecha'|'fechaHora'|'texto'|'monto'|'persona'|'opciones'|'formulario'|'checklist'|'tilde',
            campos?: [{ id, etiqueta, tipo, obligatorio }],   // formulario
            opciones?: [{ valor, siguiente }],                // opciones
            items?: [texto],                                  // checklist
            enlace?: { modulo: 'contratos'|'arreglos'|'cobranzas'|'aumentos'|'deudores'|'propietarios'|'gastos', accion?: 'nuevo' },
            responsable: { tipo: 'usuario'|'grupo'|'iniciador'|'respuesta', valor },
            plazo: { dias, desde: 'creacion'|'pasoAnterior'|'respuesta:<pasoId>' },
            si?: Destino, no?: Destino, luego?: Destino,
            reintentos?: { max: 3, cadaDias: 3, alAgotar: Destino } }],
  actualizadoPor, actualizadoEn }
Destino = { accion: 'ir', paso } | { accion: 'recordatorio', dias } | { accion: 'terminar', resultado, lead?: 'inactivo'|'convertido' }
```
Un flujo con casos abiertos no se borra: se desactiva. **Cada caso guarda una copia de los pasos con los que arrancó**, así que editar un flujo no rompe los casos en curso.

### `caruCasos/{id}`
```
{ flujoId, flujoVersion, pasos: [copia], titulo, estado: 'abierto'|'cerrado', resultado?,
  origen: { tipo: 'manual'|'recurrente'|'renovacion'|'reparacion', id? },
  contractId?, arregloId?, leadId?,
  participantes: [uid], grupos: [grupoId],          // para los permisos
  historial: [{ pasoId, accion, valor, por, en }],
  creadoPor, creadoEn }
```
Los casos automáticos usan **id fijo** para que no se dupliquen aunque dos personas abran la app a la vez: `renov_<contractId>_<fin>` y `rec_<flujoId>_<aaaa-mm-dd>`.

### `caruTareas/{id}`
```
{ casoId, pasoId, titulo, pregunta, vence: 'aaaa-mm-dd', hora?,
  responsableUid?, grupo?, tomadaPor?, 
  estado: 'pendiente'|'hecha'|'cancelada', respuesta?, respondidaPor?, respondidaEn?,
  reprogramaciones: n, alerta: bool,                 // alerta = 3 o más reprogramaciones
  intento?: n }
```

### `caruLeads/{id}` (memoria de ventas, solo el admin)
`{ direccion, contacto: { personaId? | nombre, telefono }, origen: 'tasacion'|'manual', estado: 'activo'|'inactivo'|'convertido', motivo, casos: [casoId], notas: [{ texto, por, en }] }`. No crea propiedades (regla 23). Tiene datos de contacto: los ve solo el admin.

No se duplican datos de otros módulos (regla 8): Caru guarda ids (`contractId`, `arregloId`) y lo que esos módulos no tienen (por ejemplo, el presupuesto o la aprobación del propietario). El costo del arreglo sigue en Arreglos.

## 4. Permisos (`firestore.rules`, regla 16)

| | Admin | Empleado |
|---|---|---|
| Flujos, grupos, fecha de arranque | Edita | Lee |
| Casos | Ve y edita todos | Ve y edita los que lo tienen como participante o son de su grupo |
| Tareas | Ve y responde todas; deriva | Ve y responde las suyas y las de su grupo; **toma** una del grupo (solo si nadie la tomó) |
| Reprogramar | Sí | Sí, en sus tareas |
| Memoria de ventas (leads) | Sí | No |
| Borrar | Nunca (casos y tareas se cancelan) | Nunca |

- Al **tomar** una tarea del grupo se usa una transacción: si dos la toman a la vez, solo uno gana.
- El empleado puede crear casos y tareas (de los flujos manuales y del motor), siempre a su nombre o a nombre del sistema.

## 5. Motor sin servidor

Corre en el navegador, como máximo **una vez por día**, la primera vez que alguien abre la app (`config/caru.ultimaCorrida`):

1. **Recurrentes:** para cada flujo recurrente activo, crea el caso del día si corresponde. Id fijo, y si cae domingo, el lunes.
2. **Renovación:** para cada contrato activo cuyo fin menos 60 días cae entre la fecha de arranque de Caru y hoy, crea el caso `renov_…` si no existe.
3. Los vencimientos **no se escriben**: "Hoy" consulta las tareas pendientes con `vence ≤ hoy`.

Como los ids son fijos, correrlo dos veces no duplica nada. Las funciones son puras (`domain/caru.js`), así un servidor futuro las puede llamar igual.

**Avisos dentro de la app:**
- **Badge** en "Caru" del menú: tareas mías y de mi grupo, sin tomar, que vencen hoy o antes.
- **Aviso en pantalla** cuando me llega una tarea nueva.
- **Notificación del navegador**, si el usuario la permite y la app está abierta en una pestaña.
- **3 reprogramaciones:** la tarea queda marcada en rojo para todos y aparece en "Alertas" solo para Guillermo.

## 6. Pantallas

- **Caru → Hoy** (todos): vencidas en rojo, hoy, y los próximos 7 días. Cada tarea es una tarjeta con la pregunta de Caru ("¿Enviaste la tasación al propietario?"), botones Sí/No o los campos que pida, y además Reprogramar, Tomar (si es del grupo), Ver caso y, si tiene, el acceso directo al módulo. Guillermo tiene un selector "Mías / de cada persona / Todos" y la lista de **Alertas**.
- **Caru → Casos:** abiertos y cerrados, con filtros, y el historial completo de cada caso.
- **Caru → Nuevo:** arrancar un flujo manual (Tasación, Reparación, Liquidaciones del mes…).
- **Caru → Ventas** (admin): la memoria de leads (activos, inactivos y convertidos), con la opción de reactivar uno y arrancar una tasación nueva.
- **Caru → Flujos** (admin): el editor. Lista de flujos; para cada uno, sus pasos con pregunta, tipo, responsable, plazo y destino de cada respuesta; reordenar, activar o desactivar. Antes de guardar, valida que cada "ir a" apunte a un paso que existe y avisa si queda algún paso inalcanzable.
- **Planilla de tasación:** "Imprimir planilla de visita" arma una hoja A4 con los campos del paso formulario, para completar a mano y cargar después.
- **Integraciones:** en la ficha del contrato, "Iniciar renovación"; en el arreglo, "Seguir con Caru"; en Inicio, una tarjeta "Caru: hoy" con las tareas del usuario.

## 7. Flujos de la versión 1 (se cargan como datos)

### Tasación (manual, responsable: Guillermo)
1. **Pedido** (formulario): dirección, contacto (nombre, teléfono), tipo de propiedad, motivo (venta, alquiler, sucesión). Crea o vincula el lead.
2. **Fecha y hora de la visita** → recordatorio para ese día.
3. **¿Se hizo la visita?** Sí → 4. No → reprogramar.
4. **Datos de la visita** (formulario = la planilla): m² cubiertos y totales, ambientes, dormitorios, baños, antigüedad, estado, cochera, servicios, observaciones y valor estimado.
5. **¿Está el informe?** (plazo: 2 días desde la visita). Sí → 6. No → recordatorio en 1 día.
6. **¿Enviaste la tasación al propietario?** Sí → 7 (en 3 días). No → recordatorio en 1 día.
7. **¿Respondió el propietario?** Sí → 8. No → nuevo intento cada 3 días, hasta 3. Al agotarse: terminar "Sin respuesta", lead **inactivo**.
8. **¿Qué decidió?** Trabaja con nosotros → terminar "Aceptada", lead convertido. No → terminar "No aceptó", lead inactivo. Lo piensa → recordatorio en 7 días.

### Renovación y entrega de llaves (automática a 60 días, o a mano; responsable: Administración)
1. (−60 días) **¿El propietario renueva?** Sí → 2. No → E1.
2. **¿A qué precio?** (monto) → 3.
3. (−45 días) **¿El inquilino acepta renovar en esas condiciones?** Sí → 4. No → E1.
4. **¿Está redactado el contrato nuevo?** Sí → 5. No → recordatorio en 2 días.
5. **Fecha, hora y quién va a la firma** → recordatorio para ese día.
6. **¿Firmaron las dos partes?** Sí → 7. No → reprogramar.
7. **Dar de alta el contrato nuevo** (tilde + acceso a Contratos → nuevo).
8. **¿Se avisó al propietario y al inquilino?** Sí → terminar "Renovado".

Entrega de llaves:
- E1. **Fecha, hora y quién va a la entrega.**
- E2. **¿Se hizo la inspección?** + estado de la propiedad (texto).
- E3. **Lecturas de medidores** (formulario: luz, gas, agua).
- E4. **¿Se recibieron las llaves?** Sí → E5. No → reprogramar.
- E5. **Depósito** (formulario): monto devuelto, descuentos y motivo. Queda en el historial con quién y cuándo.
- E6. **Finalizar el contrato en la app** (tilde + acceso a Contratos) → terminar "Entregado".

### Reparación (a mano, desde un arreglo o desde Caru; responsable: Administración)
1. **¿Cuál es la causa?** (texto).
2. **Técnico y fecha de visita.**
3. **Presupuesto** (monto).
4. **¿El propietario aprobó?** Sí → 5. No → terminar "No aprobado". Sin respuesta → recordatorio en 2 días.
5. **¿El trabajo está terminado?** Sí → 6. No → recordatorio en 3 días.
6. **Pasar el arreglo a "Arreglado" en Arreglos** (tilde + acceso) → terminar "Resuelto".

### Recurrentes y checklists
| Tarea | Cuándo | Quién | Pasos (checklist, editables) |
|---|---|---|---|
| Mejorar avisos publicados | Lunes | Juan | Revisar fotos y títulos · actualizar precios · dar de baja lo alquilado · responder consultas |
| Aumentos del mes | Día 1 | Administración | Cargar ICL/IPC · revisar Aumentos · aplicar · avisar por WhatsApp · imprimir notas |
| Revisión de deudores | Día 11 | Administración | Revisar Deudores · mandar reclamos · anotar promesas de pago |
| Facturación ARCA | Día 25 | Guillermo (deriva) | Derivar a quien corresponda · emitir facturas · confirmar |
| Liquidaciones del mes | A mano | Administración | Cobros del mes cargados · gastos y arreglos cargados · emitir liquidaciones · imprimir y firmar · avisar a Guillermo para pagar · retiro de honorarios |

## 8. Para confirmar con Guillermo
1. **Depósito en la entrega (E5):** en la versión 1 queda registrado en Caru, pero no mueve plata en Caja (hoy la app no lleva los depósitos en las cuentas). ¿Alcanza así?
2. **Campos de la planilla de tasación** (paso 4): ¿agregar o sacar alguno?
3. **Checklists de las recurrentes:** ¿están bien los pasos de la tabla?
4. **Fecha de arranque de Caru:** la pone Guillermo en Configuración.

## 9. Fuera de alcance (versión 1)
WhatsApp o mail automáticos, servidor, adjuntos, arranques automáticos nuevos desde el editor, propiedades en venta (regla 23), depósitos en Caja, días hábiles con feriados.

## 10. Plan por etapas (un PR para las etapas 1 a 6, después de aprobar este diseño)

| Etapa | Qué | Cómo se verifica en el link |
|---|---|---|
| 0 | Este diseño al repo (PR propio) | Guillermo lo lee y aprueba |
| 1 | Grupos, colecciones, reglas y motor puro (`domain/caru.js`), sin pantallas | Pruebas de reglas y de dominio; en Usuarios se edita el grupo |
| 2 | Hoy, tarjeta de Caru (responder, reprogramar, tomar, derivar), badge, avisos, tarjeta en Inicio, arranque manual y carga de los flujos de la versión 1 | Arrancar una tasación y recorrerla entera |
| 3 | Motor diario: recurrentes y renovación automática; "Iniciar renovación" desde el contrato y "Seguir con Caru" desde el arreglo | Un contrato que cruza los 60 días aparece en Hoy |
| 4 | Editor de flujos | Guillermo crea un flujo nuevo y lo usa |
| 5 | Memoria de ventas, planilla de tasación, alertas de 3 reprogramaciones y vista de todos para Guillermo | Una tasación sin respuesta termina como lead inactivo |
| 6 | Repaso: copia de seguridad con las colecciones de Caru, `notas.md` (regla 23), README, guías y e2e de una semana simulada | Recorrido completo |
