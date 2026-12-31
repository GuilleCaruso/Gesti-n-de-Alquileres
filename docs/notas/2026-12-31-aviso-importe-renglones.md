# El aviso de importe distinto no ensancha la tabla (31/12/2026)

Pedido de Mariano: en Cobranzas, a 1366 px, el aviso "quedó guardado con $ X y el contrato dice $ Y" iba en un solo renglón y dejaba "Pago" y "Cobrar" fuera de la vista.

- El aviso baja de renglón, con "Usar el importe del contrato" debajo. En Deudores usa el mismo estilo. Solo cambia `styles.css`: ni textos, ni cálculos, ni permisos.
- En computadora tiene un ancho fijo máximo, también en pantallas grandes: si no, la tabla le daría lugar para volver a un renglón. En el celular usa todo el ancho.
- Prueba: `flujo-cortes.mjs` mira Cobranzas y Deudores con el aviso e importes de 8 cifras, como administrador y empleado, y que "Cobrar" se vea sin correr la tabla. Antes del arreglo fallaba.
- Capturas miradas a 1366, 1920 y 390 px, en claro y oscuro.
- `/ponytail-debt`: 0 marcas.
