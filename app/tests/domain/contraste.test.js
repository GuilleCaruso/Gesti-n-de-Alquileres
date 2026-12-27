// Contraste de texto (mínimo 4.5:1, WCAG AA) en los dos temas, leyendo los colores de src/ui/tema.css.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/ui/tema.css', import.meta.url), 'utf8');
const bloque = (inicio) => {
  const desde = css.indexOf(inicio);
  return css.slice(css.indexOf('{', desde) + 1, css.indexOf('}', desde));
};
const variables = (texto) => Object.fromEntries([...texto.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const claro = variables(bloque(':root{'));
const oscuro = { ...claro, ...variables(bloque(':root[data-theme="dark"]')) };

const luz = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [texto, fondo, para qué]
const PARES = [
  ['--ink-900', '--paper-0'], ['--ink-900', '--surface'], ['--ink-900', '--paper-50'], ['--ink-900', '--surface-2'],
  ['--ink-600', '--paper-0'], ['--ink-600', '--surface'], ['--ink-600', '--paper-50'], ['--ink-600', '--surface-2'],
  ['--ink-400', '--paper-0'], ['--ink-400', '--surface'], ['--ink-400', '--paper-50'], ['--ink-400', '--surface-2'],
  ['--ok-600', '--ok-100'], ['--warn-600', '--warn-100'], ['--danger-600', '--danger-100'], ['--info-600', '--info-100'], ['--violet-600', '--violet-100'],
  ['--ok-600', '--surface'], ['--danger-600', '--surface'], ['--danger-600', '--danger-bg'], ['--danger-600', '--paper-0'], ['--info-600', '--surface'], ['--warn-600', '--paper-0'], ['--warn-600', '--surface'],
  ['--accent', '--surface'], ['--accent', '--paper-0'], ['--ink-900', '--danger-bg'], ['--ink-600', '--danger-bg'],
  ['--on-primary', '--saffron-500'], ['--on-primary', '--saffron-600'],
  ['--on-pine', '--pine-900'], ['--on-pine', '--pine-800'], ['--on-pine', '--pine-700'],
  ['--orange-on-pine', '--pine-900'],
  // Inicio
  ['--ink-900', '--ini-ok-bg'], ['--accent', '--ini-ok-bg'], ['--ink-600', '--ini-ok-bg'], ['--ink-900', '--ini-warn-bg'], ['--ink-600', '--ini-warn-bg'], ['--warn-600', '--ini-warn-bg'], ['--warn-600', '--ini-warn-chip'],
  ['--info-600', '--ini-info-bg'], ['--surface', '--info-600'], ['--accent', '--paper-50'],
];

describe.each([['claro', claro], ['oscuro', oscuro]])('contraste en el tema %s', (nombre, v) => {
  it.each(PARES)('%s sobre %s: 4.5:1 o más', (texto, fondo) => {
    expect(v[texto], texto).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(v[fondo], fondo).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(ratio(v[texto], v[fondo]), `${texto} ${v[texto]} sobre ${fondo} ${v[fondo]}`).toBeGreaterThanOrEqual(4.5);
  });
  it('el verde de la marca es #004E3F en los dos temas', () => {
    expect(v['--pine-900'].toUpperCase()).toBe('#004E3F');
  });
});
