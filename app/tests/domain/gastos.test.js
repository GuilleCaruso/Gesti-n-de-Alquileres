import { describe, expect, test } from 'vitest';
import { agruparGastos, armarGasto, armarGastosComplejo, detalleDelGrupo, faltaRepartir, MAX_COMPLEJO, partesIguales, textoFalta, contratoDeLaFecha, cuentasDeGasto, gastosDelMes, puedeAnularGasto, SIN_PROPIETARIO, TIPOS_GASTO, totalGastos } from '../../src/domain/gastos.js';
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

describe('servicios de complejo', () => {
  const props = [1, 2, 3, 4].map((n) => ({ id: 'pr' + n, direccion: 'Mitre 1200 ' + n, ownerId: 'ana' }));
  const complejo = (montos, extra = {}) => {
    const { gastoId, movimientoId, propiedad, monto, ...comun } = pedido();
    return armarGastosComplejo({ ...comun, detalle: '', grupoComplejo: 'gr1', ownerId: 'ana', total: montos.reduce((s, m) => s + m, 0),
      partes: montos.map((m, i) => ({ propiedad: props[i], monto: m, gastoId: 'g' + i, movimientoId: 'm' + i })), ...extra });
  };
  test('partes iguales en centavos: la última absorbe la diferencia', () => {
    expect(partesIguales(80000, 4)).toEqual([20000, 20000, 20000, 20000]);
    expect(partesIguales(100, 3)).toEqual([33.33, 33.33, 33.34]);
    expect(partesIguales(0.05, 3)).toEqual([0.01, 0.01, 0.03]);
    expect(partesIguales(1234.56, 1)).toEqual([1234.56]);
    expect(partesIguales(100, 0)).toEqual([]);
    for (const [total, n] of [[100, 3], [99999.99, 7], [1000000.01, 17]]) expect(faltaRepartir(total, partesIguales(total, n))).toBe(0);
  });
  test('un gasto con su movimiento por propiedad, unidos por el grupo, con "(n de m)"', () => {
    const r = complejo([20000, 20000, 20000, 20000], { tipo: 'Agua' });
    expect(r.map((x) => x.gasto.detalle)).toEqual(['Servicios de complejo (1 de 4)', 'Servicios de complejo (2 de 4)', 'Servicios de complejo (3 de 4)', 'Servicios de complejo (4 de 4)']);
    r.forEach((x, i) => {
      expect(x.gasto).toMatchObject({ grupoComplejo: 'gr1', propertyId: props[i].id, ownerId: 'ana', aCargo: 'propietario', monto: 20000, movimientoId: 'm' + i });
      expect(x.gasto).not.toHaveProperty('periodoCargo');
      expect(x.movimiento).toMatchObject({ tipo: 'egreso', monto: 20000, reparto: [{ titular: 'prop:ana', monto: 20000 }], origen: { tipo: 'gasto', id: 'g' + i, detalle: 'Agua – ' + props[i].direccion }, propertyId: props[i].id });
    });
  });
  test('con detalle escrito y una sola propiedad', () => {
    expect(complejo([500], { detalle: ' Complejo Mitre 1200 ' }).map((x) => x.gasto.detalle)).toEqual(['Complejo Mitre 1200 (1 de 1)']);
  });
  test('partes corregidas a mano que no suman: no deja y dice cuánto falta o sobra', () => {
    expect(() => complejo([10, 20], { total: 40.5 })).toThrow('Faltan $ 10,50 para llegar al monto total');
    expect(() => complejo([10, 20], { total: 25 })).toThrow('Sobran $ 5 para llegar al monto total');
    expect(complejo([10, 20.5], { total: 30.5 }).map((x) => x.gasto.monto)).toEqual([10, 20.5]);
    expect(textoFalta(0)).toBe('');
  });
  test('una parte en cero, vacía o negativa no se guarda aunque la suma dé', () => {
    expect(() => complejo([100, 0])).toThrow(/mayor que cero para Mitre 1200 2/);
    expect(() => complejo([100, NaN], { total: 100 })).toThrow(/mayor que cero/);
    expect(() => complejo([150, -50])).toThrow(/mayor que cero/);
  });
  test('en dólares: todas las partes en la moneda de la cuenta', () => {
    const r = complejo(partesIguales(100, 3), { cuenta: billetera, total: 100 });
    expect(r.flatMap((x) => [x.gasto.moneda, x.movimiento.moneda])).toEqual(Array(6).fill('USD'));
    expect(() => complejo([10], { cuenta: billetera, total: 11 })).toThrow('Faltan US$ 1');
  });
  test('valida propietario, propiedades, cuenta y el tope del lote', () => {
    expect(() => complejo([10], { ownerId: '' })).toThrow(/propietario/);
    expect(() => complejo([10], { ownerId: 'beto' })).toThrow(/ya no es de ese propietario/);
    expect(() => complejo([], { total: 10 })).toThrow(/al menos una propiedad/);
    expect(() => complejo([10], { cuenta: grande, usuario: admin })).toThrow(/cuenta/);
    expect(() => complejo([10], { fecha: '2026-11-30' })).toThrow(/desde el/);
    const muchas = Array.from({ length: MAX_COMPLEJO + 1 }, (_, i) => ({ propiedad: props[0], monto: 1, gastoId: 'g' + i, movimientoId: 'm' + i }));
    expect(() => complejo([1], { partes: muchas, total: muchas.length })).toThrow(/hasta 17 propiedades/);
  });
  test('el historial junta los del mismo pago, en orden, y deja sueltos los demás', () => {
    const suelto = { id: 'x', detalle: '' };
    const g = (n) => ({ id: 'g' + n, grupoComplejo: 'gr1', detalle: `Mitre (${n} de 10)` });
    expect(agruparGastos([g(10), suelto, g(2), g(1)]).map((l) => l.map((x) => x.id))).toEqual([['g1', 'g2', 'g10'], ['x']]);
    expect(detalleDelGrupo(g(10))).toBe('Mitre');
  });
});
