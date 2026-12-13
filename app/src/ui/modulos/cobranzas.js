// Cobranzas del mes: se calculan desde los contratos activos; al cobrar se guarda el pago y se imprime el recibo.
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import { esc, fdate, money, nextPeriodo, nombreMoneda, numeroALetras, periodoLabel, prevPeriodo, totalMonedas } from '../../domain/formato.js';
import { compararNumero, compararTexto, mesDelContrato, textoMesContrato, deudas, cobrosDeFicha, cobrosDelMes, alquilerDelPeriodo, diasProporcionales, tramoProporcional, estadoCobro, idPago, nombreCompleto } from '../../domain/consultas.js';
import { conEstado, montoPagado, pagoTotal, pendienteActualizacion, sumaCargos } from '../../domain/negocio.js';
import { conCargos, parteDeCargos } from '../../domain/cargos.js';
import {
  armarMovimientoCobro, COBROS_POR_MES, cuentasDeCobro, mismosCobros, COBRO_DEL_ADMIN, cobroSinCuentaSoloAdmin, motivoSinRestaurar, movimientosParaHonorarios, pideCuenta, restaurarCobros, tandasRestaurar, tandasRevertir,
} from '../../domain/caja.js';
import { buscarOperacion, normalizarOperacion, operacionValida } from '../../domain/operacion.js';
import { esAdmin, fechaPosteriorAHoy, puedeAnularLoCargado, SOLO_LO_DE_HOY } from '../../domain/permisos.js';
import { actualizar, datos, guardar, guardarCobro, leer, leerCargos, nuevoId, pagosAnteriores } from '../../services/datos.js';
import { abrirModal, aviso, avisoSinCargos, botonesModal, campo, cerrarModal, esperaPagos, docFoot, docHead, hoyIso, imprimir, INMOBILIARIA, intentar, LOGO, lupa, modalAbierto, numero, ordenElegido, periodoActual, selectorOrden, perfilEnUso } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { icon } from '../icons.js';
import { badgeEstado } from './propiedades.js';

const lineaCargo = (c, moneda) => `Reintegro – ${c.concepto} – ${money(c.monto, moneda)}`;
// sin los cargos leídos no se sabe cuánto se debe
const faltanCargos = (d) => {
  if (d.cargosListos && !d.errorCargos) return false;
  aviso('Todavía no se pudieron leer los gastos a cargo de inquilinos. Revisá la conexión e intentá de nuevo.');
  return true;
};

export function vista({ d, params }) {
  const periodo = params.get('p') || periodoActual();
  const q = params.get('q') || '';
  const hoy = hoyIso();
  const C = (id) => d.contratos.find((x) => x.id === id);
  const P = (id) => d.personas.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || { direccion: '—', localidad: '' };
  if (!d.cargosListos && !d.errorCargos) return '<div class="empty-state">Cargando…</div>';
  if (esperaPagos(d)) return esperaPagos(d);
  let cobros = cobrosDelMes(d.contratos, d.pagos, periodo, hoy, d.cargos);
  const cobradoDe = (p) => (p.estado === 'Pagado' ? pagoTotal(p) : p.estado === 'Parcial' ? p.pagado || 0 : 0);
  const total = totalMonedas(cobros.map((p) => [pagoTotal(p), p.moneda]));
  const cobrado = totalMonedas(cobros.map((p) => [cobradoDe(p), p.moneda]));
  const falta = totalMonedas(cobros.map((p) => [pagoTotal(p) - cobradoDe(p), p.moneda]));
  const nPagados = cobros.filter((p) => p.estado === 'Pagado').length;
  const nVencidos = cobros.filter((p) => estadoCobro(p, hoy) === 'Vencido').length;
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
    const deshacerParcial = p.estado === 'Parcial' && (p.cargos || (p.cobros || []).length >= COBROS_POR_MES) ? `<button class="btn btn-sm btn-ghost" data-accion="deshacer-cobro" data-id="${esc(p.id)}">Deshacer</button>` : '';
    const avisoAct = c && c.estado === 'Activo' && pendienteActualizacion(c, hoy) && p.estado !== 'Pagado' ? `<div class="cell-sub" style="color:var(--warn-600);">${icon('alert')} actualización pendiente</div>` : '';
    const tramo = c ? tramoProporcional(c, p) : null;
    return `<tr>
      <td class="cell-title tnum">${esc(c?.numero || '—')}${textoMesContrato(mesDelContrato(c, periodo)) ? `<div class="mes-contrato">${textoMesContrato(mesDelContrato(c, periodo))}</div>` : ''}</td>
      <td><div class="cell-title">${esc(pr.direccion)}</div><div class="cell-sub">${esc(pr.localidad)}</div></td>
      <td>${esc(nombreCompleto(P(c?.tenantId)))}</td>
      <td>${esc(nombreCompleto(P(c?.ownerId)))}</td>
      <td class="num tnum">${$(pagoTotal(p))}${detalle ? `<div class="cell-sub">alquiler ${$(p.importe)} + ${detalle}</div>` : ''}${tramo ? `<div class="cell-sub">proporcional: ${tramo.dias} de ${tramo.total} días</div>` : ''}${p.estado === 'Parcial' ? `<div class="cell-sub">pagó ${$(p.pagado)}</div>` : ''}${avisoAct}${p.contratoVencido ? `<div class="cell-sub" style="color:var(--danger-600);">${icon('alert')} contrato vencido el ${fdate(c.fin)}</div>` : ''}${debe.get(p.contractId) ? `<div class="cell-sub" style="color:var(--danger-600);"><a data-nav="/deudores?q=${encodeURIComponent(c?.numero || '')}" style="cursor:pointer; text-decoration:underline; color:inherit;">debe ${debe.get(p.contractId)} ${debe.get(p.contractId) === 1 ? 'mes anterior' : 'meses anteriores'}</a></div>` : ''}</td>
      <td>${badgeEstado(est)}</td>
      <td class="tnum">${fdate(p.fechaPago)}${p.medio ? `<div class="cell-sub">${esc(p.medio)}</div>` : ''}</td>
      <td class="row-actions">${p.estado === 'Pagado'
        ? `<button class="btn btn-sm" data-accion="ver-recibo" data-id="${esc(p.id)}" data-p="${esc(periodo)}">${icon('printer')}Recibo</button><button class="btn btn-sm btn-ghost" data-accion="deshacer-cobro" data-id="${esc(p.id)}">Deshacer</button>`
        : `${p.estado === 'Parcial' ? `<button class="btn btn-sm" data-accion="ver-recibo" data-id="${esc(p.id)}" data-p="${esc(periodo)}">${icon('printer')}Recibo</button>` : ''}<button class="btn btn-sm btn-primary" data-accion="cobrar" data-id="${esc(p.id)}" data-p="${esc(periodo)}">${p.estado === 'Parcial' ? 'Seguir cobrando' : 'Cobrar'}</button>${deshacerParcial}`}</td>
    </tr>`;
  }).join('');
  return `
    <div class="page-head">
      <div><h1 class="page-title">Cobranzas y recibos</h1>
        <div class="page-sub" style="display:flex; align-items:center; gap:8px;">
          <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
          <b>${periodoLabel(periodo)}</b>
          <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
        </div></div>
      <button class="btn" data-accion="recibos-del-mes" data-p="${esc(periodo)}">${icon('printer')}Imprimir recibos del mes</button>
    </div>
    ${d.errorCargos ? avisoSinCargos() : ''}
    <div class="stat-grid">${esAdmin(perfilEnUso()) ? `
      <div class="stat-tile"><div class="stat-value tnum">${total}</div><div class="stat-label">Total del mes</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${cobrado}</div><div class="stat-label">Cobrado de este mes de alquiler</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${falta}</div><div class="stat-label">Falta cobrar</div></div>` : `
      <div class="stat-tile"><div class="stat-value tnum">${nPagados} / ${cobros.length}</div><div class="stat-label">Alquileres cobrados</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${cobros.length - nPagados}</div><div class="stat-label">Falta cobrar</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${nVencidos}</div><div class="stat-label">Vencidos</div></div>`}
    </div>
    <div style="display:flex; gap:14px; flex-wrap:wrap; align-items:center; margin-bottom:16px;">
      <div class="search-wrap" style="max-width:340px;">${lupa}<input class="search-input" data-filtro="q" id="filtroCobranzas" placeholder="Buscar N°, propiedad, inquilino o propietario..." value="${esc(params.get('q') || '')}"></div>
      ${selectorOrden(ORDENES, orden)}
    </div>
    <div class="table-wrap">${cobros.length
      ? `<table><thead><tr><th>N°</th><th>Propiedad</th><th>Inquilino</th><th>Propietario</th><th class="num">Importe</th><th>Estado</th><th>Pago</th><th></th></tr></thead><tbody>${filas}</tbody></table>`
      : `<div class="empty-state">${icon('cobranzas')}<div class="empty-state-title">No hay alquileres para cobrar en ${periodoLabel(periodo)}</div><div>Se arman solos a partir de los contratos activos.</div></div>`}</div>`;
}

// Historial de cobros de un contrato, para la ficha de la propiedad.
export function cobrosContratoHtml(d, c) {
  if (esperaPagos(d)) return esperaPagos(d);
  const hoy = hoyIso();
  const lista = cobrosDeFicha(c, d.pagos, hoy, d.cargos);
  return `<div class="table-wrap"><table><thead><tr><th>Mes</th><th class="num">Importe</th><th>Estado</th><th>Pago</th><th></th></tr></thead><tbody>
    ${lista.map((p) => `<tr><td>${periodoLabel(p.periodo)}</td><td class="num tnum">${money(pagoTotal(p), c.moneda)}</td><td>${badgeEstado(estadoCobro(p, hoy))}</td><td class="tnum">${fdate(p.fechaPago)}</td>
      <td class="row-actions">${p.estado === 'Pagado' || p.estado === 'Parcial' ? `<button class="btn btn-sm" data-accion="ver-recibo" data-id="${esc(p.id)}" data-p="${esc(p.periodo)}">${icon('printer')}Recibo</button>` : ''}
      ${p.estado !== 'Pagado' ? `<button class="btn btn-sm btn-primary" data-accion="cobrar" data-id="${esc(p.id)}" data-p="${esc(p.periodo)}">Cobrar</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div><div class="page-sub" style="margin-top:8px;">Últimos 12 meses del contrato.</div>`;
}

// Busca el cobro por id (guardado o "a cobrar" armado desde el contrato), con sus cargos.
function cobroPorId(d, id, periodo) {
  const delMes = cobrosDelMes(d.contratos, d.pagos, periodo, hoyIso(), d.cargos).find((x) => x.id === id);
  if (delMes) return delMes;
  const guardado = d.pagos.find((x) => x.id === id);
  return guardado && conCargos(guardado, d.cargos);
}

// ---------- recibo ----------
// Recibo de un cobro. Sin `opc`, es el último cobro registrado (o el mes entero si no hay cobros).
// `opc.monto` = lo que certifica este recibo; `opc.previo` = lo pagado antes en el mismo mes.
function datosRecibo(p, opc) {
  if (opc) return { monto: opc.monto, previo: opc.previo || 0, operacion: opc.operacion };
  const cobros = p.cobros || [];
  if (!cobros.length) return { monto: pagoTotal(p), previo: 0 };
  const ultimo = cobros[cobros.length - 1];
  return { monto: ultimo.monto, previo: cobros.slice(0, -1).reduce((s, x) => s + (x.monto || 0), 0), fecha: ultimo.fecha, operacion: ultimo.operacion };
}

export function reciboHtml(d, p, opc) {
  const c = d.contratos.find((x) => x.id === p.contractId);
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || {};
  const P = (id) => d.personas.find((x) => x.id === id);
  const recibidoDe = [P(c.tenantId), c.tenantId2 ? P(c.tenantId2) : null].filter(Boolean).map(nombreCompleto).join(' y ');
  const [y, m] = p.periodo.split('-').map(Number);
  const tramo = tramoProporcional(c, p);
  const desde = new Date(y, m - 1, tramo ? tramo.desde : 1).toLocaleDateString('es-AR');
  const hasta = (tramo ? new Date(y, m - 1, tramo.hasta) : new Date(y, m, 0)).toLocaleDateString('es-AR');
  const { monto, previo, fecha: fechaCobro, operacion } = datosRecibo(p, opc);
  const total = pagoTotal(p);
  const saldo = Math.max(0, total - previo - monto);
  const parcial = saldo > 0 || previo > 0;
  const $ = (n) => money(n, p.moneda);
  const letras = numeroALetras(monto);
  const nota = saldo > 0 ? ' (pago a cuenta)' : previo > 0 ? ' (cancela el saldo del mes)' : '';
  // en un pago parcial lo importante es cuánto pagó, cuánto debía y cuánto le queda
  const desglose = parcial ? `
          <div><span class="kv-label">Total del mes</span><div class="tnum">${$(total)}</div><div class="receipt-mini">alquiler ${$(p.importe)}${p.expensas ? ' + exp ' + $(p.expensas) : ''}${p.servicios ? ' + serv ' + $(p.servicios) : ''}${p.cargos ? ' + reintegros ' + $(sumaCargos(p)) : ''}</div></div>
          <div class="receipt-destacado"><span class="kv-label">Pagó ahora</span><div class="tnum">${$(monto)}</div>${previo ? `<div class="receipt-mini">antes ya había pagado ${$(previo)}</div>` : ''}</div>
          <div><span class="kv-label">${saldo > 0 ? 'Saldo pendiente' : 'Saldo'}</span><div class="tnum">${saldo > 0 ? $(saldo) : 'Cancelado'}</div></div>` : `
          <div><span class="kv-label">Alquiler</span><div class="tnum">${$(p.importe)}</div></div>
          <div><span class="kv-label">Expensas</span><div class="tnum">${p.expensas ? $(p.expensas) : '—'}</div></div>
          <div><span class="kv-label">Servicios</span><div class="tnum">${p.servicios ? $(p.servicios) : '—'}</div></div>`;
  return `
    <div class="receipt-print"><div class="receipt-box">
      <div class="receipt-side"><div>RECIBO DE ALQUILER</div><div class="receipt-nofactura">DOCUMENTO NO VÁLIDO COMO FACTURA</div></div>
      <div class="receipt-body">
        <div class="receipt-head"><img src="${LOGO}" alt=""><div class="receipt-org"><b>${esc(INMOBILIARIA.nombre)}</b><div>${esc(INMOBILIARIA.localidad)} · ${esc(INMOBILIARIA.telefono)}</div></div></div>
        <div class="receipt-row"><span class="rl">Contrato N°</span><span class="rv">${esc(c.numero || '—')}</span><span class="rl" style="margin-left:14px;">Fecha</span><span class="rv">${fdate(fechaCobro || p.fechaPago || hoyIso())}</span></div>
        <div class="receipt-row"><span class="rl">Recibido de</span><span class="rv">${esc(recibidoDe)}</span></div>
        <div class="receipt-row"><span class="rl">La suma de ${p.moneda === 'USD' ? 'US$' : '$'}</span><span class="rv tnum">${Math.round(monto).toLocaleString('es-AR')}${nota}</span></div>
        <div class="receipt-row"><span class="rl" style="white-space:normal;">${esc(letras.charAt(0).toUpperCase() + letras.slice(1))} ${nombreMoneda(p.moneda)}</span></div>
        <div class="receipt-row"><span class="rl">Por alquiler de</span><span class="rv">${esc(pr.direccion)}, ${esc(pr.localidad)}</span></div>
        <div class="receipt-row"><span class="rl">Correspondiente a</span><span class="rv">${periodoLabel(p.periodo)} (del ${desde} al ${hasta})${textoMesContrato(mesDelContrato(c, p.periodo)) ? ` · <b>${textoMesContrato(mesDelContrato(c, p.periodo)).replace(/^mes/, 'Mes')} del contrato</b>` : ''}</span></div>${operacion ? `
        <div class="receipt-row"><span class="rl">Medio de pago</span><span class="rv">Transferencia – Op. N° ${esc(operacion)}</span></div>` : ''}
        <div class="receipt-breakdown">${desglose}
        </div>${p.cargos ? `
        <div class="receipt-mini receipt-cargos">${p.cargos.map((x) => `<div class="tnum">${esc(lineaCargo(x, p.moneda))}</div>`).join('')}<div class="tnum"><b>Total del mes ${$(total)}</b></div></div>` : ''}
        <div class="receipt-sign">Firma _______________________________</div>
      </div>
    </div></div>`;
}
const CORTE = '<div class="receipt-cut"><span>✂ cortar aquí</span></div>';

function verRecibo(d, p, opc) {
  const box = abrirModal(reciboHtml(d, p, opc) + `
    <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:18px;">
      <button class="btn" data-cerrar>Cerrar</button>
      <button class="btn btn-primary" id="imprimirRecibo">${icon('printer')}Imprimir</button>
    </div>`, true);
  box.querySelector('#imprimirRecibo').onclick = () => imprimir([reciboHtml(d, p, opc)]);
}

// ---------- cobro con cuenta ----------
const pendiente = () => ({ estado: 'Pendiente', pagado: 0, fechaPago: null, medio: null, cobros: [] });
const idsMovimientos = (cobros) => (cobros || []).map((x) => x.movimientoId).filter(Boolean);
const textoSinCuenta = (medio, moneda) => `No hay ninguna cuenta activa en ${nombreMoneda(moneda)} para cobrar ${medio === 'Efectivo' ? 'en efectivo' : 'por transferencia'}. La tiene que cargar el administrador en Configuración → Cuentas.`;

// Lee el cobro como está ahora en la base. Devuelve undefined (y avisa) si no se pudo.
async function cobroActual(id) {
  try { return await leer('pagos', id); } catch (e) {
    console.error(e);
    aviso('No se pudo revisar el cobro. Revisá la conexión e intentá de nuevo.');
    return undefined;
  }
}

// Con honorarios fijos hay que saber cuánto se descontó ya este mes. Devuelve null (y avisa) si no se puede saber.
async function movimientosPrevios(d, contrato, cobros) {
  const ids = movimientosParaHonorarios(contrato, cobros);
  if (!ids.length) return [];
  // las reglas no le dejan al empleado leer lo que entró en una cuenta reservada
  if (cobros.some((x) => x.movimientoId && !d.cuentas.some((c) => c.id === x.cuentaId))) {
    aviso('Este mes ya hay un cobro en una cuenta que maneja solo el administrador y el contrato tiene honorarios fijos: el resto lo tiene que cobrar el administrador.');
    return null;
  }
  try {
    const movs = await Promise.all(ids.map((id) => leer('movimientos', id)));
    if (movs.every(Boolean)) return movs;
    console.error('Faltan movimientos de cobros anteriores', ids);
  } catch (e) {
    console.error(e);
  }
  aviso('No se pudieron revisar los cobros anteriores del mes. Revisá la conexión e intentá de nuevo.');
  return null;
}

// "Deshacer" del aviso de un cobro con cuenta: vuelve el pago como estaba y anula su movimiento. true si se deshizo.
async function deshacerCobroNuevo(id, anterior, movimientoId) {
  const actual = await cobroActual(id);
  if (actual === undefined) return;
  if (actual?.cobros?.at(-1)?.movimientoId !== movimientoId) { aviso('Ese cobro cambió después: revisalo en Cobranzas.'); return; }
  return intentar(() => guardarCobro({ pagoId: id, pago: anterior, anular: [movimientoId], motivo: 'Cobro deshecho' }), 'Cobro deshecho');
}

// "Deshacer" de un cobro que generó movimientos: pago a pendiente y movimientos anulados, todo junto.
const revirtiendo = new Set();
async function unaVez(id, fn) {
  if (revirtiendo.has(id)) return;
  revirtiendo.add(id);
  try { await fn(); } finally { revirtiendo.delete(id); }
}

// lo que se vuelve a guardar al deshacer: lo pagado, siempre desde los cobros (la base lo exige)
const antesDeRevertir = (p) => ({ estado: conEstado(p).estado, pagado: montoPagado(p), fechaPago: p.fechaPago || null, medio: p.medio || null, cobros: p.cobros || [] });

const revertirConCuenta = (d, perfil, id) => unaVez(id, async () => {
  const actual = await cobroActual(id);
  if (!actual) return;
  const conCuenta = (actual.cobros || []).filter((x) => x.movimientoId);
  if (!d.cuentasListas) { aviso('Todavía no se pudieron leer las cuentas. Intentá de nuevo.'); return; }
  // las reglas no le dejan al empleado anular lo que entró en una cuenta reservada
  if (conCuenta.some((x) => !d.cuentas.some((c) => c.id === x.cuentaId))) { aviso('Este cobro entró en una cuenta que maneja solo el administrador: lo tiene que deshacer él.'); return; }
  let movs = [];
  if (!(await intentar(async () => { movs = await Promise.all(idsMovimientos(actual.cobros).map((m) => leer('movimientos', m))); }))) return;
  const vigentes = movs.filter((m) => m && !m.anulado);
  if (!vigentes.every((m) => puedeAnularLoCargado(perfil, m))) { aviso(SOLO_LO_DE_HOY); return; }
  await revertir(perfil, id, antesDeRevertir(actual), vigentes);
});

// Pasa el mes a pendiente. Con muchos cobros va en tandas: si una falla, se avisa cómo quedó.
async function revertir(perfil, id, prev, movimientos) {
  const anulados = [];
  let queda = prev.cobros.length;
  let dejado = null;
  const volver = () => unaVez(id, () => restaurar(perfil, id, prev, anulados, queda, dejado));
  const ok = await intentar(async () => {
    for (const tanda of tandasRevertir(prev.cobros, pendiente())) {
      const suyos = movimientos.filter((m) => tanda.quitados.some((x) => x.movimientoId === m.id));
      await guardarCobro({ pagoId: id, pago: tanda.pago, anular: suyos.map((m) => m.id), motivo: 'Cobro revertido a pendiente' });
      anulados.push(...suyos);
      queda = tanda.queda;
      dejado = tanda.pago;
    }
  }, 'Cobro revertido a pendiente', volver);
  if (!ok && dejado) aviso(`Se revirtió solo una parte: quedan ${queda} cobros de este mes.`, volver);
}

// Vuelve al cobro `prev`. `desde`: cuántos de sus cobros siguen guardados; `dejado`: cómo quedó el mes al revertir.
async function restaurar(perfil, id, prev, anulados, desde, dejado) {
  const actual = await cobroActual(id);
  if (actual === undefined) return;
  const sinCambios = desde ? mismosCobros(actual, dejado) : !!actual && !montoPagado(actual) && !(actual.cobros || []).length;
  if (!sinCambios) { aviso('Ese cobro cambió después: no se restauró.'); return; }
  const faltan = prev.cobros.slice(desde);
  const motivo = motivoSinRestaurar(faltan, anulados, datos().caja?.fechaArranque, cobroSinCuentaSoloAdmin(datos().caja, perfil));
  if (motivo) { aviso(motivo); return; }
  let restaurado;
  try { restaurado = restaurarCobros(faltan, anulados, perfil.uid, () => nuevoId('movimientos')); } catch (e) { aviso(e.message); return; }
  const completo = { ...prev, cobros: [...prev.cobros.slice(0, desde), ...restaurado.cobros] };
  let escritas = 0;
  const ok = await intentar(async () => {
    for (const tanda of tandasRestaurar(completo, desde)) {
      const nuevos = restaurado.nuevos.filter((n) => tanda.agregados.some((x) => x.movimientoId === n.id));
      await guardarCobro({ pagoId: id, pago: tanda.pago, nuevos });
      escritas += 1;
    }
  }, 'Cobro restaurado');
  if (!ok && escritas) aviso('Se restauró solo una parte de los cobros de este mes: revisalo en Cobranzas.');
}

function cobrarModal(d, perfil, p) {
  // `p` trae los cargos y el estado calculados; `guardado` es lo que está en la base (para deshacer y comparar)
  const guardado = d.pagos.find((x) => x.id === p.id) || null;
  const cargos = p.cargos || [];
  const aCobrarCargos = sumaCargos(p);
  // en un mes partido se avisa cuántos días se están cobrando (con el contrato terminado no hay alquiler que prorratear)
  const contrato = d.contratos.find((x) => x.id === p.contractId);
  // uno ya registrado con otro importe (de antes, o cambiado a mano) no se presenta como proporcional
  const tramo = contrato && !p.soloCargos && (p.nuevo || tramoProporcional(contrato, p)) ? diasProporcionales(contrato, p.periodo) : null;
  const huellaCargos = (lista) => JSON.stringify((lista || []).map((x) => [x.id, x.monto]));
  const c = d.contratos.find((x) => x.id === p.contractId);
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || {};
  const t = d.personas.find((x) => x.id === c.tenantId);
  const pagadoYa = p.estado === 'Parcial' ? p.pagado || 0 : 0;
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:6px;">Registrar cobro</div>
    <div class="page-sub" style="margin-bottom:14px;">${esc(pr.direccion)} — ${esc(nombreCompleto(t))} — ${periodoLabel(p.periodo)}</div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field"><label for="coAlq">Alquiler${p.moneda === 'USD' ? ' (dólares)' : ''}</label><input type="number" id="coAlq" min="0" step="any" value="${p.importe}" style="text-align:right;"><span class="cell-sub" id="coAlqNota"></span></div>
      <div class="field"><label for="coExp">Expensas</label><input type="number" id="coExp" min="0" step="100" value="${p.expensas || 0}" style="text-align:right;"></div>
      <div class="field"><label for="coServ">Servicios</label><input type="number" id="coServ" min="0" step="100" value="${p.servicios || 0}" style="text-align:right;"></div>
      <div class="field"><label>Total del mes</label><input id="coTotal" disabled style="text-align:right; font-weight:700;"></div>
      <div class="field"><label for="coMonto" id="coMontoLabel">Cobrado ahora</label><input type="number" id="coMonto" min="0" style="text-align:right;"></div>
      <div class="field"><label for="coFecha">Fecha de pago</label>${inputFecha('coFecha', hoyIso())}</div>
      <div class="field field-ancho"><label for="coMedio">Medio de pago</label><select id="coMedio"><option>Efectivo</option><option>Transferencia</option></select></div>
      <div class="field field-ancho" id="coCuentaFila" style="display:none;"><label for="coCuenta">Cuenta donde entra</label><select id="coCuenta"></select><span class="cell-sub" id="coCuentaNota" style="color:var(--danger-600);"></span></div>
      <div class="field field-ancho" id="coOperacionFila" style="display:none;"><label for="coOperacion">N° de operación</label><textarea id="coOperacion" rows="1" autocomplete="off"></textarea><span class="cell-sub">El del comprobante del inquilino.</span></div>
    </div>
    <div class="note-banner warn" id="coDup" style="display:none; margin-bottom:12px;">${icon('alert')}<div><b id="coDupTexto"></b><div style="margin-top:6px;"><button type="button" class="btn btn-sm" id="coDupOk">Registrar igual</button></div></div></div>
    ${tramo ? `<div class="note-banner info" style="margin-bottom:12px;">${icon('alert')}<div><b>Mes proporcional</b>: del ${tramo.desde} al ${tramo.hasta} (${tramo.dias} de ${tramo.total} días). El alquiler del mes entero es ${money(alquilerDelPeriodo(contrato, p.periodo), p.moneda)}. Expensas y servicios van enteros.</div></div>` : ''}
    ${cargos.length ? `<div id="coCargos" class="cell-sub" style="margin-bottom:12px;">${cargos.map((x) => `<div>${esc(lineaCargo(x, p.moneda))}</div>`).join('')}<div>Se suman al total del mes.</div></div>` : ''}
    <div class="cell-sub" id="coSinDueno" style="display:none; color:var(--warn-600); margin-bottom:12px;">${icon('alert')} Este contrato no tiene propietario cargado: la plata queda como «Sin asignar».</div>
    ${c.estado === 'Activo' && !p.soloCargos ? `<label id="coRecordarFila" style="display:none; gap:8px; align-items:flex-start; font-weight:600; margin-bottom:12px;"><input type="checkbox" id="coRecordar" checked style="margin-top:3px;"> <span>Usar estas expensas y servicios también los próximos meses<br><span class="cell-sub" style="font-weight:400;">Destildalo si es un gasto solo de este mes.</span></span></label>` : ''}
    ${botonesModal('Confirmar cobro', 'coOk')}`, true);
  const expContrato = c.expensas && c.expensas.aplica ? c.expensas.monto || 0 : 0;
  // ¿cambiaron las expensas o los servicios respecto de lo que el contrato trae todos los meses?
  const cambioFijos = () => numero('coExp') !== expContrato || numero('coServ') !== (c.serviciosMes || 0);
  const importe = () => numero('coAlq');
  const base = () => importe() + numero('coExp') + numero('coServ');
  const total = () => base() + aCobrarCargos;
  const refrescar = () => {
    const saldo = Math.max(0, total() - pagadoYa);
    box.querySelector('#coTotal').value = money(total(), p.moneda);
    box.querySelector('#coMontoLabel').textContent = `Cobrado ahora (falta ${money(saldo, p.moneda)}${pagadoYa ? ', ya pagó ' + money(pagadoYa, p.moneda) : ''})`;
    box.querySelector('#coMonto').value = saldo;
    const filaRec = box.querySelector('#coRecordarFila');
    if (filaRec) filaRec.style.display = cambioFijos() ? 'flex' : 'none';
    box.querySelector('#coAlqNota').textContent = importe() !== p.importe ? `Solo para este mes (${tramoProporcional(contrato || {}, p) ? 'el proporcional es' : 'el contrato dice'} ${money(p.importe, p.moneda)}). Si el contrato está mal, corregilo en el contrato o en Aumentos.` : '';
  };
  ['coAlq', 'coExp', 'coServ'].forEach((i) => box.querySelector('#' + i).addEventListener('input', refrescar));
  refrescar();
  const moneda = c.moneda || 'ARS';
  const opcionesCuenta = () => cuentasDeCobro(d.cuentas, perfil, campo('coMedio'), moneda);
  // la cuenta se pide solo desde la fecha de arranque (con la fecha mal escrita no se muestra: se avisa al confirmar)
  const refrescarCuenta = () => {
    const f = fecha('coFecha');
    const pide = f !== null && pideCuenta(d.caja?.fechaArranque, f || hoyIso());
    box.querySelector('#coCuentaFila').style.display = pide ? '' : 'none';
    box.querySelector('#coSinDueno').style.display = pide && !c.ownerId ? 'block' : 'none';
    if (!pide) return;
    const lista = opcionesCuenta();
    const sel = box.querySelector('#coCuenta');
    const elegida = lista.some((x) => x.id === sel.value) ? sel.value : lista.length === 1 ? lista[0].id : '';
    sel.innerHTML = (lista.length === 1 ? '' : '<option value="">Elegí la cuenta</option>') + lista.map((x) => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join('');
    sel.value = elegida;
    box.querySelector('#coCuentaNota').textContent = !d.cuentasListas ? 'Leyendo las cuentas…' : lista.length ? '' : textoSinCuenta(campo('coMedio'), moneda);
  };
  box.querySelector('#coMedio').addEventListener('change', refrescarCuenta);
  // el número repetido se registra solo si se confirma ese mismo número
  let confirmada = null;
  const sinAvisoDuplicado = () => { box.querySelector('#coDup').style.display = 'none'; };
  const refrescarOperacion = () => {
    box.querySelector('#coOperacionFila').style.display = campo('coMedio') === 'Transferencia' ? '' : 'none';
    sinAvisoDuplicado();
  };
  box.querySelector('#coMedio').addEventListener('change', refrescarOperacion);
  const operacionCampo = box.querySelector('#coOperacion');
  // en el celular 40 caracteres no entran en un renglón: el campo crece para mostrarlos enteros
  operacionCampo.addEventListener('input', () => {
    operacionCampo.style.height = 'auto';
    operacionCampo.style.height = `${operacionCampo.scrollHeight + operacionCampo.offsetHeight - operacionCampo.clientHeight}px`;
    sinAvisoDuplicado();
  });
  operacionCampo.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  refrescarOperacion();
  ['input', 'change'].forEach((ev) => box.querySelector('#coFecha').addEventListener(ev, refrescarCuenta));
  refrescarCuenta();
  const boton = box.querySelector('#coOk');
  boton.onclick = async () => {
    const monto = Math.round(numero('coMonto') * 100) / 100;
    if (monto <= 0) { aviso('Ingresá el monto cobrado'); return; }
    if (importe() <= 0 && !(p.soloCargos && importe() === 0)) { aviso('Revisá el alquiler del mes'); return; }
    if ((p.cobros || []).length >= COBROS_POR_MES) { aviso(`Este mes ya tiene ${COBROS_POR_MES} pagos cargados, que es el máximo. Deshacé el cobro y cargalo en menos pagos.`); return; }
    const saldoAntes = total() - pagadoYa;
    if (monto > saldoAntes + 0.5) {
      aviso(`Estás cobrando ${money(monto - saldoAntes, p.moneda)} más que lo que debe. Si el alquiler de este mes es mayor, cambialo en "Alquiler"; si es otro concepto, sumalo en "Servicios".`);
      return;
    }
    const fechaPago = fecha('coFecha');
    if (fechaPago === null) { aviso('La fecha de pago está mal escrita: usá dd/mm/aaaa'); return; }
    if (fechaPago && fechaPosteriorAHoy(fechaPago)) { aviso('La fecha de pago no puede ser posterior a hoy'); return; }
    const ahora = datos();
    if (faltanCargos(ahora)) return;
    const ahoraCargos = conCargos({ ...p, cargos: undefined }, ahora.cargos).cargos;
    if (huellaCargos(ahoraCargos) !== huellaCargos(cargos)) { aviso('Los cargos de este mes cambiaron. Cerrá la ventana y volvé a abrirla.'); return; }
    // sin saber si ya hay fecha de arranque no se cobra: podría quedar un cobro sin su movimiento
    if (!d.cajaLista || d.errorCaja) { aviso('Todavía no se pudo leer la configuración de caja. Revisá la conexión e intentá de nuevo.'); return; }
    let cuenta = null;
    if (pideCuenta(d.caja?.fechaArranque, fechaPago || hoyIso())) {
      if (!d.cuentasListas || d.errorCuentas) { aviso('Todavía no se pudieron leer las cuentas. Revisá la conexión e intentá de nuevo.'); return; }
      if ((p.moneda || moneda) !== moneda) { aviso(`Este cobro está en ${nombreMoneda(p.moneda)} y el contrato en ${nombreMoneda(moneda)}: revisá la moneda del contrato antes de cobrar.`); return; }
      const lista = opcionesCuenta();
      if (!lista.length) { aviso(textoSinCuenta(campo('coMedio'), moneda)); return; }
      cuenta = lista.find((x) => x.id === campo('coCuenta'));
      if (!cuenta) { refrescarCuenta(); aviso('Elegí la cuenta donde entra la plata'); return; }
    } else if (cobroSinCuentaSoloAdmin(d.caja, perfil)) {
      aviso(COBRO_DEL_ADMIN); return;
    } else if (cargos.length) {
      // sin movimiento, al propietario no le volvería lo que adelantó
      aviso('Este mes tiene reintegros: la fecha de pago tiene que ser desde la fecha de arranque de la caja'); return;
    }
    let operacion = null;
    if (campo('coMedio') === 'Transferencia') {
      operacion = normalizarOperacion(campo('coOperacion'));
      if (!operacionValida(operacion)) {
        aviso(operacion ? 'El N° de operación tiene que tener de 4 a 40 letras o números' : 'Cargá el N° de operación del comprobante');
        return;
      }
      if (operacion !== confirmada) {
        boton.disabled = true;
        let viejos;
        try { viejos = await pagosAnteriores(); } catch (e) {
          console.error(e);
          aviso('No se pudo revisar si ese comprobante ya se registró. Revisá la conexión e intentá de nuevo.');
          boton.disabled = false;
          return;
        }
        boton.disabled = false;
        // mientras se leía pudieron cerrar la ventana
        if (!boton.isConnected || !modalAbierto()) return;
        const repetido = buscarOperacion([...datos().pagos, ...viejos], operacion);
        if (repetido) {
          const numeroContrato = d.contratos.find((x) => x.id === repetido.contractId)?.numero || '—';
          box.querySelector('#coDupTexto').textContent = `Este comprobante ya se registró en el contrato N° ${numeroContrato}, ${periodoLabel(repetido.periodo)}`;
          box.querySelector('#coDup').style.display = '';
          box.querySelector('#coDupOk').onclick = () => { confirmada = operacion; sinAvisoDuplicado(); boton.onclick(); };
          return;
        }
      }
    }
    const nuevoTotal = total();
    const cobros = [...(p.cobros || []), { fecha: fechaPago || hoyIso(), monto, medio: campo('coMedio'), ...(operacion ? { operacion } : {}) }];
    const pagado = montoPagado({ cobros });
    const completo = Math.round(pagado * 100) >= Math.round(nuevoTotal * 100);
    const g = guardado;
    const prev = g ? { estado: conEstado(g).estado, pagado: montoPagado(g), fechaPago: g.fechaPago || null, medio: g.medio || null, expensas: g.expensas || 0, servicios: g.servicios || 0, cobros: g.cobros || [], importe: g.importe } : null;
    const aCargos = parteDeCargos({ monto, base: base(), cargos: aCobrarCargos, pagadoYa, cobros: p.cobros });
    if (aCargos) cobros.at(-1).cargos = aCargos;
    const registro = {
      contractId: p.contractId, periodo: p.periodo, importe: importe(), vencimiento: p.vencimiento, moneda: p.moneda || 'ARS',
      expensas: numero('coExp'), servicios: numero('coServ'),
      estado: completo ? 'Pagado' : 'Parcial', pagado,
      fechaPago: fechaPago || hoyIso(), medio: campo('coMedio'),
      cobros,
    };
    const id = idPago(p.contractId, p.periodo);
    const recordar = c.estado === 'Activo' && cambioFijos() && box.querySelector('#coRecordar')?.checked;
    const fijos = { expensas: { aplica: registro.expensas > 0, monto: registro.expensas }, serviciosMes: registro.servicios };
    // lo que el contrato traía antes, por si se deshace el cobro que lo cambió
    const fijosAntes = { expensas: c.expensas || { aplica: false, monto: 0 }, serviciosMes: c.serviciosMes || 0 };
    const devolverFijos = async () => {
      const x = datos().contratos.find((y) => y.id === c.id);
      // si alguien los cambió después, no se pisan
      if (!recordar || !x || (x.expensas?.monto || 0) !== fijos.expensas.monto || (x.serviciosMes || 0) !== fijos.serviciosMes) return;
      try { await actualizar('contratos', c.id, fijosAntes); } catch (e) {
        console.error(e);
        aviso('El cobro se deshizo, pero las expensas y servicios del contrato no volvieron: corregilos en Editar contrato.');
      }
    };
    let escribir = () => guardar('pagos', id, registro);
    let deshacer = async () => { if (await intentar(() => guardar('pagos', id, prev || pendiente()), 'Cobro deshecho')) await devolverFijos(); };
    if (cuenta) {
      boton.disabled = true; // un doble clic dejaría un movimiento sin cobro
      const actual = await cobroActual(id);
      if (actual === undefined) { boton.disabled = false; return; }
      if (!mismosCobros(actual, guardado || p)) { aviso('Este cobro cambió mientras tanto. Cerrá la ventana y volvé a abrirlo.'); boton.disabled = false; return; }
      const cobrosGuardados = actual?.cobros || [];
      const previos = await movimientosPrevios(d, c, cobrosGuardados);
      if (!previos) { boton.disabled = false; return; }
      const movimientoId = nuevoId('movimientos');
      const movimiento = armarMovimientoCobro({
        contrato: c, pago: { id, periodo: p.periodo, cobros: cobrosGuardados }, previos, monto, fecha: registro.fechaPago, cuenta,
        propiedad: pr, propietario: d.personas.find((x) => x.id === c.ownerId), uid: perfil.uid, aCargos, cargos,
      });
      Object.assign(registro.cobros.at(-1), { cuentaId: cuenta.id, movimientoId });
      escribir = () => guardarCobro({ pagoId: id, pago: registro, nuevos: [{ id: movimientoId, data: movimiento }] });
      deshacer = async () => { if (await deshacerCobroNuevo(id, prev || pendiente(), movimientoId)) await devolverFijos(); };
    }
    const ok = await intentar(async () => { await escribir(); if (recordar) await actualizar('contratos', c.id, fijos); },
      completo ? 'Cobro registrado' : `Pago parcial registrado — faltan ${money(nuevoTotal - pagado, p.moneda)}`, deshacer);
    if (!ok) boton.disabled = false;
    if (ok) {
      cerrarModal();
      verRecibo(d, { ...p, ...registro, id }, { monto, previo: pagadoYa, operacion });
    }
  };
}

function recibosDelMesModal(d, periodo) {
  const hoy = hoyIso();
  // los meses impagos de contratos finalizados se cobran desde Cobranzas: no se imprimen con el resto
  const cobros = cobrosDelMes(d.contratos, d.pagos, periodo, hoy, d.cargos, { deudaFinalizados: false });
  const C = (id) => d.contratos.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || {};
  const pend = cobros.filter((p) => { const c = C(p.contractId); return c && c.estado === 'Activo' && pendienteActualizacion(c, hoy); });
  const listos = cobros.length - pend.length;
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">Imprimir recibos — ${periodoLabel(periodo)}</div>
    <div class="page-sub" style="margin-bottom:14px;">Un recibo por alquiler del mes, cobrado o no, por el importe completo. Dos recibos por hoja A4.</div>
    <div class="task-list" style="margin-bottom:14px;">
      <div class="task-row"><span class="task-dot" style="background:var(--ok-600)"></span><div class="task-text"><b>${listos}</b> listos</div></div>
      <div class="task-row"><span class="task-dot" style="background:var(--warn-600)"></span><div class="task-text"><b>${pend.length}</b> con actualización pendiente${pend.length ? `<div class="task-sub">Saldrían con el alquiler anterior: ${pend.map((p) => esc(PR(C(p.contractId).propertyId).direccion)).join(' · ')}</div>` : ''}</div>${pend.length ? '<button class="btn btn-sm" data-cerrar data-nav="/aumentos">Ir a Aumentos</button>' : ''}</div>
    </div>
    ${pend.length ? `<div style="display:flex; flex-direction:column; gap:8px; margin-bottom:12px;">
      <label style="display:flex; gap:8px; align-items:center;"><input type="radio" name="rcAlcance" value="todos" checked> Todos (${cobros.length})</label>
      <label style="display:flex; gap:8px; align-items:center;"><input type="radio" name="rcAlcance" value="listos"> Solo los listos (${listos})</label></div>` : ''}
    <label style="display:flex; gap:8px; align-items:center; margin-bottom:6px;"><input type="checkbox" id="rcPlanilla" checked> Incluir planilla de control (primera hoja)</label>
    ${botonesModal('Imprimir', 'rcOk')}`, true);
  box.querySelector('#rcOk').onclick = () => {
    const sel = box.querySelector('input[name="rcAlcance"]:checked');
    const lista = sel && sel.value === 'listos' ? cobros.filter((p) => !pend.includes(p)) : cobros;
    if (!lista.length) { aviso('No hay recibos para imprimir'); return; }
    const paginas = [];
    if (box.querySelector('#rcPlanilla').checked) paginas.push(planillaHtml(d, lista, pend, periodo));
    for (let i = 0; i < lista.length; i += 2) {
      const entero = (p) => reciboHtml(d, p, { monto: pagoTotal(p), previo: 0 });
      paginas.push(entero(lista[i]) + (lista[i + 1] ? CORTE + entero(lista[i + 1]) : ''));
    }
    cerrarModal();
    imprimir(paginas);
  };
}

function planillaHtml(d, lista, pend, periodo) {
  const C = (id) => d.contratos.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || {};
  const P = (id) => d.personas.find((x) => x.id === id);
  const total = totalMonedas(lista.map((p) => [pagoTotal(p), p.moneda]));
  return docHead('Planilla de control de recibos', periodoLabel(periodo)) + `
    <table><thead><tr><th>Contrato</th><th>Propiedad</th><th>Inquilino</th><th class="num">Importe</th><th>Cobro</th><th>Actualización</th></tr></thead><tbody>
    ${lista.map((p) => { const c = C(p.contractId); return `<tr><td>${esc(c.numero || '—')}</td><td>${esc(PR(c.propertyId).direccion)}</td><td>${esc(nombreCompleto(P(c.tenantId)))}</td><td class="num">${money(pagoTotal(p), p.moneda)}</td><td>${esc(p.estado === 'Parcial' ? 'Parcial — ' + money(p.pagado, p.moneda) : p.estado)}</td><td>${pend.includes(p) ? '<span class="doc-warn">⚠ Pendiente</span>' : '✓'}</td></tr>`; }).join('')}
    <tr class="doc-total"><td colspan="3">${lista.length} recibos</td><td class="num">${esAdmin(perfilEnUso()) ? total : ''}</td><td colspan="2"></td></tr></tbody></table>
    ${docFoot()}`;
}

export const acciones = {
  cobrar: ({ d, perfil, ds }) => { if (faltanCargos(d)) return; const p = cobroPorId(d, ds.id, ds.p); if (p) cobrarModal(d, perfil, p); },
  'ver-recibo': ({ d, ds }) => { if (faltanCargos(d)) return; const p = cobroPorId(d, ds.id, ds.p); if (p) verRecibo(d, p); },
  'recibos-del-mes': ({ d, ds }) => { if (!faltanCargos(d)) recibosDelMesModal(d, ds.p); },
  'reintentar-cargos': () => leerCargos(),
  'deshacer-cobro': ({ d, perfil, ds }) => {
    const p = d.pagos.find((x) => x.id === ds.id);
    if (!p) return;
    if (idsMovimientos(p.cobros).length) revertirConCuenta(d, perfil, p.id);
    else unaVez(p.id, () => revertir(perfil, p.id, antesDeRevertir(p), []));
  },
};

