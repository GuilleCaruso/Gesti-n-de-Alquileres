# Las pruebas de punta a punta no dependen de las tipografías de Google

26/12/2026. Tipo CHICO: solo pruebas, la app no cambia. Sigue a [la prueba del panel de Carmencita](2026-12-26-prueba-carmencita-tipografias.md).

- Todas las pruebas abren el navegador con `app/tests/e2e/navegador.mjs`, que no llega a las tipografías de Google. Antes, si Google tardaba más de 30 segundos, la prueba fallaba y no se publicaba.
- La nota anterior decía que faltaban solo las que no usan `semilla.mjs`. Estaba mal: las que la usan también las esperaban, salvo la de impresión. Quedan corregidas todas.
- Reemplaza a `bloquearFuentes` de `semilla.mjs` y al bloqueo propio de la prueba de Carmencita.
- Excepción a propósito: `flujo-cortes` mide el tamaño de los textos con las tipografías reales y comprueba que hayan cargado. Sigue necesitando que Google responda. Quedó en pendientes (101).
- `flujo-entrada`, `flujo-inicio` y `flujo-tema` comprueban que no haya errores en la consola. Ahora ignoran solo el aviso de esas direcciones bloqueadas; cualquier otro error las hace fallar. No se cambió ninguna otra comprobación.

/ponytail-debt: sin pendientes en el código.
