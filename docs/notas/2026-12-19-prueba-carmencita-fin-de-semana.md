# Prueba de Carmencita en fin de semana

- `flujo-carmencita.mjs` fallaba los sábados y domingos: la visita reprogramada para "mañana" cae el lunes y la vista Hoy muestra solo la semana actual.
- Prueba cambiada: si el día de la visita no está a la vista, pasa a la semana siguiente. La app no se tocó.
