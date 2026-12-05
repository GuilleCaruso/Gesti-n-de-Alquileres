# Notas del proyecto – Caruso Propiedades

Bitácora de lo que vamos trabajando. Se actualiza en cada sesión.

## Archivos del repo

| Archivo | Qué es |
|---|---|
| `caruso-propiedades.html` | **Versión actual** de la app (la que venía del chat anterior). Un solo archivo HTML, sin dependencias externas salvo Google Fonts. |
| `index.html` | Versión vieja (Tailwind + Firebase + jsPDF). Queda como referencia, no se sigue desarrollando por ahora. |
| `notas.md` | Este archivo. |
| `app/` | **App real** (Etapa 1 en curso): Vite + JavaScript + Firebase. Ver `app/README.md`. |
| `firestore.rules` | Reglas de seguridad de la base (roles, caja grande, nada se borra). |
| `.github/workflows/firebase.yml` | Pruebas y publicación automática en Firebase. |
| `PROJECT_RULES.md` | Reglas que tiene que respetar cualquier persona o IA que modifique la app. |
| `docs/recordar-app-inmobiliaria.pdf` | Informe base del proyecto (hecho con ChatGPT). Es la especificación funcional. |
| `docs/diseno-propietarios-caja.md` | Diseño de Propietarios, Gastos, Arreglos, Liquidaciones y Caja y bancos (pendiente de aprobación de Guillermo). |
| `assets/logo-caruso.png` | Logo oficial. |

## Estado actual de `caruso-propiedades.html` (30/09/2026)

Secciones: Inicio (dashboard) · Propiedades (con ficha) · Personas · Contratos · Cobranzas (con recibo y monto en letras) · Aumentos/actualizaciones · Deudores · Arreglos · Servicios · Liquidaciones a propietarios · Configuración.

Funciones clave ya hechas: cobrar / deshacer pago, generar recibo, actualizar contratos (individual y todos los pendientes), agregar garante, deudas y pagos de servicios, cálculo de deudores, liquidación por propietario, links a WhatsApp.

### Limitaciones detectadas

- **Los datos están escritos dentro del código** (`persons`, `properties`, `contracts`, `payments`, etc.). No hay base de datos ni guardado: todo lo que se carga o cobra **se pierde al recargar la página**. Es un prototipo, no una herramienta usable en el día a día todavía.

## Contexto del chat anterior

- Guillermo es hijo del martillero; el objetivo es modernizar la inmobiliaria familiar. Hace un año intentó hacer la app con ChatGPT + Cursor y no llegó a terminarla.
- Base del proyecto: informe **"Recordar app inmobiliaria.pdf"** (hecho con ChatGPT) con módulos, entidades, reglas de negocio y flujo mensual. Ya está en `docs/`.
- Plan en etapas definido en el informe:
  1. **Etapa 1 – Prototipo navegable** con datos ficticios, sin base de datos. Sirve para validar diseño y funcionalidades. ← estamos acá.
  2. **Etapa 2 – Arquitectura definitiva** y proyecto real (carpetas, base de datos) para seguir con Cursor.
- Primera versión del prototipo: 9 pantallas (Dashboard, Propiedades con ficha por pestañas, Personas, Contratos, Cobranzas, Deudores, Servicios, Liquidaciones, Configuración). Datos: 16 propiedades, 17 personas, 10 contratos (ICL / IPC / % fijo / personalizado; cada 3/4/6 meses), cobranzas de 3 meses con todos los estados.
- La versión que está en el repo ya tiene más cosas que esa primera versión (Arreglos, Aumentos, recibos, garantes, deudas de servicios). O sea, hubo más iteraciones que no quedaron en la transcripción.

## Decisiones tomadas

- Primera puesta en marcha (07/11/2026): solo lo que usan de Arcomercial — contratos/propiedades/personas, aumentos con aviso y recibos con cobro simple. Liquidaciones, deudores, arreglos y caja quedan para después.
- Aumentos: rigen desde la fecha de "próxima actualización"; cada mes cobra el alquiler vigente en ese mes. Sugerido redondeado a $500 (ej.: 655.750 → 656.000), siempre editable.

- App real: **Firebase** (decidido 28/10/2026; Supabase descartado por costo). Firestore + Authentication + Hosting. Spark gratis; Blaze (~US$ 0-1/mes, alerta US$ 5) recién con datos reales, para archivos y copias de seguridad. Construcción con Claude Code en 9 etapas, cada una aprobada en un link de vista previa. Mes de prueba en paralelo con el sistema actual antes del cambio.

- Arreglos: etapas **Pendiente → En curso → Arreglado → Pagado** (En curso confirmado). El costo se puede cargar o cambiar en cualquier momento.
  - **Arreglado** = terminado y ya se le pagó al especialista (se registra la fecha). Requiere costo y quién paga.
  - Si paga el propietario: se descuenta en la liquidación del mes del arreglo si todavía no se le pagó al propietario; si ya se le pagó, en la del mes siguiente (ej.: arreglado el 8/9 → septiembre, o octubre si septiembre ya se pagó).
  - Las liquidaciones se marcan **"pagadas al propietario"**; en ese momento sus arreglos pasan a **Pagado** y quedan en el historial de la propiedad.
  - Si paga el inquilino: se cierra con "Marcar cobrado al inquilino".
- Si las expensas/servicios no van al propietario, no se cobran honorarios sobre ellos.

- Honorarios: se cobran sobre todo lo abonado. Cada contrato define su esquema: porcentaje (habitual 5%, a veces 10% o 4%) o monto fijo mensual. Se descuentan de la liquidación del propietario, una línea por contrato.
- Método de trabajo: definir todo en el prototipo antes de construir la app real (acordado).

- No se administran propiedades en venta: solo alquiladas y disponibles (más reservada / en mantenimiento / baja).
- Cada contrato tiene un N° interno de la inmobiliaria, editable y único. En el recibo reemplaza al antiguo "Número".
- Expensas y servicios cobrados van por defecto a la liquidación del propietario; se pueden excluir con el tilde.

- Datos de la inmobiliaria: tel. 11 3449-8819 · info@carusopropiedades.com.
- Recibos **sin duplicado**. Individual: 1 recibo. Recibos del mes: 2 por hoja A4 con línea de corte.
- Recibos del mes por el importe completo, para firmar al cobrar (confirmado por Guillermo).
- Al cobrar: alquiler fijo (viene del contrato) + expensas y servicios opcionales y editables. Se suman al recibo y a la liquidación.

- Prototipo publicado en https://claude.ai/artifact/4Mbn7nLqpn2jaFfhnBsaBU (se actualiza en el mismo link).
- Recibos del mes: se imprime uno por cada alquiler del período, por el importe completo, cobrado o no. Los pendientes de actualizar se avisan antes de imprimir y figuran en la planilla de control; se puede elegir imprimir solo los listos.

- Primero el prototipo visual, después la arquitectura real.
- Identidad visual: **verde inglés + naranja** tomados del logo de Caruso Propiedades. Logo real ya incorporado en la barra lateral (01/10/2026).
- Deudores **se calculan** a partir de las cobranzas (no es una lista aparte).
- Liquidaciones **se calculan** a partir de lo cobrado.
- Búsqueda global (propiedades y personas) en la barra superior.

## Puntos clave del informe (resumen)

- ~170 alquileres activos. Uso interno, principalmente desde PC. Prioridad: rápido, claro, estable.
- **Búsqueda tipo Google** sobre dirección + localidad + tipo + propietario + inquilino + ID: funcionalidad crítica, no se puede perder.
- **Personas con roles** (propietario, inquilino, garante, etc.), sin duplicar personas.
- Un propietario puede tener **varias propiedades**; las liquidaciones se agrupan por propietario.
- Contratos con actualización flexible: ICL / IPC / % fijo / personalizado; cada 3 / 4 / 6 meses / personalizada; con historial.
- Estado **"Pendiente de actualizar"** visible (ej.: "132 actualizados / 8 pendientes").
- **Impresión** importante: recibos de todos los alquileres del mes.
- Flujo mensual: revisar actualizaciones → actualizar → generar alquileres → cobrar → deudores → recibos → liquidar.
- Prioridades: Nivel 1 = propiedades, personas, contratos, búsqueda, cobranzas, deudores, actualizaciones, impresión. Nivel 2 = liquidaciones, servicios, historial, alertas, dashboard. Nivel 3 = documentos, WhatsApp, portales, IA.
- Lo que NO hacer: HTML gigante, lógica mezclada con pantallas, duplicar datos, refactors masivos.
- Propone un archivo `PROJECT_RULES.md` con reglas para los agentes de IA (todavía no creado).

## Caja y bancos (05/10/2026)

- Módulo **"Caja y bancos"** dentro de la misma app (no app aparte), con selector "Ver como: Administrador / Empleado" para simular permisos.
- Cuentas: Caja chica (efectivo), Caja grande (efectivo), ICBC, Banco Provincia, Mercado Pago, BBVA.
- **Empleado:** ve saldos de caja chica y bancos; cobra en efectivo o transferencia; paga/transfiere solo desde bancos o Mercado Pago (no paga en efectivo). **No ve** caja grande, total general ni honorarios.
- **Administrador:** ve todo + recuadro con total en cajas y bancos, pendiente de liquidar a propietarios, honorarios del mes (ganancia) y adelantado en arreglos.
- Se registran solos: cobros (eligiendo medio de pago), pago de liquidaciones (eligiendo cuenta), pago al especialista al marcar un arreglo "Arreglado" (la inmobiliaria adelanta y lo recupera en la liquidación o cobrándoselo al inquilino), servicios pagados. Además: movimientos manuales y transferencias entre cuentas.
- No se cargan gastos de la oficina (decisión de Guillermo).
- En la app real la restricción va en la base de datos/servidor, no solo en la pantalla.

## Pendientes / próximos pasos

- [x] Cargar el contexto del chat anterior (parcial: la transcripción corta en la primera versión).
- [x] Subir al repo el PDF y el logo.
- [x] Poner el logo real en la barra lateral.
- [x] Logo en recibos e impresiones.
- [x] Impresiones: recibo, recibos del mes con planilla de control, ficha de propiedad, liquidación (individual y todas).
- [x] Teléfono y mail reales en impresos y Configuración.
- [x] Al cobrar se pueden cargar expensas y servicios.
- [x] Tilde "Sumar a la liquidación del propietario" para expensas y servicios (por defecto tildado).
- [x] N° de contrato interno editable; aparece en recibos, planilla, contratos y ficha impresa.
- [x] Altas funcionando: nueva propiedad, nueva persona, registrar arreglo (desde Arreglos y desde la ficha).
- [x] Se quitó "En venta" de Propiedades.
- [x] Honorarios por contrato: % (5% por defecto) o monto fijo mensual; editable en la ficha y al crear el contrato.
- [x] Honorarios sobre expensas/servicios destildados: no se cobran (confirmado).
- [x] Arreglos editables (costo, especialista, quién paga, etapa) y con etapas Pendiente → En curso → Arreglado → Pagado.
- [x] Crear `PROJECT_RULES.md`.
- [x] Instructivo para pasar a la app real: https://claude.ai/artifact/8BrSCNonPDZ1tgXFGoCjUw
- [x] Decisiones: Firebase; 3 usuarios (Guillermo admin + 2 empleados); datos se exportan de Arcomercial; dominio lo administra el hermano.
- [x] Etapa 1 (código): ingreso, roles, gestión de usuarios, menú por rol, reglas de seguridad, lógica de negocio portada, publicación automática. Pruebas: 21 de negocio, 25 de seguridad, 12 de punta a punta.
- [ ] Guillermo: Paso 1 del instructivo (crear proyecto Firebase, Firestore en São Paulo, login email/contraseña, su usuario, app web, secreto en GitHub) y pasar `firebaseConfig` + su User UID.
- [x] **Reemplazo de Arcomercial (lo que usan: recibos y avisos de aumento)** programado y probado: personas, propiedades (ficha con pestañas), contratos (N° interno, garante, honorarios, expensas, próxima actualización), aumentos (índices, actualizar individual/masivo con deshacer, WhatsApp, nota impresa), cobros simples (expensas, servicios, parcial, medio de pago), recibo individual y recibos del mes con planilla, buscador global, importador CSV con mapeo de columnas. Pruebas: 48 de negocio, 25 de seguridad, 40 de punta a punta.
- [ ] Claude: enchufar firebaseConfig y UID, abrir la propuesta para publicar.
- [ ] Guillermo: exportar Arcomercial y pasar solo títulos de columnas + 1-2 filas inventadas.
- [ ] Antes de importar datos reales: segundo proyecto `caruso-app-pruebas` (las vistas previas comparten base con producción).
- [ ] Recorrer el prototipo pantalla por pantalla y anotar ajustes.
- [ ] Definir cómo se guardan los datos (sin esto la app no sirve para uso real).

## Historial
- **05/12/2026** – Etapa 8: **Liquidaciones: emitir e imprimir**. En la ficha del propietario, "Emitir liquidación" (los dos roles): resumen, confirmación y hoja A4 con detalle por propiedad, totales en pesos y dólares por separado, saldo anterior, espacio para firma y aclaración y "Documento no válido como factura". Se reimprime siempre tal como se emitió. Decisiones de implementación (OK del arquitecto): número correlativo único para toda la inmobiliaria (es el id, así no se repite); "ya liquidado" se mira por propietario (un cobro con reintegro entra en la del dueño del alquiler y en la de quien adelantó el gasto, que no paga honorarios); un cobro que el honorario fijo se lleva entero figura en la liquidación del dueño del contrato; el saldo anterior es "neto menos lo nuevo": coincide con lo pendiente de la anterior y, si después se anuló algo ya liquidado, la hoja lo explica con una línea de ajuste; una liquidación ya pagada no pasa a "Incluida en la N° X". Límite conocido: si después se corrige el propietario de un contrato, una reimpresión puede repartir distinto las líneas de cobrado y honorarios (los totales guardados no cambian). La copia suma la hoja Liquidaciones. Pruebas: 238 de negocio, 90 de seguridad, 296 de punta a punta.
- **05/12/2026** – Etapa 7: **Propietarios** (solo lectura). Menú nuevo para los dos roles: lista con propiedades y saldo a pagar ($ y US$, sin total general) y ficha con contacto, saldo, en qué cuentas está, propiedades, contratos activos, arreglos sin terminar, gastos y arreglos del mes y liquidaciones. El empleado ve el mismo saldo; lo que está en la caja grande le aparece como "Otras cuentas". Decisiones de implementación (OK del arquitecto): la lista suma, además de quienes tienen el rol o una propiedad, al propietario de un contrato activo y a quien tenga saldo, para que no desaparezca plata por pagar; el aviso de "contrato y propiedad con distinto propietario" mira solo contratos activos; el buscador funciona como el de las otras listas. Pendiente para la puesta en marcha: revisar que no haya cobros ni gastos anteriores en cuentas solo del administrador antes de confiar en el saldo que ve el empleado. Pruebas: 226 de negocio, 84 de seguridad, 282 de punta a punta.
- **05/12/2026** – Etapa 6: **Arreglos**. Menú nuevo para los dos roles: pedidos con propiedad, descripción, especialista, urgente, costo y quién paga; etapas Pendiente → En curso → Arreglado. Al pasar a "Arreglado" (ya pagado al especialista, desde la fecha de arranque) se pide la cuenta y se guarda el egreso junto con el arreglo; si lo paga el inquilino se suma al mes elegido, como los gastos. "Pagado" se calcula. Reemplaza lo del prototipo de cambiar el costo en cualquier momento: una vez Arreglado no se edita, se anula y se carga otro (si paga el inquilino, solo si ese mes no tiene cobros). Lo cargado por error que no movió plata lo borra el administrador, con "Deshacer". Los arreglos frenan el borrado de propiedad, contrato y persona. La copia de seguridad suma la hoja Arreglos. Límites conocidos: las reglas no exigen que arreglo y movimiento se guarden juntos (igual que gastos); el "Pagado" de un arreglo a cargo del inquilino mira los cobros del último año. Sin fotos ni documentos. Pruebas: 216 de negocio, 84 de seguridad, 263 de punta a punta.
- **05/12/2026** – Etapa 5: **Cargos al inquilino y frenos de borrado**. Un contrato con gastos o movimientos, y una persona que figura en ellos, ya no se borran. Cobros, gastos y arreglos nunca entran ni salen de cuentas solo del administrador (app y reglas): si se cobra en efectivo va a la caja chica y después se pasa. Un gasto se puede cargar **a cargo del inquilino** (con contrato activo y mes): se suma a lo que debe de ese mes en Cobranzas, Deudores, Inicio, recibos (línea "Reintegro – …") y recibos del mes; un mes ya pagado vuelve a tener saldo; honorarios solo sobre alquiler + expensas + servicios; no se anula si ese mes tiene cobros (app y reglas). Decisiones de Mariano (CONSULTAR del arquitecto): (1) se cambiaron SOLO los chequeos viejos que verificaban lo ahora prohibido: dominio `gastos.test.js` (admin desde la caja reservada; lista de cuentas) y `caja.test.js` (cuentas de cobro; cobro en cuenta reservada); reglas (el admin ya no carga un gasto desde la caja grande; "paga desde la caja grande" completa `origen: liquidacion`); e2e `flujo-cobro` y `flujo-gastos` (los casos de dato viejo en la caja reservada se arman salteando las reglas); (2) campo nuevo `pagos.cobros[].cargos`. Detalles de implementación (OK del arquitecto): la parte de cargos vuelve al propietario que adelantó el gasto; el mes del cargo se elige entre el inicio del control de deuda y el fin del contrato; la cuenta tiene que ser de la moneda del contrato; un cargo sin alquiler que cobrar (contrato finalizado o mes anterior al control) queda como cobro solo de los cargos; las filas a medio pagar con cargos tienen "Deshacer"; un mes con cargos no se cobra con fecha anterior al arranque. Límites conocidos: para saber si una persona figura en movimientos el administrador los lee todos (se usa muy de vez en cuando); un cobro viejo en una cuenta reservada no se puede restaurar. Caso raro conocido: en un contrato finalizado (o en un mes anterior a "Controlar deuda desde") con el pago vuelto a pendiente y un cargo, Cobranzas muestra alquiler + cargo y Deudores solo el cargo. Pendiente: la app carga solo un año de pagos, así que desde fines de 2027 Deudores podría mostrar como impagos meses de más de un año. Pruebas: 199 de negocio, 75 de seguridad, 240 de punta a punta.
- **05/12/2026** – Etapas 5 a 10 se construyen de corrido en el PR #24, según docs/etapas-5-a-10.md; arranque con cuentas en 0.
- **05/12/2026** – Etapa 4 de Propietarios y Caja: **Gastos de propiedades** (a cargo del propietario). Menú **Gastos** (administrador y empleado): alta con buscador de propiedad, tipo (Luz, Gas, Agua, Municipal, Inmobiliario, Expensas, Otro), detalle, monto, fecha, cuenta y observaciones; lista del mes con filtros por propiedad y propietario, total y anular (con confirmación). El gasto y su movimiento se guardan y se anulan juntos; baja lo del propietario en esa cuenta. Para corregir: se anula y se carga otro. Necesita la fecha de arranque; la fecha del gasto va desde ese día hasta hoy. El empleado paga solo desde bancos o billeteras. Copia de seguridad con la hoja "Gastos". Decisión de Mariano: **una propiedad con gastos (también anulados) no se borra** (regla 12). Detalles de implementación (OK del arquitecto): sin propietario en la propiedad, va a "Sin asignar" con aviso; el contrato es el que tenía la propiedad en esa fecha (un activo vencido sin renovar cuenta); un gasto pagado desde una cuenta reservada lo ve el empleado como "otra cuenta" y no lo puede anular. Límites conocidos: las reglas no exigen que gasto y movimiento vayan juntos (por fuera de la app se podría escribir una mitad sola, como en las transferencias). Pendiente: un contrato sin cobros pero con gastos todavía se puede borrar, y también una persona que ya no figura en ninguna propiedad ni contrato aunque tenga gastos viejos a su nombre. En las pruebas se reemplazó un nombre de banco real por uno inventado. Pruebas: 170 de negocio, 69 de seguridad, 220 de punta a punta.
- **04/12/2026** – Etapa 3 de Propietarios y Caja: **Transferencias y retiro de honorarios**. En Caja y bancos: "Transferir" (todo, todo lo de un titular, o un monto de un titular; con resumen antes de confirmar), "Retirar honorarios" (solo administrador), anular transferencias y retiros (con confirmación; la transferencia se anula entera, sin borrar nada), filtro por titular en los movimientos del mes, y cada movimiento dice de qué alquiler o transferencia viene. Las reglas de seguridad de la Etapa 1 alcanzaron: no se cambiaron, se agregaron pruebas. Detalles de implementación (OK del arquitecto): la transferencia usa la fecha del día; "todo" mueve la cuenta tal cual está, también cuando la hace un empleado; "un monto" se limita a lo que tiene ese titular, aunque la cuenta quede en negativo por otros; el nombre de la otra cuenta no se guarda (se busca por la transferencia), así el empleado ve "otra cuenta" si es una reservada; al empleado no se le nombra Honorarios y un retiro le aparece como "Retiro" (tiene que estar para que el saldo cierre); el Excel de la copia suma la columna "Transferencia (id)" cuando hay transferencias. Límite conocido: las reglas no exigen que una transferencia tenga sus dos mitades; usando la base por fuera de la app, un empleado podría cargar un ingreso suelto o anular una sola mitad (igual que ya pasa con otros ingresos). Pruebas: 152 de negocio, 57 de seguridad, 191 de punta a punta.
- **04/12/2026** – Etapa 2 de Propietarios y Caja: **Cobro con cuenta**. Desde la fecha de arranque (según la fecha de pago), Cobranzas pide la cuenta (efectivo → cajas que el usuario ve; transferencia → bancos y billeteras, de la moneda del contrato) y guarda el pago y su movimiento juntos, con el reparto propietario / honorarios (porcentaje sobre lo cobrado; contrato sin propietario → "Sin asignar", con aviso). **Honorarios fijos (regla corregida por Mariano; la del diseño estaba mal):** en cada cobro del mes se descuenta lo que falta para completar el fijo, nunca más que lo cobrado, contando solo los cobros con movimiento no anulado (fijo 50.000, pagos de 30.000 y 40.000 → 30.000 y 20.000). Deshacer y revertir a pendiente anulan los movimientos; restaurar carga movimientos nuevos. Sin fecha de arranque Cobranzas funciona como antes; recibos e impresiones no cambian. El OK del plan y del diff lo da el arquitecto (subagente Opus). Detalles de implementación: el empleado no puede deshacer un cobro que entró en una cuenta solo del administrador; si el cobro cambió mientras la ventana estaba abierta, no se guarda encima; con honorarios fijos, si el mes ya tiene un cobro en una cuenta solo del administrador, el empleado no puede cobrar el resto (no puede leer cuánto se descontó): lo cobra el administrador. Pruebas: 133 de negocio, 49 de seguridad, 157 de punta a punta.
- **04/12/2026** – Etapa 1 de Propietarios y Caja: **Cuentas y saldos**. Configuración → Cuentas (solo administrador: alta y edición, fecha de arranque, saldo inicial que se puede anular), menú **Caja y bancos** de solo lectura (saldo por cuenta; total por moneda solo para el administrador; saldo por titular y movimientos del mes), reglas de seguridad ampliadas y copia de seguridad con cuentas, movimientos y fecha de arranque. Cobranzas no cambia. Decisiones aprobadas por Mariano: (1) se completaron los datos de ejemplo de las pruebas de reglas viejas, sin cambiar sus chequeos; (2) con movimientos, una cuenta no cambia de moneda ni de "solo administrador"; (3) el empleado tampoco puede anular saldos iniciales, retiros de honorarios ni pagos de liquidación; (4) Configuración → Cuentas lee los saldos iniciales y, al cambiar moneda o visibilidad, consulta si hay movimientos; (5) el saldo inicial usa la fecha de arranque, es positivo y hay uno vigente por cuenta; (6) una cuenta desactivada con saldo sigue en la lista como "inactiva" y suma al total; (7) los movimientos del mes se recorren con flechas, como en Cobranzas. Además: las cuentas no se borran y `efectivo` tiene que coincidir con el tipo (también en las reglas). Pruebas: 113 de negocio, 49 de seguridad, 129 de punta a punta.
- **04/12/2026** – Pruebas de punta a punta compatibles con Windows (Vite se lanza con Node, sin npx). No cambia la app.
- **04/12/2026** – Diseño de Propietarios, Gastos, Arreglos, Liquidaciones y Caja y bancos en docs/diseno-propietarios-caja.md (pendiente de aprobación de Guillermo). CLAUDE.md con instrucciones para Claude Code. Se trabaja con un pull request por etapa.
- **23/11/2026** – Frecuencia "cada 24 meses" para contratos sin aumento (algunos en dólares que no aumentan hasta el final). Al pasar un contrato a 24 meses sin tocar la fecha, el próximo aumento se recalcula desde el inicio y cae al terminar el contrato, así nunca figura como pendiente. También se acepta 24 en la planilla de actualización.
- **23/11/2026** – Guillermo: la app "anda de 10" después de unas semanas de uso. Pedidos: (1) elegir el orden de las listas — selector "Ordenar por" en Cobranzas, Contratos, Aumentos, Deudores y Propiedades (N° de carpeta, dirección, inquilino, propietario, etc.; N° con orden numérico); se recuerda por sección en cada computadora. (2) Qué mes del contrato está cursando: "Mes 16 de 24" en el recibo, en la ficha del contrato y debajo del N° en Cobranzas, Contratos y Aumentos (total = duración redondeada; si venció sin renovar sigue contando, ej. 26 de 24).
- **11/11/2026** – Expensas y servicios fijos: al cobrar, si se cambian expensas o servicios aparece tildado "Usar estas expensas y servicios también los próximos meses" y se guardan en el contrato (`expensas`, `serviciosMes`); los meses siguientes ya los traen. El alquiler cambiado al cobrar sigue valiendo solo ese mes. También se editan en Editar contrato ("Servicios por mes").
- **11/11/2026** – Planilla de actualización: para las filas sin "última actualización" hay que elegir (obligatorio) entre calcular el próximo aumento desde el inicio del contrato dando por aplicados los del mes en curso, calcularlo dejando pendientes los del mes que todavía no llegaron, o no tocar la fecha. Al calcularla se quita "Revisar aumento". Guillermo confirmó: todos los contratos aumentan cada 3 meses y los aumentos de noviembre ya están aplicados; los contratos que ya no están los saca de la planilla y los finaliza en la app.
- **11/11/2026** – **Deudores** (etapa 2). Por contrato: meses anteriores con saldo y el mes actual si ya pasó el día de vencimiento; pagos parciales cuentan solo el saldo; usa el alquiler que regía en cada mes. La deuda se controla desde el mes en que se cargó el contrato (campo "Controlar deuda desde" en Editar contrato, hasta 12 meses atrás, para registrar deuda anterior). Contratos finalizados: solo lo que quedó a medio pagar. Pantalla con WhatsApp de reclamo y acceso directo a cobrar cada mes; aviso "debe N meses anteriores" en Cobranzas; Inicio muestra inquilinos con deuda. El empleado no ve la deuda total. Prioridades de Guillermo: honorarios reales pasan a la etapa 3; número correlativo de recibo importante pero no urgente.
- **11/11/2026** – Proyecto Firebase de pruebas **caruso-pruebas** (creado por Guillermo). Los pull requests compilan con VITE_ENTORNO=pruebas y publican vista previa y reglas ahí (secreto FIREBASE_SERVICE_ACCOUNT_PRUEBAS); main publica en caruso-propiedades. La app de pruebas muestra "PRUEBAS · datos de mentira" en la barra lateral. Las reglas ya no llegan a la base real antes de aprobar. adminInicial() acepta el UID de Guillermo de cada proyecto.
- **11/11/2026** – Revisión general y plan por etapas (1: blindar; 2: deudores, N° de recibo, honorarios reales; 3: liquidaciones, arreglos, caja). Etapa 1 hecha en parte: **copia de seguridad** (Configuración, solo administrador: Excel para leer + .json completo para restaurar, incluye cobros de todos los años; Inicio lo recuerda si pasaron 7 días, por computadora) y **contratos vencidos / por vencer** (aviso en Inicio, filtro en Contratos, aviso en la ficha; un contrato vencido sin finalizar ni renovar se sigue cobrando marcado hasta el mes actual, antes desaparecía de Cobranzas). Pendiente de la etapa 1: proyecto Firebase de pruebas separado (hoy la vista previa escribe en la base real y las reglas se publican en cada PR) y verificación en dos pasos en GitHub y Google.
- **10/11/2026** – Arcomercial dado de baja: la app ya opera sola; empleados con acceso. Cobro: el alquiler del mes se puede cambiar al cobrar (solo ese mes, avisa) y no deja cobrar más de lo que se debe (indica corregir alquiler o sumar en servicios). Recibo parcial: "Total del mes / Pagó ahora / Saldo pendiente"; el pago que completa dice "cancela el saldo del mes". Cada recibo certifica el último cobro, no el acumulado.
- **10/11/2026** – Importar → "Actualizar contratos ya cargados": planilla corta por N° de carpeta (monto, última actualización, tipo de aumento, frecuencia y moneda opcionales); próximo aumento = última + frecuencia; vista previa antes → después, deshacer. Botón para descargar la planilla de los contratos activos (CSV para Excel). Cobranzas con columnas N° y Propietario. WhatsApp: se elige por computadora (Configuración) si abre WhatsApp Web en Chrome (número de administración) o la app de escritorio; por defecto Web. Envío automático sin confirmar = API oficial de WhatsApp (Meta), pendiente de decidir: costo por mensaje, plantillas aprobadas, número dedicado, y un servidor (Firebase Functions, plan Blaze).
- **09/11/2026** – Importación real hecha (Guillermo: "se cargaron bien"). Empleados: en Inicio y Cobranzas ven cantidades (cobrados, por cobrar, vencidos), no totales en plata; la planilla impresa no muestra el total. Ojo: siguen viendo el importe de cada alquiler, que necesitan para cobrar. Contratos en dólares: moneda por contrato (todo el contrato en una moneda: alquiler, expensas, servicios), recibo "La suma de US$ … dólares estadounidenses", aumentos redondeados a US$ 10, totales separados "$ … + US$ …". El alquiler ahora se puede corregir desde Editar contrato (para los $1 importados); los aumentos siguen yendo por Aumentos.
- **09/11/2026** – Importador aprobado (PR #11): renovaciones con la misma carpeta toman el contrato más reciente; vencidos no se importan por defecto. Guillermo puso $1 a los vigentes que Arcomercial tenía en $0 (corregir después). Contratos en dólares: ver 09/11.
- **08/11/2026** – App publicada en caruso-propiedades.web.app (PR #10 aprobado). Importador adaptado a Arcomercial: lee el .xlsx directo (sin pasar a CSV), reconoce "Carpeta" como N° de contrato y "Celular Inq./Prop.", pasa MAYÚSCULAS a nombre propio, "A / B" en inquilino = dos inquilinos y en propietario = el primero + copropietarios en observaciones, misma dirección con dos contratos vigentes = dos propiedades (falta el depto). Arcomercial no exporta frecuencia ni próxima actualización: se elige una frecuencia por defecto al importar y los contratos quedan marcados "Revisar aumento" hasta que alguien los edite. Archivos de Arcomercial: contratos_todos2.xlsx (principal), propiedades(1).xlsx (honorarios, tipo, copropietarios con %), contratos_inquilinos (e-mails, CBU) e indexacion_masiva (solo 45 contratos, períodos sin fechas).
- **08/11/2026** – Guillermo: "es todo lo que necesitamos para operar". WhatsApp de aumento sin el monto anterior; recibo con la leyenda "Documento no válido como factura". Próximo paso: importar los contratos de Arcomercial.
- **08/11/2026** – Aumentos más seguros: redondeo a $1.000; no deja actualizar un contrato ICL/IPC sin el índice del mes cargado (antes lo "actualizaba" al mismo monto); confirmación con montos antes de aplicar; "Deshacer" del último aumento desde la ficha del contrato (cualquier usuario, en cualquier momento).
- **08/11/2026** – Primera prueba real de Guillermo ("se ve bien, anda rápido"). Cambios pedidos: fechas siempre dd/mm/aaaa (campo propio con calendario, Chrome en inglés mostraba mm/dd), fin de contrato automático a 2 años menos un día, selector de personas con búsqueda por descarte (por comienzo de nombre, apellido o DNI, sin tildes), y borrar para el administrador solo lo cargado por error: contrato sin cobros, propiedad sin contratos, persona sin vínculos (con Deshacer). Regla 12 actualizada. El alquiler del contrato es el monto vigente hoy.
- **08/11/2026** – Primera vista previa publicada. Se dieron a la cuenta de servicio los roles Administrador de Firebase, Consumidor de Service Usage y Visualizador de claves de API. Las reglas de seguridad ahora se suben también en cada PR (la vista previa comparte la base con la app definitiva; sin reglas la base rechaza todo).

- **08/11/2026** – Módulos de operación diaria de la app real listos para probar. Arcomercial se renueva mientras tanto.
- **28/10/2026** – Se elige Firebase. Etapa 1 de la app real programada y probada (falta conectar el proyecto de Guillermo).
- **28/10/2026** – Prototipo dado por cerrado. Creado `PROJECT_RULES.md` e instructivo de puesta en marcha.
- **05/10/2026** – Módulo Caja y bancos con permisos por rol (simulados).
- **03/10/2026** – Impresión se dispara en el mismo clic (antes con demora; algunos navegadores la bloqueaban). Revisión automática de todos los botones: 262 clics en pantallas + 37 pruebas de ventanas, menú, buscador e impresiones, sin errores.
- **03/10/2026** – Liquidaciones "pagadas al propietario" y regla de en qué liquidación se descuenta cada arreglo.
- **03/10/2026** – Arreglos editables con etapas y historial por propiedad.
- **03/10/2026** – Honorarios configurables por contrato (porcentaje o monto fijo).
- **01/10/2026** – Altas (propiedad, persona, arreglo), N° de contrato editable, tilde de liquidación, sin "En venta". Corregido: la X del panel de persona no cerraba.
- **01/10/2026** – Recibos sin duplicado, datos de contacto reales, expensas/servicios editables al cobrar.
- **01/10/2026** – Impresiones completas (recibo, recibos del mes, ficha, liquidaciones) y corregido texto duplicado "Arreglo — Arreglo" en liquidaciones. Publicado en el link del prototipo.
- **01/10/2026** – PDF y logo al repo; logo real en la barra lateral.
- **30/09/2026** – Se carga el contexto del chat anterior en estas notas.
- **30/09/2026** – Se sube `caruso-propiedades.html` al repo y se crea `notas.md`.
