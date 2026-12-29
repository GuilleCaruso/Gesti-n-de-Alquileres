// Cobranzas del mes: se calculan desde los contratos activos; al cobrar se guarda el pago y se imprime el recibo.
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import { esc, fdate, money, periodoLabel } from '../../domain/formato.js';
import { compararNumero, compararTexto, mesDelContrato, textoMesContrato, deudas, cobrosDeFicha, cobrosDelMes, tramoProporcional, estadoCobro, nombreCompleto } from '../../domain/consultas.js';
import { pagoTotal, pendienteActualizacion, sumaCargos } from '../../domain/negocio.js';
import { conCargos } from '../../domain/cargos.js';
import { cantidadPorCobrar, resumenCobros } from '../../domain/cobranzas.js';
import { COBROS_POR_MES } from '../../domain/caja.js';
import { familiarDelContrato } from '../../domain/familia.js';
import { esAdmin } from '../../domain/permisos.js';
import { leerCargos } from '../../services/datos.js';
import { crearCobros } from '../../services/cobros.js';
import { aviso, avisoSinCargos, confirmar, esperaPagos, hoyIso, intentar, ordenElegido, periodoActual, selectorOrden, perfilEnUso } from '../base.js';
import { rutaCobros } from '../../domain/rutas.js';
import { linkContrato, linkPersona, linkPropiedad, linkPropietario, linkRuta } from '../enlaces.js';
import { icon } from '../icons.js';
import { badgeEstado } from './propiedades.js';
import { verRecibo, recibosDelMesModal } from './recibo.js';
import { cobrarModal, faltanCargos } from './cobro-modal.js';
import { anularFirmaModal, firmasPendientesHtml } from './firma.js';
import { CARGANDO, buscadorLista, elegirMes, encabezado, vacia } from '../piezas.js';

const { deshacer: deshacerCobro } = crearCobros({ aviso, intentar, confirmar, anularFirma: anularFirmaModal });

export function vista({ d, params }) {
  const periodo = params.get('p') || periodoActual();
  const q = params.get('q') || '';
  const hoy = hoyIso();
  const C = (id) => d.contratos.find((x) => x.id === id);
  const P = (id) => d.personas.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || { direccion: '—', localidad: '' };
  if (!d.cargosListos && !d.errorCargos) return CARGANDO;
  if (esperaPagos(d)) return esperaPagos(d);
  let cobros = cobrosDelMes(d.contratos, d.pagos, periodo, hoy, d.cargos);
  // los totales son del mes entero, antes de filtrar por el buscador
  const { total, cobrado, falta, pagados: nPagados, vencidos: nVencidos } = resumenCobros(cobros, hoy);
  const porCobrar = cantidadPorCobrar(cobros);
  const buscable = (p) => { const c = C(p.contractId); return [c?.numero, PR(c?.propertyId).direccion, PR(c?.propertyId).localidad, nombreCompleto(P(c?.tenantId)), P(c?.tenantId)?.dni, nombreCompleto(P(c?.ownerId)), P(c?.ownerId)?.dni]; };
  if (q) cobros = cobros.filter((p) => coincide(q, ...buscable(p)));
  const ORDENES = [['direccion', 'Dirección'], ['numero', 'N° de carpeta'], ['inquilino', 'Inquilino'], ['propietario', 'Propietario'], ['estado', 'Estado (pendientes primero)']];
  const orden = ordenElegido('cobranzas', params, ORDENES, 'direccion');
  const peso = { Vencido: 0, Pendiente: 1, Parcial: 2, Pagado: 3 };
  const claves = {
    direccion: (a, b) => compararTexto(PR(C(a.contractId)?.propertyId).direccion, PR(C(b.contractId)?.propertyId).direccion),
    numero: (a, b) => compararNumero(C(a.contractId)?.numero, C(b.contractId)?.numero),
    inquilino: (a, b) => compararTexto(nombreCompleto(P(C(a.contractId)?.tenantId)), nombreCompleto(P(C(b.contractId)?.tenantId))),
    propietario: (a, b) => compararTexto(nombreCompleto(P(C(a.contractId)?.ownerId)), nombreCompleto(P(C(b.contractId)?.ownerId))),
    estado: (a, b) => peso[estadoCobro(a, hoy)] - peso[estadoCobro(b, hoy)],
  };
  cobros.sort((a, b) => claves[orden](a, b) || compararNumero(C(a.contractId)?.numero, C(b.contractId)?.numero));
  cobros = primeroLoMejor(q, cobros, buscable);
  const debe = new Map(deudas(d.contratos, d.pagos, hoy, d.cargos).map((x) => [x.contrato.id, x.items.filter((i) => i.periodo < periodo).length]));
  const filas = cobros.map((p) => {
    const c = C(p.contractId); const pr = PR(c?.propertyId); const est = estadoCobro(p, hoy);
    const $ = (n) => money(n, p.moneda);
    const detalle = [p.expensas ? 'exp ' + $(p.expensas) : null, p.servicios ? 'serv ' + $(p.servicios) : null, p.cargos ? 'reintegros ' + $(sumaCargos(p)) : null].filter(Boolean).join(' + ');
    // un mes con cargos puede quedar a medio pagar después de estar pagado: tiene que poder deshacerse para anular el cargo.
    // Lo mismo uno que llegó al máximo de pagos sin completarse.
    const deshacerParcial = p.estado === 'Parcial' && (p.cargos || (p.cobros || []).length >= COBROS_POR_MES || (p.cobros || []).some((x) => x.adelanto || x.cuentaCorriente || x.firma)) ? `<button class="btn btn-sm btn-ghost" data-accion="deshacer-cobro" data-id="${esc(p.id)}">Deshacer</button>` : '';
    const avisoAct = c && c.estado === 'Activo' && pendienteActualizacion(c, hoy) && p.estado !== 'Pagado' ? `<div class="cell-sub t-warn">${icon('alert')} actualización pendiente</div>` : '';
    const tramo = c ? tramoProporcional(c, p) : null;
    return `<tr>
      <td class="cell-title tnum c-num">${linkContrato(d, c)}${textoMesContrato(mesDelContrato(c, periodo)) ? `<div class="mes-contrato">${textoMesContrato(mesDelContrato(c, periodo))}</div>` : ''}</td>
      <td class="c-prop"><div class="cell-title">${linkPropiedad(d, c?.propertyId)}</div><div class="cell-sub">${esc(pr.localidad)}</div></td>
      <td>${linkPersona(d, c?.tenantId)}</td>
      <td>${linkPropietario(d, c?.ownerId)}</td>
      <td class="num tnum c-monto">${$(pagoTotal(p))}${detalle ? `<div class="cell-sub">alquiler ${$(p.importe)} + ${detalle}</div>` : ''}${tramo ? `<div class="cell-sub">proporcional: ${tramo.dias} de ${tramo.total} días</div>` : ''}${p.estado === 'Parcial' ? `<div class="cell-sub">pagó ${$(p.pagado)}${p.deudaCerrada ? ' · saldo cerrado' : ''}</div>` : ''}${avisoAct}${p.contratoVencido ? `<div class="cell-sub t-danger">${icon('alert')} contrato vencido el ${fdate(c.fin)}</div>` : ''}${debe.get(p.contractId) ? `<div class="cell-sub t-danger"><a data-nav="/deudores?q=${encodeURIComponent(c?.numero || '')}" class="enlace-texto">debe ${debe.get(p.contractId)} ${debe.get(p.contractId) === 1 ? 'mes anterior' : 'meses anteriores'}</a></div>` : ''}</td>
      <td class="c-estado">${badgeEstado(est)}</td>
      <td class="tnum">${fdate(p.fechaPago)}${p.medio ? `<div class="cell-sub">${esc(p.medio)}</div>` : ''}</td>
      <td class="row-actions">${p.estado === 'Pagado'
        ? `<button class="btn btn-sm" data-accion="ver-recibo" data-id="${esc(p.id)}" data-p="${esc(periodo)}">${icon('printer')}Recibo</button><button class="btn btn-sm btn-ghost" data-accion="deshacer-cobro" data-id="${esc(p.id)}">Deshacer</button>`
        : `${p.estado === 'Parcial' ? `<button class="btn btn-sm" data-accion="ver-recibo" data-id="${esc(p.id)}" data-p="${esc(periodo)}">${icon('printer')}Recibo</button>` : ''}${p.deudaCerrada ? '' : `<button class="btn btn-sm btn-primary" data-accion="cobrar" data-id="${esc(p.id)}" data-p="${esc(periodo)}">${p.estado === 'Parcial' ? 'Seguir cobrando' : 'Cobrar'}</button>${familiarDelContrato(d.familiares, c) ? `<button class="btn btn-sm" data-accion="cargar-a-cuenta" data-id="${esc(p.id)}" data-p="${esc(periodo)}">Cargar a su cuenta corriente</button>` : ''}`}${deshacerParcial}`}</td>
    </tr>`;
  }).join('');
  return `
    ${encabezado('Cobranzas y recibos', elegirMes(periodo), `<button class="btn" data-accion="recibos-del-mes" data-p="${esc(periodo)}">${icon('printer')}Imprimir recibos del mes</button>`)}
    ${d.errorCargos ? avisoSinCargos() : ''}
    <div class="stat-grid">${esAdmin(perfilEnUso()) ? `
      <div class="stat-tile"><div class="stat-value tnum">${total}</div><div class="stat-label">Total del mes</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${cobrado}</div><div class="stat-label">Cobrado de este mes de alquiler</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${falta}</div><div class="stat-label">Falta cobrar</div></div>` : `
      <div class="stat-tile"><div class="stat-value tnum">${nPagados} / ${cobros.length}</div><div class="stat-label">Alquileres cobrados</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${porCobrar}</div><div class="stat-label">Falta cobrar</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${nVencidos}</div><div class="stat-label">Vencidos</div></div>`}
    </div>
    <div class="filtros">
      ${buscadorLista('filtroCobranzas', 'Buscar N°, propiedad, inquilino o propietario...', params)}
      ${selectorOrden(ORDENES, orden)}
    </div>
    <div class="table-wrap">${cobros.length
      ? `<table class="fichas"><thead><tr><th>N°</th><th>Propiedad</th><th>Inquilino</th><th>Propietario</th><th class="num">Importe</th><th>Estado</th><th>Pago</th><th></th></tr></thead><tbody>${filas}</tbody></table>`
      : vacia('cobranzas', `No hay alquileres para cobrar en ${periodoLabel(periodo)}`, 'Se arman solos a partir de los contratos activos.')}</div>
    ${firmasPendientesHtml(d, q ? (c) => coincide(q, ...buscable({ contractId: c.id })) : null)}`;
}

// Historial de cobros de un contrato, para la ficha de la propiedad.
export function cobrosContratoHtml(d, c) {
  if (esperaPagos(d)) return esperaPagos(d);
  const hoy = hoyIso();
  const lista = cobrosDeFicha(c, d.pagos, hoy, d.cargos);
  return `<div class="table-wrap"><table><thead><tr><th>Mes</th><th class="num">Importe</th><th>Estado</th><th>Pago</th><th></th></tr></thead><tbody>
    ${lista.map((p) => `<tr><td>${linkRuta(rutaCobros(d, c.id, p.periodo), periodoLabel(p.periodo))}</td><td class="num tnum">${money(pagoTotal(p), c.moneda)}${p.estado === 'Parcial' && p.deudaCerrada ? '<div class="cell-sub">saldo cerrado</div>' : ''}</td><td>${badgeEstado(estadoCobro(p, hoy))}</td><td class="tnum">${fdate(p.fechaPago)}</td>
      <td class="row-actions">${p.estado === 'Pagado' || p.estado === 'Parcial' ? `<button class="btn btn-sm" data-accion="ver-recibo" data-id="${esc(p.id)}" data-p="${esc(p.periodo)}">${icon('printer')}Recibo</button>` : ''}
      ${p.estado !== 'Pagado' && !p.deudaCerrada ? `<button class="btn btn-sm btn-primary" data-accion="cobrar" data-id="${esc(p.id)}" data-p="${esc(p.periodo)}">Cobrar</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div><div class="page-sub mt-8">Últimos 12 meses del contrato.</div>`;
}

// Busca el cobro por id (guardado o "a cobrar" armado desde el contrato), con sus cargos.
export function cobroPorId(d, id, periodo) {
  const delMes = cobrosDelMes(d.contratos, d.pagos, periodo, hoyIso(), d.cargos).find((x) => x.id === id);
  if (delMes) return delMes;
  const guardado = d.pagos.find((x) => x.id === id);
  return guardado && conCargos(guardado, d.cargos);
}

export const acciones = {
  cobrar: ({ d, perfil, ds }) => { if (faltanCargos(d)) return; const p = cobroPorId(d, ds.id, ds.p); if (p?.deudaCerrada) { aviso('La deuda de este período está cerrada'); return; } if (p) cobrarModal(d, perfil, p); },
  'ver-recibo': ({ d, ds }) => { if (faltanCargos(d)) return; const p = cobroPorId(d, ds.id, ds.p); if (p) verRecibo(d, p); },
  'recibos-del-mes': ({ d, ds }) => { if (!faltanCargos(d)) recibosDelMesModal(d, ds.p); },
  'reintentar-cargos': () => leerCargos(),
  'deshacer-cobro': ({ d, perfil, ds }) => {
    const p = d.pagos.find((x) => x.id === ds.id);
    if (!p) return;
    deshacerCobro(d, perfil, p);
  },
};
