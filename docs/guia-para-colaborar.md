# Guía para colaborar — App de alquileres de Caruso Propiedades

Resumen en un solo archivo de `notas.md`, `PROJECT_RULES.md`, `app/README.md` y `docs/caruso-app-resumen.json`, más el flujo de trabajo con GitHub. Actualizado al 04/12/2026.
Si algo de acá choca con esos archivos, mandan ellos: la fuente es el repo.

---

## 1. Qué es

- Reemplaza a **Arcomercial** (dado de baja el 10/11/2026; costaba $950.000 por año) para administrar unos **200 alquileres**: contratos, aumentos, cobros con recibo y deudores.
- La usan todos los días **Guillermo (administrador) y dos empleados** desde el 10/11/2026.
- App real: https://caruso-propiedades.web.app
- Costo mensual: 0 (plan gratuito de Firebase).

---

## 2. Cómo se trabaja (ramas, pull requests y publicación)

No hay un repositorio de prueba aparte: es **un solo repo**. Lo que está separado es la **base de datos de prueba** (otro proyecto de Firebase).

| Pieza | Qué es |
|---|---|
| `main` | La app real. Todo lo que entra a `main` se publica solo en `caruso-propiedades` (datos reales). |
| Ramas | Donde se trabaja. Claude usa `claude/continue-previous-page-2vgz2p`: **usá otra rama** para no pisarse. |
| Pull request a `main` | GitHub Actions corre las pruebas, compila con `VITE_ENTORNO=pruebas` y publica un **link de prueba** y las reglas en `caruso-pruebas` (datos de mentira). El link aparece como comentario en el pull request. |
| Aprobación | Guillermo prueba el link y aprueba. Recién ahí se mergea a `main`. |

- `main` está protegida (regla "Proteger main"): solo entra por pull request y con el check `pruebas-y-publicacion` en verde. No se puede subir nada directo ni hacer force-push.
- **Creá las ramas en este repo, no en un fork.** Los forks no reciben los secretos de GitHub y no publican el link de prueba.
- **No mergees a `main` sin el OK de Guillermo.**

### Correr en tu compu

```bash
cd app
npm ci
npm test                      # reglas de negocio (Vitest, 97 pruebas)
npm run test:rules            # reglas de seguridad contra el emulador (29 pruebas, requiere Java)
npm run test:e2e              # punta a punta con Playwright (107 chequeos, requiere Java y Chromium)
VITE_EMULADOR=1 npm run dev   # app local contra emuladores, sin tocar nada real
npm run build                 # genera dist/ para Firebase Hosting
```

No hace falta acceso a Firebase para programar: alcanza con los emuladores y el proyecto de pruebas.
Para entrar a los links de prueba, Guillermo te crea un usuario en `caruso-pruebas` y te da rol Administrador desde la app de prueba.

### Dos proyectos de Firebase

| | Proyecto | Cuándo se usa |
|---|---|---|
| Real | `caruso-propiedades` | `main`. Datos reales de clientes. |
| Pruebas | `caruso-pruebas` | Links de vista previa de cada pull request. Muestra "PRUEBAS · datos de mentira". |

- `app/src/firebase-config.js` elige el proyecto con `VITE_ENTORNO` (`pruebas` o `produccion`); el workflow lo define solo.
- Secretos de GitHub: `FIREBASE_SERVICE_ACCOUNT` (real) y `FIREBASE_SERVICE_ACCOUNT_PRUEBAS` (pruebas). No se tocan.
- Administrador inicial: `ADMIN_INICIAL_UID` en `firebase-config.js` y `adminInicial()` en `firestore.rules` (acepta el UID de Guillermo en cada proyecto; tienen que coincidir).

---

## 3. Stack y estructura del código

| | |
|---|---|
| Front | Vite 7 + JavaScript (módulos ES), sin framework. Ruteo por hash: `#/seccion/id?params` |
| Datos | Firebase Firestore en tiempo real (`onSnapshot`) |
| Usuarios | Firebase Authentication con mail y clave |
| Hosting | Firebase Hosting |
| Seguridad | `firestore.rules`, roles admin y empleado |
| Excel | `read-excel-file` 9.3.12 (importar), `write-excel-file` 4.1.1 (copia de seguridad) |

| Carpeta / archivo | Qué hay |
|---|---|
| `app/src/domain/` | Lógica pura y probada, sin base de datos: `formato.js` (moneda, fechas, monto en letras), `negocio.js` (honorarios, aumentos, redondeo), `consultas.js` (cobros del mes, deudas, vencimientos, mes del contrato), `importar.js` (Excel de Arcomercial y planilla de actualización), `copia.js` (copia de seguridad), `permisos.js` (menú por rol) |
| `app/src/services/` | Conexión con Firebase: `firebase.js`, `sesion.js`, `datos.js` (lectura en vivo y escrituras), `usuarios.js` |
| `app/src/ui/` | `shell.js` (menú, rutas, buscador), `base.js` (ventanas, avisos, impresión, WhatsApp, orden de listas), `campos.js` (fecha dd/mm/aaaa, selector de personas), `vistas.js` (Inicio, Usuarios, Configuración) |
| `app/src/ui/modulos/` | Una pantalla por archivo: cobranzas, deudores, aumentos, contratos, propiedades, personas, importar |
| `app/tests/` | `domain/` (negocio), `rules/` (seguridad), `e2e/` (punta a punta) |
| `firestore.rules` | Reglas de seguridad (raíz del repo) |
| `.github/workflows/firebase.yml` | Pruebas y publicación automáticas |
| `caruso-propiedades.html` | Prototipo viejo en un solo HTML (referencia de diseño; no se desarrolla) |
| `index.html` | Versión aún más vieja (Tailwind + Firebase). Solo referencia |
| `docs/recordar-app-inmobiliaria.pdf` | Informe base original (especificación funcional) |

Convenciones de la UI: un despachador global de clics con `data-accion` / `data-param` / `data-nav`; los filtros usan `data-filtro`, que actualiza los parámetros de la ruta.

---

## 4. Modelo de datos (Firestore)

| Colección | Contenido | Quién la ve |
|---|---|---|
| `usuarios/{uid}` | nombre, email, rol (`admin` / `empleado`), activo | Cada uno el suyo; el administrador, todos |
| `personas` | nombre, apellido, dni, cuit, telefono, email, domicilio, roles [Propietario, Inquilino, Garante, Contacto] | Usuarios activos |
| `propiedades` | direccion, localidad, tipo, estado, ownerId, ambientes, dormitorios, banos, m2, cuentas de servicios, obs | Usuarios activos |
| `contratos` | numero (N° de carpeta), propertyId, ownerId, tenantId, tenantId2, guarantorId, inicio, fin, moneda (ARS / USD), alquilerActual, alquilerInicial, deposito, tipoAumento (ICL / IPC / Fijo / Personalizado), pctFijo, frecuencia (3 / 4 / 6 / 12 / 24), proxAct, historial [{fecha, anterior, nuevo, indice, registrado}], expensas {aplica, monto}, serviciosMes, honorarios {tipo, valor}, diaVencimiento, estado (Activo / Finalizado), revisarAumento, deudaDesde, obs | Usuarios activos; borrar solo admin |
| `pagos/{contractId_periodo}` | contractId, periodo (aaaa-mm), moneda, importe, expensas, servicios, estado (Pendiente / Parcial / Pagado), pagado, fechaPago, medio, cobros [{fecha, monto, medio}] | Usuarios activos |
| `config/indices` | ICL e IPC del mes (%) | Usuarios activos |
| `cuentas`, `movimientos` | Previstos para Caja y bancos. Las reglas ya existen; la pantalla todavía no. El empleado solo ve lo que no es `soloAdmin` (las consultas deben filtrar por ese campo) | — |
| `arreglos`, `serviciosPagados`, `deudasServicios`, `liquidaciones` | Previstos para próximas etapas | Usuarios activos |

---

## 5. Qué hace hoy la app

| Sección | Funciones |
|---|---|
| Inicio | Cobrados del mes, inquilinos con deuda, aumentos pendientes, contratos vencidos o por vencer (60 días), recordatorio de copia de seguridad (cada 7 días, por computadora) |
| Cobranzas | Cobros del mes armados desde los contratos activos; cobro total o a cuenta; alquiler del mes editable (solo ese mes); no deja cobrar de más; expensas y servicios que se repiten; recibo con monto en letras, "Mes N de M del contrato" y "Documento no válido como factura"; recibos del mes, 2 por hoja A4; deshacer cobro; columnas N° y Propietario; aviso "debe N meses anteriores" |
| Deudores | Meses impagos por contrato (anteriores, y el actual si ya pasó el vencimiento); saldos de pagos a cuenta; reclamo por WhatsApp; acceso directo a cobrar |
| Aumentos | Índices del mes; monto sugerido redondeado a $1.000 (US$ 10); confirmación con montos; no actualiza ICL/IPC sin índice cargado; deshacer el último aumento desde la ficha; aviso por WhatsApp (sin el monto anterior) y nota impresa |
| Contratos | Alta y edición; pesos o dólares; honorarios; vencidos y por vencer; "Revisar aumento"; finalizar; borrar solo lo cargado por error; "Controlar deuda desde"; fin por defecto a 2 años menos un día |
| Propiedades y personas | Fichas; búsqueda por descarte (comienzo de nombre, apellido o DNI, sin tildes); una persona con varios roles |
| Importar (solo admin) | Excel de Arcomercial tal cual (renovaciones con la misma carpeta toman la más reciente, vencidos opcionales, MAYÚSCULAS a nombre propio); planilla corta para corregir monto, tipo de aumento, fechas y moneda, con vista previa y deshacer |
| Configuración | Copia de seguridad (Excel para leer + .json completo para restaurar, solo admin); WhatsApp Web o app de escritorio, por computadora |
| Listas | Selector "Ordenar por" (N° de carpeta, dirección, inquilino, propietario, etc.), recordado por sección y por computadora |

### Permisos

- **Administrador:** ve y hace todo, incluidos Usuarios, Importar, totales de plata y borrar lo cargado por error.
- **Empleado:** opera cobros, aumentos, contratos, propiedades y personas. No ve totales de plata (sí el importe de cada alquiler, que necesita para cobrar), ni Usuarios, ni Importar. No borra.

---

## 6. Reglas del proyecto (`PROJECT_RULES.md`, obligatorias)

Si una tarea choca con una regla, se frena y se consulta a Guillermo.

**Funcionalidad**
1. No eliminar ni cambiar una funcionalidad existente sin autorización explícita de Guillermo.
2. No modificar módulos que no tengan relación con la tarea pedida.
3. La búsqueda global (dirección, localidad, tipo, propietario, inquilino, ID) es crítica y se mantiene siempre.
4. La impresión (recibos, recibos del mes, ficha, liquidaciones) es crítica y se mantiene siempre.
5. Toda acción importante tiene "Deshacer" o confirmación.
6. Prioriza PC, pero tiene que poder usarse en celular.
7. No agregar botones, pantallas ni opciones "por si algún día sirven".

**Datos**
8. No duplicar información: una persona existe una sola vez (con uno o más roles); contratos, cobros y liquidaciones la referencian por ID.
9. Los deudores **se calculan** desde las cobranzas; no hay una lista paralela.
10. Las liquidaciones **se calculan** desde lo cobrado, los honorarios, los arreglos y los servicios.
11. Los movimientos de caja se generan desde las operaciones (cobro, pago de liquidación, pago a especialista, servicio pagado). No se cargan dos veces.
12. Nada con historia se borra físicamente: se anula o se da de baja, registrando quién y cuándo. Solo el administrador borra lo cargado por error sin historia (contrato sin cobros, propiedad sin contratos, persona sin vínculos), con confirmación y "Deshacer".

**Seguridad y permisos**
13. Roles: Administrador y Empleado.
14. El Empleado no ve: caja grande, total general de cajas y bancos, total de honorarios del mes ni el resumen del administrador.
15. El Empleado no registra pagos desde efectivo. Cobra en efectivo o transferencia; paga desde bancos o Mercado Pago.
16. Los permisos se aplican en la base de datos (reglas de seguridad), no solo escondiendo pantallas.
17. Nunca subir al repositorio contraseñas, claves secretas ni datos personales reales (DNI, teléfonos) de clientes.

**Negocio**
18. Contratos con N° interno editable y único; aparece en recibos y planillas.
19. Actualización por contrato: ICL, IPC, porcentaje fijo o personalizado; cada 3, 4, 6, 12 o 24 meses; con historial.
20. Honorarios por contrato: porcentaje (habitual 5%) o monto fijo mensual, sobre lo que se liquida al propietario. Si expensas o servicios no van a la liquidación, no se cobran honorarios sobre ellos.
21. Recibos sin duplicado. Recibos del mes por el importe completo, dos por hoja A4.
22. Arreglos: Pendiente → En curso → Arreglado → Pagado. "Arreglado" = terminado y ya pagado al especialista por la inmobiliaria. Si paga el propietario, se descuenta en la liquidación del mes si todavía no se le pagó; si ya se le pagó, en la del mes siguiente. Pasa a "Pagado" cuando esa liquidación se marca pagada.
23. No se administran propiedades en venta.
24. No se cargan gastos de la oficina en Caja.

**Forma de trabajar**
25. Separar interfaz, lógica de negocio y acceso a datos. Nada de un único archivo gigante.
26. Antes de refactorizar, analizar dependencias y explicar qué se va a tocar.
27. Cambios chicos y de a uno; cada cambio se prueba antes de subirlo.
28. Toda modificación se prueba contra las funcionalidades existentes (pruebas automáticas).
29. Cada cambio en una rama, revisado en el link de vista previa, y recién después a producción.
30. Las decisiones nuevas se anotan en `notas.md`.

---

## 7. Reglas de negocio confirmadas en el uso

- Los aumentos rigen desde la fecha de próxima actualización (`proxAct`); cada mes cobra el alquiler vigente en ese mes.
- Casi todos los contratos aumentan cada 3 meses; los de dólares sin aumento usan 24 meses (el próximo aumento cae al terminar el contrato, así nunca figura pendiente).
- Cada recibo certifica el último cobro, no el acumulado. Los pagos a cuenta muestran "Total del mes / Pagó ahora / Saldo pendiente"; el que completa dice "cancela el saldo del mes".
- Un contrato va entero en una moneda (alquiler, expensas, servicios). Totales en pesos y dólares se muestran separados ("$ … + US$ …").
- La deuda se controla desde el mes en que se cargó cada contrato (nov-2026), ajustable hasta 12 meses atrás con "Controlar deuda desde".
- Un contrato vencido y no finalizado se sigue cobrando y aparece marcado ("26 de 24").
- Honorarios por contrato: 5% por defecto, a veces 10% o 4%, o monto fijo. Hoy todos cargados en 5% (faltan los reales).
- Expensas y servicios cambiados al cobrar se pueden guardar para los próximos meses; el alquiler cambiado al cobrar vale solo ese mes.
- Expensas y servicios cobrados van por defecto a la liquidación del propietario; se pueden excluir.
- Arcomercial no exporta frecuencia ni próxima actualización: al importar se elige una frecuencia por defecto y quedan marcados "Revisar aumento" hasta que se editen.

---

## 8. Próximas etapas

| Orden | Qué | Estado |
|---|---|---|
| 1 | Número correlativo de recibo | Pendiente, no urgente |
| 2 | Honorarios reales por contrato (Excel `propiedades(1)` de Arcomercial) | Pendiente |
| 3 | Liquidaciones a propietarios: cobrado − honorarios − arreglos, con impresión | Pendiente; falta relevar cómo se hacen hoy |
| 4 | Arreglos (regla 22) | Pendiente |
| 5 | Caja y bancos: caja chica, caja grande (solo admin), ICBC, Provincia, Mercado Pago, BBVA | Reglas de seguridad listas, falta la pantalla |
| 6 | WhatsApp automático con la API oficial de Meta, e-mails de inquilinos, copropietarios con %, restaurar copia desde la app | Ideas |

El diseño de liquidaciones, arreglos y caja ya está validado en el prototipo `caruso-propiedades.html`.

---

## 9. Historial resumido

| Fecha | Qué pasó |
|---|---|
| 30/09/2026 | Prototipo en un solo HTML subido al repo. |
| 01–05/10/2026 | Prototipo: impresiones, honorarios, arreglos con etapas, liquidaciones, Caja y bancos con permisos simulados. |
| 28/10/2026 | Se elige Firebase (Supabase descartado por costo). Prototipo cerrado; nace `PROJECT_RULES.md`. |
| 08/11/2026 | App publicada en caruso-propiedades.web.app. Fechas dd/mm/aaaa, búsqueda por descarte, aumentos redondeados a $1.000 con deshacer, importador de Arcomercial. |
| 09/11/2026 | Importación real. Empleados sin totales de plata. Contratos en dólares. |
| 10/11/2026 | Baja de Arcomercial. Cobros con alquiler editable y recibos parciales claros. Planilla de actualización. WhatsApp Web o app. |
| 11/11/2026 | Copia de seguridad, vencidos y por vencer, proyecto de pruebas `caruso-pruebas`, Deudores, expensas y servicios que se repiten. |
| 23/11/2026 | "Ordenar por" en listas, "Mes N de M del contrato", frecuencia de 24 meses. |
| 25/11/2026 | Resumen JSON para compartir. Después: regla de protección de `main` e invitación a Mariano. |

El detalle con cada decisión está en `notas.md`.

---

## 10. Cuidados

- **Nunca** compartir ni subir copias de seguridad (`caruso-copia-*.json`) ni exportaciones de Arcomercial: tienen DNI y teléfonos de clientes.
- No tocar el proyecto Firebase `caruso-propiedades` ni los secretos de GitHub.
- Leer `notas.md` antes de cambiar algo: ahí está lo que Guillermo pidió, aprobó y descartó.
- El repo es **público**: el código y las notas los puede ver cualquiera (los datos de clientes no están acá, viven en Firebase). Pasarlo a privado en el plan gratis de GitHub desactiva la protección de `main`; haría falta GitHub Pro. Decisión pendiente de Guillermo.
- Pendiente: verificación en dos pasos en Google y GitHub.
