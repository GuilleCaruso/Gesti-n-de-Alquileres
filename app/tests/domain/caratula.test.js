import { describe, expect, test } from 'vitest';
import { datosCaratula, enHojas, garantiaDe, mesesDeCaratula, normalizarGarantias, textoAumento, textoGarantia, tramosDeAlquiler } from '../../src/domain/caratula.js';
import { armarLoteConfirmacion, entradaVacia } from '../../src/domain/entrada.js';

const cargado = (iso) => ({ toDate: () => new Date(iso + 'T15:00:00Z') });
const base = { id: 'c1', numero: '12', estado: 'Activo', propertyId: 'pr1', ownerId: 'o1', tenantId: 't1', inicio: '2026-03-01', fin: '2028-02-29', alquilerActual: 100000, tipoAumento: 'IPC', frecuencia: 3, proxAct: '2026-06-01', historial: [], creadoEn: cargado('2026-02-20') };
const HOY = '2026-12-26';

describe('tramos de alquiler', () => {
  test('un contrato nuevo muestra solo el primer tramo, hasta la próxima actualización', () => {
    expect(tramosDeAlquiler(base, '2026-03-10')).toEqual([{ desde: 1, hasta: 3, monto: 100000 }]);
  });
  test('un tramo por aumento, y no se inventa lo que viene', () => {
    const c = { ...base, alquilerActual: 130000, proxAct: '2026-12-01', historial: [
      { fecha: '2026-06-01', anterior: 100000, nuevo: 110000 }, { fecha: '2026-09-01', anterior: 110000, nuevo: 130000 }] };
    expect(tramosDeAlquiler(c, '2026-10-10')).toEqual([{ desde: 1, hasta: 3, monto: 100000 }, { desde: 4, hasta: 6, monto: 110000 }, { desde: 7, hasta: 9, monto: 130000 }]);
    // con la actualización pendiente, llega hasta el mes en curso
    expect(tramosDeAlquiler(c, HOY).at(-1)).toEqual({ desde: 7, hasta: 10, monto: 130000 });
  });
  test('un aumento ya cargado que rige el mes que viene aparece', () => {
    const c = { ...base, alquilerActual: 110000, proxAct: '2026-09-01', historial: [{ fecha: '2026-06-01', anterior: 100000, nuevo: 110000 }] };
    expect(tramosDeAlquiler(c, '2026-05-28')).toEqual([{ desde: 1, hasta: 3, monto: 100000 }, { desde: 4, hasta: 6, monto: 110000 }]);
  });
  test('sin aumento: hasta el fin', () => {
    expect(tramosDeAlquiler({ ...base, tipoAumento: 'SinAumento', proxAct: '' }, HOY)).toEqual([{ desde: 1, hasta: 24, monto: 100000 }]);
  });
  test('cargado ya empezado: lo de antes queda para completar', () => {
    const c = { ...base, inicio: '2025-03-01', fin: '2027-02-28', proxAct: '2027-01-01', creadoEn: cargado('2026-11-08') };
    expect(tramosDeAlquiler(c, HOY)).toEqual([{ desde: 1, hasta: 20, monto: null }, { desde: 21, hasta: 22, monto: 100000 }]);
  });
  test('finalizado: hasta el mes en que terminó', () => {
    expect(tramosDeAlquiler({ ...base, estado: 'Finalizado', finalizadoEl: '2026-05-15', tipoAumento: 'SinAumento' }, HOY)).toEqual([{ desde: 1, hasta: 3, monto: 100000 }]);
  });
});

test('texto del aumento', () => {
  expect(textoAumento(base)).toBe('AUMENTO C/3 MESES POR IPC');
  expect(textoAumento({ tipoAumento: 'Fijo', pctFijo: 7.5, frecuencia: 6 })).toBe('AUMENTO C/6 MESES DEL 7,5%');
  expect(textoAumento({ tipoAumento: 'SinAumento' })).toBe('SIN AUMENTO');
  expect(textoAumento({})).toBe('AUMENTO');
});

test('una fila por mes, y lo que no entra sigue en otra hoja', () => {
  const filas = mesesDeCaratula(base);
  expect(filas).toHaveLength(24);
  expect([filas[0], filas[23]]).toEqual([{ n: 1, mes: 'Marzo 2026' }, { n: 24, mes: 'Febrero 2028' }]);
  expect(enHojas(mesesDeCaratula({ inicio: '2026-01-01', fin: '2028-12-31' })).map((h) => h.length)).toEqual([25, 11]);
  expect(enHojas([])).toEqual([[]]);
});

describe('tipo de garantía', () => {
  test('solo lo cargado, uno por garante, y el detalle solo en "Otro"', () => {
    const g = normalizarGarantias([{ personaId: 'g1', tipo: 'Escritura', detalle: 'x' }, { personaId: 'g1', tipo: 'Otro' }, { personaId: '', tipo: 'Escritura' }, { personaId: 'g2', tipo: '' }, { personaId: 'g3', tipo: 'Otro', detalle: ' Aval ' }]);
    expect(g).toEqual([{ personaId: 'g1', tipo: 'Escritura', detalle: '' }, { personaId: 'g3', tipo: 'Otro', detalle: 'Aval' }]);
    expect(textoGarantia(garantiaDe({ garantias: g }, 'g3'))).toBe('Aval');
    expect(textoGarantia(garantiaDe({}, 'g1'))).toBe('');
  });
  test('Entrada la guarda en el contrato con el id de cada garante', () => {
    const e = { ...entradaVacia('2026-03-01'), id: 'e1' };
    e.garantes = [{ modo: 'existente', id: 'g1', datos: {}, garantia: { tipo: 'Escritura', detalle: '' } }, { modo: 'nueva', datos: { nombre: 'A' }, garantia: { tipo: 'Otro', detalle: 'Aval' } }, { modo: 'nueva', datos: {} }];
    const l = armarLoteConfirmacion(e, { nuevosIds: { propietarioId: 'o', inquilinosIds: ['t'], garantesIds: [null, 'n2', 'n3'], propiedadId: 'p', contratoId: 'c' } });
    expect(l.contrato.data.garantias).toEqual([{ personaId: 'g1', tipo: 'Escritura', detalle: '' }, { personaId: 'n2', tipo: 'Otro', detalle: 'Aval' }]);
  });
});

test('con un contrato viejo e incompleto no aparece ningún undefined', () => {
  const x = datosCaratula({ id: 'c', propertyId: 'no', tenantId: 'no', estado: 'Finalizado', inicio: '2020-01-01', fin: '2020-12-31' }, { personas: [], propiedades: [] }, HOY);
  expect(JSON.stringify(x)).not.toMatch(/undefined|NaN|—/);
  expect(x).toMatchObject({ numero: '', direccion: '', garantes: [], aparte: [], cuentas: [['Luz', ''], ['Gas', '']], duracion: 12 });
  expect(x.tramos).toEqual([{ meses: '1-12', importe: '' }]);
});
