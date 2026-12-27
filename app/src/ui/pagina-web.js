// La página web de la inmobiliaria, sin salir de la app: se carga recién al abrirla y se descarta al cerrarla.
// Va aislada (sandbox): es otro sitio, no puede leer nada de la app, ni cambiarla de página, y no recibe de dónde se vino.
import { tabAdentro } from './base.js';
import { ajustar, registrarCapa } from './historial.js';
import { icon } from './icons.js';

const PAGINA = 'https://www.carusopropiedades.com';
const fondo = () => document.getElementById('webFondo');
const abierta = () => !!fondo()?.classList.contains('show');
let focoAntes = null;

export const marcoPaginaWeb = () => `<div class="modal-overlay web-fondo" id="webFondo"><div class="web-caja" role="dialog" aria-modal="true" aria-label="Página web">
  <div class="web-cab"><b>Página web</b><a class="btn btn-sm" href="${PAGINA}" target="_blank" rel="noopener noreferrer">Abrir en otra pestaña</a><button type="button" class="btn btn-sm" id="webCerrar">${icon('x')}Cerrar</button></div>
  <div class="web-marco"></div></div></div>`;

export function abrirPaginaWeb() {
  if (abierta()) return;
  focoAntes = document.activeElement;
  const marco = document.createElement('iframe');
  marco.title = 'Página web de Caruso Propiedades';
  marco.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox');
  marco.referrerPolicy = 'no-referrer';
  marco.src = PAGINA;
  fondo().querySelector('.web-marco').replaceChildren(marco);
  fondo().classList.add('show');
  document.getElementById('webCerrar').focus();
  ajustar();
}
export function cerrarPaginaWeb() {
  if (!abierta()) return false;
  fondo().classList.remove('show');
  fondo().querySelector('.web-marco').replaceChildren();
  focoAntes?.focus?.({ preventScroll: true });
  ajustar();
  return true;
}
// Con el teclado adentro del sitio, las teclas son del sitio: esto anda mientras el foco está en la barra de la ventana.
export function teclaEnPaginaWeb(e) {
  if (!abierta()) return false;
  if (e.key === 'Escape') cerrarPaginaWeb();
  else if (e.key === 'Tab') tabAdentro(e, fondo());
  return true;
}
registrarCapa({ orden: 3, abierta, cerrar: cerrarPaginaWeb });
