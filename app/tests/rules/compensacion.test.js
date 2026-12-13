// Reglas de la compensación entre cuentas (pago de una liquidación desde una cuenta sin plata del propietario).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, writeBatch, serverTimestamp } from 'firebase/firestore';

let env;
const CUENTAS = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'];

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
    for (const id of CUENTAS) await setDoc(doc(db, 'cuentas/' + id), { nombre: id, tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true });
    await setDoc(doc(db, 'liquidaciones/1'), { ownerId: 'ana', numero: 1, fecha: '2026-12-05', creadaPor: 'emp1', movimientos: ['m1'], totales: {}, pagos: [], estado: 'Emitida' });
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const marca = (uid) => ({ por: uid, en: serverTimestamp(), motivo: 'x' });
const base = (cuentaId, uid) => ({ cuentaId, moneda: 'ARS', fecha: '2026-12-06', soloAdmin: false, creadoPor: uid, creadoEn: serverTimestamp() });
const egreso = (cuentaId = 'dos', monto = 100, uid = 'admin1') => ({ ...base(cuentaId, uid), tipo: 'egreso', monto, reparto: [{ titular: 'prop:ana', monto }], origen: { tipo: 'liquidacion', id: '1', detalle: 'x' } });
const comp = (cuentaId, delta, pago = 'p1', uid = 'admin1', extra = {}) => ({ ...base(cuentaId, uid), tipo: 'ingreso', monto: 0,
  reparto: [{ titular: 'prop:ana', monto: delta }, { titular: 'compensacion', monto: -delta }], origen: { tipo: 'compensacion', id: '1', pago, detalle: 'x' }, ...extra });
const linea = (movimientoId, cuentaId = 'dos', monto = 100, compensaciones) => ({ fecha: '2026-12-06', cuentaId, moneda: 'ARS', monto, movimientoId, por: 'admin1', ...(compensaciones ? { compensaciones } : {}) });

// Un lote como el de la app: egresos, compensaciones y la liquidación.
function lote(uid, { movs = {}, anular = [], cambios }) {
  const db = como(uid);
  const b = writeBatch(db);
  Object.entries(movs).forEach(([id, m]) => b.set(doc(db, 'movimientos/' + id), m));
  anular.forEach((id) => b.update(doc(db, 'movimientos/' + id), { anulado: marca(uid) }));
  if (cambios) b.update(doc(db, 'liquidaciones/1'), cambios);
  return b.commit();
}
const IDS = ['p1-c-uno', 'p1-c-dos'];
const pago = () => ({ movs: { p1: egreso(), 'p1-c-uno': comp('uno', -100), 'p1-c-dos': comp('dos', 100) }, cambios: { pagos: [linea('p1', 'dos', 100, IDS)], estado: 'Pagada' } });

describe('compensación', () => {
  test('el administrador paga y compensa en un solo lote', async () => {
    await assertSucceeds(lote('admin1', pago()));
  });

  test('no puede cambiar el saldo de una cuenta ni el total del propietario', async () => {
    const malas = [
      comp('uno', -100, 'p1', 'admin1', { monto: 100 }),
      comp('uno', -100, 'p1', 'admin1', { reparto: [{ titular: 'prop:ana', monto: -100 }, { titular: 'compensacion', monto: 50 }] }),
      comp('uno', -100, 'p1', 'admin1', { reparto: [{ titular: 'prop:ana', monto: -100 }] }),
      comp('uno', -100, 'p1', 'admin1', { reparto: [{ titular: 'prop:ana', monto: -100 }, { titular: 'honorarios', monto: 100 }] }),
      comp('uno', -100, 'p1', 'admin1', { reparto: [{ titular: 'prop:beto', monto: -100 }, { titular: 'compensacion', monto: 100 }] }),
      comp('uno', -100, 'p1', 'admin1', { moneda: 'USD' }),
      comp('uno', -100, 'p1', 'admin1', { tipo: 'egreso' }),
      comp('uno', 0),
    ];
    for (const m of malas) await assertFails(lote('admin1', { ...pago(), movs: { p1: egreso(), 'p1-c-uno': m, 'p1-c-dos': comp('dos', 100) } }));
    await assertFails(lote('admin1', { ...pago(), movs: { p1: egreso(), otro: comp('uno', -100) } }));
  });

  test('no existe sin el pago que la origina, en el mismo lote', async () => {
    await assertFails(lote('admin1', { movs: { 'p1-c-uno': comp('uno', -100) } }));
    await assertSucceeds(lote('admin1', pago()));
    await assertFails(lote('admin1', { movs: { 'p1-c-tres': comp('tres', -100) } }));
  });

  test('el empleado no la crea ni la anula', async () => {
    await assertFails(lote('emp1', { movs: { p1: egreso('dos', 100, 'emp1'), 'p1-c-uno': comp('uno', -100, 'p1', 'emp1') } }));
    await assertSucceeds(lote('admin1', pago()));
    await assertFails(lote('emp1', { anular: ['p1-c-uno'] }));
  });

  test('se anula solo junto con su pago, y el pago no se deshace dejándola', async () => {
    await assertSucceeds(lote('admin1', pago()));
    await assertFails(lote('admin1', { anular: ['p1-c-uno'] }));
    const deshecho = { pagos: [], estado: 'Emitida' };
    await assertFails(lote('admin1', { anular: ['p1'], cambios: deshecho }));
    await assertFails(lote('admin1', { anular: ['p1', 'p1-c-uno'], cambios: deshecho }));
    await assertSucceeds(lote('admin1', { anular: ['p1', ...IDS], cambios: deshecho }));
  });

  test('un pago anterior, sin compensaciones, se deshace como siempre', async () => {
    await assertSucceeds(lote('admin1', { movs: { p1: egreso() }, cambios: { pagos: [linea('p1')], estado: 'Pagada' } }));
    await assertSucceeds(lote('admin1', { anular: ['p1'], cambios: { pagos: [], estado: 'Emitida' } }));
  });

  test('entra el pago más grande posible: 4 líneas, cada una compensando 6 cuentas, y se deshace', async () => {
    const movs = {};
    const lineas = ['p1', 'p2', 'p3', 'p4'].map((p) => {
      movs[p] = egreso('uno', 25);
      const ids = CUENTAS.map((c, i) => { movs[`${p}-c-${c}`] = comp(c, i === 0 ? 25 : -5, p); return `${p}-c-${c}`; });
      return linea(p, 'uno', 25, ids);
    });
    await assertSucceeds(lote('admin1', { movs, cambios: { pagos: lineas, estado: 'Pagada' } }));
    await assertSucceeds(lote('admin1', { anular: ['p4', ...lineas[3].compensaciones], cambios: { pagos: lineas.slice(0, 3), estado: 'Pagada parcial' } }));
  });

  test('una línea no enumera más compensaciones de las que después se pueden revisar', async () => {
    const ids = Array.from({ length: 9 }, (_, i) => 'p1-c-' + i);
    await assertFails(lote('admin1', { movs: { p1: egreso() }, cambios: { pagos: [linea('p1', 'dos', 100, ids)], estado: 'Pagada' } }));
  });

  test('una compensación ya anulada no se vuelve a tocar', async () => {
    await assertSucceeds(lote('admin1', pago()));
    await assertSucceeds(lote('admin1', { anular: ['p1', ...IDS], cambios: { pagos: [], estado: 'Emitida' } }));
    await assertFails(updateDoc(doc(como('admin1'), 'movimientos/p1-c-uno'), { anulado: marca('admin1') }));
  });
});
