# Nueva forma de trabajar (13/12/2026)

## Decisiones (Guillermo)

- **Merge sin prueba manual** (cambia la regla 29): un cambio puede mergearse sin probarlo en el link si las tres suites están en verde, el arquitecto aprobó el diff final y GitHub Actions está en verde. No se mergea solo si el arquitecto dijo CONSULTAR, si el cambio escribe o migra datos reales, o si cambia cómo se imprime algo. Después del merge se confirma la publicación; si falla, se abre un pull request que revierte. Los pasos están en `CLAUDE.md`.
- **Notas partidas** (cambia la regla 30): una nota por cambio en `docs/notas/`, `notas.md` como índice más el historial viejo, y `docs/pendientes.md` con todo lo abierto.
- **Antes de diseñar un módulo nuevo** se pide cómo se hace hoy en la oficina y qué datos tienen que estar cargados.

## Límites conocidos

- El repositorio no tiene activado "Allow auto-merge" (lo activa su dueño): se espera a que los chequeos estén en verde antes de mergear. La protección de `main` exige el chequeo de GitHub Actions; las suites locales y el OK del arquitecto no los controla GitHub.

## Pruebas cambiadas

Ninguna: es un cambio de documentación.
