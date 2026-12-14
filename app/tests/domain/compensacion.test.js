import { describe, expect, test } from 'vitest';
import { anulables, armarTransferencia, porTitular, saldoCuenta } from '../../src/domain/caja.js';
import { compensacionEntreCuentas } from '../../src/domain/compensacion.js';
import { armarDeshacerPago, armarLiquidacion, armarPago } from '../../src/domain/liquidaciones.js';
import { saldoPorCuentas, saldoPropietario } from '../../src/domain/propietarios.js';
import { porPagarAPropietarios } from '../../src/domain/inicio.js';
import { hojasResumen, resumenCuentas } from '../../src/domain/resumen.js';

const admin = { uid: 'a', rol: 'admin', activo: true };
const empleado = { uid: 'e', rol: 'empleado', activo: true };
const cta = (id, nombre, orden, extra = {}) => ({ id, nombre, orden, tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
const cuentas = [
  cta('bbva', 'Banco A', 1), cta('icbc', 'Banco B', 2), cta('billetera', 'Billetera', 3),
  cta('grande', 'Caja grande', 4, { efectivo: true, tipo: 'efectivo', soloAdmin: true }), cta('usd1', 'Dólares 1', 5, { moneda: 'USD' }), cta('usd2', 'Dólares 2', 6, { moneda: 'USD' }),
];
let n = 0;
const mov = (cuentaId, tipo, monto, origen = 'cobro', titular = 'prop:ana') => ({
  id: 'm' + ++n, cuentaId, moneda: cuentaId.startsWith('usd') ? 'USD' : 'ARS', tipo, monto, fecha: '2026-12-02', reparto: [{ titular, monto }],
  origen: { tipo: origen, id: 'x', detalle: 'x' }, soloAdmin: cuentaId === 'grande',
});
function emitir(movs) {
  const { id, liquidacion } = armarLiquidacion({ ownerId: 'ana', movimientos: movs, contratos: [], liquidaciones: [], usuario: admin, fecha: '2026-12-05' });
  return { id, ...liquidacion };
}
let pagos = 0;
const pagar = (movs, l, lineas) => {
  const r = armarPago({
    liquidacion: l, liquidaciones: [l], lineas: lineas.map(([cuentaId, monto]) => ({ cuentaId, monto, movimientoId: `p${++pagos}` })),
    cuentas, nombre: 'Ana Ejemplo', usuario: admin, fecha: '2026-12-06', fechaArranque: '2026-12-01', hoy: '2026-12-07', movimientos: movs,
  });
  return { r, movs: [...movs, ...[...r.movimientos, ...r.compensaciones].map((m) => ({ id: m.id, ...m.data }))], l: { ...l, ...r.cambios } };
};
const deshacer = (movs, l) => {
  const a = armarDeshacerPago(l, [l], admin);
  const anular = new Set([a.movimientoId, ...a.compensaciones]);
  return { movs: movs.map((m) => (anular.has(m.id) ? { ...m, anulado: { por: 'a' } } : m)), l: { ...l, ...a.cambios } };
};
const deAna = (movs, cuentaId) => porTitular(movs, cuentaId).find((f) => f.titular === 'prop:ana')?.monto || 0;
const comp = (movs, cuentaId) => porTitular(movs, cuentaId).find((f) => f.titular === 'compensacion')?.monto || 0;
const foto = (movs) => cuentas.map((c) => [c.id, saldoCuenta(movs, c.id), deAna(movs, c.id), comp(movs, c.id)]);

describe('pagar desde una cuenta donde el propietario no tiene plata', () => {
  const ejemplo = () => {
    const movs = [mov('bbva', 'ingreso', 300000)];
    return { movs, l: emitir(movs) };
  };

  test('el ejemplo de Ana: queda en 0 en las dos, los bancos como en la realidad y el banco A le debe al B', () => {
    const { movs, l } = ejemplo();
    const p = pagar(movs, l, [['icbc', 300000]]);
    expect([deAna(p.movs, 'bbva'), deAna(p.movs, 'icbc')]).toEqual([0, 0]);
    expect([saldoCuenta(p.movs, 'bbva'), saldoCuenta(p.movs, 'icbc')]).toEqual([300000, -300000]);
    expect([comp(p.movs, 'bbva'), comp(p.movs, 'icbc')]).toEqual([300000, -300000]);
    expect(compensacionEntreCuentas(cuentas, p.movs)).toEqual([{ de: 'bbva', a: 'icbc', monto: 300000, moneda: 'ARS' }]);
    expect([p.l.estado, saldoPropietario('ana', p.movs, [p.l]).ARS, porPagarAPropietarios(p.movs).ARS]).toEqual(['Pagada', 0, 0]);
    expect(saldoPorCuentas('ana', p.movs, cuentas, admin, { ARS: 0, USD: 0 })).toEqual([]);
  });

  test('los movimientos de compensación no mueven plata y quedan atados a su pago', () => {
    const { movs, l } = ejemplo();
    const { r } = pagar(movs, l, [['icbc', 300000]]);
    const egreso = r.movimientos[0].id;
    expect(r.compensaciones.map((m) => m.id).sort()).toEqual([`${egreso}-c-bbva`, `${egreso}-c-icbc`]);
    expect(r.cambios.pagos[0].compensaciones).toEqual(r.compensaciones.map((m) => m.id));
    expect(r.compensaciones.find((m) => m.data.cuentaId === 'bbva').data).toEqual({
      cuentaId: 'bbva', moneda: 'ARS', tipo: 'ingreso', monto: 0, fecha: '2026-12-06',
      reparto: [{ titular: 'prop:ana', monto: -300000 }, { titular: 'compensacion', monto: 300000 }],
      origen: { tipo: 'compensacion', id: '1', pago: egreso, detalle: 'Liquidación N° 0001 – Ana Ejemplo' }, soloAdmin: false, creadoPor: 'a',
    });
  });

  test('deshacer el pago deja todo como antes', () => {
    const { movs, l } = ejemplo();
    const p = pagar(movs, l, [['icbc', 300000]]);
    const d = deshacer(p.movs, p.l);
    expect(foto(d.movs)).toEqual(foto(movs));
    expect([d.l.estado, d.l.pagos]).toEqual(['Emitida', []]);
    expect(compensacionEntreCuentas(cuentas, d.movs)).toEqual([]);
  });

  test('pagando desde donde tiene la plata no se anota nada', () => {
    const { movs, l } = ejemplo();
    const { r } = pagar(movs, l, [['bbva', 300000]]);
    expect(r.compensaciones).toEqual([]);
    expect('compensaciones' in r.cambios.pagos[0]).toBe(false);
  });

  test('pago parcial: solo se cubre el negativo que dejó la línea', () => {
    const { movs, l } = ejemplo();
    const p = pagar(movs, l, [['icbc', 100000]]);
    expect([deAna(p.movs, 'bbva'), deAna(p.movs, 'icbc'), comp(p.movs, 'bbva'), comp(p.movs, 'icbc')]).toEqual([200000, 0, 100000, -100000]);
  });

  test('el pago parcial no toca un desbalance anterior de otra cuenta; al quedar en 0 se cierra todo', () => {
    const movs = [mov('bbva', 'ingreso', 100000), mov('icbc', 'ingreso', 50000), mov('billetera', 'egreso', 12000, 'gasto')];
    const p1 = pagar(movs, emitir(movs), [['icbc', 60000]]);
    expect([deAna(p1.movs, 'bbva'), deAna(p1.movs, 'icbc'), deAna(p1.movs, 'billetera')]).toEqual([90000, 0, -12000]);
    const p2 = pagar(p1.movs, p1.l, [['bbva', 78000]]);
    expect([deAna(p2.movs, 'bbva'), deAna(p2.movs, 'icbc'), deAna(p2.movs, 'billetera')]).toEqual([0, 0, 0]);
    expect(cuentas.map((c) => saldoCuenta(p2.movs, c.id)).slice(0, 3)).toEqual([22000, -10000, -12000]);
    // deshacer una vez vuelve exacto a lo que había después de la primera línea
    const d = deshacer(p2.movs, p2.l);
    expect(foto(d.movs)).toEqual(foto(p1.movs));
  });

  test('dos líneas en el mismo pago: cada una lleva la suya', () => {
    const movs = [mov('bbva', 'ingreso', 300000)];
    const p = pagar(movs, emitir(movs), [['icbc', 200000], ['billetera', 100000]]);
    expect(p.l.pagos.map((x) => x.compensaciones.length)).toEqual([2, 2]);
    expect(cuentas.map((c) => deAna(p.movs, c.id))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(compensacionEntreCuentas(cuentas, p.movs)).toEqual([{ de: 'bbva', a: 'icbc', monto: 200000, moneda: 'ARS' }, { de: 'bbva', a: 'billetera', monto: 100000, moneda: 'ARS' }]);
    const d = deshacer(p.movs, p.l);
    expect(compensacionEntreCuentas(cuentas, d.movs)).toEqual([{ de: 'bbva', a: 'icbc', monto: 200000, moneda: 'ARS' }]);
  });

  test('pesos y dólares no se mezclan', () => {
    const movs = [mov('bbva', 'ingreso', 1000), mov('usd1', 'ingreso', 500)];
    const p = pagar(movs, emitir(movs), [['usd2', 500]]);
    expect([deAna(p.movs, 'bbva'), deAna(p.movs, 'usd1'), deAna(p.movs, 'usd2')]).toEqual([1000, 0, 0]);
    expect(compensacionEntreCuentas(cuentas, p.movs)).toEqual([{ de: 'usd1', a: 'usd2', monto: 500, moneda: 'USD' }]);
  });

  test('el empleado ve solo sus cuentas: lo de una reservada figura como "Otras cuentas"', () => {
    const movs = [mov('bbva', 'ingreso', 300000)];
    const p = pagar(movs, emitir(movs), [['grande', 300000]]);
    const suyas = cuentas.filter((c) => !c.soloAdmin);
    expect(compensacionEntreCuentas(suyas, p.movs.filter((m) => !m.soloAdmin))).toEqual([{ de: 'bbva', a: null, monto: 300000, moneda: 'ARS' }]);
    expect(saldoPorCuentas('ana', p.movs.filter((m) => !m.soloAdmin), cuentas, empleado, { ARS: 0, USD: 0 })).toEqual([]);
  });

  test('transferir lo de "compensación" del banco que debe salda la deuda', () => {
    const movs = [mov('bbva', 'ingreso', 300000)];
    const p = pagar(movs, emitir(movs), [['icbc', 300000]]);
    const t = armarTransferencia({ origen: cuentas[0], destino: cuentas[1], modo: 'titular', titular: 'compensacion', movimientos: p.movs, usuario: admin, fecha: '2026-12-07', transferenciaId: 't' });
    const despues = [...p.movs, ...t.movimientos.map((m, i) => ({ ...m, id: 't' + i }))];
    expect([saldoCuenta(despues, 'bbva'), saldoCuenta(despues, 'icbc')]).toEqual([0, 0]);
    expect(compensacionEntreCuentas(cuentas, despues)).toEqual([]);
  });

  test('una compensación no se anula sola desde Caja', () => {
    const movs = [mov('bbva', 'ingreso', 300000)];
    const p = pagar(movs, emitir(movs), [['icbc', 300000]]);
    const c = p.movs.find((m) => m.origen.tipo === 'compensacion');
    expect(anulables(c, p.movs, cuentas, admin)).toBe(null);
  });

  test('si una línea compensara más de 8 cuentas no se registra: después no se podría deshacer', () => {
    const muchas = Array.from({ length: 10 }, (_, i) => cta('c' + i, 'Cuenta ' + i, i));
    const movs = muchas.slice(1).map((c) => mov(c.id, 'ingreso', 10000));
    const l = emitir(movs);
    const armar = () => armarPago({ liquidacion: l, liquidaciones: [l], lineas: [{ cuentaId: 'c0', monto: 90000, movimientoId: 'pm' }], cuentas: muchas, nombre: 'Ana', usuario: admin,
      fecha: '2026-12-06', fechaArranque: '2026-12-01', hoy: '2026-12-07', movimientos: movs });
    expect(armar).toThrow(/más de 8 cuentas/);
  });

  test('el Resumen del mes sigue cerrando y nombra la compensación', () => {
    const movs = [mov('bbva', 'ingreso', 300000)];
    const p = pagar(movs, emitir(movs), [['icbc', 300000]]);
    const r = resumenCuentas(cuentas, p.movs, '2026-12');
    expect(r.totales.ARS).toEqual({ inicio: 0, entradas: 300000, salidas: 300000, final: 0 });
    const hojas = hojasResumen({ cuentas, movimientos: p.movs, personas: [{ id: 'ana', nombre: 'Ana', apellido: 'Ejemplo' }], periodo: '2026-12' });
    const filas = hojas[1].data.filter((f) => String(f[5]).startsWith('Compensación'));
    expect(filas.map((f) => [f[3], f[4], f[5]])).toEqual([['Compensación', 0, 'Compensación – Liquidación N° 0001 – Ana Ejemplo'], ['Compensación', 0, 'Compensación – Liquidación N° 0001 – Ana Ejemplo']]);
    expect(hojas[2].data).toContainEqual(['Compensación', 'Banco A', 'Pesos', 300000]);
    expect(hojas[2].data).toContainEqual(['Total Compensación', '', 'Pesos', 0]);
  });
});
