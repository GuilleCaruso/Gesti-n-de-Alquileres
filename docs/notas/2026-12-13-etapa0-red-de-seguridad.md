# Etapa 0 del rediseño, PR 1: red de seguridad

13/12/2026. Solo pruebas: `app/src` no cambia.

## Qué se agregó

- **Nada cortado a 1366×768** (`flujo-cortes.mjs`): 60 pantallas y ventanas, medidas por posición.
- **Referencia de impresión** (`flujo-impresion.mjs`): recibo, recibos del mes, planilla de control, liquidación, nota de aumento, resumen de caja y planilla de visita; HTML y captura por hoja, con dirección larga y N° de operación de 40 caracteres.
- **Cerrar una ventana con datos** (`flujo-cerrar-ventana.mjs`).
- **Renovación** (`flujo-renovacion.mjs`).
- **Lo que se calcula en pantallas** (`flujo-calculos.mjs` y `tests/domain/pantallas.test.js`).
- En GitHub Actions, si la suite falla, lo impreso queda para bajar como `capturas-de-impresion`.

## Fallas conocidas

- Cobranzas (los dos roles): la última columna y los botones Cobrar, Seguir cobrando, Recibo y Deshacer quedan fuera de la vista.
- Aumentos → Próximo mes: la última columna y "Actualizar".
- Contratos (los dos roles): el buscador queda aplastado.
- Ventanas ficha de persona, nueva y editar propiedad, nuevo y editar contrato: el botón principal queda debajo del borde.
- Transferir y Retirar honorarios: un campo se sale por el costado.
- Cerrar con Esc o con un clic afuera tira lo escrito.
- Renovación: los meses anteriores sin cobro toman el alquiler nuevo (ver pendientes, "Esperan a Guillermo").

## Decisiones que tomé

- "Visible sin desplazar" en las tablas es **de costado**: una lista larga siempre se desplaza hacia abajo. En las ventanas es en las dos direcciones.
- Una falla conocida que se arregla **pone la suite en rojo** hasta que se saque la marca (si solo avisara, el aviso se perdería en el registro).
- Las pruebas nuevas cargan sus datos directo en el emulador, con ids y fechas fijas: con ids al azar cambiaba el orden de lo impreso.
- La referencia de impresión bloquea las tipografías de Google, para que no dependa de la red. No detecta un cambio en esas tipografías.
- La impresión se compara byte a byte, sin librería de comparación de imágenes.
- De las pruebas de "lo que se calcula en pantallas", lo que vive dentro de la pantalla se mira desde el navegador; en el PR 2, al moverlo a `domain/`, suma sus pruebas de dominio.
- `saldoCobro` **no** da lo mismo que la cuenta de Cobranzas (en un mes pagado devuelve el total): quedó fijado en una prueba para no usarla como reemplazo.

## Límites

- Las capturas de referencia son de Linux; en Windows solo se compara el HTML (`SIN_CAPTURAS=1`).
