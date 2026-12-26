// Las cuentas de Cobranzas: lo que muestran las pantallas, la ventana de cobro y el recibo.
import { COBROS_POR_MES } from './caja.js';
import { estadoCobro } from './consultas.js';
import { money, totalMonedas } from './formato.js';
import { pagoBase, pagoTotal } from './negocio.js';

export const cobradoDe = (p) => (p.estado === 'Pagado' ? pagoTotal(p) : p.estado === 'Parcial' ? p.pagado || 0 : 0);

// Cantidad de cobros del mes que todavía faltan cobrar (excluye pagados y saldos cerrados de finalizados).
export const cantidadPorCobrar = (cobros) => (cobros || []).filter((p) => p.estado !== 'Pagado' && !p.deudaCerrada).length;

// Los totales de un mes (textos con las dos monedas) y cuántos cobros están pagados o vencidos.
// Si un cobro tiene deuda cerrada (contrato finalizado), su saldo impago no se cuenta como "falta cobrar".
export const resumenCobros = (cobros, hoy) => ({
  total: totalMonedas(cobros.map((p) => [p.deudaCerrada ? cobradoDe(p) : pagoTotal(p), p.moneda])),
  cobrado: totalMonedas(cobros.map((p) => [cobradoDe(p), p.moneda])),
  falta: totalMonedas(cobros.map((p) => [p.deudaCerrada ? 0 : pagoTotal(p) - cobradoDe(p), p.moneda])),
  pagados: cobros.filter((p) => p.estado === 'Pagado').length,
  vencidos: cobros.filter((p) => !p.deudaCerrada && estadoCobro(p, hoy) === 'Vencido').length,
});

export const totalesDeuda = (deudas) => ({
  cantidad: deudas.length,
  meses: deudas.reduce((s, x) => s + x.items.length, 0),
  total: totalMonedas(deudas.map((x) => [x.saldo, x.moneda])),
});

// En la ventana de cobro: total del mes y lo que falta, con lo escrito en el formulario.
export function totalesCobro({ alquiler, expensas, servicios, cargos, pagadoYa }) {
  const base = pagoBase({ importe: alquiler, expensas, servicios });
  const total = base + cargos;
  return { base, total, saldo: Math.max(0, total - pagadoYa) };
}

// Qué tiene de malo el monto que se quiere cobrar (el texto del aviso), o null.
export function errorDeMonto({ monto, alquiler, soloCargos, cantidadCobros, saldoAntes, moneda }) {
  if (monto <= 0) return 'Ingresá el monto cobrado';
  if (alquiler <= 0 && !(soloCargos && alquiler === 0)) return 'Revisá el alquiler del mes';
  if (cantidadCobros >= COBROS_POR_MES) return `Este mes ya tiene ${COBROS_POR_MES} pagos cargados, que es el máximo. Deshacé el cobro y cargalo en menos pagos.`;
  if (monto > saldoAntes + 0.5) return `Estás cobrando ${money(monto - saldoAntes, moneda)} más que lo que debe. Si el alquiler de este mes es mayor, cambialo en "Alquiler"; si es otro concepto, sumalo en "Servicios".`;
  return null;
}

// Qué certifica un recibo. Sin `opc`, es el último cobro registrado (o el mes entero si no hay cobros).
// `opc.monto` = lo que certifica este recibo; `opc.previo` = lo pagado antes en el mismo mes.
export function datosRecibo(p, opc) {
  if (opc) return { monto: opc.monto, previo: opc.previo || 0, operacion: opc.operacion, ...(opc.cuentaCorriente ? { cuentaCorriente: true } : {}) };
  const cobros = p.cobros || [];
  if (!cobros.length) return { monto: pagoTotal(p), previo: 0 };
  const ultimo = cobros[cobros.length - 1];
  return { monto: ultimo.monto, previo: cobros.slice(0, -1).reduce((s, x) => s + (x.monto || 0), 0), fecha: ultimo.fecha, operacion: ultimo.operacion, ...(ultimo.cuentaCorriente ? { cuentaCorriente: true } : {}) };
}

export function saldoRecibo(total, previo, monto) {
  // a centavos: la suma de importes con centavos deja un resto que se leería como saldo
  const saldo = Math.max(0, Math.round((total - previo - monto) * 100) / 100);
  return { saldo, parcial: saldo > 0 || previo > 0 };
}
