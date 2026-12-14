// Carmencita → Ventas (todos): la memoria de ventas, con sus casos y notas. No son propiedades (PROJECT_RULES 23).
// Y la planilla para completar a mano en la visita.
import { esc, isoATexto } from '../../domain/formato.js';
import { iniciarCaso, respuestasDeCaso } from '../../domain/caru.js';
import { flujoDeTasacion, pasoDePlanilla } from '../../domain/caru-ventas.js';
import { agregarNota, flujosDelServidor, reactivarFicha } from '../../services/caru.js';
import { listarUsuarios } from '../../services/usuarios.js';
import { datos } from '../../services/datos.js';
import { aviso, campo, confirmar, docFoot, docHead, hoyIso, imprimir } from '../base.js';
import { icon } from '../icons.js';

const ESTADOS = [['activo', 'Activos', 'badge-info', 'Activo'], ['inactivo', 'Inactivos', 'badge-neutral', 'Inactivo'], ['convertido', 'Convertidos', 'badge-ok', 'Convertido']];
const ORIGEN = { tasacion: 'Tasación', manual: 'A mano' };
const CASO = { abierto: 'Abierto', cerrado: 'Terminado', cancelado: 'Cancelado' };
const insignia = (e) => { const x = ESTADOS.find(([k]) => k === e); return `<span class="badge ${x?.[2] || 'badge-neutral'}">${x?.[3] || esc(e)}</span>`; };
const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('carmencita')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const CARGANDO = '<div class="empty-state">Cargando…</div>';
const contactoDe = (f) => [f.contacto?.nombre, f.contacto?.telefono].filter(Boolean).join(' · ') || '—';
const fechaHora = (m) => {
  const x = typeof m?.toDate === 'function' ? m.toDate() : null;
  return x ? `${x.toLocaleDateString('es-AR')} ${x.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}` : 'recién';
};
export const botonPlanilla = (casoId, clase = 'btn-ghost') => `<button class="btn btn-sm ${clase}" data-accion="car-planilla" data-id="${esc(casoId)}">${icon('doc')}Imprimir planilla de visita</button>`;

// ---------- lista y ficha ----------
function lista(d, params) {
  const estado = ESTADOS.some(([k]) => k === params.get('estado')) ? params.get('estado') : 'activo';
  const cuantos = (k) => d.caruLeads.filter((f) => f.estado === k).length;
  const pills = ESTADOS.map(([k, l]) => `<button class="pill ${estado === k ? 'active' : ''}" data-param="estado" data-valor="${k}">${l} (${cuantos(k)})</button>`).join('');
  const filas = d.caruLeads.filter((f) => f.estado === estado).sort((a, b) => String(a.direccion).localeCompare(String(b.direccion), 'es'))
    .map((f) => `<tr class="clickable" data-nav="/carmencita?t=ventas&l=${esc(f.id)}"><td class="cell-title">${esc(f.direccion)}</td><td>${esc(contactoDe(f))}</td><td>${esc(ORIGEN[f.origen] || f.origen)}</td><td>${esc(f.motivo || '—')}</td><td>${insignia(f.estado)}</td></tr>`).join('');
  return `<div class="pill-row" style="margin-bottom:14px;">${pills}</div><div class="table-wrap" id="carVentas">${filas
    ? `<table><thead><tr><th>Dirección</th><th>Contacto</th><th>Origen</th><th>Motivo</th><th>Estado</th></tr></thead><tbody>${filas}</tbody></table>`
    : vacio('No hay fichas acá', 'Se crean solas al cargar el Pedido de una tasación.')}</div>`;
}

function ficha(d, id) {
  const volver = `<button class="back-link" data-nav="/carmencita?t=ventas">${icon('back')}Volver a Ventas</button>`;
  const f = d.caruLeads.find((x) => x.id === id);
  if (!f) return volver + vacio('Esa ficha no existe');
  const x = d.caruFicha;
  if (x?.error || d.errorEquipo) return volver + vacio('No se pudo abrir la ficha', 'Revisá la conexión y volvé a entrar.');
  if (!x || x.id !== id || !x.casos || !x.notas || !d.equipoListo) return volver + CARGANDO;
  const ms = (c) => (c.creadoEn || c.en)?.toMillis?.() ?? Date.now();
  const casos = [...x.casos].sort((a, b) => ms(b) - ms(a)).map((c) => `<div class="car-evento"><span class="cell-sub tnum">${fechaHora(c.creadoEn)}</span><span><b>${esc(c.titulo)}</b> · ${CASO[c.estado] || esc(c.estado)}${c.resultado ? ': ' + esc(c.resultado) : ''}</span>
    <button class="btn btn-sm btn-ghost" data-nav="/carmencita/${esc(c.id)}">Ver caso</button>${c.estado === 'abierto' && pasoDePlanilla(c.pasos) ? botonPlanilla(c.id) : ''}</div>`).join('');
  // los que la ficha anota y este usuario no puede leer
  const ocultos = (f.casos || []).filter((c) => !x.casos.some((y) => y.id === c)).map(() => '<div class="car-evento"><span class="cell-sub">Un caso que ve solo el administrador</span></div>').join('');
  const nombre = (uid) => d.equipo.find((u) => u.uid === uid)?.nombre || '—';
  const notas = [...x.notas].sort((a, b) => ms(a) - ms(b)).map((n) => `<div class="car-evento"><span class="cell-sub tnum">${fechaHora(n.en)} · ${esc(nombre(n.por))}</span><span>${esc(n.texto)}</span></div>`).join('');
  return `${volver}
    <div class="page-head"><div><h1 class="page-title">${esc(f.direccion)}</h1><div class="page-sub">${insignia(f.estado)}</div></div>
      ${f.estado !== 'activo' ? `<button class="btn btn-primary" data-accion="car-reactivar" data-id="${esc(f.id)}">Reactivar y tasar de nuevo</button>` : ''}</div>
    <div class="card card-pad" id="carFicha"><div class="car-evento"><span class="cell-sub">Contacto</span><span>${esc(contactoDe(f))}</span></div>
      <div class="car-evento"><span class="cell-sub">Origen</span><span>${esc(ORIGEN[f.origen] || f.origen)}</span></div>
      <div class="car-evento"><span class="cell-sub">Motivo</span><span>${esc(f.motivo || '—')}</span></div></div>
    <h2 class="section-title car-titulo">Casos</h2><div class="card card-pad" id="carFichaCasos">${casos}${ocultos || ''}${casos || ocultos ? '' : '<span class="cell-sub">Sin casos.</span>'}</div>
    <h2 class="section-title car-titulo">Notas</h2><div class="card card-pad" id="carFichaNotas">${notas || '<span class="cell-sub">Todavía no hay notas.</span>'}
      <div class="car-botones" style="margin-top:12px;"><input type="text" id="carNota" maxlength="500" aria-label="Nota" placeholder="Anotá lo que haya que recordar" style="flex:1; min-width:200px;">
      <button class="btn btn-sm btn-primary" data-accion="car-nota" data-id="${esc(f.id)}">Agregar nota</button></div></div>`;
}

// El panel lateral: las fichas en una lista corta, los activos primero.
export function ventasPanel(d) {
  if (d.errorCaruLeads) return vacio('No se pudo leer la memoria de ventas', 'Revisá la conexión y volvé a entrar.');
  if (!d.caruLeads) return CARGANDO;
  const orden = (f) => ESTADOS.findIndex(([k]) => k === f.estado);
  const filas = [...d.caruLeads].sort((a, b) => orden(a) - orden(b) || String(a.direccion).localeCompare(String(b.direccion), 'es'))
    .map((f) => `<button type="button" class="caru-fila" data-nav="/carmencita?t=ventas&l=${esc(f.id)}"><b>${esc(f.direccion)}</b><span class="cell-sub">${esc(f.contacto?.nombre || 'Sin contacto')} ${insignia(f.estado)}</span></button>`).join('');
  return filas ? `<div id="caruPVentas">${filas}</div>` : vacio('No hay fichas todavía', 'Se crean solas al cargar el Pedido de una tasación.');
}

export function vistaVentas(d, params) {
  if (d.errorCaruLeads) return vacio('No se pudo leer la memoria de ventas', 'Revisá la conexión y volvé a entrar.');
  if (!d.caruLeads) return CARGANDO;
  const id = params.get('l');
  return id ? ficha(d, id) : lista(d, params);
}

// ---------- planilla de visita (A4, para completar a mano) ----------
const renglon = (etiqueta, valor = '') => `<tr><td style="width:38%; height:30px;">${esc(etiqueta)}</td><td>${esc(valor)}</td></tr>`;

function imprimirPlanilla({ d, ds }) {
  const c = d.caruCaso?.id === ds.id ? d.caruCaso : null;
  const caso = c?.caso || d.caruCasos?.find((x) => x.id === ds.id) || d.caruFicha?.casos?.find((x) => x.id === ds.id);
  const paso = caso && pasoDePlanilla(caso.pasos);
  if (!paso) { aviso('Ese caso cambió. Volvé a mirarlo.'); return; }
  const respuestas = c?.eventos ? respuestasDeCaso(c.eventos) : {};
  const ficha_ = d.caruLeads?.find((f) => f.id === caso.leadId);
  const pedido = respuestas[caso.pasos.find((p) => p.crearLead)?.id] || {};
  const visita = respuestas[caso.pasos.find((p) => p.tipo === 'fechaHora')?.id];
  const direccion = ficha_?.direccion || pedido.direccion || String(caso.titulo).split(' – ').slice(1).join(' – ');
  imprimir([`${docHead('Planilla de visita', esc(direccion))}
    <table><tbody>${renglon('Dirección', direccion)}${renglon('Contacto', ficha_?.contacto?.nombre || pedido.nombre)}${renglon('Teléfono', ficha_?.contacto?.telefono || pedido.telefono)}
    ${renglon('Fecha y hora de la visita', visita?.fecha ? `${isoATexto(visita.fecha)} ${visita.hora || ''}` : '')}</tbody></table>
    <table style="margin-top:14px;"><thead><tr><th>${esc(paso.titulo)}</th><th>Completar</th></tr></thead><tbody>${paso.campos.map((x) => renglon(x.etiqueta)).join('')}</tbody></table>${docFoot()}`]);
}

// ---------- notas y reactivar ----------
async function anotar({ ds }) {
  const input = document.getElementById('carNota');
  const texto = campo('carNota');
  if (!texto) { aviso('Escribí la nota'); return; }
  input.value = ''; // antes de escribir: si la pantalla se redibuja, no queda la nota en el campo
  try {
    await agregarNota(ds.id, texto);
    aviso('Nota agregada');
  } catch (e) {
    console.error(e);
    aviso('No se pudo guardar la nota. Revisá la conexión y probá de nuevo.');
    const otra = document.getElementById('carNota');
    if (otra && !otra.value) otra.value = texto;
  }
}

function reactivar({ perfil, ds }) {
  const f = datos().caruLeads?.find((x) => x.id === ds.id);
  if (!f) return;
  confirmar(`¿Reactivar "${f.direccion}" y arrancar una tasación nueva?`, async () => {
    try {
      const [flujos, usuarios] = await Promise.all([flujosDelServidor(), listarUsuarios()]);
      const flujo = flujoDeTasacion(flujos);
      if (!flujo) { aviso('No hay un flujo de tasación activo. Lo revisa el administrador en Carmencita → Flujos.'); return; }
      const { caso, tarea } = iniciarCaso({ flujo, titulo: `${flujo.nombre} – ${f.direccion}`, origen: { tipo: 'manual' }, usuario: perfil, usuarios, hoy: hoyIso() });
      const r = await reactivarFicha({ leadId: f.id, caso, tarea });
      if (!r.creado) { aviso('Esa ficha ya está activa'); return; }
      aviso('Tasación arrancada');
      location.hash = `#/carmencita/${r.casoId}`;
    } catch (e) {
      console.error(e);
      aviso(e.code ? 'No se pudo reactivar. Revisá la conexión y probá de nuevo.' : e.message);
    }
  });
}

export const accionesDeVentas = { 'car-planilla': imprimirPlanilla, 'car-nota': anotar, 'car-reactivar': reactivar };
