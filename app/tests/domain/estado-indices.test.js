import { describe, expect, test } from 'vitest';
import { estadoIndices } from '../../src/domain/negocio.js';

// Date en hora de Argentina (UTC-3)
const ar = (s) => new Date(`${s}-03:00`);

describe('estadoIndices: de cuándo son los índices cargados', () => {
  test('cargados este mes', () => {
    expect(estadoIndices({ actualizadoEn: ar('2026-12-02T10:00:00') }, '2026-12-19')).toEqual({ fecha: '2026-12-02', viejos: false, sinFecha: false });
  });
  test('cargados el mes anterior (acepta el Timestamp de Firestore)', () => {
    const actualizadoEn = { toDate: () => ar('2026-11-24T10:00:00') };
    expect(estadoIndices({ actualizadoEn }, '2026-12-01')).toEqual({ fecha: '2026-11-24', viejos: true, sinFecha: false });
  });
  test('sin fecha (o sin documento): viejos', () => {
    const sin = { fecha: null, viejos: true, sinFecha: true };
    expect(estadoIndices({ ICL: 0, IPC: 0 }, '2026-12-19')).toEqual(sin);
    expect(estadoIndices(undefined, '2026-12-19')).toEqual(sin);
  });
  test('recién guardado (escritura pendiente): ni viejo ni sin fecha', () => {
    expect(estadoIndices({ actualizadoEn: null }, '2026-12-19')).toEqual({ fecha: null, viejos: false, sinFecha: false });
  });
  test('cambio de año: diciembre visto en enero es viejo', () => {
    expect(estadoIndices({ actualizadoEn: ar('2026-12-31T10:00:00') }, '2027-01-01').viejos).toBe(true);
  });
  test('a las 22:00 del último día del mes en Argentina cuenta como ese mes', () => {
    const actualizadoEn = new Date('2026-12-01T01:00:00Z');
    expect(estadoIndices({ actualizadoEn }, '2026-11-30')).toEqual({ fecha: '2026-11-30', viejos: false, sinFecha: false });
    expect(estadoIndices({ actualizadoEn }, '2026-12-01').viejos).toBe(true);
  });
});
