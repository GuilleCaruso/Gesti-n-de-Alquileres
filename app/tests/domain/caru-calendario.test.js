import { describe, expect, it } from 'vitest';
import { agrupar, atrasadaDesde, COLORES, colorDe, correr, diasDeLaSemana, diasDelMes, nombreDelTipo } from '../../src/domain/caru-calendario.js';

const tarea = (id, extra = {}) => ({ id, casoId: id, pasoId: 'lista', estado: 'pendiente', responsableUid: 'juan', grupo: null, vence: '2026-12-16', ...extra });
const recurrente = { id: 'x', origen: { tipo: 'recurrente' }, pasos: [{ id: 'lista', plazo: { dias: 0 } }] };

describe('colores por tipo', () => {
  it('cada flujo de la versión 1 tiene el suyo y deudores es azul', () => {
    const v1 = ['deudores', 'renovacion', 'aumentos', 'avisos', 'arca', 'reparacion', 'tasacion', 'liquidaciones'];
    expect(colorDe('deudores')).toBe('azul');
    expect(new Set(v1.map(colorDe)).size).toBe(v1.length);
  });
  it('un flujo nuevo recibe siempre el mismo color de la paleta, nunca el azul de deudores', () => {
    for (const id of ['abc123', 'Zk9QpLm2', 'entrega-de-cartel']) {
      expect(COLORES).toContain(colorDe(id));
      expect(colorDe(id)).not.toBe('azul');
      expect(colorDe(id)).toBe(colorDe(id));
    }
  });
  it('la paleta no tiene rojo ni naranja', () => expect(COLORES.join()).not.toMatch(/rojo|naranja/));
});

describe('nombre del grupo', () => {
  it('plural de los conocidos', () => expect(nombreDelTipo('renovacion', 11)).toBe('11 renovaciones'));
  it('un flujo del usuario usa su nombre', () => expect(nombreDelTipo('zzz', 3, { nombre: 'Entrega de cartel' })).toBe('3 tareas de Entrega de cartel'));
});

describe('atrasadaDesde', () => {
  const flujo = (frecuencia, dia) => ({ recurrencia: { frecuencia, dia } });
  it('mensual creada tarde: el día del flujo en el mes del caso', () => {
    const t = tarea('rec_deudores_2026-12', { atrasada: true, vence: '2026-12-14' });
    expect(atrasadaDesde(t, recurrente, flujo('mensual', 11))).toBe('2026-12-11');
  });
  it('semanal creada tarde: el día de esa semana', () => {
    const t = tarea('rec_avisos_2026-W50', { atrasada: true, vence: '2026-12-10' });
    expect(atrasadaDesde(t, recurrente, flujo('semanal', 1))).toBe('2026-12-07');
  });
  it('renovación: fin del contrato más los días del paso', () => {
    const caso = { origen: { tipo: 'renovacion' }, pasos: [{ id: 'renueva', plazo: { dias: -60, desde: 'finContrato' } }] };
    const t = tarea('t1', { casoId: 'renov_con_09_2027-01-22', pasoId: 'renueva', atrasada: true, vence: '2026-12-14' });
    expect(atrasadaDesde(t, caso)).toBe('2026-11-23');
  });
  it('si no se puede saber, la fecha de vencimiento', () => {
    expect(atrasadaDesde(tarea('t2', { atrasada: true, vence: '2026-12-14' }), { origen: { tipo: 'manual' }, pasos: [] })).toBe('2026-12-14');
  });
  it('reprogramada, o vencida sin haberse creado tarde: su fecha', () => {
    const f = flujo('mensual', 11);
    expect(atrasadaDesde(tarea('rec_deudores_2026-12', { atrasada: true, vence: '2026-12-14', reprogramaciones: 1 }), recurrente, f)).toBe('2026-12-14');
    expect(atrasadaDesde(tarea('rec_deudores_2026-12', { vence: '2026-12-14' }), recurrente, f)).toBe('2026-12-14');
  });
});

describe('agrupar', () => {
  const hoy = '2026-12-15';
  const casos = new Map(['a', 'b', 'c', 'd', 'e'].map((id) => [id, { flujoId: 'renovacion', pasos: [] }]));
  it('junta mismo tipo, responsable y día; separa lo demás', () => {
    const grupos = agrupar([tarea('a'), tarea('b'), tarea('c', { responsableUid: null, grupo: 'administracion' }), tarea('d', { vence: '2026-12-17' })], { hoy, casos });
    expect(grupos.map((g) => [g.dia, g.responsableUid, g.tareas.map((t) => t.id).join()])).toEqual([
      ['2026-12-16', 'juan', 'a,b'], ['2026-12-16', null, 'c'], ['2026-12-17', 'juan', 'd'],
    ]);
  });
  it('las atrasadas y las anticipadas no se mezclan con las demás', () => {
    const grupos = agrupar([tarea('a', { vence: '2026-12-11' }), tarea('b'), tarea('e', { seCrea: '2026-12-16', flujoId: 'renovacion' }), tarea('c', { estado: 'hecha' })], { hoy, casos });
    expect(grupos.map((g) => [g.atrasada, g.anticipada, g.tareas.length])).toEqual([[true, false, 1], [false, false, 1], [false, true, 1]]);
  });
});

describe('semana y mes', () => {
  it('la semana va de lunes a domingo (el domingo es de la que termina)', () => {
    expect(diasDeLaSemana('2026-12-13')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
  });
  it('el mes trae semanas completas', () => {
    const dias = diasDelMes('2026-12-13');
    expect([dias[0], dias.at(-1), dias.length]).toEqual(['2026-11-30', '2027-01-03', 35]);
  });
  it('correr de a una semana o un mes', () => {
    expect(correr('2026-12-13', 'semana', 1)).toBe('2026-12-20');
    expect(correr('2026-12-31', 'mes', 1)).toBe('2027-01-01');
    expect(correr('2027-01-15', 'mes', -1)).toBe('2026-12-01');
  });
});
