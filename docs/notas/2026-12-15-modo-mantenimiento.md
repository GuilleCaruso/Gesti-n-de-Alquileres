# Modo mantenimiento (15/12/2026)

## Decisiones (Mariano)

- Tres tipos de cambio: CHICO (sin arquitecto; Actions en verde alcanza para mergear), PLATA/IMPRESIÓN/REGLAS (una sola revisión del arquitecto con plan y diff; no se mergea solo salvo autorización en el pedido) y GRANDE (circuito completo). Si no está claro, se trata como el más alto.
- Actions corre las tres suites completas siempre y es la condición para mergear. En local solo las pruebas relacionadas, salvo en GRANDES o si Actions falla.
- Arquitecto con sonnet por defecto; opus solo en PLATA/IMPRESIÓN/REGLAS y GRANDE. Lee solo las notas del área que toca.
- Resultados de pruebas: solo resumen y fallas; sin capturas salvo prueba de impresión fallida o pedido de Mariano.
- Informe final corto.
- Cambia la regla 29 de `PROJECT_RULES.md` y `CLAUDE.md`.

## Límites conocidos

- `.claude/` está ignorado por git: el cambio del arquitecto (`model: sonnet` y qué lee) se hizo a mano en `.claude/agents/arquitecto-caruso.md` y en la copia de `~/.claude/agents/`, y no viaja en el pull request.

## Pruebas cambiadas

Ninguna: es un cambio de documentación.
