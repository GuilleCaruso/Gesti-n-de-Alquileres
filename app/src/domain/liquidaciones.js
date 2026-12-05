// Liquidaciones a propietarios (docs/diseno-propietarios-caja.md, secciones 3 y 4; etapas 8 y 9).
// Es la foto del saldo con su detalle (PROJECT_RULES 10): los montos quedan guardados porque el propietario firma ese papel.

import { compararTexto, nombreCompleto } from './consultas.js';
import { periodoLabel } from './formato.js';
import { liquidacionVigente, saldoPropietario } from './propietarios.js';

const ORIGENES = ['cobro', 'gasto', 'arreglo'];
const MONEDAS = ['ARS', 'USD'];
const centavos = (n) => Math.round((n || 0) * 100);
const moneda = (x) => (x.moneda === 'USD' ? 'USD' : 'ARS');
const suma = (lista) => lista.reduce((s, r) => s + centavos(r.monto), 0);

export const numeroTexto = (n) => 'N° ' + String(n ?? 0).padStart(4, '0');

const propios = (liquidaciones, ownerId) => liquidaciones.filter((l) => l.ownerId === ownerId && liquidacionVigente(l));

// El dueño del alquiler cobrado: a él le corresponden el cobro entero y sus honorarios.
// Los demás propietarios de un cobro solo reciben reintegros de lo que habían adelantado.
function duenoDelAlquiler(m, contratos) {
  const delContrato = contratos.find((c) => c.id === m.contractId)?.ownerId || null;
  const enReparto = (m.reparto || []).filter((r) => r.titular.startsWith('prop:')).map((r) => r.titular.slice(5));
  if (!enReparto.length) return delContrato;
  return enReparto.includes(delContrato) ? delContrato : enReparto[0];
}

// Lo que un movimiento aporta a cada columna de la liquidación de un propietario, en centavos.
function columnas(ownerId, m, contratos) {
  const suyo = suma((m.reparto || []).filter((r) => r.titular === 'prop:' + ownerId));
  const nada = { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0 };
  if (m.origen.tipo !== 'cobro') return { ...nada, [m.origen.tipo === 'gasto' ? 'gastos' : 'arreglos']: suyo };
  const honorarios = duenoDelAlquiler(m, contratos) === ownerId ? suma((m.reparto || []).filter((r) => r.titular === 'honorarios')) : 0;
  return { ...nada, cobrado: suyo + honorarios, honorarios };
}

// Cobros, gastos y arreglos suyos que no están anulados ni en otra de SUS liquidaciones.
export function movimientosSinLiquidar(ownerId, movimientos, contratos, liquidaciones) {
  const liquidados = new Set(propios(liquidaciones, ownerId).flatMap((l) => l.movimientos || []));
  return movimientos.filter((m) => !m.anulado && !liquidados.has(m.id) && ORIGENES.includes(m.origen?.tipo)
    && ((m.reparto || []).some((r) => r.titular === 'prop:' + ownerId) || (m.origen.tipo === 'cobro' && duenoDelAlquiler(m, contratos) === ownerId)));
}

// Arma la liquidación con todo lo nuevo. El neto es el saldo del propietario en ese momento; el saldo anterior,
// lo que falta para llegar a él (lo pendiente de la anterior, corregido si después se anuló algo ya liquidado).
export function armarLiquidacion({ ownerId, movimientos, contratos, liquidaciones, usuario, fecha }) {
  const nuevos = movimientosSinLiquidar(ownerId, movimientos, contratos, liquidaciones);
  const saldo = saldoPropietario(ownerId, movimientos, liquidaciones);
  if (!nuevos.length && !saldo.ARS && !saldo.USD) throw new Error('No hay nada para liquidar: no tiene movimientos nuevos ni saldo pendiente');
  const totales = Object.fromEntries(MONEDAS.map((mon) => {
    const t = { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0 };
    nuevos.filter((m) => moneda(m) === mon).forEach((m) => Object.entries(columnas(ownerId, m, contratos)).forEach(([k, v]) => { t[k] += v; }));
    const neto = centavos(saldo[mon]);
    const anterior = neto - (t.cobrado - t.honorarios - t.gastos - t.arreglos);
    return [mon, Object.fromEntries(Object.entries({ ...t, saldoAnterior: anterior, neto }).map(([k, v]) => [k, v / 100]))];
  }));
  // correlativo; el id del documento es el número, así dos personas a la vez no pueden repetirlo
  const numero = Math.max(0, ...liquidaciones.map((l) => l.numero || 0)) + 1;
  return { id: String(numero), liquidacion: { ownerId, numero, fecha, creadaPor: usuario.uid, movimientos: nuevos.map((m) => m.id), totales, pagos: [], estado: 'Emitida' } };
}

export function pendiente(l) {
  return Object.fromEntries(MONEDAS.map((mon) => [mon, (centavos(l.totales?.[mon]?.neto) - suma((l.pagos || []).filter((p) => moneda(p) === mon))) / 100]));
}

// La siguiente liquidación vigente del mismo propietario, o null: lo pendiente pasa a ella.
export const incluidaEn = (l, liquidaciones) =>
  propios(liquidaciones, l.ownerId).filter((x) => x.numero > l.numero).sort((a, b) => a.numero - b.numero)[0] || null;

export const anteriorDe = (l, liquidaciones) =>
  propios(liquidaciones, l.ownerId).filter((x) => x.numero < l.numero).sort((a, b) => b.numero - a.numero)[0] || null;

// Si el saldo anterior no coincide con lo que quedó pendiente de la anterior, es porque después se anuló algo.
export function ajusteAnterior(l, liquidaciones) {
  const anterior = anteriorDe(l, liquidaciones);
  if (!anterior) return null;
  const quedo = pendiente(anterior);
  const [ARS, USD] = MONEDAS.map((mon) => (centavos(l.totales?.[mon]?.saldoAnterior) - centavos(quedo[mon])) / 100);
  return ARS || USD ? { anterior, ARS, USD } : null;
}

export function estadoLiquidacion(l, liquidaciones) {
  if (!liquidacionVigente(l)) return 'Anulada';
  const siguiente = l.estado === 'Pagada' ? null : incluidaEn(l, liquidaciones);
  return siguiente ? 'Incluida en la ' + numeroTexto(siguiente.numero) : l.estado;
}

export const hayEnMoneda = (l, mon) => Object.values(l.totales?.[mon] || {}).some((v) => v);

// Las líneas del papel, por moneda y por propiedad, desde los movimientos guardados en la liquidación
// (aunque después se hayan anulado: es lo que se firmó).
export function detalleLiquidacion(l, { movimientos, contratos, propiedades, personas }) {
  const suyos = (l.movimientos || []).map((id) => movimientos.find((m) => m.id === id)).filter(Boolean)
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  return MONEDAS.map((mon) => {
    const grupos = new Map();
    suyos.filter((m) => moneda(m) === mon).forEach((m) => {
      const direccion = propiedades.find((p) => p.id === m.propertyId)?.direccion || 'Propiedad sin datos';
      const g = grupos.get(m.propertyId) || { direccion, cobros: [], honorarios: 0, gastos: [], arreglos: [] };
      grupos.set(m.propertyId, g);
      const c = columnas(l.ownerId, m, contratos);
      if (m.origen.tipo === 'cobro') {
        const inquilino = personas.find((p) => p.id === contratos.find((x) => x.id === m.contractId)?.tenantId);
        g.cobros.push({ mes: m.periodo ? periodoLabel(m.periodo) : '—', inquilino: nombreCompleto(inquilino), monto: c.cobrado / 100, fecha: m.fecha });
        g.honorarios = (centavos(g.honorarios) + c.honorarios) / 100;
      } else {
        // el detalle del movimiento termina en la dirección, que ya está en el título del grupo
        const texto = String(m.origen.detalle || '').replace(' – ' + direccion, '');
        g[m.origen.tipo === 'gasto' ? 'gastos' : 'arreglos'].push({ concepto: texto, monto: (c.gastos + c.arreglos) / 100, fecha: m.fecha });
      }
    });
    return { moneda: mon, propiedades: [...grupos.values()].sort((a, b) => compararTexto(a.direccion, b.direccion)) };
  }).filter((x) => x.propiedades.length);
}

export const faltanMovimientos = (l, movimientos) => (l.movimientos || []).some((id) => !movimientos.some((m) => m.id === id));
