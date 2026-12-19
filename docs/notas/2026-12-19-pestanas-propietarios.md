# Propietarios: pestañas nuevas (pedido de Guillermo, 19/12/2026)

Todos · A liquidar · Liquidados · Emitida sin pagar · Pagados con faltantes · Pagado. Solo pantalla y cálculo de lectura: no cambia plata, datos, reglas ni impresión, y no hay lecturas nuevas.

## Decisiones
- "Liquidados" es el anterior "Liquidados este mes": la última vigente de cada propietario emitida en el mes elegido. Las otras tres la reparten (`clasificarLiquidados`, en `domain/propietarios-pestanas.js`).
- Sin importe a pagar va a "Pagado" aunque le falten alquileres.
- "Incluida en la N° X": si tenía algo pendiente, va a "Emitida sin pagar" mientras una posterior todavía se deba; si no, cuenta como pagada.
- Sin el resumen completo, lo pagado (o sin importe) no se clasifica: queda solo en Liquidados, y "Pagados con faltantes" y "Pagado" muestran "Cargando…" o el error. Lo que falta pagar no depende del resumen.
- Se sacó "Falta pagar" con su función `faltaPagar`. Un link con `t=impagos` abre Todos.

## Límite conocido
El empleado no lee los movimientos de cuentas solo del administrador. Si una liquidación del mes incluye uno, su resumen queda en "Cargando resumen…" y para el empleado "Pagados con faltantes" y "Pagado" quedan en "Cargando…".

## Pruebas cambiadas
- `propietarios.test.js`: casos nuevos de las pestañas.
- `pendiente-pago.test.js`: se sacaron los dos casos de `faltaPagar` (ya no existe).
- `flujo-pendiente-pago`: el tramo de "Falta pagar" pasa a controlar las pestañas nuevas, el link viejo y la vuelta desde la ficha; "Liquidados (1)".
- `flujo-cortes`: mira las pestañas nuevas en lugar de `t=impagos`.
