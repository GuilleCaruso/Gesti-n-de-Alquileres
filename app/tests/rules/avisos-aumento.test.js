// Reglas de avisosAumento: a quién se avisó un aumento.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { Timestamp, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let env;
const RUTA = 'avisosAumento/c1_2026-12-01';

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-caruso',
    firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });

const sembrar = (ruta, data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), ruta), data));
beforeEach(async () => {
  await env.clearFirestore();
  await sembrar('usuarios/admin1', { rol: 'admin', activo: true });
  await sembrar('usuarios/emp1', { rol: 'empleado', activo: true });
  await sembrar('usuarios/baja1', { rol: 'empleado', activo: false });
  await sembrar('contratos/c1', { estado: 'Activo' });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const aviso = (cambios = {}) => ({ contractId: 'c1', fecha: '2026-12-01', nuevo: 110000, moneda: 'ARS', por: 'emp1', en: serverTimestamp(), ...cambios });
const crear = (cambios, ruta = RUTA, uid = 'emp1') => setDoc(doc(como(uid), ruta), aviso(cambios));

describe('avisosAumento', () => {
  test('un usuario activo lo crea con su firma', async () => { await assertSucceeds(crear()); });
  test('no con firma falsa, hora propia ni usuario dado de baja', async () => {
    await assertFails(crear({ por: 'admin1' }));
    await assertFails(crear({ en: Timestamp.fromMillis(Date.now() - 86400000) }));
    await assertFails(crear({ por: 'baja1' }, RUTA, 'baja1'));
  });
  test('no con claves de más ni de menos, id que no coincide o formatos inválidos', async () => {
    await assertFails(crear({ extra: 1 }));
    const { moneda, ...sinMoneda } = aviso();
    await assertFails(setDoc(doc(como('emp1'), RUTA), sinMoneda));
    await assertFails(crear({}, 'avisosAumento/c1_2026-11-01'));
    await assertFails(crear({ fecha: '1/12/2026' }, 'avisosAumento/c1_1-12'));
    await assertFails(crear({ nuevo: '110000' }));
    await assertFails(crear({ moneda: 'EUR' }));
  });
  test('no para un contrato que no existe', async () => {
    await assertFails(crear({ contractId: 'nada' }, 'avisosAumento/nada_2026-12-01'));
  });
  test('no se edita, ni siquiera el administrador', async () => {
    await assertSucceeds(crear());
    await assertFails(updateDoc(doc(como('emp1'), RUTA), { nuevo: 1 }));
    await assertFails(crear({ por: 'admin1' }, RUTA, 'admin1'));
  });
  test('desmarcar el mismo día: cualquier usuario activo', async () => {
    await assertSucceeds(crear());
    await assertFails(deleteDoc(doc(como('baja1'), RUTA)));
    await assertSucceeds(deleteDoc(doc(como('emp1'), RUTA)));
  });
  test('desmarcar otro día: solo el administrador', async () => {
    await sembrar(RUTA, aviso({ en: Timestamp.fromMillis(Date.now() - 2 * 86400000) }));
    await assertFails(deleteDoc(doc(como('emp1'), RUTA)));
    await assertSucceeds(deleteDoc(doc(como('admin1'), RUTA)));
  });
});
