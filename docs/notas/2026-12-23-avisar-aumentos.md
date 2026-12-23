# Aumentos: avisar a todos por WhatsApp y registrar a quién se avisó (23/12/2026)

Tipo REGLAS (colección nueva). No cambia cálculos, índices, notas impresas ni el Deshacer.

## Qué cambió
- Todo aviso de aumento por WhatsApp empieza con "Notificación automática de aumento de alquiler:".
- Botón "Avisar a todos por WhatsApp (N)": panel con los aumentos aplicados que rigen desde hoy menos 60 días, "Avisar al siguiente", "Faltan X de Y" y "Desmarcar".
- "Ya se avisó", en cada fila sin avisar (también "Sin teléfono"): lo anota sin abrir WhatsApp. Sirve para los que se avisaron a mano.
- El WhatsApp de una fila ya aplicada también anota el aviso y la fila dice "Avisado el dd/mm por Nombre". Antes de aplicar no anota nada.
- Colección `avisosAumento/{contractId}_{fecha}`: contractId, fecha, nuevo, moneda, por, en. Se lee solo mientras se está en Aumentos.

## Decisiones
- "Desmarcar" pide confirmación en la misma fila (la ventana de confirmar reemplazaría al panel). Al empleado no se le ofrece si el aviso no es de hoy.
- Freno de 1 segundo entre un WhatsApp y el siguiente: si no, el segundo clic de un doble clic manda el del inquilino de abajo.
- Aumentos ahora lee el equipo para decir quién avisó; de paso muestra siempre quién cargó los índices.
- Aumento deshecho y vuelto a aplicar en la misma fecha con otro monto: el aviso viejo no cuenta, vuelve a faltar y al avisar se reemplaza. Si el viejo es de otro día, solo el administrador puede; al empleado "Avisar al siguiente" lo saltea.
- El primer día figuran pendientes todos los aumentos de los últimos 60 días, también los avisados a mano: marcarlos con "Ya se avisó" antes de mandar.
- El botón "Avisar a todos" aparece solo si falta avisar a alguien: con todos avisados, para desmarcar después de cerrar el panel no hay por dónde (la fila de "Próximo mes" muestra el aviso, sin "Desmarcar").

## Límites
- "Avisado" significa que se abrió WhatsApp o que alguien tocó "Ya se avisó", no que el mensaje se envió.
- La copia de seguridad no incluye `avisosAumento` (sumarla era una lectura nueva fuera de Aumentos).
- Dos computadoras avisando a la vez: la segunda ve "No se pudo marcar como avisado" (ya estaba marcado).

## Pruebas
Nuevas: `tests/domain/avisos-aumento.test.js`, `tests/rules/avisos-aumento.test.js` y un bloque en `tests/e2e/flujo-tanda2.mjs`. Margen de `pagos` sin cambios (no se tocó; `margen-pagos` en verde).

## Ponytail
`/ponytail-debt`: sin comentarios `shortcut:` ni `ponytail:` en `app/src` ni en `firestore.rules`.
