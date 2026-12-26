# Cierre de contrato, entrega de llaves y calculadora de boletas

Etapa 3 de 4 (26/12/2026). Tipo GRANDE.

## Plan

- `domain/cierre.js`: la entrega, el seguimiento de cada servicio y los servicios de una propiedad desocupada (usa `pendientesFijos`, de la etapa 2).
- `domain/calculadora.js`: días y centavos de cada tramo, a quién va la boleta y los textos.
- `ui/modulos/cierre.js`: finalizar, corregir la entrega, seguimiento y calculadora. "Finalizar contrato" se mudó acá desde `contratos.js`.
- Se reutiliza: `boletasFinalizados` para la deuda del que se fue, "Nuevo gasto" para la del propietario, "Servicios para pagar" para la desocupada.

## Qué se puede romper (graphify affected)

- `armarGasto` y `guardarGastos` (Nuevo gasto, complejo): solo suman un vínculo opcional.
- `anularGastos` y `anularBoletaFinalizado`: si nacieron de la calculadora, anulan también su boleta, en el mismo lote. Los demás quedan igual.
- `separarDeudores`: suma los que solo esperan una boleta. No entran en "Ex inquilinos con deuda" ni en ningún total.
- `paraPagar` (Inicio, Carmencita, Servicios): suma los de propiedades desocupadas.

## Datos

- `contratos.entrega` = `{ fecha, cargada, lecturas, servicios, cerrados, por, en }`, opcional. `finalizadoEl` y la deuda de alquiler no la miran.
- `boletasServicios/{id}`: la boleta cargada y a quién le tocó, entera. Nace en el mismo lote que la deuda (`boletasFinalizados/bs_{id}`) o el gasto, y se anula junto. Su id sale de la propiedad, el servicio, el período y la parte: si dos personas cargan la misma a la vez, la base rechaza la segunda.
- `serviciosPagados.boletaServicioId`: el vínculo con el gasto.

## Decisiones

- El día de la entrega lo paga el que se fue; el nuevo paga desde el día en que empieza su contrato, inclusive. Lo del medio, el propietario.
- El centavo que sobra va al tramo con el resto más grande.
- Con la misma cantidad de días se sugiere primero al que se fue, después al propietario.
- Por consumo: lo que marcó el medidor hasta la entrega es del que se fue; el resto se divide por días entre el propietario y el nuevo inquilino.
- Deuda anterior aparte: se muestra, no se suma al total ni se carga sola.
- Un servicio que ya se seguía no se destilda: se cierra a mano, con motivo, y se puede reabrir.
- Un contrato que todavía no empezó se finaliza como siempre, sin entrega de llaves.
- Finalizados viejos sin entrega: la calculadora usa el día en que se finalizó y lo dice.
- Desocupada: no se avisa de meses anteriores al mes en que se cargó la entrega, para no inventar atrasados de contratos viejos.
- Una boleta que le tocó a un inquilino resuelve ese mes en "Servicios para pagar" (el mes de su vencimiento o, si no lo tiene, el de "hasta").
- Una boleta "Inmobiliario" o de "Otro" servicio queda en la deuda del que se fue como "Otro", con su nombre en el detalle.
- La del propietario se anula desde Gastos y la del que se fue desde Deudores; la del nuevo inquilino, desde la ficha de la propiedad.

## Límites

- La calculadora es en pesos.
- "Cargar pago" desde el aviso paga la boleta pero no la anota para el seguimiento: para eso está "Calcular boleta", al lado.
- Si se corrige el monto en "Nuevo gasto", vale el del gasto; la boleta conserva el total calculado.
- "Corregir deuda" sobre una deuda que nació de la calculadora también anula su boleta: el seguimiento vuelve a esperarla y se cierra a mano.
- Si una boleta empieza justo el día de la entrega, ninguna "cubre" ese día: se cierra a mano.
- Cerrar un servicio porque se dio de baja no saca el aviso mensual de la desocupada: para eso, "No lo tiene" en la propiedad.

## Arquitecto

Pidió tres arreglos: la boleta completa y sus partes no se pueden cargar las dos; el aviso de "ya hay un gasto" vale para los tres destinos; un contrato dado de baja antes de empezar no cuenta como siguiente ni como anterior. Hechos. APROBADO.

## Pruebas

- Dominio: `cierre.test.js` (con el caso de la oficina en `calculadora.test.js`), `copia.test.js`. Reglas: `cierre.test.js`. E2E: `flujo-cierre`.
- Reglas: `pagos` y `movimientos` no se tocaron, su margen no cambia.

## /ponytail-debt

Sin pendientes en el código.
