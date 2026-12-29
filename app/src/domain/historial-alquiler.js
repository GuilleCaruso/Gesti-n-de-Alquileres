// "Historial del alquiler" de un contrato finalizado: un resumen calculado, que no se guarda en ningún lado.
// Lo pagado, los cargos al inquilino y la deuda salen de las mismas funciones que usan Cobranzas y Deudores.
// Lo que no se puede saber con certeza queda en null y la pantalla dice "sin dato".
import { diasDesde, fechaDePago, pagadoAlTecnico } from './arreglos.js';
import { boletasDeContrato, estadoBoleta, textoMotivoCierre, totalesBoletas } from './boletas-finalizados.js';
import { conCargos } from './cargos.js';
import { addMonths, alquilerDelPeriodo, deudaDesde, deudas } from './consultas.js';
import { firmasVigentes, totalConcepto } from './firma.js';
import { nextPeriodo } from './formato.js';
import { totalGastos } from './gastos.js';
import { diaArgentina, mesArgentina } from './hoy.js';
import { pagoTotal } from './negocio.js';

const mesDe = (iso) => String(iso || '').slice(0, 7);
const centavos = (n) => Math.round((n || 0) * 100);
const menor = (lista) => lista.filter(Boolean).sort()[0] || null;

function mesesEntre(desde, hasta) {
  const lista = [];
  for (let per = desde; per && hasta && per <= hasta; per = nextPeriodo(per)) lista.push(per);
  return lista;
}

// Meses cumplidos entre las dos fechas, incluidas: del 01/09/2025 al 31/08/2027 son 24.
export function mesesCumplidos(desde, hasta) {
  if (!desde || !hasta || hasta < desde) return null;
  const f = new Date(hasta + 'T00:00:00Z');
  f.setUTCDate(f.getUTCDate() + 1);
  const siguiente = f.toISOString().slice(0, 10);
  let n = 0;
  while (addMonths(desde, n + 1) <= siguiente) n++;
  return n;
}
export function textoDuracion(meses) {
  if (meses == null) return 'sin dato';
  if (!meses) return 'menos de un mes';
  const anios = Math.floor(meses / 12), resto = meses % 12;
  return [anios && `${anios} ${anios === 1 ? 'año' : 'años'}`, resto && `${resto} ${resto === 1 ? 'mes' : 'meses'}`].filter(Boolean).join(' y ');
}

// La fecha del cobro que completó el mes; null si a alguno le falta la fecha.
function diaQueSeCompleto(p) {
  if (!p.cobros?.length) return p.fechaPago || null;
  if (p.cobros.some((x) => !x.fecha)) return null;
  const total = centavos(pagoTotal(p));
  let suma = 0;
  return p.cobros.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).find((x) => (suma += centavos(x.monto)) >= total)?.fecha || null;
}

function puntualidad(pagados) {
  const r = { aTermino: 0, conAtraso: 0, promedioAtraso: null, sinDato: 0 };
  let dias = 0;
  pagados.forEach((p) => {
    const dia = diaQueSeCompleto(p);
    if (!dia || !p.vencimiento) r.sinDato++;
    else if (dia <= p.vencimiento) r.aTermino++;
    else { r.conAtraso++; dias += diasDesde(p.vencimiento, dia); }
  });
  if (r.conAtraso) r.promedioAtraso = Math.round(dias / r.conAtraso);
  return r;
}

// Lo que pagó cada uno (propietario o inquilino) de una lista de { monto, moneda, delInquilino }.
const porQuien = (lista) => {
  const de = (l) => ({ cantidad: l.length, ...totalGastos(l) });
  return { propietario: de(lista.filter((x) => !x.delInquilino)), inquilino: de(lista.filter((x) => x.delInquilino)) };
};

// `pagos`, `gastos`, `arreglos` y `boletas`: los de ese contrato, leídos del servidor.
export function historialAlquiler(c, { pagos, gastos, arreglos, boletas, firmas = [] }, hoy) {
  const suyos = (lista) => lista.filter((x) => x.contractId === c.id);
  const moneda = c.moneda || 'ARS';
  const fuentes = { gastos: suyos(gastos), arreglos: suyos(arreglos) };
  const cobros = suyos(pagos).map((p) => conCargos(p, fuentes)).filter((p) => p.pagado > 0);
  const pagados = cobros.filter((p) => p.estado === 'Pagado');
  const gastosVivos = fuentes.gastos.filter((g) => !g.anulado).map((g) => ({ fecha: g.fecha, monto: g.monto, moneda: g.moneda, delInquilino: g.aCargo === 'inquilino' }));
  const arreglosPagados = fuentes.arreglos.filter((a) => pagadoAlTecnico(a) && !a.anulado)
    .map((a) => ({ fecha: fechaDePago(a), monto: a.costo, moneda: a.moneda, delInquilino: a.pagaQuien === 'inquilino' }));

  // ---------- período ----------
  const finalizado = c.finalizadoEl || null;
  const mesInicio = mesDe(c.inicio) || null;
  const ultimoMes = [mesDe(finalizado || c.fin || hoy), mesDe(hoy)].sort()[0];
  const historial = c.historial || [];

  // ---------- desde cuándo hay datos ----------
  const controlDesde = deudaDesde(c, hoy);
  const primerDato = menor([controlDesde <= ultimoMes ? controlDesde : null, ...cobros.map((p) => p.periodo), ...[...gastosVivos, ...arreglosPagados].map((x) => mesDe(x.fecha))]);
  const meses = mesesEntre(primerDato, ultimoMes);

  // ---------- deuda: la de Deudores. Lo que sacó "Corregir deuda" se cuenta aparte ----------
  const deudaDe = (contrato) => deudas([contrato], suyos(pagos), hoy, fuentes)[0] || null;
  const deuda = deudaDe(c);
  const debidos = new Set((deuda?.items || []).map((x) => x.periodo));
  const cerrados = c.deudaCerrada ? (deudaDe({ ...c, deudaCerrada: null })?.items || []).filter((x) => !debidos.has(x.periodo)) : [];
  const conSaldoOCobro = new Set([...debidos, ...cerrados.map((x) => x.periodo), ...cobros.map((p) => p.periodo)]);

  // ---------- alquiler ----------
  const mesDeCarga = c.creadoEn ? mesArgentina(c.creadoEn) : null;
  const { pendientes, historial: cerradas } = boletasDeContrato(boletas, c.id);
  const boletasPagadas = cerradas.filter((b) => estadoBoleta(b) === 'pagada');

  // ---------- por año: lo cobrado, por el mes del alquiler; gastos y arreglos, por la fecha en que se pagaron ----------
  const anioDe = (x) => String(x || '').slice(0, 4) || 'Sin fecha';
  const anios = [...new Set([...meses, ...cobros.map((p) => p.periodo), ...[...gastosVivos, ...arreglosPagados].map((x) => x.fecha)].map(anioDe))].sort().reverse();

  return {
    moneda,
    primerDato,
    // hay meses del contrato anteriores al primer dato: no se cuentan como impagos ni aparecen en la tabla
    faltaElComienzo: !!mesInicio && !!primerDato && mesInicio < primerDato,
    periodo: {
      inicio: c.inicio || null, finPactado: c.fin || null, finalizado, meses: mesesCumplidos(c.inicio, finalizado),
      antesDelFin: finalizado && c.fin ? finalizado < c.fin : null, renovaciones: historial.filter((h) => h.renovacion).length,
    },
    alquiler: {
      // si el contrato se cargó después de empezado, lo primero que se conoce es lo que se cargó ese día
      primero: alquilerDelPeriodo(c, mesInicio || '') ?? null, primeroSeguro: !!mesDeCarga && !!mesInicio && mesDeCarga <= mesInicio, mesDeCarga,
      ultimo: alquilerDelPeriodo(c, ultimoMes) ?? null, aumentos: historial.filter((h) => !h.renovacion && mesDe(h.fecha) <= ultimoMes).length,
    },
    pagos: {
      pagados: pagados.length, ...puntualidad(pagados),
      // sin la fecha en que se finalizó no se sabe hasta cuándo debía (el mismo criterio que Deudores)
      sinPagar: finalizado ? debidos.size : null, aMedioPagar: (deuda?.items || []).filter((x) => x.parcial).length,
      cerrados: cerrados.length, sinRegistro: meses.filter((m) => !conSaldoOCobro.has(m)).length,
    },
    cierre: {
      deuda: deuda && { meses: deuda.items.length, saldo: deuda.saldo, moneda: deuda.moneda }, deudaSegura: !!finalizado,
      corregida: c.deudaCerrada ? { motivo: textoMotivoCierre(c.deudaCerrada), fecha: diaArgentina(c.deudaCerrada.en), hasta: c.deudaCerrada.hasta } : null,
      boletasPendientes: { cantidad: pendientes.length, texto: totalesBoletas(pendientes).texto },
      boletasPagadas: { cantidad: boletasPagadas.length, ...totalGastos(boletasPagadas) },
      deposito: c.deposito || null,
      firmas: firmasVigentes(c.id, firmas).map((f) => ({ fecha: f.fecha, deposito: totalConcepto(f, 'deposito'), honorarios: totalConcepto(f, 'honorarios') })),
    },
    anios: anios.map((anio) => {
      const delAnio = (x) => anioDe(x.periodo || x.fecha) === anio;
      return {
        anio, meses: pagados.filter(delAnio).length,
        cobrado: totalGastos(cobros.filter(delAnio).map((p) => ({ monto: p.pagado, moneda: p.moneda || moneda }))),
        gastos: porQuien(gastosVivos.filter(delAnio)), arreglos: porQuien(arreglosPagados.filter(delAnio)),
      };
    }),
    obs: String(c.obs || '').trim(),
  };
}
