// Carmencita como asistente: la campana de arriba y el panel lateral, que se abre sobre cualquier pantalla.
// Las tarjetas son las de la pantalla Hoy, así que sus botones andan igual.
import { esc } from '../domain/formato.js';
import { agendaPanel, casosPanel, cuantasHoy, soloDelEquipo } from './modulos/carmencita.js';
import { ventasPanel } from './modulos/carmencita-ventas.js';
import { icon } from './icons.js';

export const botonCarmencita = () => `<button type="button" class="barra-btn" id="caruBtn" title="Carmencita" aria-label="Carmencita" aria-haspopup="dialog" aria-expanded="false" aria-controls="caruPanel">${icon('campana')}<span id="caruNumero"></span></button>`;
export const marcoCarmencita = () => `<div class="drawer-overlay" id="caruFondo"><div class="drawer caru-panel" id="caruPanel" role="dialog" aria-modal="true" aria-label="Carmencita"></div></div>`;

const PESTANAS = [['hoy', 'Hoy'], ['casos', 'Casos'], ['ventas', 'Ventas']];
const ENFOCABLES = 'button:not([disabled]), a[data-nav], input:not([disabled]), select:not([disabled])';
const $ = (id) => document.getElementById(id);

// "Abrir en pantalla completa" abre la pestaña que se está mirando (y de quién).
function rutaCompleta({ tab, ver }) {
  if (tab !== 'hoy') return `/carmencita?t=${tab}`;
  return ver ? `/carmencita?ver=${encodeURIComponent(ver)}` : '/carmencita';
}

function contenido(d, perfil, estado) {
  const n = cuantasHoy(d, perfil);
  // si no tiene nada propio pero el equipo sí, lo dice el cartel de abajo
  const cuantas = !d.caruTareas || (!n && soloDelEquipo(d, perfil, estado.ver)) ? '' : !n ? 'No tenés tareas para hoy.' : n === 1 ? 'Tenés 1 tarea para hoy.' : `Tenés ${n} tareas para hoy.`;
  const pestanas = PESTANAS.map(([t, texto]) => `<button type="button" class="pill ${estado.tab === t ? 'active' : ''}" data-car-tab="${t}" role="tab" aria-selected="${estado.tab === t}">${texto}</button>`).join('');
  const cuerpo = estado.tab === 'casos' ? casosPanel(d) : estado.tab === 'ventas' ? ventasPanel(d) : agendaPanel(d, perfil, estado);
  return `<div class="caru-cab"><div><b class="caru-saludo">Hola, ${esc(perfil.nombre)}. Soy Carmencita.</b><span class="cell-sub">${cuantas}</span></div>
      <div class="caru-cab-botones"><button type="button" class="btn btn-sm" data-nav="/carmencita?t=nuevo">+ Nuevo</button>
      <button class="drawer-close" id="caruCerrar" aria-label="Cerrar">${icon('x')}</button></div></div>
    <div class="caru-tabs pill-row" role="tablist">${pestanas}</div>
    <div class="caru-cuerpo" id="caruCuerpo">${cuerpo}</div>
    <div class="caru-accesos"><button class="btn btn-sm btn-primary" data-nav="${esc(rutaCompleta(estado))}">Abrir en pantalla completa</button></div>`;
}

// Cómo volver a encontrar, después de redibujar, el control que tenía el foco.
const señas = (el) => (el.id ? `#${el.id}` : ['accion', 'id', 'valor', 'nav', 'car-tab', 'car-grupo', 'car-ver'].filter((k) => el.hasAttribute('data-' + k))
  .map((k) => `[data-${k}="${CSS.escape(el.getAttribute('data-' + k))}"]`).join(''));

// `redibujar` vuelve a dibujar la app: es la que pide o suelta las lecturas que usa el panel.
export function crearPanel({ perfil, redibujar }) {
  let abierto = false;
  // qué se está mirando: la pestaña, de quién son las tareas y la tarjeta abierta. No va en la dirección: no sale del panel.
  const estado = { tab: 'hoy', ver: '', grupo: '' };
  // cambia lo que se mira y vuelve arriba
  const cambiar = (cambios) => {
    Object.assign(estado, cambios);
    $('caruPanel').querySelector('#caruCuerpo')?.scrollTo(0, 0);
    redibujar();
  };
  const mostrar = (si) => {
    abierto = si;
    $('caruFondo').classList.toggle('show', si);
    $('caruPanel').classList.toggle('show', si);
    $('caruBtn').setAttribute('aria-expanded', String(si));
  };
  return {
    abierto: () => abierto,
    pideFichas: () => abierto && estado.tab === 'ventas',
    pestana: (tab) => cambiar({ tab, grupo: '' }),
    verDe: (ver) => cambiar({ ver, grupo: '' }),
    verGrupo: (grupo) => cambiar({ grupo }),
    abrir() {
      mostrar(true);
      redibujar();
      $('caruCerrar').focus({ preventScroll: true });
    },
    cerrar({ foco = true, dibujar = true } = {}) {
      if (!abierto) return;
      mostrar(false);
      estado.grupo = '';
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
      panel.innerHTML = contenido(d, perfil, estado);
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
