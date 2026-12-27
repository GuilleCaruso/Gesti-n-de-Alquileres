// El historial del navegador: Atrás cierra lo que está abierto encima antes de cambiar de pantalla, los botones "Volver a…"
// saben de dónde se vino, y al volver la pantalla queda donde estaba.
// Cada entrada guarda en su `state`: { n: su lugar, capa: cuántas capas hay abiertas en ella, desde y pasos: ver domain/rutas.js }.
// Una capa (ventana, panel) tiene UNA entrada propia, con la dirección de la pantalla que tapa.
import { origenAlIr } from '../domain/rutas.js';

const CLAVE = 'caruso.posiciones';
const capas = []; // de abajo hacia arriba: { orden, abierta(), cerrar(cambiaPantalla), preguntar(seguir) si tiene datos sin guardar }
let actual = null; // la entrada en la que se está: { n, capa, desde, pasos, hash }
let viaje = null; // un history.go() pedido por la app que todavía no llegó: { n, hash (la que queda), despues }
let cerrandoTodo = false;
let posiciones = {};
let reponer = null; // { y, hasta }: a dónde hay que volver cuando la pantalla tenga alto suficiente
let app = { pantalla() {}, frenar: () => null };

export function registrarCapa(capa) {
  const i = capas.findIndex((c) => c.orden === capa.orden);
  if (i >= 0) capas[i] = capa; else capas.push(capa);
  capas.sort((a, b) => a.orden - b.orden);
}
const abiertas = () => capas.filter((c) => c.abierta());
const cerrar = (lista, cambiaPantalla) => {
  cerrandoTodo = true;
  try { lista.reverse().forEach((c) => c.cerrar(cambiaPantalla)); } finally { cerrandoTodo = false; }
};

const direccion = () => location.hash || '#/inicio';
const estado = ({ n, capa, desde, pasos }) => ({ n, capa, desde, pasos });
const leer = () => (Number.isInteger(history.state?.n) ? { capa: 0, desde: null, pasos: 0, ...history.state, hash: direccion() } : null);

// Lo que se navega adentro de la página web (ui/pagina-web.js) deja entradas propias en el historial, y history.go() las
// cuenta: la app va a su entrada por nombre, si el navegador lo permite.
function saltar(delta) {
  const nav = window.navigation;
  const destino = nav?.entries && nav.entries()[(nav.currentEntry?.index ?? -1) + delta];
  if (!destino || !nav.traverseTo) { history.go(delta); return; }
  const r = nav.traverseTo(destino.key);
  // si el usuario tocó Atrás en el medio, el navegador lo cancela: de eso se ocupa alMoverse
  [r.committed, r.finished].forEach((p) => p.catch((e) => { if (e.name !== 'AbortError') console.error(e); }));
}
// El cambio llega después: hasta entonces, lo que se pida espera.
function viajar(delta, n, hash, despues) {
  const este = { n, hash, despues };
  viaje = este;
  saltar(delta);
  // si no llegó a destino (el usuario tocó Atrás en el medio), se sigue desde donde se esté
  setTimeout(() => { if (viaje === este) { viaje = null; alMoverse(); } }, 1500);
}
const alLlegar = (f) => { const antes = viaje.despues; viaje.despues = () => { antes?.(); f(); }; };

// La de la pantalla dibujada. No es siempre la del navegador: mientras se vuelve de un Atrás para preguntar, esa es otra.
export const direccionActual = () => actual?.hash || direccion();

// Cambia la dirección de la pantalla en la que se está (filtros, pestañas, mes) sin sumar un paso.
export function cambiarDireccion(hash) {
  actual.hash = hash;
  if (viaje) { viaje.hash = hash; return; }
  history.replaceState(estado(actual), '', hash);
}

// Deja en el historial tantas entradas como capas abiertas. Sacar espera un instante: así, reemplazar una ventana por otra
// (o guardar y pasar a otra pantalla) usa la misma entrada.
export function ajustar() {
  if (!actual || viaje || cerrandoTodo) return;
  const faltan = abiertas().length - actual.capa;
  for (let i = 0; i < faltan; i++) {
    actual = { ...actual, n: actual.n + 1, capa: actual.capa + 1 };
    history.pushState(estado(actual), '', actual.hash);
  }
  if (faltan < 0) {
    setTimeout(() => {
      const sobran = actual.capa - abiertas().length;
      if (!viaje && sobran > 0) viajar(-sobran, actual.n - sobran, actual.hash);
    }, 0);
  }
}

const lugar = (e) => e.n - e.capa;
const guardarPosicion = () => { posiciones[lugar(actual)] = window.scrollY; };

function cambioPantalla(y) {
  cerrar(abiertas(), true);
  reponer = null;
  app.pantalla(true);
  if (y) { reponer = { y, hasta: performance.now() + 10000 }; reponerPosicion(); }
}
// Se llama después de cada dibujo: los datos pueden llegar más tarde que la pantalla.
export function reponerPosicion() {
  if (!reponer) return;
  window.scrollTo(0, reponer.y);
  if (Math.abs(window.scrollY - reponer.y) < 2 || performance.now() > reponer.hasta) reponer = null;
}

// Vuelve a dibujar la pantalla en la que se está (la importación, al elegir un archivo o una columna).
export const redibujar = () => app.pantalla();

// Lo que hay que preguntar antes de cerrar `tapadas` y, si cambia la pantalla, de irse a `hash`. Cada una mira al
// momento de preguntar: mientras tanto pudo terminar de guardarse.
const preguntasDe = (tapadas, hash) => [
  ...[...tapadas].reverse().filter((c) => c.preguntar?.()).slice(0, 1).map((c) => (seguir) => { const p = c.preguntar(); if (p) p(seguir); else seguir(); }),
  hash && app.frenar(hash),
].filter(Boolean);
const preguntar = (preguntas, seguir) => preguntas.reduceRight((sigue, p) => () => p(sigue), seguir)();

// Ir a otra pantalla. Si hay algo sin guardar, pregunta primero.
export function navegar(destino) {
  const hash = destino.startsWith('#') ? destino : '#' + destino;
  if (viaje) { alLlegar(() => navegar(hash)); return; }
  preguntar(preguntasDe(abiertas(), hash !== actual.hash && hash), () => irA(hash));
}
// Lo que esté abierto se cierra y su entrada pasa a ser la de la pantalla nueva.
function irA(hash) {
  if (viaje) { alLlegar(() => irA(hash)); return; }
  if (actual.capa > 1) { cerrar(abiertas(), true); viajar(1 - actual.capa, actual.n - actual.capa + 1, actual.hash, () => irA(hash)); return; }
  if (hash === actual.hash) { cerrar(abiertas(), false); ajustar(); return; }
  guardarPosicion();
  const tapando = actual.capa > 0;
  actual = { n: tapando ? actual.n : actual.n + 1, capa: 0, ...origenAlIr(actual, hash), hash };
  history[tapando ? 'replaceState' : 'pushState'](estado(actual), '', hash);
  cambioPantalla();
}

// De dónde se vino a esta pantalla: su dirección, o null si se entró directo.
export const deDonde = () => actual?.desde || null;
export function volverA(lista) {
  if (viaje) alLlegar(() => volverA(lista));
  else if (actual.desde) saltar(-actual.pasos - actual.capa);
  else navegar(lista);
}

// Atrás, Adelante o una dirección escrita a mano. El navegador ya se movió: si hay algo que preguntar se vuelve a la
// entrada de antes, y recién con el sí se hace el cambio.
function alMoverse() {
  let llegada = leer();
  if (viaje) {
    // se escribió una dirección mientras tanto: primero se termina de llegar, y después se va
    if (!llegada) { viaje.desvio = direccion(); return; }
    if (llegada.n !== viaje.n) {
      if (viaje.desvio && !viaje.corregido) { viaje.corregido = true; history.go(viaje.n - llegada.n); }
      return;
    }
    const { hash, despues, desvio } = viaje;
    viaje = null;
    actual = { ...llegada, hash };
    history.replaceState(estado(actual), '', hash);
    despues?.();
    ajustar();
    if (desvio) navegar(desvio);
    return;
  }
  if (llegada?.n === actual.n) return;
  if (!llegada) {
    // una dirección escrita a mano: es una entrada nueva, encima de lo que esté abierto
    const origen = origenAlIr(actual, direccion());
    llegada = { n: actual.n + 1, capa: 0, desde: origen.desde, pasos: origen.desde ? origen.pasos + actual.capa : 0, hash: direccion() };
    history.replaceState(estado(llegada), '', llegada.hash);
  }
  const delta = llegada.n - actual.n;
  const cambia = lugar(llegada) !== lugar(actual);
  const preguntas = preguntasDe(abiertas().slice(cambia ? 0 : llegada.capa), cambia && llegada.hash);
  if (!preguntas.length) { mover(llegada, cambia); return; }
  const seguir = () => {
    const antes = actual;
    viajar(delta, llegada.n, llegada.hash, () => { const { ...destino } = actual; actual = antes; mover(destino, cambia); });
  };
  viajar(-delta, actual.n, actual.hash, () => preguntar(preguntas, seguir));
}
function mover(llegada, cambia) {
  if (cambia) guardarPosicion();
  actual = llegada;
  if (cambia) cambioPantalla(posiciones[lugar(llegada)]);
  else cerrar(abiertas().slice(llegada.capa), false);
  ajustar(); // Adelante hacia una ventana que ya se cerró: se sale de esa entrada
}

// `pantalla(cambia)` dibuja la de la dirección actual; `cambia`: no es la misma vuelta a dibujar. `frenar(hash)` devuelve la función que pregunta, si hay algo sin guardar.
export function iniciarHistorial(opciones) {
  app = opciones;
  viaje = null;
  try { posiciones = JSON.parse(sessionStorage.getItem(CLAVE)) || {}; } catch { posiciones = {}; }
  history.scrollRestoration = 'manual';
  actual = leer() || { n: 0, capa: 0, desde: null, pasos: 0, hash: direccion() };
  history.replaceState(estado(actual), '');
  const y = posiciones[lugar(actual)];
  reponer = y ? { y, hasta: performance.now() + 10000 } : null;
  window.onhashchange = alMoverse;
  window.onpopstate = alMoverse;
  window.onpagehide = () => {
    guardarPosicion();
    try { sessionStorage.setItem(CLAVE, JSON.stringify(posiciones)); } catch { /* sin almacenamiento: al recargar, arriba */ }
  };
  // si el usuario ya se movió, no se le mueve la pantalla
  ['wheel', 'touchmove', 'keydown', 'mousedown'].forEach((e) => { window['on' + e] = () => { reponer = null; }; });
  ajustar(); // se recargó con una ventana abierta: su entrada sobra
}
