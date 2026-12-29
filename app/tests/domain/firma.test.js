import { describe, expect, test } from 'vitest';
import { cobrosDelMes, deudas, motivoNoCambiarMoneda } from '../../src/domain/consultas.js';
import { hojasCopia } from '../../src/domain/copia.js';
import {
  armarAnularFirma, armarFirma, depositoCobrado, estadoFirma, firmasPendientes, importeDeMeses, importeEnLetras, importesAlFirmar, mesesDeImporte, movimientosDeFirma, movimientosDeposito, pagosDeFirmas, pisoFirma, renglonesRecibo, seCobraFirma, totalFirma,
} from '../../src/domain/firma.js';
import { cobradoPorMes, honorariosDelMes } from '../../src/domain/inicio.js';
import { armarLiquidacion, detalleLiquidacion, resumenTotal } from '../../src/domain/liquidaciones.js';
import { buscarOperacion, operacionesPorMovimiento } from '../../src/domain/operacion.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';
import { resumenLiquidacion } from '../../src/domain/resumen-liquidacion.js';
import { filasMovimientos } from '../../src/domain/resumen.js';
import { rutaMovimiento } from '../../src/domain/rutas.js';

const HOY = '2026-12-29';
const admin = { uid: 'g', rol: 'admin', activo: true };
const contrato = (x = {}) => ({
  id: 'c1', numero: '900', propertyId: 'casa', ownerId: 'ana', tenantId: 'juan', estado: 'Activo', inicio: '2026-12-01', fin: '2028-11-30', moneda: 'ARS', alquilerActual: 400000,
  honorarios: { tipo: 'porcentaje', valor: 5 }, deudaDesde: '2026-12', primerMesFirma: '2026-12', deposito: 400000, honorariosFirma: 600000, ...x,
});
const propiedad = { id: 'casa', direccion: 'Calle Falsa 1', ownerId: 'ana' };
const personas = [{ id: 'ana', nombre: 'Ana', apellido: 'Dueña' }, { id: 'juan', nombre: 'Juan', apellido: 'Prueba' }];
const cuentas = [
  { id: 'caja', nombre: 'Caja', tipo: 'efectivo', efectivo: true, moneda: 'ARS', soloAdmin: false, activa: true },
  { id: 'banco', nombre: 'Banco', tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true },
  { id: 'grande', nombre: 'Grande', tipo: 'efectivo', efectivo: true, moneda: 'ARS', soloAdmin: true, activa: true },
  { id: 'usd', nombre: 'Dólares', tipo: 'efectivo', efectivo: true, moneda: 'USD', soloAdmin: false, activa: true },
];
const enCaja = (mes, deposito, honorarios) => ({ cuentaId: 'caja', medio: 'Efectivo', mes, deposito, honorarios });
const enBanco = (mes, deposito, honorarios, operacion = 'OP1234') => ({ cuentaId: 'banco', medio: 'Transferencia', operacion, mes, deposito, honorarios });

// una base chica en memoria: cobra y anula como lo hace la app
function base(c = contrato(), { pagos = [], cargos } = {}) {
  const b = { contratos: [c], pagos, firmas: [], movimientos: [], cargos };
  b.estado = () => estadoFirma(c, { pagos: b.pagos, cargos, firmas: b.firmas, hoy: HOY });
  b.armar = (partes, extra = {}) => armarFirma({
    contrato: c, propiedad, propietario: personas[0], firmas: b.firmas, pagos: b.pagos, cargos, cuentas, partes, fecha: HOY, fechaArranque: '2026-12-01', hoy: HOY, uid: 'g',
    previos: b.movimientos, ...extra,
  });
  b.cobrar = (partes, extra) => {
    const r = b.armar(partes, extra);
    b.firmas = [...b.firmas, { id: r.id, ...r.firma }];
    b.movimientos = [...b.movimientos, ...r.movimientos.map((m) => ({ id: m.id, ...m.data }))];
    if (r.pago) b.pagos = [...b.pagos.filter((p) => p.id !== r.pagoId), { id: r.pagoId, ...r.pago }];
    return r;
  };
  b.anular = (id) => {
    const f = b.firmas.find((x) => x.id === id);
    const r = armarAnularFirma(f, b.pagos.find((p) => p.periodo === f.periodo));
    b.firmas = b.firmas.map((x) => (x === f ? { ...f, anulado: { por: 'g' } } : x));
    b.movimientos = b.movimientos.map((m) => (r.movimientos.includes(m.id) ? { ...m, anulado: { por: 'g' } } : m));
    if (r.pagoId) b.pagos = b.pagos.map((p) => (p.id === r.pagoId ? { ...p, ...r.pago } : p));
    return r;
  };
  b.liquidar = (liquidaciones = []) => armarLiquidacion({ ownerId: 'ana', movimientos: b.movimientos, contratos: b.contratos, liquidaciones, cuentas, pagos: b.pagos, usuario: admin, fecha: HOY });
  return b;
}
const sumaTitular = (movs, titular) => movs.flatMap((m) => m.data.reparto).filter((r) => r.titular === titular).reduce((s, r) => s + Math.round(r.monto * 100), 0) / 100;

describe('el ejemplo de Mariano: alquiler 400.000, 5%, 3 meses y medio', () => {
  const b = base();
  const r = b.cobrar([enCaja(400000, 400000, 600000)]);
  test('1.400.000 = 780.000 al propietario + 620.000 a honorarios', () => {
    expect(totalFirma(b.firmas[0])).toBe(1400000);
    expect(r.reparto).toEqual({ propietario: 780000, honorarios: 620000, sinAsignar: 0, adelantos: 0, otros: 0 });
    expect(r.movimientos.map((m) => [m.id, m.data.origen.tipo, m.data.monto, m.data.reparto])).toEqual([
      ['fir-c1_1-0-m', 'cobro', 400000, [{ titular: 'prop:ana', monto: 380000 }, { titular: 'honorarios', monto: 20000 }]],
      ['fir-c1_1-0-d', 'deposito', 400000, [{ titular: 'prop:ana', monto: 400000 }]],
      ['fir-c1_1-0-h', 'honorariosFirma', 600000, [{ titular: 'honorarios', monto: 600000 }]],
    ]);
  });
  test('el mes queda pagado en Cobranzas y no es deuda', () => {
    expect(cobrosDelMes(b.contratos, b.pagos, '2026-12', HOY)[0]).toMatchObject({ estado: 'Pagado', pagado: 400000, medio: 'Efectivo' });
    expect(deudas(b.contratos, b.pagos, HOY)).toEqual([]);
    expect(b.estado().falta).toEqual({ mes: 0, deposito: 0, honorarios: 0 });
    expect(seCobraFirma(b.contratos[0], b.estado())).toBe(false);
  });
  test('la liquidación: el depósito aparte, los honorarios de la firma no están, y no queda saldo anterior', () => {
    const { liquidacion } = b.liquidar();
    expect(liquidacion.movimientos).toEqual(['fir-c1_1-0-m', 'fir-c1_1-0-d']);
    expect(liquidacion.totales.ARS).toEqual({ cobrado: 400000, honorarios: 20000, gastos: 0, arreglos: 0, depositos: 400000, alquileres: 400000, expensas: 0, reintegros: 0, saldoAnterior: 0, neto: 780000 });
    expect(liquidacion.totales.USD).not.toHaveProperty('depositos');
    expect(saldoPropietario('ana', b.movimientos).ARS).toBe(780000);
    expect(resumenTotal(liquidacion, 'ARS')).toEqual([['Alquileres cobrados', '$ 400.000'], ['Depósito', '$ 400.000'], ['Honorarios', '$ -20.000'], ['Neto a favor del propietario', '$ 780.000']]);
    const [g] = detalleLiquidacion(liquidacion, { movimientos: b.movimientos, contratos: b.contratos, propiedades: [propiedad], personas });
    expect(g.propiedades[0]).toMatchObject({ cobros: [{ monto: 400000 }], honorarios: 20000, arreglos: [], depositos: [{ concepto: 'Depósito – Juan Prueba', monto: 400000, fecha: HOY }] });
  });
  test('el resumen que mira el administrador cuenta un alquiler y nombra el depósito', () => {
    const l = { id: '1', ...b.liquidar().liquidacion };
    const s = resumenLiquidacion(l, { movimientos: b.movimientos, liquidaciones: [l], pagos: b.pagos, cargos: {}, adelantos: [], contratos: b.contratos, personas, propiedades: [propiedad] }, { hoy: HOY });
    expect(s).toMatchObject({ textoCorto: 'Se le paga el alquiler, ya cobrado', pagados: 1, total: 1 });
    expect(s.alquileres[0].importes).toEqual([{ moneda: 'ARS', monto: 400000 }]);
    expect(s.conceptos).toEqual([{ etiqueta: 'Depósito', monto: 400000, moneda: 'ARS' }, { etiqueta: 'Honorarios', monto: -20000, moneda: 'ARS' }]);
  });
  test('honorarios del mes los suma; cobrado por mes, no', () => {
    expect(honorariosDelMes(b.movimientos, '2026-12')).toEqual({ ARS: 620000, USD: 0 });
    const meses = JSON.stringify(cobradoPorMes(b.pagos, HOY, 6, b.contratos));
    expect(meses).toContain('400000');
    expect(meses).not.toContain('1400000');
  });
  test('se ve bien donde se listan movimientos', () => {
    const filas = filasMovimientos({ cuentas, movimientos: b.movimientos, personas, periodo: '2026-12' });
    expect(filas.map((f) => [f.tipo, f.origen])).toEqual([
      ['Entrada', 'Depósito – Calle Falsa 1 – Ana Dueña'], ['Entrada', 'Honorarios de la firma – Calle Falsa 1 – Ana Dueña'], ['Entrada', 'Alquiler diciembre 2026 – Calle Falsa 1 – Ana Dueña'],
    ]);
    expect(rutaMovimiento({ propiedades: [propiedad] }, b.movimientos[1], admin)).toEqual({ ruta: '/propiedades/casa?tab=contrato&c=c1' });
    const hojas = hojasCopia({ personas, propiedades: [propiedad], contratos: b.contratos, pagos: b.pagos, serviciosPagados: [], arreglos: [], cuentas, movimientos: b.movimientos, cobrosFirma: b.firmas, liquidaciones: [{ id: '1', ...b.liquidar().liquidacion }] });
    expect(hojas.find((h) => h.sheet === 'Cobros de firma').data[1]).toEqual(['29/12/2026', '900', 'Calle Falsa 1', 'Prueba, Juan', 'Pesos', '2026-12', 400000, 400000, 600000, 1400000, 'Caja', '', '']);
    const liq = hojas.find((h) => h.sheet === 'Liquidaciones').data;
    expect(liq[1][liq[0].indexOf('Depósitos')]).toBe(400000);
  });
  test('recibo: un renglón por concepto, sin el descuento al propietario', () => {
    expect(renglonesRecibo(b.firmas[0]).map((x) => [x.texto, x.monto])).toEqual([['Alquiler de diciembre 2026', 400000], ['Depósito', 400000], ['Honorarios de la firma', 600000]]);
    expect(importeEnLetras(1400000)).toBe('Un millón cuatrocientos mil');
    expect(importeEnLetras(1400.05)).toBe('Mil cuatrocientos con 05/100');
  });
});

describe('qué falta', () => {
  test('sin depósito, sin honorarios de la firma o sin primer mes', () => {
    expect(base(contrato({ deposito: null })).estado().falta).toEqual({ mes: 400000, deposito: 0, honorarios: 600000 });
    expect(base(contrato({ honorariosFirma: 0 })).estado().falta).toEqual({ mes: 400000, deposito: 400000, honorarios: 0 });
    const e = base(contrato({ primerMesFirma: 'ninguno' })).estado();
    expect(e).toMatchObject({ periodo: null, cobroMes: null, falta: { mes: 0, deposito: 400000, honorarios: 600000 } });
    const nada = contrato({ primerMesFirma: 'ninguno', deposito: null, honorariosFirma: 0 });
    expect(seCobraFirma(nada, base(nada).estado())).toBe(false);
  });
  test('el mes trae expensas y servicios, y si es el próximo también vale', () => {
    expect(base(contrato({ expensas: { aplica: true, monto: 50000 }, serviciosMes: 1000 })).estado().falta.mes).toBe(451000);
    expect(base(contrato({ inicio: '2027-01-01', primerMesFirma: '2027-01' })).estado()).toMatchObject({ periodo: '2027-01', falta: { mes: 400000 } });
  });
  test('si el primer mes ya se cobró en Cobranzas, no se vuelve a cobrar', () => {
    const pago = { id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', importe: 400000, moneda: 'ARS', pagado: 400000, cobros: [{ fecha: '2026-12-05', monto: 400000, movimientoId: 'x' }] };
    const b = base(contrato(), { pagos: [pago] });
    expect(b.estado()).toMatchObject({ cobroMes: { estado: 'Pagado' }, falta: { mes: 0, deposito: 400000 } });
    expect(() => b.armar([enCaja(1, 0, 0)])).toThrow('de más');
  });
  test('un contrato de antes: el depósito es solo un dato hasta que alguien lo cobra', () => {
    const viejo = contrato({ honorariosFirma: undefined, primerMesFirma: undefined, inicio: '2025-01-01', deudaDesde: '2026-12' });
    const b = base(viejo);
    expect(b.estado()).toMatchObject({ enCurso: false, periodo: null });
    expect(firmasPendientes([viejo], { pagos: [], firmas: [], hoy: HOY })).toEqual([]);
    expect(seCobraFirma(viejo, b.estado())).toBe(true);
    // se cobra una parte: desde ahí se sabe lo pactado y el resto queda pendiente
    b.cobrar([enCaja(0, 100000, 0)], { pactado: { honorarios: 300000 } });
    expect(b.firmas[0].pactado).toEqual({ deposito: 400000, honorarios: 300000 });
    expect(b.estado()).toMatchObject({ enCurso: true, falta: { mes: 0, deposito: 300000, honorarios: 300000 } });
    expect(firmasPendientes([viejo], { pagos: [], firmas: b.firmas, hoy: HOY })).toHaveLength(1);
    expect(() => b.armar([enCaja(0, 300000.01, 0)])).toThrow('de más');
    b.anular('c1_1');
    expect(b.estado().enCurso).toBe(false);
  });
  test.each([['cargado en el contrato', 400000], ['escrito al cobrar', undefined]])('en uno de antes, anular el primer cobro con otro vigente no deja cobrar de más (depósito %s)', (_, deposito) => {
    const b = base(contrato({ honorariosFirma: undefined, deposito }));
    b.cobrar([enCaja(0, 100000, 0)], { pactado: { deposito: 400000, honorarios: 300000 } });
    b.cobrar([enCaja(0, 300000, 0)]);
    b.anular('c1_1');
    expect(b.estado()).toMatchObject({ enCurso: true, pactado: { deposito: 400000, honorarios: 300000 }, falta: { deposito: 100000, honorarios: 300000 } });
    expect(() => b.armar([enCaja(0, 100000.01, 0)])).toThrow('de más');
    b.cobrar([enCaja(0, 100000, 0)]);
    expect(b.estado().falta.deposito).toBe(0);
  });
  test('en uno de antes no se cobra más que lo que se dice pactado, ni se sube solo', () => {
    const b = base(contrato({ honorariosFirma: undefined }));
    expect(() => b.armar([enCaja(0, 0, 5)], { pactado: { honorarios: 0 } })).toThrow('Honorarios de la firma: estás cobrando $ 5 de más');
  });
  test('si el depósito se corrige después: la diferencia queda pendiente y nunca es negativa', () => {
    const b = base();
    b.cobrar([enCaja(0, 400000, 0)]);
    const con = (deposito) => estadoFirma(contrato({ deposito }), { pagos: [], firmas: b.firmas, hoy: HOY }).falta.deposito;
    expect(con(500000)).toBe(100000);
    expect(con(300000)).toBe(0);
  });
  test('finalizado: no se ofrece ni figura', () => {
    const c = contrato({ estado: 'Finalizado' });
    expect(seCobraFirma(c, base(c).estado())).toBe(false);
    expect(firmasPendientes([c], { pagos: [], firmas: [], hoy: HOY })).toEqual([]);
    expect(() => base(c).armar([enCaja(0, 1, 0)])).toThrow('activo');
  });
});

describe('dos cuentas y más de una vez', () => {
  test('efectivo y banco: el total de cada concepto cierra', () => {
    const b = base();
    const r = b.cobrar([enCaja(100000, 0, 600000), enBanco(300000, 400000, 0)]);
    expect(r.movimientos.map((m) => m.id)).toEqual(['fir-c1_1-0-m', 'fir-c1_1-0-h', 'fir-c1_1-1-m', 'fir-c1_1-1-d']);
    expect(r.reparto).toMatchObject({ propietario: 780000, honorarios: 620000 });
    expect(b.pagos[0]).toMatchObject({ estado: 'Pagado', pagado: 400000 });
    expect(b.pagos[0].cobros.map((x) => [x.monto, x.cuentaId, x.operacion, x.firma])).toEqual([[100000, 'caja', undefined, 'c1_1'], [300000, 'banco', 'OP1234', 'c1_1']]);
  });
  test('honorarios mensuales fijos: se descuentan una sola vez, en dos cuentas y en dos cobros', () => {
    const b = base(contrato({ honorarios: { tipo: 'fijo', valor: 30000 } }));
    b.cobrar([enCaja(10000, 0, 0), enBanco(90000, 0, 0)]);
    b.cobrar([enCaja(300000, 0, 0)]);
    expect(sumaTitular(b.movimientos.map((data) => ({ data })), 'honorarios')).toBe(30000);
    expect(b.pagos[0].estado).toBe('Pagado');
  });
  test('un mes ya adelantado: vuelve a la inmobiliaria una sola vez aunque entre en dos cuentas', () => {
    const r = base().armar([enCaja(200000, 0, 0), enBanco(200000, 0, 0)], { porRecuperar: 380000 });
    expect(r.reparto).toMatchObject({ propietario: 0, honorarios: 20000, adelantos: 380000 });
    expect(r.pago.cobros.map((x) => x.adelanto)).toEqual([190000, 190000]);
    expect(base().armar([enCaja(200000, 0, 0), enBanco(200000, 0, 0)], { porRecuperar: 250000 }).reparto).toMatchObject({ propietario: 130000, adelantos: 250000 });
  });
  test('con un cargo al inquilino: vuelve entero a quien lo puso y sin honorarios', () => {
    const cargos = { gastos: [{ id: 'g1', contractId: 'c1', periodoCargo: '2026-12', aCargo: 'inquilino', tipo: 'Luz', monto: 10000, ownerId: 'beto' }] };
    const b = base(contrato(), { cargos });
    expect(b.estado().falta.mes).toBe(410000);
    const r = b.cobrar([enCaja(205000, 0, 0), enBanco(205000, 0, 0)]);
    expect(r.reparto).toMatchObject({ propietario: 380000, honorarios: 20000, otros: 10000 });
    expect(b.pagos[0].estado).toBe('Pagado');
  });
  test('en más de una vez: numera seguido y no deja pasarse', () => {
    const b = base();
    b.cobrar([enCaja(150000, 0, 0)]);
    expect(b.pagos[0].estado).toBe('Parcial');
    expect(b.estado().falta).toEqual({ mes: 250000, deposito: 400000, honorarios: 600000 });
    expect(() => b.armar([enCaja(250000.01, 0, 0)])).toThrow('estás cobrando $ 0,01 de más');
    expect(b.cobrar([enCaja(250000, 400000, 600000)]).id).toBe('c1_2');
    expect(() => b.armar([enCaja(0, 1, 0)])).toThrow('de más');
  });
  test('centavos: cada parte cierra exacta', () => {
    const b = base(contrato({ deposito: 400000.55, honorariosFirma: 600000.35 }));
    const r = b.cobrar([enCaja(133333.33, 0.55, 0.01), enBanco(266666.67, 400000, 600000.34)]);
    r.movimientos.forEach((m) => expect(sumaTitular([m], 'prop:ana') + sumaTitular([m], 'honorarios')).toBeCloseTo(m.data.monto, 5));
    expect(totalFirma(b.firmas[0])).toBe(1400000.9);
    expect(b.estado().falta).toEqual({ mes: 0, deposito: 0, honorarios: 0 });
    expect(() => base().armar([enCaja(0, 1.005, 0)])).toThrow('dos decimales');
  });
  test('en dólares, todo en su moneda', () => {
    const b = base(contrato({ moneda: 'USD', alquilerActual: 500, deposito: 500, honorariosFirma: 750 }));
    const r = b.cobrar([{ cuentaId: 'usd', medio: 'Efectivo', mes: 500, deposito: 500, honorarios: 750 }]);
    expect(r.movimientos.every((m) => m.data.moneda === 'USD')).toBe(true);
    expect(b.liquidar().liquidacion.totales).toMatchObject({ USD: { cobrado: 500, honorarios: 25, depositos: 500, neto: 975 }, ARS: { neto: 0 } });
    expect(() => b.armar([enCaja(0, 1, 0)])).toThrow('Esa cuenta no sirve');
  });
  test('sin propietario, el mes y el depósito quedan sin asignar', () => {
    expect(base(contrato({ ownerId: null })).armar([enCaja(400000, 400000, 600000)]).reparto).toMatchObject({ propietario: 0, sinAsignar: 800000, honorarios: 600000 });
  });
});

describe('lo que no se puede guardar', () => {
  const no = (partes, texto, extra) => expect(() => base().armar(partes, extra)).toThrow(texto);
  test('importes, cuentas, fechas y comprobantes', () => {
    no([enCaja(0, 0, 0)], 'Ingresá el importe');
    no([enCaja(1, 0, 0), enBanco(0, 0, 0)], 'cada cuenta');
    no([enCaja(-1, 5, 0)], 'negativos');
    no([{ ...enCaja(1, 0, 0), cuentaId: 'grande' }], 'no sirve');
    no([{ ...enCaja(1, 0, 0), cuentaId: 'banco' }], 'no sirve');
    no([{ ...enCaja(1, 0, 0), cuentaId: '' }], 'Elegí la cuenta');
    no([enBanco(1, 0, 0, '')], 'Cargá el N° de operación');
    no([enBanco(1, 0, 0), enBanco(1, 0, 0)], 'mismo N° de operación');
    no([enCaja(1, 0, 0)], 'posterior a hoy', { fecha: '2026-12-30' });
    no([enCaja(1, 0, 0)], 'arranque de la caja', { fecha: '2026-11-30' });
    no([enCaja(1, 0, 0)], 'arranque de la caja', { fechaArranque: null });
  });
  test('hasta 12 pagos por mes', () => {
    const cobros = Array.from({ length: 11 }, (_, i) => ({ fecha: HOY, monto: 1, movimientoId: 'x' + i }));
    const b = base(contrato(), { pagos: [{ id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', importe: 400000, moneda: 'ARS', pagado: 11, cobros }] });
    expect(() => b.armar([enCaja(1, 0, 0), enBanco(1, 0, 0)])).toThrow('el máximo es 12');
    expect(b.armar([enCaja(1, 0, 0)]).pago.cobros).toHaveLength(12);
  });
});

describe('anular', () => {
  test('deshace todo junto: caja, mes y lo pendiente de liquidar', () => {
    const b = base();
    b.cobrar([enCaja(100000, 0, 600000), enBanco(300000, 400000, 0)]);
    const r = b.anular('c1_1');
    expect(r.movimientos).toHaveLength(4);
    expect(b.pagos[0]).toMatchObject({ estado: 'Pendiente', pagado: 0, cobros: [], fechaPago: null });
    expect(saldoPropietario('ana', b.movimientos).ARS).toBe(0);
    expect(b.estado().falta).toEqual({ mes: 400000, deposito: 400000, honorarios: 600000 });
    expect(b.cobrar([enCaja(400000, 0, 0)]).id).toBe('c1_2');
    expect(() => armarAnularFirma(b.firmas[0], b.pagos[0])).toThrow('ya estaba anulado');
  });
  test('ya liquidado: queda a favor de la inmobiliaria en la próxima, como un alquiler', () => {
    const b = base();
    b.cobrar([enCaja(400000, 400000, 600000)]);
    const l = { id: '1', ...b.liquidar().liquidacion, estado: 'Pagada', pagos: [{ moneda: 'ARS', monto: 780000 }] };
    b.anular('c1_1');
    expect(b.liquidar([l]).liquidacion.totales.ARS).toMatchObject({ saldoAnterior: -780000, neto: -780000 });
  });
  test('los cobros anteriores del mes quedan; con uno posterior, primero hay que deshacer ese', () => {
    const cobro = { fecha: '2026-12-05', monto: 100000, medio: 'Efectivo', movimientoId: 'x' };
    const b = base(contrato(), { pagos: [{ id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', importe: 400000, moneda: 'ARS', pagado: 100000, cobros: [cobro] }] });
    b.cobrar([enCaja(100000, 0, 0)]);
    expect(pisoFirma(b.pagos[0].cobros)).toBe(2);
    const despues = { ...b.pagos[0], cobros: [...b.pagos[0].cobros, { ...cobro, movimientoId: 'y' }] };
    expect(pisoFirma(despues.cobros)).toBe(2);
    expect(() => armarAnularFirma(b.firmas[0], despues)).toThrow('Después se registró otro pago de diciembre 2026');
    b.anular('c1_1');
    expect(b.pagos[0]).toMatchObject({ estado: 'Parcial', pagado: 100000, fechaPago: '2026-12-05', cobros: [cobro] });
    expect(pisoFirma(b.pagos[0].cobros)).toBe(0);
  });
});

describe('lo demás', () => {
  test('en meses o en importe', () => {
    expect(importeDeMeses(1.5, 400000)).toBe(600000);
    expect(importeDeMeses(1.5, null)).toBe(0);
    expect(mesesDeImporte(600000, 400000)).toBe(1.5);
    expect(mesesDeImporte(100000, 300000)).toBe(0.33);
  });
  test('lo que se paga al firmar una entrada', () => {
    const c = { inicio: '2026-12-01', fin: '2028-11-30', moneda: 'ARS', alquiler: 400000, expensas: { aplica: true, monto: 10000 }, primerMesFirma: '2026-12', deposito: 400000, honorariosFirma: 600000 };
    expect(importesAlFirmar(c)).toEqual({ mes: 410000, deposito: 400000, honorarios: 600000, total: 1410000 });
    expect(importesAlFirmar({ ...c, primerMesFirma: 'ninguno', deposito: null, honorariosFirma: undefined }).total).toBe(0);
  });
  test('el recibo dice qué quedó a cuenta', () => {
    const b = base();
    b.cobrar([enCaja(100000, 400000, 200000)]);
    b.cobrar([enCaja(300000, 0, 400000)]);
    const cuenta = (i) => renglonesRecibo(b.firmas[i], { firmas: b.firmas, pactado: b.estado().pactado, pago: b.estado().cobroMes }).map((x) => x.cuenta);
    expect(cuenta(0)).toEqual([true, false, true]);
    expect(cuenta(1)).toEqual([false, false]);
  });
  test('liquidación con el depósito solo', () => {
    const b = base();
    b.cobrar([enCaja(0, 400000, 600000)]);
    const { liquidacion } = b.liquidar();
    expect(liquidacion.totales.ARS).toMatchObject({ cobrado: 0, arreglos: 0, depositos: 400000, saldoAnterior: 0, neto: 400000 });
    const l = { id: '1', ...liquidacion };
    expect(resumenLiquidacion(l, { movimientos: b.movimientos, liquidaciones: [l], pagos: [], cargos: {}, adelantos: [], contratos: b.contratos, personas, propiedades: [propiedad] }, { hoy: HOY }).textoCorto).toContain('Sin alquileres: solo depósito');
  });
  test('el comprobante repetido y el Excel encuentran los de la firma', () => {
    const b = base();
    b.cobrar([enBanco(0, 400000, 600000, 'OP777')]);
    const pagos = pagosDeFirmas(b.firmas);
    expect(buscarOperacion(pagos, 'OP777')).toMatchObject({ contractId: 'c1', firma: 'c1_1' });
    expect(operacionesPorMovimiento(pagos)).toEqual({ 'fir-c1_1-0-d': 'OP777', 'fir-c1_1-0-h': 'OP777' });
    b.anular('c1_1');
    expect(pagosDeFirmas(b.firmas)).toEqual([]);
  });
  test('quién tiene el depósito al terminar', () => {
    const b = base();
    expect(movimientosDeposito('c1', [])).toEqual([]);
    b.cobrar([enCaja(0, 150000, 0), enBanco(0, 250000, 0)]);
    expect(depositoCobrado(movimientosDeposito('c1', b.firmas), () => true)).toEqual({ monto: 400000, pasado: 400000 });
    expect(depositoCobrado(movimientosDeposito('c1', b.firmas), (id) => id === 'fir-c1_1-0-d')).toEqual({ monto: 400000, pasado: 150000 });
    expect(movimientosDeFirma(b.firmas[0])).toHaveLength(2);
  });
  test('con la firma cobrada no se cambia la moneda', () => {
    const b = base();
    b.cobrar([enCaja(0, 400000, 0)]);
    expect(motivoNoCambiarMoneda(contrato(), 'USD', { firmas: b.firmas })).toContain('cobros');
    b.anular('c1_1');
    expect(motivoNoCambiarMoneda(contrato(), 'USD', { firmas: b.firmas })).toBe(null);
  });
});
