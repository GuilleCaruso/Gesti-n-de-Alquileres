// Estructura de la app logueada: barra lateral, buscador global, navegación por #/seccion/id?parametros
// y despacho de los botones (data-accion) a cada módulo.
import { esc } from '../domain/formato.js';
import { buscar, contratoVigente, nombreCompleto } from '../domain/consultas.js';
import { esAdmin, puedeEntrar, SECCIONES, seccionesSistema } from '../domain/permisos.js';
import { alCambiar, datos, detenerDatos, iniciarDatos, verArreglos, verArreglosAbiertos, verCaruCaso, verCaruCasos, verCaruCerrados, verCaruEquipo, verCaruFicha, verCaruFlujos, verCaruLeads, verCaruTareas, verGastos, verLiquidaciones, verMovimientos } from '../services/datos.js';
import { salir } from '../services/sesion.js';
import { esPruebas } from '../firebase-config.js';
import { cerrarModal, fijarPerfil, modalAbierto, hoyIso, lupa, periodoActual } from './base.js';
import { icon } from './icons.js';
import { botonTema, montarBotonTema } from './tema.js';
import { montarConfiguracion, montarUsuarios, vistaConfiguracion, vistaUsuarios } from './vistas.js';
import { montarInicio, vistaInicio } from './inicio.js';
import * as personas from './modulos/personas.js';
import * as propiedades from './modulos/propiedades.js';
import * as contratos from './modulos/contratos.js';
import * as aumentos from './modulos/aumentos.js';
import * as cobranzas from './modulos/cobranzas.js';
import * as importar from './modulos/importar.js';
import * as deudores from './modulos/deudores.js';
import * as caja from './modulos/caja.js';
import * as cuentas from './modulos/cuentas.js';
import * as gastos from './modulos/gastos.js';
import * as arreglos from './modulos/arreglos.js';
import * as propietarios from './modulos/propietarios.js';
import * as liquidaciones from './modulos/liquidaciones.js';
import * as carmencita from './modulos/carmencita.js';
import { botonCarmencita, crearPanel, marcoCarmencita } from './carmencita-panel.js';

const MODULOS = { carmencita, personas, propiedades, contratos, aumentos, cobranzas, importar, deudores, gastos, arreglos, propietarios, caja };
// "cuentas" no es una sección del menú: es una tarjeta de Configuración, pero tiene sus propios botones
const ACCIONES = Object.assign({}, ...[...Object.values(MODULOS), cuentas, liquidaciones].map((m) => m.acciones || {}));

// un año de cobros para atrás alcanza para el día a día
let bajaCambios = null;

const desdeUnAnio = () => { const [y, m] = periodoActual().split('-').map(Number); return `${y - 1}-${String(m).padStart(2, '0')}`; };

export function montarShell(root, perfil) {
  fijarPerfil(perfil);
  carmencita.olvidarAvisos();
  if (esPruebas) document.title = 'PRUEBAS · Gestión de alquileres';
  root.innerHTML = `
    <div class="overlay" id="navOverlay"></div>
    <div class="shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand"><img class="brand-logo" src="/logo-caruso.png" alt="Caruso Propiedades"></div>
        <nav class="nav" id="navList"></nav>
        <div class="sidebar-foot">${esPruebas ? '<div class="proto-tag" id="avisoPruebas" style="margin-bottom:8px; color:var(--orange-on-pine); font-weight:700;">PRUEBAS · datos de mentira</div>' : ''}<div class="proto-tag"><span class="proto-dot"></span>${esc(perfil.nombre)} · ${esAdmin(perfil) ? 'Administrador' : 'Empleado'}</div></div>
      </aside>
      <div class="main">
        <div class="topbar">
          <button class="hamburger" id="hamburgerBtn" aria-label="Abrir menú"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
          <div class="search-wrap">${lupa}<input class="search-input" id="buscadorGlobal" placeholder="Buscar dirección, propietario, inquilino, N° de contrato..." autocomplete="off"><div class="search-results" id="resultados"></div></div>
          <div class="topbar-right">${botonCarmencita()}${botonTema()}<button class="btn btn-sm" id="salirBtn">Salir</button></div>
        </div>
        <div class="content"><div class="content-inner" id="view"></div></div>
      </div>
      ${marcoCarmencita()}
    </div>`;
  const panel = crearPanel({ perfil, redibujar: () => render() });

  const leerRuta = () => {
    const [ruta, qs] = location.hash.slice(2).split('?');
    const [seccion, id] = (ruta || 'inicio').split('/');
    return { seccion: seccion || 'inicio', id, params: new URLSearchParams(qs || '') };
  };

  let leyoInicio = false;
  function pintarMenu(activa) {
    const item = (s) => `<button class="nav-item ${s.key === activa ? 'active' : ''}" data-nav="/${s.key}">${icon(s.icon)}<span>${esc(s.label)}</span></button>`;
    document.getElementById('navList').innerHTML = SECCIONES.filter((s) => s.enMenu !== false).map(item).join('') + `<div class="nav-label">Sistema</div>` + seccionesSistema(perfil).map(item).join('');
  }

  function render(volverArriba) {
    let { seccion, id, params } = leerRuta();
    if (!puedeEntrar(seccion, perfil)) seccion = 'inicio';
    // lo que se lee solo para algunas pantallas se suelta al salir de ellas (Propietarios usa de todo)
    const fuera = (...usan) => !usan.includes(seccion);
    // El administrador, al entrar en Inicio, lee los movimientos (para la tarjeta de caja) y los conserva mientras dure la sesión:
    // Inicio es a donde más se vuelve y cada lectura completa cuenta contra el cupo diario. El empleado nunca los lee en Inicio.
    if (esAdmin(perfil) && seccion === 'inicio') { leyoInicio = true; verMovimientos('caja'); verLiquidaciones(true); }
    else if (esAdmin(perfil) && leyoInicio && datos().movimientosDe === 'caja') { /* se conservan */ }
    else if (fuera('caja', 'propietarios') && !(seccion === 'configuracion' && esAdmin(perfil))) verMovimientos(null);
    if (fuera('gastos', 'propietarios')) verGastos(false);
    if (fuera('arreglos', 'propietarios')) verArreglos(false);
    // Los arreglos abiertos: para Inicio y para arrancar una reparación (o ir a su arreglo) desde Carmencita.
    const conPanel = panel.abierto();
    verArreglosAbiertos(conPanel || seccion === 'inicio' || seccion === 'carmencita');
    // Carmencita: las tareas siempre (número del botón y avisos); equipo y casos, en su pantalla o con el panel abierto.
    verCaruTareas();
    verCaruFlujos(conPanel || seccion === 'carmencita');
    const fichasEnPanel = panel.pideFichas();
    if (seccion !== 'carmencita') { verCaruCerrados(0); verCaruCaso(null); verCaruLeads(fichasEnPanel); verCaruFicha(null); }
    if (conPanel) verCaruEquipo(true);
    else if (seccion !== 'carmencita') verCaruEquipo(false);
    verCaruCasos(conPanel || seccion === 'carmencita');
    // el administrador las conserva desde Inicio (avisa las que faltan pagar), como los movimientos
    if (fuera('propietarios', 'arreglos') && !(esAdmin(perfil) && leyoInicio)) verLiquidaciones(false);
    const d = datos();
    const ctx = { d, perfil, id, params, fichasEnPanel };
    // conservar el foco y el cursor si se está escribiendo en un filtro
    const activo = document.activeElement;
    const activoId = activo && activo.id && document.getElementById('view').contains(activo) ? activo.id : null;
    const cursor = activoId && typeof activo.selectionStart === 'number' ? activo.selectionStart : null;
    const view = document.getElementById('view');
    // conservar lo que el usuario escribió en campos editables (ej.: montos en Aumentos) si la pantalla se redibuja
    const editados = [...view.querySelectorAll('input[id]:not([data-filtro])')].filter((i) => i.type !== 'file' && i.value !== i.defaultValue).map((i) => [i.id, i.value]);
    if (seccion === 'inicio') { view.innerHTML = vistaInicio(perfil, d); montarInicio(() => render()); }
    else if (seccion === 'usuarios') { view.innerHTML = vistaUsuarios(); montarUsuarios(perfil, () => render()); }
    else if (seccion === 'configuracion') { view.innerHTML = vistaConfiguracion(perfil, d); montarConfiguracion(perfil, () => render()); }
    else if (seccion === 'propiedades' && id) view.innerHTML = propiedades.vistaFicha(ctx);
    else view.innerHTML = MODULOS[seccion].vista(ctx);
    if (MODULOS[seccion] && MODULOS[seccion].montar) MODULOS[seccion].montar(ctx);
    pintarMenu(seccion);
    panel.pintar(datos());
    editados.forEach(([i, v]) => { const el = document.getElementById(i); if (el) el.value = v; });
    if (activoId) {
      const el = document.getElementById(activoId);
      if (el) { el.focus({ preventScroll: true }); if (cursor != null && el.setSelectionRange) try { el.setSelectionRange(cursor, cursor); } catch { /* inputs sin cursor */ } }
    }
    if (volverArriba) { document.body.classList.remove('sidebar-open'); window.scrollTo(0, 0); }
  }

  // cambia un parámetro de la ruta actual sin sumar historial (filtros, pestañas, mes)
  function setParam(clave, valor) {
    const { seccion, id, params } = leerRuta();
    if (valor) params.set(clave, valor); else params.delete(clave);
    const qs = params.toString();
    history.replaceState(null, '', `#/${seccion}${id ? '/' + id : ''}${qs ? '?' + qs : ''}`);
    render();
  }

  // ---------- clics ----------
  document.onclick = (e) => {
    if (!e.target.closest('.search-wrap')) ocultarResultados();
    if (e.target.id === 'modalOverlay') { cerrarModal(); return; }
    if (e.target.id === 'caruFondo' || e.target.closest('#caruCerrar')) { panel.cerrar(); return; }
    if (e.target.closest('#caruBtn')) { if (panel.abierto()) panel.cerrar(); else panel.abrir(); return; }
    if (e.target.closest('[data-cerrar]')) cerrarModal();
    const acc = e.target.closest('[data-accion]');
    if (acc && ACCIONES[acc.dataset.accion]) { e.preventDefault(); ACCIONES[acc.dataset.accion]({ d: datos(), perfil, ds: acc.dataset, el: acc }); return; }
    // Carmencita: las pestañas y "Todas" del panel, y abrir las tareas de una tarjeta (en el panel o en la pantalla)
    const tab = e.target.closest('[data-car-tab]');
    if (tab) { panel.pestana(tab.dataset.carTab); return; }
    const todas = e.target.closest('[data-car-ver]');
    if (todas) { panel.verDe(todas.dataset.carVer); return; }
    const grupo = e.target.closest('[data-car-grupo]');
    if (grupo) { if (grupo.closest('#caruPanel')) panel.verGrupo(grupo.dataset.carGrupo); else setParam('g', grupo.dataset.carGrupo); return; }
    const par = e.target.closest('[data-param]');
    if (par) { setParam(par.dataset.param, par.dataset.valor); return; }
    const nav = e.target.closest('[data-nav]');
    // un acceso del panel lo cierra aunque ya se esté en esa pantalla
    if (nav) { e.preventDefault(); if (nav.closest('#caruPanel')) panel.cerrar({ foco: false }); location.hash = '#' + nav.dataset.nav; ocultarResultados(); }
  };
  document.oninput = (e) => {
    const quien = e.target.closest('[data-car-quien]');
    if (quien) { panel.verDe(quien.value); return; }
    const f = e.target.closest('[data-filtro]');
    if (f && document.getElementById('view').contains(f)) setParam(f.dataset.filtro, f.value);
  };
  // con una ventana abierta sobre el panel, Esc cierra solo la ventana
  document.onkeydown = (e) => {
    if (e.key === 'Escape') { if (modalAbierto()) cerrarModal(); else panel.cerrar(); ocultarResultados(); }
    else if (e.key === 'Tab' && panel.abierto() && !modalAbierto()) panel.tab(e);
  };

  // ---------- buscador global ----------
  const buscador = root.querySelector('#buscadorGlobal');
  const resultados = root.querySelector('#resultados');
  function ocultarResultados() { resultados.classList.remove('show'); }
  buscador.addEventListener('input', () => {
    const d = datos();
    const r = buscar(buscador.value, d);
    if (!buscador.value.trim()) { ocultarResultados(); return; }
    const P = (id) => d.personas.find((x) => x.id === id);
    resultados.innerHTML = (!r.propiedades.length && !r.personas.length) ? `<div class="search-empty">Sin resultados para "${esc(buscador.value)}"</div>` : `
      ${r.propiedades.length ? `<div class="search-group-label">Propiedades</div>${r.propiedades.map((pr) => { const c = contratoVigente(d.contratos, pr.id); return `<div class="search-result" data-nav="/propiedades/${esc(pr.id)}"><div class="search-result-title">${esc(pr.direccion)}</div><div class="search-result-sub">${esc(pr.localidad)} · ${c ? 'N° ' + esc(c.numero || '—') + ' · ' + esc(nombreCompleto(P(c.tenantId))) : 'sin contrato'}</div></div>`; }).join('')}` : ''}
      ${r.personas.length ? `<div class="search-group-label">Personas</div>${r.personas.map((p) => `<div class="search-result" data-accion="ver-persona" data-id="${esc(p.id)}"><div class="search-result-title">${esc(nombreCompleto(p))}</div><div class="search-result-sub">${esc((p.roles || []).join(' · '))}${p.dni ? ' · DNI ' + esc(p.dni) : ''}</div></div>`).join('')}` : ''}`;
    resultados.classList.add('show');
  });
  resultados.addEventListener('click', () => { buscador.value = ''; setTimeout(ocultarResultados, 0); });

  montarBotonTema(root.querySelector('#temaBtn'));
  root.querySelector('#salirBtn').addEventListener('click', () => { detenerDatos(); salir(); });
  root.querySelector('#hamburgerBtn').addEventListener('click', () => document.body.classList.add('sidebar-open'));
  root.querySelector('#navOverlay').addEventListener('click', () => document.body.classList.remove('sidebar-open'));

  window.onhashchange = () => { panel.cerrar({ foco: false, dibujar: false }); render(true); };
  // los datos llegan en vivo: se vuelve a dibujar la pantalla (sin tocar ventanas abiertas)
  let pendiente = false;
  if (bajaCambios) bajaCambios();
  bajaCambios = alCambiar(() => { carmencita.avisarTareasNuevas(datos(), perfil); carmencita.motorSiHaceFalta(datos(), perfil); if (pendiente) return; pendiente = true; requestAnimationFrame(() => { pendiente = false; render(); }); });
  iniciarDatos(perfil, desdeUnAnio(), hoyIso());
  render(true);
}
