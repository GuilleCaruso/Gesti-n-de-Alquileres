import { describe, expect, it } from 'vitest';
import { pagoDelMes } from '../../src/domain/consultas.js';

const HOY = '2026-12-15';
const contrato = (extra = {}) => ({
  id: 'c1', propertyId: 'p1', estado: 'Activo', moneda: 'ARS', alquilerActual: 400000, inicio: '2025-03-01', fin: '2027-02-28',
  diaVencimiento: 10, deudaDesde: '2026-11', expensas: { aplica: true, monto: 50000 }, serviciosMes: 10000, ...extra,
});
const pago = (periodo, cobros, extra = {}) => ({ id: 'c1_' + periodo, contractId: 'c1', periodo, moneda: 'ARS', importe: 400000, expensas: 50000, servicios: 10000, cobros: cobros.map((monto) => ({ monto })), ...extra });
const adelanto = (periodo, extra = {}) => ({ contractId: 'c1', periodo, ...extra });
const del = (periodo, datos = {}, c = contrato()) => pagoDelMes(c, periodo, { pagos: [], adelantos: [], hoy: HOY, ...datos });

describe('pago del mes de una propiedad alquilada', () => {
  it('cobrado completo, con expensas y servicios', () => {
    expect(del('2026-12', { pagos: [pago('2026-12', [460000])] })).toEqual({ cobrado: true, falta: 0, moneda: 'ARS', adelantado: false });
  });
  it('parcial: dice cuánto falta, aunque el estado guardado diga otra cosa', () => {
    const r = del('2026-12', { pagos: [pago('2026-12', [200000, 100000.5], { estado: 'Pagado' })] });
    expect(r).toEqual({ cobrado: false, falta: 159999.5, moneda: 'ARS', adelantado: false });
  });
  it('sin pagar: no cobrado y sin "falta"', () => {
    expect(del('2026-12')).toEqual({ cobrado: false, falta: 0, moneda: 'ARS', adelantado: false });
  });
  it('los cargos al inquilino se deben: pagar solo el alquiler no alcanza', () => {
    const cargos = { gastos: [{ id: 'g1', aCargo: 'inquilino', contractId: 'c1', periodoCargo: '2026-12', tipo: 'Luz', monto: 5000 }], arreglos: [] };
    expect(del('2026-12', { pagos: [pago('2026-12', [460000])], cargos })).toMatchObject({ cobrado: false, falta: 5000 });
  });
  it('adelantado: solo mientras no está cobrado, y un adelanto anulado no cuenta', () => {
    expect(del('2026-12', { adelantos: [adelanto('2026-12')] })).toMatchObject({ cobrado: false, adelantado: true });
    expect(del('2026-12', { adelantos: [adelanto('2026-12')], pagos: [pago('2026-12', [460000])] })).toMatchObject({ cobrado: true, adelantado: false });
    expect(del('2026-12', { adelantos: [adelanto('2026-12', { anulado: true }), adelanto('2026-11')] })).toMatchObject({ adelantado: false });
  });
  it('en dólares', () => {
    const c = contrato({ moneda: 'USD', alquilerActual: 1200, expensas: null, serviciosMes: 0 });
    const pagos = [pago('2026-12', [500], { moneda: 'USD', importe: 1200, expensas: 0, servicios: 0 })];
    expect(del('2026-12', { pagos }, c)).toEqual({ cobrado: false, falta: 700, moneda: 'USD', adelantado: false });
  });
  it('sin contrato activo no hay nada que decir', () => {
    expect(del('2026-12', {}, null)).toBeNull();
    expect(del('2026-12', {}, contrato({ estado: 'Finalizado' }))).toBeNull();
  });
  it('un mes anterior al inicio del contrato', () => {
    expect(del('2025-02', {}, contrato({ deudaDesde: '2025-01' }))).toBeNull();
  });
  it('antes de "Controlar deuda desde" solo se muestra lo que está registrado', () => {
    expect(del('2026-10')).toBeNull();
    expect(del('2026-10', { pagos: [pago('2026-10', [100000])] })).toMatchObject({ cobrado: false, falta: 360000 });
  });
  it('un mes futuro sale como no cobrado; vencido sin renovar, después del mes actual no le toca', () => {
    expect(del('2027-01')).toMatchObject({ cobrado: false });
    const vencido = contrato({ fin: '2026-10-31' });
    expect(del('2026-12', {}, vencido)).toMatchObject({ cobrado: false });
    expect(del('2027-01', {}, vencido)).toBeNull();
  });
});
