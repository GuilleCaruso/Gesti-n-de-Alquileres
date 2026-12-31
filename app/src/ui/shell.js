// Estructura de la app logueada: barra de arriba, buscador global, navegación por #/seccion/id?parametros
// y despacho de los botones (data-accion) a cada módulo.
import { esc } from '../domain/formato.js';
import { buscar, contratoVigente, nombreCompleto } from '../domain/consultas.js';
import { esAdmin, puedeEntrar } from '../domain/permisos.js';
import { alCambiar, datos, detenerDatos, iniciarDatos, verMesAnterior, verArreglos, verArreglosAbiertos, verAvisosAumento, verBoletasFinalizados, verCaruCaso, verCaruCasos, verCaruCerrados, verCaruEquipo, verCaruFicha, verCaruFlujos, verCaruLeads, verCaruTareas, verEntradas, verFamilia, verGastos, verLiquidaciones, verMovimientos, verServicios } from '../services/datos.js';
import { pedirSalir } from './salida.js';
import { corteAvisos } from '../domain/avisos-aumento.js';
import { esPruebas } from '../firebase-config.js';
import { alcanzables, cerrarCapa, enterEnFila, escucharToques, fijarPerfil, modalAbierto, hoyIso, pedirCerrar, periodoActual, recordarFoco, tabAdentro, teclaEnCapa, ventanaConDatos } from './base.js';
import { cambiarDireccion, direccionActual, iniciarHistorial, navegar, reponerPosicion, volverA } from './historial.js';
import { esPropietario, leerRuta as leerHash, mismaPantalla, nombrePantalla } from '../domain/rutas.js';
import { icon } from './icons.js';
import { montarBotonTema } from './tema.js';
import { lupa } from './piezas.js';
import { barraGrupos, crearMenus, marcarSeccion, menuUsuario } from './menu.js';
import { montarConfiguracion, montarUsuarios, vistaConfiguracion, vistaUsuarios } from './vistas.js';
import { montarInicio, vistaInicio } from './inicio.js';
import * as enlaces from './enlaces.js';
import * as personas from './modulos/personas.js';
import * as propiedades from './modulos/propiedades.js';
import * as contratos from './modulos/contratos.js';
import * as entrada from './modulos/entrada.js';
import * as aumentos from './modulos/aumentos.js';
import * as cobranzas from './modulos/cobranzas.js';
import * as importar from './modulos/importar.js';
import * as deudores from './modulos/deudores.js';
import * as boletasFinalizados from './modulos/boletas-finalizados.js';
import * as cierre from './modulos/cierre.js';
import * as firma from './modulos/firma.js';
import * as reactivar from './modulos/reactivar.js';
import * as caratula from './modulos/caratula.js';
import * as hojas from './modulos/hojas.js';
import * as historialAlquiler from './modulos/historial-alquiler.js';
import * as caja from './modulos/caja.js';
import * as cuentas from './modulos/cuentas.js';
import * as gastos from './modulos/gastos.js';
import * as servicios from './modulos/servicios.js';
import * as familia from './modulos/familia.js';
import * as arreglos from './modulos/arreglos.js';
import * as propietarios from './modulos/propietarios.js';
import * as liquidaciones from './modulos/liquidaciones.js';
import * as carmencita from './modulos/carmencita.js';
import * as tickets from './modulos/tickets.js';
import { botonCarmencita, crearPanel, marcoCarmencita } from './carmencita-panel.js';
import { abrirPaginaWeb, cerrarPaginaWeb, marcoPaginaWeb, teclaEnPaginaWeb } from './pagina-web.js';

const MODULOS = { carmencita, personas, propiedades, entrada, contratos, aumentos, cobranzas, importar, deudores, gastos, servicios, arreglos, propietarios, caja, familia, tickets };
// "cuentas", "liquidaciones", "boletasFinalizados", "historialAlquiler" y "caratula" no son secciones del menú, pero tienen sus propios botones
const ACCIONES = Object.assign({}, ...[...Object.values(MODULOS), cuentas, liquidaciones, boletasFinalizados, cierre, firma, reactivar, historialAlquiler, caratula, hojas, enlaces].map((m) => m.acciones || {}));

// un año de cobros para atrás alcanza para el día a día
let bajaCambios = null;

const desdeUnAnio = () => { const [y, m] = periodoActual().split('-').map(Number); return `${y - 1}-${String(m).padStart(2, '0')}`; };

// Por debajo de este ancho los nombres de los grupos no entran junto al buscador: van en el botón ☰.
const sinLugar = window.matchMedia('(max-width: 900px)');

// La pantalla nueva entra con un movimiento corto. Solo al cambiar: si se vuelve a dibujar porque llegaron datos, no.
function entrar(view) {
  view.classList.remove('entra');
  void view.offsetWidth; // si todavía estaba entrando la anterior, empieza de nuevo
  view.classList.add('entra');
  view.onanimationend = (e) => { if (e.target === view) view.classList.remove('entra'); };
}

export function montarShell(root, perfil) {
  fijarPerfil(perfil);
  escucharToques();
  carmencita.olvidarAvisos();
  entrada.olvidarEntrada();
  root.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="barra-marca"><button type="button" class="barra-btn barra-volver" id="volverBtn" title="Volver" aria-label="Volver">${icon('back')}</button><button type="button" class="barra-logo" data-nav="/inicio" title="Inicio" aria-label="Inicio"><img src="/logo-caruso.png" alt="Caruso Propiedades"></button>${esPruebas ? '<span class="aviso-pruebas" id="avisoPruebas">PRUEBAS<span class="aviso-largo"> · datos de mentira</span></span>' : ''}</div>
        <div class="search-wrap">${lupa}<input class="search-input" id="buscadorGlobal" placeholder="Buscar dirección, propietario, inquilino, N° de contrato..." autocomplete="off" role="combobox" aria-label="Buscar" aria-autocomplete="list" aria-controls="resultados" aria-expanded="false"><div class="search-results" id="resultados" role="listbox" aria-label="Resultados"></div></div>
        <div class="topbar-right"><button type="button" class="barra-btn" id="lupaBtn" title="Buscar" aria-label="Buscar" aria-expanded="false" aria-controls="buscadorGlobal">${icon('search')}</button>${barraGrupos(perfil, sinLugar.matches)}${botonCarmencita()}${menuUsuario(perfil)}</div>
      </header>
      <div class="content"><div class="content-inner" id="view"></div></div>
      ${marcoCarmencita()}
      ${marcoPaginaWeb()}
    </div>`;
  const panel = crearPanel({ perfil, redibujar: () => render() });
  const menus = crearMenus();
  const volverBtn = root.querySelector('#volverBtn');
  const actualizarVolver = () => {
    if (!volverBtn || !volverBtn.isConnected) return;
    const nav = window.navigation;
    volverBtn.disabled = Boolean(nav && typeof nav.canGoBack === 'boolean' && !nav.canGoBack);
  };
  actualizarVolver();
  if (window.navigation?.addEventListener) {
    const alCambiarHistorial = () => {
      if (!volverBtn.isConnected) { window.navigation.removeEventListener('currententrychange', alCambiarHistorial); return; }
      actualizarVolver();
    };
    window.navigation.addEventListener('currententrychange', alCambiarHistorial);
  }
  let activa = '';
  // al cruzar ese ancho se vuelven a dibujar los grupos (un desplegable abierto se cierra)
  sinLugar.onchange = () => {
    const nav = document.getElementById('navList');
    if (!nav) return; // ya se salió: no hay barra
    menus.cerrar();
    nav.outerHTML = barraGrupos(perfil, sinLugar.matches);
    marcarSeccion(activa);
  };
  // en pantallas angostas el buscador es una lupa: se despliega sobre la barra
  const buscando = (si) => {
    root.querySelector('.topbar').classList.toggle('buscando', si);
    root.querySelector('#lupaBtn').setAttribute('aria-expanded', String(si));
  };

  const leerRuta = () => leerHash(direccionActual());

  let leyoInicio = false;
  function render(volverArriba) {
    let { seccion, id, params } = leerRuta();
    const puede = puedeEntrar(seccion, perfil);
    if (!puede) seccion = 'inicio';
    // lo que se lee solo para algunas pantallas se suelta al salir de ellas (Propietarios usa de todo)
    const fuera = (...usan) => !usan.includes(seccion);
    // El administrador, al entrar en Inicio, lee los movimientos (para la tarjeta de caja) y los conserva mientras dure la sesión:
    // Inicio es a donde más se vuelve y cada lectura completa cuenta contra el cupo diario. El empleado nunca los lee en Inicio.
    if (esAdmin(perfil) && seccion === 'inicio') { leyoInicio = true; verMovimientos('caja'); verLiquidaciones(true); }
    else if (esAdmin(perfil) && leyoInicio && datos().movimientosDe === 'caja') { /* se conservan */ }
    else if (fuera('caja', 'propietarios') && !(seccion === 'configuracion' && esAdmin(perfil))) verMovimientos(null);
    verMesAnterior(seccion === 'cobranzas' ? params.get('p') : null);
    if (fuera('gastos', 'propietarios')) verGastos(false);
    if (fuera('familia')) verFamilia(false);
    if (fuera('tickets')) tickets.olvidarTickets();
    if (fuera('arreglos', 'propietarios')) verArreglos(false);
    // Los arreglos abiertos: para Inicio y para arrancar una reparación (o ir a su arreglo) desde Carmencita.
    const conPanel = panel.abierto();
    verArreglosAbiertos(conPanel || seccion === 'inicio' || seccion === 'carmencita');
    // Carmencita: las tareas siempre (número del botón y avisos); equipo y casos, en su pantalla o con el panel abierto.
    verCaruTareas();
    verCaruFlujos(conPanel || seccion === 'carmencita');
    const fichasEnPanel = panel.pideFichas();
    if (seccion !== 'carmencita') { verCaruCerrados(0); verCaruCaso(null); verCaruLeads(fichasEnPanel); verCaruFicha(null); }
    // en Aumentos, para decir quién avisó
    if (conPanel || seccion === 'deudores' || seccion === 'aumentos' || ['servicios', 'familia'].includes(seccion) || (seccion === 'propiedades' && !!id)
      || (seccion === 'inicio' && esAdmin(perfil) && datos().pedidosFamilia.length > 0)) verCaruEquipo(true);
    else if (seccion !== 'carmencita') verCaruEquipo(false);
    if (conPanel || ['inicio', 'carmencita', 'servicios', 'deudores'].includes(seccion) || (seccion === 'propiedades' && !!id)) verServicios();
    verBoletasFinalizados(seccion === 'deudores' || (seccion === 'propiedades' && !!id));
    verCaruCasos(conPanel || seccion === 'carmencita');
    verAvisosAumento(seccion === 'aumentos' ? corteAvisos(hoyIso()) : null);
    // el administrador las conserva desde Inicio (avisa las que faltan pagar), como los movimientos
    if (fuera('propietarios', 'arreglos') && !(esAdmin(perfil) && leyoInicio)) verLiquidaciones(false);
    // Entradas: todas en su pantalla; en Inicio, solo las pendientes para el administrador.
    if (seccion === 'entrada') verEntradas('todas');
    else {
      entrada.olvidarEntrada();
      verEntradas(seccion === 'inicio' && esAdmin(perfil) ? 'pendientes' : null);
    }
    const d = datos();
    const ctx = { d, perfil, id, params, fichasEnPanel };
    // conservar el foco, el cursor y lo seleccionado si se está escribiendo en un filtro
    const activo = document.activeElement;
    const view = document.getElementById('view');
    const foco = recordarFoco(view);
    const cursor = foco && activo.id && typeof activo.selectionStart === 'number' ? [activo.selectionStart, activo.selectionEnd] : null;
    // conservar lo que el usuario escribió en campos editables (ej.: montos en Aumentos) si la pantalla se redibuja
    const editados = [...view.querySelectorAll('input[id]:not([data-filtro])')].filter((i) => i.type !== 'file' && i.value !== i.defaultValue).map((i) => [i.id, i.value]);
    if (seccion === 'inicio') { view.innerHTML = vistaInicio(perfil, d, params); montarInicio(() => render()); }
    else if (seccion === 'usuarios') { view.innerHTML = vistaUsuarios(); montarUsuarios(perfil, () => render()); }
    else if (seccion === 'configuracion') { view.innerHTML = vistaConfiguracion(perfil, d); montarConfiguracion(perfil, () => render()); }
    else if (seccion === 'propiedades' && id) view.innerHTML = propiedades.vistaFicha(ctx);
    else view.innerHTML = MODULOS[seccion].vista(ctx);
    if (MODULOS[seccion] && MODULOS[seccion].montar) MODULOS[seccion].montar(ctx);
    document.title = `${esPruebas ? 'PRUEBAS · ' : ''}${nombrePantalla(puede ? direccionActual() : '#/inicio', d)} · Caruso`;
    activa = seccion;
    marcarSeccion(activa);
    actualizarVolver();
    panel.pintar(datos());
    editados.forEach(([i, v]) => { const el = document.getElementById(i); if (el) el.value = v; });
    alcanzables(view);
    if (foco && !volverArriba) {
      const el = foco();
      if (el) { el.focus({ preventScroll: true }); if (cursor != null && el.setSelectionRange) try { el.setSelectionRange(...cursor); } catch { /* inputs sin cursor */ } }
    }
    if (volverArriba) window.scrollTo(0, 0);
    reponerPosicion();
  }

  // cambia un parámetro de la ruta actual sin sumar historial (filtros, pestañas, mes)
  function setParam(clave, valor) {
    const { seccion, id, params } = leerRuta();
    if (valor) params.set(clave, valor); else params.delete(clave);
    const qs = params.toString();
    cambiarDireccion(`#/${seccion}${id ? '/' + id : ''}${qs ? '?' + qs : ''}`);
    render();
  }

  const ir = (destino) => {
    ocultarResultados();
    buscando(false);
    navegar(destino);
  };

  // ---------- clics ----------
  document.onclick = (e) => {
    if (e.target.closest('#volverBtn')) {
      if (volverBtn.disabled) return;
      menus.cerrar();
      ocultarResultados();
      buscando(false);
      history.back();
      return;
    }
    if (e.target.closest('#lupaBtn')) { menus.cerrar(); buscando(true); buscador.focus(); return; }
    if (!e.target.closest('.search-wrap')) { ocultarResultados(); buscando(false); }
    if (menus.clic(e)) return;
    if (e.target.id === 'modalOverlay') {
      // la ventana tapa la barra: tocar el círculo de usuario con datos escritos pregunta, en vez de cerrarla y perderlos
      const sobreElCirculo = document.elementsFromPoint(e.clientX, e.clientY).some((el) => el.id === 'usuarioBtn');
      if (sobreElCirculo && ventanaConDatos()) pedirSalir('Cambiar de usuario');
      else pedirCerrar();
      return;
    }
    if (e.target.id === 'caruFondo' || e.target.closest('#caruCerrar')) { panel.cerrar(); return; }
    if (e.target.closest('#webBtn')) { abrirPaginaWeb(); return; }
    if (e.target.id === 'webFondo' || e.target.closest('#webCerrar')) { cerrarPaginaWeb(); return; }
    if (e.target.closest('#caruBtn')) { if (panel.abierto()) panel.cerrar(); else panel.abrir(); return; }
    const nav = e.target.closest('[data-nav]');
    // un link adentro de una fila que hace otra cosa vale por sí solo
    let acc = e.target.closest('[data-accion]');
    if (nav && acc && acc !== nav && acc.contains(nav)) acc = null;
    const cierra = e.target.closest('[data-cerrar]');
    if (acc && ACCIONES[acc.dataset.accion]) {
      e.preventDefault();
      const hacer = () => ACCIONES[acc.dataset.accion]({ d: datos(), perfil, ds: acc.dataset, el: acc });
      if (cierra) pedirCerrar(hacer); else hacer();
      return;
    }
    if (nav && nav.closest('#modalOverlay')) { e.preventDefault(); pedirCerrar(() => ir(nav.dataset.nav)); return; }
    if (cierra) { pedirCerrar(); return; }
    const vuelve = e.target.closest('[data-volver]');
    if (vuelve) { volverA(vuelve.dataset.volver); return; }
    // Carmencita: las pestañas y "Todas" del panel, y abrir las tareas de una tarjeta (en el panel o en la pantalla)
    const tab = e.target.closest('[data-car-tab]');
    if (tab) { panel.pestana(tab.dataset.carTab); return; }
    const todas = e.target.closest('[data-car-ver]');
    if (todas) { panel.verDe(todas.dataset.carVer); return; }
    const grupo = e.target.closest('[data-car-grupo]');
    if (grupo) { if (grupo.closest('#caruPanel')) panel.verGrupo(grupo.dataset.carGrupo); else setParam('g', grupo.dataset.carGrupo); return; }
    const par = e.target.closest('[data-param]');
    if (par) { setParam(par.dataset.param, par.dataset.valor); return; }
    // un acceso del panel lo cierra aunque ya se esté en esa pantalla
    if (nav) {
      e.preventDefault();
      if (nav.closest('#caruPanel')) panel.cerrar({ foco: false });
      ir(nav.dataset.nav);
    }
  };
  document.oninput = (e) => {
    const quien = e.target.closest('[data-car-quien]');
    if (quien) { panel.verDe(quien.value); return; }
    const f = e.target.closest('[data-filtro]');
    if (f && document.getElementById('view').contains(f)) setParam(f.dataset.filtro, f.value);
  };
  // con una ventana abierta sobre el panel, Esc cierra solo la ventana
  document.onkeydown = (e) => {
    if (teclaEnCapa(e) || entrada.teclaEnCapaSalidaEntrada(e) || teclaEnPaginaWeb(e)) return;
    if (e.key === 'Escape') {
      if (modalAbierto()) pedirCerrar(); else if (!menus.teclado(e)) panel.cerrar();
      ocultarResultados();
      if (e.target.id === 'buscadorGlobal') buscando(false);
    } else if (e.key === 'Tab' && modalAbierto()) tabAdentro(e, document.querySelector('#modalOverlay .modal-box'));
    else if (e.key === 'Tab' && panel.abierto()) panel.tab(e);
    else if (enterEnFila(e)) { /* la fila ya se abrió */ }
    else if (!modalAbierto()) menus.teclado(e);
  };

  // ---------- buscador global ----------
  const buscador = root.querySelector('#buscadorGlobal');
  const resultados = root.querySelector('#resultados');
  function mostrarResultados(si) { resultados.classList.toggle('show', si); buscador.setAttribute('aria-expanded', String(si)); if (!si) elegir(null); }
  function ocultarResultados() { mostrarResultados(false); }
  const elegido = () => resultados.querySelector('[aria-selected="true"]');
  function elegir(el) {
    elegido()?.removeAttribute('aria-selected');
    if (!el) { buscador.removeAttribute('aria-activedescendant'); return; }
    el.setAttribute('aria-selected', 'true');
    buscador.setAttribute('aria-activedescendant', el.id);
    el.scrollIntoView({ block: 'nearest' });
  }
  const opcion = (attrs, titulo, sub, i) => `<div class="search-result" role="option" id="resultado${i}" ${attrs}><div class="search-result-title">${titulo}</div><div class="search-result-sub">${sub}</div></div>`;
  function buscarYMostrar() {
    const d = datos();
    const r = buscar(buscador.value, d);
    if (!buscador.value.trim()) { ocultarResultados(); return; }
    const P = (id) => d.personas.find((x) => x.id === id);
    let i = 0;
    const grupos = [
      ['Propiedades', r.propiedades.map((pr) => { const c = contratoVigente(d.contratos, pr.id); return opcion(`data-nav="/propiedades/${esc(pr.id)}"`, esc(pr.direccion), `${esc(pr.localidad)} · ${c ? 'N° ' + esc(c.numero || '—') + ' · ' + esc(nombreCompleto(P(c.tenantId))) : 'sin contrato'}`, i++); })],
      ['Personas', r.personas.map((p) => opcion(esPropietario(d, p) ? `data-nav="/propietarios/${esc(p.id)}"` : `data-accion="ver-persona" data-id="${esc(p.id)}"`, esc(nombreCompleto(p)), `${esc((p.roles || []).join(' · '))}${p.dni ? ' · DNI ' + esc(p.dni) : ''}`, i++))],
    ];
    if (r.primeroPersonas) grupos.reverse();
    resultados.innerHTML = grupos.filter(([, filas]) => filas.length).map(([titulo, filas]) => `<div class="search-group-label" role="presentation">${titulo}</div>${filas.join('')}`).join('')
      || `<div class="search-empty">Sin resultados para "${esc(buscador.value)}"</div>`;
    elegir(null);
    mostrarResultados(true);
  }
  buscador.addEventListener('input', buscarYMostrar);
  // las flechas eligen sin salir del campo; Enter abre el elegido (o el primero); Escape lo cierra (document.onkeydown)
  buscador.addEventListener('keydown', (e) => {
    const paso = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (paso && !resultados.classList.contains('show')) { e.preventDefault(); buscarYMostrar(); return; }
    const filas = [...resultados.querySelectorAll('.search-result')];
    if (!filas.length || !resultados.classList.contains('show')) return;
    if (paso) { e.preventDefault(); elegir(filas.at((filas.indexOf(elegido()) + (paso < 0 && !elegido() ? 0 : paso)) % filas.length)); }
    if (e.key === 'Enter') { e.preventDefault(); (elegido() || filas[0]).click(); }
  });
  buscador.addEventListener('blur', ocultarResultados);
  // al tocar un resultado el foco sigue en el buscador: si no, la lista se cerraría antes del clic
  resultados.addEventListener('mousedown', (e) => e.preventDefault());
  resultados.addEventListener('click', (e) => { if (!e.target.closest('.search-result')) return; buscador.value = ''; setTimeout(ocultarResultados, 0); });

  montarBotonTema(root.querySelector('#temaBtn'));
  root.querySelector('#cambiarBtn').addEventListener('click', () => pedirSalir('Cambiar de usuario'));
  root.querySelector('#salirBtn').addEventListener('click', () => pedirSalir('Salir'));

  let enPantalla = location.hash;
  iniciarHistorial({
    pantalla(cambia) {
      cerrarCapa();
      entrada.cerrarCapaSalidaEntrada();
      menus.cerrar();
      render(true);
      if (cambia && !mismaPantalla(enPantalla, location.hash)) entrar(document.getElementById('view'));
      enPantalla = location.hash;
    },
    frenar: (hash) => (entrada.debePreguntarSalidaEntrada(hash) ? entrada.confirmarSalidaEntrada : null),
  });
  // los datos llegan en vivo: se vuelve a dibujar la pantalla (sin tocar ventanas abiertas)
  let pendiente = false;
  if (bajaCambios) bajaCambios();
  bajaCambios = alCambiar(() => { carmencita.avisarTareasNuevas(datos(), perfil); carmencita.motorSiHaceFalta(datos(), perfil); if (pendiente) return; pendiente = true; requestAnimationFrame(() => { pendiente = false; render(); }); });
  iniciarDatos(perfil, desdeUnAnio(), hoyIso());
  render(true);
}
