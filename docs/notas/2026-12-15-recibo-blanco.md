# Recibo por WhatsApp: el PNG salía en blanco (15/12/2026)

## Causa
`html-to-image` copia los estilos calculados del nodo que captura. El nodo capturado era el que tenía `position:fixed; left:-10000px`, y el PNG salía con el tamaño correcto pero todo blanco (0 píxeles oscuros).

## Decisiones
- El corrimiento va en un contenedor padre; se captura el hijo `caja` (720 px, fondo blanco), sin corrimiento. Se sigue pasando `backgroundColor:'#fff'`.
- Antes de capturar se espera `document.fonts.ready` y la carga de las imágenes (logo; si una falla no traba el recibo). La imagen se arma al abrir el recibo, así que la espera no pasa por el clic y el portapapeles y el chat siguen funcionando (la prueba verifica el orden `portapapeles,chat`).
- El contenedor se saca del DOM al terminar, también si hay error.
- El recibo fija sus propios colores en `tema.css`, así que sale igual con tema claro y oscuro (prueba con los mismos píxeles).
- Dos botones nuevos en el recibo de un cobro por transferencia: "Copiar recibo" (copia la imagen sin abrir WhatsApp; el aviso explica Ctrl+V y Enter; si falla, sugiere "Descargar recibo") y "Descargar recibo" (baja `recibo-<contrato>-<mes>.png`). Los tres botones usan la misma imagen. Aparecen también cuando el inquilino no tiene celular válido, porque no lo necesitan.
- Los botones no llevan ícono: la app no tiene de copiar ni de descargar y no se sumó ninguno.

## Pruebas cambiadas
- `flujo-recibo-whatsapp.mjs`: se decodifica el PNG copiado y se cuentan píxeles oscuros en la mitad de arriba y en la de abajo (detecta recibo en blanco o cortado). Con el código viejo falla (1440×922, 0 y 0 píxeles oscuros); con el nuevo da 57148 y 44667.
- Nuevas: Copiar recibo, Descargar recibo, copia que falla, tema oscuro y botones con inquilino sin celular.
- Una vieja cambió de selector: `#rwBloque button` pasó a `#rwBloque button:has-text("Enviar recibo por WhatsApp")`, porque ahora hay tres botones en el bloque.
- Impresión: sin cambios, las referencias quedan iguales.

## Límites conocidos
- Pegar de verdad en WhatsApp y el compartir de un celular real no se pueden probar acá.
