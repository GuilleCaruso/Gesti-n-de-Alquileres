# Etapa 0 del rediseño, PR 3: limpieza sin riesgo

13/12/2026. No cambia cómo se ve ni cómo funciona la app.

## Qué se hizo

- Se borraron las 31 clases sin uso de `styles.css` (auditoría, sección 4a), buscando cada una en `app/src` e `index.html`.
- Se sacó el estilo repetido del logo en `shell.js` (ya estaba en `.brand-logo`).
- Textos viejos: en el diseño de caja, el ejemplo de pago (ahora con la compensación) y la prueba de reglas del empleado y el efectivo; en `app/README.md`, quién lee los perfiles.
- Se corrigió la prueba del buscador global (`flujo-tema.mjs`): escribía antes de que llegaran las personas y una vez frenó la publicación. Pasó 5 veces seguidas.

## Decisiones que tomé

- **El `::before` del menú no se borró.** No está vacío a la vista: corre 11 px el ícono del ítem activo. Borrarlo cambiaba las capturas; quedó con un comentario y en pendientes.
- Para comprobar que no cambia nada se sacaron 101 capturas (dos roles; 1366, 800 y 390 px; algunas ventanas) antes y después, con un script que no se guarda. Coinciden byte a byte, salvo una (una cuenta de caja a 390 px) que ya cambiaba sola entre dos corridas sin tocar nada.
- `saldoCobro` en un mes pagado: no la usa ninguna pantalla; se anotó en pendientes y no se tocó.
- No se tocó nada de la sección 4b ni las funciones del prototipo.
- El plan de este PR no se le mandó al arquitecto antes de editar (descuido): revisó plan y diff juntos.
