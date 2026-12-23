# Gastos: "Pagar servicios de complejo"

Cambio de tipo PLATA. Un pago que se reparte entre varias propiedades de un mismo propietario y se descuenta en su liquidación. No se tocaron `liquidaciones.js`, lo impreso ni `firestore.rules`.

## Cómo funciona

- Se guarda un gasto con su movimiento por propiedad (con `armarGasto`), todo en un solo lote. Los une el campo nuevo `grupoComplejo` (id común). Detalle: "<detalle o Servicios de complejo> (1 de 4)".
- El historial los muestra en un renglón con el detalle desplegable. "Anular" anula todo el grupo en un solo lote.
- En la liquidación, cada parte aparece en su propiedad como cualquier gasto.

## Impacto (graphify affected)

`domain/gastos.js` lo usan Arreglos, Propietarios, Liquidaciones, Inicio y la copia de seguridad. Lo que se podía romper: "Nuevo gasto" (ahora comparte campos con la ventana nueva), el historial del mes y los totales. `armarGasto`, `gastosDelMes`, `totalGastos` y `puedeAnularGasto` no cambiaron. Para `ui/modulos/gastos.js`, graphify no encontró un nodo único con esa ruta; sus usos salen de las consultas por función.

## Decisiones

- **Reglas sin cambios**: `serviciosPagados` no limita qué campos se guardan, así que `grupoComplejo` ya entraba. Por lo mismo, la base no controla que sea texto. El margen de expresiones no cambia.
- **Hasta 5 propiedades por pago** (`MAX_COMPLEJO`). Las reglas leen documentos por cada parte y Firestore permite 20 lecturas por lote; según su documentación, `getAfter()` también cuenta (el emulador parece no contarlo cuando el documento va en el mismo lote). El peor caso son 3 lecturas por propiedad más 3 comunes (el perfil dos veces y la cuenta): 18 de 20 con 5 propiedades; con 6 serían 21. Vale igual al guardar (empleado, caja chica) y al anular. Si hay más propiedades, se carga en varios pagos: no se divide solo en varios lotes, porque se perdería el "todo o nada".
- **Una lectura nueva, solo al anular un grupo**: Gastos no tiene las liquidaciones, y sin ellas no se puede saber si una parte ya se liquidó. Al tocar "Anular" se le pregunta al servidor por las liquidaciones que incluyen esos movimientos, y otra vez al confirmar. Entrar en Gastos y pagar no agregan lecturas.
- Una liquidación anulada no frena la anulación. Si no se puede preguntar (sin conexión), no se anula. Un gasto suelto se anula como siempre, sin este control.
- Al marcar o desmarcar una propiedad, o al cambiar el total, se vuelve a dividir en partes iguales: se pierde lo corregido a mano.
- Una parte en cero no se guarda: se destilda la propiedad.
- Con un filtro por propiedad, el renglón dice "1 de 3 propiedades" y muestra solo esa parte; "Anular" sigue siendo de todo el grupo, y la confirmación dice el total.

## Límites conocidos

- El tope de 5 es un cálculo: no se midió en un proyecto real de Firebase. La prueba manual en caruso-pruebas se reemplazó por este margen, por decisión de Mariano (23/12). La cuenta toma por separado `exists`, `get` y `getAfter` del mismo documento, pero supone que una lectura idéntica repetida dentro del lote (por ejemplo, el perfil en cada escritura) cuenta una sola vez. Si aun así no alcanzara, el lote se rechaza entero: nunca queda nada a medias.
- Entre la última pregunta y la anulación, otra persona podría emitir la liquidación: la base no lo impide (igual que hoy con un gasto suelto).

## Pruebas

- Dominio: partes iguales con centavos, partes que no suman, una sola propiedad, dólares, "(n de m)", tope y agrupado.
- Reglas (`gastos-complejo.test.js`, nueva): 5 propiedades (el tope) se guardan y se anulan en un lote (administrador y empleado, banco y caja chica); todo o nada; el empleado puede preguntar por las liquidaciones.
- E2E: `flujo-gastos` (pagar, doble clic, historial, filtro y anular) y `flujo-liquidacion` (descuenta $ 80.000 y, ya liquidado, no se anula). No se cambió ninguna prueba que existiera.

## Arquitecto

APROBADO (plan y diff) con el tope en 17, a condición de probarlo en caruso-pruebas. Esa prueba se reemplazó por el tope de 5 (ver Límites conocidos).

## /ponytail-debt

No shortcut debt. Clean ledger.
