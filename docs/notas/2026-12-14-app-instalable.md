# App instalable (PWA) en Chrome y Edge

Pedido de Mariano (14/12/2026), con los criterios ya decididos.

## Cómo instalarla en una computadora de la oficina

1. Abrir https://caruso-propiedades.web.app en Chrome o Edge y entrar con el usuario de siempre.
2. Ir a Configuración → **Instalar en esta computadora** y aceptar.
3. Abrirla desde el menú Inicio o el escritorio ("Caruso Propiedades"); para dejarla fija, clic derecho en el ícono de la barra de tareas → Anclar.

Si no aparece el botón: en Chrome, menú ⋮ → "Transmitir, guardar y compartir" → "Instalar página como aplicación" (en Edge, ⋯ → "Aplicaciones" → "Instalar este sitio como una aplicación").

## Decisiones

- **Sin service worker.** Chrome y Edge actuales no lo piden para instalar. No hay ninguna copia guardada para usar sin conexión: la app instalada es la misma página en su propia ventana.
- **`Cache-Control: no-cache`** en Firebase Hosting para todo. Antes la base mandaba `max-age=3600`: una computadora podía seguir hasta una hora con la versión vieja. Ahora pregunta siempre si hay una nueva (si no la hay, no la vuelve a bajar). No se marcó `/assets` como "inmutable": un archivo que ya no existe devuelve `index.html`, y quedaría guardado como si fuera ese archivo.
- El código nuevo se toma al recargar o al volver a abrir. El **nombre y el ícono** de una app ya instalada Chrome los actualiza cada tanto, no en el momento.
- **Pruebas:** nombre "Caruso PRUEBAS" e ícono con fondo rojo y la palabra PRUEBAS (`vite-instalable.js` cambia el manifiesto al compilar con `VITE_ENTORNO=pruebas`). El favicon no cambia.
- El botón está en Configuración para los dos roles. Ya instalada, dice que está instalada. Abierta en una pestaña con la app ya instalada, el navegador no ofrece el botón: se ve la explicación del menú.
- Los íconos salen de `assets/logo-caruso.png` con `node app/scripts/iconos.mjs` (quedan en `app/public/iconos/`).
- No se tocaron las reglas, los datos ni nada de lo que se imprime.

## Cómo se verificó

- `tests/e2e/flujo-instalable.mjs`: Chrome lee el manifiesto sin errores y `Page.getInstallabilityErrors` (el chequeo de instalabilidad de las herramientas de Chrome) vuelve vacío; los íconos se sirven; no hay service worker; el botón.
- A mano, app compilada en `localhost`, con el Chrome 158 y el Edge 159 instalados: los dos disparan el ofrecimiento de instalar (`beforeinstallprompt`), sin errores; al cambiar `index.html`, recargar y volver a abrir muestran la versión nueva.
- El emulador de hosting no aplica cabeceras, así que `no-cache` se mira en la vista previa del PR y en la app real.
- No se probó imprimir, bajar el Excel, WhatsApp ni el ingreso **dentro** de la ventana instalada: eso se prueba a mano. El código de esas funciones no cambió.

## Pruebas

Nuevas: `tests/domain/instalable.test.js` y `tests/e2e/flujo-instalable.mjs`. Las referencias de impresión no cambian.
