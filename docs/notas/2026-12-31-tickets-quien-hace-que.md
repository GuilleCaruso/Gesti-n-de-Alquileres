# Tickets: quién hace qué, desde las fichas y a Excel (31/12/2026)

Tercera y última parte del pedido de Mariano, después de [los tickets](2026-12-31-tickets.md) y [el cierre del día](2026-12-31-cierre-del-dia.md).

## Qué hace
- **"Quién hace qué"** (Tickets, solo administrador): por mes, cuántos tickets de cada tipo dejó cada persona. Tocar un número lleva a esos tickets.
- **"Ver tickets"** en la ficha del contrato, de la propiedad y de la persona: todos los suyos, de cualquier día y de cualquiera de la oficina.
- **"Bajar a Excel"**: todos los que cumplen el filtro, no solo los que ya se ven.
- La copia de seguridad ya incluía los tickets de los últimos 12 meses desde la primera parte.

## Decisiones
- Son cantidades y nada más: sin totales, sin puntajes, y las personas van por nombre, para que no se lea como un ranking.
- Entrando por una ficha, el empleado no ve "Mi día" sino todo lo de esa ficha. Sigue sin ver lo reservado: la base no se lo da.
- El Excel usa las columnas de la hoja "Tickets" de la copia y suma "Deshecho por": el ticket que lo deshizo puede quedar afuera del filtro.
- "Quién hace qué" lee los tickets del mes elegido al entrar, no antes. No hay reglas nuevas. Dos índices nuevos, para "Ver tickets" de una
  propiedad y de una persona como empleado (el del contrato va con el cierre del día). Sumar ahí persona, tipo o plata depende de que la base combine
  índices, como documenta Firebase: no se probó contra una base real (pendiente 119).

## Pruebas
`tickets-lista` (dominio) y `flujo-tickets` (e2e) suman lo nuevo. No cambia ninguna prueba que ya estaba.

## Límite conocido
Si algo que ve toda la oficina se deshizo con un movimiento reservado, el Excel del empleado no lo dice, igual que su pantalla y su hoja.
