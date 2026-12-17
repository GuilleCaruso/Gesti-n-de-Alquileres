// Constancia de boletas impagas de contratos finalizados (luz, gas, agua, municipal, expensas, daños, otro).
// No toca cuentas, movimientos, cobros ni liquidaciones, ni suma a la deuda de alquiler.
import { exacto, money, periodoLabel } from './formato.js';
import { fechaPosteriorAHoy } from './permisos.js';

export const CONCEPTOS_BOLETA = ['Luz', 'Gas', 'Agua', 'Municipal', 'Expensas', 'Daños', 'Otro'];
export const MONEDAS_BOLETA = ['ARS', 'USD'];

export const esFinalizado = (c) => !!c && c.estado !== 'Activo';
export const estadoBoleta = (b) => (b?.anulada ? 'anulada' : b?.pagada ? 'pagada' : 'pendiente');
export const boletaPendiente = (b) => estadoBoleta(b) === 'pendiente';

export const periodoValido = (p) => typeof p === 'string' && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(p);

export function etiquetaPeriodoBoleta(b) {
  if (!b?.periodoDesde || !periodoValido(b.periodoDesde)) return '';
  if (b.periodoHasta && periodoValido(b.periodoHasta) && b.periodoHasta > b.periodoDesde) {
    return `${periodoLabel(b.periodoDesde)} a ${periodoLabel(b.periodoHasta)}`;
  }
  return periodoLabel(b.periodoDesde);
}

export function etiquetaBoleta(b) {
  const det = b.detalle ? ` (${b.detalle})` : '';
  return `${b.concepto}${det} · ${etiquetaPeriodoBoleta(b)}`;
}

// Arma y valida una boleta nueva. Lanza Error con mensaje claro si falta o está mal un dato.
export function armarBoleta({ contrato, concepto, periodoDesde, periodoHasta, monto, moneda, detalle }) {
  if (!esFinalizado(contrato)) throw new Error('Elegí un contrato finalizado');
  if (!CONCEPTOS_BOLETA.includes(concepto)) throw new Error('Elegí el concepto');
  const desde = String(periodoDesde || '').trim();
  const hastaRaw = String(periodoHasta || '').trim();
  if (!periodoValido(desde)) throw new Error('Elegí el mes desde');
  if (hastaRaw && !periodoValido(hastaRaw)) throw new Error('Revisá el mes hasta');
  if (hastaRaw && hastaRaw < desde) throw new Error('El mes hasta no puede ser anterior al mes desde');
  const valor = Math.round(Number(monto) * 100) / 100;
  if (!Number.isFinite(valor) || valor <= 0 || valor >= 1e12) throw new Error('Ingresá un importe mayor a cero');
  if (!MONEDAS_BOLETA.includes(moneda)) throw new Error('Elegí la moneda');
  const det = String(detalle || '').trim();
  if (concepto === 'Otro' && !det) throw new Error('Con "Otro" tenés que escribir el detalle');
  return {
    contractId: contrato.id,
    concepto,
    periodoDesde: desde,
    periodoHasta: hastaRaw && hastaRaw !== desde ? hastaRaw : null,
    monto: valor,
    moneda,
    detalle: det,
  };
}

// Boletas pendientes ya cargadas del mismo contrato, concepto y período (avisa antes de guardar, sin impedirlo).
export function boletasDuplicadas(boletas, nueva) {
  const hasta = nueva.periodoHasta || null;
  return (boletas || []).filter((b) => boletaPendiente(b)
    && b.contractId === nueva.contractId
    && b.concepto === nueva.concepto
    && b.periodoDesde === nueva.periodoDesde
    && (b.periodoHasta || null) === hasta);
}

export function validarPagoBoleta({ fecha, nota, ahora }) {
  if (!fecha || typeof fecha !== 'string' || !/^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(fecha)) {
    throw new Error('Revisá la fecha de pago: usá dd/mm/aaaa');
  }
  if (fechaPosteriorAHoy(fecha, ahora)) throw new Error('La fecha de pago no puede ser posterior a hoy');
  return { fecha, nota: String(nota || '').trim() };
}

export function validarAnulacionBoleta(motivo) {
  const m = String(motivo || '').trim();
  if (!m) throw new Error('Escribí el motivo de la anulación');
  return m;
}

// Total de boletas pendientes por moneda, sin mezclar pesos y dólares.
export function totalesBoletas(boletas) {
  const t = { ARS: 0, USD: 0 };
  (boletas || []).filter(boletaPendiente).forEach((b) => {
    const m = b.moneda === 'USD' ? 'USD' : 'ARS';
    t[m] += Math.round((Number(b.monto) || 0) * 100);
  });
  const ARS = t.ARS / 100;
  const USD = t.USD / 100;
  const texto = [ARS || !USD ? exacto(ARS, 'ARS') : null, USD ? exacto(USD, 'USD') : null].filter(Boolean).join(' + ');
  return { ARS, USD, texto };
}

const msDe = (t) => (typeof t?.toDate === 'function' ? t.toDate().getTime() : typeof t === 'number' ? t : 0);

// Separa las boletas de un contrato en pendientes e historial (pagadas y anuladas).
export function boletasDeContrato(boletas, contractId) {
  const suyas = (boletas || []).filter((b) => b.contractId === contractId);
  const pendientes = suyas.filter(boletaPendiente).sort((a, b) => String(a.periodoDesde || '').localeCompare(String(b.periodoDesde || '')) || String(a.concepto || '').localeCompare(String(b.concepto || '')));
  const historial = suyas.filter((b) => !boletaPendiente(b)).sort((a, b) => msDe(b.anulada?.en || b.pagada?.en) - msDe(a.anulada?.en || a.pagada?.en));
  return { pendientes, historial };
}

// Separa Deudores en dos pestañas:
// - `vigentes`: contratos activos (incluidos los vencidos sin finalizar) con deuda de alquiler.
// - `finalizados`: contratos finalizados con deuda de alquiler, boletas pendientes o las dos cosas.
export function separarDeudores({ deudasAlquiler = [], contratos = [], boletas = [] }) {
  const vigentes = deudasAlquiler.filter((x) => !esFinalizado(x.contrato));
  const deudaPorContrato = new Map(deudasAlquiler.filter((x) => esFinalizado(x.contrato)).map((x) => [x.contrato.id, x]));
  const boletasPorContrato = new Map();
  (boletas || []).filter(boletaPendiente).forEach((b) => {
    if (!boletasPorContrato.has(b.contractId)) boletasPorContrato.set(b.contractId, []);
    boletasPorContrato.get(b.contractId).push(b);
  });
  const ids = new Set([...deudaPorContrato.keys(), ...boletasPorContrato.keys()]);
  const finalizados = [];
  ids.forEach((cid) => {
    const alquiler = deudaPorContrato.get(cid) || null;
    const contrato = alquiler?.contrato || contratos.find((c) => c.id === cid);
    if (!contrato || !esFinalizado(contrato)) return;
    const pendientes = (boletasPorContrato.get(cid) || []).slice().sort((a, b) => String(a.periodoDesde || '').localeCompare(String(b.periodoDesde || '')) || String(a.concepto || '').localeCompare(String(b.concepto || '')));
    if (!alquiler && !pendientes.length) return;
    finalizados.push({
      contrato,
      alquiler,
      boletas: pendientes,
      totalBoletas: totalesBoletas(pendientes),
    });
  });
  // primero los que deben más meses de alquiler, después más boletas, después fecha de finalización más reciente
  finalizados.sort((a, b) => (b.alquiler?.items.length || 0) - (a.alquiler?.items.length || 0)
    || b.boletas.length - a.boletas.length
    || String(b.contrato.finalizadoEl || '').localeCompare(String(a.contrato.finalizadoEl || '')));
  return { vigentes, finalizados };
}

// Indicadores de la pestaña "Ya se fueron": alquileres y boletas siempre separados, sin mezclar monedas.
export function resumenFinalizados(finalizados) {
  const conAlquiler = finalizados.map((x) => x.alquiler).filter(Boolean);
  const todasBoletas = finalizados.flatMap((x) => x.boletas);
  const alquileresPorMoneda = (m) => conAlquiler.filter((x) => (x.moneda || 'ARS') === m).reduce((s, x) => s + Math.round((x.saldo || 0) * 100), 0) / 100;
  const ars = alquileresPorMoneda('ARS');
  const usd = alquileresPorMoneda('USD');
  return {
    cantidad: finalizados.length,
    mesesAlquiler: conAlquiler.reduce((s, x) => s + x.items.length, 0),
    totalAlquiler: [ars || !usd ? money(ars, 'ARS') : null, usd ? money(usd, 'USD') : null].filter(Boolean).join(' + '),
    cantidadBoletas: todasBoletas.length,
    totalBoletas: totalesBoletas(todasBoletas).texto,
  };
}

// Mensaje de WhatsApp para un contrato finalizado:
// - solo alquiler: mismo tono que hoy
// - solo boletas: no habla de alquileres, pide pagarlas y mandar comprobante
// - los dos: un solo mensaje con cada grupo, su detalle y su total
export function mensajeReclamoFinalizado({ nombre = '', direccion = '', alquiler = null, boletas = [] }) {
  const pendBoletas = (boletas || []).filter(boletaPendiente);
  const hayAlquiler = !!(alquiler && alquiler.items?.length);
  const hayBoletas = pendBoletas.length > 0;
  if (!hayAlquiler && !hayBoletas) return '';
  const detalleAlquiler = hayAlquiler
    ? alquiler.items.map((i) => `${periodoLabel(i.periodo)}: ${money(i.saldo, alquiler.moneda)}${i.parcial ? ' (saldo)' : ''}`).join(', ')
    : '';
  const detalleBoletas = hayBoletas
    ? pendBoletas.map((b) => `${etiquetaBoleta(b)}: ${exacto(b.monto, b.moneda)}`).join(', ')
    : '';
  const totBoletas = hayBoletas ? totalesBoletas(pendBoletas).texto : '';
  if (hayAlquiler && !hayBoletas) {
    return `Hola ${nombre}! Te escribimos de Caruso Propiedades. Según nuestros registros, del alquiler de ${direccion} está pendiente de pago: ${detalleAlquiler}.${alquiler.items.length > 1 ? ` Total: ${money(alquiler.saldo, alquiler.moneda)}.` : ''} Si ya lo abonaste, por favor envianos el comprobante. Cualquier consulta, quedamos a disposición.`;
  }
  if (!hayAlquiler && hayBoletas) {
    const varias = pendBoletas.length > 1;
    return `Hola ${nombre}! Te escribimos de Caruso Propiedades. Según nuestros registros, de ${direccion} ${varias ? 'quedan boletas pendientes' : 'queda una boleta pendiente'} de pago: ${detalleBoletas}. Total de boletas: ${totBoletas}. Por favor, ${varias ? 'abonalas' : 'abonala'} y envianos el comprobante de pago. Cualquier consulta, quedamos a disposición.`;
  }
  const varias = pendBoletas.length > 1;
  return `Hola ${nombre}! Te escribimos de Caruso Propiedades. Según nuestros registros, de ${direccion} queda pendiente de pago:\n- Alquileres: ${detalleAlquiler}. Total de alquileres: ${money(alquiler.saldo, alquiler.moneda)}.\n- Boletas: ${detalleBoletas}. Total de boletas: ${totBoletas}.\nPara ${varias ? 'las boletas, por favor abonalas' : 'la boleta, por favor abonala'} y envianos el comprobante de pago; si ya abonaste el alquiler, envianos también el comprobante. Cualquier consulta, quedamos a disposición.`;
}
