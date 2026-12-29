# Pendientes y límites conocidos

Una sola lista, ordenada por prioridad: lo de arriba importa más. Cada cambio que deje algo abierto lo agrega acá; lo que se resuelve se borra (queda en su nota, en `docs/notas/`, o en el historial de `notas.md`). La fecha entre paréntesis es la de la entrada donde se anotó.

## Para resolver pronto

1. Verificación en dos pasos (2FA) en las cuentas de GitHub de Guillermo y Mariano: ahora `main` se publica solo, así que quien entre a una de esas cuentas puede cambiar la app y las reglas de la base real. (11/11, prioridad subida el 13/12)
2. 25/12: primer uso real de Aumentos → Próximo mes. Cargar índices primero, aplicar un contrato, revisar Cobranzas, después Actualizar todos. (13/12)
3. Antes de que los empleados confíen en su saldo: revisar que no haya cobros ni gastos viejos en cuentas solo del administrador. (05/12)
4. El ICL y el IPC cargados son uno solo para todos los meses. Aumentos avisa si se cargaron en un mes anterior, pero no detecta que este mes se haya cargado el índice viejo. (19/12)
5. Corregir los contratos a los que se les puso $1 para importarlos, si queda alguno. (09/11)
6. Verificación en dos pasos en Google. (11/11)
7. GitHub no tiene activado "Allow auto-merge": hasta que el dueño del repositorio lo active, el merge automático se hace recién con los chequeos ya en verde. (13/12)
8. Por confirmar: que no hayan quedado propiedades importadas sin el departamento (la misma dirección con dos contratos vigentes se cargó como dos propiedades). (08/11)
10. App instalada: probar en una computadora de la oficina imprimir un recibo y una liquidación, bajar el Excel, abrir un WhatsApp e ingresar. Además, "Enviar recibo por WhatsApp" en un cobro por transferencia: que se copie la imagen y se pegue en el chat (Chrome, Edge, app instalada) y, en un celular, que abra el menú de compartir. Los links de pruebas cambian con cada pull request y vencen a los 5 días, así que la "Caruso PRUEBAS" instalada dura lo que dure ese link. (14/12)
93. Carátula: probar en la impresora de la oficina que salga en papel oficio (Legal, 8,5 x 14) sin cortar el marco; la primera vez puede haber que elegir el papel en la ventana de impresión. (26/12)
11. Cambiar de usuario: probar en una computadora de la oficina que Chrome o Edge ofrezcan la contraseña guardada de cada uno. (15/12)

## Esperan a Mariano

Nada por ahora.

## Esperan a Guillermo

12. **Entrada (Etapa 1 de 2):** revisar en el link de prueba la nueva pantalla Administración → Entrada (pasos, textos, orden de campos y confirmación en lote). Etapa 2 pendiente: generación del contrato en Word a partir de estos datos. (16/12)
13. **Avisar a Guillermo (no hay que decidir nada):** renovar ya no cambia los meses anteriores. Editando fin y alquiler de un contrato vencido o a 60 días o menos, el alquiler nuevo rige desde el primer mes del período renovado y queda en el historial como "Renovación". Las renovaciones cargadas antes del 13/12 no se corrigen solas: si alguna dejó meses sin cobrar con el alquiler nuevo, se corrige el alquiler al cobrarlos. (13/12)
14. Tarea de datos: Guillermo carga los honorarios reales con la planilla. (10/12)
15. Carmencita: el checklist "Aumentos del mes" tiene un punto que no estaba en la lista aprobada ("Actualizar a mano los contratos que no entran en Actualizar todos") y el acceso directo usa un campo `enlace.filtro` que no figura en el diseño. (11/12)
16. Revisar los contratos "cada 24 meses". (10/12)
17. Número correlativo de recibo (importante, no urgente). (11/11)
18. Envío automático por WhatsApp (API oficial de Meta): falta decidir costo, plantillas, número y servidor. (10/11)
19. Sacar el ID interno de la base del texto del buscador global (nadie lo ve ni lo escribe). La regla 3 nombra el "ID": hace falta tu OK para cambiarla. (13/12)

## Límites que pueden verse en el uso normal

103. Si un guardado tarda y mientras tanto se cierra su ventana y se abre otra, al terminar puede cerrar la segunda. Es de antes; ahora la pregunta avisa que se está guardando. (26/12)
104. Usuarios → grupo Administración: si llega un dato mientras se eligen los miembros, las tildes sin guardar se pierden. (26/12)
94. Servicios para pagar: con dos boletas del mismo servicio en un mes, la primera que se carga resuelve el aviso; y se mira hasta 12 meses atrás. (26/12)
95. Calculadora de boletas: solo en pesos; y "Cargar pago" desde Servicios para pagar no cierra el seguimiento del inquilino que se fue (para eso, "Calcular boleta"). (26/12)
96. Cuentas de la familia: un técnico pagado desde el banco de alguien de la familia se carga como gasto "Otro", y un gasto de complejo pagado así va de a una propiedad. Lo que se cobra de deuda que vino de la planilla no pasa solo a honorarios. (26/12)
97. Cuentas de la familia: las lecturas de las reglas por lote (tope 20) están calculadas, no medidas; si un cobro a cuenta corriente diera "sin permiso" en la base real, mirar eso primero. (26/12)
98. Cuentas de la familia: en "Pagó algo de una propiedad desde su banco", si la fecha escrita no es válida, "Nuevo gasto" abre con la de hoy sin avisar. (26/12)
109. Cuentas de la familia: lo que una cuenta corriente debe por una cuenta solo del administrador no figura para el empleado en Caja y bancos ("Cuenta corriente – Nombre" suma ahí solo las cuentas que ve). El saldo completo está en Cuentas de la familia. (29/12)
99. Finalizar contrato: el empleado puede deshacerlo hasta 10 minutos después; más tarde lo reactiva el administrador. El día en que se publicó, una ventana abierta con la versión anterior no puede deshacer hasta recargar. (26/12)
21. Gastos y arreglos pagados desde una cuenta donde el propietario no tiene plata no se compensan entre cuentas (se empareja al pagarle todo). (13/12)
22. Un cobro del mes que viene registrado antes de aplicar el aumento conserva el monto con el que se guardó. (13/12)
23. Si el flujo de aumentos se actualiza después de creado el caso de un mes, ese mes no sale el del día 25. (13/12)
24. Mes proporcional: un contrato que termina a mitad de mes y sigue sin que se cargue la nueva fecha de Fin se cobra proporcional ese mes; si al cobrar se escribe otro importe, o después se cambia la fecha de Fin, el recibo muestra el mes entero. (11/12)
25. Un contrato que empieza después del día de vencimiento figura "Vencido" desde el primer día. (11/12)
26. En Cobranzas, al retroceder a un mes anterior a los cargados, un mes pagado puede figurar como no cobrado. (10/12)
27. "Deshacer" devuelve las expensas y servicios del contrato solo desde el aviso que aparece al cobrar, no desde el botón de la fila, y no cambia el importe del mes que queda pendiente. Lo cargado a una cuenta corriente desde el 26/12 sí vuelve al importe de antes, desde cualquier Deshacer. (10/12)
28. Si el neto en pesos es a favor y el de dólares en contra, al pagar los pesos la liquidación queda "Pagada" y un arreglo en dólares de ella figura "Liquidado". (05/12)
29. Si después de emitir se corrige el propietario de un contrato, la reimpresión puede repartir distinto las líneas de cobrado y honorarios (los totales no cambian). (05/12)
30. Gráfico "Cobrado por mes": solo en pesos, y no muestra un cobro de los últimos 6 meses que corresponda a un mes de hace más de un año. (06/12)
31. El "Cobrado al inquilino" de un arreglo mira los cobros ya leídos (el último año, o más si hay deuda que controlar). (05/12)
32. Carmencita: cambiar una recurrente de semanal a mensual (o al revés) puede crear otra tarea en el mismo período. (11/12)
33. Carmencita: ya no se pone al día período por período. Si nadie abre la app entre el día de una mensual y fin de mes (o entre el día de una semanal y el domingo), esa tarea no se crea. Tampoco la de los lunes si la primera apertura de la semana es el domingo. (13/12)
34. Carmencita: lo que se anuncia como anticipado ("Se crea el…") solo mira los casos abiertos: en un caso raro (cambiar el día de una recurrente ya hecha, o una renovación cerrada antes de cumplir los 60 días) puede anunciar una que no se va a crear. (13/12)
35. Carmencita: los contratos vencidos sin renovar no generan tarea; se ven en Inicio y en la ficha. (13/12)
36. Carmencita: lo que se está editando de un flujo queda en esa computadora hasta guardar o cancelar; si se recarga la página, se pierde. (11/12)
37. Carmencita: el "desde el dd/mm" de una atrasada no se guarda, se calcula. Si cambió el día de la recurrencia sale corrido, y si un recordatorio ya movió la fecha puede mostrar la del recordatorio. (14/12)
38. Carmencita: las tarjetas anticipadas llegan solo hasta 7 días, también en la vista de mes. El domingo, lo del lunes está en la semana siguiente del calendario. (14/12)
39. Un pago de liquidación admite hasta 4 cuentas por vez (se puede pagar en varias veces). (05/12)
88. Avisos de aumento: la copia de seguridad no incluye `avisosAumento`; y con todos avisados no queda por dónde desmarcar (el panel se abre solo si falta alguno). (23/12)
40. En pantallas de 320 px, el campo "Fecha de pago" de "Registrar cobro" ensancha el formulario 8 px (ya pasaba antes). (13/12)
41. En Cobranzas, para el empleado, con texto en el buscador las tarjetas mezclan cantidades: "Alquileres cobrados" y "Falta cobrar" comparan lo pagado del mes entero con lo filtrado, y "Falta cobrar" puede salir negativo. (13/12)

42. Diferencia del redondeo (va a honorarios): si ningún cobro de la liquidación dejó honorarios, se ve en el total pero en ninguna línea de propiedad. Si después se deshace un cobro, el ajuste queda y lo absorbe la liquidación siguiente (o se va al anularla). (14/12)
43. Liquidaciones emitidas con "Redondeo" y "A pagar" a la vista (antes de que la diferencia pasara a honorarios): dejaron en el saldo del propietario unos pesos a favor o en contra, que entran como "Saldo anterior" en la siguiente. Una que redondeó a $ 0 sigue "Emitida" sin nada que pagar. No se migran. (14/12)
44. En esas mismas, si quedan "Incluida en la N° X", el "falta" se muestra contra el importe redondeado; a la siguiente pasa el neto menos lo pagado. (14/12)
45. "Para confirmar", en Inicio, también muestra liquidaciones viejas que se pagaron por fuera de la app: se van registrando el pago (o anulándolas). (14/12)
46. El administrador ahora lee además las liquidaciones al entrar en Inicio: suma al cupo diario de Firestore. (14/12)

89. Servicios de complejo: hasta 5 propiedades por pago (más, en varios pagos). Es un margen calculado sobre el límite de Firebase de 20 lecturas por lote, `getAfter()` incluido; no se midió en un proyecto real. Reemplaza la prueba manual en caruso-pruebas, por decisión de Mariano. (23/12)
91. Arreglos: al publicar el cambio del 23/12, una ventana que haya quedado abierta con la versión anterior no puede pagar ni anular un arreglo (la base lo rechaza y no queda nada a medias), y muestra los que están a pagar como si ya estuvieran pagados, hasta que se recargue. No le suma nada al inquilino: sin pagar no tienen mes de cargo. (23/12)
93. Historial del alquiler: la duración y la salida anticipada usan el día en que se tocó "Finalizar contrato"; y no cuenta las renovaciones de antes de que la app las anotara. (23/12)
90. Un gasto suelto que ya está en una liquidación se puede anular sin aviso (un pago de complejo, no). (23/12)

## Casos raros, datos viejos y crecimiento

47. "Pago del mes" de la ficha del propietario mira solo el contrato vigente: en un mes viejo no muestra lo del contrato anterior de esa propiedad. (15/12)
48. Hasta 12 cobros por mes y contrato; un mes con más de 18 pagos no se puede revertir. (05/12)
49. Un pago de liquidación que compensaría más de 8 cuentas no se registra (hoy son 6 cuentas). (13/12)
50. La regla de `pagos` sigue lejos de sobrar en expresiones: el peor lote (12 cobros con movimiento en dos tandas) deja unas 135 libres de las 1000 (eran 50). Un chequeo nuevo ahí se mide con `tests/rules/margen-pagos.test.js` (piso 110) y se prueba con los 12 cobros en dos tandas; el control de `conMovimiento` por cobro (unas 53 expresiones × 6) es lo que más pesa. (06/12, medido el 15/12)
51. Un gasto o arreglo cuyo movimiento no existe no se puede anular; un documento sin fecha de creación le muestra "Anular" al empleado y la base lo rechaza. (05/12)
52. "Deshacer" de "Importar → actualizar contratos" falla si el contrato no tenía alquiler antes de importar (el aviso habla de la conexión). (05/12)
53. Un cobro viejo en una cuenta solo del administrador no se puede restaurar; el empleado no puede deshacerlo, y con honorarios fijos el resto de ese mes lo cobra el administrador. (04 y 05/12)
54. En un contrato finalizado (o un mes anterior a "Controlar deuda desde") con el pago vuelto a pendiente y un cargo, Cobranzas muestra alquiler + cargo y Deudores solo el cargo. (05/12)
55. Si justo al cobrar alguien adelanta el "Controlar deuda desde" de un contrato, el aviso de N° de operación repetido puede no ver por un instante esos meses. (10/12)
56. Un finalizado que pueda deber sigue estirando la lectura de cobros aunque ya esté todo cobrado: esa lectura crece con los años. (11/12)
57. Para saber si una persona figura en movimientos, el administrador los lee todos. (05/12)
58. El administrador lee los movimientos al entrar en Inicio; cada lectura completa cuenta contra el cupo diario de Firestore. (06/12)
59. El índice de los eventos de Carmencita no lo exige el emulador: la hoja "Uso de Carmencita" se confirma en el sitio publicado. (11/12)
60. El aviso de liquidaciones sin pagar recorre todas las liquidaciones por cada una: con años de historia conviene agruparlas por propietario. (14/12)
61. Adelantos: un cobro sin cuenta (fecha anterior al arranque) no los recupera; si se adelanta y cobra el mismo mes a la vez, el propietario puede cobrar dos veces. (14/12)
62. Adelantos: la base no verifica que un cobro devuelva lo adelantado, ni los honorarios retirables, ni que anular una liquidación anule sus adelantos. (14/12)
64. Adelantos: si no se pueden leer, nadie puede cobrar con cuenta (a propósito: peor sería pagarle dos veces al propietario). Un cobro que devolvió un adelanto no se puede "Restaurar": se carga de nuevo. Si se anula la liquidación, la tarea del adelanto queda hasta marcarla "Visto", y la base no verifica el monto que adelanta un empleado. (14/12)
101. Pruebas e2e: `flujo-cortes` necesita las tipografías de Google porque mide con ellas; si Google tarda más de 30 segundos, falla y no se publica. Las demás ya no dependen de eso. Se resolvería guardando las tipografías en el repo. (26/12)

## Seguridad: solo usando la base por fuera de la app (baja prioridad)

65. Hallazgos L4, L5, L6, L9 y L10 de la auditoría, y actualizar la librería `firebase`. (05/12)
66. El control del neto antes de pagar una liquidación es un aviso, no bloquea. (05/12)
67. El número de liquidación no tiene control de secuencia (se puede usar el 999999 y trabar la numeración). (05/12)
68. El reparto de una transferencia puede no sumar el monto (el total de cada titular se conserva). (05/12)
69. La base no verifica que las compensaciones de un pago sumen 0 entre cuentas ni que la línea de pago las enumere todas. Tampoco que el ajuste de honorarios de una liquidación sea el redondeo: solo que sea de menos de $ 1.000, uno por liquidación nueva y con neto redondo (un empleado, usando la base por fuera de la app, podría pasar hasta $ 999,99 por liquidación de un propietario a honorarios: límite conocido, aceptado por Mariano el 14/12). (13 y 14/12)
70. No se exige que los egresos del empleado desde bancos o billeteras vayan junto con su gasto o arreglo, ni que un ingreso de cualquier cuenta esté atado a un cobro (se puede cargar un ingreso suelto). (04 y 13/12)
71. La base no valida el `estado` de un mes en `pagos` (la app no lo usa, pero queda guardado). (06/12)
72. Que la fecha de un cobro no sea posterior a hoy se controla solo en la app. (10/12)
73. El sitio tiene cabeceras de seguridad pero todavía no CSP. (05/12)
74. Se puede cargar una transferencia sin N° de operación; la base no limita el largo del número (los 40 caracteres los controla solo la app); dos personas cargando el mismo número a la vez no reciben el aviso; restaurar un cobro revertido no revisa el duplicado. (09 y 13/12)
75. El empleado puede sumar honorarios desde el `reparto` de los movimientos o desde los contratos: Firestore no oculta campos. (diseño)
76. Carmencita: la base no verifica que la tarea siguiente, el recordatorio o el cierre sean los que dice el flujo (un empleado podría cerrar un caso sin responder, o postergar una tarea sin sumar a la alerta). (10 y 11/12)
77. El administrador puede borrar `config/grupos`. (11/12)
78. El texto de una nota de Ventas o de un "esto me cuesta" no tiene tamaño máximo. (11/12)
79. `saldoCobro` (`domain/consultas.js`) devuelve el total, y no cero, en un mes pagado. Hoy no lo usa ninguna pantalla (solo pruebas), así que nadie ve un número mal. Antes de usarla hay que corregirla o filtrar los pagados. (13/12)
80. Código que se podría sacar más adelante, y qué habría que verificar antes: `noLiquida`, `periodoDescuento` y `cambiaronResponsables` (solo las usan pruebas: hay que sacar esas pruebas); "Actualizar al día 25" (que el flujo de la base real ya se haya actualizado); la colección `serviciosPagados` (renombrarla es migrar datos); la regla de lectura de `deudasServicios` (que la colección esté vacía, y cambiar la prueba de reglas); los HTML de la raíz (que Guillermo ya no los quiera de referencia). (13/12)
81. Renovación: si antes de renovar ya había un aumento cargado con fecha posterior al fin viejo, los meses entre la renovación y ese aumento quedan con el alquiler anterior (el formulario lo avisa). Y si queda un aumento sin aplicar con fecha anterior al fin, conviene aplicarlo antes de renovar: aplicado después, se calcula sobre el alquiler nuevo. (13/12)
82. Renovación de un contrato que terminaba a mitad de mes: ese mes entero toma el alquiler nuevo. (13/12)
83. Renovación mal cargada: el alquiler se corrige editando el contrato (vale desde la renovación), pero la línea "Renovación" no se puede sacar; los aumentos anteriores a ella tampoco se pueden deshacer desde la app. Correr el fin de un contrato que vence dentro de 60 días cuenta como renovación aunque sea para corregir la fecha (tiene Deshacer en el aviso). (13/12)
84. Por fuera de la app, un empleado puede cerrar cualquier caso de Carmencita que no sea solo del administrador, también el aviso de un adelanto (la tarea del administrador sigue pendiente). (14/12)
85. Una liquidación en pesos que redondea a $ 0, con la plata del propietario en varias cuentas, deja un cruce de menos de $ 1.000 entre cuentas hasta el próximo pago, y puede mostrar en una cuenta más honorarios retirables de los que tiene. (16/12)
87. Propietarios, vista del empleado: si una liquidación del mes incluye movimientos de cuentas solo del administrador, "Pagados con faltantes" y "Pagado" le quedan en "Cargando…". (19/12)
86. Un cobro parcial que no supera los honorarios fijos, en un mes ya adelantado, aparece en la liquidación siguiente con neto $ 0. (16/12)
92. Arreglos: que no se anule el pago de uno que está en una liquidación vigente lo controla la app (pregunta al abrir y al confirmar), no la base; igual que en los servicios de complejo. La base tampoco verifica que `fechaPago` sea la fecha del movimiento. (23/12)
100. Reactivar contrato: que la propiedad no tenga otro contrato activo ni haya deudas o boletas de servicios pendientes lo controla la app (al abrir y al confirmar, contra el servidor), no la base. (26/12)
102. Cuenta corriente: un mes de solo reintegros que se cobró y se deshizo queda guardado con alquiler 0, y "Cargar a su cuenta corriente" propone el alquiler del contrato (avisa que estaba en $ 0). Si ese mes no se debía el alquiler, cobrar el reintegro desde Cobranzas. (26/12)
105. Página web dentro de la app: si se navegó adentro del sitio, Atrás vuelve primero por las páginas del sitio y después la cierra (lo maneja el navegador). "Cerrar" la cierra siempre. (26/12)
106. Cobro de la firma: la base verifica que cada importe tenga su movimiento, pero no que el total cobrado no pase de lo pactado (lo controla la app, que relee todo antes de guardar). (29/12)
107. Cobro de la firma: el emulador no mide cuántas lecturas hacen las reglas. Contadas a mano, la escritura más grande (dos cuentas, tres conceptos) usa 9 de 10 y todo el lote unas 15 de 20. Confirmar el primer cobro real en dos cuentas. (29/12)
108. Cobro de la firma: la app no programa la devolución del depósito al terminar el contrato; solo avisa quién lo tiene. (29/12)

## Para volver atrás una versión

Los límites de revertir un cambio ya publicado están al final de `docs/etapas-5-a-10.md`.
