// La planilla de una cuenta corriente. Datos inventados.
import { describe, expect, test } from 'vitest';
import { armarImportacion, avisoSaldoEsperado, COLUMNAS, idImportacion, normalizarMes, plantilla } from '../../src/domain/familia-importar.js';

const familiar = { id: 'cor', tipo: 'corriente', activo: true, grupos: [{ id: 'g1', nombre: 'Personal' }], fijos: [] };
const contratos = [{ id: 'c1', numero: '7', tenantId: 'cor' }, { id: 'c2', numero: '8', tenantId: 'otro' }, { id: 'c3', numero: '9', tenantId2: 'cor', moneda: 'USD' }];
let n = 0;
const armar = (filas, extra = {}) => armarImportacion({ encabezados: COLUMNAS, filas, familiar, moneda: 'ARS', contratos, hoy: '2026-12-15', idGrupo: () => 'n' + ++n, ...extra });
const fila = (o = {}) => { const f = { fecha: '01/12/2026', grupo: 'Personal', concepto: 'Algo', tipo: 'Gasto', monto: '100', numero: '', mes: '', ...o }; return [f.fecha, f.grupo, f.concepto, f.tipo, f.monto, f.numero, f.mes]; };

describe('leer la planilla', () => {
  test('cada tipo suma como corresponde, por grupo, y los grupos nuevos se crean una sola vez', () => {
    const r = armar([
      fila({ tipo: 'Saldo inicial en contra', monto: '1.000,50' }), fila({ tipo: 'saldo inicial a favor', monto: '200' }), fila({ grupo: 'Negocio', monto: '300' }), fila({ grupo: 'negocio', tipo: 'Transferencia', monto: '50' }), fila({ tipo: 'Informativo', monto: '999' }),
    ]);
    expect(r.errores).toEqual([]);
    expect(r.saldo).toEqual({ ARS: 1050.5, USD: 0 });
    expect(r.gruposNuevos.map((g) => g.nombre)).toEqual(['Negocio']);
    expect(r.grupos.map((g) => [g.nombre, g.ARS, g.informativo.ARS])).toEqual([['Negocio', 250, 0], ['Personal', 800.5, 999]]);
  });
  test('la plantilla que se baja se puede importar', () => {
    const [{ data: [encabezados, ...filas] }] = plantilla();
    expect(armar(filas.map((f) => f.map(String)), { encabezados })).toMatchObject({ errores: [], saldo: { ARS: 1200 } });
  });
  test('sin fecha: pide el mes, o usa el del alquiler', () => {
    const sin = [fila({ fecha: '' })];
    expect(armar(sin)).toMatchObject({ sinFecha: 1, errores: [expect.stringContaining('elegí el mes')] });
    const con = armar(sin, { mesSinFecha: '2026-11' });
    expect(con.errores).toEqual([]);
    expect(con.filas[0]).toMatchObject({ fecha: null, mes: '2026-11' });
    expect(armar([fila({ fecha: '', numero: '7', mes: '10/2026' })])).toMatchObject({ errores: [], sinFecha: 0, filas: [{ mes: '2026-10', contractId: 'c1', periodo: '2026-10' }] });
  });
  test('lo que no se entiende frena todo y dice en qué fila', () => {
    const malas = [fila({ tipo: 'Otro' }), fila({ monto: '-5' }), fila({ monto: 'x' }), fila({ concepto: '' }), fila({ fecha: '31/02/2026' }), fila({ fecha: '16/12/2026' }), fila({ mes: 'zz' }), fila({ numero: '8', mes: '12/2026' }), fila({ numero: '7' })];
    const { errores } = armar(malas);
    malas.forEach((_, i) => expect(errores.some((e) => e.startsWith(`Fila ${i + 2}:`))).toBe(true));
    expect(armar([fila()], { encabezados: ['a', 'b'] }).errores[0]).toContain('Faltan columnas');
    expect(armar([]).errores).toEqual(['La planilla no tiene renglones.']);
  });
  test('avisa del alquiler que ya estaba cargado, de la otra moneda y de renglones repetidos', () => {
    const alquiler = fila({ numero: '7', mes: '12/2026' });
    expect(armar([alquiler], { renglones: [{ tipo: 'alquiler', contractId: 'c1', periodo: '2026-12' }] }).avisos[0]).toContain('No se suma dos veces');
    expect(armar([fila({ numero: '9', mes: '12/2026' })]).avisos[0]).toContain('moneda');
    const importaciones = [{ id: 'i', personaId: 'cor', moneda: 'ARS', filas: armar([fila()]).filas }];
    expect(armar([fila()], { importaciones }).avisos.join()).toContain('ya está en otra importación');
    expect(armar([fila()], { importaciones: [{ ...importaciones[0], anulado: {} }] }).avisos).toEqual([]);
  });
  test('una planilla enorme no entra', () => {
    expect(armar(Array.from({ length: 2001 }, () => fila())).errores[0]).toContain('muy larga');
  });
  test('meses escritos de varias formas', () => {
    expect(['12/2026', '1/2026', '2026-12', 'diciembre 2026', 'dic 2026', 'Setiembre de 2026', '15/12/2026', '13/2026', ''].map(normalizarMes)).toEqual(['2026-12', '2026-01', '2026-12', '2026-12', '2026-12', '2026-09', '2026-12', null, null]);
  });
});

test('el mismo contenido da el mismo id, aunque el grupo sea nuevo; deshecha, se puede importar otra vez', async () => {
  const id = (r, anuladas, moneda = 'ARS') => idImportacion({ personaId: 'cor', moneda, filas: r.filas, familiar, gruposNuevos: r.gruposNuevos }, anuladas);
  const [a, b, c] = [armar([fila({ grupo: 'Nuevo' })]), armar([fila({ grupo: 'Nuevo' })]), armar([fila({ grupo: 'Nuevo', monto: '101' })])];
  expect(a.filas[0].grupo).not.toBe(b.filas[0].grupo);
  expect(await id(a)).toBe(await id(b));
  expect(await id(a)).not.toBe(await id(c));
  expect(await id(a)).not.toBe(await id(a, 0, 'USD'));
  expect(await id(a, 1)).toBe((await id(a)) + '-1');
});

test('saldo esperado: sin escribir no dice nada; avisa la diferencia', () => {
  expect(avisoSaldoEsperado(null, 10, 'ARS')).toBeNull();
  expect(avisoSaldoEsperado(10.1, 10.1, 'ARS')).toBe('');
  expect(avisoSaldoEsperado(-10, 10, 'ARS')).toContain('No coincide');
});
