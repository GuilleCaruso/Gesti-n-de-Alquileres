import { describe, expect, test } from 'vitest';
import { anulables, armarTransferencia, porTitular, saldoCuenta } from '../../src/domain/caja.js';
import { estadoArreglo } from '../../src/domain/arreglos.js';
import { armarAnulacion, armarDeshacerPago, diferenciaPendiente, armarLiquidacion, armarPago, cuentasParaPagar, puedeAnular, puedeDeshacerPago, puedePagar } from '../../src/domain/liquidaciones.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';

const admin = { uid: 'a', rol: 'admin', activo: true };
const empleado = { uid: 'e', rol: 'empleado', activo: true };
const cta = (id, nombre, orden, extra = {}) => ({ id, nombre, orden, tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
const cuentas = [
  cta('banco', 'Banco 1', 1), cta('chica', 'Caja chica', 2, { efectivo: true, tipo: 'efectivo' }), cta('billetera', 'Billetera', 3),
  cta('grande', 'Caja grande', 4, { efectivo: true, tipo: 'efectivo', soloAdmin: true }), cta('usd', 'Dólares', 5, { moneda: 'USD' }), cta('vieja', 'Cerrada', 6, { activa: false }),
];
let n = 0;
const mov = (cuentaId, tipo, reparto, origen) => ({
  id: 'm' + ++n, cuentaId, moneda: 'ARS', tipo, monto: reparto.reduce((s, [, m]) => s + m, 0), fecha: '2026-12-02',
  reparto: reparto.map(([titular, monto]) => ({ titular, monto })), origen: { tipo: origen, id: 'x', detalle: 'x' }, soloAdmin: cuentaId === 'grande',
});
function escenario() {
  const movs = [
    mov('banco', 'ingreso', [['prop:ana', 513000], ['honorarios', 27000]], 'cobro'),
    mov('chica', 'ingreso', [['prop:ana', 285000], ['honorarios', 15000]], 'cobro'),
    mov('billetera', 'egreso', [['prop:ana', 12000]], 'gasto'),
    mov('banco', 'egreso', [['prop:ana', 30000]], 'arreglo'),
  ];
  const { id, liquidacion } = armarLiquidacion({ ownerId: 'ana', movimientos: movs, contratos: [], liquidaciones: [], usuario: admin, fecha: '2026-12-05' });
  // "lo de Ana" pasa del banco a la caja grande
  movs.push(...armarTransferencia({ origen: cuentas[0], destino: cuentas[3], modo: 'titular', titular: 'prop:ana', movimientos: movs, usuario: admin, fecha: '2026-12-05', transferenciaId: 't' })
    .movimientos.map((m, i) => ({ ...m, id: 't' + i })));
  return { movs, l: { id, ...liquidacion } };
}
const pagar = (l, lineas, extra = {}) => armarPago({
  liquidacion: l, liquidaciones: [l], lineas: lineas.map(([cuentaId, monto], i) => ({ cuentaId, monto, movimientoId: `p${l.pagos.length + i}` })),
  cuentas, nombre: 'Ana Ejemplo', usuario: admin, fecha: '2026-12-06', fechaArranque: '2026-12-01', hoy: '2026-12-07', ...extra,
});
const aplicar = (movs, l, r) => ({ movs: [...movs, ...r.movimientos.map((m) => ({ id: m.id, ...m.data }))], l: { ...l, ...r.cambios } });
const sumaCuentas = (movs) => cuentas.reduce((s, c) => s + Math.round((porTitular(movs, c.id).find((f) => f.titular === 'prop:ana')?.monto || 0) * 100), 0) / 100;

describe('registrar un pago', () => {
  test('cada línea es un egreso de su cuenta con la parte del propietario', () => {
    const { l } = escenario();
    const r = pagar(l, [['grande', 483000]]);
    expect(r.cambios).toEqual({ estado: 'Pagada parcial', pagos: [{ fecha: '2026-12-06', cuentaId: 'grande', moneda: 'ARS', monto: 483000, movimientoId: 'p0', por: 'a' }] });
    expect(r.movimientos).toEqual([{ id: 'p0', data: {
      cuentaId: 'grande', moneda: 'ARS', tipo: 'egreso', monto: 483000, fecha: '2026-12-06', reparto: [{ titular: 'prop:ana', monto: 483000 }],
      origen: { tipo: 'liquidacion', id: '1', detalle: 'Liquidación N° 0001 – Ana Ejemplo' }, soloAdmin: true, creadoPor: 'a',
    } }]);
  });
  test('en dos partes: Pagada parcial → Pagada, el saldo baja a cero y sigue siendo la suma de las cuentas', () => {
    let { movs, l } = escenario();
    ({ movs, l } = aplicar(movs, l, pagar(l, [['grande', 483000]])));
    expect([l.estado, saldoPropietario('ana', movs, [l]).ARS, sumaCuentas(movs)]).toEqual(['Pagada parcial', 273000, 273000]);
    ({ movs, l } = aplicar(movs, l, pagar(l, [['chica', 273000]])));
    expect([l.estado, l.pagos.length, saldoPropietario('ana', movs, [l]).ARS, sumaCuentas(movs)]).toEqual(['Pagada', 2, 0, 0]);
    expect([saldoCuenta(movs, 'grande'), porTitular(movs, 'chica').find((f) => f.titular === 'prop:ana').monto]).toEqual([0, 12000]);
  });
  test('en un solo paso desde dos cuentas', () => {
    const { l } = escenario();
    const r = pagar(l, [['grande', 483000], ['chica', 273000]]);
    expect([r.cambios.estado, r.movimientos.length]).toEqual(['Pagada', 2]);
  });
  test('no deja pagar de más, ni cuentas o montos inválidos', () => {
    const { l } = escenario();
    expect(() => pagar(l, [['grande', 483000], ['chica', 273000.01]])).toThrow(/más que lo pendiente/);
    expect(() => pagar(l, [['usd', 1]])).toThrow(/más que lo pendiente/);
    expect(() => pagar(l, [])).toThrow(/al menos/);
    expect(() => pagar(l, [['grande', 0]])).toThrow(/mayor que cero/);
    expect(() => pagar(l, [['grande', 1.005]])).toThrow(/decimales/);
    expect(() => pagar(l, [['nada', 1]])).toThrow(/cuenta/);
    expect(() => pagar(l, [['grande', 1], ['grande', 1], ['grande', 1], ['grande', 1], ['grande', 1]])).toThrow(/Hasta 4/);
  });
  test('la fecha va desde el arranque y desde la liquidación hasta hoy', () => {
    const { l } = escenario();
    expect(() => pagar(l, [['grande', 1]], { fecha: '2026-12-04' })).toThrow(/anterior a la de la liquidación/);
    expect(() => pagar(l, [['grande', 1]], { fecha: '2026-12-08' })).toThrow(/posterior a hoy/);
    expect(() => pagar(l, [['grande', 1]], { fechaArranque: undefined })).toThrow(/fecha de arranque/);
  });
  test('solo el administrador, y solo en la última vigente', () => {
    const { l } = escenario();
    expect(() => pagar(l, [['grande', 1]], { usuario: empleado })).toThrow(/administrador/);
    const posterior = { ...l, id: '2', numero: 2 };
    expect(() => pagar(l, [['grande', 1]], { liquidaciones: [l, posterior] })).toThrow(/N° 0002/);
    expect(puedePagar(l, [l, posterior], admin)).toBe(false);
    expect(puedePagar(posterior, [l, posterior], admin)).toBe(true);
    expect(puedePagar(l, [l], empleado)).toBe(false);
    expect(puedePagar({ ...l, estado: 'Pagada' }, [l], admin)).toBe(false);
    expect(puedePagar({ ...l, totales: { ARS: { neto: -5 }, USD: { neto: 0 } } }, [l], admin)).toBe(false);
  });
  test('las cuentas para pagar: primero donde tiene plata, de las monedas pendientes', () => {
    const { movs, l } = escenario();
    expect(cuentasParaPagar(l, movs, cuentas).map((x) => [x.cuenta.id, x.tiene])).toEqual([['grande', 483000], ['chica', 285000], ['banco', 0], ['billetera', -12000]]);
  });
});

describe('deshacer y anular', () => {
  test('deshacer saca el último pago y anula su movimiento', () => {
    let { movs, l } = escenario();
    ({ movs, l } = aplicar(movs, l, pagar(l, [['grande', 483000], ['chica', 273000]])));
    const r = armarDeshacerPago(l, [l], admin);
    expect([r.movimientoId, r.pago.monto, r.cambios.estado, r.cambios.pagos.length]).toEqual(['p1', 273000, 'Pagada parcial', 1]);
    movs = movs.map((m) => (m.id === 'p1' ? { ...m, anulado: { motivo: 'x' } } : m));
    l = { ...l, ...r.cambios };
    expect([saldoPropietario('ana', movs, [l]).ARS, sumaCuentas(movs)]).toEqual([273000, 273000]);
    expect(armarDeshacerPago(l, [l], admin).cambios).toEqual({ estado: 'Emitida', pagos: [] });
  });
  test('quién y cuándo se puede', () => {
    const { l } = escenario();
    const pagada = { ...l, estado: 'Pagada parcial', pagos: [{ movimientoId: 'p0', monto: 1 }] };
    const posterior = { ...l, id: '2', numero: 2 };
    expect([puedeDeshacerPago(pagada, [pagada], admin), puedeDeshacerPago(l, [l], admin), puedeDeshacerPago(pagada, [pagada, posterior], admin), puedeDeshacerPago(pagada, [pagada], empleado)]).toEqual([true, false, false, false]);
    expect([puedeAnular(l, [l], admin), puedeAnular(pagada, [pagada], admin), puedeAnular(l, [l, posterior], admin), puedeAnular(l, [l], empleado)]).toEqual([true, false, false, false]);
    expect(armarAnulacion(l, [l], admin)).toEqual({ estado: 'Anulada' });
    expect(() => armarAnulacion(pagada, [pagada], admin)).toThrow(/pagos/);
    expect(() => armarAnulacion(l, [l, posterior], admin)).toThrow(/N° 0002/);
    expect(() => armarDeshacerPago(l, [l], admin)).toThrow(/no tiene pagos/);
    expect(() => armarDeshacerPago({ ...l, estado: 'Anulada', anulada: {}, pagos: [{}] }, [l], admin)).toThrow(/anulada/);
  });
  test('anulada, sus movimientos vuelven a quedar sin liquidar', () => {
    const { movs, l } = escenario();
    const anulada = { ...l, estado: 'Anulada', anulada: { motivo: 'x' } };
    expect(armarLiquidacion({ ownerId: 'ana', movimientos: movs, contratos: [], liquidaciones: [anulada], usuario: admin, fecha: '2026-12-07' }).liquidacion.movimientos).toHaveLength(4);
  });
  test('el movimiento de un pago no se anula desde Caja y bancos', () => {
    const { movs, l } = escenario();
    const { movimientos } = pagar(l, [['grande', 1]]);
    const pago = { id: 'p0', ...movimientos[0].data };
    expect(anulables(pago, [...movs, pago], cuentas, admin)).toBe(null);
  });
});

describe('un arreglo del propietario figura Liquidado', () => {
  const a = { etapa: 'Arreglado', pagaQuien: 'propietario', movimientoId: 'm9', ownerId: 'ana' };
  const l = (numero, estado, neto, movimientos = [], extra = {}) => ({ id: String(numero), ownerId: 'ana', numero, estado, movimientos, pagos: [], totales: { ARS: { neto }, USD: { neto: 0 } }, ...extra });
  const pagado = (liquidaciones) => /^Liquidado en la N° 000\d$/.test(estadoArreglo(a, { liquidaciones }));
  test('cuando su liquidación queda pagada, o quedó en cero', () => {
    expect(pagado([l(1, 'Emitida', 100, ['m9'])])).toBe(false);
    expect(pagado([l(1, 'Pagada parcial', 100, ['m9'])])).toBe(false);
    expect(pagado([l(1, 'Pagada', 100, ['m9'])])).toBe(true);
    expect(pagado([l(1, 'Emitida', 0, ['m9'])])).toBe(true);
    expect(pagado([l(1, 'Emitida', -5, ['m9'])])).toBe(false);
  });
  test('o cuando se paga una posterior suya, que arrastró el saldo', () => {
    const primera = l(1, 'Emitida', -5, ['m9']);
    expect(pagado([primera, l(2, 'Pagada', 50)])).toBe(true);
    expect(pagado([primera, l(2, 'Pagada', 50, [], { ownerId: 'beto' })])).toBe(false);
    expect(pagado([primera, l(2, 'Anulada', 50, [], { anulada: {} })])).toBe(false);
    expect(pagado([l(1, 'Anulada', 100, ['m9'], { anulada: {} }), l(2, 'Pagada', 100)])).toBe(false);
  });
});

describe('antes de pagar: lo que dice la liquidación contra los movimientos', () => {
  test('una liquidación sana coincide, también con pagos hechos', () => {
    const { movs, l } = escenario();
    expect(diferenciaPendiente(l, [l], movs)).toBe(null);
    const p = aplicar(movs, l, pagar(l, [['grande', 483000]]));
    expect(diferenciaPendiente(p.l, [p.l], p.movs)).toBe(null);
  });
  test('un neto inflado se detecta: se informa lo que dan los movimientos', () => {
    const { movs, l } = escenario();
    const inflada = { ...l, totales: { ...l.totales, ARS: { ...l.totales.ARS, neto: 9999999 } } };
    expect(diferenciaPendiente(inflada, [inflada], movs)).toEqual({ ARS: 756000, USD: 0 });
  });
  test('un movimiento anulado después de emitir también', () => {
    const { movs, l } = escenario();
    const sin = movs.map((m) => (m.id === l.movimientos[0] ? { ...m, anulado: { por: 'a' } } : m));
    expect(diferenciaPendiente(l, [l], sin)).toEqual({ ARS: 756000 - 513000, USD: 0 });
  });
  test('la segunda liquidación cuenta lo que arrastra de la primera; lo cargado después no entra', () => {
    const { movs, l } = escenario();
    const nuevos = [...movs, mov('banco', 'ingreso', [['prop:ana', 1000]], 'cobro')];
    const { id, liquidacion } = armarLiquidacion({ ownerId: 'ana', movimientos: nuevos, contratos: [], liquidaciones: [l], usuario: admin, fecha: '2026-12-06' });
    const l2 = { id, ...liquidacion };
    const despues = [...nuevos, mov('banco', 'ingreso', [['prop:ana', 5000]], 'cobro')];
    expect(diferenciaPendiente(l2, [l, l2], despues)).toBe(null);
  });
});
