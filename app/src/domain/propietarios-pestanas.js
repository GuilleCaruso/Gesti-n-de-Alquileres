// Las pestañas de Propietarios que miran un mes. Todo se calcula; no se guarda nada.
import { exacto } from './formato.js';
import { estadoLiquidacion, movimientosSinLiquidar, numeroTexto, pendiente, sePuedePagar } from './liquidaciones.js';
import { liquidacionVigente } from './propietarios.js';
import { resumenLiquidacion } from './resumen-liquidacion.js';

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

// ¿Queda plata por pagarle por esta? Si ya pasó a una posterior, se mira si esa todavía se debe.
function seLeDebe(l, liquidaciones) {
  if (sePuedePagar(l, liquidaciones)) return true;
  if (l.estado === 'Pagada' || !Object.values(pendiente(l)).some((v) => v > 0)) return false;
  return liquidaciones.some((x) => x.ownerId === l.ownerId && x.numero > l.numero && sePuedePagar(x, liquidaciones));
}

// Reparte las filas de liquidadosDelMes: cada una suma su `resumen` y su `grupo` ('emitidas', 'faltantes' o 'pagados').
// `grupo` null: está pagada, pero sin el resumen completo no se sabe si le faltaron alquileres.
// `datos` es lo que pide resumenLiquidacion; `listaDeudas` se calcula una sola vez para todas las filas.
export function clasificarLiquidados(filas, datos, { hoy, listaDeudas } = {}) {
  return filas.map((f) => {
    const l = f.liquidacion;
    const resumen = resumenLiquidacion(l, datos, { hoy, listaDeudas });
    let grupo = null;
    if (seLeDebe(l, datos.liquidaciones)) grupo = 'emitidas';
    else if (resumen.estado === 'listo') {
      const sinImporte = l.estado !== 'Pagada' && !(l.pagos || []).length && !Object.values(pendiente(l)).some((v) => v > 0);
      grupo = !sinImporte && resumen.pagados < resumen.total ? 'faltantes' : 'pagados';
    }
    return { ...f, resumen, grupo };
  });
}
