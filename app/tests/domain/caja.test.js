import { describe, expect, test } from 'vitest';
import {
  armarCuenta, armarSaldoInicial, cambioBloqueado, cuentasEnLista, filasTitulares, movimientosDelMes,
  porTitular, saldoCuenta, saldoInicialVigente, totalesPorMoneda,
} from '../../src/domain/caja.js';

const mov = (id, cuentaId, tipo, monto, reparto, extra = {}) => ({
  id, cuentaId, moneda: 'ARS', tipo, monto, fecha: '2026-12-01',
  reparto: reparto.map(([titular, m]) => ({ titular, monto: m })), origen: { tipo: 'cobro', id }, ...extra,
});

// Ejemplo del diseño (sección 4): propietaria Ana, honorarios 5%
const ejemplo = [
  mov('m1', 'banco', 'ingreso', 540000, [['prop:ana', 513000], ['honorarios', 27000]]),
  mov('m2', 'chica', 'ingreso', 300000, [['prop:ana', 285000], ['honorarios', 15000]]),
  mov('m3', 'billetera', 'egreso', 12000, [['prop:ana', 12000]]),
  mov('m4', 'banco', 'egreso', 30000, [['prop:ana', 30000]]),
];

describe('saldos', () => {
  test('saldo de cada cuenta: ingresos menos egresos', () => {
    expect(saldoCuenta(ejemplo, 'banco')).toBe(510000);
    expect(saldoCuenta(ejemplo, 'chica')).toBe(300000);
    expect(saldoCuenta(ejemplo, 'billetera')).toBe(-12000);
    expect(saldoCuenta(ejemplo, 'otra')).toBe(0);
  });
  test('lo de cada titular en cada cuenta', () => {
    expect(porTitular(ejemplo, 'banco')).toEqual([{ titular: 'prop:ana', monto: 483000 }, { titular: 'honorarios', monto: 27000 }]);
    expect(porTitular(ejemplo, 'billetera')).toEqual([{ titular: 'prop:ana', monto: -12000 }]);
  });
  test('los anulados no cuentan', () => {
    const con = [...ejemplo, mov('x', 'banco', 'ingreso', 999, [['sinAsignar', 999]], { anulado: { por: 'a' } })];
    expect(saldoCuenta(con, 'banco')).toBe(510000);
    expect(porTitular(con, 'banco').map((f) => f.titular)).toEqual(['prop:ana', 'honorarios']);
  });
  test('un titular que quedó en cero no aparece', () => {
    const l = [mov('a', 'c', 'ingreso', 100, [['prop:ana', 100]]), mov('b', 'c', 'egreso', 100, [['prop:ana', 100]])];
    expect(porTitular(l, 'c')).toEqual([]);
  });
  test('los centavos no dejan restos de redondeo', () => {
    const l = [mov('a', 'c', 'ingreso', 0.1, [['prop:ana', 0.1]]), mov('b', 'c', 'ingreso', 0.2, [['prop:ana', 0.2]]), mov('d', 'c', 'egreso', 0.3, [['prop:ana', 0.3]])];
    expect(saldoCuenta(l, 'c')).toBe(0);
    expect(porTitular(l, 'c')).toEqual([]);
  });
  test('la fila Honorarios solo la ve el administrador', () => {
    expect(filasTitulares(ejemplo, 'banco', true).map((f) => f.titular)).toEqual(['prop:ana', 'honorarios']);
    expect(filasTitulares(ejemplo, 'banco', false).map((f) => f.titular)).toEqual(['prop:ana']);
  });
  test('totales por moneda, sin mezclar pesos y dólares', () => {
    const cuentas = [{ id: 'banco', moneda: 'ARS' }, { id: 'chica', moneda: 'ARS' }, { id: 'billetera', moneda: 'ARS' }, { id: 'usd', moneda: 'USD' }];
    const l = [...ejemplo, mov('u', 'usd', 'ingreso', 200, [['sinAsignar', 200]], { moneda: 'USD' })];
    expect(totalesPorMoneda(cuentas, l)).toEqual({ ARS: 798000, USD: 200 });
  });
});

describe('lista de cuentas', () => {
  const cuentas = [
    { id: 'b', nombre: 'B', orden: 2, activa: true },
    { id: 'a', nombre: 'A', orden: 1, activa: true },
    { id: 'vieja', nombre: 'Vieja', orden: 3, activa: false },
    { id: 'billetera', nombre: 'Con saldo', orden: 4, activa: false },
  ];
  test('activas en orden; una desactivada solo aparece si todavía tiene saldo', () => {
    expect(cuentasEnLista(cuentas, ejemplo).map((c) => c.id)).toEqual(['a', 'b', 'billetera']);
  });
});

describe('movimientos del mes', () => {
  const l = [
    mov('v', 'c', 'ingreso', 1, [['sinAsignar', 1]], { fecha: '2026-11-30' }),
    mov('a', 'c', 'ingreso', 1, [['sinAsignar', 1]], { fecha: '2026-12-01' }),
    mov('b', 'c', 'ingreso', 1, [['sinAsignar', 1]], { fecha: '2026-12-20', anulado: { por: 'x' } }),
    mov('o', 'otra', 'ingreso', 1, [['sinAsignar', 1]]),
  ];
  test('los de esa cuenta y ese mes, el más nuevo primero, incluidos los anulados', () => {
    expect(movimientosDelMes(l, 'c', '2026-12').map((m) => m.id)).toEqual(['b', 'a']);
  });
});

describe('cuentas', () => {
  test('efectivo se deduce del tipo', () => {
    const base = { nombre: ' Caja ', moneda: 'ARS', soloAdmin: false, activa: true };
    expect(armarCuenta({ ...base, tipo: 'efectivo' })).toEqual({ nombre: 'Caja', tipo: 'efectivo', efectivo: true, moneda: 'ARS', soloAdmin: false, activa: true });
    expect(armarCuenta({ ...base, tipo: 'banco' }).efectivo).toBe(false);
  });
  test('pide nombre, tipo y moneda válidos', () => {
    expect(() => armarCuenta({ nombre: ' ', tipo: 'banco', moneda: 'ARS' })).toThrow('nombre');
    expect(() => armarCuenta({ nombre: 'X', tipo: 'otro', moneda: 'ARS' })).toThrow('tipo');
    expect(() => armarCuenta({ nombre: 'X', tipo: 'banco', moneda: 'EUR' })).toThrow('moneda');
  });
  test('con movimientos no se cambia la moneda ni "solo administrador"', () => {
    const antes = { moneda: 'ARS', soloAdmin: false, nombre: 'A' };
    expect(cambioBloqueado(antes, { ...antes, nombre: 'B' }, true)).toBe(null);
    expect(cambioBloqueado(antes, { ...antes, moneda: 'USD' }, true)).toContain('moneda');
    expect(cambioBloqueado(antes, { ...antes, soloAdmin: true }, true)).toContain('administrador');
    expect(cambioBloqueado(antes, { ...antes, moneda: 'USD', soloAdmin: true }, false)).toBe(null);
  });
});

describe('saldo inicial', () => {
  const cuenta = { id: 'g', moneda: 'USD', soloAdmin: true };
  test('arma el ingreso a "sin asignar" con la moneda y el soloAdmin de la cuenta', () => {
    expect(armarSaldoInicial({ cuenta, monto: 1500.5, fecha: '2026-12-01', uid: 'a1' })).toEqual({
      cuentaId: 'g', moneda: 'USD', tipo: 'ingreso', monto: 1500.5, fecha: '2026-12-01',
      reparto: [{ titular: 'sinAsignar', monto: 1500.5 }], origen: { tipo: 'saldoInicial', id: 'g', detalle: 'Saldo inicial' },
      soloAdmin: true, creadoPor: 'a1',
    });
  });
  test('pide fecha de arranque y un monto positivo', () => {
    expect(() => armarSaldoInicial({ cuenta, monto: 100, fecha: '', uid: 'a1' })).toThrow('fecha de arranque');
    expect(() => armarSaldoInicial({ cuenta, monto: 0, fecha: '2026-12-01', uid: 'a1' })).toThrow('mayor que cero');
    expect(() => armarSaldoInicial({ cuenta, monto: -5, fecha: '2026-12-01', uid: 'a1' })).toThrow('mayor que cero');
  });
  test('el vigente de una cuenta es el que no está anulado', () => {
    const si = (id, extra) => mov(id, 'g', 'ingreso', 1, [['sinAsignar', 1]], { origen: { tipo: 'saldoInicial', id: 'g' }, ...extra });
    expect(saldoInicialVigente([si('viejo', { anulado: { por: 'a' } }), si('nuevo')], 'g').id).toBe('nuevo');
    expect(saldoInicialVigente([si('viejo', { anulado: { por: 'a' } })], 'g')).toBe(null);
    expect(saldoInicialVigente(ejemplo, 'banco')).toBe(null);
  });
});
