// "Este mes no vino" y la configuración de servicios de una propiedad.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-caruso', firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, rol, activo] of [['admin1', 'admin', true], ['emp1', 'empleado', true], ['ex1', 'empleado', false]]) await setDoc(doc(db, 'usuarios/' + uid), { rol, activo });
    await setDoc(doc(db, 'propiedades/p1'), { direccion: 'Mitre 1', localidad: 'Prueba', ownerId: 'ana' });
    await setDoc(doc(db, 'serviciosNoVino/v1'), { clave: 'p1|Luz', periodo: '2026-12', nombre: 'Luz', propertyId: 'p1', por: 'admin1', en: new Date() });
  });
});
const como = (uid) => env.authenticatedContext(uid).firestore();
const marca = (uid, extra = {}) => ({ clave: 'p1|Gas', periodo: '2026-12', nombre: 'Gas', propertyId: 'p1', por: uid, en: serverTimestamp(), ...extra });

test('administrador y empleado marcan "no vino" y lo leen; un usuario inactivo o sin entrar, no', async () => {
  for (const uid of ['admin1', 'emp1']) {
    await assertSucceeds(setDoc(doc(como(uid), 'serviciosNoVino/n' + uid), marca(uid)));
    await assertSucceeds(getDocs(query(collection(como(uid), 'serviciosNoVino'), where('periodo', '>=', '2026-01'))));
  }
  await assertFails(setDoc(doc(como('ex1'), 'serviciosNoVino/x'), marca('ex1')));
  await assertFails(getDocs(collection(como('ex1'), 'serviciosNoVino')));
  await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'serviciosNoVino')));
});
test('va firmado por quien lo marca, con el mes bien escrito y sin nada de más', async () => {
  const db = como('emp1');
  for (const mal of [{ por: 'admin1' }, { en: new Date(2020, 1, 1) }, { periodo: '2026-13' }, { periodo: 5 }, { clave: 7 }, { nombre: 'x'.repeat(201) }, { monto: 5 }, { anulado: { por: 'emp1' } }]) {
    await assertFails(setDoc(doc(db, 'serviciosNoVino/mal'), marca('emp1', mal)));
  }
});
test('deshacer lo anula firmado, una sola vez; no se edita ni se borra', async () => {
  const ref = (uid) => doc(como(uid), 'serviciosNoVino/v1');
  const anulado = (uid) => ({ anulado: { por: uid, en: serverTimestamp() } });
  await assertFails(updateDoc(ref('ex1'), anulado('ex1')));
  await assertFails(updateDoc(ref('emp1'), anulado('admin1')));
  await assertFails(updateDoc(ref('emp1'), { ...anulado('emp1'), periodo: '2026-11' }));
  await assertFails(updateDoc(ref('admin1'), { periodo: '2026-11' }));
  for (const uid of ['emp1', 'admin1']) await assertFails(deleteDoc(ref(uid)));
  await assertSucceeds(updateDoc(ref('emp1'), anulado('emp1')));
  await assertFails(updateDoc(ref('admin1'), anulado('admin1')));
});
test('el empleado configura los servicios de una propiedad, y sigue sin poder cambiar el propietario', async () => {
  const servicios = [{ tipo: 'Luz', tiene: true, paga: 'inmobiliaria', dia: 10, desde: '2026-12-01' }];
  await assertSucceeds(updateDoc(doc(como('emp1'), 'propiedades/p1'), { servicios }));
  await assertFails(updateDoc(doc(como('emp1'), 'propiedades/p1'), { servicios, ownerId: 'otro' }));
  await assertFails(updateDoc(doc(como('emp1'), 'propiedades/p1'), { servicios: 'todos' }));
  await assertFails(updateDoc(doc(como('emp1'), 'propiedades/p1'), { servicios: Array.from({ length: 31 }, () => servicios[0]) }));
  await assertFails(updateDoc(doc(como('ex1'), 'propiedades/p1'), { servicios }));
});
