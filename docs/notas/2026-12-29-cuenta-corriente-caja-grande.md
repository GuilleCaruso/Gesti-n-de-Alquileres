# Cuentas corrientes con la caja grande

29/12/2026. Tipo PLATA/IMPRESIÓN/REGLAS. Mariano autorizó en el pedido el cambio de `firestore.rules`, el merge y la publicación.

## Qué cambia

- En una cuenta corriente, el **administrador** puede elegir cualquier cuenta activa, también las "solo administrador", en pesos y en dólares: en "Pagamos algo suyo", en "Nos transfirió" y al pagar un gasto fijo desde "Servicios para pagar".
- El **empleado** sigue sin poder: no se le ofrecen y la base lo rechaza. Tampoco puede anular lo cargado con una de esas cuentas.
- El renglón queda con `reservado == false`: el saldo es el mismo para todos. El empleado ve fecha, concepto, importe y el nombre de la cuenta, sin enlace. No lee el movimiento ni la cuenta.
- "Nos transfirió plata" ahora dice "Nos transfirió plata o entregó efectivo".

## Cómo

- `domain/familia.js`: `cuentasParaCorriente`, que usan la ventana y `armarCarga`. Es la lista de los dueños sin los pedidos.
- `firestore.rules`, `familiaValida`: se sacó `soloAdmin == false` para `pagamos` y `transferencia`. Al empleado lo siguen frenando `permitidoEmpleado` (cargar) y la regla de anular, que exigen una cuenta que no sea solo del administrador.
- `reservadoBien` no cambió: solo lo de un dueño puede ser reservado.

## Qué se puede romper (graphify affected)

- `cargaModal` (Cuentas de la familia y Servicios para pagar): cambia la lista de cuentas solo para el administrador.
- `honorariosRetirables`, `resumenCuentas` y los totales de caja: no se tocaron. Ya cuentan lo que deben las cuentas corrientes en todas las cuentas. Revisado con el ejemplo.
- Dueños, pedidos, gastos de propiedades, arreglos y cobros siguen igual.

## El ejemplo

| | Caja grande | Nos debe |
|---|---|---|
| Al empezar | 500.000 | 100.000 |
| Gasto de 80.000 | 420.000 | 180.000 |
| Entrega 50.000 | 470.000 | 130.000 |
| Anulando los dos | 500.000 | 100.000 |

Igual en pesos y en dólares.

## Decisiones

- El texto nuevo es fijo, no depende de la cuenta elegida: el empleado no sabe si una cuenta reservada es de efectivo. También sale así en la columna "Tipo" de la copia en Excel.
- Lo que alguien debe baja lo que se puede retirar de honorarios, salga de la cuenta que salga: esa plata la puso la inmobiliaria.
- Los gastos pagados desde su banco siguen anotándose en una cuenta que ven todos.

## Pruebas

- Dominio: el ejemplo en pesos y dólares, con honorarios retirables y resumen; la lista de cuentas de cada uno.
- Reglas: el administrador puede y el empleado no (cargar, anular, leer el movimiento), en pesos y dólares.
- E2E: `flujo-familia-caja-grande`, con administrador y empleado.
- Cambiadas a propósito: en `familia.test.js` (dominio y reglas), las que decían que el administrador tampoco podía. Ahora dicen que el que no puede es el empleado.

## Límites

- En Caja y bancos el empleado ve, por cuenta, solo lo de las cuentas que ve: la suma de ahí puede no coincidir con el saldo de Cuentas de la familia, que es el completo (pendiente 109).

## /ponytail-debt

Sin pendientes en el código.
