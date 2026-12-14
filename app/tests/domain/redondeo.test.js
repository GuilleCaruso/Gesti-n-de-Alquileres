import { describe, expect, test } from 'vitest';
import {
  aPagar, ajusteAnterior, armarDeshacerPago, armarLiquidacion, armarPago, diferenciaPendiente, montoPropuesto, movimientoPagado, pendiente, puedePagar, redondeoDe, renglonesImporte,
} from '../../src/domain/liquidaciones.js';
import { porTitular } from '../../src/domain/caja.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';

const admin = { uid: 'a', rol: 'admin', activo: true };
const cta = (id, orden, extra = {}) => ({ id, nombre: id, orden, tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
const cuentas = [cta('banco', 1), cta('chica', 2), cta('usd', 3, { moneda: 'USD' })];
let n = 0;
const mov = (monto, { cuentaId = 'banco', tipo = 'ingreso', origen = 'cobro', moneda = 'ARS' } = {}) => ({
  id: 'm' + ++n, cuentaId, moneda, tipo, monto, fecha: '2026-12-02', reparto: [{ titular: 'prop:ana', monto }], origen: { tipo: origen, id: 'x', detalle: 'x' },
});
const emitir = (movimientos, liquidaciones = []) => {
  const r = armarLiquidacion({ ownerId: 'ana', movimientos, contratos: [], liquidaciones, usuario: admin, fecha: '2026-12-05' });
  return { id: r.id, ...r.liquidacion };
};
let p = 0;
const pagar = (movs, l, lineas, todas = [l]) => {
  const r = armarPago({
    liquidacion: l, liquidaciones: todas, lineas: lineas.map(([cuentaId, monto]) => ({ cuentaId, monto, movimientoId: 'p' + ++p })),
    cuentas, nombre: 'Ana Ejemplo', usuario: admin, fecha: '2026-12-06', fechaArranque: '2026-12-01', hoy: '2026-12-07', movimientos: movs,
  });
  return { movs: [...movs, ...[...r.movimientos, ...r.compensaciones].map((m) => ({ id: m.id, ...m.data }))], l: { ...l, ...r.cambios }, r };
};
const tiene = (movs, cuentaId) => porTitular(movs, cuentaId).find((f) => f.titular === 'prop:ana')?.monto || 0;

describe('redondeo al emitir', () => {
  test.each([
    [579225, 579000], [579600, 580000], [463150, 463000],
    [579500, 580000], [579499.99, 579000], [500, 1000], [499.99, 0], [580000, 580000],
  ])('%s → %s', (total, queda) => {
    const l = emitir([mov(total)]);
    expect(l.totales.ARS.neto).toBe(total);
    expect(l.totales.ARS.aPagar).toBe(queda);
    expect(l.totales.ARS.redondeo).toBe(Math.round((queda - total) * 100) / 100);
  });
  test('en dólares no se redondea', () => {
    const l = emitir([mov(579600), mov(1140.5, { cuentaId: 'usd', moneda: 'USD' })]);
    expect(l.totales.USD).toMatchObject({ neto: 1140.5, redondeo: 0, aPagar: 1140.5 });
  });
  test('un total negativo no se redondea', () => {
    const l = emitir([mov(12300, { tipo: 'egreso', origen: 'gasto' })]);
    expect(l.totales.ARS).toMatchObject({ neto: -12300, redondeo: 0, aPagar: -12300 });
    expect(puedePagar(l, [l], admin)).toBe(false);
  });
  test('una emitida antes no tiene redondeo: se paga su neto', () => {
    const vieja = { id: '1', totales: { ARS: { neto: 579225 }, USD: { neto: 0 } }, pagos: [] };
    expect([aPagar(vieja, 'ARS'), redondeoDe(vieja, 'ARS'), pendiente(vieja).ARS]).toEqual([579225, 0, 579225]);
  });
});

describe('la diferencia pasa a la liquidación siguiente', () => {
  test('redondeada hacia arriba: la siguiente la descuenta, sin marcarla como ajuste por anulaciones', () => {
    let movs = [mov(579600)];
    let l = emitir(movs);
    expect(pendiente(l).ARS).toBe(580000);
    ({ movs, l } = pagar(movs, l, [['banco', 580000]]));
    expect([l.estado, pendiente(l).ARS, saldoPropietario('ana', movs, [l]).ARS]).toEqual(['Pagada', 0, -400]);
    movs.push(mov(100000));
    const segunda = emitir(movs, [l]);
    expect(segunda.totales.ARS).toMatchObject({ saldoAnterior: -400, neto: 99600, redondeo: 400, aPagar: 100000 });
    expect(ajusteAnterior(segunda, [l, segunda])).toBe(null);
    expect(diferenciaPendiente(segunda, [l, segunda], movs)).toBe(null);
  });
  test('redondeada hacia abajo: la siguiente la suma', () => {
    let movs = [mov(579225)];
    let l = emitir(movs);
    ({ movs, l } = pagar(movs, l, [['banco', 579000]]));
    movs.push(mov(100000));
    const segunda = emitir(movs, [l]);
    expect(segunda.totales.ARS).toMatchObject({ saldoAnterior: 225, neto: 100225, redondeo: -225, aPagar: 100000 });
    expect(ajusteAnterior(segunda, [l, segunda])).toBe(null);
  });
  test('con la segunda pagada en parte, el control antes de pagar sigue coincidiendo', () => {
    let movs = [mov(579600)];
    let l = emitir(movs);
    ({ movs, l } = pagar(movs, l, [['banco', 580000]]));
    movs.push(mov(98000));
    let segunda = emitir(movs, [l]);
    expect(diferenciaPendiente(segunda, [l, segunda], movs)).toBe(null);
    ({ movs, l: segunda } = pagar(movs, segunda, [['banco', 50000]], [l, segunda]));
    expect([segunda.estado, pendiente(segunda).ARS]).toEqual(['Pagada parcial', 48000]);
    expect(diferenciaPendiente(segunda, [l, segunda], movs)).toBe(null);
  });
  test('avisa si el importe a pagar no es el redondeo del total', () => {
    const movs = [mov(579225)];
    const l = emitir(movs);
    const inflada = { ...l, totales: { ...l.totales, ARS: { ...l.totales.ARS, aPagar: 900000 } } };
    expect(diferenciaPendiente(inflada, [inflada], movs)).toEqual({ ARS: 579225, USD: 0 });
  });
  test('no deja pagar más que el redondeado', () => {
    const movs = [mov(579225)];
    expect(() => pagar(movs, emitir(movs), [['banco', 579000.01]])).toThrow(/más que lo pendiente/);
  });
});

describe('compensación entre cuentas con redondeo', () => {
  const dos = (a, b) => [mov(a, { cuentaId: 'chica' }), mov(b)];
  test('hacia arriba: queda el negativo del redondeo en una sola cuenta, y al deshacer vuelve todo', () => {
    let movs = dos(300000, 279600);
    let l = emitir(movs);
    ({ movs, l } = pagar(movs, l, [['banco', 580000]]));
    expect([tiene(movs, 'banco'), tiene(movs, 'chica')]).toEqual([-400, 0]);
    expect(armarDeshacerPago(l, [l], admin).compensaciones).toHaveLength(2);
  });
  test('hacia abajo: queda el resto a favor en una sola cuenta', () => {
    let movs = dos(300000, 279225);
    let l = emitir(movs);
    ({ movs, l } = pagar(movs, l, [['banco', 579000]]));
    expect([tiene(movs, 'banco'), tiene(movs, 'chica')]).toEqual([0, 225]);
  });
  test('un pago parcial de una redondeada solo cubre el negativo de la cuenta que pagó, como antes', () => {
    let movs = dos(300000, 279600);
    const { r } = pagar(movs, emitir(movs), [['banco', 100000]]);
    expect(r.compensaciones).toEqual([]);
  });
});

describe('total que redondea a cero', () => {
  test('no hay nada que pagar y sus arreglos no figuran pagados hasta que se pague una posterior', () => {
    const movs = [mov(30300), mov(30000, { tipo: 'egreso', origen: 'arreglo' })];
    const l = emitir(movs);
    expect([l.totales.ARS.aPagar, puedePagar(l, [l], admin)]).toEqual([0, false]);
    expect(movimientoPagado(movs[1].id, [l])).toBe(false);
    const posterior = { id: '2', ownerId: 'ana', numero: 2, estado: 'Pagada', movimientos: [], pagos: [], totales: { ARS: { neto: 5000, aPagar: 5000 }, USD: { neto: 0 } } };
    expect(movimientoPagado(movs[1].id, [l, posterior])).toBe(true);
  });
});

describe('lo que propone "Usar"', () => {
  const l = () => emitir([mov(579600)]);
  test('si con esa cuenta se completa, propone el importe redondeado', () => {
    expect(montoPropuesto(l(), 'ARS', 579600, 0)).toBe(580000);
  });
  test('con varias cuentas, el redondeo va en la que completa', () => {
    expect(montoPropuesto(l(), 'ARS', 300000, 0)).toBe(300000);
    expect(montoPropuesto(l(), 'ARS', 279600, 300000)).toBe(280000);
  });
  test('redondeada hacia abajo no propone de más, y sin plata no propone nada', () => {
    const abajo = emitir([mov(579225)]);
    expect(montoPropuesto(abajo, 'ARS', 579225, 0)).toBe(579000);
    expect(montoPropuesto(abajo, 'ARS', -5000, 0)).toBe(0);
  });
});

describe('qué renglones muestra cada moneda', () => {
  const NETO = 'Neto a favor del propietario';
  test('redondeada hacia arriba o hacia abajo: neto, redondeo con su signo y a pagar', () => {
    expect(renglonesImporte(emitir([mov(579600)]), 'ARS')).toEqual([[NETO, '$ 579.600'], ['Redondeo', '+ $ 400'], ['A pagar', '$ 580.000']]);
    expect(renglonesImporte(emitir([mov(463150)]), 'ARS')).toEqual([[NETO, '$ 463.150'], ['Redondeo', '\u2212 $ 150'], ['A pagar', '$ 463.000']]);
  });
  test('sin redondeo queda el renglón de siempre: múltiplo de 1.000, negativo, US$ y las emitidas antes', () => {
    const l = emitir([mov(579000), mov(1140, { cuentaId: 'usd', moneda: 'USD' })]);
    expect(renglonesImporte(l, 'ARS')).toEqual([[NETO, '$ 579.000']]);
    expect(renglonesImporte(l, 'USD')).toEqual([[NETO, 'US$ 1.140']]);
    expect(renglonesImporte(emitir([mov(12300, { tipo: 'egreso', origen: 'gasto' })]), 'ARS')).toEqual([[NETO, '$ -12.300']]);
    expect(renglonesImporte({ totales: { ARS: { neto: 579225 } } }, 'ARS')).toEqual([[NETO, '$ 579.225']]);
  });
});
