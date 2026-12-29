# Página /resumen, de solo lectura

29/12/2026. Tipo GRANDE. Mariano autorizó en el pedido el agregado a `firestore.rules`, el merge y la publicación.

## Qué es

Una página aparte, `/resumen/`, para ver en el teléfono cómo viene el negocio sin usar la app: cobrados del mes, honorarios, quién debe, arreglos urgentes, contratos por terminar, propiedades y lo cobrado por mes. No tiene botones que cambien nada. La app de la oficina queda igual.

## Cómo

- `app/resumen/index.html`: segunda página del sitio. `domain/pagina-resumen.js` arma los números, `services/pagina-resumen.js` lee, `ui/pagina-resumen.js` dibuja.
- Los números salen de las mismas funciones que Inicio (`cobrosDelMes`, `resumenCobros`, `deudas`, `resumenAbiertos`, `contratosPorTerminar`, `honorariosDelMes`, `cobradoPorMes`). No se cambió ningún cálculo.
- Reglas: colección `lectores/{uid}` con `activo: true`, que se carga a mano en la consola de Firebase. Solo se agregaron permisos de lectura, en líneas nuevas; ninguna línea existente cambió.
- Un índice nuevo en `firestore.indexes.json`, para leer los movimientos solo desde el mes anterior.

## Qué puede leer esa persona

Personas, propiedades, contratos, cobros y arreglos; los gastos cargados a un inquilino; y los movimientos de cobros, honorarios de la firma y ajuste de honorarios que no son de cuentas solo del administrador. Nada más, y no escribe en ninguna colección.

**Alcance real:** Firestore no oculta campos. La página no muestra DNI, teléfonos ni cuánto le toca a cada propietario, pero con conocimientos técnicos y esa contraseña se podrían leer. No hay forma de evitarlo sin duplicar datos (regla 8).

## Qué se puede romper (graphify affected)

`honorariosDelMes`, `cobradoPorMes`, `cobrosDelMes` y `deudas` las usan Inicio, Cobranzas, Deudores, Propietarios y otras: no se tocaron, solo se llaman desde un lugar más.

## Decisiones

- **La frase del mes:** hasta el día 10, "recién empieza"; después, 95% o más "viene muy bien", desde 85% "viene bien", menos "viene atrasado".
- **Honorarios del mes anterior:** se muestran solo si cada cobro de ese mes tiene su movimiento a la vista. Si hubo cobros de antes de configurar la caja, o en una cuenta solo del administrador, no se muestra. El mes actual tampoco, si falta un movimiento: mejor nada que un número distinto del de Inicio.
- **"Inquilinos que deben"** cuenta contratos, como Inicio.
- **Desocupadas:** las que no tienen contrato activo, también las reservadas y en mantenimiento. No las dadas de baja.
- **Entraron y se fueron:** contratos que empezaron y que se finalizaron este mes. Un contrato nuevo del mismo inquilino en la misma propiedad no cuenta, ni uno dado de baja antes de empezar.
- **Lecturas:** cada búsqueda completa lee todas las personas, propiedades y contratos, un año de cobros (contratos x 12), los arreglos abiertos y los cargos a inquilinos, y dos meses de movimientos. Con unos 200 contratos y un año cargado son cerca de 4.000 (cuenta hecha a mano). El cupo diario se comparte con la oficina, así que lo leído hace menos de media hora se muestra con su hora y no se vuelve a leer.
- **Sin internet:** queda en el teléfono el último resumen ya calculado (no los documentos). Se borra al cerrar sesión, al entrar otra persona o al perder el permiso.
- **Service worker:** solo para `/resumen/`, para que el ícono abra sin internet. La app de la oficina sigue sin uno (nota del 14/12) y la prueba que lo exige no cambió.
- **Tema:** sigue el del teléfono, claro u oscuro. El ícono es el mismo de la app, con el nombre "Resumen".
- `lectores` no entra en la copia de seguridad: ni el administrador la puede leer desde la app. Si se perdiera, se vuelve a cargar a mano.

## Pruebas

- Reglas (`lectores.test.js`): recorre todas las colecciones que nombran las reglas. Lee solo lo indicado, no escribe en ninguna, y sin alta no lee nada.
- Dominio (`pagina-resumen.test.js`).
- E2E (`flujo-pagina-resumen.mjs`), con la página compilada, a 390 px: los números contra los de Inicio del administrador, letra y tamaño para tocar en 360, 390 y 430 px y con la letra al doble, tema oscuro, sin internet, cerrar sesión, sin alta y alta retirada.
- Ninguna prueba vieja cambió.

## Límites

- `finalizadoEl` es el día en que se tocó "Finalizar contrato", no el de la entrega de llaves.
- El índice nuevo tarda unos minutos en armarse después de publicar. Hasta entonces la página avisa que no pudo traer los datos.
- Si cambia la forma del resumen que se guarda en el teléfono, hay que cambiar también `CLAVE` en `ui/pagina-resumen.js`: lo viejo guardado podría trabar la página.
- Si se cierra sesión y entra otra persona con una lectura en curso, la segunda puede quedar en "Buscando los datos…" hasta volver a abrir la página.
- Con señal muy mala, pero no cortada, la página puede tardar en abrir: primero intenta por internet y después usa la copia.
- No se probó en un teléfono real (pendiente 110).

## /ponytail-debt

Sin pendientes en el código (0 marcas).
