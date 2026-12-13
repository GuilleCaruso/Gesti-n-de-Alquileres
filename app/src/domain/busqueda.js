// Cómo parten y comparan el texto todos los buscadores: lo escrito y lo guardado, con la misma función.
// Sin mayúsculas ni acentos; espacios, comas, puntos, guiones, barras, ° y º separan palabras.
const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const partir = (s) => s.split(/[\s,./°º-]+/).filter(Boolean);

// Dos lecturas, y alcanza con una: tal cual, o con los números pegados ("30.123.456" y "30 123 456" son 30123456;
// el guion también, por los CUIT). Cada campo se lee por separado: no se pegan los números de campos distintos.
const LECTURAS = [(s) => s, (s) => s.replace(/(\d)[\s.-]+(?=\d)/g, '$1')];
const leer = (lectura, partes) => partes.flatMap((p) => partir(lectura(sinAcentos(p))));

export const palabras = (...partes) => leer(LECTURAS[0], partes);

// Un número también vale sin sus ceros de adelante: "7" encuentra la carpeta "0007".
const conSinCeros = (x, w, vale) => vale(x, w) || (/^\d+$/.test(w) && vale(x.replace(/^0+(?=\d)/, ''), w));

const alComienzo = (x, w) => x.startsWith(w);
// 1 o 2 letras: solo el comienzo de una palabra ("A" de "PB A" no es la "a" de "Lilas"). Desde 3, cualquier parte.
const enParte = (x, w) => (w.length < 3 ? x.startsWith(w) : x.includes(w));

const todas = (consulta, partes, vale) => LECTURAS.some((lectura) => {
  const texto = leer(lectura, partes);
  return leer(lectura, [consulta]).every((w) => texto.some((x) => conSinCeros(x, w, vale)));
});

// Buscador global y listas.
export const coincide = (consulta, ...partes) => todas(consulta, partes, enParte);

// Selectores de propiedad y de persona ("por descarte"): cada palabra escrita tiene que ser el comienzo de una del texto.
export const coincidePorComienzo = (partes, consulta) => todas(consulta, partes, alComienzo);
