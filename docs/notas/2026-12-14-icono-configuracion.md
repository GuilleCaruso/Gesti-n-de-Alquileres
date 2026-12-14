# Íconos deformados: engranaje de Sistema, llave de Arreglos y llama

El engranaje de "Sistema" (barra de arriba) tenía comandos mal copiados en su trazo y los dientes salían torcidos. Solo cambia el dibujo: `app/src/ui/icons.js`. No cambia ninguna función ni nada que se imprima.

## Decisiones

- `configuracion`: el "settings" de Feather (licencia MIT), tal cual lo pasó Mariano. Los bordes no se cortan, así que el `viewBox` queda en `0 0 24 24`.
- Se revisaron todos los íconos renderizados. Dos más salían mal:
  - `arreglos` (está en el menú de la barra y en Arreglos cuando no hay nada que mostrar): la punta de la llave cerraba con un escalón suelto. Ahora es el "tool" de Feather.
  - `flame` (hoy no lo usa ninguna pantalla): no parecía una llama. Feather no tiene ese ícono; se usa el "flame" de Lucide (fork de Feather, licencia ISC).
- El resto queda igual.
