# Buscadores: primero lo que mejor coincide, y ceros en los dos lados (13/12/2026)

## Criterio de Mariano para el buscador (textual)
Sirve de guía para los próximos cambios, sin consultarle:
- Nunca dejar de encontrar algo que hoy se encuentra. Ante la duda, mostrar de más antes que de menos.
- Lo que coincide mejor (palabras completas, comienzo de palabra) va primero; lo que coincide por un pedazo del medio, después.
- La lista nunca se vacía mientras alguien está escribiendo una palabra.

Se le pregunta solo si una decisión choca con esos tres puntos o con `PROJECT_RULES.md`.

## Decisiones
- Lo encontrado se ordena en tres grupos: cada palabra escrita es una palabra entera; todas son el comienzo de una; el resto. Dentro de cada grupo queda el orden que venía (en las listas, el elegido en la pantalla). Vale en el buscador global, los selectores y las seis listas. Los recibos del mes y la planilla no salen de esas listas: no cambian.
- Entre números, los ceros de adelante no cuentan, en los dos lados: "7", "07" y "0007" encuentran la carpeta 0007, que queda antes que la 721.
- Para encontrar no se restringió nada. Antes de fijar el criterio se había pedido que una letra suelta que no es la última fuera una palabra entera; no se hizo, porque "J Perez" dejaba la lista vacía al escribir la "P". "PB A" se resuelve con el orden: la PB A queda primera.
- El ID interno sigue en el texto del buscador global (regla 3): pendiente de Guillermo.

## Cambia a la vista
- Al buscar, las listas ya no respetan el orden elegido de punta a punta: primero va lo que mejor coincide.
- "0007" ahora también trae la 7, la 70 y la 721 (después de la 0007).
- Con "0" o "00" solos aparecen todos los registros con algún número, a propósito: así la lista no se vacía mientras se escribe "0007".

## Pruebas
- Nuevas en `app/tests/domain/busqueda.test.js`.
- Prueba cambiada a propósito, en el mismo archivo: `coincide('0007', '721')` pasó de `false` a `true`.
