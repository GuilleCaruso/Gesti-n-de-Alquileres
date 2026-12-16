# «Hoy» siempre es el día de Argentina

Cambio de tipo PLATA/IMPRESIÓN/REGLAS (pendiente 9). No toca `firestore.rules` ni datos guardados; no se corrige ninguna fecha vieja.

## Qué cambia
- Módulo nuevo `app/src/domain/hoy.js`, sin importaciones (no puede haber circulares): una única cuenta del día argentino, con UTC-3 fijo, igual que `deHoy` en `firestore.rules`. Acepta `Date`, Timestamp de Firestore o milisegundos y devuelve `null` si todavía no hay hora (la del servidor no llegó) o no vale.
  - `diaArgentina(momento)` → `AAAA-MM-DD`; `hoyArgentina(ahora)`; `mesArgentina(momento)` → `AAAA-MM`.
  - `fechaHoraArgentina(momento)` → `31/12/2026 22:30` (mismo formato de antes: `toLocaleDateString` y `toLocaleTimeString` de `es-AR`, 24 h), `null` sin hora.
  - `nombreMesArgentina()` → `diciembre`.
- Usan ahora esa cuenta:
  - `hoyIso` (y `periodoActual`, que sale de ahí) en `ui/base.js`: siguen exportándose con el mismo nombre.
  - `deudaDesde` en `domain/consultas.js`: el mes de alta era el de la zona de la PC.
  - `ui/modulos/importar.js`: el nombre del mes de la opción «Calcular el próximo aumento…».
  - `fechaHora` de `carmencita.js` y `carmencita-ventas.js`: ahora se muestra en hora argentina.
  - `diaArgentina` de `domain/permisos.js` (se sacó la copia) y `diaDe` de `domain/caru.js` (sigue devolviendo `null` si la hora del servidor no llegó).
- No se tocó: `fdate` ni los cálculos que parten de una fecha `AAAA-MM-DD` ya escrita (recibo, días hasta, vencimientos), que no dependen de «hoy».
- En una PC con zona Buenos Aires no cambia ningún resultado (Argentina no tiene horario de verano): las referencias de impresión (HTML) quedan idénticas.

## Decisiones
- Nombre y lugar: `domain/hoy.js` (lógica pura, regla 25).
- `deudaDesde` conserva que solo mira `creadoEn` si es un Timestamp (con `toDate`); si no, cae al mes de `hoyIso`, como antes.
- `CLAUDE.md` suma la línea: para saber qué día es hoy se usa esa función.

## Límite
Si la computadora tiene mal la **hora** (no la zona), «hoy» sigue saliendo mal: la cuenta parte del reloj de la PC. Solo se eliminó la dependencia de la zona.

La prueba que vigila «una sola cuenta de hoy» detecta los `getX()` locales, pero no `new Date().toISOString().slice(0, 10)` (día UTC, que se adelanta desde las 21:00 de Argentina) ni `toLocaleDateString()` sin `timeZone` sobre «ahora». Hoy no existe ninguno; hay que evitarlos.

## Pruebas
- Nueva `tests/domain/hoy.test.js`: el día y el mes a las 20:59, 21:00, 23:59 y 00:00 de Argentina, fin de mes, fin de año y 29/02, con la zona del proceso en Buenos Aires, Madrid y UTC (se restaura al terminar); `deudaDesde` con un contrato creado el 31/12 a las 22:30 de Argentina; la fecha y hora mostradas; y una prueba que falla si en `app/src` aparece `getFullYear`, `getMonth`, `getDate`, `getDay`, `getHours` o `getMinutes` locales.
- Nueva e2e `tests/e2e/flujo-hoy-argentina.mjs` (sumada a `test:e2e`): navegador en Europe/Madrid con el reloj en 31/12/2026 22:30 de Argentina; «Registrar cobro» propone 31/12/2026 y Cobranzas abre en diciembre de 2026.
- Con el código anterior fallaban: `deudaDesde` en Madrid y UTC, la prueba de «no hay otra cuenta de hoy» y las dos comprobaciones de la e2e. Ninguna prueba existente se modificó.
