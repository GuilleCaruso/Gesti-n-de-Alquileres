// Quien mira la página /resumen (lectores/{uid}): lee solo lo que la página necesita y no escribe en ningún lado.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

const reglas = readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8');
// todas las colecciones que nombran las reglas: si mañana se agrega una, entra sola en estas pruebas
const COLECCIONES = [...new Set([...reglas.matchAll(/^ {4}match \/(\w+)\//gm)].map((m) => m[1]))];
const LEE_ENTERAS = ['personas', 'propiedades', 'contratos', 'pagos', 'arreglos'];
const EN_PARTE = ['serviciosPagados', 'movimientos', 'lectores'];
const HONORARIOS = ['cobro', 'honorariosFirma', 'ajusteHonorarios'];
const OTROS = ['gasto', 'arreglo', 'liquidacion', 'transferencia', 'retiroHonorarios', 'saldoInicial', 'compensacion', 'adelanto', 'familia', 'deposito'];

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-caruso', firestore: { rules: reglas, host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const c of COLECCIONES) await setDoc(doc(db, c, 'x'), { nombre: 'X', soloAdmin: false, reservado: false });
    await setDoc(doc(db, 'lectores/lector1'), { activo: true });
    await setDoc(doc(db, 'lectores/baja1'), { activo: false });
    await setDoc(doc(db, 'lectores/raro1'), { activo: 'true' });
    await setDoc(doc(db, 'usuarios/admin1'), { nombre: 'Administrador', rol: 'admin', activo: true });
    await setDoc(doc(db, 'usuarios/emp1'), { nombre: 'Empleado', rol: 'empleado', activo: true });
    for (const tipo of [...HONORARIOS, ...OTROS]) for (const soloAdmin of [true, false]) {
      await setDoc(doc(db, `movimientos/${tipo}-${soloAdmin}`), { origen: { tipo }, soloAdmin, fecha: '2026-12-05' });
    }
    for (const aCargo of ['inquilino', 'propietario']) await setDoc(doc(db, `serviciosPagados/${aCargo}`), { aCargo });
    await setDoc(doc(db, 'caruCasos/x/eventos/e1'), { a: 1 });
    await setDoc(doc(db, 'caruLeads/x/notas/n1'), { a: 1 });
  });
});
afterAll(async () => { await env.cleanup(); });
const como = (uid) => env.authenticatedContext(uid).firestore();

test('las colecciones salen de las reglas', () => {
  expect(COLECCIONES.length).toBeGreaterThan(20);
  expect(COLECCIONES).toEqual(expect.arrayContaining([...LEE_ENTERAS, ...EN_PARTE, 'usuarios', 'cuentas', 'config', 'liquidaciones', 'cobrosFirma', 'familiaRenglones', 'caruTareas']));
});

describe('el lector con alta lee solo lo indicado', () => {
  test.each(LEE_ENTERAS)('%s: sí', async (c) => {
    await assertSucceeds(getDoc(doc(como('lector1'), c, 'x')));
    await assertSucceeds(getDocs(collection(como('lector1'), c)));
  });
  test('las consultas que hace la página', async () => {
    const db = como('lector1');
    await assertSucceeds(getDocs(query(collection(db, 'pagos'), where('periodo', '>=', '2025-12'))));
    await assertSucceeds(getDocs(query(collection(db, 'arreglos'), where('etapa', 'in', ['Pendiente', 'En curso']))));
    await assertSucceeds(getDocs(query(collection(db, 'arreglos'), where('pagaQuien', '==', 'inquilino'))));
    for (const tipo of HONORARIOS) {
      const r = await assertSucceeds(getDocs(query(collection(db, 'movimientos'), where('soloAdmin', '==', false), where('origen.tipo', '==', tipo), where('fecha', '>=', '2026-11-01'))));
      expect(r.docs.map((x) => x.id)).toEqual([`${tipo}-false`]);
    }
  });
  test('gastos: solo los que se le cargaron a un inquilino', async () => {
    const db = como('lector1');
    await assertSucceeds(getDocs(query(collection(db, 'serviciosPagados'), where('aCargo', '==', 'inquilino'))));
    await assertFails(getDocs(collection(db, 'serviciosPagados')));
    await assertFails(getDoc(doc(db, 'serviciosPagados/propietario')));
  });
  test('movimientos: nunca los de cuentas solo del administrador, ni los que no son de honorarios', async () => {
    const db = como('lector1');
    for (const tipo of HONORARIOS) await assertFails(getDoc(doc(db, `movimientos/${tipo}-true`)));
    for (const tipo of OTROS) await assertFails(getDoc(doc(db, `movimientos/${tipo}-false`)));
    await assertFails(getDocs(collection(db, 'movimientos')));
    await assertFails(getDocs(query(collection(db, 'movimientos'), where('soloAdmin', '==', false))));
    await assertFails(getDocs(query(collection(db, 'movimientos'), where('origen.tipo', '==', 'cobro'))));
    await assertFails(getDocs(query(collection(db, 'movimientos'), where('soloAdmin', '==', true), where('origen.tipo', '==', 'cobro'))));
    await assertFails(getDocs(query(collection(db, 'movimientos'), where('soloAdmin', '==', false), where('origen.tipo', '==', 'gasto'))));
  });
  test.each(COLECCIONES.filter((c) => ![...LEE_ENTERAS, ...EN_PARTE].includes(c)))('%s: no', async (c) => {
    await assertFails(getDoc(doc(como('lector1'), c, 'x')));
    await assertFails(getDocs(collection(como('lector1'), c)));
  });
  test('ni lo de adentro de Carmencita', async () => {
    await assertFails(getDocs(collection(como('lector1'), 'caruCasos/x/eventos')));
    await assertFails(getDocs(collectionGroup(como('lector1'), 'notas')));
  });
});

describe('no escribe', () => {
  test.each(COLECCIONES)('%s: ni crear, ni cambiar, ni borrar', async (c) => {
    const db = como('lector1');
    await assertFails(setDoc(doc(db, c, 'nuevo'), { nombre: 'Y' }));
    await assertFails(updateDoc(doc(db, c, 'x'), { nombre: 'Y' }));
    await assertFails(deleteDoc(doc(db, c, 'x')));
  });
  test('tampoco se hace usuario de la app', async () => {
    await assertFails(setDoc(doc(como('lector1'), 'usuarios/lector1'), { nombre: 'L', rol: 'empleado', activo: true }));
  });
});

describe('el alta', () => {
  test('cada uno lee solo la suya, y nadie la lista', async () => {
    await assertSucceeds(getDoc(doc(como('lector1'), 'lectores/lector1')));
    await assertSucceeds(getDoc(doc(como('nadie'), 'lectores/nadie')));
    for (const uid of ['lector1', 'admin1', 'emp1', 'nadie']) {
      await assertFails(getDoc(doc(como(uid), 'lectores/x')));
      await assertFails(getDocs(collection(como(uid), 'lectores')));
    }
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'lectores/lector1')));
  });
  test('desde la app no la escribe nadie, ni el administrador', async () => {
    for (const uid of ['lector1', 'admin1', 'emp1', 'nadie']) {
      await assertFails(setDoc(doc(como(uid), 'lectores', uid), { activo: true }));
      await assertFails(deleteDoc(doc(como(uid), 'lectores/lector1')));
    }
    await assertFails(updateDoc(doc(como('baja1'), 'lectores/baja1'), { activo: true }));
  });
  test.each([['sin alta', 'nadie'], ['dado de baja', 'baja1'], ['con el alta mal cargada', 'raro1']])('%s no lee nada', async (_, uid) => {
    const db = como(uid);
    for (const c of COLECCIONES) await assertFails(getDoc(doc(db, c, 'x')));
    await assertFails(getDoc(doc(db, 'movimientos/cobro-false')));
    await assertFails(getDoc(doc(db, 'serviciosPagados/inquilino')));
  });
});
