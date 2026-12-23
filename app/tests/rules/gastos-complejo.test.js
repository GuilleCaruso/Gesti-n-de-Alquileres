// Pagar servicios de complejo: todos los gastos y sus movimientos van en un solo lote, y las reglas leen documentos por cada parte.
// Fija que MAX_COMPLEJO entra en el peor caso (empleado desde la caja chica), y que el grupo se anula en un lote.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDocs, query, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore';
import { armarGastosComplejo, MAX_COMPLEJO } from '../../src/domain/gastos.js';

let env;
const cuentas = { bancouno: { moneda: 'ARS', efectivo: false, soloAdmin: false, activa: true }, chica: { moneda: 'ARS', efectivo: true, soloAdmin: false, activa: true } };
const roles = { admin1: 'admin', emp1: 'empleado' };

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-caruso', firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, rol] of Object.entries(roles)) await setDoc(doc(db, 'usuarios/' + uid), { rol, activo: true });
    for (const [id, c] of Object.entries(cuentas)) await setDoc(doc(db, 'cuentas/' + id), c);
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const armar = (uid, cuentaId, cantidad) => armarGastosComplejo({
  grupoComplejo: 'gr1', ownerId: 'ana', total: cantidad * 100, tipo: 'Agua', detalle: '', fecha: '2026-12-04', cuenta: { id: cuentaId, ...cuentas[cuentaId] }, obs: '',
  usuario: { uid, rol: roles[uid], activo: true }, fechaArranque: '2026-12-01', hoy: '2026-12-05', contratos: [],
  partes: Array.from({ length: cantidad }, (_, i) => ({ propiedad: { id: 'p' + i, ownerId: 'ana', direccion: 'Mitre ' + i }, monto: 100, gastoId: 'g' + i, movimientoId: 'm' + i })),
});
const guardar = (uid, partes) => {
  const db = como(uid);
  const lote = writeBatch(db);
  partes.forEach((p) => {
    lote.set(doc(db, 'serviciosPagados/' + p.gastoId), { ...p.gasto, creadoEn: serverTimestamp() });
    lote.set(doc(db, 'movimientos/' + p.movimientoId), { ...p.movimiento, creadoEn: serverTimestamp() });
  });
  return lote.commit();
};
const anular = (uid, partes) => {
  const db = como(uid);
  const lote = writeBatch(db);
  const marca = { anulado: { por: uid, en: serverTimestamp(), motivo: 'x' } };
  partes.forEach((p) => { lote.update(doc(db, 'serviciosPagados/' + p.gastoId), marca); lote.update(doc(db, 'movimientos/' + p.movimientoId), marca); });
  return lote.commit();
};

test.each([['admin1', 'bancouno'], ['admin1', 'chica'], ['emp1', 'bancouno'], ['emp1', 'chica']])('%s desde %s: el máximo de propiedades se guarda y se anula en un lote', async (uid, cuentaId) => {
  const partes = armar(uid, cuentaId, MAX_COMPLEJO);
  await assertSucceeds(guardar(uid, partes));
  await assertSucceeds(anular(uid, partes));
});

test('todo o nada: si una parte no va con su egreso, no se guarda ninguna', async () => {
  const partes = armar('emp1', 'bancouno', 3);
  partes[2].movimiento.monto = 99;
  await assertFails(guardar('emp1', partes));
  expect((await getDocs(collection(como('admin1'), 'serviciosPagados'))).size).toBe(0);
});

test('el empleado puede preguntar qué liquidaciones incluyen esos movimientos', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'liquidaciones/1'), { numero: 1, ownerId: 'ana', movimientos: ['m0', 'otro'] }));
  const r = await assertSucceeds(getDocs(query(collection(como('emp1'), 'liquidaciones'), where('movimientos', 'array-contains-any', ['m0', 'm1']))));
  expect(r.size).toBe(1);
});
