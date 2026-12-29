// Cuentas y saldos (docs/diseno-propietarios-caja.md, secciones 2 y 3).
// La plata de cada cuenta está repartida entre sus dueños ("titulares"): 'prop:<personaId>', 'honorarios' o 'sinAsignar'.
// Los montos siempre son positivos: el signo lo da el tipo del movimiento (ingreso o egreso).

import { repartoCargos } from './cargos.js';
import { nombreCompleto } from './consultas.js';
import { exacto, periodoLabel } from './formato.js';
import { calcHonorarios, montoPagado } from './negocio.js';
import { cuentasPara, cuentasVisibles, esAdmin, puedeAnularLoCargado } from './permisos.js';

export const TIPOS_CUENTA = [['banco', 'Banco'], ['billetera', 'Billetera'], ['efectivo', 'Efectivo']];
export const MONEDAS = [['ARS', 'Pesos'], ['USD', 'Dólares']];

// se suma en centavos para que no queden restos tipo 0,0000001
const centavos = (n) => Math.round((n || 0) * 100);
const signo = (m) => (m.tipo === 'egreso' ? -1 : 1);
const vigentes = (movs, cuentaId) => movs.filter((m) => m.cuentaId === cuentaId && !m.anulado);

export const saldoCuenta = (movs, cuentaId) => vigentes(movs, cuentaId).reduce((s, m) => s + signo(m) * centavos(m.monto), 0) / 100;

// Cuánto hay de cada titular en una cuenta: [{ titular, monto }], sin los que quedaron en cero.
export function porTitular(movs, cuentaId) {
  const t = new Map();
  vigentes(movs, cuentaId).forEach((m) => (m.reparto || []).forEach((r) => t.set(r.titular, (t.get(r.titular) || 0) + signo(m) * centavos(r.monto))));
  return [...t].filter(([, c]) => c !== 0).map(([titular, c]) => ({ titular, monto: c / 100 }));
}

// La fila "Honorarios" solo la ve el administrador (PROJECT_RULES, regla 14).
// La plata de la inmobiliaria (honorarios y lo que absorbió por adelantos) la ve solo el administrador.
export const reservado = (titular) => titular === 'honorarios' || titular === 'adelantos';
export const filasTitulares = (movs, cuentaId, admin) => porTitular(movs, cuentaId).filter((f) => admin || !reservado(f.titular));

export function totalesPorMoneda(cuentas, movs) {
  const t = { ARS: 0, USD: 0 };
  cuentas.forEach((c) => { t[c.moneda === 'USD' ? 'USD' : 'ARS'] += centavos(saldoCuenta(movs, c.id)); });
  return { ARS: t.ARS / 100, USD: t.USD / 100 };
}

export const ordenarCuentas = (cuentas) => cuentas.slice().sort((a, b) => (a.orden || 0) - (b.orden || 0) || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));

// Las activas, y las desactivadas que todavía tienen saldo (para que no desaparezca plata).
export const cuentasEnLista = (cuentas, movs) => ordenarCuentas(cuentas.filter((c) => c.activa !== false || saldoCuenta(movs, c.id) !== 0));

// El más nuevo primero.
export const movimientosOrdenados = (movs) => movs.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));

// Incluye los anulados (se muestran marcados).
export const movimientosDelMes = (movs, cuentaId, periodo) =>
  movimientosOrdenados(movs.filter((m) => m.cuentaId === cuentaId && String(m.fecha || '').startsWith(periodo)));

// Datos de una cuenta listos para guardar. "efectivo" se deduce del tipo.
export function armarCuenta({ nombre, tipo, moneda, soloAdmin, activa }) {
  const limpio = String(nombre || '').trim();
  if (!limpio) throw new Error('Completá el nombre de la cuenta');
  if (!TIPOS_CUENTA.some(([k]) => k === tipo)) throw new Error('Elegí el tipo de cuenta');
  if (!MONEDAS.some(([k]) => k === moneda)) throw new Error('Elegí la moneda');
  return { nombre: limpio, tipo, efectivo: tipo === 'efectivo', moneda, soloAdmin: !!soloAdmin, activa: !!activa };
}

// Cada movimiento copia la moneda y "soloAdmin" de su cuenta y no se puede modificar:
// con movimientos cargados esos dos datos quedan fijos. Devuelve el motivo, o null si se puede guardar.
export function cambioBloqueado(antes, despues, tieneMovimientos) {
  if (!tieneMovimientos) return null;
  if (antes.moneda !== despues.moneda) return 'No se puede cambiar la moneda: la cuenta ya tiene movimientos';
  if (antes.soloAdmin !== despues.soloAdmin) return 'No se puede cambiar "Solo administrador": la cuenta ya tiene movimientos';
  return null;
}

// ¿La persona tiene una parte en algún movimiento? Los anulados también son historia (regla 12).
export const figuraEnMovimientos = (movs, personaId) => movs.some((m) => (m.reparto || []).some((r) => r.titular === 'prop:' + personaId || r.titular === 'cc:' + personaId));

export const saldoInicialVigente = (movs, cuentaId) => vigentes(movs, cuentaId).find((m) => m.origen?.tipo === 'saldoInicial') || null;

export function armarSaldoInicial({ cuenta, monto, fecha, uid }) {
  if (!fecha) throw new Error('Primero cargá la fecha de arranque');
  if (!(monto > 0)) throw new Error('El saldo inicial tiene que ser mayor que cero');
  const valor = centavos(monto) / 100;
  return {
    cuentaId: cuenta.id, moneda: cuenta.moneda, tipo: 'ingreso', monto: valor, fecha,
    reparto: [{ titular: 'sinAsignar', monto: valor }],
    origen: { tipo: 'saldoInicial', id: cuenta.id, detalle: 'Saldo inicial' },
    soloAdmin: cuenta.soloAdmin, creadoPor: uid,
  };
}

// ---------- cobro con cuenta (diseño, sección 4) ----------
// Se pide la cuenta solo desde la fecha de arranque; sin fecha cargada, Cobranzas no genera movimientos.
export const pideCuenta = (fechaArranque, fechaPago) => !!fechaArranque && fechaPago >= fechaArranque;

// Cuentas donde puede entrar un cobro: activas, de la moneda del contrato y según el medio de pago.
// Nunca las que son solo del administrador: el empleado tiene que poder calcular el saldo de cada propietario.
export const cuentasDeCobro = (cuentas, usuario, medio, moneda) =>
  ordenarCuentas(cuentasPara(cuentas, usuario, 'ingreso').filter((c) => c.activa !== false && !c.soloAdmin && c.moneda === moneda && !!c.efectivo === (medio === 'Efectivo')));

// Movimientos de cobros anteriores del mes que hacen falta para calcular los honorarios (solo con monto fijo).
export const movimientosParaHonorarios = (contrato, cobros) =>
  (contrato.ownerId && contrato.honorarios?.tipo === 'fijo' ? (cobros || []).map((x) => x.movimientoId).filter(Boolean) : []);

// Honorarios de un cobro, en centavos. Con monto fijo, cada cobro del mes descuenta lo que falta para completarlo.
function honorariosCobro(contrato, cobros, previos, total) {
  if (contrato.honorarios?.tipo !== 'fijo') return Math.min(centavos(calcHonorarios(contrato.honorarios, total / 100)), total);
  const descontado = movimientosParaHonorarios(contrato, cobros).reduce((s, id) => {
    const m = previos.find((x) => x.id === id);
    if (!m) throw new Error('Falta un movimiento anterior para calcular los honorarios');
    if (m.anulado) return s;
    return s + (m.reparto || []).filter((r) => r.titular === 'honorarios').reduce((t, r) => t + centavos(r.monto), 0);
  }, 0);
  return Math.min(Math.max(0, centavos(contrato.honorarios.valor) - descontado), total);
}

// Cuánto de un cobro es del propietario y cuánto de honorarios. La suma da exacto el monto.
function repartoCobro(contrato, cobros, previos, monto) {
  const total = centavos(monto);
  if (!contrato.ownerId) return [{ titular: 'sinAsignar', monto: total / 100 }];
  const honorarios = honorariosCobro(contrato, cobros, previos, total);
  return [{ titular: 'prop:' + contrato.ownerId, monto: (total - honorarios) / 100 }, { titular: 'honorarios', monto: honorarios / 100 }]
    .filter((r) => r.monto > 0);
}

// Reparto de un cobro: honorarios solo sobre la parte base; lo que va a cargos vuelve entero a quien los adelantó.
export function repartoConCargos(contrato, cobros, previos, monto, aCargos, cargos) {
  const base = (centavos(monto) - centavos(aCargos)) / 100;
  if (!aCargos) return repartoCobro(contrato, cobros, previos, monto);
  const t = new Map();
  const sumar = (titular, c) => t.set(titular, (t.get(titular) || 0) + c);
  if (base > 0) repartoCobro(contrato, cobros, previos, base).forEach((r) => sumar(r.titular, centavos(r.monto)));
  repartoCargos(aCargos, cargos).forEach((r) => sumar(r.titular, r.centavos));
  return [...t].filter(([, c]) => c > 0).map(([titular, c]) => ({ titular, monto: c / 100 }));
}

// Si ese mes se le adelantó al propietario, su parte del cobro vuelve a la inmobiliaria ('adelantos') hasta cubrirlo.
function recuperando(reparto, ownerId, porRecuperar) {
  if (!(porRecuperar > 0)) return reparto;
  return reparto.flatMap((r) => {
    if (r.titular !== 'prop:' + ownerId) return [r];
    const vuelve = Math.min(centavos(r.monto), centavos(porRecuperar));
    return [{ titular: 'adelantos', monto: vuelve / 100 }, { titular: r.titular, monto: (centavos(r.monto) - vuelve) / 100 }].filter((x) => x.monto > 0);
  });
}

// El movimiento que genera un cobro. `pago` es el cobro del mes antes de sumar este pago;
// `previos`, los movimientos que pide movimientosParaHonorarios; `aCargos`, la parte de este pago que va a `cargos`.
export function armarMovimientoCobro({ contrato, pago, previos = [], monto, fecha, cuenta, propiedad, propietario, uid, aCargos = 0, cargos = [], porRecuperar = 0 }) {
  const moneda = contrato.moneda || 'ARS';
  if (cuenta.soloAdmin) throw new Error('No se cobra en una cuenta solo del administrador: cobrá en otra y después pasá la plata');
  if (cuenta.moneda !== moneda) throw new Error('La cuenta no es de la moneda del contrato');
  const mes = periodoLabel(pago.periodo).toLowerCase();
  const dueno = contrato.ownerId ? nombreCompleto(propietario) : 'sin propietario';
  return {
    cuentaId: cuenta.id, moneda, tipo: 'ingreso', monto: centavos(monto) / 100, fecha,
    reparto: recuperando(repartoConCargos(contrato, pago.cobros || [], previos, monto, aCargos, cargos), contrato.ownerId, porRecuperar),
    origen: { tipo: 'cobro', id: pago.id, detalle: `Alquiler ${mes} – ${propiedad?.direccion || 'sin dirección'} – ${dueno}` },
    propertyId: contrato.propertyId || null, contractId: contrato.id, periodo: pago.periodo,
    soloAdmin: cuenta.soloAdmin, creadoPor: uid,
  };
}

// Un movimiento anulado no se puede "des-anular": para restaurar un cobro se carga una copia nueva.
export function copiaDeMovimiento(movimiento, uid) {
  const { id, anulado, creadoEn, actualizadoPor, actualizadoEn, ...datos } = movimiento;
  return { ...datos, creadoPor: uid };
}

const huella = (p) => JSON.stringify([p?.pagado || 0, (p?.cobros || []).map((x) => [x.fecha, x.monto, x.movimientoId || null])]);
// ¿El cobro guardado sigue como estaba? Si otro lo cambió, escribir encima dejaría un movimiento sin cobro.
export const mismosCobros = (guardado, visto) => huella(guardado) === huella(visto);

// Restaurar cobros revertidos: cada movimiento que se anuló se reemplaza por una copia con id nuevo.
export function restaurarCobros(cobros, anulados, uid, nuevoId) {
  const nuevos = [];
  if (anulados.some((m) => m.soloAdmin)) throw new Error('Ese cobro había entrado en una cuenta solo del administrador y ahí ya no se cobra: cargalo de nuevo en otra cuenta');
  const lista = cobros.map((x) => {
    const original = anulados.find((m) => m.id === x.movimientoId);
    if (!original) return x;
    const id = nuevoId();
    nuevos.push({ id, data: copiaDeMovimiento(original, uid) });
    return { ...x, movimientoId: id };
  });
  return { cobros: lista, nuevos };
}

// Las reglas revisan los cobros de a uno: hasta 6 por escritura y 12 por mes.
export const COBROS_POR_ESCRITURA = 6;
export const COBROS_POR_MES = 12;

// Estado de un mes con solo parte de sus cobros, entre una tanda y la siguiente.
const aMedias = (cobros) => ({
  estado: 'Parcial', pagado: cobros.reduce((s, x) => s + centavos(x.monto), 0) / 100,
  fechaPago: cobros.at(-1).fecha || null, medio: cobros.at(-1).medio || null, cobros,
});

// Revertir un mes: se quitan cobros desde el final. Cada tanda: { pago a guardar, quitados, queda }.
// Los de cuenta corriente anulan también su renglón: Firestore permite 20 lecturas de las reglas por lote, y van de a 3.
// `importeAntes`: el alquiler que tenía el mes, si se cambió al cargarlo a una cuenta corriente; vuelve al quedar sin cobros.
export const COBROS_CC_POR_ESCRITURA = 3;
// `piso`: cuántos del principio no se tocan (los de la firma se anulan aparte, enteros); ahí `pendiente` es cómo queda el mes con esos.
export function tandasRevertir(cobros, pendiente, piso = 0) {
  const porVez = cobros.some((x) => x.cuentaCorriente) ? COBROS_CC_POR_ESCRITURA : COBROS_POR_ESCRITURA;
  const corregido = cobros.slice(piso).find((x) => x.importeAntes !== undefined);
  const vacio = corregido ? { ...pendiente, importe: corregido.importeAntes } : pendiente;
  const tandas = [];
  let hay = cobros.length;
  do {
    const queda = Math.max(piso, hay - porVez);
    tandas.push({ pago: queda > piso ? aMedias(cobros.slice(0, queda)) : vacio, quitados: cobros.slice(queda, hay), queda });
    hay = queda;
  } while (hay > piso);
  return tandas;
}

// Volver al cobro `prev` cuando quedaron guardados sus primeros `desde` cobros. Cada tanda: { pago, agregados }.
export function tandasRestaurar(prev, desde) {
  const tandas = [];
  let hay = desde;
  do {
    const hasta = Math.min(prev.cobros.length, hay + COBROS_POR_ESCRITURA);
    tandas.push({ pago: hasta < prev.cobros.length ? aMedias(prev.cobros.slice(0, hasta)) : prev, agregados: prev.cobros.slice(hay, hasta) });
    hay = hasta;
  } while (hay < prev.cobros.length);
  return tandas;
}

// Con la caja configurada (`caja`: config/caja, o null si no existe), un cobro sin cuenta lo carga solo el administrador.
export const COBRO_DEL_ADMIN = 'Ese cobro lo carga el administrador';
export const DESHACER_SIN_CUENTA_DEL_ADMIN = 'Este mes tiene cobros sin cuenta de caja: lo tiene que deshacer el administrador.';
export const CAJA_SIN_LEER = 'Todavía no se pudo leer la configuración de caja. Revisá la conexión e intentá de nuevo.';
export const cobroSinCuentaSoloAdmin = (caja, usuario) => !!caja && !esAdmin(usuario);

const tieneCobroSinMovimiento = (pago) => ((pago?.cobros || []).length ? pago.cobros.some((x) => !x.movimientoId) : montoPagado(pago) > 0);

// Qué hace falta antes de deshacer un cobro del mes:
// - si todavía no se leyó la configuración de caja, no se deshace;
// - con caja configurada y algún cobro sin movimiento (también si mezcla con y sin), solo el administrador y con confirmación;
// - sin caja configurada, o cuando todos los cobros tienen movimiento, sigue igual.
export function controlDeshacerCobro({ pago, caja, cajaLista, errorCaja, usuario }) {
  if (!cajaLista || errorCaja) return { accion: 'bloquear', aviso: CAJA_SIN_LEER };
  if (!caja || !tieneCobroSinMovimiento(pago)) return { accion: 'seguir' };
  if (cobroSinCuentaSoloAdmin(caja, usuario)) return { accion: 'bloquear', aviso: DESHACER_SIN_CUENTA_DEL_ADMIN };
  return { accion: 'confirmar' };
}

export function mensajeConfirmarDeshacerSinCuenta({ pago, inquilino, moneda }) {
  const mes = periodoLabel(pago.periodo).toLowerCase();
  const importe = exacto(montoPagado(pago), moneda || pago.moneda);
  const conCuenta = (pago?.cobros || []).some((x) => x.movimientoId);
  return `¿Deshacer el cobro de ${inquilino} de ${mes} (${importe})? ${conCuenta ? 'Incluye cobros sin cuenta de caja y movimientos que se van a anular.' : 'Es un cobro sin cuenta de caja.'}`;
}

// Lo que la base no deja volver a guardar. Devuelve el motivo, o null si se puede restaurar.
export function motivoSinRestaurar(cobros, anulados, fechaArranque, sinCuentaSoloAdmin = false) {
  // volver a escribirlo devolvería plata de un adelanto que pudo haberse anulado o recuperado mientras tanto
  if (cobros.some((x) => x.adelanto)) return 'Ese cobro devolvió un alquiler adelantado: cargalo de nuevo';
  if (cobros.some((x) => x.cuentaCorriente)) return 'Ese cobro había ido a la cuenta corriente: cargalo de nuevo';
  if (cobros.some((x) => !x.movimientoId && pideCuenta(fechaArranque, x.fecha))) return 'Ese cobro era anterior a la caja: cargalo de nuevo eligiendo la cuenta.';
  if (sinCuentaSoloAdmin && cobros.some((x) => !x.movimientoId)) return COBRO_DEL_ADMIN;
  if (cobros.some((x) => x.movimientoId && !anulados.some((m) => m.id === x.movimientoId))) return 'El movimiento de uno de esos cobros ya estaba anulado: no se puede restaurar. Cargalo de nuevo.';
  return null;
}

// ---------- transferencias y retiro de honorarios (diseño, sección 4) ----------
export const MODOS_TRANSFERENCIA = [['todo', 'Todo'], ['titular', 'Todo lo de un titular'], ['monto', 'Un monto de un titular']];

// De dónde puede sacar plata el usuario (el empleado, nunca de efectivo). Una desactivada, solo si tiene saldo.
export const cuentasOrigen = (cuentas, usuario, movs) => cuentasEnLista(cuentasPara(cuentas, usuario, 'egreso'), movs);

export const cuentasDestino = (cuentas, usuario, origen) =>
  (origen ? ordenarCuentas(cuentasVisibles(cuentas, usuario).filter((c) => c.activa !== false && c.id !== origen.id && c.moneda === origen.moneda)) : []);

// Los que tienen algo a favor en la cuenta. Honorarios solo lo elige el administrador.
export const titularesParaTransferir = (movs, cuentaId, admin) => filasTitulares(movs, cuentaId, admin).filter((f) => f.monto > 0);

export function montoValido(monto) {
  if (!(monto > 0)) throw new Error('El monto tiene que ser mayor que cero');
  if (Math.abs(monto * 100 - centavos(monto)) > 1e-6) throw new Error('El monto no puede tener más de dos decimales');
  return centavos(monto) / 100;
}

function repartoTransferencia({ origen, modo, titular, monto, movimientos, usuario }) {
  if (modo === 'todo') {
    if (!(saldoCuenta(movimientos, origen.id) > 0)) throw new Error('La cuenta de origen no tiene saldo para transferir');
    // tal cual está, incluidos los negativos: cada titular queda en cero en el origen
    return porTitular(movimientos, origen.id);
  }
  if (modo !== 'titular' && modo !== 'monto') throw new Error('Elegí qué pasar');
  if (!titular || (reservado(titular) && !esAdmin(usuario))) throw new Error('Elegí de quién es la plata');
  const tiene = porTitular(movimientos, origen.id).find((f) => f.titular === titular)?.monto || 0;
  if (!(tiene > 0)) throw new Error('Ese titular no tiene plata en la cuenta de origen');
  if (modo === 'titular') return [{ titular, monto: tiene }];
  const valor = montoValido(monto);
  if (centavos(valor) > centavos(tiene)) throw new Error('El monto supera lo que ese titular tiene en la cuenta de origen');
  return [{ titular, monto: valor }];
}

const movimientoPropio = (cuenta, tipo, monto, reparto, fecha, origen, uid) =>
  ({ cuentaId: cuenta.id, moneda: cuenta.moneda, tipo, monto, fecha, reparto, origen, soloAdmin: cuenta.soloAdmin, creadoPor: uid });

// Una transferencia son dos movimientos con el mismo reparto: egreso en el origen e ingreso en el destino.
// Las dos mitades se guardan con estos ids: así firestore.rules encuentra la otra.
export const idMitad = (m) => `${m.transferenciaId}-${m.tipo}`;

export function armarTransferencia({ origen, destino, modo, titular, monto, movimientos, usuario, fecha, transferenciaId }) {
  if (!origen || !cuentasOrigen([origen], usuario, movimientos).length) throw new Error('Elegí la cuenta de origen');
  if (!destino || !cuentasDestino([destino], usuario, origen).length) throw new Error('Elegí la cuenta de destino (otra cuenta activa, de la misma moneda)');
  const reparto = repartoTransferencia({ origen, modo, titular, monto, movimientos, usuario });
  const total = reparto.reduce((s, r) => s + centavos(r.monto), 0) / 100;
  const par = [[origen, 'egreso'], [destino, 'ingreso']].map(([cuenta, tipo]) => ({
    ...movimientoPropio(cuenta, tipo, total, reparto, fecha, { tipo: 'transferencia', id: transferenciaId, detalle: 'Transferencia' }, usuario.uid),
    transferenciaId,
  }));
  return { monto: total, reparto, movimientos: par };
}

// Lo adelantado y todavía no recuperado se descuenta de lo que se puede retirar de cada cuenta.
// Lo pendiente se suma en todas las cuentas de esa moneda (se anota en una y puede volver en otra).
// Tampoco se retira más que lo que queda de honorarios en total: los gastos de la familia los pueden dejar en negativo en
// otra cuenta, y lo que alguien debe en su cuenta corriente lo puso la inmobiliaria.
export function honorariosRetirables(movimientos, cuenta) {
  const honorarios = centavos(porTitular(movimientos, cuenta.id).find((f) => f.titular === 'honorarios')?.monto);
  const mon = (x) => (x.moneda === 'USD' ? 'USD' : 'ARS');
  const total = new Map();
  movimientos.filter((m) => !m.anulado && mon(m) === mon(cuenta)).forEach((m) => (m.reparto || []).filter((r) => reservado(r.titular) || r.titular.startsWith('cc:'))
    .forEach((r) => total.set(r.titular, (total.get(r.titular) || 0) + signo(m) * centavos(r.monto))));
  const absorbido = Math.min(0, total.get('adelantos') || 0);
  const deben = [...total].filter(([t]) => t.startsWith('cc:')).reduce((s, [, c]) => s + Math.min(0, c), 0);
  return Math.max(0, Math.min(honorarios + absorbido, (total.get('honorarios') || 0) + absorbido + deben)) / 100;
}

// El nombre de un titular, en pantalla y en el Excel. `nombre`: cómo se escribe una persona.
const FIJOS = { honorarios: 'Honorarios', sinAsignar: 'Sin asignar', compensacion: 'Compensación', adelantos: 'Gastos absorbidos' };
export function textoTitular(titular, personas, nombre, sinDatos) {
  if (FIJOS[titular]) return FIJOS[titular];
  const suya = titular.startsWith('cc:');
  const persona = personas.find((p) => (suya ? 'cc:' : 'prop:') + p.id === titular);
  return (suya ? 'Cuenta corriente – ' : '') + ((persona && nombre(persona)) || (suya ? 'sin datos' : sinDatos));
}

export function armarRetiroHonorarios({ cuenta, monto, movimientos, usuario, fecha, id }) {
  if (!esAdmin(usuario)) throw new Error('Los honorarios los retira solo el administrador');
  if (!cuenta) throw new Error('Elegí la cuenta');
  const tiene = honorariosRetirables(movimientos, cuenta);
  if (!(tiene > 0)) throw new Error('Esa cuenta no tiene honorarios para retirar');
  const valor = montoValido(monto);
  if (centavos(valor) > centavos(tiene)) throw new Error('El monto supera los honorarios que hay en la cuenta');
  return movimientoPropio(cuenta, 'egreso', valor, [{ titular: 'honorarios', monto: valor }], fecha, { tipo: 'retiroHonorarios', id, detalle: 'Retiro de honorarios' }, usuario.uid);
}

// Qué se anula desde Caja y bancos: ids de los movimientos, o null si ese movimiento no se anula acá.
// Una transferencia se anula entera; los permisos del empleado son los mismos de firestore.rules.
export function anulables(movimiento, movimientos, cuentas, usuario, ahora) {
  if (movimiento.anulado) return null;
  if (movimiento.origen?.tipo === 'retiroHonorarios') return esAdmin(usuario) ? [movimiento.id] : null;
  if (movimiento.origen?.tipo !== 'transferencia') return null;
  const par = movimientos.filter((m) => m.transferenciaId === movimiento.transferenciaId && !m.anulado);
  // una transferencia con ids al azar (anterior a las reglas de pares) la anula solo el administrador
  const permitido = (m) => (esAdmin(usuario) || m.id === idMitad(m)) && puedeAnularLoCargado(usuario, m, ahora) && cuentasPara(cuentas, usuario, m.tipo).some((c) => c.id === m.cuentaId);
  if (par.length !== 2 || !par.every(permitido)) return null;
  return par.slice().sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === 'egreso' ? -1 : 1)).map((m) => m.id);
}
