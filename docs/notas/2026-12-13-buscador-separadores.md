# Buscadores: comas, puntos, guiones, barras y acentos (13/12/2026)

## Qué pasaba
El selector de propiedad (Nuevo gasto, Nuevo arreglo, Editar arreglo) decía "Ninguna propiedad coincide" al escribir una dirección con coma, como "Las Lilas 640, PB A": lo guardado se partía por espacios y comas, y lo escrito solo por espacios. Había además otras dos formas de buscar: el buscador global (por partes, sin quitar acentos) y las listas (la frase entera tal cual).

## Decisiones
- Una sola función parte y normaliza el texto, en `app/src/domain/busqueda.js`, para lo guardado y lo escrito: sin mayúsculas ni acentos; espacios, comas, puntos, guiones y barras separan.
- La usan el selector de propiedad y de persona, el buscador global y los de Cobranzas, Deudores, Contratos, Propiedades, Personas y Propietarios.
- Los selectores siguen buscando por comienzo de palabra. El global y las listas, por cualquier parte del texto.
- Cambio a propósito: las listas ya no buscan la frase entera sino todas las palabras, en cualquier orden. Encuentran lo de antes y algo más.
- Si solo se escriben signos (por ejemplo ","), las listas muestran todo y el buscador global no muestra resultados.
- No cambian el N° exacto de los enlaces (`n=`), la comparación de direcciones de las fichas de Ventas ni la del importador: no son buscadores.

## Límites conocidos
- En el global y en las listas, una letra suelta ("A" de "PB A") coincide en cualquier parte: también puede aparecer la "PB B". En el global ya pasaba.
- Un DNI cargado con puntos no se encuentra escribiéndolo sin puntos en el global ni en las listas (sí en los selectores de persona). Ya pasaba.

## Pruebas
- Nuevas: `app/tests/domain/busqueda.test.js`.
- `app/tests/e2e/flujo-arreglos.mjs`: un paso más, buscar "PASAJE TRES,300" en el selector de propiedad.
- No se cambió ninguna prueba existente.
