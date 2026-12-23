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
- **Hasta 17 propiedades por pago** (`MAX_COMPLEJO`). Las reglas leen documentos por cada parte y Firestore limita esas lecturas por lote: en el emulador, el empleado desde la caja chica llega a 17 y con 18 se rechaza; los demás casos llegaron a 40. Se usa el mismo tope para todos. Si hay más, se carga en dos pagos.
- **Una lectura nueva, solo al anular un grupo**: Gastos no tiene las liquidaciones, y sin ellas no se puede saber si una parte ya se liquidó. Al tocar "Anular" se le pregunta al servidor por las liquidaciones que incluyen esos movimientos, y otra vez al confirmar. Entrar en Gastos y pagar no agregan lecturas.
- Una liquidación anulada no frena la anulación. Si no se puede preguntar (sin conexión), no se anula. Un gasto suelto se anula como siempre, sin este control.
- Al marcar o desmarcar una propiedad, o al cambiar el total, se vuelve a dividir en partes iguales: se pierde lo corregido a mano.
- Una parte en cero no se guarda: se destilda la propiedad.
- Con un filtro por propiedad, el renglón dice "1 de 3 propiedades" y muestra solo esa parte; "Anular" sigue siendo de todo el grupo, y la confirmación dice el total.

## Límites conocidos

- El tope de 17 se midió en el emulador, no en un proyecto real de Firebase. Si el real contara también las lecturas de documentos del mismo lote, un pago grande desde un banco se podría guardar pero no anular (anular pide el doble de lecturas), y no hay botón para anular una parte suelta. **Antes de publicar**: guardar y anular un pago de 17 propiedades en caruso-pruebas, desde un banco y desde la caja chica con un empleado. Si alguno falla, bajar `MAX_COMPLEJO`. Nunca queda nada a medias: el lote se rechaza entero.
- Entre la última pregunta y la anulación, otra persona podría emitir la liquidación: la base no lo impide (igual que hoy con un gasto suelto).

## Pruebas

- Dominio: partes iguales con centavos, partes que no suman, una sola propiedad, dólares, "(n de m)", tope y agrupado.
- Reglas (`gastos-complejo.test.js`, nueva): 17 propiedades se guardan y se anulan en un lote (administrador y empleado, banco y caja chica); todo o nada; el empleado puede preguntar por las liquidaciones.
- E2E: `flujo-gastos` (pagar, doble clic, historial, filtro y anular) y `flujo-liquidacion` (descuenta $ 80.000 y, ya liquidado, no se anula). No se cambió ninguna prueba que existiera.

## Arquitecto

APROBADO (plan y diff), con la condición de la prueba en caruso-pruebas antes de publicar.

## /ponytail-debt

No shortcut debt. Clean ledger.
