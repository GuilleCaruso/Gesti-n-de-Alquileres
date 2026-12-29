// Resumen legible de una liquidación emitida, para que el administrador entienda qué se le paga al propietario
// antes de registrar el pago. Función pura: sin Firebase ni pantalla. No cambia cálculos ni datos guardados.

import { detalleAdelantos } from './adelantos.js';
import { cobrosDelMes, compararTexto, deudas, nombreCompleto, saldoCobro } from './consultas.js';
import { exacto, periodoLabel } from './formato.js';
import { columnas, duenoDelAlquiler, faltanMovimientos, hayEnMoneda, movimientosSinLiquidar, numeroTexto } from './liquidaciones.js';
import { liquidacionVigente } from './propietarios.js';

const MONEDAS = ['ARS', 'USD'];
const monedaDe = (x) => (x?.moneda === 'USD' ? 'USD' : 'ARS');

// Unir una lista en español: ["a"] → "a", ["a", "b"] → "a y b", ["a", "b", "c"] → "a, b y c".
function unirLista(items) {
  if (items.length <= 1) return items[0] || '';
  return items.slice(0, -1).join(', ') + ' y ' + items[items.length - 1];
}

// '2026-11' → 'noviembre' (agrega el año solo si es distinto al de hoy).
function nombreMes(periodo, anioHoy) {
  const [anio, mes] = String(periodo || '').split('-');
  if (!anio || !mes) return String(periodo || '');
  const etiqueta = periodoLabel(periodo).split(' ')[0].toLowerCase();
  return anioHoy && anio !== anioHoy ? `${etiqueta} ${anio}` : etiqueta;
}

const listarMeses = (periodos, hoy) => unirLista([...new Set(periodos)].sort().map((p) => nombreMes(p, String(hoy || '').slice(0, 4))));

// Comprueba si están todos los datos necesarios para armar el resumen sin mostrar cuentas incompletas.
export function estadoDatosResumen(d, l) {
  if (!d || !l) return 'cargando';
  if (d.errorPagos || d.errorCargos || d.errorAdelantos || d.errorMovimientos || d.errorLiquidaciones) return 'error';
  if (
    d.listo === false || d.pagosListos === false || d.cargosListos === false || d.adelantosListos === false
    || !d.movimientos || (d.movimientosDe != null && d.movimientosDe !== 'caja')
    || !d.liquidaciones || !d.contratos || !d.pagos || !d.personas || !d.propiedades || !d.adelantos || !d.cargos
    || faltanMovimientos(l, d.movimientos)
  ) return 'cargando';
  return 'listo';
}

// Importes por moneda para un grupo de movimientos de un mismo contrato (pesos y dólares nunca se suman).
function importesContrato(ownerId, movs, contratos) {
  const porMoneda = { ARS: 0, USD: 0 };
  movs.forEach((m) => {
    const mon = monedaDe(m);
    const c = columnas(ownerId, m, contratos);
    if (m.origen?.tipo === 'adelanto') porMoneda[mon] += c.adelantos || 0;
    else if (m.origen?.tipo === 'cobro') porMoneda[mon] += c.cobrado || 0;
  });
  return MONEDAS.filter((mon) => porMoneda[mon] !== 0).map((mon) => ({ moneda: mon, monto: porMoneda[mon] / 100 }));
}

function textoSinAlquileres(l, cantAfuera) {
  const partes = [];
  if (MONEDAS.some((m) => l.totales?.[m]?.depositos)) partes.push('depósito');
  if (MONEDAS.some((m) => l.totales?.[m]?.saldoAnterior)) partes.push('saldo anterior');
  if (MONEDAS.some((m) => l.totales?.[m]?.gastos)) partes.push('gastos');
  if (MONEDAS.some((m) => l.totales?.[m]?.arreglos)) partes.push('arreglos');
  const base = partes.length ? `Sin alquileres: solo ${unirLista(partes)}` : 'Sin alquileres';
  if (!cantAfuera) return base;
  return `${base} · ${cantAfuera === 1 ? '1 quedó afuera' : `${cantAfuera} quedaron afuera`}`;
}

function textoCortoAlquileres({ pagados, total, adelantados, parciales, anulados, afuera }) {
  if (!pagados) return null;
  const todoNormal = pagados === total && !adelantados && !parciales && !anulados && !afuera;
  if (todoNormal) {
    return total === 1 ? 'Se le paga el alquiler, ya cobrado' : `Se le pagan los ${total} alquileres, todos cobrados`;
  }
  const inicio = pagados === total
    ? (total === 1 ? 'Se le paga 1 alquiler' : `Se le pagan los ${total} alquileres`)
    : (pagados === 1 ? `Se le paga 1 de ${total} alquileres` : `Se le pagan ${pagados} de ${total} alquileres`);
  const extras = [];
  if (adelantados) extras.push(adelantados === 1 ? '1 no lo pagó el inquilino (adelantado)' : `${adelantados} no los pagó el inquilino (adelantados)`);
  if (parciales) extras.push(parciales === 1 ? '1 pagado en parte' : `${parciales} pagados en parte`);
  if (anulados) extras.push(anulados === 1 ? '1 cobro anulado después' : `${anulados} cobros anulados después`);
  if (afuera) extras.push(afuera === 1 ? '1 quedó afuera' : `${afuera} quedaron afuera`);
  return [inicio, ...extras].join(' · ');
}

function conceptosPie(l) {
  const lista = [];
  MONEDAS.forEach((mon) => {
    if (!hayEnMoneda(l, mon)) return;
    const t = l.totales?.[mon] || {};
    if (t.depositos) lista.push({ etiqueta: 'Depósito', monto: t.depositos, moneda: mon });
    if (t.honorarios) lista.push({ etiqueta: 'Honorarios', monto: -t.honorarios, moneda: mon });
    if (t.gastos) lista.push({ etiqueta: 'Gastos', monto: -t.gastos, moneda: mon });
    if (t.arreglos) lista.push({ etiqueta: 'Arreglos', monto: -t.arreglos, moneda: mon });
    if (t.saldoAnterior) lista.push({ etiqueta: 'Saldo anterior', monto: t.saldoAnterior, moneda: mon });
  });
  return lista;
}

// Arma el resumen de una liquidación emitida. `listaDeudas` es opcional: si ya se calculó para la pantalla, se pasa
// para no recalcularla en cada fila.
export function resumenLiquidacion(l, d, { hoy, listaDeudas } = {}) {
  const estado = estadoDatosResumen(d, l);
  if (estado === 'error') return { estado: 'error', textoCorto: 'No se pudo armar el resumen', alquileres: [], conceptos: [], hayAfuera: false };
  if (estado === 'cargando') return { estado: 'cargando', textoCorto: 'Cargando resumen…', alquileres: [], conceptos: [], hayAfuera: false };

  const { movimientos, liquidaciones, pagos, cargos, adelantos, contratos, personas, propiedades } = d;
  const movPorId = new Map(movimientos.map((m) => [m.id, m]));
  const movsLiq = (l.movimientos || []).map((id) => movPorId.get(id)).filter(Boolean);

  // Movimientos de alquiler (cobro cuyo alquiler es de este propietario, o adelanto). Un reintegro ajeno no cuenta.
  const movsAlquiler = movsLiq.filter((m) => m.origen?.tipo === 'adelanto'
    || (m.origen?.tipo === 'cobro' && duenoDelAlquiler(m, contratos) === l.ownerId));

  // Agrupamos por contrato (si un cobro viejo no tiene contractId, se agrupa por propiedad o id).
  const porContrato = new Map();
  movsAlquiler.forEach((m) => {
    const clave = m.contractId || ('sin-contrato:' + (m.propertyId || m.id));
    if (!porContrato.has(clave)) porContrato.set(clave, []);
    porContrato.get(clave).push(m);
  });

  // Contratos activos del propietario que ya habían empezado en la fecha de la liquidación.
  const activosProp = contratos.filter((c) => c.ownerId === l.ownerId && c.estado === 'Activo' && (!c.inicio || c.inicio <= l.fecha));
  const contratosAfuera = activosProp.filter((c) => !porContrato.has(c.id));

  const deudasTodas = listaDeudas || deudas(contratos, pagos, hoy, cargos);
  const deudaPorContrato = new Map(deudasTodas.map((x) => [x.contrato.id, x]));
  const detalleAdel = detalleAdelantos({ adelantos, pagos, contratos });
  const adelantoPorId = new Map(detalleAdel.map((a) => [a.id, a]));
  const adelantadosVigentes = new Set(detalleAdel.map((a) => `${a.contractId}_${a.periodo}`));

  const otrasVigentes = liquidaciones.filter((x) => x.ownerId === l.ownerId && x.id !== l.id && liquidacionVigente(x));
  const liqPorMovimiento = new Map();
  otrasVigentes.forEach((otra) => {
    (otra.movimientos || []).forEach((id) => { liqPorMovimiento.set(id, otra); });
  });
  const sinLiquidar = movimientosSinLiquidar(l.ownerId, movimientos, contratos, liquidaciones);
  const periodosLiq = movsAlquiler.map((m) => m.periodo).filter(Boolean).sort();
  const ultimoLiq = periodosLiq.at(-1) || '';
  const mesFecha = String(l.fecha || '').slice(0, 7);
  const mesRef = ultimoLiq && mesFecha ? (ultimoLiq < mesFecha ? ultimoLiq : mesFecha) : (ultimoLiq || mesFecha);
  const mesHoy = String(hoy || '').slice(0, 7);
  const anioHoy = String(hoy || '').slice(0, 4);

  const direccionDe = (propertyId) => propiedades.find((p) => p.id === propertyId)?.direccion || 'Propiedad sin datos';
  const inquilinoDe = (tenantId) => nombreCompleto(personas.find((p) => p.id === tenantId));

  let cantAdelantados = 0;
  let cantParciales = 0;
  let cantAnulados = 0;

  // ---------- Contratos en la liquidación ----------
  const enLiquidacion = [];
  porContrato.forEach((movs, clave) => {
    const contrato = contratos.find((c) => c.id === clave) || null;
    const propertyId = contrato?.propertyId || movs[0]?.propertyId || null;
    const direccion = direccionDe(propertyId);
    const inquilino = contrato ? inquilinoDe(contrato.tenantId) : '—';
    const periodos = [...new Set(movs.map((m) => m.periodo).filter(Boolean))].sort();
    const mesesTexto = periodos.map((p) => periodoLabel(p)).join(', ');
    const importes = importesContrato(l.ownerId, movs, contratos);

    const cobrosMovs = movs.filter((m) => m.origen?.tipo === 'cobro');
    const adelantoMovs = movs.filter((m) => m.origen?.tipo === 'adelanto');
    const hayAnulado = movs.some((m) => !!m.anulado);

    // ¿Algún mes cobrado (no anulado) quedó en estado Parcial?
    let faltaCentavos = 0;
    let monedaFalta = contrato ? monedaDe(contrato) : monedaDe(movs[0]);
    let hayCobroCompleto = false;
    if (cobrosMovs.length) {
      const vigentesCobros = cobrosMovs.filter((m) => !m.anulado);
      if (contrato && vigentesCobros.length) {
        const pagosContrato = pagos.filter((x) => x.contractId === contrato.id);
        const periodosCobro = [...new Set(vigentesCobros.map((m) => m.periodo).filter(Boolean))];
        if (!periodosCobro.length) {
          hayCobroCompleto = true;
        } else {
          periodosCobro.forEach((per) => {
            const p = cobrosDelMes([contrato], pagosContrato, per, hoy, cargos)[0];
            if (p && p.estado === 'Parcial') {
              faltaCentavos += Math.round(saldoCobro(p) * 100);
              monedaFalta = monedaDe(p);
            } else {
              hayCobroCompleto = true;
            }
          });
        }
      } else if (vigentesCobros.length) {
        hayCobroCompleto = true;
      }
    }
    const esParcial = faltaCentavos > 0;
    const esAdelanto = adelantoMovs.length > 0;

    // Motivos (pueden sumarse)
    const motivos = [];
    if (hayCobroCompleto) motivos.push('pagado por el inquilino');
    if (esAdelanto) {
      const vigentesAdel = adelantoMovs.filter((m) => !m.anulado);
      const estados = vigentesAdel.map((m) => adelantoPorId.get(m.id)?.estado).filter(Boolean);
      let textoAdel = 'no lo pagó el inquilino: lo adelantó la inmobiliaria';
      if (estados.length && estados.every((e) => e === 'Recuperado')) textoAdel += '; después lo pagó';
      else if (estados.some((e) => e === 'Recuperado' || e === 'Recuperado en parte')) textoAdel += '; después pagó una parte';
      motivos.push(textoAdel);
    }
    if (esParcial) motivos.push(`pagó una parte, falta ${exacto(faltaCentavos / 100, monedaFalta)}`);

    const deudaContrato = contrato ? deudaPorContrato.get(contrato.id) : null;
    const periodosSet = new Set(periodos);
    const otrosMeses = (deudaContrato?.items || []).map((i) => i.periodo).filter((p) => !periodosSet.has(p));
    if (otrosMeses.length) motivos.push(`también debe ${listarMeses(otrosMeses, hoy)}`);
    if (hayAnulado) motivos.push('ese cobro se anuló después: revisar');

    if (esAdelanto) cantAdelantados += 1;
    if (esParcial) cantParciales += 1;
    if (hayAnulado) cantAnulados += 1;

    const necesitaExplicacion = esAdelanto || esParcial || otrosMeses.length > 0 || hayAnulado;
    enLiquidacion.push({
      contractId: contrato?.id || null,
      direccion,
      inquilino,
      mesesTexto,
      importes,
      motivo: motivos.join(' · '),
      enLiquidacion: true,
      necesitaExplicacion,
      tono: hayAnulado ? 'danger' : necesitaExplicacion ? 'warn' : 'ok',
    });
  });

  // ---------- Contratos que quedaron afuera ----------
  const afuera = contratosAfuera.map((c) => {
    const direccion = direccionDe(c.propertyId);
    const inquilino = inquilinoDe(c.tenantId);
    const deudaContrato = deudaPorContrato.get(c.id);
    const itemsDeuda = deudaContrato?.items || [];

    let motivo;
    // 1. Tiene un cobro sin liquidar
    const tieneSinLiq = sinLiquidar.some((m) => m.origen?.tipo === 'cobro' && m.contractId === c.id && duenoDelAlquiler(m, contratos) === l.ownerId);
    if (tieneSinLiq) {
      motivo = 'se cobró y entra en la próxima liquidación';
    } else {
      // 2. El inquilino debe meses que no se adelantaron
      const noAdelantados = itemsDeuda.map((i) => i.periodo).filter((p) => !adelantadosVigentes.has(`${c.id}_${p}`));
      if (noAdelantados.length) {
        motivo = `el inquilino debe ${listarMeses(noAdelantados, hoy)}`;
      } else {
        // 3. Debe un mes ya adelantado en otra liquidación vigente, o tiene un adelanto de mesRef o posterior ya recuperado (total o parcial)
        const periodosDeuda = new Set(itemsDeuda.map((i) => i.periodo));
        const adelMatch = detalleAdel
          .filter((a) => a.contractId === c.id && (periodosDeuda.has(a.periodo) || !mesRef || a.periodo >= mesRef))
          .map((a) => ({ a, otra: liqPorMovimiento.get(a.id) }))
          .filter((x) => x.otra)
          .sort((x, y) => String(y.a.periodo).localeCompare(String(x.a.periodo)))[0] || null;
        if (adelMatch) {
          const { a, otra } = adelMatch;
          const sufijo = a.estado === 'Recuperado'
            ? '; después el inquilino lo pagó'
            : a.estado === 'Recuperado en parte'
              ? '; después pagó una parte'
              : '';
          motivo = `ya se le adelantó en la ${numeroTexto(otra.numero)}${sufijo}`;
        } else {
          // 4. Su último mes cobrado está en otra liquidación vigente / 5. Pagado sin movimiento de caja
          const pagosContrato = pagos.filter((p) => p.contractId === c.id && ((p.cobros || []).length > 0 || (p.pagado || 0) > 0));
          const movsCobroContrato = movimientos.filter((m) => !m.anulado && m.origen?.tipo === 'cobro' && m.contractId === c.id && duenoDelAlquiler(m, contratos) === l.ownerId);
          const todosPeriodos = [
            ...pagosContrato.map((p) => p.periodo),
            ...movsCobroContrato.map((m) => m.periodo),
          ].filter(Boolean).sort();
          const ultimoPeriodo = todosPeriodos.at(-1) || null;
          const esDelMesRef = !!ultimoPeriodo && (!mesRef || ultimoPeriodo >= mesRef);
          const prefijoMes = esDelMesRef && mesHoy && ultimoPeriodo !== mesHoy ? `${nombreMes(ultimoPeriodo, anioHoy)} ` : '';

          let otraLiqCobro = null;
          if (esDelMesRef) {
            const movsUltimo = movsCobroContrato.filter((m) => m.periodo === ultimoPeriodo);
            otraLiqCobro = movsUltimo.map((m) => liqPorMovimiento.get(m.id)).find(Boolean) || null;
            if (!otraLiqCobro) {
              const pagoUltimo = pagosContrato.find((p) => p.periodo === ultimoPeriodo);
              otraLiqCobro = (pagoUltimo?.cobros || []).map((x) => x.movimientoId && liqPorMovimiento.get(x.movimientoId)).find(Boolean) || null;
            }
          }
          if (otraLiqCobro) {
            motivo = `${prefijoMes}ya está en la ${numeroTexto(otraLiqCobro.numero)}`;
          } else {
            const pagoUltimo = esDelMesRef ? pagosContrato.find((p) => p.periodo === ultimoPeriodo) : null;
            const sinCaja = pagoUltimo && ((pagoUltimo.cobros || []).some((x) => !x.movimientoId) || ((pagoUltimo.pagado || 0) > 0 && !(pagoUltimo.cobros || []).some((x) => x.movimientoId)));
            if (sinCaja) {
              motivo = `${prefijoMes}se cobró sin registrar la cuenta: no entra en liquidaciones`;
            } else {
              // 6. Sin cobro de mesRef, o cobrado ese mes sin entrar en ningún motivo anterior
              const mesNombre = mesRef ? nombreMes(mesRef, anioHoy) : '';
              const hayCobroMesRef = !!mesRef && (pagosContrato.some((p) => p.periodo === mesRef) || movsCobroContrato.some((m) => m.periodo === mesRef));
              if (hayCobroMesRef) {
                motivo = mesNombre
                  ? `se cobró ${mesNombre}, pero no figura en ninguna liquidación: revisar`
                  : 'se cobró, pero no figura en ninguna liquidación: revisar';
              } else {
                motivo = mesNombre
                  ? `todavía no hay un cobro de ${mesNombre} registrado`
                  : 'todavía no hay un cobro registrado';
              }
            }
          }
        }
      }
    }

    return {
      contractId: c.id,
      direccion,
      inquilino,
      mesesTexto: '',
      importes: [],
      motivo,
      enLiquidacion: false,
      necesitaExplicacion: true,
      tono: 'warn',
    };
  });

  // Primero los que necesitan explicación (en liquidación con novedad, luego los que quedaron afuera) y después los normales.
  const ordenar = (a, b) => compararTexto(a.direccion, b.direccion);
  const alquileres = [
    ...enLiquidacion.filter((x) => x.necesitaExplicacion).sort(ordenar),
    ...afuera.sort(ordenar),
    ...enLiquidacion.filter((x) => !x.necesitaExplicacion).sort(ordenar),
  ];

  const pagados = enLiquidacion.length;
  const total = pagados + afuera.length;
  const textoCorto = pagados
    ? textoCortoAlquileres({ pagados, total, adelantados: cantAdelantados, parciales: cantParciales, anulados: cantAnulados, afuera: afuera.length })
    : textoSinAlquileres(l, afuera.length);

  return {
    estado: 'listo',
    textoCorto,
    pagados,
    total,
    alquileres,
    conceptos: conceptosPie(l),
    hayAfuera: afuera.length > 0,
  };
}
