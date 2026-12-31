// Piezas comunes de pantalla: ventanas emergentes, avisos con "Deshacer", impresión y links de WhatsApp.
import { MOTIVOS } from '../domain/tickets.js';
import { esc, fdate } from '../domain/formato.js';
import { hoyArgentina } from '../domain/hoy.js';
import { normalizarCelular } from '../domain/recibo-whatsapp.js';
import { mensajeAlGuardar } from '../domain/errores.js';
import { esPruebas } from '../firebase-config.js';
import { icon } from './icons.js';
import { prepararCampos } from './campos.js';
import { ajustar, registrarCapa } from './historial.js';
import { CARGANDO, noSeLeyo } from './piezas.js';

export const INMOBILIARIA = { nombre: 'Caruso Propiedades', localidad: 'Paso del Rey, Moreno', telefono: '11 3449-8819', email: 'info@carusopropiedades.com' };
export const LOGO = '/logo-caruso.png';
export const TITULO = esPruebas ? 'PRUEBAS · Gestión de alquileres' : 'Gestión de alquileres · Caruso';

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

// ---------- foco y teclado ----------
// Lo que se toca con el mouse también se abre con el teclado: las filas y los títulos que llevan a algún lado no son botones.
const TOCABLE = '[data-nav], [data-accion], [data-param]';
const NATIVO = 'button, a[href], input, select, textarea, summary';
export function alcanzables(raiz) {
  raiz.querySelectorAll(TOCABLE).forEach((el) => {
    if (el.matches(NATIVO)) return;
    el.tabIndex = 0;
    if (el.tagName !== 'TR') el.setAttribute('role', el.dataset.nav ? 'link' : 'button');
  });
}
// Enter sobre una fila (no sobre un botón o un link de adentro): lo mismo que tocarla.
export function enterEnFila(e) {
  if (e.key !== 'Enter' || !e.target.matches?.(TOCABLE) || e.target.matches(NATIVO)) return false;
  e.preventDefault();
  e.target.click();
  return true;
}

// Cómo volver a encontrar un control después de redibujar: por su id o por lo que hace, y cuál de los iguales era.
const MARCAS = ['accion', 'id', 'valor', 'nav', 'param', 'volver', 'car-tab', 'car-grupo', 'car-ver'];
export function recordarFoco(raiz) {
  const el = document.activeElement;
  if (!el || el === raiz || !raiz.contains(el)) return null;
  const marca = el.id ? `#${CSS.escape(el.id)}` : MARCAS.filter((k) => el.hasAttribute('data-' + k)).map((k) => `[data-${k}="${CSS.escape(el.getAttribute('data-' + k))}"]`).join('');
  if (!marca) return () => (el.isConnected ? el : null);
  const lugar = [...raiz.querySelectorAll(marca)].indexOf(el);
  return () => { const iguales = raiz.querySelectorAll(marca); return el.isConnected ? el : iguales[lugar] || iguales[0] || null; };
}

// Tab da la vuelta adentro de lo que está abierto.
const ENFOCABLES = 'button, a[href], a[data-nav], iframe, input, select, textarea, summary, [tabindex="0"]';
export function tabAdentro(e, raiz) {
  const lista = [...raiz.querySelectorAll(ENFOCABLES)].filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length
    // de un grupo de opciones, Tab entra solo en la elegida
    && !(el.type === 'radio' && !el.checked && [...raiz.querySelectorAll('input[type=radio]:checked')].some((r) => r.name === el.name)));
  if (!lista.length) { e.preventDefault(); return; }
  const i = lista.indexOf(document.activeElement);
  const sigue = e.shiftKey ? (i <= 0 ? lista.length - 1 : null) : (i === -1 || i === lista.length - 1 ? 0 : null);
  if (sigue === null) return;
  e.preventDefault();
  lista[sigue].focus();
}

// ---------- ventanas emergentes ----------
// ¿Se escribió o eligió algo en la ventana abierta? Lo que la app completa sola no cuenta, ni lo que solo cambia lo que
// se ve (marcado con data-sin-datos).
let escrito = false;
let alCancelar = null; // qué hacer si se cancela esta ventana (volver a la que la abrió)
let vuelveA = null; // dónde estaba el foco
let guardando = 0;
const escuchadas = new WeakSet();
function anotarEscritura(box) {
  if (escuchadas.has(box)) return;
  escuchadas.add(box);
  const anotar = (e) => { if (!e.target.closest('[data-sin-datos]')) escrito = true; };
  box.addEventListener('input', anotar);
  box.addEventListener('change', anotar);
  // elegir de un selector con búsqueda sin escribir antes
  box.addEventListener('mousedown', (e) => { if (e.target.closest('.combo-op')) anotar(e); }, true);
}
export const ventanaConDatos = () => modalAbierto() && escrito;
// La ventana que se acaba de abrir ya trae algo escrito (un borrador, o el segundo paso de un formulario).
export const marcarConDatos = () => { escrito = true; };
export const siSeCancela = (f) => { alCancelar = f; };

export function abrirModal(html, ancho) {
  const m = document.getElementById('modalOverlay');
  const box = m.querySelector('.modal-box');
  // si reemplaza a otra, el foco vuelve a donde estaba antes de la primera
  if (!modalAbierto()) vuelveA = recordarFoco(document.body);
  cerrarCapa();
  box.innerHTML = html;
  escrito = false;
  alCancelar = null;
  anotarEscritura(box);
  alcanzables(box);
  box.classList.toggle('wide', !!ancho);
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', box.querySelector('.section-title, h1, h2, h3')?.textContent.trim() || 'Ventana');
  box.tabIndex = -1;
  m.classList.add('show');
  prepararCampos(box);
  const primero = box.querySelector('input:not([disabled]):not([type=hidden]):not(.fecha-oculta), select:not([disabled]), textarea');
  (primero || box).focus();
  ajustar();
  return box;
}
export function cerrarModal({ foco = true } = {}) {
  if (!modalAbierto()) return;
  const m = document.getElementById('modalOverlay');
  const adentro = m.contains(document.activeElement) || document.activeElement === document.body || !!document.querySelector('.capa-salida')?.contains(document.activeElement);
  cerrarCapa();
  m.classList.remove('show');
  escrito = false;
  if (foco && adentro) vuelveA?.()?.focus({ preventScroll: true });
  if (m.contains(document.activeElement)) document.activeElement.blur();
  vuelveA = null;
  ajustar();
}
export const modalAbierto = () => document.getElementById('modalOverlay').classList.contains('show');

const cancelar = () => { const f = alCancelar; cerrarModal(); f?.(); };
const preguntarDescartar = (seguir) => preguntarEnCapa({
  id: 'capaDescartar', titulo: '¿Descartar lo que escribiste?',
  motivos: [guardando ? 'Se está guardando: aunque la cierres ahora, puede quedar guardado.' : 'Tenés datos sin guardar en esta ventana.'],
  no: 'Seguir editando', si: 'Descartar', claseSi: 'btn-danger', alSi: seguir,
});
// Cerrar a pedido del usuario (Escape, clic afuera, Cancelar o un link): con datos escritos, pregunta primero.
export function pedirCerrar(despues) {
  const seguir = despues ? () => { cerrarModal(); despues(); } : cancelar;
  if (ventanaConDatos()) preguntarDescartar(seguir); else seguir();
}
registrarCapa({
  orden: 2, abierta: () => modalAbierto(),
  cerrar: (cambiaPantalla) => (cambiaPantalla ? cerrarModal({ foco: false }) : cancelar()),
  preguntar: () => (ventanaConDatos() ? preguntarDescartar : null),
});

// ---------- preguntas encima de todo ----------
// Una capa propia: confirmar() usa la misma ventana y borraría lo escrito.
let focoAntes = null;
export function preguntarEnCapa({ id, titulo, motivos, no, si, claseSi = 'btn-primary', alSi }) {
  cerrarCapa();
  focoAntes = document.activeElement;
  const capa = document.createElement('div');
  capa.className = 'modal-overlay capa-salida show';
  capa.id = id;
  capa.innerHTML = `<div class="modal-box" role="alertdialog" aria-modal="true" aria-labelledby="capaTitulo">
    <div class="section-title mb-10" id="capaTitulo">${esc(titulo)}</div>
    ${motivos.map((m) => `<div class="mb-12">${esc(m)}</div>`).join('')}
    <div class="mt-18 fila envuelve al-final">
      <button type="button" class="btn" id="capaSeguir">${esc(no)}</button>
      <button type="button" class="btn ${claseSi}" id="capaSalir">${esc(si)}</button>
    </div></div>`;
  document.body.appendChild(capa);
  capa.querySelector('#capaSeguir').onclick = (e) => { e.stopPropagation(); cerrarCapa(); };
  capa.querySelector('#capaSalir').onclick = (e) => { e.stopPropagation(); cerrarCapa(); alSi(); };
  capa.querySelector('#capaSeguir').focus();
}

export function cerrarCapa() {
  const capa = document.querySelector('.capa-salida:not(#capaSalidaEntrada)');
  if (!capa) return false;
  capa.remove();
  // con una ventana abierta, el foco vuelve adentro de ella
  const ventana = modalAbierto() ? document.querySelector('#modalOverlay .modal-box') : null;
  const destino = !ventana || ventana.contains(focoAntes) ? focoAntes : ventana.querySelector('input:not([type=hidden]):not(.fecha-oculta), select, textarea, button');
  destino?.focus?.({ preventScroll: true });
  return true;
}

// Mientras se pregunta, el teclado queda en la pregunta: Esc es quedarse.
export function teclaEnCapa(e) {
  if (!document.getElementById('capaSeguir')) return false;
  if (e.key === 'Escape') cerrarCapa();
  else if (e.key === 'Tab') {
    e.preventDefault();
    document.getElementById(document.activeElement.id === 'capaSeguir' ? 'capaSalir' : 'capaSeguir').focus();
  }
  return true;
}

// El motivo de una anulación, de un toque y opcional: va solo en el ticket. Otro toque lo saca.
export const motivosHtml = () => `<div class="mb-18" id="motivos" role="group" aria-label="Motivo (opcional)"><div class="cell-sub mb-6">Motivo (opcional)</div>
  <div class="pill-row">${MOTIVOS.map((m) => `<button type="button" class="pill" aria-pressed="false" data-motivo="${esc(m)}">${esc(m)}</button>`).join('')}</div></div>`;
// Devuelve la función que dice qué motivo quedó elegido, como lo espera el ticket.
export function ponerMotivos(box) {
  const todos = [...box.querySelectorAll('[data-motivo]')];
  const marcar = (elegido) => todos.forEach((b) => { const si = b === elegido; b.classList.toggle('active', si); b.setAttribute('aria-pressed', si); });
  todos.forEach((b) => { b.onclick = () => marcar(b.classList.contains('active') ? null : b); });
  return () => { const b = todos.find((x) => x.classList.contains('active')); return b ? { motivo: b.dataset.motivo } : {}; };
}

// Con `conMotivo`, ofrece el motivo y se lo pasa a `alConfirmar`.
export function confirmar(mensaje, alConfirmar, { conMotivo = false } = {}) {
  const conDatos = ventanaConDatos(); // si tapa un formulario a medio llenar, cancelar también lo descarta
  const box = abrirModal(`
    <div class="section-title mb-10">Confirmar</div>
    <div class="mb-18">${esc(mensaje)}</div>${conMotivo ? motivosHtml() : ''}
    <div class="envuelve fila al-final">
      <button class="btn" data-cerrar>Cancelar</button>
      <button class="btn btn-primary" id="confirmarBtn">Confirmar</button>
    </div>`);
  if (conDatos) marcarConDatos();
  const ticket = conMotivo ? ponerMotivos(box) : null;
  box.querySelector('#confirmarBtn').onclick = () => { const elegido = ticket?.(); cerrarModal(); alConfirmar(elegido); };
}

// Lee los campos de un formulario por id: leer('nombre') → texto sin espacios de más.
export const campo = (id) => (document.getElementById(id)?.value ?? '').trim();
export const numero = (id) => { const v = parseFloat(campo(id).replace(',', '.')); return Number.isFinite(v) ? v : 0; };
export const tildado = (id) => !!document.getElementById(id)?.checked;

// Botones de pie de formulario.
export const botonesModal = (textoOk, idOk) => `
  <div class="mt-16 fila al-final envuelve">
    <button class="btn" data-cerrar>Cancelar</button>
    <button class="btn btn-primary" id="${idOk}">${esc(textoOk)}</button>
  </div>`;

// Ejecuta una escritura mostrando un error claro si falla (sin conexión, sin permiso).
// Mientras tanto se nota en el botón que se tocó.
let tocado = null;
const anotarToque = (e) => { tocado = e.type === 'click' ? e.target.closest?.('.btn') : null; };
export const escucharToques = () => ['click', 'change'].forEach((t) => document.addEventListener(t, anotarToque, true));
export async function intentar(fn, mensajeOk, deshacer) {
  guardando++;
  const boton = tocado;
  tocado = null;
  boton?.classList.add('ocupado');
  boton?.setAttribute('aria-busy', 'true');
  try {
    await fn();
    if (mensajeOk) aviso(mensajeOk, deshacer);
    return true;
  } catch (e) {
    console.error(e);
    aviso(mensajeAlGuardar(e));
    return false;
  } finally {
    boton?.classList.remove('ocupado');
    boton?.removeAttribute('aria-busy');
    guardando--;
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
  // el navegador imprime el título arriba de la hoja, y es el nombre del PDF: ahí va el de siempre, no el de la pantalla
  const enPantalla = document.title;
  document.title = TITULO;
  window.addEventListener('afterprint', () => { document.title = enPantalla; }, { once: true });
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
export const avisoSinCargos = () => `<div class="note-banner mb-12">${icon('alert')}<div>No se pudieron leer los cargos a inquilinos (gastos y arreglos): los montos pueden estar incompletos y no se puede cobrar ni imprimir. <button class="btn btn-sm" data-accion="reintentar-cargos">Reintentar</button></div></div>`;

// Mientras no estén los cobros no se puede mostrar quién debe: se dice qué pasa en su lugar ('' = ya están).
export const esperaPagos = (d) => (d.errorPagos ? noSeLeyo('No se pudieron leer los cobros')
  : !d.pagosListos ? CARGANDO : '');

