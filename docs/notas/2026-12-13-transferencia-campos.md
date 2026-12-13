# Cobro por transferencia: campos apilados y N° de operación de hasta 40

13/12/2026. Plan y diff revisados por el arquitecto.

## Qué cambia

- En "Registrar cobro", Medio de pago, Cuenta donde entra y N° de operación van uno debajo del otro, a todo el ancho y en ese orden. En efectivo, medio y cuenta también ocupan todo el ancho. Fecha de pago pasó arriba, al lado de "Cobrado ahora".
- El N° de operación admite de 4 a 40 letras o números (antes, 30). Se cuenta sin espacios, guiones ni puntos, y se guarda igual que antes.
- El campo crece a dos o más renglones cuando el número no entra en uno (celular). Ese estilo es solo de ese campo: los demás cuadros de texto (por ejemplo, la lista de puntos del editor de Carmencita) no cambian.
- El N° de operación solo se carga en Cobranzas: pago de liquidaciones, gastos, arreglos y transferencias entre cuentas no lo tienen.

## Decisiones

- **`firestore.rules` no cambia.** La base no limita el largo del número, así que no había un límite menor que subir. Rechazar 41 pediría un chequeo nuevo en la regla de `pagos`, que está cerca del límite de 1000 expresiones (decisión del 09/12: la validación queda en la app). Hay una prueba de reglas que acepta 40; no hay una que rechace 41.
- El campo no tiene `maxlength`: cortaría en silencio un número pegado con espacios o guiones.
- Ni el código ni el estilo del recibo cambian. Con 40 caracteres el renglón entra completo al imprimir.

## Pruebas cambiadas a propósito

- `operacion.test.js`: los límites pasan de 30/31 a 40/41.
- `flujo-numero-operacion.mjs`: el aviso dice "de 4 a 40".
