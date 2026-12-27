# Inicio nuevo

27/12/2026. Tipo GRANDE: rediseño de la pantalla Inicio. No cambia cálculos, permisos, reglas, datos ni lo que se imprime, y no suma lecturas.

## Orden

- **Administrador:** avisos → 4 tarjetas → Atención inmediata y Arreglos → Servicios para pagar → Para confirmar → Caja y bancos y Cobrado por mes.
- **Empleado:** avisos → 4 tarjetas → Atención inmediata (sin montos) y Arreglos → Servicios para pagar → Contratos por terminar.
- Cada cosa aparece una sola vez. Se sacaron el saludo, el dibujo de la casa y Accesos rápidos.
- `vistaInicio` es una lista de bloques en orden. Un bloque nuevo (por ejemplo, comentarios) se agrega entre las tarjetas y lo primordial.

## Dónde quedó cada aviso

| Aviso de antes | Ahora |
| --- | --- |
| Contratos vencidos y por terminar | Aviso de arriba. Si hay vencidos, va primero y en rojo. El empleado además ve la lista abajo |
| Copia de seguridad (7 días o más, o nunca) | Aviso de arriba, solo administrador |
| Caja sin configurar | Aviso de arriba, solo administrador |
| Todavía no hay contratos cargados | Aviso de arriba |
| No se leyeron los cargos a inquilinos, con Reintentar | Aviso de arriba, a todo el ancho |
| No se leyeron arreglos, servicios, familia, liquidaciones, entradas o caja | Un solo aviso arriba, que nombra cada uno. Se suma la configuración de la caja, que antes no avisaba |
| No se leyeron los cobros | Reemplaza la pantalla, como antes |
| Liquidaciones emitidas sin pago | Para confirmar, con los mismos tres botones |
| Pedidos de pago para aprobar | Para confirmar, con su subtítulo |
| Entradas para confirmar | Para confirmar: una fila por entrada, con "Revisar" (antes, un conteo y un enlace) |
| Servicios para pagar | Su bloque, después de lo primordial |
| Arreglos urgentes | Arreglos, primeros (ya no en Atención inmediata) |
| Contratos por terminar en Atención inmediata | Solo el aviso de arriba |
| Pendiente de aprobar, por pagar a propietarios y honorarios | Caja y bancos |

## Decisiones

- "Nada urgente por hoy" sale solo si no hay deudores, arreglos urgentes ni contratos vencidos. Si no, dice "Nadie tiene alquileres vencidos".
- Colores por días: 30 o más rojo, 7 o más ámbar, menos gris.
- "Ver las N" queda en la dirección (`?liquidaciones=todas`): por eso no se pliega cuando llega un dato ni al volver con Atrás.
- Lo de abajo de lo primordial aparece junto, cuando ya se leyó todo; mientras tanto, "Cargando…".
- "2 meses o más" en lugar de "2 meses". El resumen de los alquileres usa el texto que ya tenía la app ("Se le pagan…").
- El gráfico conserva "por fecha de pago" y va de costado, desde el primer mes con cobros. El mes actual siempre está.
- Caja: 4 cuentas y "Y N cuentas más", que avisa si alguna tiene saldo negativo. "Resumen del mes" se reemplaza por "Ver detalle", que abre Caja y bancos.
- Ancho máximo 1240, como en la imagen.

## Límites

- La imagen muestra contratos en segundo lugar entre los avisos; si hay vencidos pasan al primero.
- En 1366x768 se ven las tarjetas y las primeras filas; con más de dos renglones de avisos (errores de lectura) bajan.

## Pruebas

- Nueva: `flujo-inicio-casos` (día cargado, tranquilo, cargando, sin conexión, errores y vacío; administrador y empleado; 1366x768 y 390 px; claro y oscuro).
- Dominio: `inicio`, `correcciones` y `contraste` (los colores nuevos, claro y oscuro). `deudoresSinMontos` se borró: la reemplaza `atencionInmediata` sin montos.
- Cambiadas: unas 30 pruebas e2e esperaban "Hola, …" para saber que Inicio cargó; ahora esperan el título (`#inicioTitulo`), que solo lee el lector de pantalla. `flujo-inicio` mira los bloques nuevos; conserva los controles de caja, de lecturas y de montos del empleado. `flujo-operacion`, `flujo-entrada`, `flujo-pendiente-pago`, `flujo-resumen` y `flujo-correcciones` miran el lugar nuevo de lo mismo.

## Arquitecto

Plan APROBADO. En el diff pidió dos arreglos: no decir "Nada urgente por hoy" si los arreglos no se pudieron leer, y decir "Todos cobrados" solo si de verdad están todos (un mes con deuda cerrada no cuenta como cobrado). Hechos.

## /ponytail-debt

Sin pendientes en el código.
