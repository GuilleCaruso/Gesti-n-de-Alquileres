// Correcciones de la revisión general: una prueba por punto (el número es el del informe).
import { describe, expect, test } from 'vitest';
import { fechaPosteriorAHoy } from '../../src/domain/permisos.js';
import { periodoDesdeNecesario } from '../../src/domain/consultas.js';

describe('A1 · desde qué mes se leen los cobros', () => {
  const c = (extra) => ({ id: 'c', estado: 'Activo', inicio: '2024-01-01', ...extra });

  test('un año atrás alcanza si nadie controla desde antes', () => {
    expect(periodoDesdeNecesario([c({ deudaDesde: '2026-11' })], '2025-12', '2026-12-10')).toBe('2025-12');
    expect(periodoDesdeNecesario([], '2025-12', '2026-12-10')).toBe('2025-12');
  });

  test('si un contrato activo controla la deuda desde antes, se lee desde ahí', () => {
    expect(periodoDesdeNecesario([c({ deudaDesde: '2025-09' }), c({ deudaDesde: '2026-11' })], '2025-12', '2026-12-10')).toBe('2025-09');
  });

  test('sin el campo, cuenta el mes en que se cargó el contrato', () => {
    expect(periodoDesdeNecesario([c({ creadoEn: { toDate: () => new Date(2026, 10, 9) } })], '2027-06', '2028-06-01')).toBe('2026-11');
  });

  test('los contratos finalizados no alargan la lectura', () => {
    expect(periodoDesdeNecesario([c({ estado: 'Finalizado', deudaDesde: '2024-01' })], '2025-12', '2026-12-10')).toBe('2025-12');
  });
});

describe('A2 · fecha de pago futura', () => {
  const noche = new Date('2026-12-10T01:00:00Z'); // en Argentina todavía es el 9
  test('hoy y antes se aceptan; después, no', () => {
    expect(fechaPosteriorAHoy('2026-12-09', noche)).toBe(false);
    expect(fechaPosteriorAHoy('2026-11-30', noche)).toBe(false);
    expect(fechaPosteriorAHoy('2026-12-10', noche)).toBe(true);
  });
});
