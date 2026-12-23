# Nombres y direcciones que llevan a su ficha, y arreglos ya liquidados

Cambio de tipo CHICO en lo visual, más el texto de un estado calculado. No cambia plata guardada, `firestore.rules`, impresión ni datos, y no agrega lecturas.

## Cómo funciona

- `ui/enlaces.js` arma los cuatro links: propietario (su ficha), inquilino, segundo inquilino y garante (sus datos), dirección (la propiedad) y N° de contrato (la pestaña Contrato). Escapan el texto. Sin el id, o si la ficha no existe, queda el texto solo.
- Están en Arreglos, Gastos (con el renglón de complejo y su detalle), Cobranzas, Deudores (las dos pestañas y sus historiales), Aumentos, Contratos (lista y ficha), Propiedades (lista y ficha) y la ficha del propietario.
- Se ven como el texto de siempre y se subrayan con el mouse o con el foco del teclado. Son `<a href>`: funcionan con Tab y Enter.
- En Arreglos → Arreglados, un pago que está en una liquidación vigente no ofrece "Anular pago" y dice en cuál: "Liquidado en la N° 0012" o "En la liquidación N° 0012, pendiente de pago". Uno del inquilino conserva su estado y suma "· liquidación N° 0012".

## Impacto (graphify affected)

- `direccion` y `propietario` (`gastos.js`) los usan también ventanas, filtros y confirmaciones: siguen devolviendo texto, y el link se arma aparte.
- `estadoArreglo` lo usa solo la lista de Arreglos.
- `shell.js` atiende `data-accion` antes que `data-nav`, y de cada uno toma el más cercano al clic: tocar un nombre en una fila clickeable hace una sola cosa. No hizo falta cambiarlo.

## Decisiones

- En la ficha de la propiedad y en la del contrato, el propietario lleva a su ficha; sus datos se abren desde ahí con "Datos de la persona".
- En Deudores → Ya se fueron, la dirección llevaba al contrato: ahora lleva a la propiedad y el N°, al contrato. En "Deudas cerradas" había un solo link al contrato para "N° · dirección": quedaron dos, cada uno a lo suyo, para no perder ese acceso.
- Donde el N° va mezclado con otro texto ("N° 7 · Inquilino · mes 3 de 24") no lleva link.
- En las fichas, los datos que ya eran azules siguen azules ("mismo color que ahora").
- Sin links: ventanas, formularios, desplegables, buscador, lo impreso, la tabla de adelantos (la comparte Caja) y las liquidaciones.
- `frenadoPorLiquidacion` sigue: una pantalla abierta de antes, con el botón a la vista, tampoco anula.

## Pruebas

- Dominio: `enlaces.test.js` (nueva) y los estados nuevos en `arreglos.test.js`.
- E2E: `flujo-arreglos` (propietario, Volver con pestaña, mes y filtro, teclado, fila clickeable, arreglo en una liquidación y el control con un botón viejo).
- Pruebas cambiadas porque cambió lo pedido: los textos "Liquidado" (`arreglos.test.js`, `pagos-liquidacion.test.js`, `flujo-pagos`) ahora exigen también el N°, y con la liquidación sin pagar `flujo-pagos` espera "En la liquidación N° 0001, pendiente de pago" en lugar de "se descuenta en la próxima"; `flujo-boletas-finalizados` elige el link del contrato, porque la fila tiene varios; en `flujo-arreglos`, el control de la liquidación se prueba con un botón agregado a mano, porque la pantalla ya no lo ofrece.

## /ponytail-debt

No shortcut debt. Clean ledger.
