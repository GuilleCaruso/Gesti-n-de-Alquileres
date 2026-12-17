# Deudores: pestañas "Con contrato vigente" / "Ya se fueron" y constancia de boletas impagas

Cambio de tipo PLATA/IMPRESIÓN/REGLAS (autorizado por Mariano). No modifica el cálculo de deudas de alquiler (`deudas()`), ni toca cobros, caja, liquidaciones, Inicio, Cobranzas, Carmencita, Propietarios, adelantos, impresión ni reglas de otras colecciones.

## Qué cambió

### A) Dos pestañas en Deudores (`app/src/ui/modulos/deudores.js`, `app/src/domain/boletas-finalizados.js`)
- Pestañas `"Con contrato vigente"` (`?tab=vigentes`, por defecto) y `"Ya se fueron"` (`?tab=finalizados`), cada una con su cantidad, persistiendo `tab` en la URL.
- Los contratos vencidos sin finalizar (`estado === 'Activo'`) siguen en `"Con contrato vigente"`.
- Los indicadores superiores corresponden a la pestaña abierta; en `"Ya se fueron"` alquileres y boletas nunca se suman ni mezclan monedas (y los totales monetarios siguen restringidos al administrador, regla 14).
- La búsqueda busca en ambas pestañas y, si hay coincidencias en la otra, muestra un aviso con botón directo a esa pestaña conservando el filtro.
- En `"Ya se fueron"` aparecen los contratos finalizados que deben alquileres, boletas o ambos, mostrando cuándo finalizó el contrato.

### B) Constancia de boletas impagas (`app/src/ui/modulos/boletas-finalizados.js`, `app/src/ui/modulos/contratos.js`, `app/src/ui/modulos/propiedades.js`)
- Colección nueva `boletasFinalizados` (sin relación con cuentas, movimientos, gastos, cobros ni liquidaciones).
- Botón `"Agregar deuda"` en la cabecera de `"Ya se fueron"` (eligiendo cualquier contrato finalizado, incluso sin deuda), en cada fila y en la ficha del contrato finalizado (`#/propiedades/:id?tab=contrato&c=:cid`).
- Campos: concepto (`Luz`, `Gas`, `Agua`, `Municipal`, `Expensas`, `Daños`, `Otro`), período desde y opcional hasta (`aaaa-mm`), importe, moneda (propuesta del contrato) y detalle opcional (obligatorio para `"Otro"`). Si ya existe una boleta pendiente del mismo contrato, concepto y período, avisa antes de guardar y ofrece `"Guardar igual"`.
- `"Pagó"` pide fecha (hoy propuesta, no posterior a hoy) y nota opcional del comprobante, con `"Deshacer"` en el aviso y en el historial. `"Anular"` exige motivo; no se edita ni se borra.
- Las boletas pagadas y anuladas quedan en un historial plegado (`<details>`) con usuario y fecha/hora de Argentina (`fechaHoraArgentina`).

### C) Reclamo por WhatsApp
- Contratos vigentes: el mensaje queda idéntico.
- Contratos finalizados: un solo mensaje con alquileres y boletas separados, cada grupo con su detalle y total; si solo hay boletas, no menciona alquileres y pide abonarlas y enviar el comprobante.

### D) Base, reglas, copia de seguridad y frenos (`firestore.rules`, `app/src/services/datos.js`, `app/src/domain/copia.js`)
- Reglas nuevas solo para `boletasFinalizados/{id}`: lectura y creación por usuarios activos con firma y datos válidos en contratos finalizados existentes; marcar pagada, deshacer pago y anular con motivo y firma; campos base inmutables; una anulada no cambia más; nadie borra.
- Incluida en `leerTodo()` (copia `.json`) y en la hoja `"Boletas finalizados"` del Excel (`hojasCopia`, solo si hay boletas cargadas).
- Freno de borrado de contrato (`contratoConBoletas`): no permite borrar un contrato con boletas registradas.
- Estado de lectura `boletasListas` / `errorBoletas` (ignorando caché inicial): `"Sin leer"` muestra `Cargando…`, y ante error avisa con `"Reintentar"` y bloquea el reclamo para no reclamar con datos incompletos.
- Aclaración agregada a la regla 9 de `PROJECT_RULES.md`.

## Decisiones de textos y ubicación
- Colección: `boletasFinalizados`. Parámetro de pestaña en URL: `tab=vigentes` / `tab=finalizados`.
- Ficha del contrato finalizado: accesible desde Contratos → Finalizados, desde la propiedad y desde `"Ya se fueron"` mediante `?tab=contrato&c=<id>`.
- Textos de carga y error en el tono de la app (`Cargando…`, `No se pudieron leer las boletas de contratos finalizados: los datos pueden estar incompletos y no se puede reclamar.`, `Reintentar`).

## Pruebas
- Nuevas: `tests/domain/boletas-finalizados.test.js`, `tests/rules/boletas-finalizados.test.js` y `tests/e2e/flujo-boletas-finalizados.mjs` (sumada a `test:e2e`).
- **Prueba existente ajustada a propósito:** `app/tests/e2e/flujo-tanda2.mjs` (líneas de `"Salida 2"` en Deudores): al ser un contrato finalizado, ahora se consulta en `#/deudores?tab=finalizados` y muestra `Finalizó el …`.
