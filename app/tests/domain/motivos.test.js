// Por qué no se puede anular, y qué pasa si ya estaba liquidado.
import { describe, expect, test } from 'vitest';
import { motivoNoAnularPago } from '../../src/domain/arreglos.js';
import { motivoNoAnulable } from '../../src/domain/caja.js';
import { motivoNoAnularRenglon } from '../../src/domain/familia.js';
import { motivoNoAnularGasto } from '../../src/domain/gastos.js';
import { avisoYaLiquidado, motivoNoAnularLiquidacion } from '../../src/domain/liquidaciones.js';

const ahora = new Date('2026-12-15T12:00:00-03:00');
const hoy = '2026-12-15T10:00:00-03:00';
const ayer = '2026-12-14T10:00:00-03:00';
const admin = { uid: 'a', rol: 'admin', activo: true };
const emp = { uid: 'e', rol: 'empleado', activo: true };
const cuentas = [{ id: 'chica', soloAdmin: false }, { id: 'grande', soloAdmin: true }];
const liq = (numero, extra = {}) => ({ id: 'l' + numero, numero, ownerId: 'ana', estado: 'Emitida', movimientos: [], pagos: [], liquidacionesAnteriores: [], totales: { ARS: { neto: 100 } }, ...extra });

describe('ya liquidado', () => {
  const personas = [{ id: 'ana', nombre: 'Ana', apellido: 'Ejemplo' }, { id: 'beto', nombre: 'Beto', apellido: 'Modelo' }];
  const cobro = { id: 'm1', tipo: 'ingreso', moneda: 'ARS', reparto: [{ titular: 'prop:ana', monto: 95000 }, { titular: 'honorarios', monto: 5000 }] };
  const quitados = [cobro, { ...cobro, id: 'm2' }];
  test('número, si está pagada y cuánto cambia el saldo', () => {
    const l = liq(12, { estado: 'Pagada', movimientos: ['m1'] });
    const t = avisoYaLiquidado(quitados, [l], personas);
    for (const x of ['0012', 'que está pagada.', 'no cambia', 'saldo de Ana Ejemplo baja $ 95.000', 'próxima']) expect(t).toContain(x);
    expect(avisoYaLiquidado([{ ...cobro, tipo: 'egreso' }], [{ ...l, estado: 'Emitida' }], personas)).toMatch(/todavía no se pagó.*sube \$ 95\.000/);
    expect(avisoYaLiquidado([{ ...cobro, reparto: [] }], [l], personas)).toContain('tampoco');
  });
  test('con plata de dos propietarios, en cada liquidación cuenta la suya', () => {
    const dos = { ...cobro, reparto: [...cobro.reparto, { titular: 'prop:beto', monto: 20000 }] };
    const t = avisoYaLiquidado([dos], [liq(12, { movimientos: ['m1'] }), liq(13, { ownerId: 'beto', movimientos: ['m1'] })], personas);
    expect(t).toContain('saldo de Ana Ejemplo baja $ 95.000');
    expect(t).toContain('saldo de Beto Modelo baja $ 20.000');
    expect(t).not.toContain('115.000');
  });
  test('nada si no entró o la liquidación se anuló', () => {
    expect(avisoYaLiquidado(quitados, [liq(12, { movimientos: ['otro'] })], personas)).toBe(null);
    expect(avisoYaLiquidado(quitados, [liq(12, { estado: 'Anulada', movimientos: ['m1'] })], personas)).toBe(null);
  });
});

describe('por qué no se puede', () => {
  const g = { creadoPor: 'e', creadoEn: hoy, cuentaId: 'chica', movimientoId: 'm1' };
  test('gastos', () => {
    const m = (x, u = emp) => motivoNoAnularGasto({ ...g, ...x }, cuentas, u, ahora);
    expect(m({})).toBe(null);
    expect(m({ anulado: true, creadoPor: 'x' })).toBe(null);
    expect(m({ creadoPor: 'x' })).toContain('Lo cargó otra persona');
    expect(m({ creadoEn: ayer })).toBe('Es de otro día: lo anula el administrador.');
    expect(m({ cuentaId: 'grande' })).toContain('solo el administrador');
    expect(m({ creadoPor: 'x', creadoEn: ayer, cuentaId: 'grande' }, admin)).toBe(null);
  });
  test('transferencias y retiros', () => {
    const par = (x) => ['egreso', 'ingreso'].map((tipo) => ({ id: `t-${tipo}`, transferenciaId: 't', tipo, creadoPor: 'e', creadoEn: hoy, cuentaId: 'chica', origen: { tipo: 'transferencia', id: 't' }, ...x }));
    const m = (x, u = emp) => { const l = par(x); return motivoNoAnulable(l[0], l, cuentas, u, ahora); };
    expect(m({})).toBe(null);
    expect(m({ creadoPor: 'x' })).toContain('Lo cargó otra persona');
    expect(m({ creadoEn: ayer })).toContain('otro día');
    expect(m({ origen: { tipo: 'retiroHonorarios', id: 't' } })).toContain('retiros');
    // un cobro o un gasto se anula desde su pantalla: acá no se explica nada
    expect(m({ creadoPor: 'x', origen: { tipo: 'cobro', id: 't' } })).toBe(null);
  });
  test('pagos de arreglos', () => {
    const a = { etapa: 'Arreglado', movimientoId: 'm1', cuentaId: 'chica', costo: 1, fechaPago: '2026-12-15', historial: [{ etapa: 'Pago al técnico', fecha: '2026-12-15', por: 'e' }] };
    const m = (x, u = emp, liquidaciones = []) => motivoNoAnularPago({ ...a, ...x }, { cuentas, usuario: u, liquidaciones, ahora });
    expect(m({})).toBe(null);
    expect(m({ movimientoId: undefined })).toBe(null);
    expect(m({ historial: [{ ...a.historial[0], por: 'x' }] })).toContain('Lo cargó otra persona');
    expect(m({ historial: [{ ...a.historial[0], fecha: '2026-12-14' }] })).toContain('otro día');
    const l = liq(12, { movimientos: ['m1'] });
    expect(m({}, admin, [l])).toMatch(/liquidación.*0012.*primero anulá esa/);
    expect(m({}, admin, [{ ...l, estado: 'Pagada', pagos: [{}] }])).toContain('primero deshacé su pago y anulá esa');
    expect(m({}, emp, [l])).toContain('el administrador tiene que');
  });
  test('cuentas de la familia', () => {
    const r = { creadoPor: 'e', creadoEn: hoy };
    expect(motivoNoAnularRenglon(r, emp, ahora)).toBe(null);
    expect(motivoNoAnularRenglon({ ...r, creadoPor: 'x' }, emp, ahora)).toContain('Lo cargó otra persona');
    expect(motivoNoAnularRenglon({ ...r, estado: 'pendiente' }, emp, ahora)).toBe(null);
    expect(motivoNoAnularRenglon({ ...r, importado: true }, admin, ahora)).toContain('planilla');
    expect(motivoNoAnularRenglon({ ...r, estado: 'aprobado', resuelto: true }, emp, ahora)).toContain('aprobó');
  });
  test('una liquidación arrastrada por otra, o con pagos', () => {
    const l = liq(12);
    const otra = liq(13, { liquidacionesAnteriores: ['l12'] });
    expect(motivoNoAnularLiquidacion(l, [l], admin)).toBe(null);
    expect(motivoNoAnularLiquidacion(l, [l, otra], admin)).toMatch(/0013.*primero anulá esa/);
    expect(motivoNoAnularLiquidacion({ ...l, pagos: [{}], estado: 'Pagada' }, [l], admin)).toContain('deshacé el pago');
    expect(motivoNoAnularLiquidacion(l, [l], emp)).toContain('administrador');
    expect(motivoNoAnularLiquidacion({ ...l, estado: 'Anulada' }, [l], admin)).toBe(null);
  });
});
