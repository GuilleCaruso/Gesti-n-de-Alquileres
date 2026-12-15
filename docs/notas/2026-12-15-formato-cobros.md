# Validación más estricta del formato de los cobros nuevos

Cambio de tipo PLATA/REGLAS, solo en `match /pagos/{id}` (`cobroNuevo` y `distintos`). Lo que ya está guardado no se toca: `quitado` sigue igual, así que un cobro viejo se puede revertir como antes.

## Qué cambia
- En un cobro nuevo con `movimientoId` no nulo, ese valor tiene que ser texto.
- La fecha de un cobro nuevo acepta solo mes 01 a 12 y día 01 a 31 (`^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$`). Un 31 de febrero sigue pasando: es un límite aceptado.
- Se sacó `c.fecha is string`: `matches` sobre algo que no es texto da error y la escritura se rechaza igual.
- `distintos` vuelve a los valores por defecto 0 a 5 (con `movimientoId` ya limitado a texto no cambia ninguna respuesta).

## Margen
El peor lote (6 a 12 cobros con movimiento) deja unas 135 expresiones libres de 1000 (antes de este cambio, 123; en origen, 50). Piso de la prueba de margen: 110, sin cambios.

## Pruebas
Resultados esperados cambiados en `tests/rules/pagos-mal-formados.test.js` (solo estos tres, todos de "permite" a "rechaza"):
- "fecha con formato bueno pero imposible (con movimiento)" (`2026-13-45`).
- "fecha imposible sin movimiento, anterior al arranque" (`2026-00-00`).
- "dos ya cargados; agrega un movimientoId numérico 1 y uno sin movimiento".

Casos nuevos: fecha con mes 00, con día 32, con día 00 (rechazan) y 31 de febrero (permite, límite aceptado); dos cobros con el mismo valor de `movimientoId`, uno número y otro texto (con las reglas anteriores pasaba; ahora se rechaza). Quitar un cobro viejo con `movimientoId` numérico sigue permitido (caso que ya existía). Las demás pruebas de reglas no se tocaron.
