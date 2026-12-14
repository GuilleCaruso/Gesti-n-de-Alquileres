# 13/12/2026 – Carmencita: el domingo, lo que vence el lunes no está atrasado

## El problema (en producción, domingo 13/12 a las 22:33)
"Atrasadas (11)" con tareas fechadas 14/12, y creada la de "Mejorar avisos" del 7/12.

## La causa (no era UTC)
`casoRecurrente` y `vencimiento` mandan lo que se crea tarde a `habil(hoy)` (domingo → lunes 14) con `atrasada: true`, y `estaAtrasada` comparaba contra `habil(hoy)`. Pasaba a cualquier hora del domingo. Si la app hubiera creído que era 14/12, habría creado la de avisos del 14 y no la del 7.

## Dónde se calcula "hoy" (revisado en todo `app/src`)
| Función | Usa | Qué alimenta | ¿Falla de 21 a 24 h? |
|---|---|---|---|
| `hoyIso` / `periodoActual` (`ui/base.js`) | hora de la computadora | Cobranzas, fecha del cobro, recibos, caja, gastos, arreglos, liquidaciones, aumentos, importar, copia, Carmencita | No, con la computadora en hora argentina |
| `fechaPosteriorAHoy`, `cargadoHoy` (`domain/permisos.js`) | UTC-3 fijo | tope de la fecha de cobro, anular o deshacer "lo de hoy" | No |
| `diaDe` (`domain/caru.js`) | UTC-3 fijo | fechas de casos y eventos de Carmencita | No |
| `limitesDelMes` (`domain/caru-uso.js`) | UTC-3 fijo | hoja "Uso de Carmencita" | No |
| `deudaDesde` (`domain/consultas.js`) | hora de la computadora (alta del contrato) | Deudores | No, igual condición |

No hay ningún "hoy" calculado con `toISOString()`. El único `toISOString()` de la hora actual es la marca interna del archivo de copia (es un instante, no una fecha).

## Decisiones
- Atrasada: vencida (`vence < hoy`), o creada tarde y ya en su día. Lo creado tarde un domingo se ve en "Próximos 7 días" y no suma en el número de la C; el lunes pasa a "Atrasada".
- Una recurrente no se crea si el próximo día hábil ya nace la siguiente. En la práctica es el domingo: las semanales de los lunes, y las mensuales del día 1 cuando el mes termina en domingo.
- Las demás se siguen poniendo al día el domingo (deudores del 11, o una semanal de martes a sábado): vencen el lunes.
- Descartado: no crear lo anterior a la fecha de arranque (dejaba afuera deudores del 11/12).
- No se hizo la función única "hoy en Argentina": la causa no estaba ahí y habría tocado la fecha de cobros y recibos. Quedó en pendientes.
- No se escribe ni se migra nada. Las tareas ya creadas en producción quedan como están: se ven bien solas, y el lunes 14 figuran "Atrasada · 14/12" (su día, creadas tarde). La de avisos del 7/12 sigue ahí; se responde o la cancela el administrador.

## Límites
Ver `docs/pendientes.md`.

## Pruebas cambiadas a propósito
- `caru-hoy.test.js` y `caru-motor.test.js`: el domingo ya no hay atrasadas fechadas el lunes ni se crea la semanal de los lunes. Nuevas: sábado con semanal de viernes, sábado 31 con mensual del 30, domingo con mensual del 11 y con semanal de domingo.
- `flujo-carmencita-hoy.mjs`: el reloj del domingo pasó de las 12:00 a las 22:33.
- `flujo-carmencita.mjs` y `flujo-semana.mjs` usan el reloj real (la base exige el día real): ahora dicen qué se espera un domingo.
