// Carmencita dejó el menú lateral (está arriba), pero sus rutas siguen abiertas para todos.
import { describe, expect, test } from 'vitest';
import { puedeEntrar, SECCIONES } from '../../src/domain/permisos.js';

describe('Carmencita fuera del menú', () => {
  test('no se lista en el menú, pero se puede entrar', () => {
    expect(SECCIONES.filter((s) => s.enMenu !== false).map((s) => s.key)).not.toContain('carmencita');
    for (const rol of ['admin', 'empleado']) expect(puedeEntrar('carmencita', { rol, activo: true })).toBe(true);
  });
});
