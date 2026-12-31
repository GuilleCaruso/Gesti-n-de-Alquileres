# Etapas 5 a 10 — especificación para construir de corrido

Complementa `docs/diseno-propietarios-caja.md` (si algo choca, manda el diseño y se consulta). Se construye en la rama `mariano/etapa-4-gastos` (PR #24), una etapa detrás de otra. Se prueba en el link de `caruso-pruebas` y se mergea todo junto cuando lo aprueba Guillermo.

Decisión de arranque (05/12/2026): las cuentas empiezan en **0** en la fecha de arranque. Lo cobrado antes se liquida por fuera, como hasta hoy. No hace falta repartir saldos iniciales.

---

## Etapa 5 — Cargos al inquilino y frenos de borrado

### 5.0 Commit previo: frenos y cuentas reservadas
- **Borrar contrato:** no se puede si tiene gastos o movimientos (anulados incluidos). **Borrar persona:** no se puede si figura en gastos (`ownerId`) o en movimientos (`prop:<id>`). Se resuelve con una consulta limitada a 1 resultado. Es el mismo criterio que el freno de propiedades de la Etapa 4.
- **Cobros, gastos y arreglos solo en cuentas que no son `soloAdmin`**, en la app y en `firestore.rules`: si `origen.tipo` es `cobro`, `gasto` o `arreglo`, la cuenta tiene que tener `soloAdmin == false`. La caja grande recibe solo transferencias y paga liquidaciones y retiros. Motivo: el empleado tiene que poder calcular el saldo de cada propietario (Etapa 7) sin leer la caja grande. Si el admin cobra en efectivo, lo cobra en la caja chica y después lo pasa a la caja grande.

### 5.1 Gasto a cargo del inquilino
- En el alta de un gasto, "¿Quién paga?" ofrece Propietario (lo de siempre) o Inquilino. Inquilino solo se puede elegir si la propiedad tiene un contrato activo. Pide `periodoCargo`, el mes del alquiler en el que se le suma (por defecto, el mes actual).
- El movimiento es el mismo: egreso desde la cuenta y reparto `prop:<ownerId>`, porque el propietario lo adelanta. Cuando el inquilino lo paga, vuelve al propietario **sin honorarios**.
- Reglas: `aCargo` puede ser `'propietario'` o `'inquilino'`; si es `'inquilino'`, `contractId` y `periodoCargo` son obligatorios.

### 5.2 Los cargos se suman a lo que debe (calculado, regla 9)
- Función pura `cargosDelMes(contractId, periodo, gastos, arreglos)`: gastos y arreglos con aCargo inquilino, no anulados, de ese contrato y mes. Los arreglos entran desde la Etapa 6.
- Total del mes = alquiler + expensas + servicios + cargos. Se usa en Cobranzas, Deudores, Inicio, el aviso "debe N meses", el reclamo por WhatsApp, el recibo y los recibos del mes.
- **Si se agrega un cargo a un mes ya pagado, ese mes vuelve a figurar con saldo.** El estado que se muestra (Pendiente, Parcial o Pagado) se calcula con montos, no se toma del campo guardado.
- Cobro: "no deja cobrar de más" incluye los cargos. Reparto: los honorarios salen solo de la parte base. En un pago parcial, el monto se reparte en proporción entre la base y los cargos. Para honorarios fijos se completa lo que falte, sobre la parte base.
- Recibo: una línea por cargo ("Reintegro – Luz – $ 12.000") y el total. Los recibos del mes van por el importe completo con los cargos. El diseño del recibo no cambia en nada más (regla 4).
- Anular un gasto a cargo del inquilino: no se puede si ese mes ya tiene cobros. En ese caso aparece "Primero deshacé los cobros de <mes>".

### 5.3 Pruebas
- **Dominio:** cargos del mes; total con cargos; mes pagado que vuelve a tener saldo; reparto sin honorarios sobre los cargos (porcentaje, fijo y parcial); deudores con cargos.
- **Reglas:** `aCargo` inquilino sin `contractId` se rechaza; cobro o gasto en una cuenta `soloAdmin` se rechaza.
- **e2e:** gasto de luz a cargo del inquilino → aparece en Cobranzas y Deudores de ese mes → se cobra → el recibo muestra el reintegro → la cuenta del propietario queda neta y Honorarios no cambia. Las pruebas viejas de Cobranzas, recibos y Deudores no se tocan.

---

## Etapa 6 — Arreglos (regla 22)

- **Colección `arreglos`** con los campos del diseño. Se puede cargar con o sin inquilino.
- **Etapas:** Pendiente → En curso → **Arreglado**. Para pasar a Arreglado se piden fecha, costo > 0, especialista, cuenta desde la que se le pagó y quién paga (Propietario o Inquilino; si es Inquilino, también `periodoCargo`). En el mismo writeBatch se escribe el movimiento de egreso con reparto `prop:<ownerId>` y origen `arreglo`.
- **"Pagado" no se guarda.**
  - Si paga el propietario: se muestra Pagado cuando su movimiento está en una liquidación Pagada (Etapa 9); hasta entonces dice "Arreglado – se descuenta en la próxima liquidación".
  - Si paga el inquilino: se muestra Pagado cuando ese mes no tiene saldo.
- **Los cargos de arreglos** a cargo del inquilino entran en `cargosDelMes` (Etapa 5).
- **Modificaciones:** mientras no esté Arreglado, se puede editar todo. Una vez Arreglado, solo se puede anular (con confirmación), y eso anula el movimiento. Si es a cargo del inquilino y ese mes tiene cobros, se aplica el mismo freno que en los gastos.
- **Reglas:**
  - crea y modifica un usuario activo;
  - una vez que hay `movimientoId`, la única modificación es agregar `anulado`;
  - el admin borra solo si no hay `movimientoId` (cargado por error);
  - el empleado paga desde bancos o billeteras;
  - nunca en cuentas `soloAdmin` (5.0).
- **Pantalla "Arreglos"** (menú, admin y empleado):
  - pestañas por etapa (Pendientes, En curso, Arreglados);
  - historial por mes (fecha de arreglado, flechas ‹ ›);
  - filtros por propiedad y propietario;
  - marca de urgente.
- **Frenos de borrado:** propiedad, contrato y persona también consideran los arreglos.
- **Copia de seguridad:** hoja "Arreglos".
- **Pruebas:** dominio (transiciones, Pagado calculado en los dos casos, cargo al inquilino); reglas (no se modifica después de Arreglado, solo se borra sin movimiento); e2e (alta, En curso, Arreglado desde un banco → baja la parte del propietario; uno a cargo del inquilino → aparece en Cobranzas).
- **Fuera de alcance:** fotos y documentos (no hay Storage).

---

## Etapa 7 — Propietarios (solo lectura)

- **Saldo del propietario, igual para los dos roles:** suma de la parte `prop:<id>` de los movimientos no anulados con origen `cobro`, `gasto` o `arreglo`, menos los pagos registrados en sus liquidaciones no anuladas. Las transferencias no cuentan porque no cambian el total. Por 5.0, esos movimientos nunca están en cuentas `soloAdmin`, así que el empleado llega al mismo número. **Prueba obligatoria:** para el admin, ese saldo es igual a la suma de lo del propietario en todas las cuentas.
- **Lista "Propietarios"** (menú, admin y empleado): las personas con rol Propietario o que figuran como `ownerId` de una propiedad.
  - columnas: N° de propiedades (alquiladas / vacías), saldo a pagar ($ y US$);
  - buscador por descarte y "Ordenar por", como las otras listas;
  - sin total general.
- **Ficha del propietario:**
  - datos de contacto;
  - propiedades, alquiladas (con contrato e inquilino) y vacías;
  - contratos activos;
  - gastos y arreglos (los del mes, con flechas ‹ ›);
  - liquidaciones (vacía hasta la Etapa 8);
  - saldo ($ y US$). Por cuenta: el admin ve todas; el empleado ve las que puede ver y una línea "Otras cuentas" con la diferencia.
- **Aviso de inconsistencia:** si `contrato.ownerId` es distinto de `propiedad.ownerId`, la ficha lo avisa para que el admin lo corrija.
- **Pruebas:** dominio (saldo con el ejemplo de Ana del diseño; igualdad con la suma por cuentas; inconsistencias); e2e (lista, ficha y saldo correcto para admin y empleado).

---

## Etapa 8 — Liquidación: emitir e imprimir

- **"Emitir liquidación"** desde la ficha del propietario, para admin y empleado.
  - Toma los movimientos `cobro`, `gasto` y `arreglo` del propietario que no están anulados y no figuran en otra liquidación no anulada.
  - Suma el **saldo anterior**: lo que quedó pendiente de su última liquidación no anulada.
  - Guarda el documento en `liquidaciones` (estado "Emitida") con `movimientos`, `totales` por moneda (cobrado, honorarios, gastos, arreglos, saldoAnterior, neto) y un número legible.
  - No se puede emitir si no hay nada nuevo ni saldo pendiente.
- **Saldo de liquidaciones anteriores (calculado, no se modifica la anterior):** una liquidación queda "Incluida en la N° X" si hay otra posterior no anulada del mismo propietario. Solo se le pueden registrar pagos a la última.
- **Prueba obligatoria:** el neto de cada moneda es igual al saldo del propietario (Etapa 7) en el momento de emitirla.
- **Impresión A4** (regla 4), con el estilo de los recibos actuales:
  - logo y datos de la inmobiliaria, N° de liquidación, fecha y propietario;
  - por propiedad: alquileres cobrados (mes, inquilino, monto), honorarios, gastos y arreglos (con concepto y fecha);
  - saldo anterior y neto en $ y en US$ (por separado);
  - pagos registrados, si los hay;
  - **espacio para la firma y la aclaración del propietario**, y "Documento no válido como factura".
  - Se puede reimprimir siempre.
- **Pantalla:** en la ficha, la lista de liquidaciones (número, fecha, neto, estado) con "Ver" e "Imprimir".
- **Reglas:** el empleado crea con estado "Emitida" y sin pagos; solo el admin modifica `pagos`, `estado` y `anulada`; nunca se borran.
- **Pruebas:** dominio (solo lo no liquidado, saldo anterior, anulada libera movimientos, neto = saldo, US$ separado); reglas; e2e (el empleado emite e imprime; se ve el espacio para la firma).

---

## Etapa 9 — Liquidación: pago y anulación (solo el admin)

- **"Registrar pago"** en la última liquidación del propietario:
  - una o varias líneas (cuenta y monto) en la moneda de la liquidación, desde cualquier cuenta, incluida la caja grande;
  - la app sugiere las cuentas donde el propietario tiene saldo positivo;
  - el total no puede superar lo pendiente;
  - cada línea genera un movimiento de egreso con origen `liquidacion` y reparto `prop:<id>`, en el mismo writeBatch que la actualización de `pagos` y del estado ("Pagada parcial" o "Pagada").
- **Deshacer el último pago** (con confirmación): anula su movimiento y lo saca de `pagos`.
- **Anular la liquidación:** solo si no tiene pagos. Sus movimientos vuelven a quedar sin liquidar.
- **Arreglos a cargo del propietario:** se muestran Pagado cuando su liquidación queda Pagada (calculado).
- **Pruebas:**
  - dominio: pago en dos partes → Pagada parcial → Pagada; el saldo del propietario baja; deshacer; Pagado de los arreglos;
  - reglas: el empleado no registra pagos ni anula;
  - e2e: el ejemplo de Ana completo (cobros, gasto, arreglo, emitir, pasar "lo de Ana" a la caja grande, pagar desde dos cuentas → Pagada, saldo 0).

---

## Etapa 10 — Repaso y arranque

- **Inicio:** sacar "Próximamente…" y, solo para el admin, un aviso si no hay fecha de arranque ("Caja sin configurar").
- **Revisión general** (el arquitecto, con todo el diff de las Etapas 4 a 10):
  - menús por rol;
  - frenos de borrado;
  - copia de seguridad con todas las colecciones nuevas;
  - nada con historia se borra;
  - nombres inventados en las pruebas;
  - lo que se ve en el celular.
- **e2e "mes simulado":** fecha de arranque, cuentas, cobros (con uno parcial y uno en US$), un gasto a cargo del propietario y otro del inquilino, un arreglo, una transferencia a la caja grande, la liquidación emitida, impresa y pagada, y el retiro de honorarios. Se verifican los saldos finales de cada cuenta y de cada titular.
- **Documentación:**
  - `notas.md` (Historial);
  - `app/README.md` (modelo de datos completo);
  - en este archivo, una sección final **"Puesta en marcha"** para Guillermo:
    1. crear las cuentas (nombres reales, moneda, cuáles son solo del admin);
    2. poner la fecha de arranque (las cuentas empiezan en 0);
    3. qué cambia para los empleados;
    4. **cómo volver atrás** si algo falla: `git revert -m 1 <commit del merge>`, en un PR. Los datos nuevos no molestan a la versión anterior.
- **PR #24:** el título pasa a "Etapas 4 a 10: Gastos, Arreglos, Propietarios y Liquidaciones", con una descripción por etapa.

---

## Puesta en marcha

Para Guillermo, cuando apruebe el link de prueba (caruso-pruebas). Los nombres reales de cuentas y personas se cargan solo en la app: nunca en el repo.

### Antes del merge
Entrar a la app real y hacer una **copia de seguridad** (Configuración → Descargar copia de seguridad). Guardar los dos archivos.

### 1. Crear las cuentas
Configuración → Cuentas → "Nueva cuenta", una por cada caja, banco o billetera, con su nombre, tipo y moneda (pesos o dólares).
Marcar **"Solo la ve el administrador"** en la caja grande y en cualquier otra que los empleados no deban ver.
En esas cuentas no se anotan cobros, gastos ni arreglos: reciben transferencias y pagan liquidaciones y retiros. Si el administrador cobra en efectivo, lo cobra en la caja chica y después lo pasa a la caja grande.

### 2. Poner la fecha de arranque
Configuración → Cuentas → "Cargar fecha". Las cuentas **empiezan en 0** en esa fecha: no hace falta cargar saldos iniciales. Lo cobrado antes se liquida por fuera, como hasta hoy.
Desde ese día, cada cobro pide la cuenta donde entra. Mientras falte la fecha, al administrador le aparece "Caja sin configurar" en Inicio.

### Antes de que los empleados usen Propietarios
En Caja y bancos, entrar a cada cuenta marcada "Solo administrador" y revisar que **no tenga cobros, gastos ni arreglos** (solo transferencias, retiros, pagos de liquidaciones y saldos iniciales). Esto importa si ya se habían usado cuentas con la versión anterior. Si hay alguno, el saldo de ese propietario le va a salir distinto al empleado: deshacerlo y volver a cargarlo en otra cuenta, y si no se puede, avisar antes de seguir.

### 3. Qué cambia para los empleados
- Menú nuevo: **Gastos**, **Arreglos** y **Propietarios**.
- Cobrar pide la cuenta. El empleado cobra en las cuentas que ve y paga gastos y arreglos solo desde bancos o billeteras (nunca en efectivo).
- Un gasto o arreglo "a cargo del inquilino" se suma solo al alquiler del mes elegido y sale en el recibo como "Reintegro".
- Para corregir un gasto o un arreglo terminado: se anula y se carga de nuevo. Si el inquilino ya pagó ese mes, primero hay que deshacer el cobro.
- En Propietarios ven cuánto hay que pagarle a cada uno y pueden **emitir e imprimir** liquidaciones. Pagarlas, deshacer un pago o anularlas es solo del administrador ("Deshacer pago" saca de a una cuenta: un pago hecho desde dos cuentas se deshace en dos veces). La plata que está en cuentas que no ven aparece como "Otras cuentas".

### 4. Cómo volver atrás si algo falla
Con `git revert -m 1 <commit del merge>`, en una rama y un pull request; al aprobarlo, se publica la versión anterior. Los datos nuevos no se borran y la versión anterior sigue abriendo, pero **con estos límites**:
- El revert también vuelve a publicar las **reglas de seguridad viejas**, que permiten a cualquier usuario activo escribir sin controles en gastos, `arreglos` y `liquidaciones`, y cobrar en cuentas solo del administrador.
- La versión anterior no muestra Gastos, Arreglos, Propietarios ni liquidaciones.
- No suma los cargos al inquilino en Cobranzas, Deudores ni recibos: esos importes hay que cobrarlos teniéndolos anotados aparte, y un mes cobrado con cargos puede verse con montos que no cierran.
- No frena el borrado de propiedades, contratos o personas que tienen gastos o arreglos.
- Su copia de seguridad no incluye gastos, arreglos ni liquidaciones: hacer una copia **antes** de volver atrás.
- Los cobros que se hagan con la versión anterior siguen anotando movimientos, sin cargos. Antes de volver a la versión nueva (revirtiendo el revert), revisar que no haya quedado ninguno en una cuenta solo del administrador.

### Volver atrás los tickets (31/12/2026)
Al revertir el registro de tickets, **dejar en `firestore.rules` el bloque `match /tickets`** (y los índices): sacarlo deja los tickets guardados sin que nadie los pueda leer, y además una ventana que siga abierta con la versión nueva no podría guardar nada, porque cada guardado lleva su ticket en el mismo lote. Los tickets no se borran. Mientras esté la versión anterior no se anota nada: ese tiempo queda sin tickets y no se completa después.

Lo mismo con `match /hojasImpresas` (cierre del día): dejarlo. La versión anterior no lo usa; al volver a la nueva, las hojas que ya estaban al día siguen al día.
