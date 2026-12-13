// El motor diario de Carmencita (docs/caru.md, sección 5): qué casos hay que crear al abrir la app.
import { describe, expect, test } from 'vitest';
import { armarFlujo, FLUJOS_V1 } from '../../src/domain/caru-flujos.js';
import { casoDeRenovacion, casoDeReparacion, planDelMotor, problemaConArranque } from '../../src/domain/caru-motor.js';

const admin = { uid: 'a1', nombre: 'Admin Uno', rol: 'admin', activo: true };
const emp = { uid: 'e1', nombre: 'Empleada Uno', rol: 'empleado', activo: true };
const usuarios = [admin, emp];
const flujos = FLUJOS_V1.map((f) => ({ id: f.id, ...armarFlujo(f) }));
const propiedades = [{ id: 'p1', direccion: 'Calle Uno 100' }];
const contrato = (id, fin, extra = {}) => ({ id, propertyId: 'p1', estado: 'Activo', fin, ...extra });

const plan = (config, hoy, extra = {}) => planDelMotor({ config, flujos, contratos: [], propiedades, casosAbiertos: [], usuario: emp, usuarios, hoy, ...extra });
const ids = (p) => p.casos.map((c) => c.casoId).sort();

describe('cuándo corre', () => {
  test('sin fecha de arranque, o con una futura, no genera nada ni anota la corrida', () => {
    expect(plan({}, '2026-12-14')).toEqual({ casos: [], marcar: false });
    expect(plan({ fechaArranque: '2026-12-20' }, '2026-12-14')).toEqual({ casos: [], marcar: false });
  });
  test('si ya corrió hoy, no hace nada', () => {
    expect(plan({ fechaArranque: '2026-12-14', ultimaCorrida: '2026-12-14' }, '2026-12-14')).toEqual({ casos: [], marcar: false });
  });
  test('sin flujos activos no anota la corrida (así no se pierde nada)', () => {
    expect(plan({ fechaArranque: '2026-12-14' }, '2026-12-14', { flujos: [] })).toEqual({ casos: [], marcar: false });
  });
});

describe('fecha de arranque', () => {
  test('se puede atrasar, nunca adelantar', () => {
    expect(problemaConArranque('2026-12-14', undefined)).toBe('');
    expect(problemaConArranque('2026-12-21', '2026-12-14')).toBe('');
    expect(problemaConArranque('2026-12-13', '2026-12-14')).toContain('no se puede adelantar');
    expect(problemaConArranque('', '2026-12-14')).toContain('dd/mm/aaaa');
  });
});

describe('recurrentes', () => {
  test('el lunes del arranque: los avisos de portales, para ese día', () => {
    const p = plan({ fechaArranque: '2026-12-14' }, '2026-12-14');
    expect(ids(p)).toEqual(['rec_avisos_2026-W51']);
    expect(p.marcar).toBe(true);
    expect(p.casos[0].caso).toMatchObject({ flujoId: 'avisos', titulo: 'Mejorar avisos publicados – 14/12/2026', origen: { tipo: 'recurrente', id: 'avisos' } });
    expect(p.casos[0].tarea).toMatchObject({ vence: '2026-12-14', atrasada: false, responsableUid: 'a1' });
  });
  test('se pone al día cruzando una semana y un mes; lo atrasado vence hoy y queda marcado', () => {
    const p = plan({ fechaArranque: '2026-12-14', ultimaCorrida: '2026-12-22' }, '2027-01-12');
    expect(ids(p)).toEqual(['rec_arca_2026-12', 'rec_aumentos_2026-12', 'rec_avisos_2026-W53', 'rec_avisos_2027-W01', 'rec_avisos_2027-W02', 'rec_deudores_2027-01']);
    const aumentos = p.casos.find((c) => c.casoId === 'rec_aumentos_2026-12');
    expect(aumentos.caso.titulo).toBe('Aumentos del mes siguiente – diciembre 2026');
    expect(aumentos.tarea).toMatchObject({ vence: '2027-01-12', atrasada: true, grupo: 'administracion', responsableUid: null });
  });
  test('un día de recurrencia que cae domingo vence el lunes', () => {
    // el 11 de abril de 2027 es domingo
    const p = plan({ fechaArranque: '2027-04-10', ultimaCorrida: '2027-04-10' }, '2027-04-11');
    expect(ids(p)).toEqual(['rec_deudores_2027-04']);
    expect(p.casos[0].tarea).toMatchObject({ vence: '2027-04-12', atrasada: false });
  });
});

describe('renovación', () => {
  const config = { fechaArranque: '2026-12-14', ultimaCorrida: '2026-12-15' };
  const renovaciones = (contratos, hoy, extra) => plan(config, hoy, { contratos, flujos: flujos.filter((f) => f.id === 'renovacion'), ...extra });

  test('crea la del contrato que cruza los 60 días entre el arranque y hoy', () => {
    const p = renovaciones([contrato('c1', '2027-02-14')], '2026-12-16'); // 60 días antes: 16/12
    expect(ids(p)).toEqual(['renov_c1_2027-02-14']);
    expect(p.casos[0].caso).toMatchObject({ titulo: 'Renovación – Calle Uno 100', contractId: 'c1', grupo: 'administracion', origen: { tipo: 'renovacion', id: 'c1' } });
    expect(p.casos[0].tarea).toMatchObject({ pasoId: 'renueva', vence: '2026-12-16', atrasada: false });
  });
  test('quedan afuera los que ya estaban a menos de 60 días al arrancar, los que no llegaron, los finalizados y los sin fecha de fin', () => {
    const p = renovaciones([contrato('antes', '2027-02-11'), contrato('lejos', '2027-06-30'), contrato('fin', '2027-02-14', { estado: 'Finalizado' }), contrato('sin', '')], '2026-12-16');
    expect(p.casos).toEqual([]);
  });
  test('no abre otra si ese contrato ya tiene una renovación abierta, aunque haya cambiado la fecha de fin', () => {
    const casosAbiertos = [{ estado: 'abierto', contractId: 'c1', origen: { tipo: 'renovacion', id: 'c1' } }];
    expect(renovaciones([contrato('c1', '2027-02-14')], '2026-12-16', { casosAbiertos }).casos).toEqual([]);
  });
  test('arrancada a mano con el plazo ya vencido: vence hoy y queda atrasada, con el mismo id que la automática', () => {
    const r = casoDeRenovacion({ flujo: flujos[1], contrato: contrato('c1', '2027-01-15'), propiedades, usuario: emp, usuarios, hoy: '2026-12-16' });
    expect(r.casoId).toBe('renov_c1_2027-01-15');
    expect(r.tarea).toMatchObject({ vence: '2026-12-16', atrasada: true });
  });
  test('la reparación lleva el id del arreglo y su dirección', () => {
    const r = casoDeReparacion({ flujo: flujos[2], arreglo: { id: 'ar1', propertyId: 'p1', contractId: null, descripcion: 'Pérdida' }, propiedades, usuario: emp, usuarios, hoy: '2026-12-16' });
    expect(r.casoId).toBe('rep_ar1');
    expect(r.caso).toMatchObject({ titulo: 'Reparación – Calle Uno 100: Pérdida', arregloId: 'ar1', origen: { tipo: 'reparacion', id: 'ar1' } });
    expect(r.caso).not.toHaveProperty('contractId');
  });
});
