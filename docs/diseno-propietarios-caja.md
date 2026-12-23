# Diseño — Propietarios, Gastos, Arreglos, Liquidaciones y Caja y bancos

Estado: **aprobado e implementado** (propuesta del 04/12/2026; autor: Mariano, con Claude como arquitecto).
Las etapas 5 a 10 se detallan en `docs/etapas-5-a-10.md`.
Respeta `PROJECT_RULES.md`. Si algo de acá choca con esas reglas, mandan las reglas y se consulta.

---

## 1. Decisiones de partida (respuestas de Mariano, 04/12/2026)

| # | Tema | Decisión |
|---|---|---|
| 1 | Qué entra en una liquidación | Todo lo cobrado y no liquidado todavía, sin importar el mes del alquiler. Se puede pagar al propietario en varias veces. |
| 2 | Dólares | Cada cuenta tiene una moneda. La liquidación muestra dos netos separados ($ y US$). |
| 3 | Arranque | Hay una **fecha de arranque**. El admin carga el saldo inicial de cada cuenta. Los cobros anteriores quedan sin cuenta y no entran en las liquidaciones de la app. Todas las cuentas son de trabajo. |
| 4 | Efectivo | Lo clave es saber **cuánto hay que pagarle a cada propietario desde cada cuenta**. Cuando se saca plata del banco para pagar en efectivo, se registra como transferencia banco → caja. Los **honorarios** se reparten igual que la plata de un propietario. |
| 5 | Gastos | Los cargan los empleados e indican desde qué cuenta se pagaron. Si el gasto le corresponde al inquilino, se suma a lo que debe del alquiler. Las expensas en general ya vienen dentro del alquiler. |
| 6 | Honorarios | Sobre alquiler + expensas + servicios que van a la liquidación. |
| 7 | Saldo negativo | Pasa a la liquidación siguiente (el propietario le debe a la inmobiliaria). |
| 8 | Copropietarios | Un titular recibe toda la liquidación. La división por % queda fuera de esta etapa. |
| 9 | Empleado | Carga gastos y arreglos. **Emite e imprime la liquidación para que la firme el propietario**, pero no registra el pago. Ve caja chica y bancos, pero no la caja grande ni el total general. |

## 2. Idea central: la plata de cada cuenta está repartida entre sus dueños

Cada peso de cada cuenta le pertenece a alguien: a un **propietario**, a **Honorarios** (la inmobiliaria) o, al arrancar, a **Sin asignar**.

- Toda operación que mueve plata (cobro, gasto, pago a un especialista, pago de liquidación, transferencia, retiro de honorarios) genera **un movimiento** en la misma escritura (`writeBatch`). El movimiento dice cuánto le toca a cada dueño (`reparto`). No se carga nada dos veces (regla 11).
- **Saldo de una cuenta** = suma de sus movimientos no anulados.
- **Lo de cada dueño en una cuenta** = suma de su parte en esos movimientos.
- **Saldo del propietario** = la suma de lo que tiene en todas las cuentas = lo que hay que pagarle. La liquidación es solo una foto de ese saldo con el detalle (regla 10).

Un saldo negativo de un propietario en una cuenta significa que se pagó un gasto suyo con plata de otros que estaba en esa cuenta. Lo que manda es su saldo total.

## 3. Modelo de datos

Se reutilizan las colecciones previstas. No hay colecciones nuevas, salvo el documento `config/caja`.

### `config/caja` (solo el admin escribe)
`{ fechaArranque: 'aaaa-mm-dd' }`. Mientras no exista, la app se comporta exactamente como hoy: Cobranzas no pide cuenta.

### `cuentas/{id}` (solo el admin escribe; ya tiene reglas)
`{ nombre, tipo: 'banco'|'billetera'|'efectivo', efectivo: bool, moneda: 'ARS'|'USD', soloAdmin: bool, activa: bool, orden }`
Los nombres reales los carga el admin en la app; no se escriben en el código (el repo es público). Una cuenta no se borra: se desactiva.

### `movimientos/{id}` (ya tiene reglas; se amplían)
```
{ cuentaId, moneda, tipo: 'ingreso'|'egreso', monto, fecha: 'aaaa-mm-dd',
  reparto: [{ titular: 'prop:<personaId>' | 'honorarios' | 'sinAsignar' | 'adelantos', monto }],   // suma = monto
  origen: { tipo: 'cobro'|'gasto'|'arreglo'|'liquidacion'|'transferencia'|'retiroHonorarios'|'saldoInicial'|'adelanto',
            id, detalle },                     // id del pago/gasto/arreglo/liquidación/transferencia
  propertyId?, contractId?, periodo?,          // para mostrar "de qué alquiler"
  transferenciaId?,                            // une egreso e ingreso de una transferencia
  soloAdmin, creadoPor, creadoEn, anulado?: { por, en, motivo } }
```

### `pagos/{contractId_periodo}` (existente; cambio mínimo)
A cada cobro nuevo de `cobros[]` se le agregan `cuentaId` y `movimientoId`. Para la app, el `medio` sigue siendo "Efectivo"/"Transferencia". Deshacer un cobro anula su movimiento en la misma escritura.

### `serviciosPagados/{id}` = **Gastos de propiedades** (ya tiene reglas)
```
{ propertyId, ownerId,            // ownerId copiado de la propiedad al cargar
  contractId?,                    // si la propiedad tenía inquilino
  tipo: 'Luz'|'Gas'|'Agua'|'Municipal'|'Inmobiliario'|'Expensas'|'Otro', detalle,
  monto, moneda, fecha, cuentaId, movimientoId,
  aCargo: 'propietario'|'inquilino', periodoCargo?,   // mes del alquiler donde se le suma al inquilino
  obs, creadoPor, creadoEn, anulado? }
```
`deudasServicios` no se usa en esta etapa (regla 7).

### `arreglos/{id}` (ya tiene reglas)
```
{ propertyId, ownerId, contractId?, descripcion, especialista, urgente,
  etapa: 'Pendiente'|'En curso'|'Arreglado', costo, moneda,
  pagaQuien: 'propietario'|'inquilino', fechaAviso, fechaArreglado?,
  fechaPago?, cuentaId?, movimientoId?, periodoCargo?,   // solo con el pago al técnico
  tuvoPago?,                                             // alguna vez se le anuló un pago
  historial: [{ etapa, fecha, por }], obs, creadoPor, anulado? }
```
**"A pagar" no se guarda como etapa (23/12/2026).** Un arreglo `Arreglado` sin `movimientoId` está a pagar: el trabajo terminó y falta pagarle al técnico; no mueve plata ni suma deuda. Con `movimientoId` ya se pagó, con fecha `fechaPago` (los de antes no la tienen: vale `fechaArreglado`). Anular el pago le saca `movimientoId`, `cuentaId`, `fechaPago` y `periodoCargo`, y vuelve a estar a pagar.

**"Liquidado" y "Cobrado al inquilino" tampoco se guardan: se calculan.** Un arreglo del propietario está Liquidado cuando su movimiento entra en una liquidación pagada del todo. Uno del inquilino está Cobrado cuando el inquilino pagó el mes donde se le cargó (regla 22). Además queda la marca `tuvoPago`: ese arreglo ya no se borra; el admin lo cierra con "Anular arreglo", que agrega `anulado` con motivo.

### `liquidaciones/{id}` (ya tiene reglas; nunca se borra)
```
{ ownerId, numero, fecha, creadaPor,
  movimientos: [movimientoId...],                        // lo nuevo que entra en esta liquidación
  totales: { ARS: { cobrado, honorarios, gastos, arreglos, saldoAnterior, neto },
             USD: { ... } },
  pagos: [{ fecha, cuentaId, moneda, monto, movimientoId, por }],
  estado: 'Emitida'|'Pagada parcial'|'Pagada'|'Anulada', anulada?: { por, en, motivo } }
```
Los montos se guardan como foto porque el propietario firma ese papel y no puede cambiar después. Se calculan siempre desde los movimientos, y una prueba verifica que coinciden. Si una liquidación se anula, sus movimientos vuelven a quedar "sin liquidar".

## 4. Cálculos

**Reparto de un cobro.** Base = alquiler + expensas + servicios del mes. Los cargos al inquilino (gastos y arreglos a su cargo) no llevan honorarios.
- Porcentaje: honorarios = % × (parte del cobro que corresponde a la base). Si el pago es parcial, se reparte en proporción entre base y cargos.
- Monto fijo: **en cada cobro del mes se descuenta lo que falte para completar el fijo**: `min(fijo − honorarios ya descontados en los cobros de ese mes con movimiento no anulado, monto del cobro)`. Ejemplo: fijo 50.000, pagos de 30.000 y 40.000 → honorarios 30.000 y 20.000. Si se anula un cobro, el siguiente vuelve a completar lo que falte. (Corregido por Mariano el 04/12/2026.)
- Reparto: `prop:<dueño del contrato>` = cobro − honorarios; `honorarios` = honorarios.

**Gasto o arreglo pagado por la inmobiliaria.** Egreso de la cuenta elegida, todo a `prop:<dueño de la propiedad>`. Si es a cargo del inquilino, además se le suma al mes `periodoCargo`. Cobranzas y Deudores lo calculan desde el gasto o arreglo, no se copia al pago (regla 9). Cuando el inquilino lo paga, vuelve al propietario sin honorarios.

**Transferencia.** Egreso en el origen e ingreso en el destino, con el mismo reparto. Hay tres opciones:
- "Todo": mueve lo de cada dueño tal cual está.
- "Lo de un propietario" (o "Honorarios").
- "Un monto de un dueño".

Solo entre cuentas de la misma moneda.

**Retiro de honorarios** (solo el admin). Egreso con reparto `honorarios`.

**Liquidación.** Toma los movimientos del propietario no anulados y no incluidos en otra liquidación no anulada, más el saldo pendiente de las anteriores. Neto = saldo total del propietario. Pagar = egresos `prop:` desde una o varias cuentas. Queda "Pagada parcial" hasta cubrir el neto.

**Redondeo (14/12/2026, pedido de la oficina; la diferencia pasa a honorarios).** En pesos, el neto a favor va siempre al múltiplo de $ 1.000 anterior; con menos de $ 1.000 queda en $ 0; cero, negativo y US$ no se redondean. El papel muestra solo el neto ya redondeado. La diferencia pasa del propietario a honorarios con un movimiento de monto 0 (`origen {tipo:'ajusteHonorarios', id: liquidación}`, `reparto` = `prop:<id>` −d y `honorarios` +d) que nace en el mismo lote que la liquidación y se anula con ella: al pagar el neto, el saldo del propietario queda en 0. El ejemplo de abajo es sin redondeo.

### Ejemplo numérico (propietaria Ana, todo en pesos, honorarios 5%)

| Operación | Cuenta | Reparto |
|---|---|---|
| Cobro casa A: alquiler 500.000 + expensas 40.000, transferencia | Banco 1 | Ana +513.000 · Honorarios +27.000 |
| Cobro depto B: 300.000 en efectivo | Caja chica | Ana +285.000 · Honorarios +15.000 |
| Gasto luz depto B: 12.000 | Billetera | Ana −12.000 |
| Arreglo plomero casa C (vacía), paga propietario: 30.000 | Banco 1 | Ana −30.000 |

- Lo de Ana por cuenta: Banco 1 **483.000**, Caja chica **285.000**, Billetera **−12.000** → saldo **756.000**.
- Liquidación: cobrado 840.000 − honorarios 42.000 − gastos 12.000 − arreglos 30.000 = **756.000** ✔ (coincide con el saldo).
- Retiran del Banco 1 "lo de Ana" a la caja grande: Banco 1 Ana 0, Caja grande Ana +483.000.
- Pago en efectivo: 483.000 de la caja grande + 273.000 de la caja chica = 756.000 → liquidación **Pagada**. La caja chica tenía 285.000 de Ana y se pagan 273.000: sobran 12.000 ahí y faltan 12.000 en la Billetera. La app anota la compensación entre esas dos cuentas (ver abajo) y las dos quedan en 0.
- Honorarios: Banco 1 27.000 + Caja chica 15.000 = 42.000, disponibles para "Retiro de honorarios".

### Compensación entre cuentas (13/12/2026, pedido de Guillermo)

Al pagar una liquidación desde una cuenta donde el propietario no tiene la plata, la app anota en el mismo lote movimientos de monto 0 (`origen {tipo:'compensacion', id: liquidación, pago: egreso}`, `reparto` = `prop:<id>` ±x y `compensacion` ∓x). El saldo de las cuentas no cambia; el propietario no queda con plata en una cuenta y en contra en otra.

## 5. Permisos (se aplican en `firestore.rules`, regla 16)

| | Admin | Empleado |
|---|---|---|
| Cuentas y fecha de arranque | Crea y edita | Ve las que no son `soloAdmin` |
| Saldo inicial, retiro de honorarios | Sí | No |
| Cobro (genera movimiento) | Sí | Sí, en efectivo (caja chica) o transferencia (bancos y billeteras) |
| Transferencias | Todas | Solo desde bancos o billeteras hacia cuentas que ve (nunca desde efectivo, regla 15) |
| Gastos, arreglos, pago al especialista | Sí | Sí, desde bancos, billeteras o la caja chica (regla 15, 13/12/2026); nunca una cuenta `soloAdmin` |
| Emitir e imprimir liquidación | Sí | Sí |
| Registrar pago o anular liquidación | Sí | No |
| Total general, honorarios del mes, caja grande | Ve | No ve (regla 14) |

Cambios en las reglas:
- `movimientos`: moneda igual a la de la cuenta; `reparto` es una lista no vacía; `origen.tipo` válido. El empleado no puede crear `saldoInicial`, `retiroHonorarios` ni `liquidacion`. La única modificación permitida es agregar `anulado` (`affectedKeys().hasOnly(['anulado'])`). Nunca se borran.
- `liquidaciones`: el empleado crea con estado "Emitida". Solo el admin modifica `pagos`, `estado` y `anulada`.
- `arreglos`: sin movimiento se admiten las tres etapas y ningún campo del pago. El pago entra con su egreso en el mismo lote y solo desde Arreglado sin pagar. Pagado no se edita ni se borra: solo pierde los campos del pago, si su egreso se anula en el mismo lote. Anular el pago deja la marca `tuvoPago`, que no se puede sacar: ese no se borra (regla 12), el admin lo anula con motivo. Uno anulado no cambia más.
- `config/caja`: ya está cubierto por `config/{id}` (solo el admin escribe).

Límite conocido: Firestore no oculta campos. El empleado podría sumar honorarios a partir del `reparto`, igual que hoy puede hacerlo desde `contratos.honorarios`. La pantalla no se los muestra.

## 6. Pantallas

- **Configuración → Cuentas** (admin): alta y edición, activar o desactivar, fecha de arranque, saldo inicial.
- **Caja y bancos** (menú): cuentas con su saldo. El admin ve además el total general por moneda. Al entrar en una cuenta: cuánto hay de cada propietario y de Honorarios (esta última línea solo la ve el admin), y los movimientos del mes con origen ("Alquiler nov – Rivadavia 123 – Ana Pérez"). Acciones: Transferir, Retirar honorarios (admin) y anular una transferencia o un retiro.
- **Cobranzas**: al cobrar se elige la cuenta. Efectivo → cajas que el usuario ve; transferencia → bancos y billeteras de la moneda del contrato. Nada más cambia.
- **Gastos** (menú): alta e historial por mes (selector de mes, filtro por propiedad o propietario) y anular.
- **Arreglos** (menú): alta, lista por etapa, y cuatro pestañas: Pendientes, En curso, Arreglados (historial por mes) y A pagar. "Arreglado" pide la fecha y, si se saben, técnico y costo. "Registrar pago", en A pagar, pide fecha, costo, técnico, cuenta y quién paga; "Anular pago" lo devuelve a A pagar; "Anular arreglo" cierra uno que tuvo un pago.
- **Propietarios** (menú): lista con saldo a pagar ($ y US$). La ficha muestra propiedades (alquiladas y vacías), contratos, gastos, arreglos, liquidaciones, saldo por cuenta y el botón "Emitir liquidación".
- **Liquidación**: desglose por propiedad (cobrado, honorarios, gastos, arreglos, saldo anterior, neto), **impresión A4 con espacio para la firma del propietario** (regla 4) y, para el admin, "Registrar pago" (una o varias cuentas) y "Anular".

## 7. Pruebas nuevas

- **Dominio (Vitest):**
  - saldos por cuenta y por dueño;
  - reparto de cobro (porcentaje, monto fijo completado entre los cobros del mes, pago parcial, cargos sin honorarios, US$);
  - liquidación (solo lo no liquidado, saldo anterior, anulada libera movimientos, neto = saldo);
  - "Liquidado" y "Cobrado al inquilino" calculados de los arreglos; uno a pagar no suma nada;
  - cargos al inquilino en cobros del mes y deudores;
  - copia de seguridad con las colecciones nuevas.
- **Reglas (emulador):**
  - el empleado no lee cuentas ni movimientos `soloAdmin`;
  - el empleado no hace egresos desde efectivo (salvo gastos y arreglos desde la caja chica, regla 15), ni retiro de honorarios, ni saldo inicial;
  - se rechaza un movimiento con moneda distinta a la de su cuenta;
  - solo se puede agregar `anulado`;
  - el empleado emite liquidaciones pero no registra pagos;
  - nada se borra.
- **Punta a punta (Playwright):** cobro con cuenta → saldo; gasto → liquidación → impresión → pago; el empleado no ve la caja grande ni el total. Todas las pruebas actuales tienen que seguir en verde.

## 8. Riesgos para lo que ya funciona

1. **Cobranzas es crítica.** El cambio queda apagado hasta que exista `config/caja`. Las pruebas actuales de cobro y recibo deben pasar sin tocarlas.
2. **Deudores y Cobranzas con cargos** (`consultas.js`). Es el cambio más delicado: va en una etapa propia con pruebas antes y después.
3. **Cobro sin movimiento o movimiento sin cobro.** Siempre se escriben en la misma escritura y se deshacen juntos. Una prueba lo verifica.
4. **`contratos.ownerId` y `propiedades.ownerId` pueden no coincidir.** Los cobros usan el del contrato y los gastos el de la propiedad. La ficha del propietario avisa las diferencias para que el admin las corrija.
5. **Copia de seguridad:** `copia.js` tiene que incluir cuentas, movimientos, gastos, arreglos y liquidaciones desde la primera etapa que los escriba.
6. **Lecturas del plan gratis** (50.000 por día). Los movimientos se cargan solo al entrar en Caja, Propietarios o Liquidación, y desde la fecha de arranque. Si con los años crece, se evalúa un cierre mensual.
7. **Hay otra sesión trabajando en `main`.** Por eso cada etapa es un PR chico que se mergea antes de empezar la siguiente.

## 9. Fuera de alcance

Copropietarios con %, número correlativo de recibo, honorarios reales importados, conciliación con extractos bancarios, gastos de oficina (regla 24), WhatsApp automático, restaurar copia desde la app.

## 10. Plan por etapas (un PR por etapa, desde `main` actualizado)

| Etapa | Qué | Toca |
|---|---|---|
| 0 | Preparar la compu, verificar pruebas, subir este diseño y `CLAUDE.md` | docs, notas |
| 1 | Cuentas y saldos: reglas, cálculo de saldos, Configuración → Cuentas, fecha de arranque, saldo inicial, Caja y bancos (solo lectura), copia | rules, domain, ui, services |
| 2 | Cobro con cuenta y reparto de honorarios; deshacer anula | cobranzas, domain, services |
| 3 | Transferencias, retiro de honorarios, detalle de movimientos | caja, domain |
| 4 | Gastos de propiedades (a cargo del propietario) | nuevo módulo, domain |
| 5 | Cargos al inquilino en Cobranzas y Deudores | consultas, cobranzas, deudores, gastos |
| 6 | Arreglos con etapas (regla 22) | nuevo módulo, domain |
| 7 | Propietarios: lista y ficha (solo lectura) | nuevo módulo, domain |
| 8 | Liquidaciones: emitir e imprimir para firmar | módulo liquidación, impresión |
| 9 | Liquidaciones: registrar pago, anular, arreglos "Pagado" | liquidación, rules |
| 10 | Repaso integral: guía, README, notas, prueba completa con datos de mentira | docs |
