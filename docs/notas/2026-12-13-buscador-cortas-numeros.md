# Buscadores: palabras cortas y números (13/12/2026)

Cierra los pendientes de la letra suelta y del DNI sin puntos, anotados en [la nota anterior](2026-12-13-buscador-separadores.md). Todo está en `app/src/domain/busqueda.js`, así que vale en todos los buscadores.

## Decisiones
- Una palabra de 1 o 2 caracteres coincide solo con el comienzo de una palabra del texto. Desde 3, con cualquier parte, como antes. Los selectores siguen buscando todo por comienzo de palabra.
- Los puntos y espacios dentro de un número no importan, ni en lo guardado ni en lo escrito: "30123456", "30.123.456" y "30 123 456" son lo mismo. Se comparan dos lecturas (tal cual y con los números pegados) y alcanza con una, así "640 2" sigue encontrando "640, 2".
- Los números de campos distintos no se pegan (DNI con teléfono).
- También se pega el guion entre números: el selector de persona tenía su propia lógica para encontrar un CUIT escrito sin guiones, y se borró.
- ° y º separan palabras, para que "3 b" siga encontrando "3°B".
- Un número también vale sin sus ceros de adelante: "7" sigue encontrando la carpeta "0007".
- Cobranzas ahora busca también por el DNI del inquilino y del propietario. Deudores, Contratos y Propiedades no buscan por DNI.

## Cambia a la vista
- Con 1 o 2 letras ya no se encuentra el medio de una palabra: "il" no encuentra "Lilas".
- Con 1 o 2 cifras pasa lo mismo: "72" encuentra la carpeta 721 y ya no la 172.
- "07" ya no encuentra la carpeta "0007" ("7" sí; "007" en el buscador global y en las listas, pero no en los selectores).

## Límite conocido
- "PB A" no muestra la "PB B", salvo que otra palabra del mismo registro empiece con "a" (una propietaria "Ana", una localidad "Adrogué"; en el buscador global también el ID interno de la base).

## Pruebas
- Nuevas en `app/tests/domain/busqueda.test.js`.
- `app/tests/e2e/flujo-tema.mjs`: el buscador global con el DNI sin puntos y con espacios.
- No se cambió ninguna prueba existente.
