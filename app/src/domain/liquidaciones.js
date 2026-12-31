// Liquidaciones a propietarios (docs/diseno-propietarios-caja.md, secciones 3 y 4; etapas 8 y 9).
// Es la foto del saldo con su detalle (PROJECT_RULES 10): los montos quedan guardados porque el propietario firma ese papel.

import { cuentasEnLista, montoValido, porTitular } from './caja.js';
import { armarCompensaciones } from './compensacion.js';
import { compararTexto, nombreCompleto } from './consultas.js';
import { exacto, money, periodoLabel } from './formato.js';
import { validarFecha } from './gastos.js';
import { esAdmin } from './permisos.js';
import { liquidacionVigente, saldoPropietario } from './propietarios.js';

const AJUSTE = 'ajusteHonorarios';
// el depósito va entero al propietario, en su renglón; los honorarios de la firma no son de él: no entran (regla 31)
const ORIGENES = ['cobro', 'gasto', 'arreglo', 'adelanto', 'deposito', AJUSTE];
const MONEDAS = ['ARS', 'USD'];
const centavos = (n) => Math.round((n || 0) * 100);
const moneda = (x) => (x.moneda === 'USD' ? 'USD' : 'ARS');
const suma = (lista) => lista.reduce((s, r) => s + centavos(r.monto), 0);

export const numeroTexto = (n) => 'N° ' + String(n ?? 0).padStart(4, '0');
// correlativo; el id del documento es el número, así dos personas a la vez no pueden repetirlo
export const siguienteNumero = (liquidaciones) => Math.max(0, ...liquidaciones.map((l) => l.numero || 0)) + 1;

// En pesos, el neto a favor va siempre al múltiplo de $ 1.000 anterior (a favor de la inmobiliaria): con menos de $ 1.000
// no se paga nada. La diferencia pasa a honorarios con un movimiento propio. En centavos.
const PASO = 100000;
const redondeado = (c, mon) => (mon !== 'ARS' || c <= 0 ? c : Math.floor(c / PASO) * PASO);
// Solo para revisar las emitidas con "A pagar" a la vista, que iban al más cercano (la mitad, hacia arriba): no se tocan.
const masCercano = (c) => Math.floor((c + PASO / 2) / PASO) * PASO;

// Las emitidas entre el 14/12 y el pase a honorarios guardaron `redondeo` y `aPagar` (la diferencia quedó en el saldo):
// se ven y se pagan como se firmaron. Las demás se pagan por su neto.
export const aPagar = (l, mon) => l.totales?.[mon]?.aPagar ?? l.totales?.[mon]?.neto ?? 0;
export const redondeoDe = (l, mon) => l.totales?.[mon]?.redondeo || 0;

// Lo que se lee al pie de cada moneda, en pantalla y en el papel: [[texto, importe]]. El último es el que se paga.
// Sin redondeo queda el renglón de siempre.
export function renglonesImporte(l, mon) {
  const neto = ['Neto a favor del propietario', exacto(l.totales?.[mon]?.neto ?? 0, mon)];
  const redondeo = redondeoDe(l, mon);
  if (!redondeo) return [neto];
  return [neto, ['Redondeo', `${redondeo > 0 ? '+' : '\u2212'} ${exacto(Math.abs(redondeo), mon)}`], ['A pagar', exacto(aPagar(l, mon), mon)]];
}

const propios = (liquidaciones, ownerId) => liquidaciones.filter((l) => l.ownerId === ownerId && liquidacionVigente(l));

// Lo de un cobro que devolvió un adelanto, en centavos: esa parte ya se le había pagado al propietario.
const delAdelanto = (m) => suma((m.reparto || []).filter((r) => r.titular === 'adelantos'));

// El dueño del alquiler cobrado: a él le corresponden el cobro entero y sus honorarios.
// Los demás propietarios de un cobro solo reciben reintegros de lo que habían adelantado.
export function duenoDelAlquiler(m, contratos) {
  const delContrato = contratos.find((c) => c.id === m.contractId)?.ownerId || null;
  if (delAdelanto(m)) return delContrato;
  const enReparto = (m.reparto || []).filter((r) => r.titular.startsWith('prop:')).map((r) => r.titular.slice(5));
  if (!enReparto.length) return delContrato;
  return enReparto.includes(delContrato) ? delContrato : enReparto[0];
}

// Lo que un movimiento aporta a cada columna de la liquidación de un propietario, en centavos.
export function columnas(ownerId, m, contratos) {
  const suyo = suma((m.reparto || []).filter((r) => r.titular === 'prop:' + ownerId));
  const nada = { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0 };
  if (m.origen.tipo === 'adelanto') return { ...nada, adelantos: suyo };
  if (m.origen.tipo === 'deposito') return { ...nada, depositos: suyo };
  if (m.origen.tipo === AJUSTE) return { ...nada, honorarios: -suyo };
  if (m.origen.tipo !== 'cobro') return { ...nada, [m.origen.tipo === 'gasto' ? 'gastos' : 'arreglos']: suyo };
  const honorarios = duenoDelAlquiler(m, contratos) === ownerId ? suma((m.reparto || []).filter((r) => r.titular === 'honorarios')) : 0;
  // los honorarios de lo que devolvió un adelanto ya estaban descontados en él
  const ade = delAdelanto(m);
  const propios = ade ? Math.round((honorarios * suyo) / (suyo + ade)) : honorarios;
  return { ...nada, cobrado: suyo + propios, honorarios: propios };
}

// Cobros, gastos y arreglos suyos que no están anulados ni en otra de SUS liquidaciones.
export function movimientosSinLiquidar(ownerId, movimientos, contratos, liquidaciones) {
  const liquidados = new Set(propios(liquidaciones, ownerId).flatMap((l) => l.movimientos || []));
  return movimientos.filter((m) => !m.anulado && !liquidados.has(m.id) && ORIGENES.includes(m.origen?.tipo)
    && ((m.reparto || []).some((r) => r.titular === 'prop:' + ownerId) || (m.origen.tipo === 'cobro' && !delAdelanto(m) && duenoDelAlquiler(m, contratos) === ownerId)));
}

// Cómo se compone lo cobrado, para el "Resumen total": alquileres, expensas y servicios (en proporción a lo que tenía el
// mes, en pesos enteros) y reintegros (cargos al inquilino). Un cobro que no está en `pagos` va entero a alquileres.
function composicion(ownerId, cobros, contratos, pagos) {
  let reintegros = 0;
  const meses = new Map();
  cobros.forEach((m) => {
    const { cobrado } = columnas(ownerId, m, contratos);
    const pago = pagos.find((x) => x.id === m.origen.id);
    const cargos = centavos(pago?.cobros?.find((x) => x.movimientoId === m.id)?.cargos);
    // lo suyo del cobro antes de devolver un adelanto: todo menos lo que es de otros propietarios
    // un alquiler a cuenta corriente no movió plata (monto 0): su importe está en `valor`
    const importe = centavos(m.valor ?? m.monto);
    const entero = importe - suma(m.reparto.filter((r) => r.titular.startsWith('prop:') && r.titular !== 'prop:' + ownerId));
    const delAlquiler = duenoDelAlquiler(m, contratos) === ownerId ? Math.min(entero, importe - cargos) : 0;
    const reintegro = entero ? Math.round((cobrado * (entero - delAlquiler)) / entero) : 0;
    reintegros += reintegro;
    const mes = meses.get(m.origen.id) || { pago, base: 0 };
    mes.base += cobrado - reintegro;
    meses.set(m.origen.id, mes);
  });
  let alquileres = 0;
  let expensas = 0;
  meses.forEach(({ pago, base }) => {
    const otros = (pago?.expensas || 0) + (pago?.servicios || 0);
    const parte = otros ? Math.min(base, Math.round((base * otros) / (((pago.importe || 0) + otros) * 100)) * 100) : 0;
    expensas += parte;
    alquileres += base - parte;
  });
  return { alquileres, expensas, reintegros };
}

// Contratos cuyo alquiler cobra este propietario en la liquidación (un reintegro de un alquiler ajeno no cuenta).
const alquilerados = (ownerId, lista, contratos) => new Set(lista
  .filter((m) => m.origen.tipo === 'adelanto' || (m.origen.tipo === 'cobro' && duenoDelAlquiler(m, contratos) === ownerId))
  .map((m) => m.contractId));

// El cobro del contrato que más honorarios deja en esta liquidación: a su línea se suma la diferencia del redondeo.
function cobroConMasHonorarios(ownerId, cobros, contratos) {
  const por = new Map();
  cobros.forEach((m) => {
    const { honorarios } = columnas(ownerId, m, contratos);
    const x = por.get(m.contractId) || { total: 0, m };
    por.set(m.contractId, { ...x, total: x.total + honorarios });
  });
  return [...por.values()].filter((x) => x.total > 0).sort((a, b) => b.total - a.total)[0]?.m || null;
}

// Dónde se anota el ajuste (no mueve plata): donde más tiene el propietario, siempre en una cuenta que todos ven.
function cuentaDelAjuste(cuentas, movimientos, titular) {
  const posibles = cuentasEnLista(cuentas.filter((c) => !c.soloAdmin && moneda(c) === 'ARS'), movimientos)
    .map((cuenta) => ({ cuenta, tiene: centavos(porTitular(movimientos, cuenta.id).find((f) => f.titular === titular)?.monto) }));
  const conPlata = posibles.filter((x) => x.tiene > 0).sort((a, b) => b.tiene - a.tiene)[0];
  return (conPlata || posibles.find((x) => !x.cuenta.efectivo) || posibles[0])?.cuenta || null;
}

// `diferencia` (centavos) es lo que pasa del propietario a honorarios.
function armarAjuste({ ownerId, diferencia, numero, cobros, contratos, cuentas, movimientos, usuario, fecha, nombre }) {
  const cuenta = cuentaDelAjuste(cuentas, movimientos, 'prop:' + ownerId);
  if (!cuenta) throw new Error('Para emitir hace falta una cuenta en pesos que no sea solo del administrador');
  const destino = cobroConMasHonorarios(ownerId, cobros, contratos);
  return { id: 'red-' + numero, data: {
    cuentaId: cuenta.id, moneda: 'ARS', tipo: 'ingreso', monto: 0, fecha,
    reparto: [{ titular: 'prop:' + ownerId, monto: -diferencia / 100 }, { titular: 'honorarios', monto: diferencia / 100 }],
    origen: { tipo: AJUSTE, id: String(numero), detalle: `Liquidación ${numeroTexto(numero)} – ${nombre}` },
    propertyId: destino?.propertyId || null, contractId: destino?.contractId || null, soloAdmin: false, creadoPor: usuario.uid,
  } };
}

// Arma la liquidación con todo lo nuevo. El neto es el saldo del propietario redondeado (devuelve además el movimiento
// del ajuste, que se guarda en el mismo lote); el saldo anterior, lo que falta para llegar al saldo (lo pendiente de
// la anterior, corregido si después se anuló algo ya liquidado).
export function armarLiquidacion({ ownerId, movimientos, contratos, liquidaciones, cuentas = [], pagos = [], usuario, fecha, nombre = '' }) {
  const nuevos = movimientosSinLiquidar(ownerId, movimientos, contratos, liquidaciones);
  const saldo = saldoPropietario(ownerId, movimientos, liquidaciones);
  if (!nuevos.length && !saldo.ARS && !saldo.USD) throw new Error('No hay nada para liquidar: no tiene movimientos nuevos ni saldo pendiente');
  const numero = siguienteNumero(liquidaciones);
  let ajuste = null;
  const totales = Object.fromEntries(MONEDAS.map((mon) => {
    const t = { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0, adelantos: 0, depositos: 0 };
    const suyos = nuevos.filter((m) => moneda(m) === mon);
    suyos.forEach((m) => Object.entries(columnas(ownerId, m, contratos)).forEach(([k, v]) => { t[k] += v; }));
    const total = centavos(saldo[mon]);
    const anterior = total - (t.cobrado - t.honorarios - t.gastos - t.arreglos + t.adelantos + t.depositos);
    // estos campos solo existen cuando hay: las demás liquidaciones quedan como siempre
    if (!t.adelantos) delete t.adelantos;
    if (!t.depositos) delete t.depositos;
    const cobros = suyos.filter((m) => m.origen.tipo === 'cobro');
    const neto = redondeado(total, mon);
    if (neto !== total) {
      t.honorarios += total - neto;
      ajuste = armarAjuste({ ownerId, diferencia: total - neto, numero, cobros, contratos, cuentas, movimientos, usuario, fecha, nombre });
    }
    const importes = Object.fromEntries(Object.entries({ ...t, ...composicion(ownerId, cobros, contratos, pagos), saldoAnterior: anterior, neto }).map(([k, v]) => [k, v / 100]));
    // con más de un alquiler en la moneda, el papel suma el "Resumen total"
    return [mon, { ...importes, ...(alquilerados(ownerId, suyos, contratos).size > 1 ? { variosAlquileres: true } : {}) }];
  }));
  const ids = [...nuevos.map((m) => m.id), ...(ajuste ? [ajuste.id] : [])];
  return { id: String(numero), liquidacion: { ownerId, numero, fecha, creadaPor: usuario.uid, movimientos: ids, totales, pagos: [], estado: 'Emitida' }, ajuste };
}

const menosPagos = (l, mon, monto) => (centavos(monto) - suma((l.pagos || []).filter((p) => moneda(p) === mon))) / 100;

// Lo que falta pagar de este papel: sobre el importe redondeado.
export function pendiente(l) {
  return Object.fromEntries(MONEDAS.map((mon) => [mon, menosPagos(l, mon, aPagar(l, mon))]));
}

// Lo que de este papel pasa a la liquidación siguiente: sobre el total, con la diferencia del redondeo.
const arrastra = (l) => Object.fromEntries(MONEDAS.map((mon) => [mon, menosPagos(l, mon, l.totales?.[mon]?.neto)]));

// Antes de pagar: lo pendiente rehecho desde los movimientos de sus liquidaciones vigentes hasta esta, menos sus pagos.
// Devuelve null si coincide con lo que dice el papel (el total y su redondeo); si no, lo que dan los movimientos.
export function diferenciaPendiente(l, liquidaciones, movimientos) {
  const hasta = propios(liquidaciones, l.ownerId).filter((x) => x.numero <= l.numero);
  const ids = new Set(hasta.flatMap((x) => x.movimientos || []));
  const real = saldoPropietario(l.ownerId, movimientos.filter((m) => ids.has(m.id)), hasta);
  // los movimientos dan el total; aparte, el importe a pagar tiene que ser su redondeo
  const total = arrastra(l);
  const malRedondeado = (mon) => {
    const t = l.totales?.[mon];
    if (t?.aPagar === undefined) return false;
    const neto = centavos(t.neto);
    return centavos(t.aPagar) !== (mon === 'ARS' && neto > 0 ? masCercano(neto) : neto);
  };
  return MONEDAS.some((mon) => centavos(real[mon]) !== centavos(total[mon]) || malRedondeado(mon)) ? real : null;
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
  const quedo = arrastra(anterior);
  const [ARS, USD] = MONEDAS.map((mon) => (centavos(l.totales?.[mon]?.saldoAnterior) - centavos(quedo[mon])) / 100);
  return ARS || USD ? { anterior, ARS, USD } : null;
}

export function estadoLiquidacion(l, liquidaciones) {
  if (!liquidacionVigente(l)) return 'Anulada';
  const siguiente = l.estado === 'Pagada' ? null : incluidaEn(l, liquidaciones);
  return siguiente ? 'Incluida en la ' + numeroTexto(siguiente.numero) : l.estado;
}

// Como estadoLiquidacion, pero en pantalla una emitida que todavía se debe lo dice. No cambia lo guardado.
export function textoEstado(l, liquidaciones) {
  const estado = estadoLiquidacion(l, liquidaciones);
  return estado === 'Emitida' && sePuedePagar(l, liquidaciones) ? 'Emitida, pendiente de pago' : estado;
}

// Las que hay que preguntar si se pagaron (también las pagadas en parte), de la más vieja a la más nueva.
export const avisosSinPagar = (liquidaciones) => liquidaciones.filter((l) => sePuedePagar(l, liquidaciones))
  .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || a.numero - b.numero)
  .map((liquidacion) => ({ liquidacion, parcial: (liquidacion.pagos || []).length > 0, falta: pendiente(liquidacion) }));

export const hayEnMoneda = (l, mon) => Object.values(l.totales?.[mon] || {}).some((v) => v);

// El bloque "Resumen total" del pie: [[texto, importe]], solo los renglones que tienen algo, y el neto. Solo en la moneda
// con más de un alquiler o con un depósito; las emitidas antes no lo guardaron y quedan como se firmaron.
export function resumenTotal(l, mon) {
  const t = l.totales?.[mon];
  if (!t?.variosAlquileres && !t?.depositos) return [];
  const filas = [['Alquileres cobrados', t.alquileres], ['Expensas y servicios', t.expensas], ['Reintegros', t.reintegros], ['Adelantos', t.adelantos], ['Depósito', t.depositos],
    ['Honorarios', -t.honorarios], ['Gastos', -t.gastos], ['Arreglos', -t.arreglos], ['Saldo anterior', t.saldoAnterior]];
  return [...filas.filter(([, v]) => v), ['Neto a favor del propietario', t.neto]].map(([texto, v]) => [texto, exacto(v, mon)]);
}

// Las líneas del papel, por moneda y por propiedad, desde los movimientos guardados en la liquidación
// (aunque después se hayan anulado: es lo que se firmó).
export function detalleLiquidacion(l, { movimientos, contratos, propiedades, personas }) {
  // un ajuste sin contrato (no había honorarios) se ve solo en los totales
  const suyos = (l.movimientos || []).map((id) => movimientos.find((m) => m.id === id)).filter((m) => m && (m.origen.tipo !== AJUSTE || m.propertyId))
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  return MONEDAS.map((mon) => {
    const grupos = new Map();
    suyos.filter((m) => moneda(m) === mon).forEach((m) => {
      const direccion = propiedades.find((p) => p.id === m.propertyId)?.direccion || 'Propiedad sin datos';
      const g = grupos.get(m.propertyId) || { direccion, cobros: [], honorarios: 0, gastos: [], arreglos: [] };
      grupos.set(m.propertyId, g);
      const c = columnas(l.ownerId, m, contratos);
      if (m.origen.tipo === 'adelanto') {
        (g.adelantos ||= []).push({ concepto: m.origen.detalle, monto: c.adelantos / 100, fecha: m.fecha });
      } else if (m.origen.tipo === 'deposito') {
        const inquilino = personas.find((p) => p.id === contratos.find((x) => x.id === m.contractId)?.tenantId);
        (g.depositos ||= []).push({ concepto: `Depósito – ${nombreCompleto(inquilino)}`, monto: c.depositos / 100, fecha: m.fecha });
      } else if (m.origen.tipo === AJUSTE) {
        g.honorarios = (centavos(g.honorarios) + c.honorarios) / 100;
      } else if (m.origen.tipo === 'cobro') {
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

// ---------- pagar y anular (solo el administrador) ----------
// Solo en la última liquidación vigente del propietario: la siguiente ya arrastró lo pendiente de las anteriores.
const esUltima = (l, liquidaciones) => liquidacionVigente(l) && !incluidaEn(l, liquidaciones);
const hayPendiente = (l) => Object.values(pendiente(l)).some((v) => v > 0);

// Todavía se le debe algo de esta (lo registra el administrador).
export const sePuedePagar = (l, liquidaciones) => esUltima(l, liquidaciones) && l.estado !== 'Pagada' && hayPendiente(l);
export const puedePagar = (l, liquidaciones, usuario) => esAdmin(usuario) && sePuedePagar(l, liquidaciones);
export const puedeDeshacerPago = (l, liquidaciones, usuario) => esAdmin(usuario) && esUltima(l, liquidaciones) && (l.pagos || []).length > 0;
export const puedeAnular = (l, liquidaciones, usuario) => esAdmin(usuario) && esUltima(l, liquidaciones) && !(l.pagos || []).length;

// Por qué no se puede anular esta liquidación, para mostrarlo donde iría el botón; null si se puede o ya está anulada.
export function motivoNoAnularLiquidacion(l, liquidaciones, usuario) {
  if (!liquidacionVigente(l) || puedeAnular(l, liquidaciones, usuario)) return null;
  const siguiente = incluidaEn(l, liquidaciones);
  if (siguiente) return `Está arrastrada por la liquidación ${numeroTexto(siguiente.numero)}: primero ${esAdmin(usuario) ? 'anulá esa' : 'la anula el administrador'}.`;
  return esAdmin(usuario) ? 'Tiene pagos registrados: primero deshacé el pago.' : 'Las liquidaciones las anula el administrador.';
}

// ---------- anular algo que ya entró en una liquidación ----------
export const comoEsta = (l) => ({ Pagada: 'que está pagada', 'Pagada parcial': 'que está pagada en parte' })[l.estado] || 'que todavía no se pagó';
// Donde se frena: qué hay que hacer primero.
export const primeroAnular = (l, usuario) => `Ya está en la liquidación ${numeroTexto(l.numero)}, ${comoEsta(l)}: primero ${esAdmin(usuario) ? '' : 'el administrador tiene que '}${
  [(l.pagos || []).length ? (esAdmin(usuario) ? 'deshacé su pago' : 'deshacer su pago') : '', esAdmin(usuario) ? 'anulá esa' : 'anular esa'].filter(Boolean).join(' y ')}.`;
// Donde se permite: qué va a pasar. `quitados`: los movimientos que se anulan, { id, tipo, moneda, reparto }. Uno solo puede
// tener plata de dos propietarios: en cada liquidación cuenta lo del suyo. null si ninguno está en una vigente.
export function avisoYaLiquidado(quitados, liquidaciones, personas) {
  const textos = liquidaciones.filter(liquidacionVigente).map((l) => {
    const suyos = quitados.filter((x) => (l.movimientos || []).includes(x.id));
    if (!suyos.length) return null;
    const cambia = suyos.reduce((s, x) => s + (x.tipo === 'egreso' ? 1 : -1) * x.reparto.filter((r) => r.titular === 'prop:' + l.ownerId).reduce((t, r) => t + centavos(r.monto), 0), 0);
    const saldo = `el saldo de ${nombreCompleto(personas.find((p) => p.id === l.ownerId)) || 'su propietario'}`;
    return `Ya entró en la liquidación ${numeroTexto(l.numero)}, ${comoEsta(l)}. Esa liquidación no cambia${cambia
      ? `: ${saldo} ${cambia > 0 ? 'sube' : 'baja'} ${exacto(Math.abs(cambia) / 100, suyos[0].moneda)}, y se ajusta en la próxima` : `, y ${saldo} tampoco`}.`;
  }).filter(Boolean);
  return textos.length ? textos.join(' ') : null;
}

function exigirUltima(l, liquidaciones, usuario, mensaje) {
  if (!esAdmin(usuario)) throw new Error('Los pagos y las anulaciones los hace el administrador');
  if (!liquidacionVigente(l)) throw new Error('La liquidación está anulada');
  const siguiente = incluidaEn(l, liquidaciones);
  if (siguiente) throw new Error(mensaje(numeroTexto(siguiente.numero)));
}

// Máximo de cuentas en un mismo pago: las reglas revisan cada línea contra su movimiento.
export const LINEAS_POR_PAGO = 4;

// `lineas`: [{cuentaId, monto, movimientoId}]. Cada una es un egreso de su cuenta, en la moneda de la cuenta.
// Se puede pagar desde cualquier cuenta: si el propietario no tenía esa plata ahí, se anota la compensación
// (`movimientos`: los de todas las cuentas). Va línea por línea, porque "Deshacer pago" quita de a una.
export function armarPago({ liquidacion, liquidaciones, lineas, cuentas, nombre, usuario, fecha, fechaArranque, hoy, movimientos: anteriores = [] }) {
  exigirUltima(liquidacion, liquidaciones, usuario, (n) => `Se paga la última: la ${n}`);
  if (!lineas.length) throw new Error('Poné el monto en al menos una cuenta');
  if (lineas.length > LINEAS_POR_PAGO) throw new Error(`Hasta ${LINEAS_POR_PAGO} cuentas por vez: registrá el resto en otro pago`);
  validarFecha(fecha, fechaArranque, hoy, 'del pago');
  if (fecha < liquidacion.fecha) throw new Error('La fecha del pago no puede ser anterior a la de la liquidación');
  const queda = Object.fromEntries(MONEDAS.map((mon) => [mon, centavos(pendiente(liquidacion)[mon])]));
  const pagos = [];
  const compensaciones = [];
  const hasta = [...anteriores];
  const movimientos = lineas.map(({ cuentaId, monto, movimientoId }) => {
    const cuenta = cuentas.find((c) => c.id === cuentaId);
    if (!cuenta) throw new Error('Elegí la cuenta');
    const mon = moneda(cuenta);
    const valor = montoValido(monto);
    if (centavos(valor) > queda[mon]) throw new Error(`Es más que lo pendiente en ${mon === 'USD' ? 'dólares' : 'pesos'} (${money(pendiente(liquidacion)[mon], mon)})`);
    queda[mon] -= centavos(valor);
    const egreso = { id: movimientoId, data: {
      cuentaId, moneda: mon, tipo: 'egreso', monto: valor, fecha, reparto: [{ titular: 'prop:' + liquidacion.ownerId, monto: valor }],
      origen: { tipo: 'liquidacion', id: liquidacion.id, detalle: `Liquidación ${numeroTexto(liquidacion.numero)} – ${nombre}` }, soloAdmin: cuenta.soloAdmin, creadoPor: usuario.uid,
    } };
    const suyas = armarCompensaciones({ egreso, movimientos: hasta, cuentas, redondeo: centavos(redondeoDe(liquidacion, mon)) });
    hasta.push(egreso.data, ...suyas.map((m) => m.data));
    compensaciones.push(...suyas);
    pagos.push({ fecha, cuentaId, moneda: mon, monto: valor, movimientoId, por: usuario.uid, ...(suyas.length ? { compensaciones: suyas.map((m) => m.id) } : {}) });
    return egreso;
  });
  const todos = [...(liquidacion.pagos || []), ...pagos];
  return { movimientos, compensaciones, cambios: { pagos: todos, estado: MONEDAS.every((mon) => queda[mon] <= 0) ? 'Pagada' : 'Pagada parcial' } };
}

export function armarDeshacerPago(l, liquidaciones, usuario) {
  exigirUltima(l, liquidaciones, usuario, (n) => `Primero anulá la ${n}`);
  const pagos = l.pagos || [];
  if (!pagos.length) throw new Error('Esa liquidación no tiene pagos');
  const pago = pagos[pagos.length - 1];
  const quedan = pagos.slice(0, -1);
  return { pago, movimientoId: pago.movimientoId, compensaciones: pago.compensaciones || [], cambios: { pagos: quedan, estado: quedan.length ? 'Pagada parcial' : 'Emitida' } };
}

export function armarAnulacion(l, liquidaciones, usuario) {
  exigirUltima(l, liquidaciones, usuario, (n) => `Primero anulá la ${n}`);
  if ((l.pagos || []).length) throw new Error('Tiene pagos registrados: primero deshacelos');
  return { estado: 'Anulada' };
}

// Desde qué cuentas pagar: las de las monedas pendientes, primero donde el propietario tiene plata.
export function cuentasParaPagar(l, movimientos, cuentas) {
  const falta = pendiente(l);
  return cuentasEnLista(cuentas, movimientos).filter((c) => falta[moneda(c)] > 0)
    .map((cuenta) => ({ cuenta, tiene: porTitular(movimientos, cuenta.id).find((f) => f.titular === 'prop:' + l.ownerId)?.monto || 0 }))
    .sort((a, b) => b.tiene - a.tiene);
}

// Lo que propone "Usar" para una cuenta: lo que hay ahí sin pasarse de lo que falta (`otras`: lo ya puesto en otras
// cuentas). Si con eso y el redondeo se completa, propone lo que falta.
export function montoPropuesto(l, mon, tiene, otras) {
  const resto = centavos(pendiente(l)[mon]) - centavos(otras);
  const suyo = centavos(tiene);
  if (suyo <= 0) return 0;
  return Math.max(0, suyo + Math.max(0, centavos(redondeoDe(l, mon))) >= resto ? resto : suyo) / 100;
}

// ¿Ya se le pagó? La liquidación pagada, o que quedó en cero. Un total chico que redondea a 0 no está pagado.
const sinPagarPorRedondeo = (l) => MONEDAS.some((mon) => l.totales?.[mon]?.neto > 0 && aPagar(l, mon) === 0);
const saldada = (l) => l.estado === 'Pagada' || (!!l.totales && !sinPagarPorRedondeo(l) && Object.values(pendiente(l)).every((v) => v === 0));

// Un movimiento está pagado al propietario cuando su liquidación quedó saldada, o cuando se saldó una posterior que arrastró su saldo.
export const movimientoPagado = (movimientoId, liquidaciones) => liquidaciones.some((l) => liquidacionVigente(l) && (l.movimientos || []).includes(movimientoId)
  && (saldada(l) || propios(liquidaciones, l.ownerId).some((x) => x.numero > l.numero && saldada(x))));
