# Renovar no cambia los meses anteriores

13/12/2026. Criterio decidido por Mariano: cada mes se cobra con el alquiler vigente en ese mes.

## Qué cambia

- Al renovar (editar fecha de fin y alquiler), los meses anteriores conservan su importe; el alquiler nuevo rige desde el primer mes del período renovado. En el caso probado (contrato que venció el 31/10): septiembre $ 400.000, octubre cobrado sin cambios, noviembre y diciembre $ 520.000.
- Se usa el mismo mecanismo de los aumentos: una línea en `contratos.historial`, marcada como "Renovación". `firestore.rules` no cambia y los contratos ya guardados no se migran.
- Bajo "Alquiler actual" el formulario dice desde qué mes rige.
- El aviso "Contrato actualizado" tiene "Deshacer" cuando fue una renovación (vuelven fin, alquiler, próxima actualización e historial).
- En la ficha, la línea de renovación no tiene Nota ni Deshacer, y no figura como aumento aplicado.

## Decisiones que tomé

- Es renovación si el contrato está activo, la fecha de fin se corre hacia adelante y estaba vencido o a 60 días o menos (contando desde el fin guardado). Más lejos se toma como corrección de la fecha.
- Se anota aunque el alquiler no cambie: así, corregirlo después no toca los meses viejos.
- No agregué un selector de "desde qué mes": la línea bajo el alquiler lo dice antes de guardar.
- El "Deshacer" no existía al guardar un contrato; lo agregué solo para la renovación (regla 5).
- "El alquiler nuevo" en un contrato que terminaba a mitad de mes toma ese mes entero.

## Pruebas

- Nueva: `tests/domain/renovacion.test.js`.
- Cambiada a propósito: `flujo-renovacion.mjs` ya no tiene fallas conocidas ni espera septiembre con el alquiler nuevo.

Límites que quedan: ver `docs/pendientes.md`.

## Para avisar a Guillermo

Renovar ya no le cambia el importe a los meses sin cobrar anteriores. Las renovaciones que ya estuvieran cargadas no se corrigen solas.
