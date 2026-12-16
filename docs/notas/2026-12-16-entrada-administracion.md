# Pantalla "Entrada" en Administración (Etapa 1 de 2)

**Fecha:** 16/12/2026  
**Tipo:** GRANDE (circuito completo: arquitecto en plan y en diff final; las tres suites en verde)

## Qué se hizo

- **Menú Administración:** pasa a tener `Entrada`, `Contratos`, `Propiedades` y `Personas`.
- **Pantalla Entrada (`#/entrada`):** lista las entradas (borradores, para confirmar, confirmadas y descartadas en filtro) y permite crear una "Nueva entrada".
- **Asistente de 6 pasos:** `1 Propiedad · 2 Propietario · 3 Inquilinos · 4 Garantes · 5 Condiciones · 6 Revisión`. Se puede ir y volver entre pasos sin perder lo escrito (guarda borrador al cambiar de paso si hubo cambios) y seguir otro día.
  - En cada paso se puede elegir algo existente o cargar datos nuevos. Al escribir un DNI que ya existe en Personas, ofrece "Usar esta persona".
  - En Revisión se muestran los faltantes en dos grupos clicables: **"Hace falta para la app"** (impide enviar y confirmar) y **"Hace falta para el contrato"** (avisa para la Etapa 2 de Word, no impide).
  - Si la entrada modifica datos de una propiedad o persona existente, guarda junto a los datos una copia `base` de cómo estaba la ficha al elegirla: solo cuenta como cambio lo modificado respecto de `base` (lo no tocado se muestra y se valida con el valor actual de la ficha, sin pisar cambios más nuevos). Si un campo se tocó en la entrada y también cambió en la ficha (incluido el propietario de una propiedad existente), se marca en "antes y después" como **"Cambió también en la ficha"**.
  - Al intentar salir con cambios sin guardar (menú, logo, Volver, buscador o botón atrás del navegador) pregunta si **Guardar borrador**, **Salir sin guardar** o **Quedarse** (aclarando que guardar una entrada enviada la vuelve a borrador; si guardar falla, no se sale).
  - Mientras guarda un borrador, no se destruye el formulario ni el cursor; si el usuario sigue escribiendo durante el guardado, los nuevos cambios quedan conservados y marcados como **"Cambios sin guardar"**.
  - Flujo de estados: `borrador → para_confirmar → confirmada` (solo administrador) o `descartada` con motivo obligatorio (no se borra). Editar una entrada enviada la vuelve a `borrador`; el administrador puede devolverla a borrador con comentario.
  - Concurrencia: control por `version` incremental en `firestore.rules` + detección en vivo en pantalla ("Cargá la versión actual" sin pisar lo tipeado).
  - Confirmación: valida contra el servidor (versión/estado, N° de contrato libre, propiedad sin contrato activo y DNI no repetido) y crea/actualiza personas, propiedad, contrato y estado de la entrada en un único `writeBatch` (todo o nada).
- **Inicio (solo administrador):** muestra el aviso de cuántas entradas hay para confirmar con acceso directo a la lista filtrada.
- **Datos nuevos:**
  - Propiedad: `partido`, `descripcionContrato` (texto) e `instalaciones` (texto), también visibles/editables en la ficha y modal de Propiedades.
  - Personas: `tratamiento` (`Señor` / `Señora`), `nacionalidad` y `estadoCivil` (también en el modal de Personas). El `domicilio` se pide en "para el contrato" a propietario y garantes, no a inquilinos.
  - Contratos y condiciones: `destino`, `plazoMeses`, `diaPagoDesde`, `diaVencimiento` (= día de pago "hasta"), `multaDiariaPct` (dato), `serviciosACargo` (dato), `deposito` (en campo `deposito`, sin mover caja), `primerMesFirma` (selector de mes `AAAA-MM` o `'ninguno'`, con el mes de inicio propuesto), `entradaId`.
- **Varios garantes sin migrar contratos viejos:**
  - El contrato guarda `guarantorIds: [...]` y mantiene `guarantorId` como el primero (`garantesDe(c)` y `normalizarGarantes(ids)` en `domain/consultas.js`).
  - Contemplado en: ficha del contrato, edición de contrato (conserva todos los garantes y permite agregar/quitar, incluido "+ Nueva" y asignación del rol `Garante` a todos), "Garante de" en Personas, control de borrado de persona y copia de seguridad (Excel + JSON).
- **Reglas (`firestore.rules`) y copia de seguridad:**
  - Se agregó solo `match /entradas/{id}` (sin tocar las reglas de `personas`, `propiedades` ni `contratos`).
  - Se sumó `entradas` a `leerTodo()` (JSON) y la hoja `Entradas` en el Excel de la copia cuando hay entradas cargadas.

## Decisiones de diseño

- **Primer mes que se paga al firmar (`primerMesFirma`):** selector de mes (`AAAA-MM`) que propone el mes de inicio y ofrece la opción `"Ninguno"`; cualquier detalle aparte va en Observaciones.
- **Textos de ayuda (Descripción e Instalaciones):** alineados con el contrato real de la oficina tanto en Entrada como en Propiedades.
- **Paso 4 (Garantes) arranca vacío:** 0 garantes avisa en "Hace falta para el contrato" sin bloquear la app (consistente con que garante es opcional en Contratos); si se agrega una tarjeta y queda incompleta en nombre/apellido, bloquea "Hace falta para la app".
- **Admin confirmando borrador propio:** el administrador puede confirmar desde `para_confirmar` o directo desde `borrador` (en ese caso queda registrado como `enviadoPor` y `confirmadoPor` en el mismo lote).
- **Límite de `personas` en el modal:** `tratamiento`, `nacionalidad` y `estadoCivil` van en una fila de 3 columnas (1 en celular) para que la ventana "Nueva persona" siga entrando sin cortes a 1366×768.

## Límites conocidos

- **Etapa 2 pendiente:** todavía no genera el documento Word del contrato (los datos quedan guardados listos para esa etapa).
- **Por fuera de la app:** la base no valida unicidad de N° de contrato, DNI ni que la propiedad no tenga contrato activo (se controla contra el servidor desde la app justo antes del lote de confirmación).
- **Multa diaria, servicios a cargo y depósito:** en esta etapa se guardan como dato en el contrato; no calculan recargos ni mueven la caja.

## Pruebas modificadas a propósito

- `app/tests/domain/menu.test.js`: se actualizó el orden esperado del grupo Administración (`Entrada`, `Contratos`, `Propiedades`, `Personas`).
- `app/tests/e2e/flujo-barra.mjs`: se actualizó el listado del grupo Administración y la comprobación de navegación con teclado al primer ítem del grupo (`#/entrada`).
