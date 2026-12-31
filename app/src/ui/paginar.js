// Arma las hojas A4 de algo largo: mide cada fila con la misma letra con la que se imprime y corta entre filas, para poder
// poner "2 de 3" en cada una.
import { repartir } from '../domain/paginas.js';

// A4 con márgenes de 12 mm son 186 x 273 mm (1.031 px). Se usa menos, por las diferencias entre impresoras.
const ALTO = 990;

// `cabeza(n, total)`: el encabezado de cada hoja. `bloques`: [{ titulo, columnas, filas }] (una tabla) o [{ html }] (no se corta).
export function paginar(cabeza, bloques) {
  const armar = ({ html, titulo, columnas, filas }, desde = 0, hasta = filas?.length) => `<section class="hc-bloque">${html || `<h3>${titulo}${desde ? ' (sigue)' : ''}</h3>
    <table><thead><tr>${columnas}</tr></thead><tbody>${filas.slice(desde, hasta).join('')}</tbody></table>`}</section>`;
  const banco = document.createElement('div');
  banco.className = 'doc hc-banco';
  banco.innerHTML = `<section class="hc-bloque">${cabeza(1, 9)}</section>${bloques.map((b) => armar(b)).join('')}`;
  document.body.append(banco);
  const alto = (el) => el.getBoundingClientRect().height;
  const [primera, ...resto] = banco.children;
  const deCabeza = alto(primera);
  const medidas = resto.map((el, i) => {
    const filas = bloques[i].html ? [] : [...el.querySelectorAll('tbody tr')].map(alto);
    return { fijo: alto(el) - filas.reduce((s, n) => s + n, 0), filas };
  });
  banco.remove();
  const hojas = repartir(medidas, ALTO - deCabeza);
  return hojas.map((partes, i) => cabeza(i + 1, hojas.length) + partes.map((p) => armar(bloques[p.bloque], p.desde, p.hasta)).join(''));
}
