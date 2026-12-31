// Reglas de tickets: quién los deja, quién los lee, y que nadie los cambie.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { armarTicket, ACCIONES, ticketMinimo, TOPES, TRABAJOS } from '../../src/domain/tickets.js';
import { ticket } from './ticket-ayuda.js';

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-caruso', firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env.cleanup(); });
const sembrar = (ruta, data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), ruta), data));
const como = (uid) => env.authenticatedContext(uid).firestore();
const T = 'tickets/T-7K4M2Q';
const crear = (cambios = {}, uid = 'emp1', ruta = T) => setDoc(doc(como(uid), ruta), { ...ticket(uid, ['movimientos/m1']), ...cambios });

beforeEach(async () => {
  await env.clearFirestore();
  await sembrar('usuarios/admin1', { rol: 'admin', activo: true });
  await sembrar('usuarios/emp1', { rol: 'empleado', activo: true });
  await sembrar('usuarios/baja1', { rol: 'empleado', activo: false });
  await sembrar('lectores/lector1', { activo: true });
  await sembrar('tickets/T-222222', { ...ticket('emp1', ['movimientos/m1']), en: new Date(), soloAdmin: false });
  await sembrar('tickets/T-333333', { ...ticket('admin1', ['movimientos/m2']), en: new Date(), soloAdmin: true });
});

describe('dejar un ticket', () => {
  test('el empleado y el administrador, firmado y con la hora del servidor', async () => {
    await assertSucceeds(crear());
    await assertSucceeds(crear({}, 'admin1', 'tickets/T-ABCDEF'));
  });
  test('no a nombre de otro, con otra hora, dado de baja, lector ni sin sesión', async () => {
    await assertFails(crear({ por: 'admin1' }));
    await assertFails(crear({ en: Timestamp.fromMillis(Date.now() - 60000) }));
    await assertFails(crear({}, 'baja1'));
    await assertFails(crear({}, 'lector1'));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), T), ticket('emp1', [])));
  });
  test('no con otro código, con campos de más o de menos, ni pasado de tamaño', async () => {
    for (const ruta of ['tickets/T-7K4M2', 'tickets/T-7K4M2O', 'tickets/101', 'tickets/t-7k4m2q']) await assertFails(crear({}, 'emp1', ruta));
    await assertFails(crear({ aprobado: true }));
    const { datos, ...sin } = ticket('emp1', ['movimientos/m1']);
    await assertFails(setDoc(doc(como('emp1'), T), sin));
    await assertFails(crear({ datos: 'x'.repeat(20001) }));
    await assertFails(crear({ nombre: 'x'.repeat(501) }));
    await assertFails(crear({ docs: Array(1001).fill('x') }));
    await assertFails(crear({ contratos: Array(501).fill('x') }));
    await assertFails(crear({ trabajo: 'otro' }));
  });
  test('lo de usuarios y configuración es siempre del administrador', async () => {
    await assertFails(crear({ trabajo: 'usuarios', soloAdmin: false }, 'admin1'));
    await assertSucceeds(crear({ trabajo: 'usuarios', soloAdmin: true }, 'admin1'));
  });
  test('todo tipo de trabajo de la app entra, y también el ticket mínimo de cada acción', async () => {
    for (const [i, [trabajo]] of TRABAJOS.entries()) await assertSucceeds(crear({ trabajo, soloAdmin: true }, 'admin1', `tickets/T-AAAAA${'23456789ABCDEFGHJ'[i]}`));
    const db = como('emp1');
    const b = writeBatch(db);
    const letras = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
    Object.keys(ACCIONES).forEach((accion, i) => b.set(doc(db, `tickets/T-BBBB${letras[Math.floor(i / 30)]}${letras[i % 30]}`),
      { ...ticketMinimo({ accion, perfil: { uid: 'emp1', nombre: 'L' }, escrituras: [{ op: 'set', ruta: 'pagos/x' }] }), en: serverTimestamp() }));
    await assertSucceeds(b.commit());
  });
  test('el más grande que arma la app, con acentos y emojis, entra', async () => {
    const largo = '🏠áé'.repeat(6000);
    const contratos = Array.from({ length: 600 }, (_, i) => ({ id: 'contrato-con-id-largo-' + i, numero: String(i), obs: '' }));
    const t = armarTicket({ accion: 'aumento', estado: { contratos }, perfil: { uid: 'emp1', nombre: largo }, info: { detalle: largo, motivo: largo },
      escrituras: contratos.map((c) => ({ op: 'update', ruta: 'contratos/' + c.id, data: { obs: largo } })) });
    await assertSucceeds(setDoc(doc(como('emp1'), T), { ...t, en: serverTimestamp() }));
    await assertSucceeds(crear({ datos: '🏠'.repeat(TOPES.datos / 4) }, 'emp1', 'tickets/T-7K4M2R')); // el tope justo, en bytes
  });
  test('va con el cambio: si el cambio no se permite, no queda ticket', async () => {
    const db = como('emp1');
    const b = writeBatch(db);
    b.update(doc(db, 'usuarios/emp1'), { rol: 'admin' });
    b.set(doc(db, T), ticket('emp1', ['usuarios/emp1']));
    await assertFails(b.commit());
    expect((await getDoc(doc(como('admin1'), T))).exists()).toBe(false);
  });
});

test('nadie lo modifica, lo pisa ni lo borra, tampoco el administrador', async () => {
  for (const uid of ['emp1', 'admin1']) {
    await assertFails(updateDoc(doc(como(uid), 'tickets/T-222222'), { datos: '{}' }));
    await assertFails(deleteDoc(doc(como(uid), 'tickets/T-222222')));
    await assertFails(crear({}, uid, 'tickets/T-222222'));
  }
});

describe('leer', () => {
  const lista = (uid, ...filtros) => getDocs(query(collection(como(uid), 'tickets'), ...filtros));
  test('el administrador, todos', async () => { expect((await assertSucceeds(lista('admin1'))).size).toBe(2); });
  test('el empleado, los que no son solo del administrador', async () => {
    expect((await assertSucceeds(lista('emp1', where('soloAdmin', '==', false)))).size).toBe(1);
    await assertFails(lista('emp1'));
    await assertSucceeds(getDoc(doc(como('emp1'), 'tickets/T-222222')));
    await assertFails(getDoc(doc(como('emp1'), 'tickets/T-333333')));
    await assertSucceeds(getDoc(doc(como('emp1'), T))); // todavía no existe
  });
  test('el lector y el dado de baja, ninguno', async () => {
    for (const uid of ['lector1', 'baja1']) {
      await assertFails(lista(uid, where('soloAdmin', '==', false)));
      await assertFails(getDoc(doc(como(uid), 'tickets/T-222222')));
    }
  });
});
