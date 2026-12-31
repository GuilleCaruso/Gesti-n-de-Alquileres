# Deshacer: avisar, explicar, renovaciones y meses viejos (31/12/2026)

Segunda parte del pedido de Mariano sobre deshacer lo mal cargado (puntos 3 a 6). La primera: [Deshacer cobros](2026-12-31-deshacer-cobros.md). Mismas condiciones: no cambian reglas, permisos, cálculos ni lo impreso, y lo que se podía o no se podía anular sigue igual.

## Qué hay ahora

- **Ya liquidado** (pendiente 90). Al anular un gasto o deshacer un cobro que entró en una liquidación vigente, la ventana dice el número, si está pagada, que esa liquidación no cambia y cuánto sube o baja el saldo del propietario (si un cobro tenía plata de dos, el de cada uno), que se ajusta en la próxima. En la firma se agrega si está pagada. Los pagos de complejo y de arreglos se siguen frenando: ahora dicen si está pagada, que el saldo no cambia y qué hay que hacer primero.
- **Por qué no se puede.** Donde falta el botón hay un signo chico (una "i") que al tocarlo dice el motivo y quién puede: gastos, transferencias y retiros en Caja, pagos de arreglos, firma, cuentas de la familia, liquidaciones y renovaciones.
- **Deshacer una renovación** (pendiente 83). Cada renovación guarda en su línea cómo estaba el contrato (`antes`: fin, alquilerActual, proxAct). El administrador la deshace desde el historial del contrato si es lo último. Mira los cobros en el servidor al abrir y al confirmar: con meses renovados cobrados no se puede, y dice cuáles.
- **Meses viejos en Cobranzas** (pendiente 26). Al entrar a un mes anterior a los que se leen siempre se leen sus cobros, con "Cargando" mientras tanto, y se sueltan al salir. El uso normal no lee nada más.

## Decisiones

- El motivo va en un signo y no en un texto en la fila, para no llenar las tablas. No aparece en lo ya anulado, ni en un cobro o un gasto visto desde Caja (se anulan desde su pantalla).
- Dice "otra persona" y no el nombre: el nombre pedía una lectura por fila.
- Renovaciones viejas: la ventana propone como fin anterior el día antes de que empezara a regir, y se puede cambiar. La próxima actualización de entonces no se sabe: queda la de ahora, y lo dice.
- Si el contrato terminaba a mitad de mes, ese mes frena el deshacer solo si se cobró desde el día en que se cargó la renovación.
- Deshacer la renovación vuelve el fin, el alquiler y la próxima actualización. Si al renovar también se cambió otra cosa (índice, honorarios), eso queda.
- Cobranzas lee solo el mes que se mira, no toda la historia.

## Qué se puede romper (graphify affected)

`services/datos.js` (los cobros en pantalla se juntan con los del mes viejo), `services/cobros.js` (al abrir la ventana se consultan las liquidaciones), `domain/consultas.js` (la línea de renovación).

## Pruebas

- Dominio: `motivos.test.js` (nueva), `renovacion.test.js`, `deshacer-cobro.test.js`.
- E2E nueva: `flujo-motivos.mjs` (administrador y empleado, computadora y celular). Sin el arreglo, el mes viejo pagado figuraba "Vencido" con el botón Cobrar.
- **Pruebas viejas que cambiaron a propósito**: en `renovacion.test.js` la línea lleva `antes`, y en `flujo-renovacion.mjs` tiene el botón Deshacer; en `flujo-arreglos` y `flujo-familia-caja-grande`, donde no había ningún botón ahora está el signo con el motivo; `flujo-gastos` espera la ventana de confirmar, que ahora consulta las liquidaciones antes de abrirse.

## /ponytail-debt

Sin pendientes en el código (0 marcas).
