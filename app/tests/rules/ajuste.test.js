// Reglas del ajuste de honorarios al liquidar (movimiento de monto 0 que nace con su liquidación).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';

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
    for (const [id, extra] of [['uno', {}], ['grande', { tipo: 'efectivo', efectivo: true, soloAdmin: true }], ['dolares', { moneda: 'USD' }]]) {
      await setDoc(doc(db, 'cuentas/' + id), { nombre: id, tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
    }
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const marca = (uid) => ({ por: uid, en: serverTimestamp(), motivo: 'x' });
const reparto = (d, titular = 'honorarios', dueno = 'prop:ana') => [{ titular: dueno, monto: -d }, { titular, monto: d }];
const ajuste = (uid = 'admin1', extra = {}) => ({ cuentaId: 'uno', moneda: 'ARS', fecha: '2026-12-15', tipo: 'ingreso', monto: 0, soloAdmin: false, contractId: 'c1', propertyId: 'p1',
  reparto: reparto(225), origen: { tipo: 'ajusteHonorarios', id: '1', detalle: 'Liquidación' }, creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
const liquidacion = (uid, movimientos, neto = 579000) => ({ numero: 1, ownerId: 'ana', fecha: '2026-12-15', creadaPor: uid, movimientos, totales: { ARS: { neto } }, pagos: [], estado: 'Emitida', creadoEn: serverTimestamp() });

function emitir(uid, movs, { neto, listados = Object.keys(movs), conAviso = false } = {}) {
  const db = como(uid);
  const b = writeBatch(db);
  b.set(doc(db, 'liquidaciones/1'), liquidacion(uid, listados, neto));
  Object.entries(movs).forEach(([id, m]) => b.set(doc(db, 'movimientos/' + id), m));
  if (conAviso) {
    b.set(doc(db, 'caruCasos/adel_1'), { flujoId: 'adelanto', titulo: 'Adelanto', pasos: [{ id: 'visto', tipo: 'opciones', opciones: [{ valor: 'Visto' }] }], estado: 'abierto', soloAdmin: false,
      origen: { tipo: 'adelanto', id: '1' }, creadoPor: uid, creadoEn: serverTimestamp() });
    b.set(doc(db, 'caruTareas/adel_1'), { casoId: 'adel_1', pasoId: 'visto', titulo: 'Adelanto', pregunta: 'x', soloAdmin: false, grupo: null, responsableUid: 'admin1', vence: '2026-12-15',
      hora: null, atrasada: false, estado: 'pendiente', reprogramaciones: 0, alerta: false, intento: 0, anteriorId: null, creadaEn: serverTimestamp() });
  }
  return b.commit();
}
function anular(uid, { liq = true } = {}) {
  const db = como(uid);
  const b = writeBatch(db);
  if (liq) b.update(doc(db, 'liquidaciones/1'), { estado: 'Anulada', anulada: marca(uid) });
  b.update(doc(db, 'movimientos/red-1'), { anulado: marca(uid) });
  return b.commit();
}

describe('ajuste de honorarios al liquidar', () => {
  test('lo cargan el administrador y el empleado junto con la liquidación, de menos de $ 1.000', async () => {
    await assertSucceeds(emitir('admin1', { 'red-1': ajuste() }));
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'usuarios/emp1'), { nombre: 'Empleado 1', rol: 'empleado', activo: true });
      await setDoc(doc(ctx.firestore(), 'cuentas/uno'), { nombre: 'uno', tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true });
    });
    await assertSucceeds(emitir('emp1', { 'red-1': ajuste('emp1', { reparto: reparto(999.99) }) }));
  });

  test('solo va del propietario a honorarios, nunca al revés', async () => {
    for (const uid of ['admin1', 'emp1']) await assertFails(emitir(uid, { 'red-1': ajuste(uid, { reparto: reparto(-400) }) }));
  });

  test('no existe sin su liquidación nueva, ni moviendo plata, ni de $ 1.000 o más, ni fuera de las cuentas en pesos que ven todos', async () => {
    const db = como('emp1');
    await assertFails(setDoc(doc(db, 'movimientos/red-1'), ajuste('emp1')));
    const malos = [
      { monto: 100 },
      { tipo: 'egreso' },
      { reparto: reparto(1000) },
      { reparto: reparto(-1000) },
      { reparto: reparto(0) },
      { reparto: [{ titular: 'prop:ana', monto: -225 }, { titular: 'honorarios', monto: 100 }] },
      { reparto: reparto(225, 'honorarios', 'prop:beto') },
      { reparto: reparto(225, 'sinAsignar') },
      { cuentaId: 'grande', soloAdmin: true },
      { cuentaId: 'dolares', moneda: 'USD' },
    ];
    for (const extra of malos) await assertFails(emitir('emp1', { 'red-1': ajuste('emp1', extra) }));
    await assertFails(emitir('emp1', { otro: ajuste('emp1') }));
    await assertFails(emitir('emp1', { 'red-1': ajuste('emp1') }, { listados: [] }));
    for (const neto of [578500, -1000]) await assertFails(emitir('emp1', { 'red-1': ajuste('emp1') }, { neto }));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'liquidaciones/1'), { ownerId: 'ana', numero: 1, pagos: [], movimientos: ['red-1'], totales: { ARS: { neto: 1000 } }, estado: 'Emitida', creadaPor: 'emp1' }));
    await assertFails(setDoc(doc(db, 'movimientos/red-1'), ajuste('emp1')));
  });

  test('se anula solo junto con su liquidación, y solo el administrador', async () => {
    await assertSucceeds(emitir('emp1', { 'red-1': ajuste('emp1') }));
    await assertFails(anular('emp1', { liq: false }));
    await assertFails(anular('admin1', { liq: false }));
    await assertFails(anular('emp1'));
    await assertSucceeds(anular('admin1'));
  });

  test('entra en el lote más grande: veinticuatro adelantos, el ajuste y la tarea, cargados por un empleado', async () => {
    const movs = Object.fromEntries(Array.from({ length: 24 }, (_, i) => {
      const p = `20${25 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
      return [`adel-1-c1_${p}`, { cuentaId: 'uno', moneda: 'ARS', fecha: '2026-12-15', tipo: 'ingreso', monto: 0, soloAdmin: false, contractId: 'c1', periodo: p, propertyId: 'p1',
        reparto: [{ titular: 'prop:ana', monto: 95000 }, { titular: 'adelantos', monto: -95000 }], origen: { tipo: 'adelanto', id: '1', detalle: 'Adelanto' }, creadoPor: 'emp1', creadoEn: serverTimestamp() }];
    }));
    await assertSucceeds(emitir('emp1', { ...movs, 'red-1': ajuste('emp1') }, { conAviso: true }));
  });
});
