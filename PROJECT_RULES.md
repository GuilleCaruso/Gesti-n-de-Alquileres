# Reglas del proyecto — Sistema de gestión Caruso Propiedades

Estas reglas las tiene que respetar cualquier persona o agente de IA (Claude, Cursor u otro) que modifique la app. Si una tarea choca con una regla, se frena y se consulta a Guillermo antes de seguir.

## 1. Funcionalidad

1. No eliminar ni cambiar una funcionalidad existente sin autorización explícita de Guillermo.
2. No modificar módulos que no tengan relación con la tarea pedida.
3. La búsqueda global (dirección, localidad, tipo, propietario, inquilino, ID) es crítica y se mantiene siempre.
4. La impresión (recibos, recibos del mes, ficha, liquidaciones) es crítica y se mantiene siempre.
5. Toda acción importante tiene "Deshacer" o confirmación.
6. La interfaz prioriza PC, pero tiene que poder usarse en celular.
7. No agregar botones, pantallas ni opciones "por si algún día sirven".

## 2. Datos

8. No duplicar información: una persona existe una sola vez (con uno o más roles); los contratos, cobros y liquidaciones la referencian por ID.
9. Los deudores **se calculan** desde las cobranzas; no existe una lista paralela de deudores. Las boletas impagas de contratos finalizados se anotan aparte solo como constancia y no suman a la deuda de alquiler. Los contratos finalizados con servicios en seguimiento también se muestran ahí, aunque no deban nada: esperar una boleta no es deuda y no suma a ningún total. (Cambiada por Mariano el 26/12/2026.)
10. Las liquidaciones **se calculan** desde lo cobrado, los honorarios del contrato, los arreglos y los servicios.
11. Los movimientos de caja se generan desde las operaciones (cobro, pago de liquidación, pago a especialista, servicio pagado). No se cargan dos veces.
12. Nada se borra físicamente de la base si tiene historia (cobros, movimientos, contratos con cobros): se anula o se da de baja, y queda registrado quién y cuándo. Solo el administrador puede borrar lo cargado por error que no tiene historia: un contrato sin cobros, una propiedad sin contratos, una persona que no figura en ninguna propiedad ni contrato. Siempre con confirmación y "Deshacer".

## 3. Seguridad y permisos

13. Roles: **Administrador** y **Empleado**.
14. El Empleado **no puede ver**: caja grande, total general de cajas y bancos, total de honorarios del mes, ni el resumen del administrador. Para pedir un pago de un dueño en "Cuentas de la familia" ve de las cuentas solo del administrador únicamente el nombre y la moneda, nunca el saldo ni los movimientos. En los renglones de las cuentas corrientes que el administrador cargó con una de esas cuentas ve la fecha, el concepto, el importe y el nombre de la cuenta, para que el saldo sea el mismo para todos; no ve el movimiento ni el saldo de esa cuenta, ni puede anular ese renglón. (Cambiada por Mariano el 26/12/2026 y el 29/12/2026.)
15. El Empleado **no puede** registrar pagos desde efectivo (caja chica o grande), salvo **gastos de propiedades, arreglos y cuentas de la familia**, que sí puede pagar desde las cuentas de efectivo que ve (la caja chica), nunca desde una solo del administrador. Para un gasto de un dueño desde una de esas, carga un pedido: no mueve plata hasta que el administrador lo aprueba. Cobra en efectivo o transferencia; para todo lo demás paga y transfiere desde bancos o Mercado Pago. (Cambiada por Mariano el 26/12/2026.)
16. Los permisos se aplican en la base de datos (políticas de seguridad por fila), no solo escondiendo pantallas.
17. Nunca subir al repositorio contraseñas, claves secretas ni datos personales reales (DNI, teléfonos) de clientes.

32. Página `/resumen`, de **solo lectura**: la ve quien tiene el alta en `lectores/{uid}` con `activo: true`, que se carga a mano en la consola de Firebase. No es un rol de la app (los roles siguen siendo los de la regla 13) y esa persona no tiene documento en `usuarios`. Lee personas, propiedades, contratos, cobros, arreglos, los gastos cargados a inquilinos y los movimientos de donde salen los honorarios, nunca los de cuentas solo del administrador. No escribe en ninguna colección. La página no muestra DNI, teléfonos ni la plata de cada propietario, pero la base no puede ocultar esos campos: el alta se da solo a alguien de confianza. (Agregada por Mariano el 29/12/2026.)
33. **Tickets:** todo lo que una persona guarda, cambia, anula o borra deja un ticket, en el mismo lote que el cambio: o se guardan los dos o ninguno. Una escritura nueva pasa por `services/tickets.js` o se anota, con su motivo, en la lista de exceptuadas de la prueba que lo vigila. Nadie modifica ni borra un ticket, tampoco el administrador. Lo que toca cuentas solo del administrador, retiros, cuentas de los dueños, usuarios y configuración lo lee solo él; el lector no lee ninguno. Un problema al armar el texto nunca impide guardar: queda un ticket mínimo. No se inventan tickets de lo anterior. (Agregada por Mariano el 31/12/2026.)
34. **Cierre del día:** se trabaja solo en la app; lo impreso es la copia. La hoja de cada carpeta reemplaza a la anterior y muestra todo, así que no lleva firmas. Una carpeta queda como impresa solo cuando alguien dice que las hojas salieron bien. La hoja no detalla lo reservado al administrador, y el resumen del empleado aclara que no lo incluye. (Agregada por Mariano el 31/12/2026.)

## 4. Reglas de negocio confirmadas

18. Contratos con N° interno editable y único; aparece en recibos y planillas.
19. Actualización de alquiler por contrato: ICL, IPC, porcentaje fijo o personalizado; cada 3, 4, 6 o 12 meses; con historial.
20. Honorarios por contrato: porcentaje (habitual 5%) o monto fijo mensual. Se calculan sobre lo que se liquida al propietario: si expensas o servicios no van a la liquidación, no se cobran honorarios sobre ellos.
21. Recibos sin duplicado. Recibos del mes por el importe completo, dos por hoja A4.
22. Arreglos: Pendiente → En curso → Arreglado → A pagar → Pagado al técnico. "Arreglado" = el trabajo está terminado; no mueve plata ni le suma nada a nadie. "A pagar" = arreglado y falta pagarle al técnico. Recién al registrar ese pago (con la fecha en que se pagó) sale la plata de la cuenta y entra en la cuenta del dueño o del inquilino. Si paga el propietario, se descuenta en la liquidación del mes si todavía no se le pagó; si ya se le pagó, en la del mes siguiente, y pasa a "Liquidado" cuando esa liquidación se marca pagada. Si paga el inquilino, se suma al alquiler del mes elegido y pasa a "Cobrado al inquilino" cuando paga ese mes. (Cambiada por Mariano el 23/12/2026; antes "Arreglado" quería decir terminado y ya pagado.)
23. No se administran propiedades en venta.
24. No se cargan gastos de la oficina en Caja. Los de "Cuentas de la familia" son gastos personales, no de la oficina: van sin propiedad y no tocan la plata de ningún propietario. (Cambiada por Mariano el 26/12/2026.)

31. Cobro de la firma: lo que paga el inquilino al entrar se registra de una vez y se reparte así. El **primer mes** es un alquiler común de ese mes (con sus honorarios mensuales). El **depósito** va entero al propietario, sin honorarios, en un renglón propio de su liquidación. Los **honorarios de la firma** van enteros a honorarios y no aparecen en la liquidación. Ni el depósito ni los honorarios de la firma cuentan como alquiler. Los empleados pueden cobrarla en las cuentas donde cobran alquileres. Un depósito ya cargado es solo un dato hasta que alguien lo cobre. Se anula entero y no se borra. La devolución del depósito no la programa la app. (Agregada por Mariano el 29/12/2026.)

## 5. Forma de trabajar

25. Separar interfaz, lógica de negocio y acceso a datos. Nada de un único archivo gigante.
26. Antes de refactorizar, analizar dependencias y explicar qué se va a tocar.
27. Cambios chicos y de a uno; cada cambio se prueba antes de subirlo.
28. Toda modificación se prueba contra las funcionalidades existentes (pruebas automáticas cuando existan).
29. Cada cambio se trabaja en una rama y un pull request. Hay tres tipos (si no está claro cuál es, se trata como el más alto posible): **CHICO** (texto, visual o un bug acotado que no toca plata, lo que se imprime, `firestore.rules` ni datos guardados): sin arquitecto; se puede mergear solo si GitHub Actions da verde. **PLATA/IMPRESIÓN/REGLAS**: una sola revisión del arquitecto (plan y diff juntos); no se mergea solo salvo que Mariano lo autorice en el pedido. **GRANDE** (algo nuevo o rediseño): el circuito completo, con el arquitecto aprobando el plan y el diff final. En todos los casos GitHub Actions corre las tres suites completas y tiene que estar en verde para mergear. **No se mergea solo** (se frena y se le pregunta a Mariano) si el arquitecto dijo CONSULTAR, si el cambio escribe o migra datos reales, o si cambia cómo se imprime algo (recibos, liquidaciones, notas, planillas), salvo autorización expresa en el pedido. Nunca se saltean las protecciones de `main` (`--admin`). Los pasos están en `CLAUDE.md`.
30. Las decisiones nuevas se anotan en un archivo por cambio, `docs/notas/AAAA-MM-DD-tema.md`, con su línea en el índice de `notas.md`. Los pendientes y límites conocidos van además a `docs/pendientes.md`.
