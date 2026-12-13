import { describe, expect, test } from 'vitest';
import { armarGasto, contratoDeLaFecha, cuentasDeGasto, gastosDelMes, puedeAnularGasto, SIN_PROPIETARIO, TIPOS_GASTO, totalGastos } from '../../src/domain/gastos.js';
import { porTitular, saldoCuenta } from '../../src/domain/caja.js';

const admin = { uid: 'a', rol: 'admin', activo: true };
const empleado = { uid: 'e', rol: 'empleado', activo: true };
const cta = (id, tipo, extra = {}) => ({ id, nombre: id, tipo, efectivo: tipo === 'efectivo', moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
const banco = cta('bancouno', 'banco', { orden: 1 });
const billetera = cta('billeterauno', 'billetera', { orden: 2, moneda: 'USD' });
const chica = cta('chica', 'efectivo', { orden: 3 });
const grande = cta('grande', 'efectivo', { orden: 4, soloAdmin: true });
const vieja = cta('vieja', 'banco', { orden: 5, activa: false });
const cuentas = [grande, chica, vieja, billetera, banco];

const casa = { id: 'pr1', direccion: 'Calle Uno 100', ownerId: 'ana' };
const pedido = (extra = {}) => ({
  gastoId: 'g1', movimientoId: 'm1', propiedad: casa, contratos: [], tipo: 'Luz', detalle: ' bimestre 6 ', monto: 12000,
  fecha: '2026-12-04', cuenta: banco, obs: '', usuario: empleado, fechaArranque: '2026-12-01', hoy: '2026-12-05', ...extra,
});

describe('gasto y su movimiento', () => {
  test('arma el gasto a cargo del propietario y el egreso de la cuenta', () => {
    const { gasto, movimiento } = armarGasto(pedido());
    expect(gasto).toEqual({
      propertyId: 'pr1', ownerId: 'ana', contractId: null, tipo: 'Luz', detalle: 'bimestre 6', monto: 12000, moneda: 'ARS', fecha: '2026-12-04',
      cuentaId: 'bancouno', movimientoId: 'm1', aCargo: 'propietario', obs: '', creadoPor: 'e',
    });
    expect(movimiento).toEqual({
      cuentaId: 'bancouno', moneda: 'ARS', tipo: 'egreso', monto: 12000, fecha: '2026-12-04', reparto: [{ titular: 'prop:ana', monto: 12000 }],
      origen: { tipo: 'gasto', id: 'g1', detalle: 'Luz – Calle Uno 100' }, propertyId: 'pr1', contractId: null, periodo: '2026-12', soloAdmin: false, creadoPor: 'e',
    });
  });
  test('baja lo del propietario en la cuenta, y anulado vuelve', () => {
    const cobro = { cuentaId: 'bancouno', tipo: 'ingreso', monto: 50000, reparto: [{ titular: 'prop:ana', monto: 50000 }] };
    const { movimiento } = armarGasto(pedido());
    expect(porTitular([cobro, movimiento], 'bancouno')).toEqual([{ titular: 'prop:ana', monto: 38000 }]);
    expect(saldoCuenta([cobro, { ...movimiento, anulado: { motivo: 'x' } }], 'bancouno')).toBe(50000);
  });
  test('la moneda y "solo administrador" son los de la cuenta', () => {
    const usd = armarGasto(pedido({ cuenta: billetera }));
    expect([usd.gasto.moneda, usd.movimiento.moneda]).toEqual(['USD', 'USD']);
    expect(() => armarGasto(pedido({ cuenta: grande, usuario: admin }))).toThrow(/cuenta/);
  });
  test('propiedad sin propietario: va a "Sin asignar"', () => {
    const { gasto, movimiento } = armarGasto(pedido({ propiedad: { id: 'pr2', direccion: 'Calle Dos 2' } }));
    expect(gasto.ownerId).toBe(null);
    expect(movimiento.reparto).toEqual([{ titular: 'sinAsignar', monto: 12000 }]);
  });
  test('copia el contrato que tenía la propiedad en la fecha del gasto', () => {
    const contratos = [{ id: 'c1', propertyId: 'pr1', estado: 'Activo', inicio: '2026-01-01', fin: '2027-12-31' }];
    const { gasto, movimiento } = armarGasto(pedido({ contratos }));
    expect([gasto.contractId, movimiento.contractId]).toEqual(['c1', 'c1']);
  });
  test('valida los datos', () => {
    expect(() => armarGasto(pedido({ fechaArranque: undefined }))).toThrow(/fecha de arranque/);
    expect(() => armarGasto(pedido({ fecha: '2026-11-30' }))).toThrow(/desde el 01\/12\/2026/);
    expect(() => armarGasto(pedido({ fecha: '2026-12-06' }))).toThrow(/posterior a hoy/);
    expect(() => armarGasto(pedido({ fecha: '' }))).toThrow(/fecha/);
    expect(() => armarGasto(pedido({ fecha: null }))).toThrow(/fecha/);
    expect(() => armarGasto(pedido({ propiedad: undefined }))).toThrow(/propiedad/);
    expect(() => armarGasto(pedido({ tipo: 'Oficina' }))).toThrow(/tipo/);
    expect(() => armarGasto(pedido({ monto: 0 }))).toThrow(/mayor que cero/);
    expect(() => armarGasto(pedido({ monto: 10.005 }))).toThrow(/decimales/);
    expect(() => armarGasto(pedido({ cuenta: undefined }))).toThrow(/cuenta/);
    expect(() => armarGasto(pedido({ cuenta: vieja }))).toThrow(/cuenta/);
    expect(armarGasto(pedido({ fecha: '2026-12-01' })).gasto.fecha).toBe('2026-12-01');
  });
  test('el empleado paga en efectivo desde la caja chica, nunca desde una cuenta reservada (regla 15)', () => {
    expect(armarGasto(pedido({ cuenta: chica })).gasto.cuentaId).toBe('chica');
    expect(() => armarGasto(pedido({ cuenta: grande }))).toThrow(/cuenta/);
    expect(armarGasto(pedido({ cuenta: chica, usuario: admin })).gasto.cuentaId).toBe('chica');
  });
  test('tipos del diseño', () => {
    expect(TIPOS_GASTO).toEqual(['Luz', 'Gas', 'Agua', 'Municipal', 'Inmobiliario', 'Expensas', 'Otro']);
  });
});

describe('cuentas desde las que se paga', () => {
  test('activas y nunca las reservadas; el empleado también la caja chica', () => {
    expect(cuentasDeGasto(cuentas, empleado).map((c) => c.id)).toEqual(['bancouno', 'billeterauno', 'chica']);
    expect(cuentasDeGasto(cuentas, admin).map((c) => c.id)).toEqual(['bancouno', 'billeterauno', 'chica']);
  });
});

describe('contrato de la propiedad en una fecha', () => {
  const c = (id, extra) => ({ id, propertyId: 'pr1', estado: 'Activo', inicio: '2026-01-01', fin: '2027-12-31', ...extra });
  test('activo y ya empezado; también vencido sin renovar', () => {
    expect(contratoDeLaFecha([c('c1')], 'pr1', '2026-12-04')?.id).toBe('c1');
    expect(contratoDeLaFecha([c('c1', { fin: '2026-06-30' })], 'pr1', '2026-12-04')?.id).toBe('c1');
    expect(contratoDeLaFecha([c('c1', { inicio: '2027-01-01' })], 'pr1', '2026-12-04')).toBe(null);
    expect(contratoDeLaFecha([c('c1')], 'otra', '2026-12-04')).toBe(null);
  });
  test('finalizado: solo hasta el día en que se finalizó', () => {
    const fin = c('c1', { estado: 'Finalizado', finalizadoEl: '2026-12-02' });
    expect(contratoDeLaFecha([fin], 'pr1', '2026-12-02')?.id).toBe('c1');
    expect(contratoDeLaFecha([fin], 'pr1', '2026-12-03')).toBe(null);
  });
  test('si hay dos, el que empezó último', () => {
    expect(contratoDeLaFecha([c('nuevo', { inicio: '2026-12-01' }), c('viejo')], 'pr1', '2026-12-04')?.id).toBe('nuevo');
  });
});

describe('historial por mes', () => {
  const g = (id, fecha, extra = {}) => ({ id, fecha, propertyId: 'pr1', ownerId: 'ana', monto: 100, moneda: 'ARS', ...extra });
  const gastos = [g('a', '2026-12-01'), g('b', '2026-12-20', { propertyId: 'pr2', ownerId: 'beto', monto: 0.2 }), g('c', '2026-11-30'),
    g('d', '2026-12-10', { monto: 0.1, anulado: { motivo: 'x' } }), g('e', '2026-12-05', { moneda: 'USD', monto: 7, ownerId: null })];
  const ids = (filtro) => gastosDelMes(gastos, '2026-12', filtro).map((x) => x.id);
  test('por fecha del gasto, el más nuevo primero, con los anulados', () => {
    expect(ids()).toEqual(['b', 'd', 'e', 'a']);
    expect(gastosDelMes(gastos, '2026-11').map((x) => x.id)).toEqual(['c']);
  });
  test('filtro por propiedad y por propietario', () => {
    expect(ids({ propertyId: 'pr2' })).toEqual(['b']);
    expect(ids({ ownerId: 'ana' })).toEqual(['d', 'a']);
    expect(ids({ ownerId: SIN_PROPIETARIO })).toEqual(['e']);
    expect(ids({ ownerId: 'ana', propertyId: 'pr2' })).toEqual([]);
  });
  test('el total no cuenta los anulados y separa pesos de dólares', () => {
    expect(totalGastos(gastosDelMes(gastos, '2026-12'))).toEqual({ ARS: 100.2, USD: 7 });
    expect(totalGastos([])).toEqual({ ARS: 0, USD: 0 });
  });
});

describe('quién anula un gasto', () => {
  const g = (cuentaId, extra = {}) => ({ id: 'g', cuentaId, creadoPor: 'e', ...extra });
  test('el empleado solo si se pagó desde una cuenta que ve (también la caja chica)', () => {
    expect(puedeAnularGasto(g('bancouno'), cuentas, empleado)).toBe(true);
    expect(puedeAnularGasto(g('vieja'), cuentas, empleado)).toBe(true);
    expect(puedeAnularGasto(g('chica'), cuentas, empleado)).toBe(true);
    expect(puedeAnularGasto(g('grande'), cuentas, empleado)).toBe(false);
    expect(puedeAnularGasto(g('no-visible'), cuentas, empleado)).toBe(false);
  });
  test('el administrador, cualquiera; uno anulado no se anula de nuevo', () => {
    expect(puedeAnularGasto(g('grande'), cuentas, admin)).toBe(true);
    expect(puedeAnularGasto(g('bancouno', { anulado: { motivo: 'x' } }), cuentas, admin)).toBe(false);
  });
});
