# Reactivar un contrato finalizado por error

26/12/2026. Tipo PLATA/IMPRESIÓN/REGLAS. Merge autorizado por Mariano si el arquitecto aprueba y Actions está en verde.

## Plan

- `domain/reactivar.js`: por qué no se puede, qué meses se ofrecen, qué deuda va a figurar y qué se guarda para deshacer.
- `ui/modulos/reactivar.js`: el botón de la ficha y la ventana.
- `services/datos.js`: leer todo del servidor, reactivar y deshacer. El Deshacer de finalizar pasa a llamarse `deshacerFinalizar`.
- `contratos.js`: estado arriba en "Editar contrato". `propiedades.js`: período y "Finalizado el", por separado.
- `firestore.rules`: volver a Activo es del administrador.

## Qué se puede romper (graphify affected)

- `deudaDesde`, `deudas`, `cobrosDelMes`: se usan, no se tocan. El detalle de la ventana es la cuenta de Deudores sobre el contrato tal como va a quedar.
- `finalizarContrato`: suma `finalizadoFirma`. Nadie más la lee.
- Cobranzas, Aumentos, Deudores, "Ya se fueron" y el estado de la propiedad salen del `estado` del contrato: vuelven solos.
- La escritura es solo sobre el contrato. No toca cobros, liquidaciones ni movimientos.

## Datos

- `contratos.reactivado` = `{ por, en, antes }`. `antes` tiene, tal cual estaban, `estado`, `finalizadoEl`, `finalizadoFirma`, `entrega`, `deudaDesde`, `deudaCerrada` y el `reactivado` anterior. Es el registro (la ficha muestra quién, cuándo y la fecha anterior) y de ahí sale el Deshacer.
- `contratos.finalizadoFirma` = `{ por, en }`: quién finalizó y cuándo, con la hora del servidor.
- No se migra nada. Un contrato finalizado antes de este cambio, sin firma, lo reactiva igual el administrador.

## Decisiones

- **Deuda cerrada:** el cierre se quita al reactivar (queda en el registro). Si quedara, no haría nada mientras el contrato está activo y al finalizarlo de nuevo taparía deuda real. Lo que vuelve a contar se ve en el detalle.
- Si hoy figura una deuda anterior al mes elegido, la ventana avisa que va a dejar de figurar.
- El mes actual, si todavía no venció, se muestra aparte: queda por cobrar y no es deuda todavía.
- El detalle se calcula con los cobros leídos del servidor, no con los de la pantalla: un mes viejo ya cobrado no aparece como deuda.
- Al confirmar se lee todo de nuevo. Si apareció un motivo, no se reactiva; si cambió la deuda, se muestra la nueva y hay que confirmar otra vez.
- "Repartidas a partir de su cierre": las boletas que nombran a este contrato como el que se fue y las de la propiedad que llegan a días posteriores al cierre, le hayan tocado a quien le hayan tocado. Las que ya lo contaban como nuevo inquilino no frenan.
- Esperar una boleta no frena: no es deuda, y el seguimiento se quita con la entrega.

## Reglas

- Vuelve a Activo solo el administrador. El Deshacer del empleado se distingue por `finalizadoFirma`: puede volver atrás lo que finalizó esa misma persona hace menos de 10 minutos. La firma nace al finalizar y no se puede renovar después.
- La base verifica que `reactivado.antes` sea lo que había, y que Deshacer vuelva exactamente a eso (por eso puede devolver firmas viejas sin aflojar nada).
- Margen de `contratos`: 492 expresiones libres de 1000 en el peor caso (`margen-contratos.test.js`, piso 400). `pagos`, `movimientos` y `arreglos` no se tocaron.

## Límites

- Que no haya otro contrato activo, deudas o boletas lo controla la app, no la base.
- Al publicar, una ventana abierta con la versión anterior finaliza sin firma: ahí el Deshacer del empleado falla hasta recargar. Lo resuelve el administrador con "Reactivar contrato".
- La base deja borrar `finalizadoFirma` de un finalizado (la app no lo hace). No da ningún permiso: solo se pierde ese Deshacer.
- En un finalizado importado, sin `finalizadoEl` ni entrega, no se sabe cuándo se cerró: solo frenan las boletas de servicios que nombran a ese contrato.

## Pruebas

- Dominio: `reactivar.test.js`. Reglas: `cierre.test.js` y `margen-contratos.test.js`. E2E: `flujo-reactivar`.
- Cambió a propósito la prueba vieja de finalizar y deshacer de `cierre.test.js`: ahora finaliza con la firma, como la app.

## Arquitecto

APROBADO (una revisión, plan y diff juntos). Pidió sumar a la nota los dos últimos límites.

## /ponytail-debt

Sin pendientes en el código.
