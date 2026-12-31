// Reglas de las hojas impresas: quién deja la marca y con qué.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc, Timestamp, writeBatch } from 'firebase/firestore';

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-caruso', firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'usuarios/admin1'), { rol: 'admin', activo: true });
    await setDoc(doc(ctx.firestore(), 'usuarios/emp1'), { rol: 'empleado', activo: true });
    await setDoc(doc(ctx.firestore(), 'usuarios/baja1'), { rol: 'empleado', activo: false });
    await setDoc(doc(ctx.firestore(), 'lectores/lector1'), { activo: true });
  });
});
const como = (uid) => env.authenticatedContext(uid).firestore();
const marca = (uid, extra = {}) => ({ hasta: Timestamp.fromMillis(Date.now() - 5000), en: serverTimestamp(), por: uid, ...extra });
const poner = (uid, id = 'c1', extra) => setDoc(doc(como(uid), 'hojasImpresas', id), marca(uid, extra));

test('la deja y la reemplaza cualquiera de la oficina, firmada y con la hora del servidor', async () => {
  await assertSucceeds(poner('emp1'));
  await assertSucceeds(poner('admin1'));
  await assertSucceeds(poner('emp1', 'c2', { hasta: null }));
  await assertFails(poner('emp1', 'c1', { por: 'admin1' }));
  await assertFails(poner('emp1', 'c1', { en: Timestamp.now() }));
  await assertFails(poner('emp1', 'c1', { hasta: Timestamp.fromMillis(Date.now() + 86400000) }));
  await assertFails(poner('emp1', 'c1', { hasta: 'ayer' }));
  await assertFails(poner('emp1', 'c1', { otro: 1 }));
  await assertFails(deleteDoc(doc(como('admin1'), 'hojasImpresas/c1')));
});
test('desde dónde mira el administrador lo mueve solo él', async () => {
  await assertSucceeds(poner('admin1', 'piso-admin'));
  await assertFails(poner('emp1', 'piso-admin'));
  await assertSucceeds(poner('emp1', 'piso-empleado'));
});
test('ni el lector ni alguien dado de baja', async () => {
  for (const uid of ['lector1', 'baja1']) {
    await assertFails(poner(uid));
    await assertFails(getDocs(collection(como(uid), 'hojasImpresas')));
  }
  expect((await assertSucceeds(getDocs(collection(como('emp1'), 'hojasImpresas')))).size).toBe(0);
});
test('400 carpetas en un lote', async () => {
  const db = como('emp1');
  const lote = writeBatch(db);
  for (let i = 0; i < 400; i++) lote.set(doc(db, 'hojasImpresas', 'c' + i), marca('emp1'));
  await assertSucceeds(lote.commit());
});
