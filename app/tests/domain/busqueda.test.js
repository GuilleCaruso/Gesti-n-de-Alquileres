import { describe, expect, test } from 'vitest';
import { coincide, coincidePorComienzo, palabras } from '../../src/domain/busqueda.js';
import { buscar } from '../../src/domain/consultas.js';

const personas = [{ id: 'p1', nombre: 'José', apellido: 'Núñez', dni: '36.774.123', roles: ['Propietario'] }];
const propiedades = [
  { id: 'lilas', direccion: 'Las Lilas 640, PB A', localidad: 'Pueblo Prueba', tipo: 'Departamento', ownerId: 'p1' },
  { id: 'otra', direccion: 'Los Robles 12', localidad: 'Pueblo Prueba', tipo: 'Casa', ownerId: 'p1' },
];
const escritas = ['Las Lilas 640, PB A', 'las lilas 640 pb a', 'LAS LILAS 640,PB-A', 'Lilas 640'];

describe('palabras', () => {
  test('espacios, comas, puntos, guiones y barras separan; sin mayúsculas ni acentos', () => {
    expect(palabras(' Peña,PB-A.2/B ', 'José  ', null, 149)).toEqual(['pena', 'pb', 'a', '2', 'b', 'jose', '149']);
  });
});

describe('buscador global: dirección escrita de distintas formas', () => {
  test.each(escritas)('"%s" encuentra la propiedad', (q) => {
    expect(buscar(q, { personas, propiedades, contratos: [] }).propiedades.map((p) => p.id)).toEqual(['lilas']);
  });
  test('nombre sin acentos encuentra a la persona', () => {
    expect(buscar('nunez jose', { personas, propiedades, contratos: [] }).personas.map((p) => p.id)).toEqual(['p1']);
  });
  test('solo signos no devuelve nada', () => {
    expect(buscar(' , - ', { personas, propiedades, contratos: [] })).toEqual({ propiedades: [], personas: [] });
  });
});

describe('selector de propiedad (arreglos y gastos): por comienzo de palabra', () => {
  const buscables = palabras('Las Lilas 640, PB A', 'Pueblo Prueba', 'Núñez', 'José');
  test.each(escritas)('"%s" encuentra la propiedad', (q) => {
    expect(coincidePorComienzo(buscables, q)).toBe(true);
  });
  test('el medio de una palabra no alcanza', () => {
    expect(coincidePorComienzo(buscables, 'ilas')).toBe(false);
  });
});

describe('listas (cobranzas, deudores, contratos, propiedades, personas, propietarios)', () => {
  test.each(escritas)('"%s" encuentra la fila', (q) => {
    expect(coincide(q, 149, 'Las Lilas 640, PB A', 'Pueblo Prueba')).toBe(true);
  });
  test('tienen que estar todas las palabras', () => {
    expect(coincide('lilas 641', 'Las Lilas 640, PB A')).toBe(false);
  });
  test('sin palabras (vacío o solo signos) no filtra nada', () => {
    expect(coincide('', 'Las Lilas 640')).toBe(true);
    expect(coincide(',', 'Las Lilas 640')).toBe(true);
  });
});
