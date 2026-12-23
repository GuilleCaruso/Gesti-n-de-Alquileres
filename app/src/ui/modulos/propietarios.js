// Propietarios: cuánto hay que pagarle a cada uno, desde qué cuentas, y su ficha (con sus liquidaciones).
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import { esc, exacto, fdate, nextPeriodo, periodoLabel, prevPeriodo } from '../../domain/formato.js';
import { aLiquidar, clasificarLiquidados, liquidadosDelMes } from '../../domain/propietarios-pestanas.js';
import { arreglosAPagar, arreglosPorEtapa, ETAPAS_ABIERTAS, fechaDePago, pagadosDelMes } from '../../domain/arreglos.js';
import { compararTexto, contratosActivos, deudas, estadoPropiedad, nombreCompleto, pagoDelMes } from '../../domain/consultas.js';
import { gastosDelMes } from '../../domain/gastos.js';
import { inconsistencias, ORDENES_PROPIETARIOS, ordenarPropietarios, propiedadesDe, propietarios, saldoPorCuentas, saldoPropietario } from '../../domain/propietarios.js';
import { esAdmin } from '../../domain/permisos.js';
import { verArreglos, verGastos, verLiquidaciones, verMovimientos } from '../../services/datos.js';
import { avisoSinCargos, esperaPagos, hoyIso, lupa, ordenElegido, periodoActual, selectorOrden } from '../base.js';
import { linkContrato, linkPersona, linkPropiedad, linkPropietario } from '../enlaces.js';
import { icon } from '../icons.js';
import { badgeEstado } from './propiedades.js';
import { alquilerHtml } from './contratos.js';
import { direccion } from './gastos.js';
import { abrirDesdeEnlace, importes, listaLiquidaciones } from './liquidaciones.js';
import { adelantosDe, lineasObservacion, sinAdelantosLeidos, tablaAdelantos } from './adelantos.js';

const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('personas')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const encabezado = (sub) => `<div class="page-head"><div><h1 class="page-title">Propietarios</h1><div class="page-sub">${sub}</div></div></div>`;
const seccion = (titulo, cuerpo, id) => `<div class="section-title" style="margin:22px 0 10px;">${titulo}</div><div class="table-wrap" ${id ? `id="${id}"` : ''}>${cuerpo}</div>`;
const tabla = (columnas, filas) => `<table><thead><tr>${columnas.map(([t, num]) => `<th ${num ? 'class="num"' : ''}>${t}</th>`).join('')}</tr></thead><tbody>${filas.join('')}</tbody></table>`;
const nada = (texto) => `<div class="empty-state">${texto}</div>`;
const persona = (d, id) => d.personas.find((x) => x.id === id);
const nombre = (d, id) => (id ? nombreCompleto(persona(d, id)) : 'nadie');

function falta(d, id) {
  if (d.errorMovimientos || d.errorCuentas || d.errorLiquidaciones || (id && (d.errorGastos || d.errorArreglos))) {
    return vacio('No se pudieron leer los datos de los propietarios', 'Revisá la conexión y volvé a entrar.');
  }
  if (!d.listo || !d.cuentasListas || !d.movimientos || d.movimientosDe !== 'caja' || !d.liquidaciones || (id && (!d.gastos || !d.arreglos))) return nada('Cargando…');
  return '';
}

const PESTANAS = [['todos', 'Todos'], ['aliquidar', 'A liquidar'], ['liquidados', 'Liquidados'], ['emitidas', 'Emitida sin pagar'], ['faltantes', 'Pagados con faltantes'], ['pagados', 'Pagado']];
const buscable = ({ persona: p }) => [nombreCompleto(p), p.dni, p.telefono];
const celdaNombre = (p) => `<td><div class="cell-title">${esc(p.apellido)}, ${esc(p.nombre)}</div><div class="cell-sub">${esc(p.telefono || '')}</div></td>`;
const filaDe = (p, celdas) => `<tr class="clickable" data-nav="/propietarios/${esc(p.id)}">${celdaNombre(p)}${celdas}</tr>`;
// a dónde vuelve el botón "Propietarios" de la ficha: la pestaña y el mes que se estaban mirando
let volver = '/propietarios';

// Por propietario (con su persona), filtrado por la búsqueda y ordenado por apellido.
function conPersona(d, q, filas) {
  const lista = filas.map((f) => ({ ...f, persona: persona(d, f.ownerId) })).filter((f) => f.persona && coincide(q, ...buscable(f)))
    .sort((a, b) => compararTexto(a.persona.apellido, b.persona.apellido) || compararTexto(a.persona.nombre, b.persona.nombre));
  return primeroLoMejor(q, lista, buscable);
}

// Lo de cada pestaña del mes. `null` en una: todavía no se puede saber quién está.
function pestanasDelMes(d, q, periodo, ids) {
  const filas = conPersona(d, q, liquidadosDelMes(periodo, d.liquidaciones));
  const hoy = hoyIso();
  const liquidados = clasificarLiquidados(filas, d, { hoy, listaDeudas: filas.length ? deudas(d.contratos, d.pagos, hoy, d.cargos) : [] });
  const incompletos = liquidados.filter((f) => !f.grupo);
  const del = (grupo) => liquidados.filter((f) => f.grupo === grupo);
  return {
    aliquidar: conPersona(d, q, [...aLiquidar(periodo, ids, d.movimientos, d.contratos, d.liquidaciones)].map(([ownerId, cuantos]) => ({ ownerId, cuantos }))),
    liquidados,
    emitidas: del('emitidas'),
    faltantes: incompletos.length ? null : del('faltantes'),
    pagados: incompletos.length ? null : del('pagados'),
    conError: incompletos.some((f) => f.resumen.estado === 'error'),
  };
}

const VACIAS = {
  liquidados: 'No hay liquidaciones emitidas en ',
  emitidas: 'No queda nada por pagar de las liquidaciones de ',
  faltantes: 'No hay pagadas con alquileres faltantes en ',
  pagados: 'No hay liquidaciones pagadas completas en ',
};

function tablaDelMes(d, tab, lista, periodo) {
  const mes = periodoLabel(periodo);
  if (tab === 'aliquidar') {
    return lista.length ? tabla([['Propietario'], ['Sin liquidar'], ['Saldo $', true], ['Saldo US$', true]], lista.map((f) => {
      const saldo = saldoPropietario(f.ownerId, d.movimientos, d.liquidaciones);
      return filaDe(f.persona, `<td>${f.cuantos} ${f.cuantos === 1 ? 'movimiento' : 'movimientos'} de ${mes}</td><td class="num tnum">${exacto(saldo.ARS, 'ARS')}</td><td class="num tnum">${exacto(saldo.USD, 'USD')}</td>`);
    })) : nada('No queda nada de ' + mes + ' sin liquidar');
  }
  return lista.length ? tabla([['Propietario'], ['Liquidación'], ['A pagar', true], ['Estado'], ['Alquileres']], lista.map((f) => filaDe(f.persona,
    `<td>${esc(f.numero)}<div class="cell-sub">${fdate(f.liquidacion.fecha)}</div></td><td class="num tnum">${importes(f.liquidacion)}</td><td>${esc(f.estado)}</td><td>${esc(f.resumen.textoCorto)}</td>`)))
    : nada(VACIAS[tab] + mes);
}

// Por qué "Pagados con faltantes" o "Pagado" todavía no se pueden armar.
function sinClasificar(d, conError) {
  if (d.errorCargos) return avisoSinCargos();
  return esperaPagos(d) || nada(conError ? 'No se pudo armar el resumen de las liquidaciones. Revisá la conexión y volvé a entrar.' : 'Cargando…');
}

function vistaLista(d, params) {
  const q = params.get('q') || '';
  const tab = PESTANAS.some(([k]) => k === params.get('t')) ? params.get('t') : 'todos';
  const periodo = params.get('p') || periodoActual();
  const qs = params.toString();
  volver = '/propietarios' + (qs ? '?' + qs : '');
  const todos = propietarios(d.personas, d.propiedades, d.contratos, d.movimientos, d.liquidaciones);
  const orden = ordenElegido('propietarios', params, ORDENES_PROPIETARIOS, 'nombre');
  const lista = primeroLoMejor(q, ordenarPropietarios(todos.filter((x) => coincide(q, ...buscable(x))), orden), buscable);
  const delMes = pestanasDelMes(d, q, periodo, todos.map((x) => x.persona.id));
  const cantidad = (k) => (k === 'todos' ? lista.length : delMes[k] ? delMes[k].length : '…');
  let cuerpo;
  if (tab === 'todos') {
    const filas = lista.map(({ persona: p, total, alquiladas, vacias, saldo }) => filaDe(p, `
      <td><div>${total}</div><div class="cell-sub">${alquiladas} alquilada(s) · ${vacias} vacía(s)</div></td>
      <td class="num tnum">${exacto(saldo.ARS, 'ARS')}</td>
      <td class="num tnum">${exacto(saldo.USD, 'USD')}</td>`));
    cuerpo = lista.length ? tabla([['Propietario'], ['Propiedades'], ['A pagar $', true], ['A pagar US$', true]], filas)
      : vacio(todos.length ? 'No encontramos propietarios' : 'Todavía no hay propietarios');
  } else if (!delMes[tab]) cuerpo = sinClasificar(d, delMes.conError);
  else cuerpo = tablaDelMes(d, tab, delMes[tab], periodo);
  const selectorMes = `<div style="display:flex; align-items:center; gap:8px;">
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
      <b id="propietariosMes">${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button></div>`;
  return `${encabezado(`${lista.length} de ${todos.length} propietarios`)}
    <div class="tabs" id="propietariosPestanas">${PESTANAS.map(([k, l]) => `<button class="tab-btn ${tab === k ? 'active' : ''}" data-param="t" data-valor="${k === 'todos' ? '' : k}">${l} (${cantidad(k)})</button>`).join('')}</div>
    <div style="display:flex; gap:14px; flex-wrap:wrap; align-items:center; margin-bottom:16px;">
      <div class="search-wrap" style="max-width:340px;">${lupa}<input class="search-input" data-filtro="q" id="filtroPropietarios" placeholder="Buscar por nombre, DNI o teléfono..." value="${esc(q)}"></div>
      ${tab === 'todos' ? selectorOrden(ORDENES_PROPIETARIOS, orden) : selectorMes}
    </div>
    <div class="table-wrap" id="propietariosLista">${cuerpo}</div>`;
}

// Solo si alguna vez se le adelantó algo.
function adelantadosDelDueno(d, perfil, id) {
  const lista = adelantosDe(d, (a) => a.ownerId === id);
  if (!lista.length) return sinAdelantosLeidos(d);
  // la tabla (lo que absorbió la inmobiliaria) es del administrador; la observación la ve cualquiera
  return seccion('Alquileres adelantados', (esAdmin(perfil) ? tablaAdelantos(d, lista) : '') + lineasObservacion(lista), 'fichaAdelantos');
}

const saldoTile = (monto, moneda) => `<div class="stat-tile"><div class="stat-value tnum">${exacto(monto, moneda)}</div><div class="stat-label">${monto < 0 ? 'Saldo en ' + (moneda === 'USD' ? 'dólares' : 'pesos') + ' (le debe a la inmobiliaria)' : 'A pagar en ' + (moneda === 'USD' ? 'dólares' : 'pesos')}</div></div>`;

function avisos(d, perfil, id) {
  return inconsistencias(id, d.contratos, d.propiedades).map(({ contrato, propiedad }) => `<div class="note-banner" style="margin-bottom:12px;">${icon('alert')}<div>En el contrato N° ${esc(contrato.numero || '—')} (${linkPropiedad(d, propiedad.id)}) figura como propietario <b>${linkPropietario(d, contrato.ownerId, nombre(d, contrato.ownerId))}</b> y en la propiedad <b>${linkPropietario(d, propiedad.ownerId, nombre(d, propiedad.ownerId))}</b>. Los cobros van al del contrato y los gastos al de la propiedad. ${esAdmin(perfil) ? 'Corregilo.' : 'Avisale al administrador.'}</div></div>`).join('');
}

function gastosYArreglos(d, id, periodo) {
  const filas = [
    ...gastosDelMes(d.gastos, periodo, { ownerId: id }).map((g) => ({ fecha: g.fecha, propertyId: g.propertyId, texto: 'Gasto – ' + g.tipo + (g.detalle ? ' – ' + g.detalle : ''), monto: g.monto, moneda: g.moneda, anulado: g.anulado, paga: g.aCargo })),
    ...pagadosDelMes(d.arreglos, periodo, { ownerId: id }).map((a) => ({ fecha: fechaDePago(a), propertyId: a.propertyId, texto: 'Arreglo – ' + a.descripcion, monto: a.costo, moneda: a.moneda, anulado: a.anulado, paga: a.pagaQuien })),
  ].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).map((x) => `<tr>
    <td class="tnum">${fdate(x.fecha)}</td><td>${linkPropiedad(d, x.propertyId, direccion(d, x.propertyId))}</td>
    <td>${esc(x.texto)}${x.anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}${x.paga === 'inquilino' ? '<div class="cell-sub">a cargo del inquilino</div>' : ''}</td>
    <td class="num tnum" ${x.anulado ? 'style="text-decoration:line-through; opacity:.6;"' : ''}>${exacto(x.monto, x.moneda)}</td></tr>`);
  return `<div class="section-title" style="margin:22px 0 10px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">Gastos y arreglos de
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
      <b>${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
    </div>
    <div class="table-wrap" id="fichaGastos">${filas.length ? tabla([['Fecha'], ['Propiedad'], ['Concepto'], ['Monto', true]], filas) : nada('No hay gastos ni arreglos en ' + periodoLabel(periodo))}</div>`;
}

// La etiqueta de "Pago del mes". Sin los cobros y los cargos no se afirma ni cobrado ni no cobrado.
function celdaPago(d, contrato, periodo) {
  if (!contrato) return '—';
  if (d.errorPagos || d.errorCargos) return '<span class="cell-sub">sin datos</span>';
  if (!d.pagosListos || !d.cargosListos) return '<span class="cell-sub">Cargando…</span>';
  // sin los adelantos leídos no se sabe si se adelantó: no se muestra (la ficha ya avisa si fallan)
  const pago = pagoDelMes(contrato, periodo, { pagos: d.pagos, cargos: d.cargos, adelantos: d.adelantosListos ? d.adelantos : [], hoy: hoyIso() });
  if (!pago) return '—';
  if (pago.cobrado) return '<span class="badge badge-ok">Cobrado</span>';
  return `<span class="badge badge-danger">No cobrado</span>${pago.falta ? `<div class="cell-sub">falta ${exacto(pago.falta, pago.moneda)}</div>` : ''}${pago.adelantado ? '<div class="cell-sub">adelantado</div>' : ''}`;
}

function vistaFicha(d, perfil, id, params) {
  const p = persona(d, id);
  if (!p) return vacio('Propietario no encontrado');
  const periodo = params.get('p') || periodoActual();
  const saldo = saldoPropietario(id, d.movimientos, d.liquidaciones);
  const cuentas = saldoPorCuentas(id, d.movimientos, d.cuentas, perfil, saldo)
    .map((f) => `<tr><td>${esc(f.nombre)}</td><td class="num tnum">${exacto(f.monto, f.moneda)}</td></tr>`);
  const suyas = propiedadesDe(id, d.propiedades, d.contratos).map(({ propiedad, contrato }) => `<tr class="clickable" data-nav="/propiedades/${esc(propiedad.id)}">
    <td><div class="cell-title">${linkPropiedad(d, propiedad.id)}</div><div class="cell-sub">${esc(propiedad.localidad || '')}</div></td>
    <td>${contrato ? `N° ${esc(contrato.numero || '—')} · ${linkPersona(d, contrato.tenantId, nombre(d, contrato.tenantId))}` : '<span class="cell-sub">sin inquilino</span>'}</td>
    <td>${badgeEstado(estadoPropiedad(propiedad, d.contratos))}</td>
    <td>${celdaPago(d, contrato, periodo)}</td></tr>`);
  const contratos = contratosActivos(d.contratos).filter((c) => c.ownerId === id)
    .sort((a, b) => compararTexto(direccion(d, a.propertyId), direccion(d, b.propertyId)))
    .map((c) => `<tr class="clickable" data-nav="/propiedades/${esc(c.propertyId)}?tab=contrato"><td>${linkContrato(d, c, `N° ${c.numero || '—'}`)}</td><td>${linkPropiedad(d, c.propertyId, direccion(d, c.propertyId))}</td><td>${linkPersona(d, c.tenantId, nombre(d, c.tenantId))}</td><td class="num tnum">${alquilerHtml(c, hoyIso())}</td></tr>`);
  const abiertos = [...ETAPAS_ABIERTAS.flatMap((e) => arreglosPorEtapa(d.arreglos, e, { ownerId: id })), ...arreglosAPagar(d.arreglos, { ownerId: id })]
    .map((a) => `<tr><td class="tnum">${fdate(a.fechaAviso)}</td><td>${linkPropiedad(d, a.propertyId, direccion(d, a.propertyId))}</td><td>${esc(a.descripcion)}${a.urgente && a.etapa !== 'Arreglado' ? ' <span class="badge badge-danger">urgente</span>' : ''}</td><td>${a.etapa === 'Arreglado' ? 'Arreglado <span class="badge badge-neutral">a pagar</span>' : esc(a.etapa)}</td></tr>`);
  const contacto = [p.dni && 'DNI ' + p.dni, p.cuit && 'CUIT ' + p.cuit, p.telefono, p.email, p.domicilio].filter(Boolean).join(' · ');
  return `<div style="margin-bottom:10px;"><button class="btn btn-sm btn-ghost" data-nav="${esc(volver)}">${icon('back')}Propietarios</button></div>
    <div class="page-head"><div><h1 class="page-title">${esc(nombreCompleto(p))}</h1><div class="page-sub">${esc(contacto || 'Sin datos de contacto')}</div></div>
      <div style="display:flex; gap:10px; flex-wrap:wrap;"><button class="btn" data-accion="ver-persona" data-id="${esc(id)}">Datos de la persona</button>
      <button class="btn" data-accion="previsualizar-liquidacion" data-id="${esc(id)}">Ver sin emitir</button>
      <button class="btn btn-primary" data-accion="emitir-liquidacion" data-id="${esc(id)}">${icon('printer')}Emitir liquidación</button></div></div>
    ${avisos(d, perfil, id)}
    ${d.errorCargos ? avisoSinCargos() : ''}
    <div class="stat-grid" id="fichaSaldo">${saldoTile(saldo.ARS, 'ARS')}${saldoTile(saldo.USD, 'USD')}</div>
    ${seccion('En qué cuentas está', cuentas.length ? tabla([['Cuenta'], ['Suyo', true]], cuentas) : nada('No tiene plata en ninguna cuenta'), 'fichaCuentas')}
    ${seccion('Propiedades', suyas.length ? tabla([['Propiedad'], ['Contrato e inquilino'], ['Estado'], [`Pago del mes<div class="cell-sub">${periodoLabel(periodo)}</div>`]], suyas) : nada('No tiene propiedades cargadas'), 'fichaPropiedades')}
    ${seccion('Contratos activos', contratos.length ? tabla([['Contrato'], ['Propiedad'], ['Inquilino'], ['Alquiler', true]], contratos) : nada('No tiene contratos activos'), 'fichaContratos')}
    ${seccion('Arreglos sin terminar o a pagar', abiertos.length ? tabla([['Aviso'], ['Propiedad'], ['Arreglo'], ['Etapa']], abiertos) : nada('No hay arreglos sin terminar ni a pagar'), 'fichaArreglos')}
    ${gastosYArreglos(d, id, periodo)}
    ${seccion('Liquidaciones', listaLiquidaciones(d, perfil, id), 'fichaLiquidaciones')}
    ${adelantadosDelDueno(d, perfil, id)}`;
}

export function vista({ d, perfil, id, params }) {
  const antes = falta(d, id);
  if (antes) return encabezado('') + antes;
  return id ? vistaFicha(d, perfil, id, params) : vistaLista(d, params);
}

export function montar(ctx) {
  const { id } = ctx;
  verMovimientos('caja');
  verLiquidaciones(true);
  verGastos(!!id);
  verArreglos(!!id);
  if (id) abrirDesdeEnlace(ctx);
}
