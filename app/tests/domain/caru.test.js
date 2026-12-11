// Motor puro de Carmencita (docs/caru.md). Sin base de datos: entra un caso y una respuesta, sale qué escribir.
import { describe, expect, test } from 'vitest';
import {
  derivar, deshacer, habil, idRecurrente, idRenovacion, idReparacion, iniciarCaso, puedeDeshacer, puedeResponder,
  reprogramar, responder, responsableDe, respuestasDeCaso, semanaIso, sumarDias, tomar, vencimiento,
} from '../../src/domain/caru.js';

const admin = { uid: 'a1', nombre: 'Admin Uno', rol: 'admin', activo: true };
const emp = { uid: 'e1', nombre: 'Empleada Uno', rol: 'empleado', activo: true };
const emp2 = { uid: 'e2', nombre: 'Empleado Dos', rol: 'empleado', activo: true };
const baja = { uid: 'e9', nombre: 'Ex', rol: 'empleado', activo: false };
const usuarios = [emp2, emp, admin, baja];
const grupos = { administracion: { nombre: 'Administración', miembros: ['e1'] } };
const HOY = '2026-12-14'; // lunes

const terminar = (resultado, lead) => ({ accion: 'terminar', resultado, ...(lead ? { lead } : {}) });
const ir = (paso) => ({ accion: 'ir', paso });
const paso = (id, tipo, extra = {}) => ({ id, titulo: 'Paso ' + id, pregunta: `¿${id}?`, tipo, responsable: { tipo: 'admin' }, plazo: { dias: 0, desde: 'pasoAnterior' }, ...extra });
const flujo = (pasos, extra = {}) => ({ id: 'f1', nombre: 'Prueba', version: 3, soloAdmin: false, activo: true, arranque: 'manual', pasos, ...extra });

// Un caso ya arrancado, con su primera tarea (como quedan guardados).
function arrancado(pasos, extra = {}) {
  const r = iniciarCaso({ flujo: flujo(pasos, extra.flujo), casoId: 'k1', usuario: extra.usuario || admin, usuarios, grupos, hoy: HOY, origen: { tipo: 'manual' }, ...extra.datos });
  return { caso: { id: 'k1', creadoPor: (extra.usuario || admin).uid, ...r.caso }, tarea: { id: 't1', ...r.tarea } };
}
const responde = (c, valor, extra = {}) => responder({ caso: c.caso, tarea: c.tarea, valor, usuario: admin, usuarios, grupos, hoy: HOY, eventos: [], ...extra });

describe('fechas', () => {
  test('suma días cruzando mes y año', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(sumarDias('2027-01-02', -3)).toBe('2026-12-30');
  });
  test('un plazo que cae domingo pasa al lunes; el sábado queda', () => {
    expect(habil('2026-12-20')).toBe('2026-12-21');
    expect(habil('2026-12-19')).toBe('2026-12-19');
  });
  test('número de semana ISO, también en el cambio de año', () => {
    expect(semanaIso('2026-12-14')).toBe('2026-W51');
    expect(semanaIso('2027-01-01')).toBe('2026-W53');
    expect(semanaIso('2027-01-04')).toBe('2027-W01');
  });
  test('ids fijos para no duplicar casos', () => {
    expect(idRenovacion('c1', '2027-03-31')).toBe('renov_c1_2027-03-31');
    expect(idReparacion('ar1')).toBe('rep_ar1');
    expect(idRecurrente('f1', 'mensual', '2026-12-25')).toBe('rec_f1_2026-12');
    expect(idRecurrente('f1', 'semanal', '2026-12-14')).toBe('rec_f1_2026-W51');
  });
});

describe('vencimiento de un paso', () => {
  const ctx = { hoy: HOY, creado: '2026-12-10', respuestas: { visita: { fecha: '2026-12-17', hora: '10:30' }, dia: '2026-12-19' }, finContrato: '2027-03-01' };
  test('desde la creación del caso y desde el paso anterior', () => {
    expect(vencimiento({ dias: 5, desde: 'creacion' }, ctx)).toEqual({ vence: '2026-12-15', atrasada: false, hora: null });
    expect(vencimiento({ dias: 3, desde: 'pasoAnterior' }, ctx)).toEqual({ vence: '2026-12-17', atrasada: false, hora: null });
  });
  test('desde una fecha respondida; el mismo día conserva la hora', () => {
    expect(vencimiento({ dias: 0, desde: 'respuesta:visita' }, ctx)).toEqual({ vence: '2026-12-17', atrasada: false, hora: '10:30' });
    expect(vencimiento({ dias: 2, desde: 'respuesta:visita' }, ctx)).toEqual({ vence: '2026-12-19', atrasada: false, hora: null });
    expect(vencimiento({ dias: 1, desde: 'respuesta:dia' }, ctx).vence).toBe('2026-12-21');
  });
  test('desde el fin del contrato admite días negativos', () => {
    expect(vencimiento({ dias: -60, desde: 'finContrato' }, ctx).vence).toBe('2026-12-31');
  });
  test('si la fecha ya pasó, vence hoy y queda atrasada', () => {
    expect(vencimiento({ dias: -90, desde: 'finContrato' }, ctx)).toEqual({ vence: HOY, atrasada: true, hora: null });
  });
});

describe('responsable', () => {
  const ctx = { usuarios, usuario: emp, creadoPor: 'e2', respuestas: { quien: 'e1', baja: 'e9' }, soloAdmin: false };
  test('el administrador es el que ejecuta si lo es; si no, el primero por nombre', () => {
    expect(responsableDe({ tipo: 'admin' }, ctx)).toEqual({ responsableUid: 'a1', grupo: null });
    expect(responsableDe({ tipo: 'admin' }, { ...ctx, usuario: { ...admin, uid: 'a2' } }).responsableUid).toBe('a2');
  });
  test('grupo: queda sin tomar', () => {
    expect(responsableDe({ tipo: 'grupo', valor: 'administracion' }, ctx)).toEqual({ responsableUid: null, grupo: 'administracion' });
  });
  test('usuario, iniciador y respuesta; uno dado de baja pasa al administrador', () => {
    expect(responsableDe({ tipo: 'usuario', valor: 'e1' }, ctx).responsableUid).toBe('e1');
    expect(responsableDe({ tipo: 'iniciador' }, ctx).responsableUid).toBe('e2');
    expect(responsableDe({ tipo: 'respuesta', valor: 'quien' }, ctx).responsableUid).toBe('e1');
    expect(responsableDe({ tipo: 'respuesta', valor: 'baja' }, ctx).responsableUid).toBe('a1');
    expect(responsableDe({ tipo: 'usuario', valor: 'e9' }, ctx).responsableUid).toBe('a1');
  });
  test('en un caso solo del administrador, siempre el administrador', () => {
    expect(responsableDe({ tipo: 'grupo', valor: 'administracion' }, { ...ctx, soloAdmin: true })).toEqual({ responsableUid: 'a1', grupo: null });
  });
  test('sin ningún administrador activo, se avisa', () => {
    expect(() => responsableDe({ tipo: 'admin' }, { ...ctx, usuarios: [emp] })).toThrow('administrador activo');
  });
});

describe('arrancar un caso', () => {
  test('copia los pasos del flujo y crea la primera tarea', () => {
    const pasos = [paso('a', 'texto', { luego: ir('b'), responsable: { tipo: 'grupo', valor: 'administracion' } }), paso('b', 'sino', { si: terminar('Listo'), no: { accion: 'recordatorio', dias: 1 } })];
    const { caso, tarea } = iniciarCaso({ flujo: flujo(pasos), casoId: 'k1', usuario: emp, usuarios, grupos, hoy: HOY, origen: { tipo: 'manual' }, titulo: 'Calle Uno 100' });
    expect(caso).toEqual({ flujoId: 'f1', flujoVersion: 3, pasos, titulo: 'Calle Uno 100', soloAdmin: false, estado: 'abierto', origen: { tipo: 'manual' }, grupo: 'administracion' });
    expect(tarea).toEqual({ casoId: 'k1', pasoId: 'a', titulo: 'Paso a', pregunta: '¿a?', soloAdmin: false, grupo: 'administracion', responsableUid: null, vence: HOY,
      hora: null, atrasada: false, estado: 'pendiente', reprogramaciones: 0, alerta: false, intento: 0, anteriorId: null });
  });
  test('sin título usa el nombre del flujo; guarda contrato y arreglo cuando los hay', () => {
    const { caso } = arrancado([paso('a', 'tilde', { luego: terminar('Ok') })], { datos: { contractId: 'c1', arregloId: 'ar1' } });
    expect(caso.titulo).toBe('Prueba');
    expect(caso.contractId).toBe('c1');
    expect(caso.arregloId).toBe('ar1');
  });
  test('un flujo desactivado no se arranca', () => {
    expect(() => arrancado([paso('a', 'tilde')], { flujo: { activo: false } })).toThrow('desactivado');
  });
  test('un empleado no arranca un flujo solo del administrador', () => {
    expect(() => arrancado([paso('a', 'tilde')], { flujo: { soloAdmin: true }, usuario: emp })).toThrow('administrador');
  });
});

describe('responder', () => {
  test('sí / no: va al paso siguiente en la misma escritura', () => {
    const c = arrancado([paso('a', 'sino', { si: ir('b'), no: terminar('No') }), paso('b', 'monto', { luego: terminar('Ok'), plazo: { dias: 3, desde: 'pasoAnterior' } })]);
    const r = responde(c, 'si');
    expect(r.cambiosTarea).toEqual({ estado: 'hecha', respondidaPor: 'a1' });
    expect(r.evento).toEqual({ tareaId: 't1', pasoId: 'a', tipo: 'respuesta', valor: 'si' });
    expect(r.siguiente).toMatchObject({ casoId: 'k1', pasoId: 'b', vence: '2026-12-17', anteriorId: 't1', estado: 'pendiente' });
    expect(r.cierre).toBeNull();
  });
  test('terminar cierra el caso con su resultado', () => {
    const c = arrancado([paso('a', 'sino', { si: terminar('Aceptada', 'convertido'), no: terminar('No aceptó', 'inactivo') })]);
    const r = responde(c, 'no');
    expect(r.cierre).toEqual({ resultado: 'No aceptó', lead: 'inactivo' });
    expect(r.siguiente).toBeNull();
    expect(r.cambiosTarea.estado).toBe('hecha');
  });
  test('responder una tarea libre del grupo la toma', () => {
    const c = arrancado([paso('a', 'tilde', { luego: terminar('Ok'), responsable: { tipo: 'grupo', valor: 'administracion' } })]);
    expect(responde(c, true, { usuario: emp }).cambiosTarea).toEqual({ estado: 'hecha', respondidaPor: 'e1', responsableUid: 'e1' });
  });
  test('el administrador responde la tarea de otro sin cambiarle el responsable', () => {
    const c = arrancado([paso('a', 'tilde', { luego: terminar('Ok'), responsable: { tipo: 'usuario', valor: 'e1' } })]);
    expect(responde(c, true).cambiosTarea).toEqual({ estado: 'hecha', respondidaPor: 'a1' });
  });
  test('un empleado no responde la tarea de otro, ni la de un grupo que no es suyo, ni una ya respondida', () => {
    const de = (responsable) => arrancado([paso('a', 'tilde', { luego: terminar('Ok'), responsable })]);
    expect(() => responde(de({ tipo: 'usuario', valor: 'e2' }), true, { usuario: emp })).toThrow('no es tuya');
    expect(() => responde(de({ tipo: 'grupo', valor: 'administracion' }), true, { usuario: emp2 })).toThrow('no es tuya');
    const c = de({ tipo: 'admin' });
    c.tarea.estado = 'hecha';
    expect(() => responde(c, true)).toThrow('ya no está pendiente');
  });

  const reintento = paso('r', 'sino', { si: ir('fin'), reintentos: { max: 3, cadaDias: 3, alAgotar: terminar('Sin respuesta', 'inactivo') } });
  const fin = paso('fin', 'tilde', { luego: terminar('Ok') });
  test('recordatorio: la tarea sigue pendiente con otra fecha y no suma reprogramaciones', () => {
    const c = arrancado([paso('a', 'sino', { si: terminar('Ok'), no: { accion: 'recordatorio', dias: 6 } })]);
    const r = responde(c, 'no');
    expect(r.cambiosTarea).toEqual({ vence: '2026-12-21', hora: null, atrasada: false }); // el domingo 20 pasa al lunes
    expect(r.evento).toEqual({ tareaId: 't1', pasoId: 'a', tipo: 'respuesta', valor: 'no' });
    expect(r.siguiente).toBeNull();
    expect(r.cierre).toBeNull();
  });
  test('reintentos: recuerda con los "No" y al tercero hace lo del final', () => {
    const c = arrancado([reintento, fin]);
    const r1 = responde(c, 'no');
    expect(r1.cambiosTarea).toEqual({ vence: '2026-12-17', hora: null, atrasada: false, intento: 1 });
    c.tarea.intento = 2;
    const r3 = responde(c, 'no');
    expect(r3.cierre).toEqual({ resultado: 'Sin respuesta', lead: 'inactivo' });
    expect(r3.cambiosTarea.estado).toBe('hecha');
  });
  test('opciones: cada respuesta tiene su destino', () => {
    const c = arrancado([paso('a', 'opciones', { opciones: [{ valor: 'Sí', destino: terminar('Aceptada') }, { valor: 'Lo piensa', destino: { accion: 'recordatorio', dias: 7 } }] })]);
    expect(responde(c, 'Lo piensa').cambiosTarea.vence).toBe('2026-12-21');
    expect(responde(c, 'Sí').cierre).toEqual({ resultado: 'Aceptada' });
    expect(() => responde(c, 'Otra')).toThrow('Elegí');
  });
  test('"No" con destino reprogramar pide la fecha nueva y suma a la alerta', () => {
    const c = arrancado([paso('a', 'sino', { si: terminar('Ok'), no: { accion: 'reprogramar' } })]);
    expect(() => responde(c, 'no')).toThrow('fecha nueva');
    c.tarea.reprogramaciones = 2;
    const r = responde(c, 'no', { fechaNueva: '2026-12-18', horaNueva: '09:00' });
    expect(r.cambiosTarea).toEqual({ vence: '2026-12-18', hora: '09:00', atrasada: false, reprogramaciones: 3, alerta: true });
    expect(r.evento).toEqual({ tareaId: 't1', pasoId: 'a', tipo: 'reprogramacion', valor: { respuesta: 'no', vence: '2026-12-18' } });
  });

  test('cada tipo pide su respuesta', () => {
    const de = (tipo, extra) => arrancado([paso('a', tipo, { luego: terminar('Ok'), ...extra })]);
    expect(() => responde(de('texto'), '  ')).toThrow();
    expect(() => responde(de('monto'), 0)).toThrow();
    expect(() => responde(de('fecha'), '2026-13-01')).toThrow();
    expect(() => responde(de('fechaHora'), { fecha: '2026-12-20' })).toThrow('hora');
    expect(() => responde(de('usuario'), 'e9')).toThrow();
    expect(() => responde(de('tilde'), false)).toThrow();
    expect(() => responde(de('checklist', { items: ['uno', 'dos'] }), ['uno'])).toThrow('Faltan');
    expect(() => responde(de('formulario', { campos: [{ id: 'luz', etiqueta: 'Luz', tipo: 'numero', obligatorio: true }] }), { luz: '' })).toThrow('Luz');
    expect(responde(de('texto'), ' hola ').evento.valor).toBe('hola');
    expect(responde(de('monto'), 1500).evento.valor).toBe(1500);
    expect(responde(de('fechaHora'), { fecha: '2026-12-20', hora: '11:00' }).evento.valor).toEqual({ fecha: '2026-12-20', hora: '11:00' });
    expect(responde(de('usuario'), 'e1').evento.valor).toBe('e1');
    expect(responde(de('checklist', { items: ['uno', 'dos'] }), ['uno', 'dos']).evento.valor).toEqual(['uno', 'dos']);
    expect(responde(de('formulario', { campos: [{ id: 'luz', etiqueta: 'Luz', tipo: 'numero', obligatorio: false }] }), { luz: '12' }).evento.valor).toEqual({ luz: '12' });
  });
  test('un paso opcional se puede dejar vacío: deja su evento y sigue', () => {
    const c = arrancado([paso('a', 'texto', { opcional: true, luego: terminar('Ok') })]);
    const r = responde(c, '');
    expect(r.evento.valor).toBeNull();
    expect(r.cierre).toEqual({ resultado: 'Ok' });
  });
  test('el paso siguiente usa la fecha y la persona respondidas antes (salen de los eventos)', () => {
    const pasos = [paso('dia', 'fechaHora', { luego: ir('quien') }), paso('quien', 'usuario', { luego: ir('firma') }),
      paso('firma', 'tilde', { luego: terminar('Ok'), plazo: { dias: 0, desde: 'respuesta:dia' }, responsable: { tipo: 'respuesta', valor: 'quien' } })];
    const c = arrancado(pasos);
    c.tarea = { ...c.tarea, id: 't2', pasoId: 'quien' };
    const eventos = [{ tipo: 'respuesta', tareaId: 't1', pasoId: 'dia', valor: { fecha: '2026-12-23', hora: '16:00' }, en: 1 }];
    expect(responde(c, 'e1', { eventos }).siguiente).toMatchObject({ pasoId: 'firma', vence: '2026-12-23', hora: '16:00', responsableUid: 'e1' });
  });
  test('"desde la creación" cuenta desde el día en que se arrancó el caso (hora de Argentina)', () => {
    const c = arrancado([paso('a', 'tilde', { luego: ir('b') }), paso('b', 'tilde', { luego: terminar('Ok'), plazo: { dias: 10, desde: 'creacion' } })]);
    // 10/12 a las 01:00 UTC todavía es 09/12 en Argentina
    const creadoEn = new Date('2026-12-10T01:00:00Z');
    expect(responde(c, true, { caso: { ...c.caso, creadoEn } }).siguiente.vence).toBe('2026-12-19');
    expect(responde(c, true, { caso: { ...c.caso, creadoEn: { toDate: () => creadoEn } } }).siguiente.vence).toBe('2026-12-19');
    expect(responde(c, true).siguiente.vence).toBe('2026-12-24'); // recién creado: todavía sin la hora del servidor
  });
  test('un destino a un paso que no existe se avisa', () => {
    const c = arrancado([paso('a', 'tilde', { luego: ir('zz') })]);
    expect(() => responde(c, true)).toThrow('no existe');
  });
});

describe('reprogramar, tomar y derivar', () => {
  const tarea = { id: 't1', casoId: 'k1', pasoId: 'a', estado: 'pendiente', responsableUid: 'e1', grupo: null, soloAdmin: false, reprogramaciones: 0 };
  test('reprogramar suma una; a la tercera queda en alerta', () => {
    expect(reprogramar({ tarea, fecha: '2026-12-20', usuario: emp, hoy: HOY }).cambiosTarea).toEqual({ vence: '2026-12-21', hora: null, atrasada: false, reprogramaciones: 1, alerta: false });
    const r = reprogramar({ tarea: { ...tarea, reprogramaciones: 2 }, fecha: '2026-12-22', usuario: emp, hoy: HOY });
    expect(r.cambiosTarea.alerta).toBe(true);
    expect(r.evento).toEqual({ tareaId: 't1', pasoId: 'a', tipo: 'reprogramacion', valor: { vence: '2026-12-22' } });
  });
  test('no se reprograma para atrás, ni sin tomar, ni la de otro', () => {
    expect(() => reprogramar({ tarea, fecha: '2026-12-13', usuario: emp, hoy: HOY })).toThrow('fecha');
    expect(() => reprogramar({ tarea: { ...tarea, responsableUid: null, grupo: 'administracion' }, fecha: '2026-12-20', usuario: emp, hoy: HOY })).toThrow('tomar');
    expect(() => reprogramar({ tarea, fecha: '2026-12-20', usuario: emp2, hoy: HOY })).toThrow('no es tuya');
  });
  test('tomar: solo una tarea libre de un grupo del que sos parte', () => {
    const libre = { ...tarea, responsableUid: null, grupo: 'administracion' };
    expect(tomar({ tarea: libre, usuario: emp, grupos })).toEqual({ cambiosTarea: { responsableUid: 'e1' }, evento: { tareaId: 't1', pasoId: 'a', tipo: 'toma', valor: null } });
    expect(() => tomar({ tarea: libre, usuario: emp2, grupos })).toThrow('grupo');
    expect(() => tomar({ tarea, usuario: emp, grupos })).toThrow('ya la tomó');
  });
  test('derivar es del administrador, y una tarea solo del administrador no va a un empleado', () => {
    expect(derivar({ tarea, aUid: 'e2', usuario: admin, usuarios })).toEqual({ cambiosTarea: { responsableUid: 'e2' }, evento: { tareaId: 't1', pasoId: 'a', tipo: 'derivacion', valor: 'e2' } });
    expect(() => derivar({ tarea, aUid: 'e2', usuario: emp, usuarios })).toThrow('administrador');
    expect(() => derivar({ tarea: { ...tarea, soloAdmin: true }, aUid: 'e2', usuario: admin, usuarios })).toThrow('administrador');
    expect(() => derivar({ tarea, aUid: 'e9', usuario: admin, usuarios })).toThrow();
  });
  test('quién puede responder', () => {
    expect(puedeResponder(tarea, emp, grupos)).toBe(true);
    expect(puedeResponder(tarea, emp2, grupos)).toBe(false);
    expect(puedeResponder(tarea, admin, grupos)).toBe(true);
    expect(puedeResponder({ ...tarea, responsableUid: null, grupo: 'administracion' }, emp, grupos)).toBe(true);
    expect(puedeResponder({ ...tarea, estado: 'hecha' }, admin, grupos)).toBe(false);
    expect(puedeResponder({ ...tarea, soloAdmin: true }, emp, grupos)).toBe(false);
  });
});

describe('deshacer una respuesta', () => {
  const ahora = new Date('2026-12-14T15:00:00Z');
  const hecha = { id: 't1', casoId: 'k1', pasoId: 'a', estado: 'hecha', respondidaPor: 'e1', respondidaEn: new Date('2026-12-14T12:00:00Z'), responsableUid: 'e1', soloAdmin: false };
  const sig = { id: 't2', casoId: 'k1', pasoId: 'b', estado: 'pendiente', anteriorId: 't1' };
  const caso = { id: 'k1', estado: 'abierto' };
  test('el empleado deshace lo suyo del mismo día; el administrador, siempre', () => {
    expect(puedeDeshacer(hecha, emp, ahora)).toBe(true);
    expect(puedeDeshacer(hecha, emp2, ahora)).toBe(false);
    expect(puedeDeshacer(hecha, emp, new Date('2026-12-15T15:00:00Z'))).toBe(false);
    expect(puedeDeshacer(hecha, admin, new Date('2026-12-20T15:00:00Z'))).toBe(true);
    expect(puedeDeshacer({ ...hecha, estado: 'pendiente' }, admin, ahora)).toBe(false);
  });
  test('vuelve a pendiente y cancela la tarea que había creado', () => {
    expect(deshacer({ caso, tarea: hecha, tareas: [hecha, sig], usuario: emp, ahora })).toEqual({
      cambiosTarea: { estado: 'pendiente' }, quitarTarea: ['respondidaPor', 'respondidaEn'], cancelar: ['t2'], reabrir: false, quitarCaso: [],
      evento: { tareaId: 't1', pasoId: 'a', tipo: 'deshacer', valor: null },
    });
  });
  test('si la respuesta había cerrado el caso, lo reabre', () => {
    const r = deshacer({ caso: { ...caso, estado: 'cerrado' }, tarea: hecha, tareas: [hecha], usuario: emp, ahora });
    expect(r.reabrir).toBe(true);
    expect(r.quitarCaso).toEqual(['resultado', 'cerradoPor', 'cerradoEn']);
  });
  test('si el paso siguiente ya se respondió, no se puede', () => {
    expect(() => deshacer({ caso, tarea: hecha, tareas: [hecha, { ...sig, estado: 'hecha' }], usuario: admin, ahora })).toThrow('siguiente');
    expect(() => deshacer({ caso: { ...caso, estado: 'cancelado' }, tarea: hecha, tareas: [hecha], usuario: admin, ahora })).toThrow('cancelado');
  });
  test('las respuestas deshechas no cuentan', () => {
    const eventos = [
      { tipo: 'respuesta', tareaId: 't1', pasoId: 'a', valor: 'si', en: 1 },
      { tipo: 'respuesta', tareaId: 't2', pasoId: 'b', valor: 5, en: 2 },
      { tipo: 'deshacer', tareaId: 't2', pasoId: 'b', en: 3 },
      { tipo: 'pedidoAyuda', tareaId: 't2', pasoId: 'b', valor: 'x', en: 4 },
    ];
    expect(respuestasDeCaso(eventos)).toEqual({ a: 'si' });
    // llegan en cualquier orden y la hora puede venir como la de Firestore
    expect(respuestasDeCaso([...eventos].reverse().map((e) => ({ ...e, en: { toMillis: () => e.en } })))).toEqual({ a: 'si' });
    expect(respuestasDeCaso([...eventos, { tipo: 'respuesta', tareaId: 't2', pasoId: 'b', valor: 7, en: 5 }])).toEqual({ a: 'si', b: 7 });
  });
});
