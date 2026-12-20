# Reglas de Graphify y Ponytail, y se quitó `montoLiquidable` (19/12/2026)

- `montoLiquidable` borrada de `domain/negocio.js`: con `git grep` solo la usaban sus pruebas. La liquidación se calcula en `domain/liquidaciones.js`.
- Pruebas cambiadas (`negocio.test.js`): se sacaron los casos de parcial, pagado sin cobros y pendiente, y su comprobación en el de expensas destildadas, que sigue probando `noLiquida`.
- `graphify-out/` ignorado: el mapa queda solo en la PC.
- `graphify --help` tiene `query`, `path`, `explain`, `affected` y `update <carpeta>`; no hizo falta ningún reemplazo.
- El bloque en inglés solo lo escribe `graphify claude install` (no se regenera solo): no se agregó. Si alguien corre ese comando, sacarle el punto de "a committed graph.json".
- Límite: en esta PC `graphify` no está en el PATH; los avisos de `.claude/settings.json` (local) tampoco lo encuentran.
- `/ponytail-debt`: sin atajos anotados.
