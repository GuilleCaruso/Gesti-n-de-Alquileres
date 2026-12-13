// Carmencita como asistente: el botón redondo de arriba y el panel lateral, que se abre sobre cualquier pantalla.
// Las tarjetas son las de la pantalla Hoy, así que sus botones andan igual.
import { esc } from '../domain/formato.js';
import { esAdmin } from '../domain/permisos.js';
import { cuantasHoy, vistaHoy } from './modulos/carmencita.js';
import { icon } from './icons.js';

export const botonCarmencita = () => `<button class="caru-btn" id="caruBtn" aria-label="Carmencita" aria-haspopup="dialog" aria-expanded="false" aria-controls="caruPanel">C<span id="caruNumero"></span></button>`;
export const marcoCarmencita = () => `<div class="drawer-overlay" id="caruFondo"><div class="drawer caru-panel" id="caruPanel" role="dialog" aria-modal="true" aria-label="Carmencita"></div></div>`;

const ACCESOS = [['casos', 'Casos'], ['nuevo', 'Nuevo'], ['ventas', 'Ventas'], ['flujos', 'Flujos', true]];
const ENFOCABLES = 'button:not([disabled]), a[data-nav], input:not([disabled]), select:not([disabled])';
const $ = (id) => document.getElementById(id);

function contenido(d, perfil) {
  const n = cuantasHoy(d, perfil);
  const cuantas = !d.caruTareas ? '' : !n ? 'No tenés tareas para hoy.' : n === 1 ? 'Tenés 1 tarea para hoy.' : `Tenés ${n} tareas para hoy.`;
  const accesos = ACCESOS.filter(([, , soloAdmin]) => !soloAdmin || esAdmin(perfil))
    .map(([t, texto]) => `<button class="btn btn-sm" data-nav="/carmencita?t=${t}">${texto}</button>`).join('');
  return `<div class="caru-cab"><div><b class="caru-saludo">Hola, ${esc(perfil.nombre)}. Soy Carmencita.</b><span class="cell-sub">${cuantas}</span></div>
      <button class="drawer-close" id="caruCerrar" aria-label="Cerrar">${icon('x')}</button></div>
    <div class="caru-cuerpo" id="caruCuerpo">${vistaHoy(d, perfil, new URLSearchParams(), 'caruP')}</div>
    <div class="caru-accesos">${accesos}<button class="btn btn-sm btn-primary" data-nav="/carmencita">Abrir en pantalla completa</button></div>`;
}

// Cómo volver a encontrar, después de redibujar, el control que tenía el foco.
const señas = (el) => (el.id ? `#${el.id}` : ['accion', 'id', 'valor', 'nav'].filter((k) => el.dataset[k] != null)
  .map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join(''));

// `redibujar` vuelve a dibujar la app: es la que pide o suelta las lecturas que usa el panel.
export function crearPanel({ perfil, redibujar }) {
  let abierto = false;
  const mostrar = (si) => {
    abierto = si;
    $('caruFondo').classList.toggle('show', si);
    $('caruPanel').classList.toggle('show', si);
    $('caruBtn').setAttribute('aria-expanded', String(si));
  };
  return {
    abierto: () => abierto,
    abrir() {
      mostrar(true);
      redibujar();
      $('caruCerrar').focus({ preventScroll: true });
    },
    cerrar({ foco = true, dibujar = true } = {}) {
      if (!abierto) return;
      mostrar(false);
      $('caruPanel').innerHTML = '';
      if (dibujar) redibujar();
      if (foco) $('caruBtn').focus();
    },
    // el número del botón siempre; el panel, solo si está abierto
    pintar(d) {
      const n = cuantasHoy(d, perfil);
      $('caruNumero').innerHTML = n ? `<b class="caru-num">${n}</b>` : '';
      if (!abierto) return;
      const panel = $('caruPanel');
      const foco = panel.contains(document.activeElement) ? señas(document.activeElement) : '';
      const alto = $('caruCuerpo')?.scrollTop || 0;
      panel.innerHTML = contenido(d, perfil);
      $('caruCuerpo').scrollTop = alto;
      // si la tarjeta que tenía el foco ya no está, queda en la X
      if (foco) (panel.querySelector(foco) || $('caruCerrar')).focus({ preventScroll: true });
    },
    // Tab no sale del panel mientras está abierto
    tab(e) {
      const lista = [...$('caruPanel').querySelectorAll(ENFOCABLES)];
      if (!lista.length) return;
      const i = lista.indexOf(document.activeElement);
      const sigue = e.shiftKey ? (i <= 0 ? lista.length - 1 : null) : (i === -1 || i === lista.length - 1 ? 0 : null);
      if (sigue === null) return;
      e.preventDefault();
      lista[sigue].focus();
    },
  };
}
