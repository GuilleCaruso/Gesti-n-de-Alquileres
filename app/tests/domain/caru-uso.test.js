// Hoja "Uso de Carmencita" del Resumen del mes (docs/caru.md, sección 12). Se calcula de los eventos del mes.
import { describe, expect, test } from 'vitest';
import { hojaDeUso, limitesDelMes, usoDeCarmencita } from '../../src/domain/caru-uso.js';

const en = (iso) => new Date(iso);
const pasos = [{ id: 'a', titulo: 'Informe', tipo: 'sino' }, { id: 'b', titulo: 'Decisión', tipo: 'opciones' }];
const caso = (id, extra = {}) => ({ id, flujoId: 'f1', titulo: 'Caso ' + id, pasos, estado: 'cerrado', creadoEn: en('2026-12-01T12:00:00Z'), ...extra });
const flujos = [{ id: 'f1', nombre: 'Tasación' }];
const tarea = (id, pasoId, creada, respondida) => ({ id, casoId: 'k1', pasoId, estado: 'hecha', creadaEn: en(creada), respondidaEn: en(respondida) });
const ev = (tareaId, tipo, valor, mas = {}) => ({ casoId: 'k1', tareaId, pasoId: 'a', tipo, valor, en: en('2026-12-10T12:00:00Z'), ...mas });
const calcular = (extra) => usoDeCarmencita({ periodo: '2026-12', hoy: '2026-12-31', flujos, casos: [caso('k1')], tareas: [], eventos: [], ...extra });
const fila = (u, titulo) => u.pasos.find((p) => p.paso === titulo);

describe('uso de Carmencita', () => {
  test('el mes va según la hora de Argentina', () => {
    expect(limitesDelMes('2026-12')).toEqual([en('2026-12-01T03:00:00Z'), en('2027-01-01T03:00:00Z')]);
  });

  test('cantidad y mediana de días entre creada y respondida, de lo respondido en el mes', () => {
    const u = calcular({ tareas: [
      tarea('t1', 'a', '2026-12-01T12:00:00Z', '2026-12-02T12:00:00Z'),
      tarea('t2', 'a', '2026-12-01T12:00:00Z', '2026-12-04T12:00:00Z'),
      tarea('t3', 'a', '2026-11-20T12:00:00Z', '2026-12-08T12:00:00Z'),
      tarea('t4', 'a', '2026-11-01T12:00:00Z', '2026-11-08T12:00:00Z'),
      { ...tarea('t5', 'a', '2026-12-01T12:00:00Z', '2026-12-02T12:00:00Z'), estado: 'pendiente' },
    ] });
    expect(fila(u, 'Informe')).toMatchObject({ flujo: 'Tasación', respondidas: 3, mediana: 3 });
  });

  test('reprogramaciones y respuestas "No", sin contar lo deshecho', () => {
    const u = calcular({ eventos: [
      ev('t1', 'respuesta', 'no'),
      ev('t1', 'respuesta', 'No', { pasoId: 'b', tareaId: 't9' }),
      ev('t2', 'reprogramacion', { vence: '2026-12-12' }),
      ev('t3', 'reprogramacion', { respuesta: 'no', vence: '2026-12-12' }),
      ev('t4', 'respuesta', 'no'),
      ev('t4', 'deshacer', null, { en: en('2026-12-11T12:00:00Z') }),
      ev('t5', 'respuesta', 'no', { en: en('2026-11-30T12:00:00Z') }),
    ] });
    expect(fila(u, 'Informe')).toMatchObject({ reprogramaciones: 2, no: 2 });
    expect(fila(u, 'Decisión')).toMatchObject({ no: 1 });
  });

  test('"Deshacer" anula una respuesta, nunca una reprogramación', () => {
    const u = calcular({ eventos: [
      ev('t1', 'respuesta', 'no', { en: en('2026-12-02T12:00:00Z') }),
      ev('t1', 'reprogramacion', { vence: '2026-12-12' }, { en: en('2026-12-03T12:00:00Z') }),
      ev('t1', 'deshacer', null, { en: en('2026-12-04T12:00:00Z') }),
    ] });
    expect(fila(u, 'Informe')).toMatchObject({ reprogramaciones: 1, no: 0 });
  });

  test('los pedidos de ayuda van con su texto', () => {
    const u = calcular({ eventos: [ev('t1', 'pedidoAyuda', 'No encuentro el informe'), ev('t1', 'pedidoAyuda', null)] });
    expect(fila(u, 'Informe')).toMatchObject({ ayudas: 2, textos: ['No encuentro el informe'] });
  });

  test('casos abiertos hace más de 14 días', () => {
    const u = calcular({ casos: [
      caso('viejo', { estado: 'abierto', creadoEn: en('2026-12-16T12:00:00Z') }),
      caso('justo', { estado: 'abierto', creadoEn: en('2026-12-17T12:00:00Z') }),
      caso('cerrado'),
    ] });
    expect(u.abiertos).toEqual([{ titulo: 'Caso viejo', flujo: 'Tasación', arrancado: '2026-12-16', dias: 15 }]);
  });

  test('la hoja del Excel; sin nada que contar, no hay hoja', () => {
    expect(hojaDeUso(calcular({}))).toBeNull();
    const h = hojaDeUso(calcular({ eventos: [ev('t1', 'pedidoAyuda', 'x'), ev('t1', 'pedidoAyuda', 'y')], casos: [caso('k1', { estado: 'abierto' })] }));
    expect(h.sheet).toBe('Uso de Carmencita');
    expect(h.data[1]).toEqual(['Tasación', 'Informe', 0, null, 0, 0, 2, 'x | y']);
    expect(h.data.at(-1)).toEqual(['Caso k1', 'Tasación', '01/12/2026', 30]);
  });
});
