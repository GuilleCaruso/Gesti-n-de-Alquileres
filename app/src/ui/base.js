// Piezas comunes de pantalla: ventanas emergentes, avisos con "Deshacer", impresión y links de WhatsApp.
import { esc, fdate } from '../domain/formato.js';
import { hoyArgentina } from '../domain/hoy.js';
import { normalizarCelular } from '../domain/recibo-whatsapp.js';
import { mensajeAlGuardar } from '../domain/errores.js';
import { icon } from './icons.js';
import { prepararCampos } from './campos.js';

export const INMOBILIARIA = { nombre: 'Caruso Propiedades', localidad: 'Paso del Rey, Moreno', telefono: '11 3449-8819', email: 'info@carusopropiedades.com' };
export const LOGO = '/logo-caruso.png';

// "Hoy" es el día de Argentina, no el de la hora local de la PC (domain/hoy.js).
export const hoyIso = () => hoyArgentina();
export const periodoActual = () => hoyIso().slice(0, 7);

// Usuario que está usando la app (lo fija el shell al entrar).
let perfilActual = null;
export const fijarPerfil = (p) => { perfilActual = p; };
export const perfilEnUso = () => perfilActual;

// ---------- orden de las listas ----------
// El orden elegido va en la dirección (?orden=) y se recuerda por sección en esta computadora.
export function ordenElegido(seccion, params, opciones, porDefecto) {
  const clave = 'caruso.orden.' + seccion;
  let o = params.get('orden');
  if (o && opciones.some(([k]) => k === o)) { try { localStorage.setItem(clave, o); } catch { /* sin almacenamiento */ } return o; }
  try { o = localStorage.getItem(clave); } catch { o = null; }
  return o && opciones.some(([k]) => k === o) ? o : porDefecto;
}
export const selectorOrden = (opciones, actual) => `
  <label class="orden-wrap"><span>Ordenar por</span>
    <select data-filtro="orden" id="ordenLista">${opciones.map(([k, l]) => `<option value="${k}" ${k === actual ? 'selected' : ''}>${l}</option>`).join('')}</select>
  </label>`;

// ---------- ventanas emergentes ----------
// ¿Se escribió o eligió algo en la ventana abierta? Lo que la app completa sola no cuenta.
let escrito = false;
const escuchadas = new WeakSet();
function anotarEscritura(box) {
  if (escuchadas.has(box)) return;
  escuchadas.add(box);
  const anotar = () => { escrito = true; };
  box.addEventListener('input', anotar);
  box.addEventListener('change', anotar);
  // elegir de un selector con búsqueda sin escribir antes
  box.addEventListener('mousedown', (e) => { if (e.target.closest('.combo-op')) anotar(); }, true);
}
export const ventanaConDatos = () => modalAbierto() && escrito;

export function abrirModal(html, ancho) {
  const m = document.getElementById('modalOverlay');
  const box = m.querySelector('.modal-box');
  box.innerHTML = html;
  escrito = false;
  anotarEscritura(box);
  box.classList.toggle('wide', !!ancho);
  m.classList.add('show');
  prepararCampos(box);
  const primero = box.querySelector('input:not([disabled]):not([type=hidden]):not(.fecha-oculta), select:not([disabled]), textarea');
  if (primero) primero.focus();
  return box;
}
export const cerrarModal = () => document.getElementById('modalOverlay').classList.remove('show');
export const modalAbierto = () => document.getElementById('modalOverlay').classList.contains('show');

export function confirmar(mensaje, alConfirmar) {
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:10px;">Confirmar</div>
    <div style="margin-bottom:18px;">${esc(mensaje)}</div>
    <div style="display:flex; gap:10px; justify-content:flex-end;">
      <button class="btn" data-cerrar>Cancelar</button>
      <button class="btn btn-primary" id="confirmarBtn">Confirmar</button>
    </div>`);
  box.querySelector('#confirmarBtn').onclick = () => { cerrarModal(); alConfirmar(); };
}

// Lee los campos de un formulario por id: leer('nombre') → texto sin espacios de más.
export const campo = (id) => (document.getElementById(id)?.value ?? '').trim();
export const numero = (id) => { const v = parseFloat(campo(id).replace(',', '.')); return Number.isFinite(v) ? v : 0; };
export const tildado = (id) => !!document.getElementById(id)?.checked;

// Botones de pie de formulario.
export const botonesModal = (textoOk, idOk) => `
  <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:16px;">
    <button class="btn" data-cerrar>Cancelar</button>
    <button class="btn btn-primary" id="${idOk}">${esc(textoOk)}</button>
  </div>`;

// Ejecuta una escritura mostrando un error claro si falla (sin conexión, sin permiso).
export async function intentar(fn, mensajeOk, deshacer) {
  try {
    await fn();
    if (mensajeOk) aviso(mensajeOk, deshacer);
    return true;
  } catch (e) {
    console.error(e);
    aviso(mensajeAlGuardar(e));
    return false;
  }
}

// ---------- avisos ----------
let timer = null;
export function aviso(msg, deshacer) {
  const t = document.getElementById('toast');
  t.innerHTML = icon('check') + '<span>' + esc(msg) + '</span>' + (deshacer ? '<button class="toast-undo" id="toastUndo">Deshacer</button>' : '');
  if (deshacer) t.querySelector('#toastUndo').onclick = () => { t.classList.remove('show'); deshacer(); };
  t.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove('show'), deshacer ? 7000 : 2800);
}

// Baja un archivo a la computadora.
export function descargar(blob, nombreArchivo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombreArchivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- impresión ----------
// `oficio`: hoja de 8,5 x 14 pulgadas. El tamaño viaja con lo que se imprime: lo siguiente vuelve solo a A4.
const HOJA_OFICIO = '<style>@page{size:8.5in 14in; margin:10mm;}</style>';
export function imprimir(paginas, { oficio = false } = {}) {
  document.getElementById('printArea').innerHTML = `${oficio ? HOJA_OFICIO : ''}<div class="doc">${paginas.map((h) => `<div class="doc-page">${h}</div>`).join('')}</div>`;
  // print() en el mismo clic: con demora, algunos navegadores lo bloquean
  window.print();
}
export function docHead(titulo, sub) {
  return `<div class="doc-head">
    <img class="doc-logo" src="${LOGO}" alt="">
    <div class="doc-org"><b>${esc(INMOBILIARIA.nombre)}</b><div>${esc(INMOBILIARIA.localidad)}</div><div>${esc(INMOBILIARIA.telefono)} · ${esc(INMOBILIARIA.email)}</div></div>
    <div class="doc-title"><h2>${esc(titulo)}</h2><div>${sub}</div></div>
  </div>`;
}
export const docFoot = () => `<div class="doc-foot">Impreso el ${fdate(hoyIso())} · ${esc(INMOBILIARIA.nombre)}</div>`;

// ---------- WhatsApp ----------
// Dónde se abre WhatsApp en ESTA computadora: 'web' (WhatsApp Web en Chrome) o 'app' (WhatsApp de escritorio).
// Cada PC puede tener un número distinto en cada uno, por eso se guarda en el navegador y no en la base.
const CLAVE_WA = 'caruso.whatsapp';
export const modoWhatsApp = () => { try { return localStorage.getItem(CLAVE_WA) === 'app' ? 'app' : 'web'; } catch { return 'web'; } };
export const fijarModoWhatsApp = (m) => { try { localStorage.setItem(CLAVE_WA, m === 'app' ? 'app' : 'web'); } catch { /* sin almacenamiento: queda en web */ } };

export function linkWhatsApp(telefono, mensaje, modo = modoWhatsApp()) {
  const d = normalizarCelular(telefono);
  const q = `phone=549${d}&text=${encodeURIComponent(mensaje)}`;
  return modo === 'app' ? `whatsapp://send?${q}` : `https://web.whatsapp.com/send?${q}`;
}

// WhatsApp Web se abre siempre en la misma pestaña (no una nueva por cada aviso).
export function abrirWhatsApp(telefono, mensaje) {
  const url = linkWhatsApp(telefono, mensaje);
  if (modoWhatsApp() === 'app') window.open(url, '_self');
  else window.open(url, 'caruso-whatsapp');
}

// Aviso cuando no se pudieron leer los cargos a inquilinos: los montos no serían los reales.
export const avisoSinCargos = () => `<div class="note-banner" style="margin-bottom:12px;">${icon('alert')}<div>No se pudieron leer los cargos a inquilinos (gastos y arreglos): los montos pueden estar incompletos y no se puede cobrar ni imprimir. <button class="btn btn-sm" data-accion="reintentar-cargos">Reintentar</button></div></div>`;

// Mientras no estén los cobros no se puede mostrar quién debe: se dice qué pasa en su lugar ('' = ya están).
export const esperaPagos = (d) => (d.errorPagos ? `<div class="empty-state">No se pudieron leer los cobros. Revisá la conexión y volvé a entrar.</div>`
  : !d.pagosListos ? '<div class="empty-state">Cargando…</div>' : '');

export const lupa = '<svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>';
