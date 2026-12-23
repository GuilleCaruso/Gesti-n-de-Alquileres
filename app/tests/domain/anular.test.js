import { describe, expect, test } from 'vitest';
import { anulables, armarTransferencia, idMitad } from '../../src/domain/caja.js';
import { anularPagoPermitido } from '../../src/domain/arreglos.js';
import { puedeAnularGasto } from '../../src/domain/gastos.js';
import { cargadoHoy, puedeAnularLoCargado } from '../../src/domain/permisos.js';

const admin = { uid: 'a', rol: 'admin', activo: true };
const emp = { uid: 'e', rol: 'empleado', activo: true };
const cuentas = [{ id: 'banco', tipo: 'banco', efectivo: false, soloAdmin: false, activa: true, moneda: 'ARS' }, { id: 'otro', tipo: 'banco', efectivo: false, soloAdmin: false, activa: true, moneda: 'ARS' }];
const ahora = new Date('2026-12-05T18:00:00-03:00');
const hoy = '2026-12-05T00:10:00-03:00';
const ayer = '2026-12-04T23:50:00-03:00';
const marcaServidor = (iso) => ({ toDate: () => new Date(iso) });

describe('el empleado anula solo lo que cargó él, el mismo día', () => {
  test('el día se cuenta en Argentina; lo recién guardado, sin hora todavía, es de hoy', () => {
    expect(cargadoHoy(marcaServidor(hoy), ahora)).toBe(true);
    expect(cargadoHoy(marcaServidor(ayer), ahora)).toBe(false);
    expect(cargadoHoy(marcaServidor('2026-12-05T23:00:00-03:00'), ahora)).toBe(true);
    expect(cargadoHoy(null, ahora)).toBe(true);
  });
  test('propio y de hoy; el administrador siempre', () => {
    expect(puedeAnularLoCargado(emp, { creadoPor: 'e', creadoEn: marcaServidor(hoy) }, ahora)).toBe(true);
    expect(puedeAnularLoCargado(emp, { creadoPor: 'a', creadoEn: marcaServidor(hoy) }, ahora)).toBe(false);
    expect(puedeAnularLoCargado(emp, { creadoPor: 'e', creadoEn: marcaServidor(ayer) }, ahora)).toBe(false);
    expect(puedeAnularLoCargado(admin, { creadoPor: 'e', creadoEn: marcaServidor(ayer) }, ahora)).toBe(true);
  });
  test('gastos', () => {
    const g = (extra) => ({ cuentaId: 'banco', creadoPor: 'e', creadoEn: marcaServidor(hoy), ...extra });
    expect(puedeAnularGasto(g(), cuentas, emp, ahora)).toBe(true);
    expect(puedeAnularGasto(g({ creadoPor: 'a' }), cuentas, emp, ahora)).toBe(false);
    expect(puedeAnularGasto(g({ creadoEn: marcaServidor(ayer) }), cuentas, emp, ahora)).toBe(false);
    expect(puedeAnularGasto(g({ creadoPor: 'a', creadoEn: marcaServidor(ayer) }), cuentas, admin, ahora)).toBe(true);
  });
  test('arreglos: cuenta quién y cuándo le pagó al técnico, no quién cargó el pedido', () => {
    const a = (por, fecha) => ({ etapa: 'Arreglado', movimientoId: 'm', cuentaId: 'banco', creadoPor: 'a', historial: [{ etapa: 'Pendiente', fecha: '2026-12-01', por: 'a' }, { etapa: 'Arreglado', fecha, por }] });
    expect(anularPagoPermitido(a('e', '2026-12-05'), cuentas, emp, ahora)).toBe(true);
    expect(anularPagoPermitido(a('a', '2026-12-05'), cuentas, emp, ahora)).toBe(false);
    expect(anularPagoPermitido(a('e', '2026-12-04'), cuentas, emp, ahora)).toBe(false);
    expect(anularPagoPermitido(a('a', '2026-12-04'), cuentas, admin, ahora)).toBe(true);
    // con el pago aparte: cuenta el último pago, no quién lo marcó arreglado
    const pago = (por, fecha) => { const x = a(por === 'e' ? 'a' : 'e', '2026-12-05'); return { ...x, fechaPago: fecha, historial: [...x.historial, { etapa: 'Pago al técnico', fecha, por }] }; };
    expect(anularPagoPermitido(pago('e', '2026-12-05'), cuentas, emp, ahora)).toBe(true);
    expect(anularPagoPermitido(pago('a', '2026-12-05'), cuentas, emp, ahora)).toBe(false);
    expect(anularPagoPermitido(pago('e', '2026-12-04'), cuentas, emp, ahora)).toBe(false);
  });
  test('transferencias: las dos mitades propias y de hoy', () => {
    const movs = [{ id: 'i', cuentaId: 'banco', tipo: 'ingreso', monto: 100, reparto: [{ titular: 'prop:x', monto: 100 }] }];
    const { movimientos } = armarTransferencia({ origen: cuentas[0], destino: cuentas[1], modo: 'todo', movimientos: movs, usuario: emp, fecha: '2026-12-05', transferenciaId: 't' });
    const par = (extra) => movimientos.map((m) => ({ id: idMitad(m), ...m, creadoEn: marcaServidor(hoy), ...extra }));
    const puede = (l, u) => anulables(l[0], l, cuentas, u, ahora);
    expect(puede(par(), emp)).toEqual(['t-egreso', 't-ingreso']);
    expect(puede(par({ creadoPor: 'a' }), emp)).toBe(null);
    expect(puede(par({ creadoEn: marcaServidor(ayer) }), emp)).toBe(null);
    expect(puede(par({ creadoPor: 'a', creadoEn: marcaServidor(ayer) }), admin)).toEqual(['t-egreso', 't-ingreso']);
    const vieja = par().map((m, i) => ({ ...m, id: 'azar' + i }));
    expect(puede(vieja, emp)).toBe(null);
    expect(puede(vieja, admin)).toEqual(['azar0', 'azar1']);
  });
});
