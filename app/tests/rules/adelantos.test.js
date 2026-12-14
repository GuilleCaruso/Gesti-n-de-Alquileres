// Reglas de los adelantos de alquileres sin cobrar (movimiento de monto 0 que nace con su liquidación).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDocs, query, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore';

let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-caruso',
    firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'usuarios/admin1'), { nombre: 'Administrador', rol: 'admin', activo: true });
    await setDoc(doc(db, 'usuarios/emp1'), { nombre: 'Empleado 1', rol: 'empleado', activo: true });
    await setDoc(doc(db, 'cuentas/uno'), { nombre: 'uno', tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true });
    await setDoc(doc(db, 'cuentas/grande'), { nombre: 'grande', tipo: 'efectivo', efectivo: true, moneda: 'ARS', soloAdmin: true, activa: true });
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const marca = (uid) => ({ por: uid, en: serverTimestamp(), motivo: 'x' });
const adelanto = (periodo = '2026-11', extra = {}, uid = 'admin1') => ({ cuentaId: 'uno', moneda: 'ARS', fecha: '2026-12-15', tipo: 'ingreso', monto: 0, soloAdmin: false,
  contractId: 'c1', periodo, propertyId: 'p1', reparto: [{ titular: 'prop:ana', monto: 95000 }, { titular: 'adelantos', monto: -95000 }],
  origen: { tipo: 'adelanto', id: '1', detalle: 'Adelanto' }, creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
const idDe = (periodo) => `adel-1-c1_${periodo}`;
const liquidacion = (uid = 'admin1', movimientos = []) => ({ numero: 1, ownerId: 'ana', fecha: '2026-12-15', creadaPor: uid, movimientos, totales: {}, pagos: [], estado: 'Emitida', creadoEn: serverTimestamp() });

// como la app: la liquidación y sus adelantos en un solo lote
function emitir(uid, movs, datos) {
  const db = como(uid);
  const b = writeBatch(db);
  b.set(doc(db, 'liquidaciones/1'), datos || liquidacion(uid, Object.keys(movs)));
  Object.entries(movs).forEach(([id, m]) => b.set(doc(db, 'movimientos/' + id), m));
  return b.commit();
}
function anular(uid, { movs = [], liq = true } = {}) {
  const db = como(uid);
  const b = writeBatch(db);
  if (liq) b.update(doc(db, 'liquidaciones/1'), { estado: 'Anulada', anulada: marca(uid) });
  movs.forEach((id) => b.update(doc(db, 'movimientos/' + id), { anulado: marca(uid) }));
  return b.commit();
}
const uno = () => ({ [idDe('2026-11')]: adelanto() });

describe('adelantos', () => {
  test('el administrador emite una liquidación con tres adelantos en un solo lote', async () => {
    await assertSucceeds(emitir('admin1', Object.fromEntries(['2026-09', '2026-10', '2026-11'].map((p) => [idDe(p), adelanto(p)]))));
  });

  test('el empleado no puede adelantar', async () => {
    await assertFails(emitir('emp1', { [idDe('2026-11')]: adelanto('2026-11', {}, 'emp1') }));
  });

  test('no existe sin su liquidación nueva, ni para otro propietario, ni moviendo plata', async () => {
    const db = como('admin1');
    await assertFails(setDoc(doc(db, 'movimientos/' + idDe('2026-11')), adelanto()));
    const malos = [
      { monto: 100 },
      { reparto: [{ titular: 'prop:beto', monto: 95000 }, { titular: 'adelantos', monto: -95000 }] },
      { reparto: [{ titular: 'prop:ana', monto: 95000 }, { titular: 'adelantos', monto: -100 }] },
      { reparto: [{ titular: 'prop:ana', monto: -95000 }, { titular: 'adelantos', monto: 95000 }] },
      { reparto: [{ titular: 'prop:ana', monto: 95000 }, { titular: 'honorarios', monto: -95000 }] },
      { cuentaId: 'grande', soloAdmin: true },
      { tipo: 'egreso' },
    ];
    for (const extra of malos) await assertFails(emitir('admin1', { [idDe('2026-11')]: adelanto('2026-11', extra) }));
    await assertFails(emitir('admin1', { otro: adelanto() }));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'liquidaciones/1'), { ownerId: 'ana', numero: 1, pagos: [], estado: 'Emitida', creadaPor: 'admin1' }));
    await assertFails(setDoc(doc(db, 'movimientos/' + idDe('2026-11')), adelanto()));
  });

  test('se anula solo junto con su liquidación, y solo el administrador', async () => {
    await assertSucceeds(emitir('admin1', uno()));
    await assertFails(anular('admin1', { movs: [idDe('2026-11')], liq: false }));
    await assertFails(anular('emp1', { movs: [idDe('2026-11')], liq: false }));
    await assertSucceeds(anular('admin1', { movs: [idDe('2026-11')] }));
  });

  test('el empleado puede leerlos y cobrar devolviendo la parte adelantada', async () => {
    await assertSucceeds(emitir('admin1', uno()));
    const db = como('emp1');
    await assertSucceeds(getDocs(query(collection(db, 'movimientos'), where('origen.tipo', '==', 'adelanto'), where('soloAdmin', '==', false))));
    const b = writeBatch(db);
    b.set(doc(db, 'movimientos/co1'), { cuentaId: 'uno', moneda: 'ARS', fecha: '2026-12-15', tipo: 'ingreso', monto: 100000, soloAdmin: false, creadoPor: 'emp1', creadoEn: serverTimestamp(),
      reparto: [{ titular: 'adelantos', monto: 95000 }, { titular: 'honorarios', monto: 5000 }], origen: { tipo: 'cobro', id: 'c1_2026-11', detalle: 'x' } });
    b.set(doc(db, 'pagos/c1_2026-11'), { contractId: 'c1', periodo: '2026-11', pagado: 100000, cobros: [{ monto: 100000, fecha: '2026-12-15', cuentaId: 'uno', movimientoId: 'co1', adelanto: 95000 }] });
    await assertSucceeds(b.commit());
  });
});
