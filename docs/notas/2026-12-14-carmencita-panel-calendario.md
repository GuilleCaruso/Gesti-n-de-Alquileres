# Carmencita: panel con pestañas y Hoy como calendario

Pedido de Mariano (14/12/2026), antes de que el equipo empiece a usarla. Solo cambia cómo se muestra: no se tocaron el motor, `firestore.rules`, los índices ni cómo se guardan las tareas.

## Qué cambió

**Panel (bola "C").** Pestañas arriba: Hoy, Casos y Ventas, sin salir de la pantalla. "+ Nuevo" en el encabezado. Flujos queda solo en pantalla completa. "Abrir en pantalla completa" abre la pestaña que se está mirando. El administrador tiene el selector "Mías / Todas"; si no tiene nada propio y el equipo sí, dice "No tenés tareas. Hay N del equipo", con un botón "Todas".

**Hoy en pantalla completa.** Calendario de semana (lunes a domingo) o de mes. Las atrasadas van arriba, en una franja roja, con "desde el dd/mm". Una tarjeta por tipo, responsable y día.

## Decisiones

- **Tipo de tarea = flujo.** Colores: deudores azul, renovación violeta, aumentos verde, avisos turquesa, ARCA magenta, reparación marrón, tasación oliva, liquidaciones pizarra. Un flujo nuevo recibe uno de la paleta según su id (siempre el mismo, sin guardar nada). Ni rojo ni naranja.
- **Deudores y aumentos** llevan a su pantalla. Como se perdía la forma de marcarlas como hechas desde Hoy, además tienen un enlace chico "Responder".
- **Las demás tarjetas** abren sus tareas en el mismo lugar (en el panel, dentro del panel), con los botones de siempre y "Volver".
- **"N deudas pendientes"** es la cantidad de filas de Deudores (un contrato que debe cuenta una, aunque deba varios meses). Mientras cargan los cobros dice "Deudas: …".
- **Desde cuándo está atrasada:** la tarea no guarda la fecha original. Se calcula: en las recurrentes, con el período del caso y el día actual del flujo; en la renovación, con el fin del contrato y los días del paso. Si no se puede, se muestra la fecha de vencimiento.
- **Casos en el panel:** el paso y el responsable salen de las tareas. El empleado ahora lee todas las pendientes que ya podía ver (`soloAdmin == false`), sin tope de fecha, con una sola consulta por dos igualdades (sin índice nuevo). Lo mismo le da al calendario las semanas siguientes. El número del botón sigue contando solo lo de hoy.
- **Cambio de comportamiento que trae lo anterior:** el empleado recibe el aviso de tarea nueva aunque venza en más de 7 días (antes no). El administrador ya lo recibía.
- El panel recuerda la pestaña y el selector mientras la app está abierta.
- `anticipadas()` devuelve además el `flujoId`, solo para pintar la tarjeta.

## Límites (en `docs/pendientes.md`)

- Si cambió el día de una recurrente, el "desde" de una atrasada sale corrido.
- Las tarjetas anticipadas ("Se crea el…") llegan solo hasta 7 días, también en la vista de mes.
- El domingo, la semana que se muestra es la que termina: lo del lunes está en la semana siguiente.
- El calendario muestra lo pendiente; lo respondido se ve en Casos.

## Pruebas cambiadas

- Nuevas: `tests/domain/caru-calendario.test.js` y `tests/e2e/flujo-carmencita-calendario.mjs`.
- `flujo-carmencita-panel`: las tarjetas del panel son `.car-carta` (antes `.car-tarea`); para reprogramar o responder primero se abre la tarjeta; los accesos de abajo son ahora las pestañas; dos casos iguales del mismo día van en una tarjeta.
- `flujo-carmencita-hoy`: "Próximos 7 días" ya no es una lista; lo del lunes 14 se mira en la semana siguiente.
- `flujo-carmencita`: en Hoy se buscan tarjetas del calendario. Además, la lectura de los grupos ahora espera el valor (`cuandoSeVea`): fallaba en la PC de Mariano también con `main`, antes de este cambio.
- `flujo-cortes`: suma Carmencita en semana y mes. Los cortes a 320 px y en oscuro se miden en la prueba nueva.
