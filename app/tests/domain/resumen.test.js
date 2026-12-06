import { describe, expect, test } from 'vitest';
import { saldoCuenta } from '../../src/domain/caja.js';
import { filasMovimientos, hojasResumen, porPropietarioAlCierre, resumenCuentas } from '../../src/domain/resumen.js';

const cuenta = (id, moneda, extra = {}) => ({ id, nombre: id.toUpperCase(), tipo: 'banco', efectivo: false, moneda, soloAdmin: false, activa: true, orden: 0, ...extra });
const banco = cuenta('banco', 'ARS', { orden: 1 });
const chica = cuenta('chica', 'ARS', { orden: 2, tipo: 'efectivo', efectivo: true });
const dolares = cuenta('dolares', 'USD', { orden: 3 });
const vieja = cuenta('vieja', 'ARS', { orden: 4, activa: false });
const sinUso = cuenta('sinuso', 'ARS', { orden: 5, activa: false });
const cuentas = [dolares, banco, vieja, chica, sinUso];

const ana = { id: 'ana', nombre: 'Ana', apellido: 'Pérez' };
const personas = [ana, { id: 'beto', nombre: 'Beto', apellido: 'Gómez' }];
const usuarios = { u1: 'Laura' };

let n = 0;
const mov = (cuentaId, tipo, monto, fecha, reparto, origen, extra = {}) =>
  ({ id: 'm' + ++n, cuentaId, moneda: cuentas.find((c) => c.id === cuentaId).moneda, tipo, monto, fecha, reparto, origen, creadoPor: 'u1', ...extra });
const movs = [
  // noviembre
  mov('banco', 'ingreso', 100000, '2026-11-05', [{ titular: 'sinAsignar', monto: 100000 }], { tipo: 'saldoInicial', id: 'banco', detalle: 'Saldo inicial' }),
  mov('banco', 'ingreso', 50000, '2026-11-20', [{ titular: 'prop:ana', monto: 47500 }, { titular: 'honorarios', monto: 2500 }], { tipo: 'cobro', id: 'c1_2026-11', detalle: 'Alquiler noviembre 2026 – Rivadavia 100 – Ana Pérez' }),
  mov('dolares', 'ingreso', 1000.5, '2026-11-10', [{ titular: 'sinAsignar', monto: 1000.5 }], { tipo: 'saldoInicial', id: 'dolares', detalle: 'Saldo inicial' }),
  mov('vieja', 'ingreso', 700, '2026-11-02', [{ titular: 'sinAsignar', monto: 700 }], { tipo: 'saldoInicial', id: 'vieja', detalle: 'Saldo inicial' }),
  // diciembre
  mov('banco', 'egreso', 10000, '2026-12-03', [{ titular: 'prop:ana', monto: 10000 }], { tipo: 'gasto', id: 'g1', detalle: 'Luz – Rivadavia 100' }),
  mov('banco', 'egreso', 20000, '2026-12-10', [{ titular: 'prop:ana', monto: 20000 }], { tipo: 'transferencia', id: 't1', detalle: 'Transferencia' }, { transferenciaId: 't1' }),
  mov('chica', 'ingreso', 20000, '2026-12-10', [{ titular: 'prop:ana', monto: 20000 }], { tipo: 'transferencia', id: 't1', detalle: 'Transferencia' }, { transferenciaId: 't1' }),
  mov('banco', 'ingreso', 99999, '2026-12-12', [{ titular: 'sinAsignar', monto: 99999 }], { tipo: 'cobro', id: 'x', detalle: 'Alquiler cargado por error' }, { anulado: { por: 'a' } }),
  mov('dolares', 'ingreso', 500.25, '2026-12-15', [{ titular: 'prop:beto', monto: 500.25 }], { tipo: 'cobro', id: 'c2', detalle: 'Alquiler diciembre 2026 – Mitre 5 – Beto Gómez' }),
  mov('banco', 'egreso', 1000, '2026-12-20', [{ titular: 'honorarios', monto: 1000 }], { tipo: 'retiroHonorarios', id: 'r1', detalle: 'Retiro de honorarios' }),
  mov('vieja', 'egreso', 700, '2026-12-21', [{ titular: 'sinAsignar', monto: 700 }], { tipo: 'transferencia', id: 't2', detalle: 'Transferencia' }, { transferenciaId: 't2' }),
  mov('banco', 'ingreso', 700, '2026-12-21', [{ titular: 'sinAsignar', monto: 700 }], { tipo: 'transferencia', id: 't2', detalle: 'Transferencia' }, { transferenciaId: 't2' }),
  // enero (no entra en diciembre)
  mov('banco', 'ingreso', 5000, '2027-01-02', [{ titular: 'sinAsignar', monto: 5000 }], { tipo: 'cobro', id: 'c3', detalle: 'Alquiler enero 2027' }),
];
const fila = (r, id) => r.filas.find((f) => f.cuentaId === id);

describe('resumenCuentas', () => {
  const dic = resumenCuentas(cuentas, movs, '2026-12');

  test('saldo al inicio, entradas, salidas y saldo al final de cada cuenta', () => {
    expect(fila(dic, 'banco')).toMatchObject({ nombre: 'BANCO', moneda: 'ARS', inicio: 150000, entradas: 700, salidas: 31000, final: 119700 });
    expect(fila(dic, 'chica')).toMatchObject({ inicio: 0, entradas: 20000, salidas: 0, final: 20000 });
    expect(fila(dic, 'dolares')).toMatchObject({ moneda: 'USD', inicio: 1000.5, entradas: 500.25, salidas: 0, final: 1500.75 });
  });

  test('un movimiento anulado no suma ni resta', () => {
    expect(fila(dic, 'banco').entradas).toBe(700);
  });

  test('lo posterior al mes no entra en el saldo final', () => {
    expect(fila(dic, 'banco').final).toBe(119700);
    expect(saldoCuenta(movs, 'banco')).toBe(124700);
  });

  test('cuentas inactivas: entran si tuvieron movimientos o saldo; si no, no', () => {
    expect(fila(dic, 'vieja')).toMatchObject({ inicio: 700, salidas: 700, final: 0 });
    expect(fila(dic, 'sinuso')).toBeUndefined();
    expect(fila(resumenCuentas(cuentas, movs, '2027-02'), 'vieja')).toBeUndefined();
    expect(fila(resumenCuentas(cuentas, movs, '2026-11'), 'vieja')).toMatchObject({ inicio: 0, entradas: 700, final: 700 });
  });

  test('las filas salen en el orden de las cuentas', () => {
    expect(dic.filas.map((f) => f.cuentaId)).toEqual(['banco', 'chica', 'dolares', 'vieja']);
  });

  test('totales por moneda, pesos y dólares nunca sumados', () => {
    expect(dic.totales.ARS).toEqual({ inicio: 150700, entradas: 20700, salidas: 31700, final: 139700 });
    expect(dic.totales.USD).toEqual({ inicio: 1000.5, entradas: 500.25, salidas: 0, final: 1500.75 });
  });

  test('el saldo final de un mes es el saldo inicial del siguiente, en todas las cuentas', () => {
    for (const [mes, siguiente] of [['2026-10', '2026-11'], ['2026-11', '2026-12'], ['2026-12', '2027-01']]) {
      const a = resumenCuentas(cuentas, movs, mes);
      const b = resumenCuentas(cuentas, movs, siguiente);
      for (const f of a.filas) { const g = fila(b, f.cuentaId); if (g) expect(g.inicio).toBe(f.final); else expect(f.final).toBe(0); }
      expect(b.totales.ARS.inicio).toBe(a.totales.ARS.final);
      expect(b.totales.USD.inicio).toBe(a.totales.USD.final);
    }
  });

  test('suma en centavos, sin restos de decimales', () => {
    const c = [cuenta('x', 'ARS')];
    const m = [0.1, 0.2, 0.7].map((v, i) => ({ id: 'z' + i, cuentaId: 'x', tipo: 'ingreso', monto: v, fecha: '2026-12-01', reparto: [] }));
    expect(resumenCuentas(c, m, '2026-12').filas[0].final).toBe(1);
  });
});

describe('filasMovimientos', () => {
  const ctx = { cuentas, movimientos: movs, personas, usuarios, periodo: '2026-12' };
  const filas = filasMovimientos(ctx);

  test('solo los del mes, ordenados por fecha', () => {
    expect(filas).toHaveLength(8);
    expect(filas.map((f) => f.fecha)).toEqual([...filas.map((f) => f.fecha)].sort());
    expect(filas[0].fecha).toBe('2026-12-03');
  });

  test('cuenta, entrada o salida, monto, titular y quién lo cargó', () => {
    expect(filas[0]).toMatchObject({ cuenta: 'BANCO', moneda: 'ARS', tipo: 'Salida', monto: 10000, titulares: 'Ana Pérez', cargo: 'Laura', anulado: false });
    expect(filas.find((f) => f.cuenta === 'DOLARES')).toMatchObject({ tipo: 'Entrada', monto: 500.25, titulares: 'Beto Gómez' });
  });

  test('origen legible: gasto, cobro, transferencia con la otra cuenta, retiro', () => {
    const por = (t) => filas.filter((f) => f.origen.startsWith(t));
    expect(filas[0].origen).toBe('Gasto – Luz – Rivadavia 100');
    expect(filas.find((f) => f.origen.startsWith('Alquiler diciembre')).origen).toBe('Alquiler diciembre 2026 – Mitre 5 – Beto Gómez');
    expect(por('Transferencia a CHICA')).toHaveLength(1);
    expect(por('Transferencia desde BANCO')).toHaveLength(1);
    expect(por('Transferencia a BANCO')).toHaveLength(1);
    expect(filas.find((f) => f.titulares === 'Honorarios').origen).toBe('Retiro de honorarios');
  });

  test('el anulado figura marcado', () => {
    const x = filas.filter((f) => f.anulado);
    expect(x).toHaveLength(1);
    expect(x[0]).toMatchObject({ monto: 99999, origen: 'Alquiler cargado por error' });
  });

  test('con varios titulares se detalla cuánto es de cada uno; sin usuario conocido va el código', () => {
    const nov = filasMovimientos({ ...ctx, periodo: '2026-11', usuarios: {} }).find((f) => f.origen.startsWith('Alquiler noviembre'));
    expect(nov.titulares).toBe('Ana Pérez: 47500 | Honorarios: 2500');
    expect(nov.cargo).toBe('u1');
  });
});

describe('porPropietarioAlCierre', () => {
  const r = porPropietarioAlCierre({ cuentas, movimientos: movs, personas, periodo: '2026-12' });

  test('cuánto hay de cada titular en cada cuenta al cierre del mes, sin anulados ni lo posterior', () => {
    const f = (titular, cuentaId) => r.filas.find((x) => x.titular === titular && x.cuentaId === cuentaId)?.monto;
    expect(f('prop:ana', 'banco')).toBe(47500 - 10000 - 20000);
    expect(f('prop:ana', 'chica')).toBe(20000);
    expect(f('honorarios', 'banco')).toBe(2500 - 1000);
    expect(f('prop:beto', 'dolares')).toBe(500.25);
    expect(f('sinAsignar', 'banco')).toBe(100000 + 700);
    expect(f('sinAsignar', 'vieja')).toBeUndefined();
  });

  test('total por titular y por moneda, con Honorarios y Sin asignar aparte', () => {
    const t = (titular, moneda) => r.totales.find((x) => x.titular === titular && x.moneda === moneda)?.monto;
    expect(t('prop:ana', 'ARS')).toBe(17500 + 20000);
    expect(t('honorarios', 'ARS')).toBe(1500);
    expect(t('prop:beto', 'USD')).toBe(500.25);
    expect(t('prop:beto', 'ARS')).toBeUndefined();
    expect(r.filas.find((x) => x.titular === 'honorarios').nombre).toBe('Honorarios');
    expect(r.filas.find((x) => x.titular === 'sinAsignar').nombre).toBe('Sin asignar');
  });

  test('la suma de los titulares de una cuenta es el saldo del resumen', () => {
    const res = resumenCuentas(cuentas, movs, '2026-12');
    for (const c of res.filas) {
      const suma = r.filas.filter((x) => x.cuentaId === c.cuentaId).reduce((s, x) => s + Math.round(x.monto * 100), 0) / 100;
      expect(suma).toBe(c.final);
    }
  });
});

describe('hojasResumen', () => {
  const hojas = hojasResumen({ cuentas, movimientos: movs, personas, usuarios, periodo: '2026-12' });
  const hoja = (n) => hojas.find((h) => h.sheet === n).data;

  test('tres hojas con sus nombres', () => {
    expect(hojas.map((h) => h.sheet)).toEqual(['Resumen', 'Movimientos', 'Por propietario']);
  });

  test('Resumen: una fila por cuenta y, al pie, totales de pesos y de dólares por separado', () => {
    const d = hoja('Resumen');
    expect(d[0]).toEqual(['Cuenta', 'Moneda', 'Saldo al inicio', 'Entradas', 'Salidas', 'Saldo al final']);
    expect(d[1]).toEqual(['BANCO', 'Pesos', 150000, 700, 31000, 119700]);
    const pie = d.slice(-2);
    expect(pie[0]).toEqual(['Total pesos', 'Pesos', 150700, 20700, 31700, 139700]);
    expect(pie[1]).toEqual(['Total dólares', 'Dólares', 1000.5, 500.25, 0, 1500.75]);
  });

  test('Movimientos: el anulado dice ANULADO', () => {
    const d = hoja('Movimientos');
    expect(d[0]).toEqual(['Fecha', 'Cuenta', 'Moneda', 'Tipo', 'Monto', 'Origen', 'Titular', 'Cargó', 'Estado']);
    expect(d).toHaveLength(9);
    expect(d[1][0]).toBe('03/12/2026');
    expect(d.filter((r) => r[8] === 'ANULADO')).toHaveLength(1);
  });

  test('Por propietario: filas por cuenta y un total por titular y moneda', () => {
    const d = hoja('Por propietario');
    expect(d[0]).toEqual(['Titular', 'Cuenta', 'Moneda', 'Monto']);
    expect(d.some((r) => r[0] === 'Total Ana Pérez' && r[2] === 'Pesos' && r[3] === 37500)).toBe(true);
    expect(d.some((r) => r[0] === 'Total Beto Gómez' && r[2] === 'Dólares' && r[3] === 500.25)).toBe(true);
  });

  test('sin cuentas en dólares no aparece el total en dólares', () => {
    const h = hojasResumen({ cuentas: [banco], movimientos: movs.filter((m) => m.cuentaId === 'banco'), personas, usuarios, periodo: '2026-12' });
    expect(h[0].data.some((r) => r[0] === 'Total dólares')).toBe(false);
  });
});
