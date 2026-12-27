# Retrocesos, ventanas, links y buscador

26/12/2026. Etapa 1 de 4 de la mejora de uso y aspecto. Solo pantalla: no cambian cálculos, permisos, reglas ni datos guardados.

## Qué cambió

**Ventanas**
- Con una ventana abierta, Atrás (del navegador, del celular o la flecha de la barra) cierra solo la ventana. El siguiente Atrás recién cambia de pantalla. Lo mismo con el panel de Carmencita.
- Con datos escritos, Escape, clic afuera, Cancelar, Atrás y los links preguntan: "Seguir editando" / "Descartar". Sin datos, cierran directo.
- El teclado no sale de la ventana abierta, y al cerrarla vuelve a donde estaba. Una ventana cerrada no se alcanza con Tab. Es un diálogo con su nombre para los lectores de pantalla.

**Retrocesos**
- Los botones de volver dicen a dónde vuelven y van ahí, con el mes, los filtros y la altura de la página. Si se entró directo por un link, van a la lista.

**Links nuevos**
- Caja: titulares y movimientos. Cuentas de la familia: alquileres, contratos y gastos de una propiedad. Datos de una persona: ficha de propietario y cuenta de la familia. Contrato: cuenta corriente del inquilino.
- Además: Propietarios (en qué cuentas está, contratos, arreglos, gastos), Liquidaciones (el N°), Adelantos, Gastos (cuenta y cobros), Arreglos (cuenta, liquidación, cobros), Aumentos, Servicios, Cierre, historial de boletas, Inicio y Carmencita (de qué es el caso).
- Las filas en las que se puede hacer clic se abren con Enter.

**Buscador**
- Flechas y Enter para elegir, Escape para cerrar. Enter sin elegir abre el primero.
- Si lo escrito es el nombre de alguien, las personas van primero. Un propietario abre su ficha; el resto, sus datos.

## Cómo está hecho

- `ui/historial.js`: cada entrada del historial guarda su lugar y cuántas ventanas tapan la pantalla. Una ventana usa una sola entrada, aunque la reemplace otra; al cerrarla se saca. Es el único lugar que toca el historial: para ir a otra pantalla se usa `navegar()`, y para cambiar filtros, `cambiarDireccion()`. `navegar()` pregunta siempre antes de irse si hay algo sin guardar (una ventana o el asistente de Entrada), también cuando la app navega sola después de esperar al servidor. La pantalla se dibuja según `direccionActual()`, no según la barra del navegador: mientras se vuelve de un Atrás para preguntar, esa muestra otra cosa.
- `domain/rutas.js`: a dónde lleva cada titular y cada movimiento, y cómo se llama cada pantalla. Devuelve vacío si el usuario no puede verlo, y entonces queda el texto sin link.
- `ui/base.js`: `ventanaConDatos()` dice si se escribió algo. Un campo que solo cambia lo que se ve (las opciones de "Imprimir recibos") lleva `data-sin-datos`.

## Decisiones

- Un movimiento cuyo origen no está leído (un arreglo ya terminado, un renglón de la familia) lee ese único registro, y recién al tocarlo.
- Honorarios, "sin asignar", el saldo inicial y los retiros de honorarios no llevan a ningún lado: no hay pantalla a la que ir.
- Una transferencia lleva a la otra cuenta solo si el usuario puede verla. El empleado no llega a una cuenta reservada por ningún link.
- La ventana que reemplaza a un formulario con datos (una confirmación, el alta de un propietario desde la propiedad) también cuenta como "con datos".
- Si al cerrar una ventana se está guardando, la pregunta avisa que puede quedar guardado igual. No se bloquea la salida.
- Cambiar de pestaña, mes o filtro no cambia a dónde vuelve el botón.
- "Cancelar" en el editor de flujos de Carmencita también vuelve a donde se estaba.
- No hay links en las ventanas con datos a medio cargar ni en lo impreso. En "Datos de una persona", los accesos preguntan antes si hay cambios.

## Pruebas

- Nuevas: `flujo-retrocesos.mjs` y `flujo-links.mjs` (administrador en 1280 px y empleado en 390 px), `rutas.test.js` y casos en `busqueda.test.js`. `flujo-links` recorre las pantallas y abre un link de cada tipo: ninguno queda muerto.
- Cambiadas porque cambió lo pedido: `flujo-cerrar-ventana` (las dos fallas conocidas ahora son pruebas), las que cancelaban una ventana con datos escritos (`cancelarYDescartar`, en `ventanas.mjs`), `flujo-operacion` (la persona va primero en el buscador), `flujo-carmencita` (Cancelar vuelve a donde se estaba), `flujo-arreglos` y `flujo-inicio` (el texto ahora es un link) y `flujo-cargos` (espera a que se guarde antes de cambiar de pantalla).
- `cerrarVentana` ahora la cierra la app, no la prueba a mano: así el historial queda como en el uso real.

## Para probar a mano

- En Chrome y en Edge, con datos escritos en una ventana: tocar Atrás dos veces seguidas, rápido. Tiene que preguntar y no perder lo escrito.
- En el celular, el gesto de volver con una ventana abierta.

`/ponytail-debt`: sin atajos pendientes en el código.
