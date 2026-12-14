// Reglas de los adelantos de alquileres sin cobrar (movimiento de monto 0 que nace con su liquidación).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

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
    await setDoc(doc(db, 'usuarios/emp2'), { nombre: 'Empleado 2', rol: 'empleado', activo: true });
    await setDoc(doc(db, 'usuarios/viejo'), { nombre: 'Administrador de antes', rol: 'admin', activo: false });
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

const caso = (uid, extra = {}) => ({ flujoId: 'adelanto', titulo: 'Adelanto', pasos: [{ id: 'visto', tipo: 'opciones', opciones: [{ valor: 'Visto' }] }], estado: 'abierto', soloAdmin: false,
  origen: { tipo: 'adelanto', id: '1' }, creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
const tarea = (extra = {}) => ({ casoId: 'adel_1', pasoId: 'visto', titulo: 'Adelanto', pregunta: 'x', soloAdmin: false, grupo: null, responsableUid: 'admin1', vence: '2026-12-15',
  hora: null, atrasada: false, estado: 'pendiente', reprogramaciones: 0, alerta: false, intento: 0, anteriorId: null, creadaEn: serverTimestamp(), ...extra });

// como la app: la liquidación, sus adelantos y (si adelanta un empleado) la tarea, en un solo lote
function emitir(uid, movs, datos, aviso = uid === 'emp1', deTarea = {}) {
  const db = como(uid);
  const b = writeBatch(db);
  b.set(doc(db, 'liquidaciones/1'), datos || liquidacion(uid, Object.keys(movs)));
  Object.entries(movs).forEach(([id, m]) => b.set(doc(db, 'movimientos/' + id), m));
  if (aviso) {
    b.set(doc(db, 'caruCasos/adel_1'), caso(uid));
    b.set(doc(db, 'caruTareas/adel_1'), tarea(deTarea));
  }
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

  const meses = (n, uid) => Object.fromEntries(Array.from({ length: n }, (_, i) => {
    const p = `20${25 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
    return [idDe(p), adelanto(p, {}, uid)];
  }));

  test('el empleado adelanta si en el mismo lote queda la tarea para el administrador', async () => {
    await assertFails(emitir('emp1', meses(1, 'emp1'), null, false));
    await assertSucceeds(emitir('emp1', meses(1, 'emp1')));
  });

  test('la tarea le llega a un administrador activo, no a un empleado', async () => {
    for (const responsableUid of ['emp1', 'emp2', 'viejo', null]) {
      await assertFails(emitir('emp1', meses(1, 'emp1'), null, true, { responsableUid, ...(responsableUid ? {} : { grupo: 'x' }) }));
    }
    await assertFails(emitir('emp1', meses(1, 'emp1'), null, true, { estado: 'hecha' }));
  });

  test('nadie deja sembrada una tarea adel_ de otro caso', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'caruCasos/otro'), { soloAdmin: false, estado: 'abierto', origen: { tipo: 'manual' } });
    });
    for (const casoId of ['otro', 'adel_1']) {
      await assertFails(setDoc(doc(como('emp1'), 'caruTareas/adel_1'), tarea({ casoId })));
    }
  });

  test('el empleado adelanta veinticuatro meses en un solo lote', async () => {
    await assertSucceeds(emitir('emp1', meses(24, 'emp1')));
  });

  test('el empleado no anula el adelanto ni responde la tarea', async () => {
    await assertSucceeds(emitir('emp1', meses(1, 'emp1')));
    await assertFails(anular('emp1', { movs: Object.keys(meses(1, 'emp1')), liq: false }));
    const db = como('emp1');
    await assertFails(updateDoc(doc(db, 'caruTareas/adel_1'), { estado: 'hecha', respondidaPor: 'emp1', respondidaEn: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(como('admin1'), 'caruTareas/adel_1'), { estado: 'hecha', respondidaPor: 'admin1', respondidaEn: serverTimestamp() }));
  });

  test('la tarea de un adelanto no existe sin una liquidación nueva con ese número', async () => {
    const db = como('emp1');
    const suelto = writeBatch(db);
    suelto.set(doc(db, 'caruCasos/adel_1'), caso('emp1'));
    suelto.set(doc(db, 'caruTareas/adel_1'), tarea());
    await assertFails(suelto.commit());
    for (const extra of [{ soloAdmin: true }, { flujoId: 'otro' }, { origen: { tipo: 'adelanto', id: '9' } }, { estado: 'cerrado' }]) {
      const b = writeBatch(db);
      b.set(doc(db, 'liquidaciones/1'), liquidacion('emp1'));
      b.set(doc(db, 'caruCasos/adel_1'), caso('emp1', extra));
      await assertFails(b.commit());
    }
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
