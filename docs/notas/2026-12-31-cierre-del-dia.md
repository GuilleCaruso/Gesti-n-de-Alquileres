# Cierre del día: resumen impreso y hoja por carpeta (31/12/2026)

Pedido de Mariano: la oficina pasa del papel a la app. Se trabaja solo en la app y lo impreso es la copia.
Segunda parte de [los tickets](2026-12-31-tickets.md).

## Qué hace
- **"Imprimir resumen del día"**, en Tickets y en Inicio. Propone hoy. Imprime lo que entró y salió por cuenta, los tickets agrupados por
  carpeta y el lugar para "Revisado por" y firma. Al administrador le suma "Efectivo que tiene que haber".
- Después pregunta **"¿Imprimir hoja por carpeta?"** con las que cambiaron desde su última hoja, y las imprime por número.
- **"¿Salieron bien las hojas?"**: solo con "Sí" quedan al día. Con "No", o si se cierra la ventana, siguen pendientes.
- **"Imprimir hoja"** en la ficha del contrato, para una sola.

## Cómo está hecho
- `domain/resumen-dia.js` y `domain/hoja-carpeta.js` calculan; `domain/paginas.js` reparte en hojas; `ui/paginar.js` mide cada fila con la letra
  con la que se imprime y corta entre filas (por eso puede decir "2 de 3"); `ui/modulos/hojas.js` son las ventanas.
- Colección nueva `hojasImpresas/{contrato}`: hasta qué ticket tiene la hoja de esa carpeta, cuándo y quién. `piso-admin` y `piso-empleado` dicen
  desde cuándo leer la próxima vez, para no leer todos los tickets cada día. Regla nueva, sin tocar las demás.
- Todo se lee antes de mostrar el botón, porque el navegador puede frenar una impresión que no sale en el mismo clic.

## Decisiones
- **Deshecho en los totales:** se resta. Un cobro cargado y deshecho el mismo día no entró; si era de otro día, queda en menos.
- **Los totales son de lo cargado ese día**, no de la fecha del pago, y lo aclaran. Un saldo inicial no cuenta como plata que entró.
- **"Debe"** de un contrato finalizado suma aparte las boletas y otras deudas anotadas, igual que "Ya se fueron" en Deudores.
- **El efectivo** suma todas las cuentas de efectivo activas (caja chica + caja grande), una cuenta por moneda. Es el saldo al imprimir, aunque se
  elija otro día, porque lo que se cuenta es la plata de ese momento.
- **La hoja no detalla nada reservado**, la imprima quien la imprima: la carpeta la abre cualquiera de la oficina. Lo aclara al pie. Los meses sí
  dicen lo cobrado, igual que Cobranzas. Un movimiento reservado hace que el administrador tenga que reimprimir esa carpeta.
- **Imprimir un recibo o abrir WhatsApp** figura en la hoja, pero no obliga a imprimirla otra vez.
- **"NUEVO"** compara con la última hoja; en la primera no hay nada marcado, porque todo lo es.
- **La marca de impresa no deja ticket** (está en las exceptuadas): no cambia ningún dato, y un ticket en esa carpeta obligaría a imprimirla otra vez.
- **Año nuevo:** la primera impresión ofrece la hoja final del anterior, ya marcada; si se la saca, no se vuelve a ofrecer.
- Lo de un contrato borrado va en el resumen, no en una hoja: no hay carpeta que armar.
- Un ticket muy largo se corta a 600 letras y dice en qué ticket sigue.

- Índice nuevo `contratos` + `soloAdmin` + `en`: es la consulta de la hoja cuando la imprime un empleado. Quizás la base la resolvía combinando los que había,
  pero el emulador no lo prueba.

## Límites conocidos
- La app no sabe si la impresora imprimió: por eso pregunta (pendiente 117).
- La primera vez que se imprimen hojas entran todas las carpetas con algún ticket. Cada carpeta lee sus tickets del año (pendiente 118).

- Si algo que ve toda la oficina se deshizo con un movimiento reservado, la hoja que imprime el administrador lo muestra deshecho y la del empleado no.

## Pruebas
Nuevas: `cierre-dia` (dominio), `hojas` (reglas) y `flujo-cierre-dia` (e2e: ejemplo E, impresión cancelada, día sin tickets, sin conexión, 60 carpetas,
una de varias hojas, año nuevo y celular). `flujo-impresion` suma dos referencias, `resumen-del-dia` y `hoja-por-carpeta`; las que ya estaban no cambian.
Cambiada: `flujo-inicio-casos` anotaba la altura de la pantalla antes de hacer clic; con el botón nuevo, el enlace quedaba tapado por la barra de
arriba y la prueba se corría sola antes de tocarlo. Ahora la anota al hacer clic. La app volvía bien.
