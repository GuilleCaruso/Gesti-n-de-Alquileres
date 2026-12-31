// Reparte en hojas lo que se imprime, con lo que mide cada parte (lo mide ui/paginar.js).
// `bloques`: [{ fijo, filas: [alto] }]; `fijo` es el título con el encabezado de su tabla, que se repite si el bloque sigue
// en otra hoja. Devuelve una lista por hoja: [{ bloque, desde, hasta }].
export function repartir(bloques, alto) {
  const hojas = [[]];
  let usado = 0;
  const nueva = () => { hojas.push([]); usado = 0; };
  bloques.forEach(({ fijo, filas = [] }, bloque) => {
    let i = 0;
    do {
      // un título no queda solo al pie de la hoja
      if (usado && usado + fijo + (filas[i] || 0) > alto) nueva();
      const desde = i;
      usado += fijo;
      while (i < filas.length && (i === desde || usado + filas[i] <= alto)) usado += filas[i++];
      hojas.at(-1).push({ bloque, desde, hasta: i });
      if (i < filas.length) nueva();
    } while (i < filas.length);
  });
  return hojas;
}
