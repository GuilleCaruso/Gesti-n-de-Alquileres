# Cambiar de usuario en una computadora compartida (15/12/2026)

## Qué cambia

- Menú de usuario: **Cambiar de usuario**, además de Salir.
- Pantalla de ingreso: **Usuarios de esta computadora** (los últimos 5, con nombre y mail). Un clic completa el mail y deja el cursor en la contraseña. **Usar otra cuenta** vacía los campos; la X quita a uno.
- El formulario tiene `name`, `id` y `autocomplete` estables para el administrador de contraseñas de Chrome y Edge.
- Si hay datos escritos sin guardar, antes de salir pregunta.
- Al irse un usuario la página se recarga: no queda nada suyo.

## Decisiones

- **Salir y Cambiar de usuario hacen lo mismo** (preguntan igual y limpian igual). Salir no se sacó (regla 1).
- **Recargar en vez de limpiar pieza por pieza**: así se van de una vez los datos, los filtros de la dirección, el panel de Carmencita, los borradores de flujos, lo importado, lo último impreso y la memoria de Firestore. Vale también si se sale desde otra pestaña, o si entra otro usuario.
- **Datos sin guardar** es: algo escrito o elegido en la ventana abierta, en un campo de la pantalla o del panel (no los filtros ni los buscadores), o un borrador de flujo.
- La ventana tapa la barra. **Tocar el círculo de usuario con datos escritos** pregunta en vez de cerrar la ventana. Sin datos escritos, el clic afuera sigue cerrando como antes.
- En **Usuarios**, el formulario de dar acceso ahora se vacía al guardar: quedaba escrito y hacía preguntar de más.
- Sin conexión, si quedan cambios que no llegaron al servidor, avisa antes de salir (espera hasta 3 segundos): al recargar se perderían.
- En `localStorage` se guarda solo nombre y mail (`caruso.usuarios`).
- Preferencias: el orden de las listas (`caruso.orden.*`) y la cuenta elegida en Inicio (`caruso.cajaInicio`) se borran cuando entra alguien distinto del último. Quedan el tema, cómo se abre WhatsApp y la fecha de la última copia, que son de la computadora.
- El usuario se anota en la lista recién cuando entra con acceso.

## Límites conocidos

- Que Chrome o Edge ofrezcan la contraseña guardada no se puede probar automáticamente: hay que verlo en una computadora de la oficina. Al completar el mail con un clic, el navegador puede mostrar la contraseña recién al tocar ese campo.
- Con datos escritos, un clic en cualquier otro lugar de afuera de una ventana la sigue cerrando sin preguntar (ya pasaba antes).

## Pruebas

Nuevas: `tests/domain/equipo-reciente.test.js` y `tests/e2e/flujo-cambiar-usuario.mjs`. No se cambiaron pruebas viejas.
