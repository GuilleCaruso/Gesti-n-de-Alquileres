# Aumentos: cuándo se cargaron los índices y aviso si son de un mes anterior (19/12/2026)

Tipo PLATA. No cambia cálculos, `computeNuevo`, `guardarIndices` ni `firestore.rules`. Sin lecturas nuevas a Firestore: usa `actualizadoEn` y `actualizadoPor` de `config/indices`.

## Qué hace
- Debajo de "Índices del mes": "Cargados el dd/mm/aaaa por <nombre>". Si son de un mes anterior (mes de Argentina) o no tienen fecha, en su lugar va el aviso naranja.
- Confirmaciones de "Actualizar" y "Actualizar todos" (pendientes y mes que viene): agregan "Ojo: los índices son del dd/mm, ¿son los de este mes?" si algún contrato afectado se calcula con ICL o IPC (cada 3 meses). No bloquea.
- Lógica en `estadoIndices(indices, hoy)` (`domain/negocio.js`).

## Decisiones
- Recién guardado (`actualizadoEn` null): no se muestra línea ni aviso hasta que llega la hora del servidor.
- Sin fecha, la confirmación dice "Ojo: no se sabe cuándo se cargaron los índices, ¿son los de este mes?".
- Un contrato ICL/IPC de otro plazo (se escribe a mano) no suma la pregunta.

## Límites
- El nombre sale solo si los cargó quien está mirando: la lista de usuarios se lee únicamente en Carmencita y no se agregan lecturas. Si no, va sin "por".
- Cargar este mes el índice del mes anterior no se detecta (solo se mira la fecha de carga).
- La fecha del aviso es dd/mm, sin año.

## Pruebas
- Nueva `tests/domain/estado-indices.test.js`.
- `flujo-operacion.mjs`: línea después de guardar, aviso con fecha del mes anterior y texto en las dos confirmaciones. No hubo que cambiar comparaciones existentes.

## Ponytail-debt
No shortcut debt. Clean ledger.
