# Servicios para pagar

Etapa 2 de 4 (26/12/2026). Tipo REGLAS: colección nueva y pantalla nueva. No cambia saldos, liquidaciones ni cobros.

## Cómo funciona

- Cada propiedad guarda `servicios` = `[{ tipo, nombre, tiene, paga, dia, desde, nro }]`. Sin renglón es "sin configurar". Se carga en **Propietarios → Servicios → Configurar** (tabla que se guarda sola, con filtro por propietario y "Sin configurar") o con **Configurar servicios** en la ficha (ahí van también los "Otro").
- **Servicios para pagar** sale en Inicio, en Hoy de Carmencita (pantalla y panel) y en la pantalla Servicios, igual para administrador y empleados.
- Se calcula, no se guarda una tarea. `pendientesFijos` (`domain/servicios.js`) no sabe de propiedades: sirve para cualquier gasto fijo (etapa 4).
- "Este mes no vino" queda en `serviciosNoVino` con quién y cuándo. Deshacer lo anula, no lo borra.

## Plan e impacto (graphify affected)

- `armarGasto`: "Nuevo gasto", complejo y sus pruebas. Solo suma un campo opcional.
- `gastoModal`: acepta datos ya completados; sin ellos es el de siempre.
- `hojasCopia`: dos hojas nuevas, solo si hay algo cargado.
- El menú tiene una sección más; Inicio y Carmencita, una tarjeta más (sin nada para pagar no aparece).

## Decisiones

- Lo que quedó sin pagar un mes sigue avisando al siguiente, con su mes. Al pagarlo desde el aviso, el gasto guarda `periodoServicio` (el mes que se debía) y resuelve ese mes, no el de la fecha. Un gasto cargado por otro camino cuenta para el mes de su fecha.
- `desde` es el día en que la inmobiliaria pasó a pagarlo: si ese mes el día de aviso ya había pasado, empieza el mes siguiente. Así, configurar muchas propiedades a fin de mes no llena la lista de atrasados falsos.
- "Sin configurar" en la tabla: le falta alguno de los seis servicios fijos. "Otro" no cuenta.
- Una propiedad en "Baja" no avisa.
- Los números de cuenta de luz, gas, agua y municipal son los de la ficha; para los demás se puede cargar uno en el servicio.
- Hasta que no llegan los gastos del servidor no se muestra nada: decir "falta pagar" sin saber llevaría a pagar dos veces.
- Los gastos de los últimos 12 meses se leen una vez por sesión y se conservan.

## Límites

- Se mira hasta 12 meses atrás.
- Si dos personas cambian a la vez los servicios de la misma propiedad, queda lo último guardado.
- Dos boletas del mismo servicio en un mes: la primera que se carga resuelve el aviso.
- Un pago de complejo hecho en enero por boletas de diciembre resuelve enero: diciembre sigue como atrasado hasta tocar "No vino" o pagarlo desde su aviso. Mirar antes de pagar de nuevo.
- Cambiar quién paga y volver a "Inmobiliaria", o cambiarle el nombre a un "Otro", empieza a avisar de nuevo desde ese día.
- La base controla el tamaño de la lista de servicios, no su contenido.

## Pruebas

- Dominio: `servicios.test.js`, y la copia en `copia.test.js`. Reglas: `servicios.test.js` (administrador, empleado, inactivo). E2E: `flujo-servicios`.
- Cambiadas porque hay una sección más en el menú: `menu.test.js` y `flujo-barra`.
- Reglas: `pagos` y `movimientos` no se tocaron, así que su margen no cambia.

## Arquitecto

Pidió dos arreglos (poder deshacer un "no vino" de meses anteriores; avisar si a un "Otro" le falta quién paga). Hechos. APROBADO.

## /ponytail-debt

Sin pendientes en el código.
