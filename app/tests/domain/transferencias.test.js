import { describe, expect, test } from 'vitest';
import {
  anulables, idMitad, armarRetiroHonorarios, armarTransferencia, cuentasDestino, cuentasOrigen, porTitular, saldoCuenta, titularesParaTransferir,
} from '../../src/domain/caja.js';

const admin = { uid: 'a', rol: 'admin', activo: true };
const empleado = { uid: 'e', rol: 'empleado', activo: true };
const cta = (id, tipo, soloAdmin = false, moneda = 'ARS', activa = true) => ({ id, nombre: id, tipo, efectivo: tipo === 'efectivo', soloAdmin, moneda, activa });
const banco = cta('banco', 'banco');
const billetera = cta('billetera', 'billetera');
const chica = cta('chica', 'efectivo');
const grande = cta('grande', 'efectivo', true);
const dolares = cta('dolares', 'banco', false, 'USD');
const vieja = cta('vieja', 'banco', false, 'ARS', false);
const cuentas = [banco, billetera, chica, grande, dolares, vieja];

const mov = (id, cuentaId, tipo, monto, reparto, extra = {}) => ({
  id, cuentaId, moneda: 'ARS', tipo, monto, fecha: '2026-12-01',
  reparto: reparto.map(([titular, m]) => ({ titular, monto: m })), origen: { tipo: 'cobro', id }, ...extra,
});
// Ejemplo de Ana del diseño (sección 4)
const ejemplo = [
  mov('m1', 'banco', 'ingreso', 540000, [['prop:ana', 513000], ['honorarios', 27000]]),
  mov('m2', 'chica', 'ingreso', 300000, [['prop:ana', 285000], ['honorarios', 15000]]),
  mov('m3', 'billetera', 'egreso', 12000, [['prop:ana', 12000]]),
  mov('m4', 'banco', 'egreso', 30000, [['prop:ana', 30000]]),
];
const pedido = (extra) => ({ origen: banco, destino: grande, modo: 'titular', titular: 'prop:ana', movimientos: ejemplo, usuario: admin, fecha: '2026-12-04', transferenciaId: 't1', ...extra });
const aplicar = (t) => [...ejemplo, ...t.movimientos.map((m, i) => ({ id: 'n' + i, ...m }))];
const reparto = (t) => t.reparto.map((r) => [r.titular, r.monto]);

describe('transferencias', () => {
  test('lo de Ana pasa del banco a la caja grande', () => {
    const t = armarTransferencia(pedido());
    expect(t.monto).toBe(483000);
    const despues = aplicar(t);
    expect(porTitular(despues, 'banco')).toEqual([{ titular: 'honorarios', monto: 27000 }]);
    expect(porTitular(despues, 'grande')).toEqual([{ titular: 'prop:ana', monto: 483000 }]);
  });
  test('es un par egreso + ingreso con el mismo reparto y el mismo transferenciaId', () => {
    const [sale, entra] = armarTransferencia(pedido()).movimientos;
    expect(sale).toEqual({
      cuentaId: 'banco', moneda: 'ARS', tipo: 'egreso', monto: 483000, fecha: '2026-12-04', reparto: [{ titular: 'prop:ana', monto: 483000 }],
      origen: { tipo: 'transferencia', id: 't1', detalle: 'Transferencia' }, transferenciaId: 't1', soloAdmin: false, creadoPor: 'a',
    });
    expect(entra).toEqual({ ...sale, cuentaId: 'grande', tipo: 'ingreso', soloAdmin: true });
  });
  test('"todo" mueve lo de cada titular, incluidos los negativos, y el origen queda en cero', () => {
    const movs = [mov('a', 'banco', 'ingreso', 1000, [['prop:ana', 900], ['honorarios', 100]]), mov('b', 'banco', 'egreso', 200, [['prop:beto', 200]])];
    const t = armarTransferencia(pedido({ modo: 'todo', titular: undefined, destino: billetera, movimientos: movs }));
    expect(t.monto).toBe(800);
    expect(reparto(t)).toEqual([['prop:ana', 900], ['honorarios', 100], ['prop:beto', -200]]);
    expect(porTitular([...movs, ...t.movimientos], 'banco')).toEqual([]);
    expect(saldoCuenta([...movs, ...t.movimientos], 'billetera')).toBe(800);
  });
  test('"todo" necesita saldo mayor que cero', () => {
    expect(() => armarTransferencia(pedido({ modo: 'todo', origen: billetera, destino: banco }))).toThrow(/saldo/);
    const cero = [mov('a', 'banco', 'ingreso', 100, [['prop:ana', 100]]), mov('b', 'banco', 'egreso', 100, [['prop:beto', 100]])];
    expect(() => armarTransferencia(pedido({ modo: 'todo', movimientos: cero }))).toThrow(/saldo/);
  });
  test('los centavos del reparto suman exacto', () => {
    const movs = [mov('a', 'banco', 'ingreso', 0.3, [['prop:ana', 0.1], ['honorarios', 0.2]])];
    const t = armarTransferencia(pedido({ modo: 'todo', movimientos: movs }));
    expect(t.monto).toBe(0.3);
    expect(reparto(t)).toEqual([['prop:ana', 0.1], ['honorarios', 0.2]]);
  });
  test('"un titular" tiene que tener algo en el origen', () => {
    expect(() => armarTransferencia(pedido({ origen: billetera, destino: banco }))).toThrow(/no tiene/);
    expect(() => armarTransferencia(pedido({ titular: 'prop:otro' }))).toThrow(/no tiene/);
    expect(() => armarTransferencia(pedido({ titular: '' }))).toThrow(/de quién/);
  });
  test('"un monto": no supera lo del titular en el origen', () => {
    expect(armarTransferencia(pedido({ modo: 'monto', monto: 483000 })).monto).toBe(483000);
    expect(reparto(armarTransferencia(pedido({ modo: 'monto', monto: 1000.5 })))).toEqual([['prop:ana', 1000.5]]);
    expect(() => armarTransferencia(pedido({ modo: 'monto', monto: 483000.01 }))).toThrow(/supera/);
    expect(() => armarTransferencia(pedido({ modo: 'monto', monto: 0 }))).toThrow(/mayor que cero/);
    expect(() => armarTransferencia(pedido({ modo: 'monto', monto: -5 }))).toThrow(/mayor que cero/);
    expect(() => armarTransferencia(pedido({ modo: 'monto', monto: 10.005 }))).toThrow(/decimales/);
  });
  test('origen y destino distintos, de la misma moneda, y destino activo', () => {
    expect(() => armarTransferencia(pedido({ destino: banco }))).toThrow(/destino/);
    expect(() => armarTransferencia(pedido({ destino: dolares }))).toThrow(/destino/);
    expect(() => armarTransferencia(pedido({ destino: vieja }))).toThrow(/destino/);
    expect(() => armarTransferencia(pedido({ origen: undefined }))).toThrow(/origen/);
    expect(() => armarTransferencia(pedido({ destino: undefined }))).toThrow(/destino/);
    expect(() => armarTransferencia(pedido({ modo: 'otro' }))).toThrow(/qué pasar/);
  });
  test('el empleado: nunca desde efectivo, ni hacia una cuenta reservada, ni eligiendo Honorarios', () => {
    const e = (extra) => pedido({ usuario: empleado, destino: chica, ...extra });
    expect(armarTransferencia(e()).monto).toBe(483000);
    expect(() => armarTransferencia(e({ origen: chica, destino: banco }))).toThrow(/origen/);
    expect(() => armarTransferencia(e({ destino: grande }))).toThrow(/destino/);
    expect(() => armarTransferencia(e({ titular: 'honorarios' }))).toThrow(/de quién/);
    expect(() => armarTransferencia(e({ modo: 'monto', titular: 'honorarios', monto: 1 }))).toThrow(/de quién/);
    // "todo" mueve la cuenta entera tal cual está
    expect(armarTransferencia(e({ modo: 'todo' })).monto).toBe(510000);
  });
  test('cuentas que se ofrecen', () => {
    const movs = [...ejemplo, mov('v', 'vieja', 'ingreso', 5, [['sinAsignar', 5]])];
    const ids = (l) => l.map((c) => c.id).sort();
    expect(ids(cuentasOrigen(cuentas, admin, movs))).toEqual(['banco', 'billetera', 'chica', 'dolares', 'grande', 'vieja']);
    expect(ids(cuentasOrigen(cuentas, empleado, movs))).toEqual(['banco', 'billetera', 'dolares', 'vieja']);
    expect(ids(cuentasOrigen(cuentas, empleado, ejemplo))).toEqual(['banco', 'billetera', 'dolares']);
    expect(ids(cuentasDestino(cuentas, admin, banco))).toEqual(['billetera', 'chica', 'grande']);
    expect(ids(cuentasDestino(cuentas, empleado, banco))).toEqual(['billetera', 'chica']);
    expect(cuentasDestino(cuentas, admin, undefined)).toEqual([]);
  });
  test('titulares para elegir: solo con saldo a favor; Honorarios solo el administrador', () => {
    const movs = [...ejemplo, mov('n', 'banco', 'egreso', 10, [['prop:beto', 10]])];
    expect(titularesParaTransferir(movs, 'banco', true).map((f) => f.titular)).toEqual(['prop:ana', 'honorarios']);
    expect(titularesParaTransferir(movs, 'banco', false).map((f) => f.titular)).toEqual(['prop:ana']);
  });
});

describe('retiro de honorarios', () => {
  const retiro = (extra) => armarRetiroHonorarios({ cuenta: banco, monto: 27000, movimientos: ejemplo, usuario: admin, fecha: '2026-12-04', id: 'r1', ...extra });
  test('es un egreso solo de Honorarios', () => {
    expect(retiro()).toEqual({
      cuentaId: 'banco', moneda: 'ARS', tipo: 'egreso', monto: 27000, fecha: '2026-12-04', reparto: [{ titular: 'honorarios', monto: 27000 }],
      origen: { tipo: 'retiroHonorarios', id: 'r1', detalle: 'Retiro de honorarios' }, soloAdmin: false, creadoPor: 'a',
    });
  });
  test('no supera lo de Honorarios en esa cuenta', () => {
    expect(() => retiro({ monto: 27001 })).toThrow(/supera/);
    expect(() => retiro({ monto: 0 })).toThrow(/mayor que cero/);
    expect(() => retiro({ cuenta: billetera, monto: 1 })).toThrow(/no tiene/);
    expect(() => retiro({ cuenta: undefined })).toThrow(/cuenta/);
  });
  test('solo el administrador', () => {
    expect(() => retiro({ usuario: empleado })).toThrow(/administrador/);
  });
});

describe('anular desde Caja', () => {
  const par = (extra) => armarTransferencia(pedido(extra)).movimientos.map((m) => ({ id: idMitad(m), ...m }));
  const ids = (l) => l.map((m) => m.id);
  test('una transferencia anula sus dos mitades, desde cualquiera', () => {
    const [sale, entra] = par();
    expect(anulables(sale, [sale, entra], cuentas, admin)).toEqual(ids([sale, entra]));
    expect(anulables(entra, [sale, entra], cuentas, admin)).toEqual(ids([sale, entra]));
  });
  test('sin las dos mitades a la vista, o ya anulada, no se anula', () => {
    const [sale, entra] = par();
    expect(anulables(sale, [sale], cuentas, admin)).toBe(null);
    const anulado = { ...sale, anulado: { por: 'a' } };
    expect(anulables(anulado, [anulado, entra], cuentas, admin)).toBe(null);
  });
  test('el empleado: solo si ninguna mitad es un egreso en efectivo ni está en una cuenta reservada', () => {
    const suya = par({ usuario: empleado, destino: chica });
    expect(anulables(suya[0], suya, cuentas, empleado)).toEqual(ids(suya));
    const deCaja = par({ origen: chica, destino: banco });
    expect(anulables(deCaja[1], deCaja, cuentas, empleado)).toBe(null);
    const aGrande = par();
    expect(anulables(aGrande[0], aGrande, cuentas, empleado)).toBe(null);
  });
  test('un retiro de honorarios lo anula solo el administrador; cobros y saldos iniciales no se anulan acá', () => {
    const r = { id: 'r', ...armarRetiroHonorarios({ cuenta: banco, monto: 1, movimientos: ejemplo, usuario: admin, fecha: '2026-12-04', id: 'r' }) };
    expect(anulables(r, [r], cuentas, admin)).toEqual(['r']);
    expect(anulables(r, [r], cuentas, empleado)).toBe(null);
    expect(anulables(ejemplo[0], ejemplo, cuentas, admin)).toBe(null);
  });
});
