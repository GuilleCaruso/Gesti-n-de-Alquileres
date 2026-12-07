import { describe, expect, it } from 'vitest';
import { etiquetaBotonTema, siguienteTema, temaValido } from '../../src/domain/tema.js';

describe('tema', () => {
  it('por defecto es claro; lo inválido también', () => {
    expect(temaValido(undefined)).toBe('claro');
    expect(temaValido(null)).toBe('claro');
    expect(temaValido('rosa')).toBe('claro');
    expect(temaValido('oscuro')).toBe('oscuro');
    expect(temaValido('claro')).toBe('claro');
  });
  it('alterna entre los dos', () => {
    expect(siguienteTema('claro')).toBe('oscuro');
    expect(siguienteTema('oscuro')).toBe('claro');
    expect(siguienteTema('basura')).toBe('oscuro');
  });
  it('la etiqueta del botón dice a qué tema se cambia', () => {
    expect(etiquetaBotonTema('claro')).toBe('Cambiar a tema oscuro');
    expect(etiquetaBotonTema('oscuro')).toBe('Cambiar a tema claro');
  });
});
