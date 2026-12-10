import { describe, expect, test } from 'vitest';
import { buscarOperacion, normalizarOperacion, operacionValida, operacionesPorMovimiento } from '../../src/domain/operacion.js';
import { restaurarCobros, tandasRevertir } from '../../src/domain/caja.js';
import { hojasResumen } from '../../src/domain/resumen.js';
import { hojasCopia } from '../../src/domain/copia.js';

const cobro = (operacion, movimientoId) => ({ fecha: '2026-12-03', monto: 100, medio: 'Transferencia', ...(operacion ? { operacion } : {}), ...(movimientoId ? { movimientoId } : {}) });
const pago = (contractId, periodo, cobros) => ({ id: `${contractId}_${periodo}`, contractId, periodo, cobros });

describe('normalización', () => {
  test('saca espacios, guiones y puntos, y pasa a mayúsculas', () => {
    expect(normalizarOperacion(' ab-12.34 cd ')).toBe('AB1234CD');
    expect(normalizarOperacion(undefined)).toBe('');
  });

  test('solo letras y números, de 4 a 30', () => {
    expect(operacionValida('1234')).toBe(true);
    expect(operacionValida('A'.repeat(30))).toBe(true);
    expect(operacionValida('123')).toBe(false);
    expect(operacionValida('A'.repeat(31))).toBe(false);
    expect(operacionValida('12/34')).toBe(false);
    expect(operacionValida('ÑAND1')).toBe(false);
    expect(operacionValida('')).toBe(false);
  });
});

describe('duplicado', () => {
  const pagos = [pago('c1', '2026-11', [cobro(null)]), pago('c2', '2026-12', [cobro('AB12'), cobro('CD34')])];

  test('dice en qué contrato y mes ya se registró', () => {
    expect(buscarOperacion(pagos, 'CD34')).toEqual({ contractId: 'c2', periodo: '2026-12' });
    expect(buscarOperacion(pagos, 'ZZ99')).toBe(null);
  });

  test('deshacer un cobro libera el número', () => {
    const [primera] = tandasRevertir(pagos[1].cobros, { cobros: [] });
    expect(buscarOperacion([{ ...pagos[1], ...primera.pago }], 'AB12')).toBe(null);
  });

  test('restaurar el cobro vuelve con su número', () => {
    const r = restaurarCobros([cobro('AB12', 'm1')], [{ id: 'm1', anulado: {}, monto: 100 }], 'u1', () => 'm2');
    expect(r.cobros[0].operacion).toBe('AB12');
    expect(r.cobros[0].movimientoId).toBe('m2');
  });

  test('número por movimiento', () => {
    expect(operacionesPorMovimiento([pago('c1', '2026-12', [cobro('AB12', 'm1'), cobro(null, 'm2'), cobro('CD34')])])).toEqual({ m1: 'AB12' });
  });
});

describe('Excel', () => {
  const cuentas = [{ id: 'banco', nombre: 'Banco', moneda: 'ARS', tipo: 'banco', activa: true }];
  const mov = (id) => ({ id, cuentaId: 'banco', moneda: 'ARS', tipo: 'ingreso', monto: 100, fecha: '2026-12-03', reparto: [], origen: { tipo: 'cobro', id: 'c1_2026-12' } });
  const movimientos = (operaciones) => hojasResumen({ cuentas, movimientos: [mov('m1'), mov('m2')], personas: [], usuarios: {}, periodo: '2026-12', operaciones })
    .find((h) => h.sheet === 'Movimientos').data;

  test('Resumen: columna al final, solo cuando hay algún número', () => {
    const d = movimientos({ m1: 'AB12' });
    expect(d[0].at(-1)).toBe('N° de operación');
    expect(d.slice(1).map((f) => f.at(-1))).toEqual(['AB12', '']);
    expect(movimientos({})[0].at(-1)).toBe('Estado');
  });

  const datos = (cobros) => ({ personas: [], propiedades: [], contratos: [], pagos: [{ ...pago('c1', '2026-12', cobros), importe: 200 }] });
  const hojaCobros = (cobros) => hojasCopia(datos(cobros)).find((h) => h.sheet === 'Cobros').data;

  test('copia: columna en la hoja Cobros, solo cuando hay algún número', () => {
    const d = hojaCobros([cobro('AB12'), cobro('CD34')]);
    expect(d[0].at(-1)).toBe('N° de operación');
    expect(d[1].at(-1)).toBe('AB12 | CD34');
    expect(hojaCobros([cobro(null)])[0].at(-1)).toBe('Detalle de pagos');
  });
});
