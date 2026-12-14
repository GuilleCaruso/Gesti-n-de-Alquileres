import { describe, expect, test } from 'vitest';
import { avisosSinPagar, textoEstado } from '../../src/domain/liquidaciones.js';
import { aLiquidar, faltaPagar, liquidadosDelMes } from '../../src/domain/propietarios-pestanas.js';

const liq = (numero, ownerId, extra = {}) => ({
  id: String(numero), numero, ownerId, fecha: '2026-12-05', estado: 'Emitida', movimientos: [], pagos: [],
  totales: { ARS: { neto: 100000, aPagar: 100000 }, USD: { neto: 0, aPagar: 0 } }, ...extra,
});
const enCero = { totales: { ARS: { neto: 400, aPagar: 0, redondeo: -400 }, USD: { neto: 0 } } };
const enContra = { totales: { ARS: { neto: -5000, aPagar: -5000 }, USD: { neto: 0 } } };
const parcial = { estado: 'Pagada parcial', pagos: [{ moneda: 'ARS', monto: 60000 }] };
const anulada = { estado: 'Anulada', anulada: { motivo: 'x' } };

describe('estado en pantalla', () => {
  const texto = (l, todas = [l]) => textoEstado(l, todas);
  test('emitida con algo para pagar: pendiente de pago; sin nada que pagar, solo emitida', () => {
    expect(texto(liq(1, 'ana'))).toBe('Emitida, pendiente de pago');
    expect(texto(liq(1, 'ana', enCero))).toBe('Emitida');
    expect(texto(liq(1, 'ana', enContra))).toBe('Emitida');
  });
  test('las demás como siempre', () => {
    const vieja = liq(1, 'ana');
    expect(texto(vieja, [vieja, liq(2, 'ana')])).toBe('Incluida en la N° 0002');
    expect(texto(liq(1, 'ana', parcial))).toBe('Pagada parcial');
    expect(texto(liq(1, 'ana', { estado: 'Pagada' }))).toBe('Pagada');
    expect(texto(liq(1, 'ana', anulada))).toBe('Anulada');
  });
});

describe('avisos de liquidaciones sin pagar', () => {
  test('la última vigente con algo pendiente, también si está pagada en parte', () => {
    const lista = [
      liq(1, 'ana'), liq(2, 'ana'), liq(3, 'beto', parcial), liq(4, 'caro', enCero), liq(5, 'dani', { estado: 'Pagada' }),
      liq(6, 'eva', anulada), liq(7, 'fede', enContra),
    ];
    expect(avisosSinPagar(lista).map((a) => [a.liquidacion.numero, a.parcial, a.falta])).toEqual([
      [2, false, { ARS: 100000, USD: 0 }], [3, true, { ARS: 40000, USD: 0 }],
    ]);
  });
  test('las más viejas primero', () => {
    const lista = [liq(2, 'ana', { fecha: '2026-12-09' }), liq(3, 'beto', { fecha: '2026-11-02' })];
    expect(avisosSinPagar(lista).map((a) => a.liquidacion.numero)).toEqual([3, 2]);
  });
});

describe('pestaña Liquidados del mes', () => {
  const del = (liquidaciones) => liquidadosDelMes('2026-12', liquidaciones).map((f) => [f.ownerId, f.liquidacion.numero, f.estado]);
  test('entra la vigente emitida en el mes; no la de otro mes ni la anulada', () => {
    expect(del([liq(1, 'ana'), liq(2, 'beto', { fecha: '2026-11-30' }), liq(3, 'caro', anulada)])).toEqual([['ana', 1, 'Emitida, falta pagar al propietario']]);
  });
  test('una fila por propietario, la última del mes, con su estado', () => {
    expect(del([
      liq(1, 'ana'), liq(2, 'ana', { estado: 'Pagada' }),
      liq(3, 'beto', parcial), liq(4, 'caro', enCero),
      liq(5, 'dani'), liq(6, 'dani', { fecha: '2027-01-03' }),
      liq(7, 'eva', { ...parcial, totales: { ARS: { neto: 100000, aPagar: 100000 }, USD: { neto: 50, aPagar: 50 } } }),
    ])).toEqual([
      ['ana', 2, 'Pagada'],
      ['beto', 3, 'Pagada parcial (falta $ 40.000)'],
      ['caro', 4, 'Emitida, sin importe a pagar'],
      ['dani', 5, 'Incluida en la N° 0006'],
      ['eva', 7, 'Pagada parcial (falta $ 40.000 · US$ 50)'],
    ]);
  });
});

describe('pestaña A liquidar', () => {
  const mov = (id, ownerId, fecha, extra = {}) => ({ id, fecha, moneda: 'ARS', tipo: 'ingreso', reparto: [{ titular: 'prop:' + ownerId, monto: 1000 }], origen: { tipo: 'cobro' }, ...extra });
  test('quien tiene cobros, gastos o arreglos del mes sin liquidar; tener saldo no alcanza', () => {
    const movimientos = [
      mov('m1', 'ana', '2026-12-02'),
      mov('m2', 'beto', '2026-12-02'), // ya liquidado: a Beto le queda un saldito del redondeo
      mov('m3', 'caro', '2026-11-28'), // de otro mes
      mov('m7', 'ana', '2026-11-30'), // de otro mes del mismo dueño: no suma
      mov('m4', 'dani', '2026-12-03', { anulado: { por: 'a' } }),
      mov('m5', 'eva', '2026-12-04', { tipo: 'egreso', origen: { tipo: 'gasto' } }),
      mov('m6', 'fede', '2026-12-04', { origen: { tipo: 'transferencia' } }),
    ];
    const liquidaciones = [liq(1, 'beto', { movimientos: ['m2'], estado: 'Pagada', pagos: [{ moneda: 'ARS', monto: 600 }] })];
    const ids = ['ana', 'beto', 'caro', 'dani', 'eva', 'fede'];
    expect([...aLiquidar('2026-12', ids, movimientos, [], liquidaciones)]).toEqual([['ana', 1], ['eva', 1]]);
  });
});

describe('pestaña Falta pagar', () => {
  const contrato = (id, ownerId, extra = {}) => ({ id, ownerId, tenantId: 't', propertyId: 'p', estado: 'Activo', moneda: 'ARS', alquilerActual: 1000, inicio: '2026-01-01', fin: '2027-12-31', diaVencimiento: 10, deudaDesde: '2026-11', ...extra });
  const pago = (contractId, periodo, pagado) => ({ contractId, periodo, moneda: 'ARS', importe: 1000, pagado, vencimiento: periodo + '-10', estado: pagado >= 1000 ? 'Pagado' : 'Parcial', cobros: pagado ? [{ monto: pagado, fecha: periodo + '-05' }] : [] });
  const contratos = [contrato('c1', 'ana'), contrato('c2', 'beto'), contrato('c3', 'ana', { diaVencimiento: 28 })];
  const pagos = [pago('c1', '2026-12', 400), pago('c2', '2026-12', 1000), pago('c1', '2026-11', 1000)];
  test('mismo criterio que Deudores: el alquiler de ese mes sin pagar, por propietario', () => {
    const r = faltaPagar('2026-12', contratos, pagos, '2026-12-15', undefined);
    // c3 vence el 28: todavía no es deuda. c2 pagó todo.
    expect([...r.keys()]).toEqual(['ana']);
    expect(r.get('ana').map((x) => [x.contrato.id, x.saldo, x.moneda])).toEqual([['c1', 600, 'ARS']]);
  });
  test('otro mes mira ese mes', () => {
    const r = faltaPagar('2026-11', contratos, pagos, '2026-12-15', undefined);
    expect([...r.keys()].sort()).toEqual(['ana', 'beto']);
  });
});
