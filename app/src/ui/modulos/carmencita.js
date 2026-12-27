// Carmencita (docs/caru.md): Hoy, Casos, Nuevo y Flujos. El motor está en domain/caru.js; acá se dibuja y se pide.
// Lo que se responde escribiendo va en una ventana: la pantalla se redibuja sola y se perdería lo escrito.
import { esc, isoATexto, periodoLabel } from '../../domain/formato.js';
import { mensajeAlGuardar } from '../../domain/errores.js';
import { fechaHoraArgentina } from '../../domain/hoy.js';
import {
  agruparHoy, derivar, deshacer, esMia, estaAtrasada, idRenovacion, idReparacion, iniciarCaso, paraHoy, pideFecha, puedeDeshacer, puedeResponder, reprogramar, responder,
  rutaDelEnlace, sumarDias, textoRespuesta, tomar,
} from '../../domain/caru.js';
import { agrupar } from '../../domain/caru-calendario.js';
import { agenda, calendario, franja } from './carmencita-calendario.js';
import { alertasDe, datosDelPedido, deQuien, fichaConDireccion, pasoDePlanilla } from '../../domain/caru-ventas.js';
import { anticipadas, casoDeRenovacion, casoDeReparacion, problemaConArranque } from '../../domain/caru-motor.js';
import { armarFlujo, FLUJOS_V1, responsablePorDefecto } from '../../domain/caru-flujos.js';
import { accionesDelEditor, claveDe, deClave, montarEditor, olvidarBorradores, vistaFlujos } from './carmencita-flujos.js';
export { hayBorradoresSinGuardar } from './carmencita-flujos.js';
import { accionesDeVentas, botonPlanilla, vistaVentas } from './carmencita-ventas.js';
import { avisoServicios } from './servicios.js';
import { esAdmin } from '../../domain/permisos.js';
import {
  cancelarCaso, casosAbiertosDelServidor, correrMotor, crearCaso, deshacerRecordatorio, existeCaso, flujosDelServidor, guardarCambioTarea, guardarDeshacer,
  fichaDelServidor, guardarFechaArranqueCaru, guardarFlujos, guardarRespuesta, leadsDelServidor, leerParaActuar, pedirAyuda, tareasDelCaso,
} from '../../services/caru.js';
import { listarUsuarios } from '../../services/usuarios.js';
import { datos, verCaruCaso, verCaruCasos, verCaruCerrados, verCaruEquipo, verCaruFicha, verCaruFlujos, verCaruLeads } from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, periodoActual } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { botonVolver, linkContrato, linkPropiedad, linkRuta } from '../enlaces.js';
import { icon } from '../icons.js';
import { navegar } from '../historial.js';

const TANDA = 30;
const fallo = (e) => { console.error(e); aviso(e?.code ? mensajeAlGuardar(e) : e.message); };
const nombreDe = (d, uid) => d.equipo.find((u) => u.uid === uid)?.nombre || '—';
const grupoNombre = (d, g) => d.grupos[g]?.nombre || 'Grupo';
const contratoDe = (d, caso) => d.contratos.find((c) => c.id === caso?.contractId);
const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('carmencita')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const CARGANDO = '<div class="empty-state">Cargando…</div>';
const boton = (accion, id, texto, clase = '', extra = '') => `<button class="btn btn-sm ${clase}" data-accion="${accion}" data-id="${esc(id)}" ${extra}>${texto}</button>`;

// ---------- tarjeta de una tarea ----------
const cuando = (t, hoy) => {
  const hora = t.hora ? ' ' + t.hora : '';
  if (estaAtrasada(t, hoy)) return `<span class="badge badge-danger">Atrasada · ${isoATexto(t.vence)}</span>`;
  if (t.vence === hoy) return `<span class="badge badge-warn">Hoy${hora}</span>`;
  return `<span class="badge badge-neutral">${isoATexto(t.vence)}${hora}</span>`;
};

function enlaceDe(d, caso, paso) {
  if (!paso?.enlace) return '';
  const propertyId = contratoDe(d, caso)?.propertyId || d.arreglosAbiertos?.find((a) => a.id === caso.arregloId)?.propertyId;
  const ruta = rutaDelEnlace(paso.enlace, { propertyId }).slice(1);
  const nombre = { contratos: 'Contrato', arreglos: 'Arreglos', cobranzas: 'Cobranzas', aumentos: 'Aumentos', deudores: 'Deudores', propietarios: 'Propietarios', gastos: 'Gastos' };
  const texto = paso.enlace.liquidacion ? 'Ver liquidación' : `Ir a ${nombre[paso.enlace.modulo] || paso.enlace.modulo}`;
  return `<button class="btn btn-sm" data-nav="${esc(ruta)}">${texto} →</button>`;
}

function controles(t, paso) {
  if (paso.tipo === 'sino') {
    return boton('car-responder', t.id, 'Sí', 'btn-primary', 'data-valor="si"') + boton('car-responder', t.id, 'No', '', 'data-valor="no"');
  }
  if (paso.tipo === 'opciones') return paso.opciones.map((o) => boton('car-responder', t.id, esc(o.valor), '', `data-valor="${esc(o.valor)}"`)).join('');
  if (paso.tipo === 'tilde') return boton('car-responder', t.id, `${icon('check')}Hecho`, 'btn-primary', 'data-valor="tilde"');
  return boton('car-abrir', t.id, paso.tipo === 'checklist' ? 'Marcar la lista' : 'Responder', 'btn-primary');
}

function tarjeta(d, perfil, t, caso, { enCaso = false } = {}) {
  const paso = caso?.pasos?.find((p) => p.id === t.pasoId);
  const libre = !t.responsableUid;
  const puede = paso && puedeResponder(t, perfil, d.grupos);
  // el aviso de un adelanto tiene una sola acción, "Visto": no se reprograma ni se deriva
  const soloVisto = caso?.origen?.tipo === 'adelanto';
  const quien = libre ? `${esc(grupoNombre(d, t.grupo))} · sin tomar` : esc(nombreDe(d, t.responsableUid));
  return `<div class="card card-pad car-tarea ${t.alerta ? 'car-alerta' : ''}" data-tarea="${esc(t.id)}">
    <div class="car-cab"><div><b>${esc(enCaso ? t.titulo : caso?.titulo || t.titulo)}</b><span class="cell-sub">${enCaso ? '' : esc(t.titulo) + ' · '}${quien}</span></div>
      <div class="car-marcas">${t.alerta ? `<span class="badge badge-danger">${icon('alert')}Reprogramada ${t.reprogramaciones} veces</span>` : ''}${cuando(t, hoyIso())}</div></div>
    <div class="car-pregunta">${esc(t.pregunta)}</div>
    <div class="car-botones">${puede ? controles(t, paso) : ''}</div>
    <div class="car-botones car-secundarios">
      ${libre && esMia(t, perfil, d.grupos) ? boton('car-tomar', t.id, 'Tomar') : ''}
      ${!soloVisto && (esAdmin(perfil) || t.responsableUid === perfil.uid) ? boton('car-reprogramar', t.id, 'Reprogramar', 'btn-ghost') : ''}
      ${!soloVisto && esAdmin(perfil) ? boton('car-derivar', t.id, 'Derivar', 'btn-ghost') : ''}
      ${enCaso ? '' : `<button class="btn btn-sm btn-ghost" data-nav="/carmencita/${esc(t.casoId)}">Ver caso</button>`}
      ${caso ? enlaceDe(d, caso, paso) : ''}
      ${caso && pasoDePlanilla(caso.pasos) ? botonPlanilla(caso.id) : ''}
      ${soloVisto ? '' : boton('car-ayuda', t.id, 'Carmencita, esto me cuesta', 'btn-ghost')}
    </div>
  </div>`;
}

// ---------- Hoy ----------
// Lo que los flujos programados van a crear en los próximos 7 días.
function loQueViene(d, perfil) {
  if (d.errorCaruFlujos || d.errorCaruConfig || d.errorPagos) return { tareas: [], error: true };
  if (!d.caruFlujos || !d.caruConfigListo || !d.listo) return { tareas: [], cargando: true };
  try {
    return { tareas: anticipadas({ config: d.caruConfig, flujos: d.caruFlujos, contratos: d.contratos, propiedades: d.propiedades, casosAbiertos: d.caruCasos, usuario: perfil, usuarios: d.equipo, hoy: hoyIso() }) };
  } catch (e) {
    console.error('No se pudo calcular lo que viene', e);
    return { tareas: [], error: true };
  }
}
// Solo administrador: las tareas reprogramadas 3 veces, de cualquiera y venzan cuando venzan.
function alertas(d, casos, prefijo) {
  const lista = alertasDe(d.caruTareas);
  if (!lista.length) return '';
  return `<section id="${prefijo}Alertas"><h2 class="section-title car-titulo">Alertas (${lista.length})</h2><div class="card card-pad car-alerta">${lista.map((t) => `<div class="car-evento">
    <span><b>${esc(casos.get(t.casoId)?.titulo || t.titulo)}</b> · ${esc(t.pregunta)}</span><span class="cell-sub">${esc(t.responsableUid ? nombreDe(d, t.responsableUid) : grupoNombre(d, t.grupo))} · ${t.reprogramaciones} reprogramaciones · ${isoATexto(t.vence)}</span>
    <button class="btn btn-sm btn-ghost" data-nav="/carmencita/${esc(t.casoId)}">Ver caso</button></div>`).join('')}</div></section>`;
}

// Solo administrador: de quién son las tareas que se miran.
function selectorDeQuien(d, perfil, ver, enPanel) {
  const gente = [['', 'Mías'], ['todas', 'Todas'], ...d.equipo.filter((u) => u.activo && u.uid !== perfil.uid).map((u) => [u.uid, u.nombre])];
  return `<div class="car-barra"><label class="orden-wrap"><span>Ver las tareas</span><select ${enPanel ? 'data-car-quien id="caruPVer"' : 'data-filtro="ver" id="carVer"'}>${gente.map(([k, l]) => `<option value="${esc(k)}" ${k === ver ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>`;
}

// Lo que necesitan Hoy y la agenda del panel, o el cartel de por qué no se puede mostrar todavía.
function deHoy(d, perfil, quien, prefijo) {
  if (d.errorCaru || d.errorCaruCasos || d.errorEquipo) return { falta: vacio('No se pudieron leer las tareas', 'Revisá la conexión y volvé a entrar.') };
  if (!d.caruTareas || !d.caruCasos || !d.equipoListo) return { falta: CARGANDO };
  const hoy = hoyIso();
  const casos = new Map(d.caruCasos.map((c) => [c.id, c]));
  const ver = esAdmin(perfil) ? quien : '';
  const viene = loQueViene(d, perfil);
  const reales = deQuien(d.caruTareas, ver, perfil, d.grupos);
  const anunciadas = deQuien(viene.tareas, ver, perfil, d.grupos);
  const grupos = agrupar([...reales, ...anunciadas], { hoy, casos, flujos: d.caruFlujos || [] });
  // cuántas hay a la vista (atrasadas, de hoy y de los próximos 7 días)
  const cuantas = (tareas) => Object.values(agruparHoy(tareas, hoy)).reduce((s, x) => s + x.length, 0);
  const mias = cuantas(reales);
  const delEquipo = esAdmin(perfil) && !ver && !mias ? cuantas(d.caruTareas) : 0;
  const avisos = typeof Notification !== 'undefined' && Notification.permission === 'default'
    ? '<div class="note-banner info" style="margin-bottom:14px;"><div>Carmencita puede avisarte cuando te llega una tarea, mientras la app esté abierta. <button class="btn btn-sm" data-accion="car-avisos">Activar avisos del navegador</button></div></div>' : '';
  const motor = errorMotor ? `<div class="note-banner" style="margin-bottom:14px;" id="${prefijo}ErrorMotor">${icon('alert')}<div>No se pudieron preparar las tareas automáticas de hoy. Revisá la conexión. <button class="btn btn-sm" data-accion="car-motor">Reintentar</button></div></div>` : '';
  const sinFecha = esAdmin(perfil) && d.caruConfigListo && !d.caruConfig?.fechaArranque
    ? `<div class="note-banner info" style="margin-bottom:14px;">${icon('alert')}<div>Sin fecha de arranque, Carmencita no crea sola las tareas de cada semana, mes y renovación. <a data-nav="/configuracion" style="text-decoration:underline; cursor:pointer;">Cargarla en Configuración</a></div></div>` : '';
  const sinViene = viene.error ? `<div class="note-banner" style="margin-bottom:14px;">${icon('alert')}<div>No se pudo calcular lo que se crea en los próximos días. Revisá la conexión y volvé a entrar.</div></div>` : '';
  const enPanel = prefijo !== 'car';
  const delAdmin = esAdmin(perfil) ? selectorDeQuien(d, perfil, ver, enPanel) + alertas(d, casos, prefijo) : '';
  // "nada" solo se dice cuando se sabe: con lo que viene calculado y sin fallas
  let nada = '';
  if (delEquipo) {
    nada = `<div class="note-banner info car-del-equipo" id="${prefijo}DelEquipo"><div>No tenés tareas. Hay ${delEquipo} del equipo. <button type="button" class="btn btn-sm" ${enPanel ? 'data-car-ver="todas"' : 'data-param="ver" data-valor="todas"'}>Todas</button></div></div>`;
  } else if (!mias && !cuantas(anunciadas)) {
    nada = viene.cargando ? CARGANDO : viene.error || errorMotor ? '' : vacio(ver ? 'No hay tareas' : 'No tenés tareas', 'Nada para hoy ni para los próximos 7 días.');
  }
  return { hoy, casos, grupos, reales, delEquipo, nada, encabezado: motor + sinViene + sinFecha + avisos + avisoServicios(d, `${prefijo}Servicios`) + delAdmin };
}

// Las tareas de una tarjeta del calendario, para responderlas. Las que ya se respondieron salen de la lista.
function detalle(d, perfil, h, ids, volver) {
  const pedidas = new Set(ids.split(','));
  const lista = h.reales.filter((t) => pedidas.has(t.id) && t.estado === 'pendiente');
  return `<button type="button" class="back-link" data-car-grupo="">${icon('back')}${volver}</button>
    <section class="car-detalle">${lista.length ? lista.map((t) => tarjeta(d, perfil, t, h.casos.get(t.casoId))).join('') : vacio('No queda nada acá', 'Ya se respondieron o se pasaron a otra persona.')}</section>`;
}

// Hoy en pantalla completa: la franja de atrasadas y el calendario (o las tareas de la tarjeta que se abrió).
export function vistaHoy(d, perfil, params) {
  const h = deHoy(d, perfil, params.get('ver') || '', 'car');
  if (h.falta) return h.falta;
  const ids = params.get('g');
  if (ids) return h.encabezado + detalle(d, perfil, h, ids, 'Volver al calendario');
  return h.encabezado + h.nada + franja(d, h.grupos, h.casos, 'car') + calendario(d, h.grupos, h.casos, params);
}

// Hoy en el panel lateral: lo mismo, como agenda por día.
export function agendaPanel(d, perfil, { ver, grupo }) {
  const h = deHoy(d, perfil, ver, 'caruP');
  if (h.falta) return h.falta;
  if (grupo) return detalle(d, perfil, h, grupo, 'Volver a la agenda');
  return h.encabezado + (h.delEquipo ? h.nada : '') + franja(d, h.grupos, h.casos, 'caruP')
    + agenda(d, h.grupos, h.casos, 'caruP', h.hoy, sumarDias(h.hoy, 7)) + (h.delEquipo ? '' : h.nada);
}

// ¿El administrador no tiene nada propio pero el equipo sí?
export const soloDelEquipo = (d, perfil, ver) => !ver && !!deHoy(d, perfil, '', 'caruP').delEquipo;

// El panel: los casos abiertos, con el paso en el que está cada uno.
export function casosPanel(d) {
  if (d.errorCaru || d.errorCaruCasos || d.errorEquipo) return vacio('No se pudieron leer los casos', 'Revisá la conexión y volvé a entrar.');
  if (!d.caruTareas || !d.caruCasos || !d.equipoListo) return CARGANDO;
  const ms = (c) => c.creadoEn?.toMillis?.() ?? Date.now();
  const filas = [...d.caruCasos].sort((a, b) => ms(b) - ms(a)).map((c) => {
    const pasos = d.caruTareas.filter((t) => t.casoId === c.id && t.estado === 'pendiente')
      .map((t) => `${t.titulo} · ${t.responsableUid ? nombreDe(d, t.responsableUid) : grupoNombre(d, t.grupo)}`).join(' / ');
    return `<button type="button" class="caru-fila" data-nav="/carmencita/${esc(c.id)}"><b>${esc(c.titulo)}</b><span class="cell-sub">${esc(pasos || 'Sin paso pendiente')}</span></button>`;
  }).join('');
  return filas ? `<div id="caruPCasos">${filas}</div>` : vacio('No hay casos abiertos');
}

// ---------- Casos ----------
const ESTADO = { abierto: ['badge-info', 'Abierto'], cerrado: ['badge-ok', 'Terminado'], cancelado: ['badge-neutral', 'Cancelado'] };
const estadoDe = (c) => `<span class="badge ${ESTADO[c.estado]?.[0] || 'badge-neutral'}">${ESTADO[c.estado]?.[1] || esc(c.estado)}</span>${c.resultado ? ' ' + esc(c.resultado) : ''}`;
const fechaHora = (m) => fechaHoraArgentina(m) || 'recién';

function vistaCasos(d, params) {
  const terminados = params.get('e') === 'terminados';
  const lista = terminados ? d.caruCerrados : d.caruCasos;
  if (terminados ? d.errorCaruCerrados : d.errorCaruCasos) return vacio('No se pudieron leer los casos', 'Revisá la conexión y volvé a entrar.');
  const flujoId = params.get('flujo') || '';
  const flujos = d.caruFlujos || [];
  const pills = [['', 'Abiertos'], ['terminados', 'Terminados']].map(([k, l]) => `<button class="pill ${terminados === !!k ? 'active' : ''}" data-param="e" data-valor="${k}">${l}</button>`).join('');
  const filtro = `<label class="orden-wrap"><span>Flujo</span><select data-filtro="flujo" id="carFlujo"><option value="">Todos</option>${flujos.map((f) => `<option value="${esc(f.id)}" ${f.id === flujoId ? 'selected' : ''}>${esc(f.nombre)}</option>`).join('')}</select></label>`;
  const barra = `<div class="car-barra"><div class="pill-row">${pills}</div>${filtro}</div>`;
  if (!lista) return barra + CARGANDO;
  const ms = (c) => c.creadoEn?.toMillis?.() ?? Date.now();
  const visibles = lista.filter((c) => !flujoId || c.flujoId === flujoId).sort((a, b) => ms(b) - ms(a));
  const filas = visibles.map((c) => `<tr class="clickable" data-nav="/carmencita/${esc(c.id)}"><td class="cell-title">${esc(c.titulo)}</td><td>${esc(flujos.find((f) => f.id === c.flujoId)?.nombre || '—')}</td><td>${estadoDe(c)}</td><td class="tnum">${fechaHora(c.creadoEn)}</td></tr>`).join('');
  const mas = terminados && lista.length >= cuantos(params) ? `<button class="btn" data-param="n" data-valor="${cuantos(params) + TANDA}" style="margin-top:12px;">Ver más</button>` : '';
  return `${barra}<div class="table-wrap" id="carCasos">${visibles.length
    ? `<table><thead><tr><th>Caso</th><th>Flujo</th><th>Estado</th><th>Arrancado</th></tr></thead><tbody>${filas}</tbody></table>`
    : vacio(terminados ? 'No hay casos terminados' : 'No hay casos abiertos')}</div>${mas}`;
}
const cuantos = (params) => Math.max(TANDA, Number(params.get('n')) || TANDA);

function queDice(d, caso, e) {
  const paso = caso.pasos.find((p) => p.id === e.pasoId);
  const titulo = paso?.titulo || '';
  if (e.tipo === 'respuesta') return `${titulo}: ${textoRespuesta(paso, e.valor, d.equipo)}`;
  if (e.tipo === 'reprogramacion') return `${titulo}: reprogramada para el ${isoATexto(e.valor?.vence)}`;
  if (e.tipo === 'derivacion') return `${titulo}: derivada a ${nombreDe(d, e.valor)}`;
  if (e.tipo === 'toma') return `${titulo}: la tomó`;
  if (e.tipo === 'deshacer') return `${titulo}: deshizo la respuesta`;
  if (e.tipo === 'pedidoAyuda') return `${titulo}: "esto me cuesta"${e.valor ? ' — ' + e.valor : ''}`;
  if (e.tipo === 'cancelacion') return 'Canceló el caso';
  return e.tipo;
}

// el contrato, la propiedad y la venta de los que habla el caso
function deQueEs(d, caso) {
  const c = contratoDe(d, caso);
  const propertyId = c?.propertyId || d.arreglosAbiertos?.find((a) => a.id === caso.arregloId)?.propertyId;
  const lead = d.caruLeads?.find((l) => (l.casos || []).includes(caso.id));
  return [c && linkContrato(d, c, `N° ${c.numero || '—'}`), propertyId && linkPropiedad(d, propertyId), lead && linkRuta(`/carmencita?t=ventas&l=${lead.id}`, `Ficha de ${lead.direccion}`)].filter(Boolean);
}

function vistaCaso(d, perfil, id) {
  const volver = botonVolver(d, '/carmencita?t=casos');
  const c = d.caruCaso;
  if (c?.error || d.errorEquipo) return volver + vacio('No se pudo abrir el caso', 'Revisá la conexión, o es un caso que ve solo el administrador.');
  if (!c || c.id !== id || c.caso === undefined || !c.tareas || !c.eventos || !d.equipoListo) return volver + CARGANDO;
  const caso = c.caso;
  if (!caso) return volver + vacio('Ese caso no existe');
  const pendientes = c.tareas.filter((t) => t.estado === 'pendiente').sort((a, b) => a.vence.localeCompare(b.vence));
  const ms = (e) => e.en?.toMillis?.() ?? Date.now();
  const eventos = [...c.eventos].sort((a, b) => ms(a) - ms(b));
  // "Deshacer" va en la última respuesta de cada tarea que quedó hecha, y solo si el paso siguiente todavía no se respondió
  const ultimas = new Map(eventos.filter((e) => e.tipo === 'respuesta').map((e) => [e.tareaId, e.id]));
  const deshacible = (e) => {
    const t = c.tareas.find((x) => x.id === e.tareaId);
    return ultimas.get(e.tareaId) === e.id && t && caso.estado !== 'cancelado' && puedeDeshacer(t, perfil, new Date())
      && !c.tareas.some((x) => x.anteriorId === t.id && x.estado === 'hecha');
  };
  const filas = eventos.map((e) => `<div class="car-evento"><span class="cell-sub tnum">${fechaHora(e.en)} · ${esc(nombreDe(d, e.por))}</span><span>${esc(queDice(d, caso, e))}</span>${deshacible(e) ? boton('car-deshacer', e.tareaId, 'Deshacer', 'btn-ghost') : ''}</div>`).join('');
  return `${volver}
    <div class="page-head"><div><h1 class="page-title">${esc(caso.titulo)}</h1><div class="page-sub">${[estadoDe(caso), ...deQueEs(d, caso)].join(' · ')}</div></div>
      ${esAdmin(perfil) && caso.estado === 'abierto' ? boton('car-cancelar', caso.id, 'Cancelar caso', 'btn-ghost btn-danger') : ''}</div>
    <section id="carPendientes">${pendientes.map((t) => tarjeta(d, perfil, t, caso, { enCaso: true })).join('')}</section>
    <h2 class="section-title car-titulo">Lo que pasó</h2>
    <div class="card card-pad" id="carHistoria">
      <div class="car-evento"><span class="cell-sub tnum">${fechaHora(caso.creadoEn)} · ${esc(nombreDe(d, caso.creadoPor))}</span><span>Arrancó el caso</span></div>
      ${filas}</div>`;
}

// ---------- Nuevo ----------
const tituloArreglo = (d, a) => `${d.propiedades.find((p) => p.id === a.propertyId)?.direccion || 'Propiedad sin dirección'}: ${a.descripcion}`;

function vistaNuevo(d) {
  if (d.errorCaruFlujos || d.errorArreglosAbiertos) return vacio('No se pudieron leer los flujos', 'Revisá la conexión y volvé a entrar.');
  if (!d.caruFlujos || !d.arreglosAbiertos || !d.equipoListo || !d.listo) return CARGANDO;
  const activos = d.caruFlujos.filter((f) => f.activo);
  if (!activos.length) return vacio('Todavía no hay flujos cargados', 'El administrador los carga en la pestaña Flujos.');
  const manuales = activos.filter((f) => f.arranque === 'manual');
  const reparacion = activos.find((f) => f.arranque === 'reparacion');
  const tarjetas = manuales.map((f) => `<div class="card card-pad car-nuevo"><b>${esc(f.nombre)}</b>${boton('car-empezar', f.id, 'Empezar', 'btn-primary')}</div>`).join('');
  const arreglos = d.arreglosAbiertos.filter((a) => !a.anulado).map((a) => `<option value="${esc(a.id)}">${esc(tituloArreglo(d, a))}</option>`).join('');
  const rep = !reparacion ? '' : `<div class="card card-pad car-nuevo"><b>${esc(reparacion.nombre)}</b>
    ${arreglos ? `<div class="field"><label for="carArreglo">Arreglo</label><select id="carArreglo">${arreglos}</select></div>${boton('car-reparacion', reparacion.id, 'Empezar', 'btn-primary')}`
    : '<span class="cell-sub">No hay arreglos abiertos. Cargalo primero en Arreglos.</span>'}</div>`;
  return tarjetas + rep;
}

// ---------- pantalla ----------
const PESTANAS = [['hoy', 'Hoy'], ['casos', 'Casos'], ['nuevo', 'Nuevo'], ['ventas', 'Ventas'], ['flujos', 'Flujos', true]];
const pestanaDe = (params, perfil) => {
  const t = params.get('t') || 'hoy';
  return PESTANAS.some(([k, , soloAdmin]) => k === t && (!soloAdmin || esAdmin(perfil))) ? t : 'hoy';
};

function pestanaFlujos(d, params) {
  if (d.errorCaruFlujos || d.errorEquipo) return vacio('No se pudieron leer los flujos', 'Revisá la conexión y volvé a entrar.');
  if (!d.caruFlujos || !d.equipoListo) return CARGANDO;
  return vistaFlujos(d, params);
}

export function vista({ d, perfil, id, params }) {
  if (id) return vistaCaso(d, perfil, id);
  const t = pestanaDe(params, perfil);
  const pills = PESTANAS.filter(([, , soloAdmin]) => !soloAdmin || esAdmin(perfil)).map(([k, l]) => `<button class="pill ${t === k ? 'active' : ''}" data-param="t" data-valor="${k}">${l}</button>`).join('');
  const cuerpo = t === 'casos' ? vistaCasos(d, params) : t === 'nuevo' ? vistaNuevo(d) : t === 'flujos' ? pestanaFlujos(d, params) : t === 'ventas' ? vistaVentas(d, params) : vistaHoy(d, perfil, params);
  return `<div class="page-head"><div><h1 class="page-title">Carmencita</h1><div class="page-sub">Las tareas de cada trabajo, paso a paso.</div></div></div>
    <div class="pill-row" style="margin-bottom:16px;">${pills}</div>${cuerpo}`;
}

export function montar({ perfil, id, params, fichasEnPanel }) {
  const t = id ? null : pestanaDe(params, perfil);
  verCaruEquipo(true);
  verCaruCasos(true);
  verCaruFlujos(true); // Hoy los usa para anunciar lo que viene
  verCaruCerrados(t === 'casos' && params.get('e') === 'terminados' ? cuantos(params) : 0);
  verCaruCaso(id || null);
  verCaruLeads(t === 'ventas' || fichasEnPanel);
  verCaruFicha(t === 'ventas' ? params.get('l') : null);
  if (t === 'flujos') montarEditor();
}

// ---------- acciones sobre una tarea ----------
// Se lee del servidor antes de actuar: lo que se ve puede haber cambiado. Una acción por tarea a la vez.
const ocupadas = new Set();
async function sobreTarea(tareaId, hacer) {
  if (ocupadas.has(tareaId)) return false;
  ocupadas.add(tareaId);
  try {
    const leido = await leerParaActuar(tareaId);
    await hacer(leido);
    return true;
  } catch (e) {
    fallo(e);
    return false;
  } finally {
    ocupadas.delete(tareaId);
  }
}

const pasoDe = (caso, tarea) => caso.pasos.find((p) => p.id === tarea.pasoId);

function mensajeDe(r) {
  if (r.cierre) return `Listo. Caso terminado: ${r.cierre.resultado}`;
  if (r.siguiente) return `Listo. Sigue: ${r.siguiente.titulo}`;
  return `Anotado. Te lo vuelvo a preguntar el ${isoATexto(r.cambiosTarea.vence)}`;
}

function responderTarea(perfil, tareaId, valor, mas = {}, fichaId = null) {
  return sobreTarea(tareaId, async ({ tarea, caso, eventos }) => {
    const d = datos();
    const r = responder({ caso, tarea, valor, usuario: perfil, usuarios: d.equipo, grupos: d.grupos, hoy: hoyIso(), eventos, finContrato: contratoDe(d, caso)?.fin, ...mas });
    await guardarRespuesta({ tarea, caso, r, fichaId });
    // reprogramar no tiene "Deshacer": ya se confirmó eligiendo la fecha
    const volver = r.evento.tipo !== 'respuesta' ? null
      : r.cambiosTarea.estado === 'hecha' ? () => deshacerHecha(perfil, tareaId)
        : () => sobreTarea(tareaId, async ({ tarea: ahora }) => {
          if (ahora.estado !== 'pendiente' || ahora.vence !== r.cambiosTarea.vence) throw new Error('Esa tarea cambió después: ya no se puede deshacer');
          await deshacerRecordatorio(tarea);
          aviso('Volvió a como estaba');
        });
    aviso(mensajeDe(r), volver);
  });
}

function deshacerHecha(perfil, tareaId) {
  return sobreTarea(tareaId, async ({ tarea, caso, eventos }) => {
    const tareas = await tareasDelCaso(caso.id, esAdmin(perfil));
    const r = deshacer({ caso, tarea, tareas, usuario: perfil, ahora: new Date() });
    await guardarDeshacer({ tarea, caso, eventos, r });
    aviso('Respuesta deshecha');
  });
}

// ---------- ventanas ----------
// Un botón de ventana que escribe: si falla, la ventana queda abierta con lo escrito.
function alGuardar(box, id, hacer) {
  const ok = box.querySelector('#' + id);
  ok.onclick = async () => {
    ok.disabled = true;
    if (await hacer()) cerrarModal();
    else ok.disabled = false;
  };
}

const camposFechaHora = (idFecha, idHora) => `<div class="form-grid"><div class="field"><label for="${idFecha}">Fecha</label>${inputFecha(idFecha, '')}</div>
  <div class="field"><label for="${idHora}">Hora</label><input type="time" id="${idHora}"></div></div>`;

const opcionesUsuarios = (lista) => `<option value="">Elegí quién</option>${lista.map((u) => `<option value="${esc(u.uid)}">${esc(u.nombre)}</option>`).join('')}`;

function campoDe(c, valor = '') {
  const id = 'car_c_' + c.id;
  const etiqueta = `<label for="${id}">${esc(c.etiqueta)}${c.obligatorio ? ' *' : ''}</label>`;
  if (c.tipo === 'fecha') return `<div class="field">${etiqueta}${inputFecha(id, '')}</div>`;
  const tipo = c.tipo === 'numero' || c.tipo === 'monto' ? 'number' : c.tipo === 'telefono' ? 'tel' : 'text';
  return `<div class="field">${etiqueta}<input type="${tipo}" id="${id}" value="${esc(valor)}"></div>`;
}

const leerFechaCampo = (id) => { const f = fecha(id); return f === null ? campo(id) : f; };

function entrada(d, paso, previo = {}) {
  const una = (html) => `<div class="field"><label for="carValor">Respuesta</label>${html}</div>`;
  if (paso.tipo === 'formulario') return `<div class="form-grid">${paso.campos.map((c) => campoDe(c, previo[c.id])).join('')}</div>`;
  if (paso.tipo === 'checklist') return paso.items.map((i, n) => `<label class="car-item"><input type="checkbox" id="carItem${n}" value="${esc(i)}"> ${esc(i)}</label>`).join('');
  if (paso.tipo === 'fechaHora') return camposFechaHora('carValor', 'carHora');
  if (paso.tipo === 'fecha') return una(inputFecha('carValor', ''));
  if (paso.tipo === 'monto') return una('<input type="number" id="carValor" min="0" step="0.01">');
  if (paso.tipo === 'usuario') return una(`<select id="carValor">${opcionesUsuarios(d.equipo.filter((u) => u.activo))}</select>`);
  return una('<input type="text" id="carValor">');
}

function leerEntrada(paso, box) {
  if (paso.tipo === 'formulario') return Object.fromEntries(paso.campos.map((c) => [c.id, c.tipo === 'fecha' ? leerFechaCampo('car_c_' + c.id) : campo('car_c_' + c.id)]));
  if (paso.tipo === 'checklist') return [...box.querySelectorAll('.car-item input:checked')].map((i) => i.value);
  if (paso.tipo === 'fechaHora') {
    const f = leerFechaCampo('carValor');
    const h = campo('carHora');
    return f || h ? { fecha: f, hora: h } : '';
  }
  if (paso.tipo === 'fecha') return leerFechaCampo('carValor');
  return campo('carValor');
}

const buscarTarea = (d, id) => d.caruTareas?.find((t) => t.id === id) || d.caruCaso?.tareas?.find((t) => t.id === id);
const casoDe = (d, casoId) => d.caruCasos?.find((c) => c.id === casoId) || (d.caruCaso?.id === casoId ? d.caruCaso.caso : null);

async function abrir({ d, perfil, ds }) {
  const t = buscarTarea(d, ds.id);
  const caso = t && casoDe(d, t.casoId);
  const paso = caso && pasoDe(caso, t);
  if (!paso) { aviso('Esa tarea cambió. Volvé a mirar la lista.'); return; }
  // el Pedido de una tasación que ya tiene ficha sale con sus datos
  let previo = {};
  if (paso.crearLead && caso.leadId) {
    try {
      const ficha = await fichaDelServidor(caso.leadId);
      if (ficha) previo = datosDelPedido(ficha);
    } catch (e) { fallo(e); return; }
  }
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">${esc(t.pregunta)}</div>${entrada(d, paso, previo)}
    ${paso.crearLead ? '<div class="note-banner" id="carYaEsta" style="margin-top:12px;" hidden></div>' : ''}
    ${paso.opcional ? '<div class="cell-sub">Se puede dejar vacío.</div>' : ''}${botonesModal('Responder', 'carResponder')}`, paso.tipo === 'formulario');
  let avisada = null; // la ficha que ya se le mostró: el segundo "Responder" la confirma
  alGuardar(box, 'carResponder', async () => {
    const valor = leerEntrada(paso, box);
    let fichaId = null;
    if (paso.crearLead && !caso.leadId) {
      let ficha;
      try { ficha = fichaConDireccion(await leadsDelServidor(), valor.direccion); } catch (e) { fallo(e); return false; }
      if (ficha && avisada !== ficha.id) {
        avisada = ficha.id;
        const abierto = datos().caruCasos?.some((c) => c.leadId === ficha.id);
        const nota = box.querySelector('#carYaEsta');
        nota.hidden = false;
        nota.textContent = `Ya está en Ventas: ${ficha.direccion} (${ficha.contacto?.nombre || 'sin contacto'}).${abierto ? ' Ojo: ya tiene un caso abierto.' : ''} Si es la misma propiedad, tocá Responder otra vez y se agrega a esa ficha. Si es otra, corregí la dirección (por ejemplo, con piso y depto).`;
        return false;
      }
      fichaId = ficha?.id || null;
    }
    return responderTarea(perfil, t.id, valor, {}, fichaId);
  });
}

function responderBoton({ d, perfil, ds }) {
  const t = buscarTarea(d, ds.id);
  const caso = t && casoDe(d, t.casoId);
  const paso = caso && pasoDe(caso, t);
  if (!paso) { aviso('Esa tarea cambió. Volvé a mirar la lista.'); return; }
  const valor = ds.valor === 'tilde' ? true : ds.valor;
  if (!pideFecha(paso, t, valor)) { responderTarea(perfil, t.id, valor); return; }
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">¿Para cuándo la reprogramo?</div>${camposFechaHora('carNueva', 'carNuevaHora')}${botonesModal('Reprogramar', 'carReprogramar')}`);
  alGuardar(box, 'carReprogramar', () => responderTarea(perfil, t.id, valor, { fechaNueva: leerFechaCampo('carNueva'), horaNueva: campo('carNuevaHora') }));
}

function reprogramarModal({ perfil, ds }) {
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">Reprogramar</div>${camposFechaHora('carNueva', 'carNuevaHora')}
    <div class="cell-sub">A la tercera vez la tarea queda marcada en rojo.</div>${botonesModal('Reprogramar', 'carReprogramar')}`);
  alGuardar(box, 'carReprogramar', () => sobreTarea(ds.id, async ({ tarea }) => {
    const r = reprogramar({ tarea, fecha: leerFechaCampo('carNueva'), hora: campo('carNuevaHora'), usuario: perfil, hoy: hoyIso() });
    await guardarCambioTarea({ tarea, ...r });
    aviso(`Reprogramada para el ${isoATexto(r.cambiosTarea.vence)}`);
  }));
}

function tomarTarea({ perfil, ds }) {
  sobreTarea(ds.id, async ({ tarea }) => {
    await guardarCambioTarea({ tarea, ...tomar({ tarea, usuario: perfil, grupos: datos().grupos }) });
    aviso('La tarea es tuya');
  });
}

function derivarModal({ d, perfil, ds }) {
  const t = buscarTarea(d, ds.id);
  if (!t) return;
  const lista = d.equipo.filter((u) => u.activo && u.uid !== t.responsableUid && (!t.soloAdmin || u.rol === 'admin'));
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">Derivar la tarea</div>
    <div class="field"><label for="carA">A quién</label><select id="carA">${opcionesUsuarios(lista)}</select></div>${botonesModal('Derivar', 'carDerivar')}`);
  alGuardar(box, 'carDerivar', () => sobreTarea(ds.id, async ({ tarea }) => {
    const aUid = campo('carA');
    await guardarCambioTarea({ tarea, ...derivar({ tarea, aUid, usuario: perfil, usuarios: datos().equipo }) });
    aviso(`Derivada a ${nombreDe(datos(), aUid)}`);
  }));
}

function ayudaModal({ ds }) {
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">Carmencita, esto me cuesta</div>
    <div class="field"><label for="carAyuda">¿Qué te cuesta? (opcional)</label><input id="carAyuda" maxlength="200"></div>${botonesModal('Anotar', 'carAnotar')}`);
  alGuardar(box, 'carAnotar', () => sobreTarea(ds.id, async ({ tarea }) => {
    await pedirAyuda(tarea, campo('carAyuda'));
    aviso('Anotado. ¡Gracias!');
  }));
}

// ---------- motor diario ----------
// Corre en cada apertura de la app (los ids fijos evitan duplicar). Si falla, se avisa y se puede reintentar.
let intentado = null;
let corriendo = false;
let errorMotor = false;
let repetir = false;
export function motorSiHaceFalta(d, perfil) {
  const hoy = hoyIso();
  const { fechaArranque } = d.caruConfig || {};
  if (corriendo || !d.listo || !fechaArranque || fechaArranque > hoy) return;
  const clave = `${perfil.uid}|${hoy}|${fechaArranque}`;
  if (intentado === clave) return;
  intentado = clave;
  corriendo = true;
  correrMotor({ usuario: perfil, esAdministrador: esAdmin(perfil), contratos: d.contratos, propiedades: d.propiedades, hoy })
    .then(() => { errorMotor = false; })
    .catch((e) => {
      errorMotor = true;
      console.error(e);
      aviso('No se pudieron preparar las tareas automáticas de hoy. En Carmencita podés reintentar.');
    })
    .finally(() => {
      corriendo = false;
      if (repetir) { repetir = false; volverAIntentar(perfil); }
    });
}
// Después de guardar la fecha o los flujos (o a pedido): si está corriendo, se vuelve a intentar al terminar.
function volverAIntentar(perfil) {
  intentado = null;
  if (corriendo) repetir = true;
  else motorSiHaceFalta(datos(), perfil);
}

export function tarjetaConfiguracion(d) {
  const actual = d.caruConfig?.fechaArranque;
  const estado = d.errorCaruConfig ? 'No se pudo leer. Revisá la conexión y volvé a entrar.' : !d.caruConfigListo ? 'Cargando…'
    : actual ? `Arranca el <b>${isoATexto(actual)}</b>. Se puede pasar más adelante, nunca antes.` : '<b>Todavía no tiene fecha:</b> no crea tareas sola.';
  return `<div class="card card-pad" style="margin-top:16px;" id="cfgCaru">
    <div class="section-title" style="margin-bottom:4px;">Carmencita: fecha de arranque</div>
    <div class="page-sub" style="margin-bottom:12px;">Desde esa fecha crea sola la tarea de la semana y la del mes en curso (cuando llega su día) y las renovaciones de los contratos a 60 días o menos del final. ${estado}</div>
    ${d.caruConfigListo && !d.errorCaruConfig ? `<button class="btn" data-accion="car-fecha">${actual ? 'Cambiar la fecha' : 'Poner la fecha'}</button>` : ''}
  </div>`;
}

function fechaModal({ d, perfil }) {
  const actual = d.caruConfig?.fechaArranque || '';
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">Fecha de arranque de Carmencita</div>
    <div class="field"><label for="carFecha">Fecha</label>${inputFecha('carFecha', actual || hoyIso())}</div>
    <div class="cell-sub">No se puede adelantar después de guardada.</div>${botonesModal('Guardar', 'carFechaOk')}`);
  box.querySelector('#carFechaOk').onclick = () => {
    const nueva = fecha('carFecha');
    const problema = problemaConArranque(nueva, actual);
    if (problema) { aviso(problema); return; }
    confirmar(`¿Carmencita arranca el ${isoATexto(nueva)}? Después no se puede adelantar.`, async () => {
      try {
        await guardarFechaArranqueCaru(nueva);
        aviso('Fecha de arranque guardada');
        volverAIntentar(perfil);
      } catch (e) { fallo(e); }
    });
  };
}

// ---------- arrancar ----------
const irAlCaso = (casoId) => { navegar(`/carmencita/${casoId}`); };

// Pide confirmación y crea el caso. Con id fijo, si ya existe va directo.
function arrancar({ casoId, caso, tarea }) {
  confirmar(`¿Arrancar "${caso.titulo}"? Un caso arrancado solo lo cancela el administrador.`, async () => {
    try {
      const r = await crearCaso({ casoId, caso, tarea });
      aviso(r.creado ? 'Caso arrancado' : 'Ese caso ya estaba arrancado');
      irAlCaso(r.casoId);
    } catch (e) { fallo(e); }
  });
}

function empezar({ d, perfil, ds }) {
  const flujo = d.caruFlujos?.find((f) => f.id === ds.id);
  if (!flujo) return;
  const titulo = flujo.id === 'liquidaciones' ? `${flujo.nombre} – ${periodoLabel(periodoActual()).toLowerCase()}` : flujo.nombre;
  try {
    arrancar(iniciarCaso({ flujo, titulo, origen: { tipo: 'manual' }, usuario: perfil, usuarios: d.equipo, hoy: hoyIso() }));
  } catch (e) { fallo(e); }
}

// Reparación y renovación: se leen del servidor los flujos y lo ya arrancado (también desde Arreglos y desde el contrato).
async function arrancarConFlujo(arranque, casoId, armar) {
  try {
    if (await existeCaso(casoId)) { irAlCaso(casoId); return; }
    const [flujos, usuarios] = await Promise.all([flujosDelServidor(), listarUsuarios()]);
    const flujo = flujos.find((f) => f.arranque === arranque && f.activo);
    if (!flujo) { aviso('Todavía no está cargado ese flujo de Carmencita. Lo carga el administrador en Carmencita → Flujos.'); return; }
    arrancar(armar({ flujo, usuarios }));
  } catch (e) { fallo(e); }
}

function reparar(perfil, arreglo) {
  if (!arreglo) { aviso('Elegí el arreglo'); return; }
  const d = datos();
  arrancarConFlujo('reparacion', idReparacion(arreglo.id), ({ flujo, usuarios }) => casoDeReparacion({ flujo, arreglo, propiedades: d.propiedades, usuario: perfil, usuarios, hoy: hoyIso() }));
}

async function renovar({ d, perfil, ds }) {
  const contrato = d.contratos.find((c) => c.id === ds.id);
  if (!contrato?.fin || contrato.estado !== 'Activo') return;
  try {
    // una sola renovación abierta por contrato, aunque haya cambiado la fecha de fin
    const abierta = (await casosAbiertosDelServidor(esAdmin(perfil))).find((c) => c.origen?.tipo === 'renovacion' && c.contractId === contrato.id);
    if (abierta) { irAlCaso(abierta.id); return; }
  } catch (e) { fallo(e); return; }
  arrancarConFlujo('renovacion', idRenovacion(contrato.id, contrato.fin), ({ flujo, usuarios }) =>
    casoDeRenovacion({ flujo, contrato, propiedades: d.propiedades, usuario: perfil, usuarios, hoy: hoyIso() }));
}

// ---------- primera carga de los flujos ----------
function flujosModal({ d, perfil }) {
  const base = [['admin', 'El administrador'], ['grupo:administracion', 'Grupo Administración'], ...d.equipo.filter((u) => u.activo).map((u) => [`usuario:${u.uid}`, u.nombre])];
  const selector = (id, etiqueta, actual, lista) => `<div class="field"><label for="${id}">${esc(etiqueta)}</label><select id="${id}">${lista.map(([k, l]) => `<option value="${esc(k)}" ${k === actual ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  const filas = FLUJOS_V1.map((def) => selector('carR_' + def.id, def.nombre, claveDe(responsablePorDefecto(def)), base)).join('');
  const pedido = selector('carPedido', 'Tasación: quién carga el pedido', 'iniciador', [['iniciador', 'Quien la arranca'], ...base]);
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">Cargar los flujos</div>
    <div class="page-sub" style="margin-bottom:12px;">Quién se ocupa de cada uno. Después se cambia en cada flujo.</div>
    <div class="form-grid">${filas}${pedido}</div>${botonesModal('Cargar', 'carFlujosOk')}`, true);
  alGuardar(box, 'carFlujosOk', async () => {
    try {
      // lo que ya estuviera cargado no se pisa
      const hay = new Set((await flujosDelServidor()).map((f) => f.id));
      const quienPide = deClave(campo('carPedido'));
      await guardarFlujos(FLUJOS_V1.filter((def) => !hay.has(def.id)).map((def) => ({ id: def.id, ...armarFlujo(def, deClave(campo('carR_' + def.id)), quienPide) })));
      aviso('Flujos cargados');
      volverAIntentar(perfil);
      return true;
    } catch (e) { fallo(e); return false; }
  });
}

export const acciones = {
  'car-responder': responderBoton,
  'car-abrir': abrir,
  'car-reprogramar': reprogramarModal,
  'car-tomar': tomarTarea,
  'car-derivar': derivarModal,
  'car-ayuda': ayudaModal,
  'car-deshacer': ({ perfil, ds }) => deshacerHecha(perfil, ds.id),
  'car-cancelar': ({ ds }) => confirmar('¿Cancelar este caso? Sus tareas pendientes se cierran y no se puede volver atrás.', async () => {
    try { await cancelarCaso(ds.id); aviso('Caso cancelado'); } catch (e) { fallo(e); }
  }),
  'car-empezar': empezar,
  'car-reparacion': ({ d, perfil }) => reparar(perfil, d.arreglosAbiertos?.find((a) => a.id === campo('carArreglo'))),
  'car-seguir': ({ d, perfil, ds }) => reparar(perfil, d.arreglos?.find((a) => a.id === ds.id)),
  'car-renovacion': renovar,
  'car-fecha': fechaModal,
  'car-motor': ({ perfil }) => volverAIntentar(perfil),
  'car-flujos': flujosModal,
  ...accionesDeVentas,
  ...accionesDelEditor((perfil) => volverAIntentar(perfil)),
  'car-avisos': async () => {
    const permiso = await Notification.requestPermission();
    aviso(permiso === 'granted' ? 'Avisos activados' : 'El navegador no permitió los avisos');
  },
};

// ---------- número del botón y avisos ----------
export const cuantasHoy = (d, perfil) => (d.caruTareas ? paraHoy(d.caruTareas, perfil, d.grupos, hoyIso()).length : 0);

// Avisa las tareas mías que llegan después de la primera lectura y que no escribí yo.
let conocidas = null;
let conocidasDe = null;
// los avisos del navegador que se mostraron: se cierran cuando se va el usuario
const mostrados = [];
export const olvidarAvisos = () => { conocidas = null; conocidasDe = null; mostrados.splice(0).forEach((n) => n.close()); olvidarBorradores(); };
export function avisarTareasNuevas(d, perfil) {
  if (!d.caruTareas) return;
  const mias = d.caruTareas.filter((t) => esMia(t, perfil, d.grupos));
  const clave = `${perfil.uid}|${d.caruTareasDe}`;
  const nuevas = clave === conocidasDe ? mias.filter((t) => !conocidas.has(t.id) && t.actualizadoPor !== perfil.uid) : [];
  if (clave !== conocidasDe) { conocidas = new Set(); conocidasDe = clave; }
  mias.forEach((t) => conocidas.add(t.id));
  if (!nuevas.length) return;
  const texto = nuevas.length === 1 ? `${nuevas[0].titulo}: ${nuevas[0].pregunta}` : `Tenés ${nuevas.length} tareas nuevas`;
  aviso('Carmencita — ' + texto);
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try { mostrados.push(new Notification('Carmencita', { body: texto })); } catch (e) { console.error('El navegador no pudo mostrar el aviso', e); }
  }
}
