import { describe, expect, it } from 'vitest';
import { cobradoDe, datosRecibo, errorDeMonto, resumenCobros, saldoRecibo, totalesCobro, totalesDeuda } from '../../src/domain/cobranzas.js';
import { money, totalMonedas } from '../../src/domain/formato.js';
import { pagoTotal } from '../../src/domain/negocio.js';

const HOY = '2026-12-15';
const mes = (extra) => ({ contractId: 'x', periodo: '2026-12', importe: 100000, moneda: 'ARS', estado: 'Pendiente', vencimiento: '2026-12-10', ...extra });
const cobros = [
  mes({ estado: 'Pagado', importe: 69999.5 }),
  mes({ estado: 'Parcial', importe: 100000, expensas: 5000, pagado: 20000, cargos: [{ monto: 1000 }] }),
  mes({ importe: 900, moneda: 'USD', vencimiento: '2026-12-20' }),
];

describe('resumenCobros', () => {
  it('total, cobrado, falta y cantidades', () => {
    expect(resumenCobros(cobros, HOY)).toEqual({
      total: totalMonedas([[175999.5, 'ARS'], [900, 'USD']]),
      cobrado: money(89999.5),
      falta: totalMonedas([[86000, 'ARS'], [900, 'USD']]),
      pagados: 1,
      vencidos: 0, // un parcial no cuenta como vencido
    });
    expect(resumenCobros([mes({})], HOY)).toMatchObject({ pagados: 0, vencidos: 1 });
  });
  it('falta es la misma cuenta que hacía Inicio (un mes pagado aporta cero)', () => {
    const deInicio = totalMonedas(cobros.map((p) => [p.estado === 'Pagado' ? 0 : pagoTotal(p) - (p.estado === 'Parcial' ? p.pagado || 0 : 0), p.moneda]));
    expect(resumenCobros(cobros, HOY).falta).toBe(deInicio);
    expect(cobros.map((p) => pagoTotal(p) - cobradoDe(p))).toEqual([0, 86000, 900]);
  });
});

describe('totalesDeuda', () => {
  it('contratos, meses y total por moneda', () => {
    const lista = [{ items: [1, 2], saldo: 270000, moneda: 'ARS' }, { items: [1], saldo: 900, moneda: 'USD' }];
    expect(totalesDeuda(lista)).toEqual({ cantidad: 2, meses: 3, total: totalMonedas([[270000, 'ARS'], [900, 'USD']]) });
  });
});

describe('totalesCobro', () => {
  it('suma alquiler, expensas, servicios y cargos, y resta lo pagado', () => {
    expect(totalesCobro({ alquiler: 100000, expensas: 5000, servicios: 1000, cargos: 500, pagadoYa: 20000 })).toEqual({ base: 106000, total: 106500, saldo: 86500 });
  });
  it('el saldo no es negativo', () => {
    expect(totalesCobro({ alquiler: 100, expensas: 0, servicios: 0, cargos: 0, pagadoYa: 200 }).saldo).toBe(0);
  });
});

describe('errorDeMonto', () => {
  const bien = { monto: 90000, alquiler: 90000, soloCargos: false, cantidadCobros: 0, saldoAntes: 90000, moneda: 'ARS' };
  const error = (extra) => errorDeMonto({ ...bien, ...extra });
  it('un cobro normal no tiene error', () => {
    expect(error({})).toBe(null);
    expect(error({ monto: 90000.5 })).toBe(null);
  });
  it('los avisos, en el orden de la ventana', () => {
    expect(error({ monto: 0, alquiler: 0 })).toBe('Ingresá el monto cobrado');
    expect(error({ monto: -5 })).toBe('Ingresá el monto cobrado');
    expect(error({ alquiler: 0, cantidadCobros: 99 })).toBe('Revisá el alquiler del mes');
    expect(error({ cantidadCobros: 99, monto: 999999 })).toMatch(/^Este mes ya tiene \d+ pagos cargados, que es el máximo\./);
    expect(error({ monto: 90001 })).toBe(`Estás cobrando ${money(1)} más que lo que debe. Si el alquiler de este mes es mayor, cambialo en "Alquiler"; si es otro concepto, sumalo en "Servicios".`);
    expect(error({ monto: 90001, moneda: 'USD' })).toContain(money(1, 'USD'));
  });
  it('un mes de solo cargos puede tener alquiler cero', () => {
    expect(error({ alquiler: 0, soloCargos: true })).toBe(null);
  });
});

describe('datos del recibo', () => {
  it('sin cobros certifica el mes entero', () => {
    expect(datosRecibo(mes({}))).toEqual({ monto: 100000, previo: 0 });
  });
  it('con cobros certifica el último y suma los anteriores', () => {
    const p = mes({ cobros: [{ monto: 20000, fecha: '2026-12-01' }, { monto: 30000, fecha: '2026-12-05', operacion: 'ABC1' }] });
    expect(datosRecibo(p)).toEqual({ monto: 30000, previo: 20000, fecha: '2026-12-05', operacion: 'ABC1' });
    expect(datosRecibo(p, { monto: 1 })).toEqual({ monto: 1, previo: 0, operacion: undefined });
  });
  it('saldo: parcial, cancelación y pago entero', () => {
    expect(saldoRecibo(380000, 200000, 100000)).toEqual({ saldo: 80000, parcial: true });
    expect(saldoRecibo(380000, 300000, 80000)).toEqual({ saldo: 0, parcial: true });
    expect(saldoRecibo(90000, 0, 90000)).toEqual({ saldo: 0, parcial: false });
  });
  it('un mes cancelado con centavos no sale como pago a cuenta', () => {
    expect(1.1 + 2.2).not.toBe(3.3);
    expect(saldoRecibo(1.1 + 2.2, 0, 3.3)).toEqual({ saldo: 0, parcial: false });
    expect(saldoRecibo(1.1 + 2.2, 1.1, 2.1)).toEqual({ saldo: 0.1, parcial: true });
  });
});
