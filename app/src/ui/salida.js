// Salir y "Cambiar de usuario": antes de cerrar la sesión pregunta si se perdería algo.
// La recarga que deja todo limpio la hace main.js cuando cambia la sesión.
import { detenerDatos } from '../services/datos.js';
import { hayCambiosSinEnviar, salir } from '../services/sesion.js';
import { aviso, modalAbierto, ventanaConDatos } from './base.js';
import { hayBorradoresSinGuardar } from './modulos/carmencita.js';
import { hayEntradaSinGuardar } from './modulos/entrada.js';

// campos escritos en la pantalla o en el panel (los filtros y buscadores no cuentan)
const tocados = (id) => [...(document.getElementById(id)?.querySelectorAll('input:not([data-filtro]), textarea:not([data-filtro])') || [])]
  .some((i) => !['file', 'checkbox', 'radio', 'hidden'].includes(i.type) && i.value !== i.defaultValue);

export const hayDatosSinGuardar = () => ventanaConDatos() || tocados('view') || tocados('caruPanel') || hayBorradoresSinGuardar() || hayEntradaSinGuardar();

async function cerrarSesion() {
  try {
    detenerDatos();
    await salir();
  } catch (e) {
    console.error(e);
    aviso('No se pudo cerrar la sesión. Recargá la página y volvé a intentar.');
  }
}

let preguntando = false;
export async function pedirSalir(accion) {
  if (preguntando || document.getElementById('capaSalida')) return;
  preguntando = true;
  try {
    const sinGuardar = hayDatosSinGuardar();
    const sinEnviar = await hayCambiosSinEnviar();
    if (!sinGuardar && !sinEnviar) { await cerrarSesion(); return; }
    preguntar(accion, [
      sinGuardar ? 'Tenés datos sin guardar: lo que escribiste se pierde.' : '',
      sinEnviar ? 'Hay cambios que todavía no llegaron al servidor (revisá la conexión): si salís ahora se pierden.' : '',
    ].filter(Boolean));
  } finally {
    preguntando = false;
  }
}

// Una capa propia: confirmar() usa la misma ventana y borraría lo escrito.
let volverA = null;
function preguntar(accion, motivos) {
  volverA = document.activeElement;
  const capa = document.createElement('div');
  capa.className = 'modal-overlay capa-salida show';
  capa.id = 'capaSalida';
  capa.innerHTML = `<div class="modal-box" role="alertdialog" aria-modal="true" aria-labelledby="capaTitulo">
    <div class="section-title" id="capaTitulo" style="margin-bottom:10px;">¿${accion}?</div>
    ${motivos.map((m) => `<div style="margin-bottom:12px;">${m}</div>`).join('')}
    <div style="display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap; margin-top:18px;">
      <button type="button" class="btn" id="capaSeguir">Seguir acá</button>
      <button type="button" class="btn btn-primary" id="capaSalir">${accion}</button>
    </div></div>`;
  document.body.appendChild(capa);
  capa.querySelector('#capaSeguir').onclick = (e) => { e.stopPropagation(); cerrarCapa(); };
  capa.querySelector('#capaSalir').onclick = (e) => { e.stopPropagation(); capa.remove(); cerrarSesion(); };
  capa.querySelector('#capaSeguir').focus();
}

export function cerrarCapa() {
  const capa = document.getElementById('capaSalida');
  if (!capa) return false;
  capa.remove();
  // con una ventana abierta, el foco vuelve adentro de ella
  const ventana = modalAbierto() ? document.querySelector('#modalOverlay .modal-box') : null;
  const destino = !ventana || ventana.contains(volverA) ? volverA : ventana.querySelector('input:not([type=hidden]):not(.fecha-oculta), select, textarea, button');
  destino?.focus?.({ preventScroll: true });
  return true;
}

// Mientras se pregunta, el teclado queda en la pregunta: Esc es "Seguir acá".
export function teclaEnCapa(e) {
  if (!document.getElementById('capaSalida')) return false;
  if (e.key === 'Escape') cerrarCapa();
  else if (e.key === 'Tab') {
    e.preventDefault();
    document.getElementById(document.activeElement.id === 'capaSeguir' ? 'capaSalir' : 'capaSeguir').focus();
  }
  return true;
}
