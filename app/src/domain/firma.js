// El cobro de la firma: lo que paga el inquilino al entrar (primer mes, depósito y honorarios de la firma), PROJECT_RULES 31.
// Cada cobro es un documento de `cobrosFirma` con sus movimientos; el primer mes es además un cobro común de ese mes.
// Lo pendiente no se guarda: se calcula. En centavos.
import { armarMovimientoCobro, COBROS_POR_MES, montoValido, pideCuenta } from './caja.js';
import { conCargos, parteDeCargos } from './cargos.js';
import { addMonths, cobroDelMes, deudaDesde, idPago, nombreCompleto } from './consultas.js';
import { exacto, numeroALetras, periodoLabel } from './formato.js';
import { conEstado, montoPagado, pagoBase, pagoTotal, sumaCargos } from './negocio.js';
import { normalizarOperacion, operacionValida } from './operacion.js';

const centavos = (n) => Math.round((n || 0) * 100);
const monedaDe = (x) => (x?.moneda === 'USD' ? 'USD' : 'ARS');

// La letra es el final del id de su movimiento: así firestore.rules encuentra el de cada concepto.
const LETRAS = { mes: 'm', deposito: 'd', honorarios: 'h' };
export const CONCEPTOS = Object.keys(LETRAS);
export const textoConcepto = (k, periodo) => (k === 'deposito' ? 'Depósito' : k === 'honorarios' ? 'Honorarios de la firma'
  : periodo ? `Alquiler de ${periodoLabel(periodo).toLowerCase()}` : 'Primer mes');
export const PARTES_POR_COBRO = 2;

// ---------- "Al firmar" en la entrada: en meses de alquiler o en importe ----------
export const importeDeMeses = (meses, alquiler) => (meses > 0 && alquiler > 0 ? Math.round(centavos(alquiler) * meses) / 100 : 0);
export const mesesDeImporte = (importe, alquiler) => (importe > 0 && alquiler > 0 ? Math.round((importe / alquiler) * 100) / 100 : 0);

// Lo que paga al firmar, según las condiciones de una entrada: el primer mes sale de la misma cuenta que Cobranzas.
export function importesAlFirmar(c) {
  const contrato = { id: 'x', inicio: c.inicio, fin: c.fin, moneda: c.moneda, alquilerActual: c.alquiler || 0, expensas: c.expensas, historial: [] };
  const mes = /^\d{4}-\d{2}$/.test(c.primerMesFirma || '') && c.alquiler > 0 ? pagoTotal(cobroDelMes(contrato, c.primerMesFirma, [])) : 0;
  return { mes, deposito: c.deposito || 0, honorarios: c.honorariosFirma || 0, total: (centavos(mes) + centavos(c.deposito) + centavos(c.honorariosFirma)) / 100 };
}

// ---------- cómo está la firma de un contrato ----------
const suyas = (contractId, firmas) => (firmas || []).filter((f) => f.contractId === contractId).sort((a, b) => a.n - b.n);
export const firmasVigentes = (contractId, firmas) => suyas(contractId, firmas).filter((f) => !f.anulado);
export const siguienteFirma = (contractId, firmas) => Math.max(0, ...suyas(contractId, firmas).map((f) => f.n)) + 1;
export const totalConcepto = (f, k) => f.partes.reduce((s, p) => s + centavos(p[k]), 0) / 100;
export const totalFirma = (f) => CONCEPTOS.reduce((s, k) => s + centavos(totalConcepto(f, k)), 0) / 100;

// Lo acordado. Un contrato de antes no tiene `honorariosFirma`: lo guarda el primer cobro en `pactado`, y hasta entonces
// su depósito es solo un dato (`enCurso` false: no figura como pendiente).
export function pactadoFirma(contrato, firmas) {
  // mientras quede un cobro vigente vale lo último acordado, aunque el cobro que lo guardó esté anulado
  const guardado = firmasVigentes(contrato.id, firmas).length ? suyas(contrato.id, firmas).findLast((f) => f.pactado)?.pactado : undefined;
  const delContrato = typeof contrato.honorariosFirma === 'number';
  return {
    enCurso: delContrato || !!guardado,
    deposito: contrato.deposito || guardado?.deposito || 0,
    honorarios: (delContrato ? contrato.honorariosFirma : guardado?.honorarios) || 0,
  };
}

// El mes que se paga al firmar, o null. En uno de antes, o sin elegirlo (vale el de inicio), solo si está registrado o la app
// controla su deuda: si no, no se sabe si se pagó. Más de un año atrás no se mira: esos cobros ni se leen.
function primerMes(contrato, pagos, hoy, enCurso) {
  const elegido = contrato.primerMesFirma;
  if (elegido === 'ninguno' || !contrato.inicio) return null;
  const periodo = /^\d{4}-\d{2}$/.test(elegido || '') ? elegido : contrato.inicio.slice(0, 7);
  if (periodo < addMonths(hoy.slice(0, 7) + '-01', -12).slice(0, 7)) return null;
  const registrado = pagos.some((p) => p.contractId === contrato.id && p.periodo === periodo && montoPagado(p) > 0);
  return (elegido && enCurso) || registrado || periodo >= deudaDesde(contrato, hoy) ? periodo : null;
}

// `cobroMes`: el cobro de ese mes como lo ve Cobranzas (con expensas, servicios y cargos), lo haya pagado por donde lo haya pagado.
export function estadoFirma(contrato, { pagos, cargos, firmas, hoy }) {
  const vigentes = firmasVigentes(contrato.id, firmas);
  const pactado = pactadoFirma(contrato, firmas);
  const cobrado = Object.fromEntries(CONCEPTOS.map((k) => [k, vigentes.reduce((s, f) => s + centavos(totalConcepto(f, k)), 0) / 100]));
  const periodo = primerMes(contrato, pagos, hoy, pactado.enCurso);
  const cobroMes = periodo ? conCargos(cobroDelMes(contrato, periodo, pagos), cargos) : null;
  const resta = (total, pagado) => Math.max(0, centavos(total) - centavos(pagado)) / 100;
  const falta = {
    mes: cobroMes ? resta(pagoTotal(cobroMes), montoPagado(cobroMes)) : 0,
    deposito: resta(pactado.deposito, cobrado.deposito),
    honorarios: resta(pactado.honorarios, cobrado.honorarios),
  };
  return { ...pactado, pactado: { deposito: pactado.deposito, honorarios: pactado.honorarios }, vigentes, cobrado, periodo, cobroMes, falta };
}

// "Cobrar la firma": mientras falte algo. En uno de antes siempre se ofrece, porque no se sabe qué se acordó.
export const seCobraFirma = (contrato, e) => contrato.estado === 'Activo' && (!e.enCurso || CONCEPTOS.some((k) => e.falta[k] > 0));

// Lo que quedó sin cobrar de las firmas en curso, para Cobranzas (el primer mes ya está en su mes).
export const firmasPendientes = (contratos, datos) => contratos.filter((c) => c.estado === 'Activo')
  .map((contrato) => ({ contrato, estado: estadoFirma(contrato, datos) }))
  .filter(({ estado: e }) => e.enCurso && (e.falta.deposito > 0 || e.falta.honorarios > 0));

// ---------- cobrar ----------
export const idMovimientoFirma = (firmaId, parte, k) => `fir-${firmaId}-${parte}-${LETRAS[k]}`;
export const movimientosDeFirma = (f) => f.partes.flatMap((p, i) => CONCEPTOS.filter((k) => p[k] > 0)
  .map((k) => ({ id: idMovimientoFirma(f.id, i, k), concepto: k, parte: i, monto: p[k], cuentaId: p.cuentaId })));

const entero = (n) => (n ? montoValido(n) : 0);

function revisarPartes(partes, contrato, cuentas) {
  if (!partes.length || partes.length > PARTES_POR_COBRO) throw new Error('Se puede repartir hasta en dos cuentas');
  return partes.map((p) => {
    if (CONCEPTOS.some((k) => p[k] < 0)) throw new Error('Los importes no pueden ser negativos');
    const cuenta = cuentas.find((c) => c.id === p.cuentaId);
    if (!cuenta) throw new Error('Elegí la cuenta donde entra la plata');
    if (cuenta.soloAdmin || cuenta.activa === false || cuenta.moneda !== monedaDe(contrato) || !!cuenta.efectivo !== (p.medio === 'Efectivo')) throw new Error('Esa cuenta no sirve para este cobro: elegí otra');
    const importes = Object.fromEntries(CONCEPTOS.map((k) => [k, entero(p[k])]));
    if (!CONCEPTOS.some((k) => importes[k] > 0)) throw new Error(partes.length > 1 ? 'Poné cuánto entra en cada cuenta' : 'Ingresá el importe cobrado');
    const operacion = p.medio === 'Efectivo' ? null : normalizarOperacion(p.operacion);
    if (operacion !== null && !operacionValida(operacion)) throw new Error(operacion ? 'El N° de operación tiene que tener de 4 a 40 letras o números' : 'Cargá el N° de operación del comprobante');
    return { cuenta, datos: { cuentaId: cuenta.id, medio: p.medio, ...(operacion ? { operacion } : {}), ...importes } };
  });
}

// Arma todo el cobro: el documento, sus movimientos y cómo queda el mes. No guarda nada; si algo no cierra, tira el motivo.
// `partes`: [{ cuentaId, medio, operacion, mes, deposito, honorarios }]. `pactado`: solo en un contrato de antes, lo que se acordó.
// `previos`: los movimientos anteriores del mes (honorarios fijos); `porRecuperar`: lo adelantado al propietario por ese mes.
export function armarFirma({ contrato, propiedad, propietario, firmas, pagos, cargos, cuentas, partes, pactado, previos = [], porRecuperar = 0, fecha, fechaArranque, hoy, uid }) {
  if (contrato.estado !== 'Activo') throw new Error('El contrato ya no está activo');
  if (!fecha) throw new Error('Poné la fecha de pago');
  if (fecha > hoy) throw new Error('La fecha de pago no puede ser posterior a hoy');
  if (!pideCuenta(fechaArranque, fecha)) throw new Error('La firma se cobra con fecha desde el arranque de la caja');
  const e = estadoFirma(contrato, { pagos, cargos, firmas, hoy });
  const acordado = e.enCurso ? null : { deposito: contrato.deposito || entero(pactado?.deposito), honorarios: entero(pactado?.honorarios) };
  if (acordado && (acordado.deposito < 0 || acordado.honorarios < 0)) throw new Error('Los importes no pueden ser negativos');
  const falta = acordado ? { mes: e.falta.mes, ...acordado } : e.falta;
  const lista = revisarPartes(partes, contrato, cuentas);
  if (lista.length > 1 && lista[0].datos.operacion && lista[0].datos.operacion === lista[1].datos.operacion) throw new Error('Las dos cuentas tienen el mismo N° de operación');
  CONCEPTOS.forEach((k) => {
    const cobra = lista.reduce((s, p) => s + centavos(p.datos[k]), 0);
    const sobra = cobra - centavos(falta[k]);
    if (sobra > 0) throw new Error(`${textoConcepto(k, e.periodo)}: estás cobrando ${exacto(sobra / 100, monedaDe(contrato))} de más. Falta cobrar ${exacto(falta[k], monedaDe(contrato))}.`);
  });

  const n = siguienteFirma(contrato.id, firmas);
  const id = `${contrato.id}_${n}`;
  const moneda = monedaDe(contrato);
  const ownerId = contrato.ownerId || null;
  const p = e.cobroMes;
  const conMes = lista.some((x) => x.datos.mes > 0);
  const cobros = [...(p?.cobros || [])];
  if (conMes && cobros.length + lista.filter((x) => x.datos.mes > 0).length > COBROS_POR_MES) throw new Error(`Ese mes ya tiene ${cobros.length} pagos cargados y el máximo es ${COBROS_POR_MES}.`);
  const anteriores = [...previos];
  let recuperar = porRecuperar;
  const deQuien = `${propiedad?.direccion || 'sin dirección'} – ${ownerId ? nombreCompleto(propietario) : 'sin propietario'}`;
  const movimientos = lista.flatMap(({ cuenta, datos }, parte) => CONCEPTOS.filter((k) => datos[k] > 0).map((k) => {
    const movimientoId = idMovimientoFirma(id, parte, k);
    const deFirma = { firmaId: id, parte };
    if (k !== 'mes') {
      const titular = k === 'honorarios' ? 'honorarios' : ownerId ? 'prop:' + ownerId : 'sinAsignar';
      return { id: movimientoId, data: {
        cuentaId: cuenta.id, moneda, tipo: 'ingreso', monto: datos[k], fecha, reparto: [{ titular, monto: datos[k] }],
        origen: { tipo: k === 'deposito' ? 'deposito' : 'honorariosFirma', id, detalle: deQuien },
        propertyId: contrato.propertyId || null, contractId: contrato.id, soloAdmin: false, creadoPor: uid, ...deFirma,
      } };
    }
    // el mismo camino que Cobranzas; la segunda cuenta se calcula contando ya lo de la primera
    const aCargos = parteDeCargos({ monto: datos.mes, base: pagoBase(p), cargos: sumaCargos(p), pagadoYa: montoPagado({ cobros }), cobros });
    const data = { ...armarMovimientoCobro({
      contrato, pago: { id: idPago(contrato.id, p.periodo), periodo: p.periodo, cobros }, previos: anteriores, monto: datos.mes, fecha, cuenta, propiedad, propietario, uid,
      aCargos, cargos: p.cargos || [], porRecuperar: recuperar,
    }), ...deFirma };
    const vuelve = data.reparto.find((r) => r.titular === 'adelantos')?.monto || 0;
    recuperar = (centavos(recuperar) - centavos(vuelve)) / 100;
    anteriores.push({ id: movimientoId, ...data });
    cobros.push({ fecha, monto: datos.mes, medio: datos.medio, ...(datos.operacion ? { operacion: datos.operacion } : {}), ...(aCargos ? { cargos: aCargos } : {}),
      cuentaId: cuenta.id, movimientoId, ...(vuelve ? { adelanto: vuelve } : {}), firma: id });
    return { id: movimientoId, data };
  }));
  const firma = { contractId: contrato.id, propertyId: contrato.propertyId || null, ownerId, n, fecha, moneda, periodo: conMes ? p.periodo : null,
    partes: lista.map((x) => x.datos), ...(acordado ? { pactado: acordado } : {}) };
  const pago = conMes ? {
    contractId: contrato.id, periodo: p.periodo, importe: p.importe, vencimiento: p.vencimiento, moneda, expensas: p.expensas || 0, servicios: p.servicios || 0,
    ...resumenPago(p, cobros),
  } : null;
  return { id, firma, movimientos, pagoId: conMes ? idPago(contrato.id, p.periodo) : null, pago, reparto: repartoTotal(movimientos, ownerId) };
}

// Cómo queda un mes con esos cobros (`p` trae sus cargos): el estado sale siempre de los montos.
export function resumenPago(p, cobros) {
  const { estado, pagado } = conEstado({ ...p, cobros, estado: null });
  return { estado, pagado, fechaPago: cobros.at(-1)?.fecha || null, medio: cobros.at(-1)?.medio || null, cobros };
}

// Lo que va al propietario del alquiler, a honorarios y a otros (reintegros, un mes ya adelantado), para mostrar antes de guardar.
function repartoTotal(movimientos, ownerId) {
  const t = { propietario: 0, honorarios: 0, sinAsignar: 0, adelantos: 0, otros: 0 };
  const de = (titular) => (titular === 'prop:' + ownerId ? 'propietario' : titular.startsWith('prop:') ? 'otros' : titular);
  movimientos.forEach((m) => m.data.reparto.forEach((r) => { t[de(r.titular)] += centavos(r.monto); }));
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / 100]));
}

// ---------- anular ----------
export const esDeFirma = (x) => !!x?.firma;
// Cuántos cobros del mes no se deshacen desde Cobranzas: hasta el último que vino con la firma, que se anula entera.
export const pisoFirma = (cobros) => (cobros || []).findLastIndex(esDeFirma) + 1;

// Qué hay que escribir para anularla entera. `pago`: el mes como está en la base, con sus cargos.
export function armarAnularFirma(f, pago) {
  if (f.anulado) throw new Error('Ese cobro ya estaba anulado');
  const movimientos = movimientosDeFirma(f).map((m) => m.id);
  if (!f.periodo) return { movimientos, pagoId: null, pago: null };
  const cobros = pago?.cobros || [];
  const quedan = cobros.filter((x) => x.firma !== f.id);
  const suyos = cobros.length - quedan.length;
  if (suyos !== f.partes.filter((p) => p.mes > 0).length) throw new Error('El cobro de ese mes cambió: revisalo en Cobranzas');
  if (cobros.slice(quedan.length).some((x) => x.firma !== f.id)) {
    throw new Error(`Después se registró otro pago de ${periodoLabel(f.periodo).toLowerCase()}: primero deshacé ese (en Cobranzas, o el último cobro de la firma) y después este.`);
  }
  return { movimientos, pagoId: idPago(f.contractId, f.periodo), pago: resumenPago(pago, quedan) };
}

// ---------- N° de operación ----------
// Las firmas con la forma de un pago, para buscar un comprobante repetido y para el Excel (el primer mes ya está en su pago).
export const operacionesFirma = (f) => [...new Set(f.partes.map((p) => p.operacion).filter(Boolean))];
export const pagosDeFirmas = (firmas) => (firmas || []).filter((f) => !f.anulado).map((f) => ({
  contractId: f.contractId, periodo: f.periodo, firma: f.id,
  cobros: movimientosDeFirma(f).map((m) => ({ movimientoId: m.id, operacion: f.partes[m.parte].operacion })),
}));

// ---------- al terminar el contrato ----------
// El depósito cobrado y cuánto ya se le pasó al propietario. `pagado(movimientoId)`: si ya se le pagó en una liquidación.
export const movimientosDeposito = (contractId, firmas) => firmasVigentes(contractId, firmas).flatMap(movimientosDeFirma).filter((m) => m.concepto === 'deposito');
export function depositoCobrado(movs, pagado) {
  const suma = (lista) => lista.reduce((s, m) => s + centavos(m.monto), 0) / 100;
  return { monto: suma(movs), pasado: suma(movs.filter((m) => pagado(m.id))) };
}

// ---------- el recibo ----------
// "un millón cuatrocientos mil", y con centavos: "... con 50/100".
export function importeEnLetras(monto) {
  const c = centavos(monto);
  const resto = c % 100;
  const texto = numeroALetras(Math.floor(c / 100)) + (resto ? ` con ${String(resto).padStart(2, '0')}/100` : '');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
// Un renglón por concepto. `cuenta`: si con ese cobro no se completó lo acordado (`pactado`, y `pago` para el mes), es a cuenta.
export function renglonesRecibo(f, { firmas = [f], pactado, pago } = {}) {
  const hasta = firmasVigentes(f.contractId, firmas).filter((x) => x.n <= f.n);
  const falta = (k) => {
    if (k !== 'mes') return !!pactado && hasta.reduce((s, x) => s + centavos(totalConcepto(x, k)), 0) < centavos(pactado[k]);
    const cobros = pago?.cobros || [];
    const ultimo = cobros.findLastIndex((x) => x.firma === f.id);
    return ultimo >= 0 && centavos(montoPagado({ cobros: cobros.slice(0, ultimo + 1) })) < centavos(pagoTotal(pago));
  };
  return CONCEPTOS.map((k) => ({ concepto: k, texto: textoConcepto(k, f.periodo), monto: totalConcepto(f, k) })).filter((x) => x.monto > 0)
    .map((x) => ({ ...x, cuenta: falta(x.concepto) }));
}
