// Cómo parten y comparan el texto todos los buscadores: lo escrito y lo guardado, con la misma función.
// Sin mayúsculas ni acentos; espacios, comas, puntos, guiones y barras separan palabras.
export const palabras = (...partes) => partes.join(' ')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .split(/[\s,./-]+/).filter(Boolean);

// Buscador global y listas: cada palabra escrita tiene que estar en alguna parte del texto.
export const coincide = (consulta, ...partes) => {
  const texto = palabras(...partes).join(' ');
  return palabras(consulta).every((w) => texto.includes(w));
};

// Selectores de propiedad y de persona ("por descarte"): cada palabra escrita tiene que ser el comienzo de una buscable.
export const coincidePorComienzo = (buscables, consulta) => palabras(consulta).every((w) => buscables.some((x) => x.startsWith(w)));
