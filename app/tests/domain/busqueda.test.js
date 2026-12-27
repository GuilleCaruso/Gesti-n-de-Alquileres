import { describe, expect, test } from 'vitest';
import { coincide, coincidePorComienzo, palabras, primeroLoMejor } from '../../src/domain/busqueda.js';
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
    expect(buscar(' , - ', { personas, propiedades, contratos: [] })).toEqual({ propiedades: [], personas: [], primeroPersonas: false });
  });
  test('si lo escrito es el nombre de una persona, las personas van primero', () => {
    const d = { personas: [...personas, { id: 'p2', nombre: 'Rosa', apellido: 'Lilas', roles: ['Inquilino'] }], propiedades, contratos: [] };
    expect(['nunez', 'jose nu', 'Núñez, José', 'lilas'].map((q) => buscar(q, d).primeroPersonas)).toEqual([true, true, true, true]);
    // por el medio del nombre, por el DNI o por la dirección, el orden es el de siempre
    expect(['une', '36774123', 'robles', 'las lilas 640'].map((q) => buscar(q, d).primeroPersonas)).toEqual([false, false, false, false]);
    // y no deja de traer nada: las propiedades del dueño siguen estando
    expect(buscar('nunez', d).propiedades.map((p) => p.id)).toEqual(['lilas', 'otra']);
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

describe('palabras de 1 o 2 letras: solo el comienzo de una palabra', () => {
  const fila = (letra) => [`Las Lilas 640, PB ${letra}`, 'Pueblo Prueba'];
  const pisos = ['A', 'B'].map((l) => ({ id: l, direccion: `Las Lilas 640, PB ${l}`, localidad: 'Pueblo Prueba' }));
  test('"PB A" encuentra la PB A y no la PB B (global, listas y selectores)', () => {
    expect(buscar('PB A', { personas: [], propiedades: pisos, contratos: [] }).propiedades.map((p) => p.id)).toEqual(['A']);
    expect([coincide('PB A', ...fila('A')), coincide('PB A', ...fila('B'))]).toEqual([true, false]);
    expect([coincidePorComienzo(fila('A'), 'PB A'), coincidePorComienzo(fila('B'), 'PB A')]).toEqual([true, false]);
  });
  test('límite conocido: otra palabra del registro que empiece igual también cuenta', () => {
    expect(coincide('PB A', ...fila('B'), 'Ana Ejemplo')).toBe(true);
  });
  test('dos letras del medio no alcanzan; tres sí', () => {
    expect(coincide('il', 'Las Lilas')).toBe(false);
    expect(coincide('ila', 'Las Lilas')).toBe(true);
  });
  test('el N° con ceros adelante se sigue encontrando', () => {
    expect(coincide('7', '0007')).toBe(true);
    expect(coincide('12', '0012')).toBe(true);
    expect(coincide('149', '0149')).toBe(true);
    expect(coincide('0149', '0149')).toBe(true);
    expect(coincide('0007', '721')).toBe(true); // ceros ignorados en los dos lados: aparece, después de la 0007
    expect(coincidePorComienzo(['0007'], '7')).toBe(true);
  });
  test('"3 b" encuentra "3°B"', () => {
    expect(coincide('3 b', 'Calle Uno 100, 3°B')).toBe(true);
  });
});

describe('números: los puntos y espacios de adentro no importan', () => {
  const formas = ['30123456', '30.123.456', '30 123 456'];
  test.each(formas.flatMap((g) => formas.map((e) => [g, e])))('guardado "%s", escrito "%s"', (guardado, escrito) => {
    const gente = [{ id: 'x', nombre: 'Ana', apellido: 'Ejemplo', dni: guardado }];
    expect(buscar(escrito, { personas: gente, propiedades: [], contratos: [] }).personas.map((p) => p.id)).toEqual(['x']);
    expect(coincide(escrito, 'Ejemplo, Ana', guardado, '')).toBe(true);
    expect(coincidePorComienzo(['Ejemplo', 'Ana', guardado], escrito)).toBe(true);
  });
  test('se puede escribir de a poco', () => {
    ['30.1', '30 12', '3012'].forEach((q) => expect(coincide(q, '30.123.456')).toBe(true));
  });
  test('un CUIT con guiones se encuentra sin ellos', () => {
    expect(coincidePorComienzo(['20-30123456-7'], '20301234567')).toBe(true);
  });
  test('no pega los números de campos distintos', () => {
    expect(coincide('4561155', '30.123.456', '11 5555 1234')).toBe(false);
  });
  test('los números separados de una dirección se siguen encontrando', () => {
    expect(coincide('640 2', 'Las Lilas 640, 2 B')).toBe(true);
  });
});

describe('ceros de adelante, en los dos lados', () => {
  test.each(['7', '07', '0007', '000', '00'])('"%s" encuentra la carpeta 0007', (q) => {
    expect(coincide(q, '0007')).toBe(true);
    expect(coincidePorComienzo(['0007'], q)).toBe(true);
  });
  test('"0007" encuentra la carpeta cargada como "7"', () => expect(coincide('0007', '7')).toBe(true));
  test('"72" no encuentra la 172; "7" encuentra la 721 solo por el comienzo', () => {
    expect(coincide('72', '172')).toBe(false);
    expect(coincide('7', '721')).toBe(true);
    expect(coincide('7', '172')).toBe(false);
  });
});

describe('nada de lo que se encontraba se pierde', () => {
  test('el pedazo del medio sigue valiendo desde 3 caracteres', () => {
    expect(coincide('8901', '11 4567 8901')).toBe(true);
    expect(coincide('ilas', 'Las Lilas 640')).toBe(true);
  });
  const juan = ['Pérez', 'Juan', '30.123.456'];
  const prefijos = [...'Juan Pérez'].map((_, i) => 'Juan Pérez'.slice(0, i + 1));
  test('escribiendo "Juan Pérez" la lista nunca queda vacía', () => {
    prefijos.forEach((q) => {
      expect([q, coincide(q, ...juan), coincidePorComienzo(juan, q)]).toEqual([q, true, true]);
    });
  });
});

describe('primero lo que mejor coincide', () => {
  const ordenar = (q, textos) => primeroLoMejor(q, textos, (t) => [t]);
  test('palabra entera, después comienzo, después un pedazo del medio', () => {
    expect(ordenar('lil', ['Alilo', 'Lilas 1', 'Lil 2'])).toEqual(['Lil 2', 'Lilas 1', 'Alilo']);
  });
  test('dentro de cada grupo se mantiene el orden que venía', () => {
    expect(ordenar('lil', ['Lilas 9', 'Lil 8', 'Lilas 1', 'Lil 2'])).toEqual(['Lil 8', 'Lil 2', 'Lilas 9', 'Lilas 1']);
  });
  test('sin nada escrito no cambia el orden', () => {
    expect(ordenar('', ['b', 'a'])).toEqual(['b', 'a']);
    expect(ordenar(' , ', ['b', 'a'])).toEqual(['b', 'a']);
  });
  test('los números pegados y sin ceros cuentan como palabra entera', () => {
    expect(ordenar('30123456', ['301234567', '30.123.456'])).toEqual(['30.123.456', '301234567']);
    expect(ordenar('7', ['721', '0007'])).toEqual(['0007', '721']);
    expect(ordenar('0007', ['721', '0007'])).toEqual(['0007', '721']);
  });
  test('"PB A": primero la PB A, aunque la PB B tenga una propietaria Ana', () => {
    const personas = [{ id: 'ana', nombre: 'Ana', apellido: 'Ejemplo' }];
    const piso = (id, ownerId) => ({ id, direccion: `Las Lilas 640, PB ${id}`, localidad: 'Pueblo Prueba', ownerId });
    const datos = { personas, propiedades: [piso('B', 'ana'), piso('A')], contratos: [] };
    expect(buscar('PB A', datos).propiedades.map((p) => p.id)).toEqual(['A', 'B']);
    expect(ordenar('PB A', ['Las Lilas 640, PB B Ejemplo Ana', 'Las Lilas 640, PB A'])[0]).toBe('Las Lilas 640, PB A');
  });
  test('"A PB" no trae la PB B si ninguna palabra empieza con "a"', () => {
    expect(coincide('A PB', 'Las Lilas 640, PB B', 'Pueblo Prueba')).toBe(false);
    expect(coincide('A PB', 'Las Lilas 640, PB A', 'Pueblo Prueba')).toBe(true);
  });
});
