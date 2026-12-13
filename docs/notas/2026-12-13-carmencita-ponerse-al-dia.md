# 13/12/2026 – Carmencita: ponerse al día y anunciar lo que viene

## El problema
Con arranque el 13/12, Hoy decía "Nada para hoy ni para los próximos 7 días": el motor solo miraba días desde el arranque (la revisión de deudores del 11/12 no existía), las renovaciones exigían cruzar los 60 días después del arranque, no corría si ya había corrido hoy y Hoy no anunciaba nada.

## Decisiones (criterio de Mariano)
- Por flujo programado, como máximo una tarea pendiente: la de la semana o la del mes en curso, si su día ya pasó. No se acumulan atrasos viejos.
- Renovación: todo contrato activo a 60 días o menos del final cuyo fin no pasó. Los vencidos sin renovar no generan tarea.
- Corre en cada apertura de la app, aunque `ultimaCorrida` sea hoy. Los ids fijos evitan duplicados.
- "Próximos 7 días" anuncia lo que se va a crear ("Se crea el lunes 14/12"), sin botones y sin guardarlo.

## Decisiones de implementación
- Un contrato que termina hoy todavía genera la renovación (la app lo da por vencido recién al día siguiente).
- Una tarea creada tarde un domingo vence el lunes: ahora se ve ya en "Atrasadas" y la cuenta el número de la C.
- Lo anunciado sale del mismo cálculo que el motor, corrido para cada uno de los 7 días siguientes.
- Sin cambios en `firestore.rules`, índices ni copia de seguridad.
- Se ajustaron dos textos de Configuración que quedaban falsos (qué crea sola y la confirmación de la fecha).

## Qué se crea al arrancar (con los datos de `tests/e2e/semilla.mjs` y los flujos de la versión 1)

| Flujo | Si se abre el domingo 13/12 | Si se abre recién el lunes 14/12 |
|---|---|---|
| Mejorar avisos | la del 7/12, atrasada (vence el 14); el lunes se suma la del 14: **quedan dos** | solo la del 14 |
| Revisión de deudores (11/12) | diciembre, atrasada | igual |
| Aumentos y ARCA (día 25) | nada | nada |
| Renovación | nada: los 7 contratos vigentes cruzan los 60 días el 30/12 | igual |
| Contratos vencidos sin renovar (no generan tarea) | 1 | 1 |

En la base real las cantidades dependen de los flujos cargados (activos, su día y quién se ocupa) y de los contratos.

## Límites
Ver `docs/pendientes.md`.

## Pruebas cambiadas a propósito
- `caru-motor.test.js`: "si ya corrió hoy, no hace nada", "los de antes del arranque quedan afuera" y ponerse al día período por período ya no valen.
- `flujo-carmencita.mjs`: los contratos que cruzaron antes del arranque ahora se crean; "Iniciar renovación" se prueba con un contrato cargado después de la corrida; después de 40 días hay como máximo una tarea por flujo; un domingo, lo creado tarde ahora sí muestra "Atrasada".
- `flujo-semana.mjs`: la "tarea de ayer" pasó a ser la del lunes de esta semana (un lunes, la de ayer es de otra semana y ya no se crea).
- Nueva: `flujo-carmencita-hoy.mjs`. `semilla.mjs`: `nueva()` acepta una hora.
