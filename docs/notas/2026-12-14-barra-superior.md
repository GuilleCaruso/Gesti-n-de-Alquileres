# 14/12/2026 – La barra lateral pasa a una barra arriba

Pedido de Mariano (criterio ya decidido). No cambian las rutas, el buscador global, lo que se imprime, los datos ni `firestore.rules`. **Sin mergear: lo revisa Guillermo en la vista previa.**

## Qué cambia

- Se saca la barra lateral (238 px). Queda una sola barra arriba: logo (lleva a Inicio), buscador, Cobrar, Alquileres, Plata, Sistema, la campana de Carmencita y el usuario.
- Carmencita deja de ser la bola verde con la "C": es una campana con el mismo número naranja y el mismo panel.
- El tema y Salir pasaron al menú de usuario, con el nombre y el rol (antes al pie de la barra lateral).
- El contenido usa el ancho liberado.

## Decisiones

- El ancho máximo del contenido pasa de 1180 a 1420 px (1180 + los 238 de la barra lateral).
- El margen de 8 px del `body` se saca **solo en pantalla** (`@media screen`): la barra va pegada al borde y se gana alto. La impresión no cambia.
- La barra no suma alto (antes 69 px; lo mide `flujo-barra`).
- "PRUEBAS · datos de mentira", que estaba al pie de la barra lateral, va al lado del logo; en pantallas angostas dice "PRUEBAS" sobre el borde del logo.
- Hasta 600 px el buscador es una lupa que se despliega sobre toda la barra.
- Los desplegables se dibujan una sola vez: cuando llegan datos no se cierran.
- Elegir una sección cierra el desplegable; cambiar el tema lo deja abierto, para ver cómo quedó.
- Teclado: Enter o las flechas abren, flechas / Inicio / Fin recorren, Esc cierra y vuelve al ícono, Tab cierra y sigue.
- Íconos nuevos: campana, billete (Cobrar), llave (Alquileres), billetera (Plata), ajustes (Sistema) y salir.
- Se sacaron `--sidebar-fg` y `--sidebar-fg-muted` (sin uso) y la regla `.nav-item.active::before` (el pendiente que la nombraba se borró).

## Cortes que se arreglaron solos (`flujo-cortes`)

Con el ancho ganado, a 1366×768 dejaron de cortarse 14 puntos, que se sacaron de la lista de fallas conocidas: el buscador aplastado de Contratos, la última columna y los botones de fila de Cobranzas (administrador y empleado) y los de Aumentos → Próximo mes. No apareció ningún corte nuevo. Quedan las 9 ventanas.

## Pruebas cambiadas a propósito

- Nueva `tests/e2e/flujo-barra.mjs`, y `tests/e2e/menu.mjs` para usar la barra desde las pruebas.
- Usuarios, Caja, Gastos, Arreglos, Propietarios, Tema, Inicio y el calendario de Carmencita entran por el desplegable o por el menú de usuario.
- `flujo-carmencita-panel`: lo que comprobaba del botón verde de 44 px con la "C" ahora comprueba la campana de 40 px.
- `flujo-tema`: "la barra lateral sigue en #004E3F" pasa a "la barra de arriba es oscura en oscuro".
- `flujo-cortes` y `flujo-tema` suman Inicio a mano (ya no está en los grupos).
- `contraste.test.js`: se fueron los pares de la barra lateral. `menu.test.js`: grupos por rol, ninguna sección afuera e iniciales.
- Las pruebas y referencias de impresión no se tocaron.
