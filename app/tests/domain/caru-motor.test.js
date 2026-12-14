// El motor diario de Carmencita (docs/caru.md, sección 5): qué casos hay que crear al abrir la app.
import { describe, expect, test } from 'vitest';
import { armarFlujo, FLUJOS_V1 } from '../../src/domain/caru-flujos.js';
import { deQuien } from '../../src/domain/caru-ventas.js';
import { anticipadas, casoDeRenovacion, casoDeReparacion, planDelMotor, problemaConArranque } from '../../src/domain/caru-motor.js';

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
  test('aunque ya haya corrido hoy, revisa lo pendiente (y no vuelve a anotar el día)', () => {
    const p = plan({ fechaArranque: '2026-12-14', ultimaCorrida: '2026-12-14' }, '2026-12-14');
    expect(ids(p)).toEqual(['rec_avisos_2026-W51', 'rec_deudores_2026-12']);
    expect(p.marcar).toBe(false);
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

describe('ponerse al día: arranque el domingo 13/12', () => {
  const config = { fechaArranque: '2026-12-13', ultimaCorrida: '2026-12-13' };
  const contratos = [contrato('a40', '2027-01-22'), contrato('vencido', '2026-10-31')];

  test('deudores de diciembre sí, aumentos y ARCA de noviembre no, renovación a 40 días sí, vencido sin renovar no', () => {
    const p = plan(config, '2026-12-13', { contratos });
    expect(ids(p)).toEqual(['rec_deudores_2026-12', 'renov_a40_2027-01-22']);
    const deudores = p.casos.find((c) => c.casoId === 'rec_deudores_2026-12');
    expect(deudores.tarea).toMatchObject({ vence: '2026-12-14', atrasada: true, grupo: 'administracion' });
    expect(p.casos.find((c) => c.casoId === 'renov_a40_2027-01-22').tarea).toMatchObject({ vence: '2026-12-14', atrasada: true });
  });
  test('el domingo no se crea la de los lunes de la semana que termina: mañana nace la nueva', () => {
    expect(ids(plan(config, '2026-12-13'))).toEqual(['rec_deudores_2026-12']);
    expect(ids(plan(config, '2026-12-14'))).toContain('rec_avisos_2026-W51');
    expect(ids(plan(config, '2026-12-14'))).not.toContain('rec_avisos_2026-W50');
  });
  test('la segunda corrida del mismo día no duplica', () => {
    const casosAbiertos = plan(config, '2026-12-13', { contratos }).casos.map((c) => ({ id: c.casoId, ...c.caso }));
    expect(plan(config, '2026-12-13', { contratos, casosAbiertos }).casos).toEqual([]);
  });
});

describe('recurrentes', () => {
  test('como máximo una por flujo: la de la semana y la del mes en curso, sin acumular atrasos viejos', () => {
    const p = plan({ fechaArranque: '2026-12-14', ultimaCorrida: '2026-12-22' }, '2027-01-12');
    expect(ids(p)).toEqual(['rec_avisos_2027-W02', 'rec_deudores_2027-01']);
    expect(p.casos[0].tarea).toMatchObject({ vence: '2027-01-12', atrasada: true });
  });
  test('el mensual cuyo día es hoy se crea para hoy', () => {
    const p = plan({ fechaArranque: '2026-12-14' }, '2026-12-25');
    const aumentos = p.casos.find((c) => c.casoId === 'rec_aumentos_2026-12');
    expect(aumentos.caso.titulo).toBe('Aumentos del mes siguiente – diciembre 2026');
    expect(aumentos.tarea).toMatchObject({ vence: '2026-12-25', atrasada: false, grupo: 'administracion', responsableUid: null });
    expect(ids(p)).toContain('rec_arca_2026-12');
  });
  test('un día de recurrencia que cae domingo vence el lunes', () => {
    // el 11 de abril de 2027 es domingo
    const p = plan({ fechaArranque: '2027-04-10' }, '2027-04-11', { flujos: flujos.filter((f) => f.id === 'deudores') });
    expect(ids(p)).toEqual(['rec_deudores_2027-04']);
    expect(p.casos[0].tarea).toMatchObject({ vence: '2027-04-12', atrasada: false });
  });
});

describe('ponerse al día antes de un domingo: solo se saltea lo que se reemplaza el próximo día hábil', () => {
  const recurrente = (recurrencia) => [{ ...flujos.find((f) => f.id === 'avisos'), recurrencia: { ...recurrencia, responsable: { tipo: 'admin' } } }];
  const casos = (recurrencia, hoy) => plan({ fechaArranque: '2026-10-01' }, hoy, { flujos: recurrente(recurrencia) });

  test('la de los viernes vista el sábado se crea (el lunes todavía no nace la siguiente)', () => {
    const p = casos({ frecuencia: 'semanal', dia: 5 }, '2026-12-12');
    expect(ids(p)).toEqual(['rec_avisos_2026-W50']);
    expect(p.casos[0].tarea).toMatchObject({ vence: '2026-12-12', atrasada: true });
  });
  test('la mensual del 30 vista el sábado 31 se crea (la de noviembre recién nace el 30/11)', () => {
    expect(ids(casos({ frecuencia: 'mensual', dia: 30 }, '2026-10-31'))).toEqual(['rec_avisos_2026-10']);
  });
  test('la mensual del 11 vista el domingo 13 se crea para el lunes', () => {
    const p = casos({ frecuencia: 'mensual', dia: 11 }, '2026-12-13');
    expect(ids(p)).toEqual(['rec_avisos_2026-12']);
    expect(p.casos[0].tarea).toMatchObject({ vence: '2026-12-14', atrasada: true });
  });
  test('una semanal programada en domingo se crea ese domingo', () => {
    expect(ids(casos({ frecuencia: 'semanal', dia: 7 }, '2026-12-13'))).toEqual(['rec_avisos_2026-W50']);
  });
});

describe('lo que se viene en los próximos 7 días', () => {
  const config = { fechaArranque: '2026-12-13' };
  const viene = (hoy, extra = {}) => anticipadas({ config, flujos, contratos: [], propiedades, casosAbiertos: [], usuario: emp, usuarios, hoy, ...extra });
  const lista = (r) => r.map((t) => `${t.casoId} ${t.seCrea}`);

  test('el domingo 13 anuncia los avisos del lunes 14; lo que se crea hoy no se anuncia', () => {
    const r = viene('2026-12-13');
    expect(lista(r)).toEqual(['rec_avisos_2026-W51 2026-12-14']);
    expect(r[0]).toMatchObject({ estado: 'pendiente', vence: '2026-12-14', atrasada: false, responsableUid: 'a1', casoTitulo: 'Mejorar avisos publicados – 14/12/2026' });
  });
  test('incluye el día 7 y las renovaciones que cruzan los 60 días en ese lapso', () => {
    const r = viene('2026-12-18', { contratos: [contrato('c1', '2027-02-20'), contrato('lejos', '2027-06-30')] });
    expect(lista(r)).toEqual(['rec_avisos_2026-W52 2026-12-21', 'renov_c1_2027-02-20 2026-12-22', 'rec_aumentos_2026-12 2026-12-25', 'rec_arca_2026-12 2026-12-25']);
    expect(lista(viene('2026-12-14'))).toContain('rec_avisos_2026-W52 2026-12-21');
  });
  test('no anuncia lo que ya está abierto', () => {
    expect(viene('2026-12-13', { casosAbiertos: [{ id: 'rec_avisos_2026-W51' }] })).toEqual([]);
  });
  test('"Mías" las filtra igual que a las tareas: las propias y las de los grupos', () => {
    const r = viene('2026-12-23'); // avisos del 28 (administrador) y aumentos y ARCA del 25
    const grupos = { administracion: { miembros: ['e1'] } };
    expect(deQuien(r, '', emp, grupos).map((t) => t.casoId)).toEqual(['rec_aumentos_2026-12']);
    expect(deQuien(r, '', admin, grupos).map((t) => t.casoId).sort()).toEqual(['rec_arca_2026-12', 'rec_avisos_2026-W53']);
    expect(deQuien(r, 'todas', emp, grupos)).toHaveLength(3);
  });
  test('sin fecha de arranque no anuncia nada', () => {
    expect(viene('2026-12-13', { config: {} })).toEqual([]);
  });
});

describe('renovación', () => {
  const config = { fechaArranque: '2026-12-14', ultimaCorrida: '2026-12-15' };
  const renovaciones = (contratos, hoy, extra) => plan(config, hoy, { contratos, flujos: flujos.filter((f) => f.id === 'renovacion'), ...extra });

  test('crea la del contrato que cruza los 60 días hoy', () => {
    const p = renovaciones([contrato('c1', '2027-02-14')], '2026-12-16'); // 60 días antes: 16/12
    expect(ids(p)).toEqual(['renov_c1_2027-02-14']);
    expect(p.casos[0].caso).toMatchObject({ titulo: 'Renovación – Calle Uno 100', contractId: 'c1', grupo: 'administracion', origen: { tipo: 'renovacion', id: 'c1' } });
    expect(p.casos[0].tarea).toMatchObject({ pasoId: 'renueva', vence: '2026-12-16', atrasada: false });
  });
  test('también los que ya habían cruzado antes del arranque, hasta el día en que terminan', () => {
    const p = renovaciones([contrato('antes', '2027-02-11'), contrato('hoy', '2026-12-16')], '2026-12-16');
    expect(ids(p)).toEqual(['renov_antes_2027-02-11', 'renov_hoy_2026-12-16']);
  });
  test('quedan afuera los vencidos sin renovar, los que no llegaron, los finalizados y los sin fecha de fin', () => {
    const p = renovaciones([contrato('vencido', '2026-12-15'), contrato('lejos', '2027-06-30'), contrato('fin', '2027-02-14', { estado: 'Finalizado' }), contrato('sin', '')], '2026-12-16');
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
