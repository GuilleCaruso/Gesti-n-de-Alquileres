// Propietarios: cuánto hay que pagarle a cada uno, desde qué cuentas, y su ficha (con sus liquidaciones).
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import { esc, fdate, money, nextPeriodo, periodoLabel, prevPeriodo } from '../../domain/formato.js';
import { arregladosDelMes, arreglosPorEtapa, ETAPAS_ABIERTAS } from '../../domain/arreglos.js';
import { compararTexto, contratosActivos, estadoPropiedad, nombreCompleto } from '../../domain/consultas.js';
import { gastosDelMes } from '../../domain/gastos.js';
import { inconsistencias, ORDENES_PROPIETARIOS, ordenarPropietarios, propiedadesDe, propietarios, saldoPorCuentas, saldoPropietario } from '../../domain/propietarios.js';
import { esAdmin } from '../../domain/permisos.js';
import { verArreglos, verGastos, verLiquidaciones, verMovimientos } from '../../services/datos.js';
import { hoyIso, lupa, ordenElegido, periodoActual, selectorOrden } from '../base.js';
import { icon } from '../icons.js';
import { badgeEstado } from './propiedades.js';
import { alquilerHtml } from './contratos.js';
import { exacto } from './caja-operaciones.js';
import { direccion } from './gastos.js';
import { listaLiquidaciones } from './liquidaciones.js';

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

function vistaLista(d, params) {
  const q = params.get('q') || '';
  const todos = propietarios(d.personas, d.propiedades, d.contratos, d.movimientos, d.liquidaciones);
  const orden = ordenElegido('propietarios', params, ORDENES_PROPIETARIOS, 'nombre');
  const buscable = ({ persona: p }) => [nombreCompleto(p), p.dni, p.telefono];
  const lista = primeroLoMejor(q, ordenarPropietarios(todos.filter((x) => coincide(q, ...buscable(x))), orden), buscable);
  const filas = lista.map(({ persona: p, total, alquiladas, vacias, saldo }) => `
    <tr class="clickable" data-nav="/propietarios/${esc(p.id)}">
      <td><div class="cell-title">${esc(p.apellido)}, ${esc(p.nombre)}</div><div class="cell-sub">${esc(p.telefono || '')}</div></td>
      <td><div>${total}</div><div class="cell-sub">${alquiladas} alquilada(s) · ${vacias} vacía(s)</div></td>
      <td class="num tnum">${exacto(saldo.ARS, 'ARS')}</td>
      <td class="num tnum">${exacto(saldo.USD, 'USD')}</td>
    </tr>`);
  return `${encabezado(`${lista.length} de ${todos.length} propietarios`)}
    <div style="display:flex; gap:14px; flex-wrap:wrap; align-items:center; margin-bottom:16px;">
      <div class="search-wrap" style="max-width:340px;">${lupa}<input class="search-input" data-filtro="q" id="filtroPropietarios" placeholder="Buscar por nombre, DNI o teléfono..." value="${esc(params.get('q') || '')}"></div>
      ${selectorOrden(ORDENES_PROPIETARIOS, orden)}
    </div>
    <div class="table-wrap" id="propietariosLista">${lista.length
      ? tabla([['Propietario'], ['Propiedades'], ['A pagar $', true], ['A pagar US$', true]], filas)
      : vacio(todos.length ? 'No encontramos propietarios' : 'Todavía no hay propietarios')}</div>`;
}

const saldoTile = (monto, moneda) => `<div class="stat-tile"><div class="stat-value tnum">${exacto(monto, moneda)}</div><div class="stat-label">${monto < 0 ? 'Saldo en ' + (moneda === 'USD' ? 'dólares' : 'pesos') + ' (le debe a la inmobiliaria)' : 'A pagar en ' + (moneda === 'USD' ? 'dólares' : 'pesos')}</div></div>`;

function avisos(d, perfil, id) {
  return inconsistencias(id, d.contratos, d.propiedades).map(({ contrato, propiedad }) => `<div class="note-banner" style="margin-bottom:12px;">${icon('alert')}<div>En el contrato N° ${esc(contrato.numero || '—')} (${esc(propiedad.direccion)}) figura como propietario <b>${esc(nombre(d, contrato.ownerId))}</b> y en la propiedad <b>${esc(nombre(d, propiedad.ownerId))}</b>. Los cobros van al del contrato y los gastos al de la propiedad. ${esAdmin(perfil) ? 'Corregilo.' : 'Avisale al administrador.'}</div></div>`).join('');
}

function gastosYArreglos(d, id, periodo) {
  const filas = [
    ...gastosDelMes(d.gastos, periodo, { ownerId: id }).map((g) => ({ fecha: g.fecha, propertyId: g.propertyId, texto: 'Gasto – ' + g.tipo + (g.detalle ? ' – ' + g.detalle : ''), monto: g.monto, moneda: g.moneda, anulado: g.anulado, paga: g.aCargo })),
    ...arregladosDelMes(d.arreglos, periodo, { ownerId: id }).map((a) => ({ fecha: a.fechaArreglado, propertyId: a.propertyId, texto: 'Arreglo – ' + a.descripcion, monto: a.costo, moneda: a.moneda, anulado: a.anulado, paga: a.pagaQuien })),
  ].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).map((x) => `<tr>
    <td class="tnum">${fdate(x.fecha)}</td><td>${esc(direccion(d, x.propertyId))}</td>
    <td>${esc(x.texto)}${x.anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}${x.paga === 'inquilino' ? '<div class="cell-sub">a cargo del inquilino</div>' : ''}</td>
    <td class="num tnum" ${x.anulado ? 'style="text-decoration:line-through; opacity:.6;"' : ''}>${exacto(x.monto, x.moneda)}</td></tr>`);
  return `<div class="section-title" style="margin:22px 0 10px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">Gastos y arreglos de
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
      <b>${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
    </div>
    <div class="table-wrap" id="fichaGastos">${filas.length ? tabla([['Fecha'], ['Propiedad'], ['Concepto'], ['Monto', true]], filas) : nada('No hay gastos ni arreglos en ' + periodoLabel(periodo))}</div>`;
}

function vistaFicha(d, perfil, id, params) {
  const p = persona(d, id);
  if (!p) return vacio('Propietario no encontrado');
  const saldo = saldoPropietario(id, d.movimientos, d.liquidaciones);
  const cuentas = saldoPorCuentas(id, d.movimientos, d.cuentas, perfil, saldo)
    .map((f) => `<tr><td>${esc(f.nombre)}</td><td class="num tnum">${exacto(f.monto, f.moneda)}</td></tr>`);
  const suyas = propiedadesDe(id, d.propiedades, d.contratos).map(({ propiedad, contrato }) => `<tr class="clickable" data-nav="/propiedades/${esc(propiedad.id)}">
    <td><div class="cell-title">${esc(propiedad.direccion)}</div><div class="cell-sub">${esc(propiedad.localidad || '')}</div></td>
    <td>${contrato ? `N° ${esc(contrato.numero || '—')} · ${esc(nombre(d, contrato.tenantId))}` : '<span class="cell-sub">sin inquilino</span>'}</td>
    <td>${badgeEstado(estadoPropiedad(propiedad, d.contratos))}</td></tr>`);
  const contratos = contratosActivos(d.contratos).filter((c) => c.ownerId === id)
    .sort((a, b) => compararTexto(direccion(d, a.propertyId), direccion(d, b.propertyId)))
    .map((c) => `<tr class="clickable" data-nav="/propiedades/${esc(c.propertyId)}?tab=contrato"><td>N° ${esc(c.numero || '—')}</td><td>${esc(direccion(d, c.propertyId))}</td><td>${esc(nombre(d, c.tenantId))}</td><td class="num tnum">${alquilerHtml(c, hoyIso())}</td></tr>`);
  const abiertos = ETAPAS_ABIERTAS.flatMap((e) => arreglosPorEtapa(d.arreglos, e, { ownerId: id }))
    .map((a) => `<tr><td class="tnum">${fdate(a.fechaAviso)}</td><td>${esc(direccion(d, a.propertyId))}</td><td>${esc(a.descripcion)}${a.urgente ? ' <span class="badge badge-danger">urgente</span>' : ''}</td><td>${esc(a.etapa)}</td></tr>`);
  const contacto = [p.dni && 'DNI ' + p.dni, p.cuit && 'CUIT ' + p.cuit, p.telefono, p.email, p.domicilio].filter(Boolean).join(' · ');
  return `<div style="margin-bottom:10px;"><button class="btn btn-sm btn-ghost" data-nav="/propietarios">${icon('back')}Propietarios</button></div>
    <div class="page-head"><div><h1 class="page-title">${esc(nombreCompleto(p))}</h1><div class="page-sub">${esc(contacto || 'Sin datos de contacto')}</div></div>
      <div style="display:flex; gap:10px; flex-wrap:wrap;"><button class="btn" data-accion="ver-persona" data-id="${esc(id)}">Datos de la persona</button>
      <button class="btn btn-primary" data-accion="emitir-liquidacion" data-id="${esc(id)}">${icon('printer')}Emitir liquidación</button></div></div>
    ${avisos(d, perfil, id)}
    <div class="stat-grid" id="fichaSaldo">${saldoTile(saldo.ARS, 'ARS')}${saldoTile(saldo.USD, 'USD')}</div>
    ${seccion('En qué cuentas está', cuentas.length ? tabla([['Cuenta'], ['Suyo', true]], cuentas) : nada('No tiene plata en ninguna cuenta'), 'fichaCuentas')}
    ${seccion('Propiedades', suyas.length ? tabla([['Propiedad'], ['Contrato e inquilino'], ['Estado']], suyas) : nada('No tiene propiedades cargadas'), 'fichaPropiedades')}
    ${seccion('Contratos activos', contratos.length ? tabla([['Contrato'], ['Propiedad'], ['Inquilino'], ['Alquiler', true]], contratos) : nada('No tiene contratos activos'), 'fichaContratos')}
    ${seccion('Arreglos sin terminar', abiertos.length ? tabla([['Aviso'], ['Propiedad'], ['Arreglo'], ['Etapa']], abiertos) : nada('No hay arreglos sin terminar'), 'fichaArreglos')}
    ${gastosYArreglos(d, id, params.get('p') || periodoActual())}
    ${seccion('Liquidaciones', listaLiquidaciones(d, perfil, id), 'fichaLiquidaciones')}`;
}

export function vista({ d, perfil, id, params }) {
  const antes = falta(d, id);
  if (antes) return encabezado('') + antes;
  return id ? vistaFicha(d, perfil, id, params) : vistaLista(d, params);
}

export function montar({ id }) {
  verMovimientos('caja');
  verLiquidaciones(true);
  verGastos(!!id);
  verArreglos(!!id);
}
