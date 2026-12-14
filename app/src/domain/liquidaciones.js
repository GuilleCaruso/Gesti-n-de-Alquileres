// Liquidaciones a propietarios (docs/diseno-propietarios-caja.md, secciones 3 y 4; etapas 8 y 9).
// Es la foto del saldo con su detalle (PROJECT_RULES 10): los montos quedan guardados porque el propietario firma ese papel.

import { cuentasEnLista, montoValido, porTitular } from './caja.js';
import { armarCompensaciones } from './compensacion.js';
import { compararTexto, nombreCompleto } from './consultas.js';
import { exacto, money, periodoLabel } from './formato.js';
import { validarFecha } from './gastos.js';
import { esAdmin } from './permisos.js';
import { liquidacionVigente, saldoPropietario } from './propietarios.js';

const ORIGENES = ['cobro', 'gasto', 'arreglo', 'adelanto'];
const MONEDAS = ['ARS', 'USD'];
const centavos = (n) => Math.round((n || 0) * 100);
const moneda = (x) => (x.moneda === 'USD' ? 'USD' : 'ARS');
const suma = (lista) => lista.reduce((s, r) => s + centavos(r.monto), 0);

export const numeroTexto = (n) => 'N° ' + String(n ?? 0).padStart(4, '0');
// correlativo; el id del documento es el número, así dos personas a la vez no pueden repetirlo
export const siguienteNumero = (liquidaciones) => Math.max(0, ...liquidaciones.map((l) => l.numero || 0)) + 1;

// En pesos, lo que se paga va al múltiplo de $ 1.000 más cercano (la mitad, hacia arriba). La diferencia no se
// pierde: queda en el saldo del propietario y entra en la liquidación siguiente. En centavos.
const PASO = 100000;
const redondeado = (c, mon) => (mon === 'ARS' && c > 0 ? Math.floor((c + PASO / 2) / PASO) * PASO : c);

// Las emitidas antes no tienen redondeo guardado: se paga su neto.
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
function duenoDelAlquiler(m, contratos) {
  const delContrato = contratos.find((c) => c.id === m.contractId)?.ownerId || null;
  if (delAdelanto(m)) return delContrato;
  const enReparto = (m.reparto || []).filter((r) => r.titular.startsWith('prop:')).map((r) => r.titular.slice(5));
  if (!enReparto.length) return delContrato;
  return enReparto.includes(delContrato) ? delContrato : enReparto[0];
}

// Lo que un movimiento aporta a cada columna de la liquidación de un propietario, en centavos.
function columnas(ownerId, m, contratos) {
  const suyo = suma((m.reparto || []).filter((r) => r.titular === 'prop:' + ownerId));
  const nada = { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0 };
  if (m.origen.tipo === 'adelanto') return { ...nada, adelantos: suyo };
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

// Arma la liquidación con todo lo nuevo. El neto es el saldo del propietario en ese momento; el saldo anterior,
// lo que falta para llegar a él (lo pendiente de la anterior, corregido si después se anuló algo ya liquidado).
export function armarLiquidacion({ ownerId, movimientos, contratos, liquidaciones, usuario, fecha }) {
  const nuevos = movimientosSinLiquidar(ownerId, movimientos, contratos, liquidaciones);
  const saldo = saldoPropietario(ownerId, movimientos, liquidaciones);
  if (!nuevos.length && !saldo.ARS && !saldo.USD) throw new Error('No hay nada para liquidar: no tiene movimientos nuevos ni saldo pendiente');
  const totales = Object.fromEntries(MONEDAS.map((mon) => {
    const t = { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0, adelantos: 0 };
    nuevos.filter((m) => moneda(m) === mon).forEach((m) => Object.entries(columnas(ownerId, m, contratos)).forEach(([k, v]) => { t[k] += v; }));
    const neto = centavos(saldo[mon]);
    const anterior = neto - (t.cobrado - t.honorarios - t.gastos - t.arreglos + t.adelantos);
    // el campo solo existe cuando hay adelantos: las demás liquidaciones quedan como siempre
    if (!t.adelantos) delete t.adelantos;
    const paga = redondeado(neto, mon);
    return [mon, Object.fromEntries(Object.entries({ ...t, saldoAnterior: anterior, neto, redondeo: paga - neto, aPagar: paga }).map(([k, v]) => [k, v / 100]))];
  }));
  const numero = siguienteNumero(liquidaciones);
  return { id: String(numero), liquidacion: { ownerId, numero, fecha, creadaPor: usuario.uid, movimientos: nuevos.map((m) => m.id), totales, pagos: [], estado: 'Emitida' } };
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
  const malRedondeado = (mon) => centavos(aPagar(l, mon)) !== (l.totales?.[mon]?.aPagar === undefined ? centavos(l.totales?.[mon]?.neto) : redondeado(centavos(l.totales[mon].neto), mon));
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
      if (m.origen.tipo === 'adelanto') {
        (g.adelantos ||= []).push({ concepto: m.origen.detalle, monto: c.adelantos / 100, fecha: m.fecha });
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
