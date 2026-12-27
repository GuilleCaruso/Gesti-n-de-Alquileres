// Servicios para pagar: el aviso (Inicio, Hoy de Carmencita y esta pantalla) y la carga de quién paga cada servicio.
import { coincide } from '../../domain/busqueda.js';
import { compararTexto, nombreCompleto } from '../../domain/consultas.js';
import { esc, isoATexto, periodoLabel } from '../../domain/formato.js';
import { todoParaPagar } from '../../domain/cierre.js';
import { esMarcaDePago, familiarDe } from '../../domain/familia.js';
import { diaArgentina } from '../../domain/hoy.js';
import {
  armarNoVino, campoNumero, conServicio, DIA_POR_DEFECTO, eleccionDe, faltanConfigurar, nombreServicio, numeroDeCuenta, PAGA_SERVICIO, servicioDe, serviciosDe, textoVence, TIPOS_FIJOS,
} from '../../domain/servicios.js';
import { actualizar, anularNoVino, datos, guardarNoVino } from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, cerrarModal, hoyIso, intentar, lupa } from '../base.js';
import { rutaCuentaCorriente } from '../../domain/rutas.js';
import { linkPropiedad, linkPropietario, linkRuta } from '../enlaces.js';
import { icon } from '../icons.js';
import { cargaModal } from './familia.js';
import { gastoModal } from './gastos.js';

const avisoFamilia = (d) => (d.errorFamilia ? `<div class="note-banner">${icon('alert')}<div>No se pudieron leer los gastos fijos de las cuentas de la familia: acá pueden faltar. Revisá la conexión y volvé a entrar.</div></div>` : '');
const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('servicios')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const NO_SE_LEYO = 'No se pudieron leer los servicios para pagar. Revisá la conexión y volvé a entrar.';

// null: todavía no se leyó (nunca se dice "falta pagar" sin saber lo que ya se pagó). Los gastos fijos de la familia, recién
// con sus pedidos leídos: si no, se ofrecería pagar de nuevo algo ya pedido.
export const paraPagar = (d) => (d.serviciosListos && d.listo ? todoParaPagar({ propiedades: d.propiedades, contratos: d.contratos, gastos: d.gastosServicios, noVino: d.serviciosNoVino, boletasServicios: d.boletasServicios, familiares: d.familiaLista && !d.errorFamilia ? d.familiares : [] }, hoyIso()) : null);

// Un gasto fijo de las cuentas de la familia. Con el pago ya pedido, no se ofrece pagarlo otra vez.
function filaFamilia(d, x, hoy) {
  const pedido = d.pedidosFamilia.some((r) => r.fijoId === x.fijoId && r.periodoFijo === x.periodo);
  const de = `data-clave="${esc(x.clave)}" data-periodo="${x.periodo}"`;
  return `<div class="srv-fila" data-servicio="${esc(x.clave)}" data-mes="${x.periodo}">
    <div class="srv-que"><b>${linkRuta(rutaCuentaCorriente(d, x.personaId), nombreCompleto(d.personas.find((p) => p.id === x.personaId)))}</b><span>${esc(x.nombre)} · cuentas de la familia</span></div>
    <span class="badge badge-${x.atrasado ? 'danger' : 'warn'}">${esc(textoVence(x, hoy))}</span>
    <div class="srv-botones">${pedido ? '<span class="badge badge-warn">Pendiente de aprobar</span>' : `<button class="btn btn-sm btn-primary" data-accion="servicio-pagar" ${de}>Cargar pago</button><button class="btn btn-sm" data-accion="servicio-no-vino" ${de}>${x.periodo === hoy.slice(0, 7) ? 'Este mes no vino' : `No vino en ${esc(periodoLabel(x.periodo).toLowerCase())}`}</button>`}</div></div>`;
}

function filaAviso(d, x) {
  const hoy = hoyIso();
  const dir = d.propiedades.find((p) => p.id === x.propertyId)?.direccion || '';
  if (x.personaId) return filaFamilia(d, x, hoy);
  const datosBoton = `data-clave="${esc(x.clave)}" data-periodo="${x.periodo}"`;
  return `<div class="srv-fila" data-servicio="${esc(x.clave)}" data-mes="${x.periodo}">
    <div class="srv-que"><b>${linkPropiedad(d, x.propertyId)}</b><span>${esc(x.nombre)} · ${x.nro ? `N° de cuenta ${esc(x.nro)}` : 'sin N° de cuenta cargado'}${x.desocupada ? ' · desocupada: a cargo del propietario' : ''}</span></div>
    <span class="badge badge-${x.atrasado ? 'danger' : 'warn'}">${esc(textoVence(x, hoy))}</span>
    <div class="srv-botones"><button class="btn btn-sm btn-primary" data-accion="servicio-pagar" ${datosBoton} aria-label="Cargar pago de ${esc(x.nombre)}, ${esc(dir)}">Cargar pago</button>
      ${x.desocupada ? `<button class="btn btn-sm" data-accion="calcular-boleta" data-propiedad="${esc(x.propertyId)}" data-servicio="${esc(x.clave.slice(x.propertyId.length + 1))}">Calcular boleta</button>` : ''}
      <button class="btn btn-sm" data-accion="servicio-no-vino" ${datosBoton}>${x.periodo === hoy.slice(0, 7) ? 'Este mes no vino' : `No vino en ${esc(periodoLabel(x.periodo).toLowerCase())}`}</button></div></div>`;
}

// La tarjeta de Inicio y de Hoy. Sin nada para pagar no aparece.
const EN_TARJETA = 5;
export function avisoServicios(d, id) {
  if (d.errorServicios) return `<div class="note-banner" id="${id}">${icon('alert')}<div>${NO_SE_LEYO}</div></div>`;
  const lista = paraPagar(d);
  if (!lista?.length) return avisoFamilia(d);
  return `${avisoFamilia(d)}<section class="card card-pad srv-tarjeta" id="${id}"><div class="ini-cab" data-nav="/servicios"><h2 class="section-title">Servicios para pagar (${lista.length})</h2></div>
    ${lista.slice(0, EN_TARJETA).map((x) => filaAviso(d, x)).join('')}
    ${lista.length > EN_TARJETA ? `<button class="ini-link" data-nav="/servicios">Ver los ${lista.length} →</button>` : ''}</section>`;
}

// ---------- pantalla ----------
const pestanas = (t) => `<div class="pill-row" style="margin-bottom:16px;">${[['', 'Para pagar'], ['configurar', 'Configurar']].map(([k, l]) => `<button class="pill ${t === k ? 'active' : ''}" data-param="t" data-valor="${k}">${l}</button>`).join('')}</div>`;

function vistaParaPagar(d) {
  if (d.errorServicios) return vacio('No se pudieron leer los servicios', 'Revisá la conexión y volvé a entrar.');
  const lista = paraPagar(d);
  if (!lista) return '<div class="empty-state">Cargando…</div>';
  const quien = (uid) => d.equipo.find((u) => u.uid === uid)?.nombre || '—';
  const marcas = d.serviciosNoVino.filter((x) => !x.anulado && !esMarcaDePago(x)).sort((a, b) => b.periodo.localeCompare(a.periodo));
  const configurado = d.propiedades.some((p) => serviciosDe(p).length);
  return `${avisoFamilia(d)}<div class="card card-pad" id="serviciosLista">${lista.length ? lista.map((x) => filaAviso(d, x)).join('')
    : vacio('No hay servicios para pagar', configurado ? 'Cada uno aparece desde el día elegido y sigue hasta que se carga el pago.' : 'Todavía no se configuró ninguno: entrá en <b>Configurar</b> y elegí quién paga cada servicio.')}</div>
    ${marcas.length ? `<div class="section-title" style="margin:20px 0 10px;">Marcados como que no vinieron</div><div class="card card-pad" id="serviciosNoVinieron">${marcas.map((x) => `<div class="srv-fila"><div class="srv-que"><b>${x.propertyId ? linkPropiedad(d, x.propertyId) : esc(x.nombre)}</b><span>${x.propertyId ? esc(x.nombre) + ' · ' : ''}${esc(periodoLabel(x.periodo).toLowerCase())} · lo marcó ${esc(quien(x.por))}${x.en ? ' el ' + isoATexto(diaArgentina(x.en)) : ''}</span></div>
      <button class="btn btn-sm" data-accion="servicio-si-vino" data-id="${esc(x.id)}">Deshacer</button></div>`).join('')}</div>` : ''}`;
}

const opciones = (elegido, vacia = 'Sin configurar') => `<option value="">${vacia}</option>${[['no', 'No tiene'], ...PAGA_SERVICIO].map(([k, l]) => `<option value="${k}" ${k === elegido ? 'selected' : ''}>${l}</option>`).join('')}`;
const inputDia = (id, dia, extra = '') => `<input type="number" id="${id}" class="srv-dia" min="1" max="28" value="${dia || DIA_POR_DEFECTO}" aria-label="Día de aviso" title="Día del mes en que avisa (1 a 28)" ${extra}>`;

function celda(pr, tipo) {
  const s = servicioDe(pr, tipo);
  const e = eleccionDe(s);
  const de = `data-propiedad="${esc(pr.id)}" data-tipo="${tipo}"`;
  return `<td class="srv-celda"><select id="srv_${esc(pr.id)}_${tipo}" class="${e ? '' : 'srv-falta'}" aria-label="${tipo}, ${esc(pr.direccion || '')}" ${de} data-que="eleccion">${opciones(e, '—')}</select>${e === 'inmobiliaria' ? inputDia(`srvDia_${pr.id}_${tipo}`, s.dia, `${de} data-que="dia"`) : ''}</td>`;
}

function vistaConfigurar(d, params) {
  if (!d.listo) return '<div class="empty-state">Cargando…</div>';
  const dueno = (pr) => nombreCompleto(d.personas.find((p) => p.id === pr.ownerId)) || 'Sin propietario';
  const activas = d.propiedades.filter((p) => p.estado !== 'Baja');
  const due = params.get('due') || '';
  const q = params.get('q') || '';
  const solo = params.get('ver') === 'faltan';
  const lista = activas.filter((p) => (!due || p.ownerId === due) && (!q || coincide(q, p.direccion, p.localidad, dueno(p))) && (!solo || faltanConfigurar(p).length))
    .sort((a, b) => compararTexto(a.direccion, b.direccion));
  const faltan = activas.filter((p) => faltanConfigurar(p).length).length;
  const duenos = [...new Map(activas.filter((p) => p.ownerId).map((p) => [p.ownerId, dueno(p)]))].sort((a, b) => compararTexto(a[1], b[1]));
  return `<div class="note-banner info" style="margin-bottom:14px;">${icon('alert')}<div>Elegí quién paga cada servicio: se guarda solo. Si lo paga la inmobiliaria, poné el día del mes (1 a 28) en que hay que avisar. Avisa desde la próxima vez que llegue ese día.</div></div>
    <div style="display:flex; gap:14px; flex-wrap:wrap; align-items:center; margin-bottom:16px;">
      <div class="search-wrap" style="max-width:300px;">${lupa}<input class="search-input" data-filtro="q" id="srvBuscar" placeholder="Buscar dirección..." value="${esc(q)}"></div>
      <label class="orden-wrap"><span>Propietario</span><select id="srvPropietario" data-filtro="due"><option value="">Todos</option>${duenos.map(([k, l]) => `<option value="${esc(k)}" ${k === due ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <div class="pill-row"><button class="pill ${solo ? '' : 'active'}" data-param="ver" data-valor="">Todas</button><button class="pill ${solo ? 'active' : ''}" id="srvFaltan" data-param="ver" data-valor="faltan">Sin configurar (${faltan})</button></div>
    </div>
    <div class="table-wrap" id="serviciosTabla">${lista.length ? `<table><thead><tr><th>Propiedad</th>${TIPOS_FIJOS.map((t) => `<th>${t}</th>`).join('')}<th>Otros</th></tr></thead><tbody>${lista.map((p) => `<tr>
      <td><div class="cell-title">${linkPropiedad(d, p.id)}</div><div class="cell-sub">${linkPropietario(d, p.ownerId)}</div></td>${TIPOS_FIJOS.map((t) => celda(p, t)).join('')}
      <td><button class="btn btn-sm btn-ghost" data-accion="servicios-propiedad" data-id="${esc(p.id)}">${serviciosDe(p).filter((s) => s.tipo === 'Otro').map((s) => esc(nombreServicio(s))).join(', ') || 'Agregar'}</button></td></tr>`).join('')}</tbody></table>`
      : vacio(solo ? 'No queda ninguna sin configurar' : 'No encontramos propiedades')}</div>`;
}

export function vista({ d, params }) {
  const t = params.get('t') === 'configurar' ? 'configurar' : '';
  return `<div class="page-head"><div><h1 class="page-title">Servicios</h1><div class="page-sub">Qué servicios tiene cada propiedad, quién los paga y cuáles hay que pagar.</div></div></div>
    ${pestanas(t)}${t ? vistaConfigurar(d, params) : vistaParaPagar(d)}`;
}

export function montar() {
  const tabla = document.getElementById('serviciosTabla');
  if (!tabla) return;
  tabla.onchange = async (e) => {
    const { propiedad, tipo, que } = e.target.dataset;
    const pr = datos().propiedades.find((p) => p.id === propiedad);
    if (!pr) return;
    const antes = serviciosDe(pr);
    const eleccion = que === 'dia' ? 'inmobiliaria' : e.target.value;
    let servicios;
    try { servicios = conServicio(antes, { tipo, eleccion, ...(que === 'dia' ? { dia: e.target.value } : {}) }, hoyIso()); } catch (err) {
      aviso(err.message);
      e.target.value = servicioDe(pr, tipo)?.dia || DIA_POR_DEFECTO;
      return;
    }
    const ok = await intentar(() => actualizar('propiedades', pr.id, { servicios }), `${tipo} guardado`, () => intentar(() => actualizar('propiedades', pr.id, { servicios: antes }), 'Se deshizo el cambio'));
    if (!ok && que === 'eleccion') e.target.value = eleccionDe(servicioDe(pr, tipo));
  };
}

// ---------- los servicios de una propiedad (también los "Otro") ----------
const enTexto = (pr, s) => {
  const e = eleccionDe(s);
  if (e === 'no') return 'No tiene';
  const quien = PAGA_SERVICIO.find(([k]) => k === e)?.[1] || '';
  const nro = numeroDeCuenta(pr, s);
  return `${quien}${e === 'inmobiliaria' ? `, avisa el día ${s.dia}` : ''}${s.tipo !== 'Otro' && campoNumero(s.tipo) ? '' : nro ? ` · N° ${nro}` : ''}`;
};
export function serviciosFichaHtml(pr) {
  const lista = serviciosDe(pr);
  const kv = (l, v) => `<div class="kv"><div class="kv-label">${esc(l)}</div><div class="kv-value">${esc(v)}</div></div>`;
  const faltan = faltanConfigurar(pr);
  return `<div class="divider"></div><div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:10px;"><b>Quién paga los servicios</b><button class="btn btn-sm" data-accion="servicios-propiedad" data-id="${esc(pr.id)}">Configurar servicios</button></div>
    <div class="kv-grid" id="fichaServicios">${lista.map((s) => kv(nombreServicio(s), enTexto(pr, s))).join('')}</div>${faltan.length ? `<div class="cell-sub" style="margin-top:8px;">Sin configurar: ${faltan.join(', ')}</div>` : ''}`;
}

function serviciosModal(pr) {
  const fila = (i, tipo, s, otro = false) => `<div class="srv-modal-fila" data-fila data-tipo="${tipo}">
    ${otro ? `<input data-campo="nombre" aria-label="Nombre del otro servicio" placeholder="Nombre, por ejemplo: Cable" value="${esc(s?.nombre || '')}">` : `<b>${tipo}</b>`}
    <select data-campo="eleccion" aria-label="Quién paga ${otro ? 'el otro servicio' : tipo}">${opciones(eleccionDe(s))}</select>
    <label data-dia class="cell-sub">Avisar el día ${inputDia(`srvM${i}`, s?.dia, 'data-campo="dia"')}</label>
    ${campoNumero(tipo) ? '' : `<input data-campo="nro" data-nro aria-label="N° de cuenta" placeholder="N° de cuenta (opcional)" value="${esc(s?.nro || '')}">`}</div>`;
  const otros = serviciosDe(pr).filter((s) => s.tipo === 'Otro');
  const box = abrirModal(`<div class="section-title" style="margin-bottom:6px;">Servicios de ${esc(pr.direccion || 'la propiedad')}</div>
    <div class="cell-sub" style="margin-bottom:12px;">Los que paga la inmobiliaria aparecen en "Servicios para pagar" desde el día elegido.</div>
    <div id="srvFilas">${TIPOS_FIJOS.map((t, i) => fila(i, t, servicioDe(pr, t))).join('')}${otros.map((s, i) => fila(100 + i, 'Otro', s, true)).join('')}</div>
    <button class="btn btn-sm" type="button" id="srvAgregar" style="margin-top:8px;">${icon('plus')}Agregar otro servicio</button>
    ${botonesModal('Guardar servicios', 'srvGuardar')}`, true);
  const filas = box.querySelector('#srvFilas');
  const de = (f, k) => f.querySelector(`[data-campo="${k}"]`)?.value;
  const refrescar = () => filas.querySelectorAll('[data-fila]').forEach((f) => {
    const e = de(f, 'eleccion');
    f.querySelector('[data-dia]').hidden = e !== 'inmobiliaria';
    const nro = f.querySelector('[data-nro]');
    if (nro) nro.hidden = !e || e === 'no';
  });
  filas.addEventListener('change', refrescar);
  let n = 200;
  box.querySelector('#srvAgregar').onclick = () => { filas.insertAdjacentHTML('beforeend', fila(n++, 'Otro', null, true)); filas.lastElementChild.toggleAttribute('data-nueva', true); refrescar(); filas.lastElementChild.querySelector('input').focus(); };
  refrescar();
  const boton = box.querySelector('#srvGuardar');
  boton.onclick = async () => {
    const actuales = serviciosDe(datos().propiedades.find((p) => p.id === pr.id));
    let nuevos = [];
    try {
      const vistos = new Set();
      filas.querySelectorAll('[data-fila]').forEach((f) => {
        const s = { tipo: f.dataset.tipo, nombre: de(f, 'nombre'), eleccion: de(f, 'eleccion'), dia: de(f, 'dia'), ...(de(f, 'nro') === undefined ? {} : { nro: de(f, 'nro') }) };
        if (!s.eleccion) {
          if (f.hasAttribute('data-nueva') && (s.nombre?.trim() || s.nro?.trim())) throw new Error(`Elegí quién paga ${s.nombre?.trim() || 'el otro servicio'}`);
          return;
        }
        const [listo] = conServicio(actuales.filter((x) => x.tipo === s.tipo && servicioDe({ servicios: [x] }, s.tipo, s.nombre)), s, hoyIso());
        const clave = `${listo.tipo}|${nombreServicio(listo).toLowerCase()}`;
        if (vistos.has(clave)) throw new Error(`"${nombreServicio(listo)}" está dos veces`);
        vistos.add(clave);
        nuevos = [...nuevos, listo];
      });
    } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => actualizar('propiedades', pr.id, { servicios: nuevos }), 'Servicios guardados', () => intentar(() => actualizar('propiedades', pr.id, { servicios: actuales }), 'Se deshizo el cambio'))) cerrarModal();
    else boton.disabled = false;
  };
}

// el aviso que se tocó, tal como está ahora (otra persona pudo resolverlo recién)
function avisoTocado({ clave, periodo }) {
  const x = paraPagar(datos())?.find((y) => y.clave === clave && y.periodo === periodo);
  if (!x) aviso('Ese servicio ya no está pendiente');
  return x;
}

export const acciones = {
  'servicios-propiedad': ({ d, ds }) => { const pr = d.propiedades.find((p) => p.id === ds.id); if (pr) serviciosModal(pr); },
  'servicio-pagar': ({ d, perfil, ds }) => {
    const x = avisoTocado(ds);
    if (!x) return;
    if (!d.caja?.fechaArranque) { aviso('Falta cargar la fecha de arranque de la caja en Configuración'); return; }
    if (x.personaId) {
      const f = familiarDe(d.familiares, x.personaId);
      if (d.pedidosFamilia.some((r) => r.fijoId === x.fijoId && r.periodoFijo === x.periodo)) aviso('Ese pago ya está pedido: falta que lo apruebe el administrador');
      else cargaModal(perfil, f, { concepto: x.nombre, grupo: f.fijos.find((y) => y.id === x.fijoId)?.grupo, fijo: { fijoId: x.fijoId, periodoFijo: x.periodo } });
      return;
    }
    gastoModal(d, perfil, { propertyId: x.propertyId, tipo: x.tipo, detalle: x.tipo === 'Otro' ? x.nombre : '', periodoServicio: x.periodo });
  },
  'servicio-no-vino': async ({ ds }) => {
    const x = avisoTocado(ds);
    if (!x) return;
    let id;
    await intentar(async () => { id = await guardarNoVino(armarNoVino(x)); }, `${x.nombre}: anotado que no vino`, () => intentar(() => anularNoVino(id), 'Vuelve a estar para pagar'));
  },
  'servicio-si-vino': ({ ds }) => intentar(() => anularNoVino(ds.id), 'Vuelve a estar para pagar', () => {
    const x = datos().serviciosNoVino?.find((y) => y.id === ds.id);
    if (x) intentar(() => guardarNoVino(armarNoVino(x)), 'Anotado que no vino');
  }),
};
