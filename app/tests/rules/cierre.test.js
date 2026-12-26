// Entrega de llaves en el contrato y boletas de servicios repartidas con la calculadora.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, FieldPath, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { armarGasto } from '../../src/domain/gastos.js';

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-caruso', firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env.cleanup(); });
const propiedad = { id: 'p1', direccion: 'Mitre 1', localidad: 'Prueba', ownerId: 'ana' };
const caja = { nombre: 'Caja', tipo: 'efectivo', efectivo: true, moneda: 'ARS', soloAdmin: false, activa: true };
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, rol, activo] of [['admin1', 'admin', true], ['emp1', 'empleado', true], ['ex1', 'empleado', false]]) await setDoc(doc(db, 'usuarios/' + uid), { rol, activo });
    await setDoc(doc(db, 'propiedades/p1'), propiedad);
    await setDoc(doc(db, 'cuentas/c1'), caja);
    await setDoc(doc(db, 'config/caja'), { fechaArranque: '2026-01-01' });
    const contrato = { propertyId: 'p1', ownerId: 'ana', tenantId: 'juan', inicio: '2025-01-01', fin: '2026-12-31', alquilerActual: 100 };
    await setDoc(doc(db, 'contratos/activo'), { ...contrato, estado: 'Activo' });
    await setDoc(doc(db, 'contratos/fin'), { ...contrato, estado: 'Finalizado', finalizadoEl: '2026-11-30' });
  });
});
const como = (uid) => env.authenticatedContext(uid).firestore();
const entrega = (uid, extra = {}) => ({ fecha: '2026-11-30', cargada: '2026-12-01', lecturas: { Gas: 12.5 }, servicios: [{ tipo: 'Gas' }], cerrados: {}, por: uid, en: serverTimestamp(), ...extra });

test('administrador y empleado finalizan con la entrega, la corrigen, cierran un servicio y reactivan', async () => {
  for (const uid of ['admin1', 'emp1']) {
    const ref = doc(como(uid), 'contratos/activo');
    await assertSucceeds(updateDoc(ref, { estado: 'Finalizado', finalizadoEl: '2026-12-01', entrega: entrega(uid) }));
    await assertSucceeds(updateDoc(ref, { entrega: entrega(uid, { fecha: '2026-12-03' }) }));
    await assertSucceeds(updateDoc(ref, new FieldPath('entrega', 'cerrados', 'Otro|tv. cable'), { motivo: 'baja', por: uid, en: serverTimestamp() }, 'entrega.por', uid, 'entrega.en', serverTimestamp()));
    await assertSucceeds(updateDoc(ref, { obs: 'otro cambio' }));
    await assertSucceeds(updateDoc(ref, { estado: 'Activo', entrega: deleteField() }));
  }
  await assertFails(updateDoc(doc(como('ex1'), 'contratos/activo'), { entrega: entrega('ex1') }));
});
test('la entrega va firmada y con la fecha bien escrita', async () => {
  const ref = doc(como('emp1'), 'contratos/fin');
  for (const mal of [{ por: 'admin1' }, { en: new Date(2020, 1, 1) }, { fecha: '30/11/2026' }, { servicios: 'Gas' }, { cerrados: null }, { monto: 1 }]) await assertFails(updateDoc(ref, { entrega: entrega('emp1', mal) }));
});

const boleta = (uid, quien, extra = {}) => ({
  propertyId: 'p1', contractId: 'fin', contratoNuevoId: null, tipo: 'Gas', desde: '2026-11-17', hasta: '2026-12-16', vencimiento: null, total: 100, deudaAnterior: 0, incluida: false, quien,
  creadoPor: uid, creadoEn: serverTimestamp(), ...extra,
});
const deuda = (uid, extra = {}) => ({
  contractId: 'fin', concepto: 'Gas', periodoDesde: '2026-11', periodoHasta: '2026-12', monto: 100, moneda: 'ARS', detalle: '',
  creadoPor: uid, creadoEn: serverTimestamp(), actualizadoPor: uid, actualizadoEn: serverTimestamp(), ...extra,
});
const enLote = (uid, armar) => { const db = como(uid); const l = writeBatch(db); armar(l, (r) => doc(db, r)); return l.commit(); };
const conDeuda = (uid, id, b = {}, x = {}) => enLote(uid, (l, r) => { l.set(r('boletasServicios/' + id), boleta(uid, 'anterior', b)); l.set(r('boletasFinalizados/bs_' + id), deuda(uid, x)); });
const anulado = (uid) => ({ anulado: { por: uid, en: serverTimestamp() } });

test('la del que se fue nace con su deuda, por el mismo total, y se anulan juntas', async () => {
  for (const uid of ['admin1', 'emp1']) {
    await assertSucceeds(conDeuda(uid, 'b' + uid));
    await assertFails(updateDoc(doc(como(uid), 'boletasServicios/b' + uid), anulado(uid)));
    await assertSucceeds(enLote(uid, (l, r) => {
      l.update(r('boletasFinalizados/bs_b' + uid), { anulada: { motivo: 'x', por: uid, en: serverTimestamp() }, actualizadoPor: uid, actualizadoEn: serverTimestamp() });
      l.update(r('boletasServicios/b' + uid), anulado(uid));
    }));
  }
  await assertFails(conDeuda('ex1', 'bx'));
  await assertFails(setDoc(doc(como('emp1'), 'boletasServicios/sola'), boleta('emp1', 'anterior')));
  await assertFails(conDeuda('emp1', 'otro', {}, { monto: 90 }));
});
test('la misma boleta cargada dos veces a la vez: la segunda se rechaza entera', async () => {
  await assertSucceeds(conDeuda('admin1', 'igual'));
  await assertFails(conDeuda('emp1', 'igual'));
});
test('la del nuevo inquilino va sola; no se edita ni se borra, y un inactivo no la ve', async () => {
  const db = como('emp1');
  await assertSucceeds(setDoc(doc(db, 'boletasServicios/n1'), boleta('emp1', 'nuevo')));
  await assertFails(updateDoc(doc(db, 'boletasServicios/n1'), { total: 5 }));
  await assertFails(deleteDoc(doc(como('admin1'), 'boletasServicios/n1')));
  await assertFails(getDocs(collection(como('ex1'), 'boletasServicios')));
  await assertSucceeds(updateDoc(doc(db, 'boletasServicios/n1'), anulado('emp1')));
  await assertFails(updateDoc(doc(db, 'boletasServicios/n1'), anulado('emp1')));
  for (const mal of [{ quien: 'todos' }, { hasta: '2026-11-17' }, { total: 0 }, { tipo: 'Teléfono' }, { creadoPor: 'admin1' }, { propertyId: 'nada' }, { extra: 1 }]) await assertFails(setDoc(doc(db, 'boletasServicios/mal'), boleta('emp1', 'nuevo', mal)));
});
test('la del propietario nace con su gasto y su egreso, y se anula con ellos', async () => {
  const hoy = '2026-12-15';
  const guardar = (uid, id, vinculo = id) => {
    const { gasto, movimiento } = armarGasto({ gastoId: 'g' + id, movimientoId: 'm' + id, propiedad, contratos: [], tipo: 'Gas', detalle: '', monto: 100, fecha: hoy, cuenta: { id: 'c1', ...caja }, usuario: { uid, rol: uid === 'admin1' ? 'admin' : 'empleado', activo: true }, fechaArranque: '2026-01-01', hoy, boletaServicioId: vinculo });
    return enLote(uid, (l, r) => {
      l.set(r('serviciosPagados/g' + id), { ...gasto, creadoEn: serverTimestamp() });
      l.set(r('movimientos/m' + id), { ...movimiento, creadoEn: serverTimestamp() });
      l.set(r('boletasServicios/' + id), boleta(uid, 'propietario', { gastoId: 'g' + id }));
    });
  };
  for (const uid of ['admin1', 'emp1']) {
    await assertSucceeds(guardar(uid, 'p' + uid));
    await assertFails(updateDoc(doc(como(uid), 'boletasServicios/p' + uid), anulado(uid)));
    const marca = { anulado: { motivo: 'x', por: uid, en: serverTimestamp() } };
    await assertSucceeds(enLote(uid, (l, r) => { l.update(r('serviciosPagados/gp' + uid), marca); l.update(r('movimientos/mp' + uid), marca); l.update(r('boletasServicios/p' + uid), anulado(uid)); }));
  }
  await assertFails(guardar('emp1', 'suelta', 'otra'));
  await assertFails(setDoc(doc(como('emp1'), 'boletasServicios/sin'), boleta('emp1', 'propietario', { gastoId: 'nada' })));
});
