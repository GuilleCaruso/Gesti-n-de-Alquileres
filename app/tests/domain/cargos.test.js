import { describe, expect, test } from 'vitest';
import { cargosDelMes, conCargos, mesConCobros, parteDeCargos } from '../../src/domain/cargos.js';
import { cobrosDelMes, deudas, estadoCobro } from '../../src/domain/consultas.js';
import { armarMovimientoCobro } from '../../src/domain/caja.js';
import { armarGasto, mesesParaCargo } from '../../src/domain/gastos.js';
import { pagoTotal } from '../../src/domain/negocio.js';

const HOY = '2026-12-20';
const contrato = {
  id: 'c1', propertyId: 'pr1', ownerId: 'ana', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: '2026-10-01', fin: '2027-09-30',
  deudaDesde: '2026-10', diaVencimiento: 10, honorarios: { tipo: 'porcentaje', valor: 5 },
};
const gasto = (id, monto, extra = {}) => ({ id, tipo: 'Luz', detalle: '', monto, moneda: 'ARS', fecha: '2026-12-02', ownerId: 'ana', contractId: 'c1', aCargo: 'inquilino', periodoCargo: '2026-12', ...extra });
const luz = gasto('g1', 12000);
const fuentes = (...gastos) => ({ gastos });
const pagado = (periodo, monto = 100000, extra = {}) => ({
  id: 'c1_' + periodo, contractId: 'c1', periodo, importe: 100000, expensas: 0, servicios: 0, moneda: 'ARS', estado: 'Pagado', pagado: monto,
  vencimiento: periodo + '-10', cobros: [{ fecha: periodo + '-05', monto }], ...extra,
});

describe('cargos del mes', () => {
  test('gastos a cargo del inquilino, de ese contrato y mes, sin los anulados', () => {
    const gastos = [luz, gasto('g2', 500, { tipo: 'Gas', detalle: 'bimestre 6' }), gasto('anulado', 1, { anulado: { motivo: 'x' } }),
      gasto('otroMes', 1, { periodoCargo: '2026-11' }), gasto('otroContrato', 1, { contractId: 'c2' }), gasto('delDueno', 1, { aCargo: 'propietario', periodoCargo: undefined })];
    expect(cargosDelMes('c1', '2026-12', gastos)).toEqual([
      { id: 'g1', origen: 'gasto', concepto: 'Luz', monto: 12000, ownerId: 'ana' },
      { id: 'g2', origen: 'gasto', concepto: 'Gas – bimestre 6', monto: 500, ownerId: 'ana' },
    ]);
    expect(cargosDelMes('c1', '2026-12')).toEqual([]);
  });
  test('el total del mes incluye los cargos', () => {
    const [p] = cobrosDelMes([contrato], [], '2026-12', HOY, fuentes(luz));
    expect(pagoTotal(p)).toBe(112000);
    expect(p.importe).toBe(100000);
  });
  test('sin cargos, el cobro queda igual que siempre', () => {
    const guardado = pagado('2026-12');
    expect(conCargos(guardado, fuentes())).toBe(guardado);
    expect(cobrosDelMes([contrato], [guardado], '2026-12', HOY, fuentes())).toEqual(cobrosDelMes([contrato], [guardado], '2026-12', HOY));
  });
});

describe('estado calculado con montos', () => {
  test('un mes pagado al que se le agrega un cargo vuelve a tener saldo', () => {
    const [p] = cobrosDelMes([contrato], [pagado('2026-12')], '2026-12', HOY, fuentes(luz));
    expect([p.estado, p.pagado, pagoTotal(p)]).toEqual(['Parcial', 100000, 112000]);
  });
  test('cobrado el cargo, vuelve a figurar pagado', () => {
    expect(conCargos(pagado('2026-12', 112000), fuentes(luz)).estado).toBe('Pagado');
  });
  test('sin pagos sigue pendiente (o vencido)', () => {
    const [p] = cobrosDelMes([contrato], [], '2026-12', HOY, fuentes(luz));
    expect(estadoCobro(p, HOY)).toBe('Vencido');
    expect(estadoCobro(p, '2026-12-01')).toBe('Pendiente');
  });
  test('un contrato finalizado sin registro del mes: queda un cobro solo con los cargos', () => {
    // finalizado antes de que venciera diciembre: de alquiler no debe nada
    const fin = { ...contrato, estado: 'Finalizado', deudaDesde: '2026-12', finalizadoEl: '2026-12-05' };
    const [p] = cobrosDelMes([fin], [], '2026-12', HOY, fuentes(luz));
    expect([p.id, p.importe, p.soloCargos, pagoTotal(p)]).toEqual(['c1_2026-12', 0, true, 12000]);
    expect(cobrosDelMes([fin], [], '2026-12', HOY)).toEqual([]);
  });
});

describe('deudores con cargos', () => {
  const saldos = (contratos, pagos, f) => deudas(contratos, pagos, HOY, f).map((x) => [x.contrato.id, x.saldo, x.items.map((i) => `${i.periodo}:${i.saldo}`).join()]);
  const alDia = [pagado('2026-10'), pagado('2026-11'), pagado('2026-12')];
  test('un cargo en un mes ya pagado lo vuelve deudor', () => {
    expect(saldos([contrato], alDia, fuentes())).toEqual([]);
    expect(saldos([contrato], alDia, fuentes(gasto('g', 700, { periodoCargo: '2026-11' })))).toEqual([['c1', 700, '2026-11:700']]);
  });
  test('en un mes impago suma al alquiler; un mes futuro todavía no cuenta', () => {
    expect(saldos([contrato], [pagado('2026-10'), pagado('2026-11')], fuentes(luz, gasto('f', 1, { periodoCargo: '2027-01' })))).toEqual([['c1', 112000, '2026-12:112000']]);
  });
  test('fuera del control de deuda: solo el cargo', () => {
    const c = { ...contrato, deudaDesde: '2026-12' };
    expect(saldos([c], [pagado('2026-12')], fuentes(gasto('g', 700, { periodoCargo: '2026-10' })))).toEqual([['c1', 700, '2026-10:700']]);
  });
  test('contrato finalizado: el cargo no desaparece', () => {
    // finalizado antes de que venciera diciembre: de alquiler no debe nada
    const fin = { ...contrato, estado: 'Finalizado', deudaDesde: '2026-12', finalizadoEl: '2026-12-05' };
    expect(saldos([fin], [], fuentes(luz))).toEqual([['c1', 12000, '2026-12:12000']]);
    expect(saldos([fin], [pagado('2026-12')], fuentes(luz))).toEqual([['c1', 12000, '2026-12:12000']]);
    expect(saldos([fin], [pagado('2026-12', 112000)], fuentes(luz))).toEqual([]);
    const medio = pagado('2026-11', 40000, { estado: 'Parcial' });
    expect(saldos([fin], [medio], fuentes(luz))).toEqual([['c1', 72000, '2026-11:60000,2026-12:12000']]);
  });
});

describe('cuánto de un pago va a cargos', () => {
  test('en el primer pago, en proporción entre la base y los cargos', () => {
    expect(parteDeCargos({ monto: 56000, base: 100000, cargos: 12000, pagadoYa: 0, cobros: [] })).toBe(6000);
    expect(parteDeCargos({ monto: 112000, base: 100000, cargos: 12000, pagadoYa: 0, cobros: [] })).toBe(12000);
  });
  test('cargo agregado a un mes ya pagado: todo el pago es del cargo', () => {
    expect(parteDeCargos({ monto: 5000, base: 100000, cargos: 12000, pagadoYa: 100000, cobros: [{ monto: 100000 }] })).toBe(5000);
  });
  test('el segundo pago reparte lo que falta de cada parte', () => {
    expect(parteDeCargos({ monto: 56000, base: 100000, cargos: 12000, pagadoYa: 56000, cobros: [{ monto: 56000, cargos: 6000 }] })).toBe(6000);
  });
  test('sin cargos, nada', () => {
    expect(parteDeCargos({ monto: 100, base: 100, cargos: 0, pagadoYa: 0, cobros: [] })).toBe(0);
  });
});

describe('reparto de un cobro con cargos', () => {
  const cuenta = { id: 'banco', moneda: 'ARS', soloAdmin: false };
  const mov = ({ c = contrato, monto, aCargos, cargos, cobros = [], previos = [] }) => armarMovimientoCobro({
    contrato: c, pago: { id: 'c1_2026-12', periodo: '2026-12', cobros }, previos, monto, fecha: HOY, cuenta, uid: 'u', aCargos, cargos,
  });
  const partes = (m) => Object.fromEntries(m.reparto.map((r) => [r.titular, r.monto]));
  const cargos = [{ id: 'g1', monto: 12000, ownerId: 'ana' }];
  test('porcentaje: los cargos no llevan honorarios', () => {
    expect(partes(mov({ monto: 112000, aCargos: 12000, cargos }))).toEqual({ 'prop:ana': 107000, honorarios: 5000 });
  });
  test('parcial: honorarios solo sobre la parte base', () => {
    expect(partes(mov({ monto: 56000, aCargos: 6000, cargos }))).toEqual({ 'prop:ana': 53500, honorarios: 2500 });
  });
  test('un pago que es solo del cargo no tiene honorarios', () => {
    expect(partes(mov({ monto: 12000, aCargos: 12000, cargos }))).toEqual({ 'prop:ana': 12000 });
  });
  test('monto fijo: se completa sobre la parte base', () => {
    const fijo = { ...contrato, honorarios: { tipo: 'fijo', valor: 50000 } };
    expect(partes(mov({ c: fijo, monto: 56000, aCargos: 36000, cargos: [{ id: 'g', monto: 36000, ownerId: 'ana' }] }))).toEqual({ 'prop:ana': 36000, honorarios: 20000 });
    expect(partes(mov({ c: fijo, monto: 12000, aCargos: 12000, cargos }))).toEqual({ 'prop:ana': 12000 });
  });
  test('cada cargo vuelve a quien lo adelantó, y la suma da exacta', () => {
    const varios = [{ id: 'a', monto: 100, ownerId: 'ana' }, { id: 'b', monto: 100, ownerId: 'beto' }, { id: 'c', monto: 100, ownerId: null }];
    const m = mov({ monto: 100, aCargos: 100, cargos: varios });
    expect(partes(m)).toEqual({ 'prop:ana': 33.33, 'prop:beto': 33.33, sinAsignar: 33.34 });
    expect(m.reparto.reduce((s, r) => s + Math.round(r.monto * 100), 0)).toBe(10000);
  });
  test('contrato sin propietario: la base queda sin asignar y el cargo vuelve a quien lo adelantó', () => {
    expect(partes(mov({ c: { ...contrato, ownerId: '' }, monto: 112000, aCargos: 12000, cargos }))).toEqual({ sinAsignar: 100000, 'prop:ana': 12000 });
  });
});

describe('gasto a cargo del inquilino', () => {
  const banco = { id: 'b', nombre: 'b', tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true };
  const pedido = (extra = {}) => ({
    gastoId: 'g1', movimientoId: 'm1', propiedad: { id: 'pr1', direccion: 'Calle Uno 100', ownerId: 'ana' }, contratos: [contrato], tipo: 'Luz', detalle: '', monto: 12000,
    fecha: '2026-12-02', cuenta: banco, obs: '', usuario: { uid: 'e', rol: 'empleado', activo: true }, fechaArranque: '2026-12-01', hoy: HOY,
    aCargo: 'inquilino', periodoCargo: '2026-12', ...extra,
  });
  test('guarda el contrato activo y el mes; el movimiento es el mismo que si pagara el propietario', () => {
    const { gasto: g, movimiento } = armarGasto(pedido());
    expect([g.aCargo, g.contractId, g.periodoCargo]).toEqual(['inquilino', 'c1', '2026-12']);
    expect(movimiento.reparto).toEqual([{ titular: 'prop:ana', monto: 12000 }]);
    expect(movimiento).toEqual(armarGasto(pedido({ aCargo: 'propietario' })).movimiento);
  });
  test('necesita contrato activo, un mes que se cobre y una cuenta de la moneda del contrato', () => {
    expect(() => armarGasto(pedido({ contratos: [] }))).toThrow(/contrato activo/);
    expect(() => armarGasto(pedido({ contratos: [{ ...contrato, estado: 'Finalizado' }] }))).toThrow(/contrato activo/);
    for (const periodoCargo of ['', '2026-09', '2027-10', 'cualquiera']) expect(() => armarGasto(pedido({ periodoCargo }))).toThrow(/mes/);
    expect(() => armarGasto(pedido({ cuenta: { ...banco, moneda: 'USD' } }))).toThrow(/pesos/);
    expect(() => armarGasto(pedido({ aCargo: 'otro' }))).toThrow(/paga/);
  });
  test('meses que se pueden elegir: desde que se controla la deuda hasta el fin; vencido sin renovar, hasta hoy', () => {
    const meses = mesesParaCargo(contrato, HOY);
    expect([meses[0], meses.at(-1), meses.length]).toEqual(['2026-10', '2027-09', 12]);
    expect(mesesParaCargo({ ...contrato, fin: '2026-11-30' }, HOY)).toEqual(['2026-10', '2026-11', '2026-12']);
  });
  test('un mes con cobros no deja anular el cargo', () => {
    expect(mesConCobros(null)).toBe(false);
    expect(mesConCobros({ estado: 'Pendiente', pagado: 0, cobros: [] })).toBe(false);
    expect(mesConCobros(pagado('2026-12'))).toBe(true);
    expect(mesConCobros({ pagado: 100 })).toBe(true);
  });
});
