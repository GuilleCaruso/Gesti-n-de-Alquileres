# Acceso a la página web

26/12/2026. Etapa 2 de 4 de la mejora de uso y aspecto. Solo pantalla.

## Qué cambió

- En el menú de usuario (el círculo de arriba a la derecha) hay "Página web", para administrador y empleado, en computadora y celular.
- El sitio se abre dentro de la app, encima de la pantalla en la que se estaba, con "Abrir en otra pestaña" y "Cerrar". Atrás y Escape también la cierran. Lo que se estaba haciendo queda igual.

## Por qué quedó dentro de la app

Se revisó el sitio el 26/12/2026: no manda `X-Frame-Options` ni `Content-Security-Policy`, no se escapa del recuadro, y funciona bien adentro (buscador, menú, links y versión de celular). Si algún día el sitio bloquea que lo muestren adentro, el recuadro queda vacío y sigue sirviendo "Abrir en otra pestaña".

## Cómo está hecho

- `ui/pagina-web.js`: el recuadro se crea al abrirla y se borra al cerrarla. Va con `sandbox` sin permiso para cambiar de página a la app, y es otro sitio: no puede leer nada de ella. No recibe ni de dónde se vino (`no-referrer`).
- `ui/historial.js`: navegar adentro del sitio deja entradas propias en el historial del navegador. Al cerrar, la app salta directo a la suya (`navigation.traverseTo`), para no dejar pasos de más. En un navegador sin esa función se usa `history.go`, y puede quedar algún paso de más.

## Decisiones

- Va en el menú de usuario y no como un botón más de la barra: en el celular la barra ya no tiene lugar.
- Si se navegó adentro del sitio, Atrás primero vuelve por las páginas del sitio y después la cierra: lo maneja el navegador y la app no se entera. "Cerrar" la cierra siempre.
- Con el teclado adentro del sitio, Escape es del sitio.

## Pruebas

- Nueva: `flujo-pagina-web.mjs` (administrador en 1280 px y empleado en 390 px), con un sitio inventado: no sale a internet. El sitio real se miró a mano en los dos tamaños.
- Cambiadas: en las pruebas con navegación propia, `ir` espera a que se cierre la ventana que se está guardando (`guardada`, en `ventanas.mjs`). Desde la etapa 1, irse antes pregunta si se descarta y no cambia de pantalla; por eso `flujo-mes` falló una vez en GitHub.

`/ponytail-debt`: sin atajos pendientes en el código.
