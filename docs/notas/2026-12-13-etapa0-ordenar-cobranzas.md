# Etapa 0 del rediseño, PR 2: ordenar Cobranzas

13/12/2026. No cambia cómo se ve ni cómo funciona la app.

## Dónde quedó cada cosa

| Archivo | Qué tiene |
|---|---|
| `ui/modulos/cobranzas.js` | la pantalla, el historial de la ficha y las acciones |
| `ui/modulos/cobro-modal.js` | la ventana "Registrar cobro" |
| `ui/modulos/recibo.js` | lo impreso: recibo, recibos del mes y planilla de control |
| `services/cobros.js` | guardar, deshacer y restaurar un cobro |
| `domain/cobranzas.js` | las cuentas: totales del mes, ventana de cobro, validaciones de monto, saldo del recibo y totales de deuda |
| `domain/formato.js` | `exacto` (antes en `caja-operaciones.js`) |

`soyAdmin` (en `base.js`) se reemplazó por `permisos.esAdmin(perfilEnUso())`.

## Decisiones que tomé

- `services/` no importa nada de la pantalla: `crearCobros` recibe `aviso` e `intentar`.
- La ventana de cobro sigue manejando el botón y el formulario; el servicio solo recibe el pago armado.
- No se usa `saldoCobro`: en un mes pagado devuelve el total, no cero.
- Inicio y Deudores usan las mismas funciones que Cobranzas para "falta cobrar" y los totales de deuda.
- No se unificó `hoyIso` con la hora de Argentina ni se tocó el formato de fechas o negativos.

## Pruebas

- Nueva: `tests/domain/cobranzas.test.js`. Ninguna prueba anterior cambió y las referencias de impresión son las mismas.

## Límite que quedó a la vista

Para el empleado, con texto en el buscador de Cobranzas, las tarjetas mezclan cantidades filtradas y sin filtrar (ver `docs/pendientes.md`). Es así desde antes; no se tocó.
