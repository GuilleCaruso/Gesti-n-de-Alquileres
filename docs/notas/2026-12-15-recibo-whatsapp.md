# Enviar el recibo por WhatsApp (15/12/2026)

## Qué cambia

En el recibo de un cobro por **transferencia** (la ventana que se abre al confirmar el cobro y la de "Ver recibo" de Cobranzas) hay un botón **Enviar recibo por WhatsApp**. Copia la imagen del recibo al portapapeles y abre el chat del inquilino con el texto escrito; quien lo manda pega con Ctrl+V y Enter. Los cobros en efectivo no tienen el botón.

## Límite técnico

El enlace de WhatsApp a un número solo lleva texto: no adjunta archivos, y la API de WhatsApp Business requiere un servidor. Por eso se copia la imagen y se pega a mano.

## Decisiones

- **Orden**: primero el portapapeles, después el chat. Al abrir WhatsApp la pestaña pierde el foco y Chrome y Edge rechazarían la copia. La imagen se arma al abrir el recibo, así en el clic ya está lista.
- **Imagen**: se dibuja una copia del recibo fuera de pantalla con el ancho del recibo impreso (720 px, doble resolución). No depende del tamaño de la ventana ni del tema oscuro: el recibo ya es blanco y negro. `html-to-image` 1.11.13 (MIT), cargada solo al abrir un recibo de transferencia: queda en un archivo aparte, no en el principal. Si no se puede cargar (sin conexión), se avisa.
- **Celular**: el del primer inquilino del contrato con celular válido. Válido = 10 dígitos (código de área + número) sin contar 54, 0 inicial ni 9. La normalización es la de Deudores y Aumentos, ahora en `domain/recibo-whatsapp.js`; esos links no cambian (no validan el largo y siguen igual). Sin celular válido: botón apagado y enlace a la ficha del inquilino, que al guardar vuelve al recibo.
- **Chat**: la misma preferencia de Configuración (WhatsApp Web o aplicación) que Deudores y Aumentos.
- **Compartir**: `navigator.share` con archivo solo en pantallas táctiles (celular). En la computadora, Windows abriría su panel de compartir sin el número del inquilino.
- **Falla el portapapeles**: se descarga `recibo-<contrato>-<aaaa-mm>.png` y se abre igual el chat.
- **Avisos**: el texto fijo debajo del botón y un aviso dentro de la ventana que no desaparece solo.
- Ícono: el mismo de teléfono que usan Deudores y Aumentos.
- Lo que se imprime no cambia (las referencias de impresión quedan idénticas). No hay datos, reglas ni colecciones nuevas.

## Límites conocidos

- Un número cargado con 15 y sin código de área (10 dígitos que empiezan con 15) pasa como válido y va a un número equivocado.
- No se distingue un fijo de 10 dígitos de un celular.
- Si el navegador no tiene permiso para el portapapeles, se descarga la imagen y hay que adjuntarla a mano.

## Pruebas

- Dominio (`tests/domain/recibo-whatsapp.test.js`): normalización, celular válido (con 0 o 15), elección con dos inquilinos, texto y nombre del archivo.
- e2e (`flujo-recibo-whatsapp.mjs`): PNG real en el portapapeles y su ancho, orden portapapeles → chat, enlace con el número y el texto, modo aplicación, descarga cuando falla el portapapeles, compartir solo en celular, aviso que queda, sin botón en efectivo, segundo inquilino, botón apagado con enlace a la ficha, y que lo impreso no cambia.
- **No se puede probar automáticamente**: pegar de verdad en WhatsApp, `navigator.share` real en un celular, Edge y la app instalada (quedó en el punto 10 de `docs/pendientes.md`).
