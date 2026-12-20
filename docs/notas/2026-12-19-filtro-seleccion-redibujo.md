# B8 intermitente: el redibujo perdía lo seleccionado en un filtro

- Causa (en la app): si llegaban datos mientras había texto seleccionado en un campo, el redibujo devolvía el cursor pero no la selección, y lo que se escribía se sumaba al texto viejo ("calle1").
- Cambio: `ui/shell.js` guarda y devuelve el comienzo y el final de la selección.
- Prueba cambiada (`flujo-correcciones.mjs`): B8 ahora fuerza el redibujo con el texto seleccionado. Las esperas de tiempo fijo del archivo pasaron a esperar el estado concreto.
