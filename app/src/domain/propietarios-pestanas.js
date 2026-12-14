// Las pestañas de Propietarios que miran un mes. Todo se calcula; no se guarda nada.
import { deudas } from './consultas.js';
import { exacto } from './formato.js';
import { estadoLiquidacion, movimientosSinLiquidar, numeroTexto, pendiente, sePuedePagar } from './liquidaciones.js';
import { liquidacionVigente } from './propietarios.js';

const delMes = (fecha, periodo) => String(fecha || '').startsWith(periodo);

function estadoDelMes(l, liquidaciones) {
  const estado = estadoLiquidacion(l, liquidaciones);
  if (estado === 'Pagada' || estado.startsWith('Incluida')) return estado;
  if (!sePuedePagar(l, liquidaciones)) return 'Emitida, sin importe a pagar';
  if (!(l.pagos || []).length) return 'Emitida, falta pagar al propietario';
  const falta = Object.entries(pendiente(l)).filter(([, v]) => v > 0).map(([moneda, v]) => exacto(v, moneda));
  return `Pagada parcial (falta ${falta.join(' · ')})`;
}

// Una fila por propietario con liquidación vigente emitida en el mes: la última de ese mes.
export function liquidadosDelMes(periodo, liquidaciones) {
  const ultima = new Map();
  liquidaciones.filter((l) => liquidacionVigente(l) && delMes(l.fecha, periodo)).sort((a, b) => a.numero - b.numero)
    .forEach((l) => ultima.set(l.ownerId, l));
  return [...ultima].map(([ownerId, liquidacion]) => ({ ownerId, liquidacion, numero: numeroTexto(liquidacion.numero), estado: estadoDelMes(liquidacion, liquidaciones) }));
}

// Propietarios con cobros, gastos o arreglos del mes todavía sin liquidar → cuántos son. Tener saldo no alcanza:
// después del redondeo casi todos tienen un saldito.
export function aLiquidar(periodo, ownerIds, movimientos, contratos, liquidaciones) {
  // primero el mes: esto se recalcula en cada redibujo y por cada propietario
  const suyosDelMes = movimientos.filter((m) => delMes(m.fecha, periodo));
  return new Map(ownerIds.map((id) => [id, movimientosSinLiquidar(id, suyosDelMes, contratos, liquidaciones).length])
    .filter(([, cuantos]) => cuantos > 0));
}

// Los alquileres de ese mes sin pagar, con el mismo criterio que Deudores, por propietario del contrato.
export function faltaPagar(periodo, contratos, pagos, hoy, cargos) {
  const porDueno = new Map();
  deudas(contratos, pagos, hoy, cargos).forEach(({ contrato, moneda, items }) => {
    const item = items.find((x) => x.periodo === periodo);
    if (!item || !contrato.ownerId) return;
    porDueno.set(contrato.ownerId, [...(porDueno.get(contrato.ownerId) || []), { contrato, moneda, saldo: item.saldo }]);
  });
  return porDueno;
}
