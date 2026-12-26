import { describe, expect, test } from 'vitest';
import { claveServicio, conServicio, faltanConfigurar, fijosDePropiedades, pendientesFijos, primerPeriodo, serviciosParaPagar, textoVence } from '../../src/domain/servicios.js';

const HOY = '2026-12-15';
const luz = (extra = {}) => ({ tipo: 'Luz', tiene: true, paga: 'inmobiliaria', dia: 10, desde: '2026-12-01', ...extra });
const prop = (id, servicios, extra = {}) => ({ id, direccion: id, nroLuz: '123', servicios, ...extra });
const gasto = (propertyId, tipo, fecha, extra = {}) => ({ propertyId, tipo, fecha, detalle: '', ...extra });
const pagar = (propiedades, gastos = [], noVino = [], hoy = HOY) => serviciosParaPagar({ propiedades, gastos, noVino }, hoy).map((x) => `${x.propertyId} ${x.nombre} ${x.periodo}${x.atrasado ? ' atrasado' : ''}`);

describe('configurar', () => {
  test('sin renglón es "sin configurar"; "no" es que no lo tiene', () => {
    expect(faltanConfigurar({})).toEqual(['Luz', 'Gas', 'Agua', 'Municipal', 'Inmobiliario', 'Expensas']);
    const s = conServicio(undefined, { tipo: 'Gas', eleccion: 'no' }, HOY);
    expect(s).toEqual([{ tipo: 'Gas', tiene: false }]);
    expect(faltanConfigurar({ servicios: s })).not.toContain('Gas');
    expect(conServicio(s, { tipo: 'Gas', eleccion: '' }, HOY)).toEqual([]);
  });
  test('inmobiliaria: día 10 si no se elige, y desde el día en que se configuró', () => {
    const s = conServicio([], { tipo: 'Luz', eleccion: 'inmobiliaria' }, HOY);
    expect(s).toEqual([{ tipo: 'Luz', tiene: true, paga: 'inmobiliaria', dia: 10, desde: HOY }]);
    expect(conServicio(s, { tipo: 'Luz', eleccion: 'inmobiliaria', dia: 5 }, '2027-02-01')[0]).toMatchObject({ dia: 5, desde: HOY });
    // pasó por el inquilino: de esos meses no se avisa
    const inq = conServicio(s, { tipo: 'Luz', eleccion: 'inquilino' }, '2027-02-01');
    expect(inq).toEqual([{ tipo: 'Luz', tiene: true, paga: 'inquilino' }]);
    expect(conServicio(inq, { tipo: 'Luz', eleccion: 'inmobiliaria' }, '2027-03-01')[0].desde).toBe('2027-03-01');
  });
  test('el día va del 1 al 28 y "Otro" necesita nombre', () => {
    for (const dia of [0, 29, 1.5, 'x']) expect(() => conServicio([], { tipo: 'Luz', eleccion: 'inmobiliaria', dia }, HOY)).toThrow('1 al 28');
    expect(() => conServicio([], { tipo: 'Otro', eleccion: 'no' }, HOY)).toThrow('nombre');
    expect(() => conServicio([], { tipo: 'Luz', eleccion: 'otro' }, HOY)).toThrow('quién');
  });
  test('varios "Otro" con nombre distinto; el mismo nombre se reemplaza', () => {
    let s = conServicio([], { tipo: 'Otro', nombre: 'Cable', eleccion: 'propietario' }, HOY);
    s = conServicio(s, { tipo: 'Otro', nombre: 'Alarma', eleccion: 'inquilino' }, HOY);
    s = conServicio(s, { tipo: 'Otro', nombre: ' cáble ', eleccion: 'no' }, HOY);
    expect(s.map((x) => [x.nombre, x.tiene])).toEqual([['Alarma', true], ['cáble', false]]);
  });
});

describe('servicios para pagar', () => {
  test('desde el día elegido, y después atrasado, hasta que se resuelve', () => {
    const p = [prop('a', [luz({ dia: 15 })])];
    expect(pagar(p, [], [], '2026-12-14')).toEqual([]);
    expect(pagar(p)).toEqual(['a Luz 2026-12']);
    expect(pagar(p, [], [], '2026-12-16')).toEqual(['a Luz 2026-12 atrasado']);
    expect(pagar(p, [], [], '2027-01-03')).toEqual(['a Luz 2026-12 atrasado']);
    expect(pagar(p, [], [], '2027-01-15')).toEqual(['a Luz 2026-12 atrasado', 'a Luz 2027-01']);
  });
  test('no inventa: ni lo no configurado, ni lo de otro, ni lo de antes de configurarlo, ni una baja', () => {
    expect(pagar([prop('a', undefined), prop('b', [{ tipo: 'Luz', tiene: true, paga: 'inquilino' }, { tipo: 'Gas', tiene: true, paga: 'propietario' }, { tipo: 'Agua', tiene: false }])])).toEqual([]);
    // configurado el 15 con día 10: arranca el mes que viene
    expect(pagar([prop('a', [luz({ desde: HOY })])])).toEqual([]);
    expect(pagar([prop('a', [luz()], { estado: 'Baja' })])).toEqual([]);
  });
  test('lo resuelve un gasto no anulado de esa propiedad, ese tipo y ese mes', () => {
    const p = [prop('a', [luz()])];
    expect(pagar(p, [gasto('a', 'Luz', '2026-12-03')])).toEqual([]);
    expect(pagar(p, [gasto('a', 'Luz', '2026-12-03', { anulado: { por: 'x' } })])).toHaveLength(1);
    expect(pagar(p, [gasto('b', 'Luz', '2026-12-03'), gasto('a', 'Gas', '2026-12-03'), gasto('a', 'Luz', '2026-11-30')])).toHaveLength(1);
  });
  test('pagado tarde desde el aviso cuenta para su mes, no para el de la fecha', () => {
    const p = [prop('a', [luz()])];
    expect(pagar(p, [gasto('a', 'Luz', '2027-01-11', { periodoServicio: '2026-12' })], [], '2027-01-11')).toEqual(['a Luz 2027-01 atrasado']);
  });
  test('"Otro": también el mismo nombre, y un pago de complejo cuenta para cada propiedad', () => {
    const cable = { tipo: 'Otro', nombre: 'Cable', tiene: true, paga: 'inmobiliaria', dia: 10, desde: '2026-12-01' };
    const p = [prop('a', [cable]), prop('b', [cable])];
    expect(pagar(p, [gasto('a', 'Otro', '2026-12-03', { detalle: 'Alarma' })])).toHaveLength(2);
    expect(pagar(p, [gasto('a', 'Otro', '2026-12-03', { detalle: 'cable (1 de 2)', grupoComplejo: 'g' }), gasto('b', 'Otro', '2026-12-03', { detalle: 'cable (2 de 2)', grupoComplejo: 'g' })])).toEqual([]);
  });
  test('"este mes no vino" lo resuelve solo ese mes, y deshacerlo lo trae de vuelta', () => {
    const p = [prop('a', [luz()])];
    const marca = { clave: claveServicio('a', { tipo: 'Luz' }), periodo: '2026-12' };
    expect(pagar(p, [], [marca])).toEqual([]);
    expect(pagar(p, [], [{ ...marca, anulado: { por: 'x' } }])).toHaveLength(1);
    expect(pagar(p, [], [marca], '2027-01-12')).toEqual(['a Luz 2027-01 atrasado']);
  });
  test('lleva el número de cuenta de la propiedad o el propio', () => {
    expect(fijosDePropiedades([prop('a', [luz(), { tipo: 'Inmobiliario', tiene: true, paga: 'inmobiliaria', dia: 1, desde: HOY, nro: '77' }])]).map((x) => x.nro)).toEqual(['123', '77']);
  });
});

test('la misma cuenta sirve para otros gastos fijos, con fecha de fin y tope hacia atrás', () => {
  const f = { clave: 'x', dia: 10, desde: '2020-01-01', algo: 1 };
  const todos = pendientesFijos([f], new Set(), HOY);
  expect(primerPeriodo(HOY)).toBe('2025-12');
  expect([todos.length, todos[0].periodo, todos[0].algo]).toEqual([13, '2025-12', 1]);
  expect(pendientesFijos([{ ...f, desde: '2026-10-11', hasta: '2026-12-09' }], new Set(), HOY).map((x) => x.periodo)).toEqual(['2026-11']);
});

test('textos', () => {
  expect(textoVence({ atrasado: false, periodo: '2026-12' }, HOY)).toBe('Hoy');
  expect(textoVence({ atrasado: true, periodo: '2026-12' }, HOY)).toBe('Atrasado');
  expect(textoVence({ atrasado: true, periodo: '2026-11' }, HOY)).toBe('Atrasado · noviembre 2026');
});
