# Ficha del propietario: "Pago del mes" (15/12/2026)

## Qué cambia

En la tabla "Propiedades" de la ficha, una columna a la derecha de "Estado": **Cobrado** o **No cobrado**, con "falta $ X" (o US$) si pagó una parte y "adelantado" si ese mes se le adelantó al propietario. Sin contrato activo, "—".

## Decisiones

- Cobrado es lo mismo que en Cobranzas y Deudores: la suma de los cobros contra alquiler, expensas, servicios y cargos (`pagoDelMes`, en `domain/consultas.js`, sobre `cobrosDelMes`).
- El mes es el del selector de la ficha (el de "Gastos y arreglos"). Como está más abajo, el encabezado de la columna lo dice.
- Se mira el contrato vigente hoy, el de la columna "Contrato e inquilino". Si no cubría el mes elegido, "—".
- En un mes anterior a "Controlar deuda desde" sin nada registrado, "—": la app no sabe qué pasó (y esos cobros ni se leen). Con un cobro o un cargo registrado, se muestra.
- Un mes futuro sale "No cobrado".
- Mientras no llegan los cobros y los cargos dice "Cargando…"; si no se pueden leer, "sin datos" (y el aviso de cargos).
- "adelantado" se muestra solo con los adelantos leídos y mientras el mes no está cobrado.

## Límites conocidos

- En meses viejos no se busca el contrato anterior de la propiedad.

## Pruebas

Nuevas: `tests/domain/pago-del-mes.test.js` y `tests/e2e/flujo-ficha-pago.mjs` (mide que la tabla entre a 1366×768 en claro y oscuro). No se cambiaron pruebas viejas.
