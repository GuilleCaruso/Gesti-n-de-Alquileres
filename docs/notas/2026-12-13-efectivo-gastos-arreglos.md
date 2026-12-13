# Efectivo en gastos y arreglos (13/12/2026)

## Decisión (Guillermo)

Los empleados pueden pagar **gastos y arreglos** desde las cuentas de efectivo que ven (la caja chica), nunca desde una cuenta solo del administrador. El resto de los egresos desde efectivo sigue prohibido al empleado (transferencias, pagos de liquidación, retiros, saldo inicial). Cambia la regla 15 de `PROJECT_RULES.md`.

## Cómo quedó

- Gastos y "Arreglado" ofrecen la caja chica. El empleado anula lo que pagó él ese día, igual que con un banco.
- En `firestore.rules`, un egreso en efectivo del empleado solo entra (y solo se anula) en el mismo lote que su gasto o arreglo: usando la base por fuera de la app no puede sacar plata suelta de la caja chica.

## Límites conocidos

- Los egresos del empleado desde bancos o billeteras no exigen ese vínculo (como hasta ahora).

## Pruebas que cambian a propósito

Afirmaban la regla anterior:

- Negocio: `gastos.test.js` (pagar en efectivo, cuentas que se ofrecen, quién anula) y `arreglos.test.js` (pasar a Arreglado desde la chica, quién anula).
- Seguridad (`reglas.test.js`): pagar, anular y "no escribe ninguna de las dos" desde efectivo, en gastos y arreglos.
- Punta a punta: `flujo-gastos.mjs` y `flujo-arreglos.mjs` (cuentas que ve el empleado).
