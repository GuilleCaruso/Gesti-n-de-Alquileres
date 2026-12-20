// Reglas de negocio confirmadas en el prototipo (ver PROJECT_RULES.md, sección 4).
// Funciones puras: no leen ni escriben la base. Se prueban en tests/domain.

import { money, nextPeriodo } from './formato.js';
import { diaArgentina } from './hoy.js';

// El mismo rango que exige firestore.rules para ICL e IPC (en %).
export const indiceValido = (v) => Number.isFinite(v) && v >= -100 && v <= 1000;

export const HONORARIOS_DEFAULT = { tipo: 'porcentaje', valor: 5 };

// Parte base del período (la que lleva honorarios): alquiler + expensas + servicios.
export const pagoBase = (p) => p.importe + (p.expensas || 0) + (p.servicios || 0);
// Cargos al inquilino de ese mes (se calculan desde los gastos, ver cargos.js).
export const sumaCargos = (p) => (p.cargos || []).reduce((s, c) => s + Math.round(c.monto * 100), 0) / 100;
// Total del período: base + cargos.
export const pagoTotal = (p) => pagoBase(p) + sumaCargos(p);

// Lo pagado de un mes es la suma de sus cobros. Sin lista de cobros (dato muy viejo), el monto guardado.
export const montoPagado = (p) => (p.cobros ? p.cobros.reduce((s, x) => s + Math.round((x.monto || 0) * 100), 0) / 100 : p.pagado || 0);

// El cobro con lo pagado y el estado calculados desde los montos: el `estado` guardado no se mira.
export function conEstado(p) {
  const pagado = montoPagado(p);
  const estado = pagado <= 0 ? 'Pendiente' : Math.round(pagado * 100) >= Math.round(pagoTotal(p) * 100) ? 'Pagado' : 'Parcial';
  return p.estado === estado && (p.pagado || 0) === pagado ? p : { ...p, pagado, estado };
}

// Lo cobrado que NO va al propietario (expensas/servicios destildados al cobrar).
export const noLiquida = (p) =>
  (p.expensas && p.expensasLiq === false ? p.expensas : 0) + (p.servicios && p.serviciosLiq === false ? p.servicios : 0);

// Honorarios de un mes sobre lo que se liquida: porcentaje, o monto fijo si hubo cobro (nunca más que lo cobrado).
export function calcHonorarios(honorarios, monto) {
  if (monto <= 0) return 0;
  const h = honorarios || HONORARIOS_DEFAULT;
  return h.tipo === 'fijo' ? Math.min(h.valor, monto) : Math.round((monto * h.valor) / 100);
}

export const honorariosLabel = (h, moneda) => {
  const x = h || HONORARIOS_DEFAULT;
  return x.tipo === 'fijo' ? 'monto fijo ' + money(x.valor, moneda) : x.valor + '%';
};

// En qué liquidación se descuenta un arreglo a cargo del propietario:
// la del mes en que se arregló (y se pagó al especialista) si todavía no se le pagó al propietario;
// si ya se le pagó, la siguiente. `liquidacionPagada(periodo)` dice si la de ese mes ya se pagó.
export function periodoDescuento(arreglo, liquidacionPagada) {
  if (arreglo.periodoLiquidacion) return arreglo.periodoLiquidacion;
  if (arreglo.pagadoPor !== 'Propietario' || !arreglo.fechaResuelto) return null;
  let per = arreglo.fechaResuelto.slice(0, 7);
  for (let i = 0; i < 120 && liquidacionPagada(per); i++) per = nextPeriodo(per);
  return per;
}

// Contrato con actualización vencida a la fecha `hoyIso`.
// "Cada 24 meses" en un contrato de dos años: la próxima cae después del fin, así que no hay nada que actualizar.
export const sinAumento = (contrato) => contrato.tipoAumento === 'SinAumento';
export const pendienteActualizacion = (contrato, hoyIso) => !sinAumento(contrato) && contrato.proxAct <= hoyIso
  && !(Number(contrato.frecuencia) === 24 && contrato.fin && contrato.proxAct > contrato.fin);

// Próximo alquiler sugerido según el índice, redondeado a $500.
// Redondeo de los aumentos: a los $1.000 más cercanos (655.750 → 656.000; 630.400 → 630.000).
// En dólares, a los US$ 10.
export const redondearAumento = (n, moneda) => (moneda === 'USD' ? Math.round(n / 10) * 10 : Math.round(n / 1000) * 1000);

// ¿Falta el índice del mes para calcular este contrato? (ICL o IPC sin cargar)
export const faltaIndice = (contrato, indices) =>
  ['ICL', 'IPC'].includes(contrato.tipoAumento) && !(Number(indices?.[contrato.tipoAumento]) > 0);

export function computeNuevo(contrato, indices) {
  const r = (n) => redondearAumento(n, contrato.moneda);
  if (contrato.tipoAumento === 'ICL') return r(contrato.alquilerActual * (1 + indices.ICL / 100));
  if (contrato.tipoAumento === 'IPC') return r(contrato.alquilerActual * (1 + indices.IPC / 100));
  if (contrato.tipoAumento === 'Fijo') return r(contrato.alquilerActual * (1 + contrato.pctFijo / 100));
  return contrato.alquilerActual;
}

// Solo se calculan solos los que aumentan cada 3 meses: los índices que se cargan son los del trimestre.
// Devuelve por qué hay que actualizarlo a mano, o '' si se calcula solo.
export function motivoManual(contrato, indices) {
  if (contrato.tipoAumento === 'Personalizado') return 'Personalizado: acuerdo entre partes';
  const cada = Number(contrato.frecuencia || 3);
  if (cada !== 3) return `Aumenta cada ${cada} meses`;
  return faltaIndice(contrato, indices) ? `Falta el ${contrato.tipoAumento} del mes` : '';
}

export const conPorcentaje = (contrato, pct) => redondearAumento(contrato.alquilerActual * (1 + pct / 100), contrato.moneda);

// Lo que queda escrito en el historial y en la nota. `pct`: el porcentaje cargado a mano, si lo hubo.
export function etiquetaAumento(contrato, indices, nuevo, pct = null) {
  const { tipoAumento: tipo } = contrato;
  if (tipo === 'Personalizado') return 'Acuerdo entre partes';
  const nombre = tipo === 'Fijo' ? 'Porcentaje fijo' : tipo;
  if (pct !== null) return nuevo === conPorcentaje(contrato, pct) ? `${nombre} ${pct}%` : 'Ajuste manual';
  const otroPlazo = tipo !== 'Fijo' && Number(contrato.frecuencia || 3) !== 3;
  if (otroPlazo || nuevo !== computeNuevo(contrato, indices)) return 'Ajuste manual';
  return `${nombre} ${tipo === 'Fijo' ? contrato.pctFijo : indices[tipo]}%`;
}

// De cuándo son los índices cargados (config/indices). `actualizadoEn` null = recién guardado, con la hora del servidor en camino.
export function estadoIndices(indices, hoy) {
  const fecha = diaArgentina(indices?.actualizadoEn);
  const sinFecha = !fecha && indices?.actualizadoEn !== null;
  return { fecha, viejos: sinFecha || (!!fecha && fecha.slice(0, 7) < hoy.slice(0, 7)), sinFecha };
}
