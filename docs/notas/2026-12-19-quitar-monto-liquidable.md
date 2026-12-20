# Se quitó `montoLiquidable` (19/12/2026)

- Se borró de `app/src/domain/negocio.js`: la app no la usaba, solo sus pruebas. La liquidación se calcula en `domain/liquidaciones.js`.
- Pruebas cambiadas (`negocio.test.js`): se sacaron los tres casos que solo probaban esa función (parcial, pagado sin cobros, pendiente) y su comprobación en el de expensas destildadas, que sigue probando `noLiquida`.
- `noLiquida` queda, todavía usada solo por pruebas (ver `docs/pendientes.md`).
