// La barra de arriba: qué secciones van en cada grupo según el rol, y las iniciales del círculo de usuario.
// Carmencita no va en ningún grupo (tiene su campana), pero sus rutas siguen abiertas para todos.
import { describe, expect, test } from 'vitest';
import { iniciales } from '../../src/domain/formato.js';
import { menuDe, puedeEntrar, SECCIONES, seccionesSistema } from '../../src/domain/permisos.js';

const admin = { rol: 'admin', activo: true };
const empleado = { rol: 'empleado', activo: true };
const claves = (usuario) => menuDe(usuario).flatMap((g) => g.items.map((s) => s.key));

describe('grupos del menú', () => {
  test('el administrador ve los cuatro, con las secciones en el orden pedido', () => {
    expect(menuDe(admin).map((g) => [g.label, g.items.map((s) => s.label)])).toEqual([
      ['Cobranza', ['Cobranzas y recibos', 'Deudores', 'Aumentos']],
      ['Administración', ['Entrada', 'Contratos', 'Propiedades', 'Personas', 'Tickets']],
      ['Propietarios', ['Propietarios', 'Gastos', 'Servicios', 'Arreglos', 'Caja y bancos', 'Cuentas de la familia']],
      ['Sistema', ['Importar datos', 'Usuarios', 'Configuración']],
    ]);
  });
  test('solo Sistema es un ícono; los otros tres van con su nombre', () => {
    expect(menuDe(admin).filter((g) => g.icon).map((g) => g.key)).toEqual(['sistema']);
  });
  test('el empleado no ve Importar datos ni Usuarios', () => {
    expect(menuDe(empleado).find((g) => g.key === 'sistema').items.map((s) => s.key)).toEqual(['configuracion']);
  });
  test('ninguna sección queda afuera ni repetida (Inicio va en el logo)', () => {
    for (const usuario of [admin, empleado]) {
      const esperadas = [...SECCIONES.filter((s) => s.enMenu !== false && s.key !== 'inicio'), ...seccionesSistema(usuario)].map((s) => s.key);
      expect([...claves(usuario)].sort()).toEqual([...esperadas].sort());
      for (const k of claves(usuario)) expect(puedeEntrar(k, usuario)).toBe(true);
    }
  });
});

describe('Carmencita fuera del menú', () => {
  test('no se lista en el menú, pero se puede entrar', () => {
    for (const usuario of [admin, empleado]) {
      expect(claves(usuario)).not.toContain('carmencita');
      expect(puedeEntrar('carmencita', usuario)).toBe(true);
    }
  });
});

describe('iniciales del usuario', () => {
  test('las dos primeras palabras del nombre', () => expect(iniciales({ nombre: 'ana maría de prueba' })).toBe('AM'));
  test('una sola palabra, una letra', () => expect(iniciales({ nombre: '  laura ' })).toBe('L'));
  test('sin nombre, la primera letra del usuario', () => expect(iniciales({ nombre: '', email: 'bruno@prueba.invalid' })).toBe('B'));
  test('sin nada, un signo', () => expect(iniciales({})).toBe('?'));
});
