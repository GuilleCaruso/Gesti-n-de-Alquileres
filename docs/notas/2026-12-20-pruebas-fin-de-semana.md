# Pruebas de Carmencita en cualquier día de la semana (20/12/2026)

- `flujo-adelantos.mjs` y `flujo-carmencita.mjs` fallaban el domingo 20/12, también en `main`: lo que vence "hoy" pasa al lunes, que ya es la semana siguiente, y Hoy muestra solo la semana actual.
- Pruebas cambiadas: si la tarea o la tarjeta no está a la vista, pasan a la semana que corresponde. La app no se tocó. Mariano autorizó incluir `flujo-adelantos.mjs`.

## Cómo se probó
- Domingo real: las dos completas.
- Martes simulado (reloj de Playwright y de Node): las dos completas. Para eso se relajaron, solo durante la corrida, las dos comparaciones con la hora del servidor (última corrida del motor en las reglas y "deshacer el mismo día").
- Sábado: `flujo-adelantos` pasa simulado. `flujo-carmencita` no se puede simular: la hora del servidor del emulador no se mueve. `main` pasó en Actions el sábado 19/12.

## Ponytail-debt
No shortcut debt. Clean ledger.
