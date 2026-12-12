// Reglas de seguridad de Carmencita (docs/caru.md, secciones 3, 4 y 11). Correr con: npm run test:rules
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { arrayRemove, arrayUnion, collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-caruso',
    firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });

const como = (uid) => env.authenticatedContext(uid).firestore();
const sembrar = (docs) => env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  for (const [ruta, data] of Object.entries(docs)) await setDoc(doc(db, ruta), data);
});

const dia = (d) => new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const HOY = dia(new Date());
const ayer = () => Timestamp.fromDate(new Date(Date.now() - 24 * 3600 * 1000));

const flujo = (extra = {}) => ({ nombre: 'Reparación', activo: true, version: 1, soloAdmin: false, arranque: 'manual', pasos: [{ id: 'a' }], ...extra });
const caso = (extra = {}) => ({ flujoId: 'f1', flujoVersion: 1, pasos: [{ id: 'a' }], titulo: 'Calle Uno', soloAdmin: false, estado: 'abierto', origen: { tipo: 'manual' }, creadoPor: 'emp1', creadoEn: Timestamp.now(), ...extra });
const tarea = (extra = {}) => ({ casoId: 'k1', pasoId: 'a', titulo: 'Causa', pregunta: '¿Causa?', soloAdmin: false, grupo: null, responsableUid: 'emp1', vence: '2026-12-20', hora: null,
  atrasada: false, estado: 'pendiente', reprogramaciones: 0, alerta: false, intento: 0, anteriorId: null, creadaEn: Timestamp.now(), ...extra });
const nuevaTarea = (extra = {}) => tarea({ creadaEn: serverTimestamp(), ...extra });
const nuevoCaso = (uid, extra = {}) => caso({ creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
const evento = (uid, extra = {}) => ({ tareaId: 't1', pasoId: 'a', tipo: 'respuesta', valor: 'si', por: uid, en: serverTimestamp(), ...extra });
const hecha = (uid) => ({ estado: 'hecha', respondidaPor: uid, respondidaEn: serverTimestamp() });
const lead = (extra = {}) => ({ direccion: 'Calle Uno 100', contacto: { nombre: 'Persona', telefono: '11 0000-0000' }, origen: 'tasacion', estado: 'activo', motivo: 'venta', casos: ['k1'], ...extra });

beforeEach(async () => {
  await env.clearFirestore();
  await sembrar({
    'usuarios/admin1': { nombre: 'Admin', rol: 'admin', activo: true },
    'usuarios/emp1': { nombre: 'Empleada Uno', rol: 'empleado', activo: true },
    'usuarios/emp2': { nombre: 'Empleado Dos', rol: 'empleado', activo: true },
    'usuarios/baja1': { nombre: 'Ex', rol: 'empleado', activo: false },
    'config/grupos': { grupos: { administracion: { nombre: 'Administración', miembros: ['emp1'] } } },
    'caruFlujos/f1': flujo(),
    'caruFlujos/fa': flujo({ soloAdmin: true }),
    'caruCasos/k1': caso(),
    'caruCasos/ka': caso({ flujoId: 'fa', soloAdmin: true, creadoPor: 'admin1' }),
    'caruTareas/t1': tarea(),
    'caruTareas/ta': tarea({ casoId: 'ka', soloAdmin: true, responsableUid: 'admin1' }),
    'caruTareas/tg': tarea({ grupo: 'administracion', responsableUid: null }),
  });
});

describe('perfiles del equipo (decisión 8.1)', () => {
  test('los usuarios activos los leen; no los modifican', async () => {
    await assertSucceeds(getDocs(collection(como('emp1'), 'usuarios')));
    await assertSucceeds(getDoc(doc(como('emp1'), 'usuarios/admin1')));
    await assertFails(updateDoc(doc(como('emp1'), 'usuarios/admin1'), { nombre: 'Otro' }));
    await assertFails(updateDoc(doc(como('emp1'), 'usuarios/emp1'), { rol: 'admin' }));
    await assertFails(getDocs(collection(como('baja1'), 'usuarios')));
    await assertFails(getDocs(collection(como('nadie'), 'usuarios')));
  });
});

describe('grupos y configuración', () => {
  test('los grupos los escribe el administrador y los lee el equipo', async () => {
    await assertSucceeds(getDoc(doc(como('emp1'), 'config/grupos')));
    await assertSucceeds(setDoc(doc(como('admin1'), 'config/grupos'), { grupos: {} }));
    await assertFails(setDoc(doc(como('emp1'), 'config/grupos'), { grupos: {} }));
  });
  test('la fecha de arranque la pone el administrador y no se adelanta ni se borra', async () => {
    const ref = doc(como('admin1'), 'config/caru');
    await assertFails(setDoc(doc(como('emp1'), 'config/caru'), { fechaArranque: '2026-12-14' }));
    await assertFails(setDoc(ref, { fechaArranque: 'lunes' }));
    await assertSucceeds(setDoc(ref, { fechaArranque: '2026-12-14' }));
    await assertFails(updateDoc(ref, { fechaArranque: '2026-12-01' }));
    await assertFails(updateDoc(ref, { fechaArranque: deleteField() }));
    await assertFails(setDoc(ref, { ultimaCorrida: HOY }));
    await assertFails(deleteDoc(ref));
    await assertSucceeds(updateDoc(ref, { fechaArranque: '2026-12-21' }));
  });
  test('el empleado solo marca la corrida de hoy', async () => {
    await sembrar({ 'config/caru': { fechaArranque: '2026-12-01' } });
    const ref = doc(como('emp1'), 'config/caru');
    await assertSucceeds(updateDoc(ref, { ultimaCorrida: HOY, actualizadoPor: 'emp1', actualizadoEn: serverTimestamp() }));
    await assertFails(updateDoc(ref, { ultimaCorrida: '2030-01-01' }));
    await assertFails(updateDoc(ref, { ultimaCorrida: dia(new Date(Date.now() - 86400000)) }));
    await assertFails(updateDoc(ref, { ultimaCorrida: HOY, fechaArranque: '2026-12-31' }));
    await assertFails(updateDoc(doc(como('baja1'), 'config/caru'), { ultimaCorrida: HOY }));
  });
});

describe('flujos', () => {
  test('los escribe el administrador, no se borran y "solo administrador" es solo para los manuales', async () => {
    await assertSucceeds(getDocs(collection(como('emp1'), 'caruFlujos')));
    await assertFails(setDoc(doc(como('emp1'), 'caruFlujos/f2'), flujo()));
    await assertSucceeds(setDoc(doc(como('admin1'), 'caruFlujos/f2'), flujo()));
    await assertFails(setDoc(doc(como('admin1'), 'caruFlujos/f3'), flujo({ soloAdmin: true, arranque: 'recurrente' })));
    await assertFails(setDoc(doc(como('admin1'), 'caruFlujos/f3'), flujo({ pasos: [] })));
    await assertFails(setDoc(doc(como('admin1'), 'caruFlujos/f3'), flujo({ arranque: 'cualquiera' })));
    await assertFails(deleteDoc(doc(como('admin1'), 'caruFlujos/f1')));
  });
});

describe('casos', () => {
  test('el empleado ve y consulta los que no son solo del administrador', async () => {
    await assertSucceeds(getDoc(doc(como('emp1'), 'caruCasos/k1')));
    await assertSucceeds(getDoc(doc(como('emp1'), 'caruCasos/renov_c1_2027-01-01'))); // el motor pregunta si ya existe
    await assertFails(getDoc(doc(como('emp1'), 'caruCasos/ka')));
    await assertSucceeds(getDocs(query(collection(como('emp1'), 'caruCasos'), where('soloAdmin', '==', false))));
    await assertFails(getDocs(collection(como('emp1'), 'caruCasos')));
    await assertSucceeds(getDocs(collection(como('admin1'), 'caruCasos')));
    await assertFails(getDoc(doc(como('baja1'), 'caruCasos/k1')));
  });
  test('arrancar: a su nombre, con el mismo soloAdmin que el flujo', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'caruCasos/k2'), nuevoCaso('emp1')));
    await assertFails(setDoc(doc(como('emp1'), 'caruCasos/k3'), nuevoCaso('admin1')));
    await assertFails(setDoc(doc(como('emp1'), 'caruCasos/k3'), nuevoCaso('emp1', { flujoId: 'fa' })));
    await assertFails(setDoc(doc(como('emp1'), 'caruCasos/k3'), nuevoCaso('emp1', { flujoId: 'fa', soloAdmin: true })));
    await assertSucceeds(setDoc(doc(como('admin1'), 'caruCasos/k3'), nuevoCaso('admin1', { flujoId: 'fa', soloAdmin: true })));
    await assertFails(setDoc(doc(como('admin1'), 'caruCasos/k4'), nuevoCaso('admin1', { flujoId: 'fa' })));
    await assertFails(setDoc(doc(como('emp1'), 'caruCasos/k4'), nuevoCaso('emp1', { estado: 'cerrado' })));
    await sembrar({ 'caruFlujos/f1': flujo({ activo: false }) });
    await assertFails(setDoc(doc(como('emp1'), 'caruCasos/k4'), nuevoCaso('emp1')));
  });
  const cierre = (uid) => ({ estado: 'cerrado', resultado: 'Listo', cerradoPor: uid, cerradoEn: serverTimestamp() });
  const reapertura = { estado: 'abierto', resultado: deleteField(), cerradoPor: deleteField(), cerradoEn: deleteField() };
  test('el empleado cierra, y reabre solo lo que cerró él hoy', async () => {
    const ref = doc(como('emp1'), 'caruCasos/k1');
    await assertFails(updateDoc(ref, cierre('admin1')));
    await assertSucceeds(updateDoc(ref, cierre('emp1')));
    await assertFails(updateDoc(doc(como('emp2'), 'caruCasos/k1'), reapertura));
    await assertSucceeds(updateDoc(ref, reapertura));
    await sembrar({ 'caruCasos/k1': caso({ estado: 'cerrado', resultado: 'x', cerradoPor: 'emp1', cerradoEn: ayer() }) });
    await assertFails(updateDoc(ref, reapertura));
    await assertSucceeds(updateDoc(doc(como('admin1'), 'caruCasos/k1'), reapertura));
  });
  test('no cambian los pasos ni de quién es; cancela solo el administrador y no hay vuelta; nadie borra', async () => {
    const ref = doc(como('emp1'), 'caruCasos/k1');
    await assertSucceeds(updateDoc(ref, { titulo: 'Otra', leadId: 'l1' }));
    await assertFails(updateDoc(ref, { pasos: [{ id: 'z' }] }));
    await assertFails(updateDoc(ref, { soloAdmin: true }));
    await assertFails(updateDoc(ref, { resultado: 'x' }));
    await assertFails(updateDoc(ref, { estado: 'cancelado' }));
    await assertFails(updateDoc(doc(como('emp1'), 'caruCasos/ka'), { titulo: 'Otra' }));
    await assertFails(updateDoc(doc(como('admin1'), 'caruCasos/k1'), { flujoId: 'fa' }));
    await assertSucceeds(updateDoc(doc(como('admin1'), 'caruCasos/k1'), { estado: 'cancelado' }));
    await assertFails(updateDoc(doc(como('admin1'), 'caruCasos/k1'), { estado: 'abierto' }));
    await assertFails(deleteDoc(doc(como('admin1'), 'caruCasos/k1')));
  });
});

describe('tareas: ver y crear', () => {
  test('el empleado consulta con soloAdmin == false', async () => {
    await assertSucceeds(getDocs(query(collection(como('emp1'), 'caruTareas'), where('soloAdmin', '==', false), where('responsableUid', '==', 'emp1'))));
    await assertSucceeds(getDocs(query(collection(como('emp1'), 'caruTareas'), where('soloAdmin', '==', false), where('casoId', '==', 'k1'))));
    await assertFails(getDocs(collection(como('emp1'), 'caruTareas')));
    await assertFails(getDoc(doc(como('emp1'), 'caruTareas/ta')));
    await assertSucceeds(getDocs(collection(como('admin1'), 'caruTareas')));
  });
  test('se crea pendiente, con responsable (o grupo) y la hora del servidor', async () => {
    const ref = (id) => doc(como('emp1'), 'caruTareas/' + id);
    await assertSucceeds(setDoc(ref('n1'), nuevaTarea()));
    await assertSucceeds(setDoc(ref('n2'), nuevaTarea({ responsableUid: null, grupo: 'administracion' })));
    await assertFails(setDoc(ref('n3'), nuevaTarea({ responsableUid: null })));
    const sin = nuevaTarea(); delete sin.responsableUid;
    await assertFails(setDoc(ref('n3'), sin));
    await assertFails(setDoc(ref('n3'), nuevaTarea({ estado: 'hecha' })));
    await assertFails(setDoc(ref('n3'), nuevaTarea({ creadaEn: ayer() })));
    await assertFails(setDoc(ref('n3'), nuevaTarea({ reprogramaciones: 2 })));
    await assertFails(setDoc(ref('n3'), nuevaTarea({ casoId: 'ka' })));
    await assertFails(setDoc(ref('n3'), nuevaTarea({ casoId: 'ka', soloAdmin: true })));
    await assertFails(setDoc(ref('n3'), nuevaTarea({ casoId: 'no-existe' })));
    await assertFails(deleteDoc(ref('t1')));
  });
});

describe('tareas: lo que puede hacer el empleado', () => {
  const t = (uid, id = 't1') => doc(como(uid), 'caruTareas/' + id);
  test('tomar una libre de su grupo', async () => {
    await assertFails(updateDoc(t('emp2', 'tg'), { responsableUid: 'emp2' }));
    await assertFails(updateDoc(t('emp1', 'tg'), { responsableUid: 'emp2' }));
    await assertSucceeds(updateDoc(t('emp1', 'tg'), { responsableUid: 'emp1', actualizadoPor: 'emp1', actualizadoEn: serverTimestamp() }));
  });
  test('responder lo suyo o lo libre de su grupo (la toma); no lo de otro', async () => {
    await assertFails(updateDoc(t('emp2'), { ...hecha('emp2'), responsableUid: 'emp2' }));
    await assertFails(updateDoc(t('emp2'), hecha('emp2')));
    await assertFails(updateDoc(t('emp1'), hecha('admin1')));
    await assertFails(updateDoc(t('emp1'), { ...hecha('emp1'), pasoId: 'z' }));
    await assertFails(updateDoc(t('emp1', 'tg'), hecha('emp1'))); // sin tomarla en la misma escritura
    await assertSucceeds(updateDoc(t('emp1', 'tg'), { ...hecha('emp1'), responsableUid: 'emp1' }));
    await assertSucceeds(updateDoc(t('emp1'), hecha('emp1')));
    await assertFails(updateDoc(t('emp1'), hecha('emp1'))); // ya está hecha
    await assertFails(updateDoc(t('emp1', 'ta'), hecha('emp1')));
  });
  test('recordatorio: cambia la fecha sin sumar', async () => {
    await assertSucceeds(updateDoc(t('emp1'), { vence: '2026-12-22', hora: null, atrasada: false, intento: 1 }));
    await assertFails(updateDoc(t('emp1'), { vence: 'mañana' }));
    await assertFails(updateDoc(t('emp2'), { vence: '2026-12-22' }));
  });
  test('reprogramar suma de a una y marca la alerta a las tres', async () => {
    await assertFails(updateDoc(t('emp1'), { vence: '2026-12-22', reprogramaciones: 2, alerta: false }));
    await assertFails(updateDoc(t('emp1'), { vence: '2026-12-22', reprogramaciones: 1, alerta: true }));
    await assertFails(updateDoc(t('emp2'), { vence: '2026-12-22', reprogramaciones: 1, alerta: false }));
    await assertSucceeds(updateDoc(t('emp1'), { vence: '2026-12-22', reprogramaciones: 1, alerta: false }));
    await assertFails(updateDoc(t('emp1'), { reprogramaciones: 0 }));
    await sembrar({ 'caruTareas/t1': tarea({ reprogramaciones: 2 }) });
    await assertFails(updateDoc(t('emp1'), { vence: '2026-12-23', reprogramaciones: 3, alerta: false }));
    await assertSucceeds(updateDoc(t('emp1'), { vence: '2026-12-23', reprogramaciones: 3, alerta: true }));
  });
  const aPendiente = { estado: 'pendiente', respondidaPor: deleteField(), respondidaEn: deleteField() };
  test('deshacer: lo suyo de hoy; la tarea que creó se cancela en el mismo lote', async () => {
    await sembrar({
      'caruTareas/t1': tarea({ estado: 'hecha', respondidaPor: 'emp1', respondidaEn: Timestamp.now() }),
      'caruTareas/t2': tarea({ pasoId: 'b', anteriorId: 't1' }),
    });
    await assertFails(updateDoc(t('emp1', 't2'), { estado: 'cancelada' })); // sola, no
    await assertFails(updateDoc(t('emp2'), aPendiente));
    const lote = (uid) => {
      const db = como(uid);
      const l = writeBatch(db);
      l.update(doc(db, 'caruTareas/t1'), aPendiente);
      l.update(doc(db, 'caruTareas/t2'), { estado: 'cancelada' });
      l.set(doc(db, 'caruCasos/k1/eventos/e1'), evento(uid, { tipo: 'deshacer', valor: null }));
      return l.commit();
    };
    await assertFails(lote('emp2'));
    await assertSucceeds(lote('emp1'));
  });
  test('lo de ayer lo deshace solo el administrador', async () => {
    await sembrar({ 'caruTareas/t1': tarea({ estado: 'hecha', respondidaPor: 'emp1', respondidaEn: ayer() }) });
    await assertFails(updateDoc(t('emp1'), aPendiente));
    await assertSucceeds(updateDoc(t('admin1'), aPendiente));
  });
  test('una pendiente cualquiera no se cancela', async () => {
    await assertFails(updateDoc(t('emp1'), { estado: 'cancelada' }));
  });
});

describe('tareas: el administrador', () => {
  const t = (id) => doc(como('admin1'), 'caruTareas/' + id);
  test('responde, deriva y cancela; lo solo del administrador no va a un empleado', async () => {
    await assertSucceeds(updateDoc(t('t1'), { responsableUid: 'emp2' }));
    await assertFails(updateDoc(t('ta'), { responsableUid: 'emp1' }));
    await assertFails(updateDoc(t('t1'), hecha('emp1')));
    await assertFails(updateDoc(t('t1'), { estado: 'otra' }));
    await assertFails(updateDoc(t('t1'), { soloAdmin: true }));
    await assertSucceeds(updateDoc(t('t1'), hecha('admin1')));
    await assertSucceeds(updateDoc(t('tg'), { estado: 'cancelada' }));
    await assertFails(deleteDoc(t('tg')));
  });
});

describe('eventos', () => {
  const ev = (uid, casoId = 'k1', id = 'e1') => doc(como(uid), `caruCasos/${casoId}/eventos/${id}`);
  test('solo se crean, a su nombre; derivar y cancelar son del administrador', async () => {
    await assertSucceeds(setDoc(ev('emp1'), evento('emp1')));
    await assertSucceeds(setDoc(ev('emp1', 'k1', 'e2'), evento('emp1', { tipo: 'pedidoAyuda', valor: 'no entiendo' })));
    await assertFails(setDoc(ev('emp1', 'k1', 'e3'), evento('admin1')));
    await assertFails(setDoc(ev('emp1', 'k1', 'e3'), evento('emp1', { en: ayer() })));
    await assertFails(setDoc(ev('emp1', 'k1', 'e3'), evento('emp1', { tipo: 'derivacion' })));
    await assertFails(setDoc(ev('emp1', 'k1', 'e3'), evento('emp1', { tipo: 'cualquiera' })));
    await assertFails(setDoc(ev('emp1', 'ka', 'e3'), evento('emp1')));
    await assertSucceeds(setDoc(ev('admin1', 'ka', 'e3'), evento('admin1', { tipo: 'derivacion' })));
    await assertFails(updateDoc(ev('admin1'), { valor: 'otro' }));
    await assertFails(deleteDoc(ev('admin1')));
  });
  test('se leen según el caso; todos juntos, solo el administrador', async () => {
    await sembrar({ 'caruCasos/k1/eventos/e1': { tipo: 'respuesta' }, 'caruCasos/ka/eventos/e1': { tipo: 'respuesta' } });
    await assertSucceeds(getDocs(collection(como('emp1'), 'caruCasos/k1/eventos')));
    await assertFails(getDocs(collection(como('emp1'), 'caruCasos/ka/eventos')));
    await assertFails(getDocs(collectionGroup(como('emp1'), 'eventos')));
    await assertSucceeds(getDocs(collectionGroup(como('admin1'), 'eventos')));
  });
});

describe('memoria de ventas', () => {
  test('la usan todos los activos; nunca se borra; las notas solo se agregan', async () => {
    const db = como('emp1');
    await assertSucceeds(setDoc(doc(db, 'caruLeads/l1'), lead()));
    await assertSucceeds(updateDoc(doc(db, 'caruLeads/l1'), { estado: 'inactivo' }));
    await assertFails(updateDoc(doc(db, 'caruLeads/l1'), { estado: 'otro' }));
    await assertFails(setDoc(doc(como('baja1'), 'caruLeads/l2'), lead()));
    await assertSucceeds(setDoc(doc(db, 'caruLeads/l1/notas/n1'), { texto: 'Llamó', por: 'emp1', en: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'caruLeads/l1/notas/n2'), { texto: 'x', por: 'admin1', en: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'caruLeads/l1/notas/n1'), { texto: 'otra' }));
    await assertFails(deleteDoc(doc(como('admin1'), 'caruLeads/l1/notas/n1')));
    await assertFails(deleteDoc(doc(como('admin1'), 'caruLeads/l1')));
    await assertSucceeds(getDocs(collection(db, 'caruLeads/l1/notas')));
    await assertFails(getDocs(collectionGroup(db, 'notas')));
    await assertSucceeds(getDocs(collectionGroup(como('admin1'), 'notas')));
  });
});

// Los lotes más grandes que arma la app: el emulador aplica los límites de 1000 expresiones y 20 lecturas.
describe('límites por lote', () => {
  const base = () => { const db = como('emp1'); return { db, l: writeBatch(db) }; };
  test('arrancar un caso: caso y primera tarea (de grupo)', async () => {
    const { db, l } = base();
    l.set(doc(db, 'caruCasos/k9'), nuevoCaso('emp1', { grupo: 'administracion' }));
    l.set(doc(db, 'caruTareas/t9'), nuevaTarea({ casoId: 'k9', grupo: 'administracion', responsableUid: null }));
    await assertSucceeds(l.commit());
  });
  test('responder una libre del grupo: la toma, evento y tarea siguiente', async () => {
    const { db, l } = base();
    l.update(doc(db, 'caruTareas/tg'), { ...hecha('emp1'), responsableUid: 'emp1', actualizadoPor: 'emp1', actualizadoEn: serverTimestamp() });
    l.set(doc(db, 'caruCasos/k1/eventos/e1'), evento('emp1', { tareaId: 'tg' }));
    l.set(doc(db, 'caruTareas/n1'), nuevaTarea({ pasoId: 'b', anteriorId: 'tg', responsableUid: null, grupo: 'administracion' }));
    await assertSucceeds(l.commit());
  });
  test('Pedido de tasación: tarea, evento, siguiente, lead nuevo y el caso con su lead', async () => {
    const { db, l } = base();
    l.update(doc(db, 'caruTareas/t1'), hecha('emp1'));
    l.set(doc(db, 'caruCasos/k1/eventos/e1'), evento('emp1'));
    l.set(doc(db, 'caruTareas/n1'), nuevaTarea({ pasoId: 'b', anteriorId: 't1', responsableUid: 'admin1' }));
    l.set(doc(db, 'caruLeads/l1'), lead());
    l.update(doc(db, 'caruCasos/k1'), { leadId: 'l1', titulo: 'Tasación – Calle Uno 100' });
    await assertSucceeds(l.commit());
  });
  test('reactivar una ficha: caso nuevo con su lead, tarea y la ficha activa', async () => {
    await sembrar({ 'caruLeads/l1': lead({ estado: 'inactivo' }) });
    const { db, l } = base();
    l.set(doc(db, 'caruCasos/k9'), nuevoCaso('emp1', { leadId: 'l1' }));
    l.set(doc(db, 'caruTareas/t9'), nuevaTarea({ casoId: 'k9' }));
    l.update(doc(db, 'caruLeads/l1'), { estado: 'activo', casos: arrayUnion('k9') });
    await assertSucceeds(l.commit());
  });
  test('Pedido vinculado a una ficha que ya estaba, y deshacerlo (con la tarea siguiente)', async () => {
    await sembrar({ 'caruLeads/l1': lead({ casos: ['k0'], estado: 'inactivo' }) });
    const unir = base();
    unir.l.update(doc(unir.db, 'caruTareas/t1'), { ...hecha('emp1'), actualizadoPor: 'emp1', actualizadoEn: serverTimestamp() });
    unir.l.set(doc(unir.db, 'caruCasos/k1/eventos/e1'), evento('emp1', { leadAntes: 'inactivo', fichaAntes: { direccion: 'Calle Uno 100', agregado: true, vinculado: true } }));
    unir.l.set(doc(unir.db, 'caruTareas/n1'), nuevaTarea({ pasoId: 'b', anteriorId: 't1', responsableUid: 'admin1' }));
    unir.l.update(doc(unir.db, 'caruLeads/l1'), { estado: 'activo', casos: arrayUnion('k1') });
    unir.l.update(doc(unir.db, 'caruCasos/k1'), { leadId: 'l1', titulo: 'Tasación – Calle Uno 100' });
    await assertSucceeds(unir.l.commit());
    const soltar = base();
    soltar.l.update(doc(soltar.db, 'caruTareas/t1'), { estado: 'pendiente', respondidaPor: deleteField(), respondidaEn: deleteField() });
    soltar.l.update(doc(soltar.db, 'caruTareas/n1'), { estado: 'cancelada' });
    soltar.l.set(doc(soltar.db, 'caruCasos/k1/eventos/e2'), evento('emp1', { tipo: 'deshacer', valor: null }));
    soltar.l.update(doc(soltar.db, 'caruCasos/k1'), { leadId: deleteField(), titulo: 'Tasación' });
    soltar.l.update(doc(soltar.db, 'caruLeads/l1'), { estado: 'inactivo', casos: arrayRemove('k1') });
    await assertSucceeds(soltar.l.commit());
  });
  test('responder cerrando el caso y después deshacerlo (con el lead)', async () => {
    await sembrar({ 'caruLeads/l1': lead() });
    const cerrar = base();
    cerrar.l.update(doc(cerrar.db, 'caruTareas/t1'), hecha('emp1'));
    cerrar.l.set(doc(cerrar.db, 'caruCasos/k1/eventos/e1'), evento('emp1'));
    cerrar.l.update(doc(cerrar.db, 'caruCasos/k1'), { estado: 'cerrado', resultado: 'No aceptó', cerradoPor: 'emp1', cerradoEn: serverTimestamp() });
    cerrar.l.update(doc(cerrar.db, 'caruLeads/l1'), { estado: 'inactivo' });
    await assertSucceeds(cerrar.l.commit());
    const volver = base();
    volver.l.update(doc(volver.db, 'caruTareas/t1'), { estado: 'pendiente', respondidaPor: deleteField(), respondidaEn: deleteField() });
    volver.l.set(doc(volver.db, 'caruCasos/k1/eventos/e2'), evento('emp1', { tipo: 'deshacer', valor: null }));
    volver.l.update(doc(volver.db, 'caruCasos/k1'), { estado: 'abierto', resultado: deleteField(), cerradoPor: deleteField(), cerradoEn: deleteField() });
    volver.l.update(doc(volver.db, 'caruLeads/l1'), { estado: 'activo' });
    await assertSucceeds(volver.l.commit());
  });
});
