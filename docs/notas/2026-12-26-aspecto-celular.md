# Aspecto, transiciones y celular

26/12/2026. Etapa 3 de 4 de la mejora de uso y aspecto. Solo pantalla: no cambia cálculos, permisos, reglas, datos guardados ni lo impreso.

## Qué cambió

1. **Líneas de las tablas.** La columna de botones era una fila flexible y no una celda: por eso la línea salía cortada. Ahora es una celda como las demás, en todas las tablas. En Personas pasaba lo mismo con los roles.
2. **Entrada de la pantalla.** Al cambiar de pantalla, la nueva entra con un movimiento de 0,16 s. No se repite cuando llegan datos, ni al filtrar, cambiar de pestaña o de mes. Ventanas, panel de Carmencita, menús, resultados y avisos usan el mismo ritmo (`--ritmo` en `styles.css`).
3. **"Reducir movimiento"** del sistema: no se mueve nada.
4. **Respuesta.** Botones, filas y pestañas cambian al pasar el mouse, al apretar y con el foco del teclado (borde naranja). Mientras se guarda, el botón que se tocó muestra que está trabajando, si tarda más de un instante.
5. **Carga y pantallas vacías** iguales en toda la app: qué pasa y qué hacer.
6. **Título de la pestaña**: la pantalla, el nombre de la persona o la dirección. Al imprimir vuelve el de siempre, porque el navegador lo pone arriba de la hoja y como nombre del PDF.
7. **Celular (hasta 600 px).** "$ 1.000" no se parte. Nada se sale de la pantalla. Todas las tablas se ven como tarjetas; en Cobranzas, Deudores y Contratos, con el número y el estado arriba, la propiedad, el importe grande y los botones abajo. Lo que se toca mide 40 px o más.
8. **Unificado**: encabezados, mes, buscador de la lista, filtros, tamaños de título y colores de estado. En una ventana larga, Cancelar y Guardar quedan siempre a la vista. Unos 500 estilos escritos en el HTML pasaron a clases.

## Cómo está hecho

- `ui/piezas.js`: `encabezado`, `elegirMes`, `buscadorLista`, `CARGANDO`, `vacia` y `noSeLeyo`. Una pantalla nueva las usa en lugar de escribir las suyas.
- `ui/al-dibujar.js`: después de cada dibujo junta el signo con el número y le anota a cada celda el título de su columna (de ahí salen las tarjetas). No toca `#printArea`, `.doc` ni el recibo.
- `ui/historial.js` avisa si la pantalla cambió o es la misma vuelta a dibujar.

## Decisiones

- Tarjetas en todas las tablas y no solo en las tres pedidas: era la forma de que nada se salga y de que se vea igual en toda la app.
- En Contratos la tarjeta entera abre el contrato, como la fila en la computadora: no se agregó un botón.
- Una celda sin dato ("—") no se muestra en la tarjeta.
- Quedan estilos en el HTML solo donde el valor se calcula, donde el código muestra u oculta algo, en una medida que se usa una sola vez y en lo impreso.
- El importe (`money`) no cambió: el signo y el número se juntan solo en pantalla.

## Límites

- En una tabla con el celular acostado (más de 600 px) se vuelve a ver la tabla, que se desliza de costado adentro de su recuadro.

## Pruebas

- Nueva: `flujo-aspecto.mjs`. Recorre todas las pantallas como administrador en 1280 px y como empleado en 390 px.
- Cambiadas: `ir` (el de `semilla.mjs` y el de las pruebas con navegación propia) espera a que se cierre la ventana que se está guardando (`guardada`, en `ventanas.mjs`). Desde la etapa 1, irse antes pregunta si se descarta; por eso `flujo-mes` falló una vez en GitHub.
- `flujo-cortes`: los nueve cortes conocidos (ventanas que se corrían de costado o con el botón de guardar debajo del borde) ya no existen, y la lista quedó vacía.
- `flujo-familia`: leía la caja antes de que llegara a la base lo que cargó el empleado (falló una vez en GitHub). Ahora espera a que esté.
- `flujo-carmencita-hoy`: recargaba la página en el mismo instante en que cerraba el panel, y se cancelaban entre sí. Ahora espera a que el panel termine de cerrarse.
- `flujo-impresion` compara lo impreso con las referencias, que no cambiaron.

`/ponytail-debt`: sin atajos pendientes en el código.
