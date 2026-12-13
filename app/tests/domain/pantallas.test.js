// Las funciones de dominio de las que hoy salen los números de Cobranzas y Deudores (lo que se calcula en la
// pantalla misma se mira en tests/e2e/flujo-calculos.mjs). Fijan el resultado actual.
import { describe, expect, it } from 'vitest';
import { cobrosDelMes, deudas, saldoCobro } from '../../src/domain/consultas.js';
import { pagoTotal, montoPagado } from '../../src/domain/negocio.js';
import { totalMonedas } from '../../src/domain/formato.js';

const HOY = '2026-12-15';
const contrato = (id, extra = {}) => ({
  id, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: '2025-03-01', fin: '2027-02-28', diaVencimiento: 10, deudaDesde: '2026-11', ...extra,
});
const pago = (contractId, periodo, importe, montos, extra = {}) => ({
  id: `${contractId}_${periodo}`, contractId, periodo, moneda: 'ARS', importe, expensas: 0, servicios: 0, vencimiento: `${periodo}-10`,
  cobros: montos.map((monto) => ({ monto })), ...extra,
});
const contratos = [contrato('a'), contrato('b', { expensas: { aplica: true, monto: 5000 }, serviciosMes: 1000 }), contrato('u', { moneda: 'USD', alquilerActual: 900 })];
const pagos = [pago('a', '2026-11', 100000, [100000]), pago('a', '2026-12', 100000, [30000.5]), pago('u', '2026-12', 900, [900], { moneda: 'USD' })];
const delMes = cobrosDelMes(contratos, pagos, '2026-12', HOY);
// la cuenta que hace hoy la pantalla de Cobranzas para "cobrado"
const cobradoEnPantalla = (p) => (p.estado === 'Pagado' ? pagoTotal(p) : p.estado === 'Parcial' ? p.pagado || 0 : 0);

describe('totales del mes en Cobranzas', () => {
  it('total del mes: alquiler, expensas y servicios, pesos y dólares por separado', () => {
    expect(totalMonedas(delMes.map((p) => [pagoTotal(p), p.moneda]))).toBe('$ 206.000 + US$ 900');
  });
  it('lo cobrado sale de los montos de cada cobro, no del estado guardado', () => {
    expect(delMes.map((p) => [p.contractId, p.estado, cobradoEnPantalla(p)])).toEqual([['a', 'Parcial', 30000.5], ['b', 'Pendiente', 0], ['u', 'Pagado', 900]]);
  });
  it('falta cobrar: lo del mes menos lo cobrado', () => {
    expect(totalMonedas(delMes.map((p) => [pagoTotal(p) - cobradoEnPantalla(p), p.moneda]))).toBe('$ 176.000');
  });
  it('saldoCobro NO sirve para esa cuenta: en un mes pagado devuelve el total, no cero', () => {
    expect(delMes.map((p) => [p.contractId, saldoCobro(p)])).toEqual([['a', 69999.5], ['b', 106000], ['u', 900]]);
  });
  it('sin nada en una moneda no se muestra esa moneda, y sin nada se muestra $ 0', () => {
    expect(totalMonedas([])).toBe('$ 0');
    expect(totalMonedas([[0, 'ARS'], [50, 'USD']])).toBe('US$ 50');
  });
});

describe('lo pagado de un mes', () => {
  it('suma los cobros al centavo', () => expect(montoPagado({ cobros: [{ monto: 0.1 }, { monto: 0.2 }] })).toBe(0.3));
  it('sin lista de cobros (dato viejo) vale lo guardado', () => expect(montoPagado({ pagado: 50 })).toBe(50));
});

describe('totales de deuda', () => {
  const lista = deudas(contratos, pagos, HOY);
  it('el saldo de un contrato es la suma de los saldos de sus meses', () => {
    for (const x of lista) expect(x.saldo).toBe(x.items.reduce((s, i) => s + i.saldo, 0));
  });
  it('los números de cada contrato', () => {
    expect(lista.map((x) => [x.contrato.id, x.moneda, x.items.length, x.saldo])).toEqual([['b', 'ARS', 2, 212000], ['u', 'USD', 1, 900], ['a', 'ARS', 1, 69999.5]]);
  });
  it('el total general separa las monedas', () => {
    expect(totalMonedas(lista.map((x) => [x.saldo, x.moneda]))).toBe('$ 282.000 + US$ 900');
  });
});
