// Cargos al inquilino (docs/etapas-5-a-10.md, Etapa 5): lo que la inmobiliaria pagó y se le suma a un mes del alquiler.
// Se calculan desde los gastos y los arreglos; no se copian al pago (PROJECT_RULES, regla 9).

import { pagoBase, sumaCargos } from './negocio.js';

const centavos = (n) => Math.round((n || 0) * 100);
const concepto = (tipo, detalle) => (detalle ? `${tipo} – ${detalle}` : tipo);

// Todo lo cargado a inquilinos que sigue vigente: gastos, y arreglos ya arreglados (pagados al especialista).
function vigentes(gastos = [], arreglos = []) {
  const cargo = (x, origen, texto, monto) => ({ contractId: x.contractId, periodo: x.periodoCargo, cargo: { id: x.id, origen, concepto: texto, monto, ownerId: x.ownerId || null } });
  return [
    ...gastos.filter((g) => g.aCargo === 'inquilino' && !g.anulado).map((g) => cargo(g, 'gasto', concepto(g.tipo, g.detalle), g.monto)),
    ...arreglos.filter((a) => a.pagaQuien === 'inquilino' && a.etapa === 'Arreglado' && !a.anulado).map((a) => cargo(a, 'arreglo', concepto('Arreglo', a.descripcion), a.costo)),
  ];
}

// Cargos de un mes de un contrato: [{ id, origen, concepto, monto, ownerId }].
export const cargosDelMes = (contractId, periodo, gastos, arreglos) =>
  vigentes(gastos, arreglos).filter((x) => x.contractId === contractId && x.periodo === periodo).map((x) => x.cargo);

// En qué meses de qué contratos hay cargos: [{ contractId, periodo }]. `fuentes`: { gastos, arreglos }.
export const mesesConCargos = (fuentes) => vigentes(fuentes?.gastos, fuentes?.arreglos).map(({ contractId, periodo }) => ({ contractId, periodo }));

// El cobro de un mes con sus cargos. Con cargos, lo pagado y el estado salen de los montos:
// un mes ya pagado al que se le agrega un cargo vuelve a tener saldo.
export function conCargos(pago, fuentes) {
  const cargos = cargosDelMes(pago.contractId, pago.periodo, fuentes?.gastos, fuentes?.arreglos);
  if (!cargos.length) return pago;
  const base = pagoBase(pago);
  const pagado = pago.estado === 'Pagado' ? Math.max(pago.pagado || 0, base) : pago.estado === 'Parcial' ? pago.pagado || 0 : 0;
  const conTodo = { ...pago, cargos };
  const total = base + sumaCargos(conTodo);
  const estado = pagado <= 0 ? 'Pendiente' : centavos(pagado) >= centavos(total) ? 'Pagado' : 'Parcial';
  return { ...conTodo, pagado, estado };
}

// Cuánto de este pago va a los cargos: en proporción entre lo que falta de la base y lo que falta de los cargos.
// `cobros`: los pagos anteriores del mes; cada uno anota en `cargos` cuánto fue a cargos.
export function parteDeCargos({ monto, base, cargos, pagadoYa, cobros }) {
  const aCargosYa = (cobros || []).reduce((s, x) => s + centavos(x.cargos), 0);
  const faltaCargos = Math.max(0, centavos(cargos) - aCargosYa);
  if (!faltaCargos) return 0;
  const faltaBase = Math.max(0, centavos(base) - Math.max(0, centavos(pagadoYa) - aCargosYa));
  const pago = centavos(monto);
  const proporcion = Math.round((pago * faltaCargos) / (faltaBase + faltaCargos));
  return Math.min(faltaCargos, pago, Math.max(proporcion, pago - faltaBase)) / 100;
}

// La parte de un pago que fue a cargos, repartida entre quienes los adelantaron: [{ titular, centavos }].
export function repartoCargos(aCargos, cargos) {
  const total = centavos(aCargos);
  if (!total) return [];
  const suma = (cargos || []).reduce((s, c) => s + centavos(c.monto), 0);
  if (!suma) throw new Error('Hay un pago a cargos pero el mes no tiene cargos');
  let resto = total;
  return cargos.map((c, i) => {
    const parte = i === cargos.length - 1 ? resto : Math.min(resto, Math.floor((total * centavos(c.monto)) / suma));
    resto -= parte;
    return { titular: c.ownerId ? 'prop:' + c.ownerId : 'sinAsignar', centavos: parte };
  });
}

// ¿El mes ya tiene cobros? Entonces sus cargos no se pueden anular sin deshacerlos antes.
export const mesConCobros = (pago) => !!pago && ((pago.pagado || 0) > 0 || (pago.cobros || []).length > 0);
