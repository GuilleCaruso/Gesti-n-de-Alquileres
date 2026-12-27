// Los desplegables de la barra de arriba: los grupos de secciones y el menú de usuario.
// Se dibujan al entrar (y si cambia el ancho): cuando llegan datos solo se cambia la marca, así un desplegable abierto no se cierra.
import { esc, iniciales } from '../domain/formato.js';
import { esAdmin, menuDe } from '../domain/permisos.js';
import { icon } from './icons.js';
import { botonTema } from './tema.js';

// `boton` es lo que va adentro del botón de la barra; `lista`, lo que se despliega. Con `conTexto` el botón ya dice su
// nombre; si es un ícono, el nombre va en aria-label y al pasar el mouse.
const desplegable = ({ id, nombre, boton, lista, conTexto = false, extra = '' }) => `<div class="menu">
  <button type="button" class="barra-btn${conTexto ? ' barra-nombre' : ''}" ${extra} data-menu="menu-${id}"${conTexto ? '' : ` title="${esc(nombre)}" aria-label="${esc(nombre)}"`} aria-haspopup="menu" aria-expanded="false" aria-controls="menu-${id}">${boton}</button>
  <div class="menu-lista" id="menu-${id}" role="menu" aria-label="${esc(nombre)}" hidden>${lista}</div></div>`;

const seccion = (s) => `<button type="button" class="nav-item" role="menuitem" tabindex="-1" data-nav="/${s.key}">${icon(s.icon)}<span>${esc(s.label)}</span></button>`;

// para marcar el grupo de la sección en la que se está
const claves = (secciones) => `data-grupo="${secciones.map((s) => s.key).join(' ')}"`;

const grupo = (g) => desplegable({
  id: g.key, nombre: g.label, lista: g.items.map(seccion).join(''), extra: claves(g.items), conTexto: !g.icon,
  boton: g.icon ? icon(g.icon) : `<span>${esc(g.label)}</span>${icon('chevron')}`,
});

// Cuando los nombres no entran (`angosto`), los grupos con nombre van juntos en un solo botón (☰), cada uno con su título.
const todoJunto = (grupos) => desplegable({
  id: 'todo', nombre: 'Menú', boton: icon('menu'), extra: claves(grupos.flatMap((g) => g.items)),
  lista: grupos.map((g) => `<div role="group" aria-label="${esc(g.label)}"><div class="menu-titulo" role="presentation">${esc(g.label)}</div>${g.items.map(seccion).join('')}</div>`).join(''),
});

export function barraGrupos(perfil, angosto) {
  const grupos = menuDe(perfil);
  const conNombre = grupos.filter((g) => !g.icon);
  const conIcono = grupos.filter((g) => g.icon);
  const dibujados = angosto && conNombre.length ? [todoJunto(conNombre), ...conIcono.map(grupo)] : grupos.map(grupo);
  return `<nav class="nav" id="navList" aria-label="Secciones">${dibujados.join('')}</nav>`;
}

const quien = (perfil) => String(perfil.nombre || '').trim() || perfil.email || '';

export const menuUsuario = (perfil) => desplegable({
  id: 'usuario',
  nombre: `Usuario: ${quien(perfil)}`,
  extra: 'id="usuarioBtn"',
  boton: `<span class="avatar">${esc(iniciales(perfil))}</span>`,
  lista: `<div class="menu-quien" role="none"><b>${esc(quien(perfil))}</b><span>${esAdmin(perfil) ? 'Administrador' : 'Empleado'}</span></div>
    <button type="button" class="nav-item" role="menuitem" tabindex="-1" id="webBtn">${icon('mundo')}<span>Página web</span></button>
    ${botonTema()}
    <button type="button" class="nav-item" role="menuitem" tabindex="-1" id="cambiarBtn">${icon('personas')}<span>Cambiar de usuario</span></button>
    <button type="button" class="nav-item" role="menuitem" tabindex="-1" id="salirBtn">${icon('salir')}<span>Salir</span></button>`,
});

// Marca el grupo de la sección en la que se está (y la sección dentro del grupo).
export function marcarSeccion(activa) {
  document.querySelectorAll('#navList [data-grupo]').forEach((b) => b.classList.toggle('active', b.dataset.grupo.split(' ').includes(activa)));
  document.querySelectorAll('#navList [data-nav]').forEach((b) => {
    const es = b.dataset.nav === '/' + activa;
    b.classList.toggle('active', es);
    if (es) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}

// Abrir, cerrar y teclado. `clic` y `teclado` devuelven true cuando ya no hay que seguir con el evento.
export function crearMenus() {
  const abierto = () => document.querySelector('[data-menu][aria-expanded="true"]');
  const lista = (boton) => document.getElementById(boton.dataset.menu);
  const items = (boton) => [...lista(boton).querySelectorAll('[role="menuitem"]')];

  function cerrar({ foco = false } = {}) {
    const boton = abierto();
    if (!boton) return false;
    lista(boton).hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    if (foco) boton.focus({ preventScroll: true });
    return true;
  }
  // `cual`: qué ítem toma el foco (0 el primero, -1 el último); sin él, el foco queda donde está.
  function abrir(boton, cual) {
    cerrar();
    lista(boton).hidden = false;
    boton.setAttribute('aria-expanded', 'true');
    if (cual !== undefined) items(boton).at(cual)?.focus();
  }

  return {
    cerrar,
    clic(e) {
      const boton = e.target.closest('[data-menu]');
      // Enter y Espacio llegan como un clic sin botón del mouse (detail 0): ahí el foco entra al desplegable
      if (boton) { if (boton === abierto()) cerrar(); else abrir(boton, e.detail === 0 ? 0 : undefined); return true; }
      if (!e.target.closest('.menu-lista')) cerrar();
      // elegir una sección o salir cierra; cambiar el tema lo deja abierto, para ver cómo quedó
      else if (e.target.closest('[data-nav], #webBtn, #cambiarBtn, #salirBtn')) cerrar({ foco: true });
      return false;
    },
    teclado(e) {
      if (e.key === 'Escape') return cerrar({ foco: true });
      const boton = e.target.closest?.('[data-menu]');
      if (boton && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); abrir(boton, e.key === 'ArrowDown' ? 0 : -1); return true; }
      const actual = abierto();
      if (!actual) return false;
      // Tab cierra y sigue desde el botón; con Mayúscula vuelve al botón
      if (e.key === 'Tab') { const adentro = lista(actual).contains(e.target); cerrar({ foco: adentro }); if (adentro && e.shiftKey) e.preventDefault(); return false; }
      const todos = items(actual);
      const i = todos.indexOf(e.target);
      const destino = { ArrowDown: (i + 1) % todos.length, ArrowUp: i <= 0 ? todos.length - 1 : i - 1, Home: 0, End: todos.length - 1 }[e.key];
      if (destino === undefined || (i === -1 && e.target !== actual)) return false;
      e.preventDefault();
      todos[destino].focus();
      return true;
    },
  };
}
