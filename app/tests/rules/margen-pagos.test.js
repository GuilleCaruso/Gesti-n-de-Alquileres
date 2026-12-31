// Margen de la regla de `pagos` frente al límite de 1000 expresiones por escritura (ver margen.js y docs/notas/2026-12-15-reglas-pagos-margen.md).
// MEDIR_SOLO=regex mide solo los casos cuyo nombre coincide. Falla si el peor lote deja menos libres que el piso. Para medir otra versión de las reglas: MEDIR_REGLAS=ruta npm run test:rules
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { doc, setDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { medirMargen } from './margen.js';
import { ponerTicket } from './ticket-ayuda.js';

const reglas = readFileSync(process.env.MEDIR_REGLAS || resolve(__dirname, '../../../firestore.rules'), 'utf8');
const PISO = Number(process.env.MARGEN_PISO ?? 110);
const ID = 'c1_2026-12';

const cobro = (movimientoId, monto = 100, extra = {}) => ({ fecha: '2026-12-05', monto, medio: 'Efectivo', ...(movimientoId ? { cuentaId: 'chica', movimientoId } : {}), ...extra });
const viejo = () => cobro(null, 100, { fecha: '2026-11-30' });
const pago = (cobros) => ({ contractId: 'c1', periodo: '2026-12', estado: cobros.length ? 'Parcial' : 'Pendiente', pagado: cobros.reduce((s, x) => s + x.monto, 0), cobros });
const movCobro = (uid = 'emp1') => ({ cuentaId: 'chica', moneda: 'ARS', tipo: 'ingreso', monto: 100, soloAdmin: false, creadoPor: uid, fecha: '2026-12-05', creadoEn: serverTimestamp(),
  reparto: [{ titular: 'sinAsignar', monto: 100 }], origen: { tipo: 'cobro', id: ID } });
const ids = (n, desde = 0) => Array.from({ length: n }, (_, i) => 'm' + (desde + i));

// el escenario siembra lo anterior y devuelve el lote que se va a medir
// `fijos`: el mismo lote cambia también las expensas y los servicios del contrato
const FIJOS = { expensas: { aplica: true, monto: 7000 }, serviciosMes: 500 };
const CONTRATO = { numero: '1', propertyId: 'p1', ownerId: 'a', tenantId: 't1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100, inicio: '2026-01-01', fin: '2027-12-31', honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 }, serviciosMes: 0 };
function escenario(uid, { antes = [], despues, nuevos = [], anular = [], sinCaja = false, fijos = false }) {
  return async (env) => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'usuarios/admin1'), { rol: 'admin', activo: true });
      await setDoc(doc(db, 'usuarios/emp1'), { rol: 'empleado', activo: true });
      await setDoc(doc(db, 'cuentas/chica'), { nombre: 'Caja chica', tipo: 'efectivo', moneda: 'ARS', efectivo: true, soloAdmin: false, activa: true });
      if (!sinCaja) await setDoc(doc(db, 'config/caja'), { fechaArranque: '2026-12-01' });
      if (fijos) await setDoc(doc(db, 'contratos/c1'), CONTRATO);
      if (antes.length) await setDoc(doc(db, 'pagos/' + ID), pago(antes));
      for (const c of antes.filter((x) => x.movimientoId)) await setDoc(doc(db, 'movimientos/' + c.movimientoId), { ...movCobro(), creadoEn: new Date() });
    });
    return () => {
      const db = env.authenticatedContext(uid).firestore();
      const b = writeBatch(db);
      b.set(doc(db, 'pagos/' + ID), pago(despues), { merge: true });
      if (fijos) b.update(doc(db, 'contratos/c1'), FIJOS);
      nuevos.forEach((m) => b.set(doc(db, 'movimientos/' + m), movCobro(uid)));
      anular.forEach((m) => b.update(doc(db, 'movimientos/' + m), { anulado: { por: uid, en: serverTimestamp(), motivo: 'x' } }));
      ponerTicket(db, b, uid, ['pagos/' + ID, ...[...nuevos, ...anular].map((m) => 'movimientos/' + m)]); // como en la app
      return b.commit();
    };
  };
}
const conMov = (n, desde = 0) => ids(n, desde).map((m) => cobro(m));

const casos = {
  'un cobro normal (empleado)': escenario('emp1', { despues: conMov(1), nuevos: ids(1) }),
  'un cobro normal (administrador)': escenario('admin1', { despues: conMov(1), nuevos: ids(1) }),
  '0 a 6 cobros con movimiento (empleado)': escenario('emp1', { despues: conMov(6), nuevos: ids(6) }),
  '6 a 12 cobros con movimiento (empleado)': escenario('emp1', { antes: conMov(6), despues: conMov(12), nuevos: ids(6, 6) }),
  '6 a 12 cobros con movimiento (administrador)': escenario('admin1', { antes: conMov(6), despues: conMov(12), nuevos: ids(6, 6) }),
  '6 a 12 cobros sin movimiento (administrador)': escenario('admin1', { antes: Array.from({ length: 6 }, viejo), despues: Array.from({ length: 12 }, viejo) }),
  'quitar 6 de 12 cobros con movimiento (empleado)': escenario('emp1', { antes: conMov(12), despues: conMov(6), anular: ids(6, 6) }),
  'quitar 6 de 12 cobros con movimiento (administrador)': escenario('admin1', { antes: conMov(12), despues: conMov(6), anular: ids(6, 6) }),
  'quitar 6 de 12 cobros sin movimiento (administrador)': escenario('admin1', { antes: Array.from({ length: 12 }, viejo), despues: Array.from({ length: 6 }, viejo) }),
  'quitar 6 de 12 cobros sin movimiento (empleado, sin caja)': escenario('emp1', { antes: Array.from({ length: 12 }, viejo), despues: Array.from({ length: 6 }, viejo), sinCaja: true }),
};

// Un alquiler cargado a una cuenta corriente: el movimiento es de monto 0 con `valor`, y nace o se anula con su renglón.
const cc = (uid, { antes = 0, nuevos = 0, fijos = false }) => async (env) => {
  const cobroCC = (m) => cobro(m, 100, { medio: 'Cuenta corriente', cuentaCorriente: 'cor' });
  const movCC = () => ({ ...movCobro(uid), monto: 0, valor: 100, reparto: [{ titular: 'cc:cor', monto: -100 }, { titular: 'prop:a', monto: 50 }, { titular: 'honorarios', monto: 50 }] });
  const fila = (extra) => ({ personaId: 'cor', tipo: 'alquiler', fecha: '2026-12-05', concepto: 'x', monto: 100, moneda: 'ARS', reservado: false, contractId: 'c1', periodo: '2026-12', creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
  await escenario(uid, { despues: [] })(env);
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'familiares/cor'), { tipo: 'corriente', activo: true, grupos: [], fijos: [] });
    await setDoc(doc(db, 'contratos/c1'), { ...CONTRATO, tenantId: 'x', tenantId2: 'cor' });
    if (antes) await setDoc(doc(db, 'pagos/' + ID), pago(ids(antes).map(cobroCC)));
    for (const m of ids(antes)) { await setDoc(doc(db, 'movimientos/' + m), { ...movCC(), creadoEn: new Date() }); await setDoc(doc(db, 'familiaRenglones/' + m), fila({ creadoEn: new Date() })); }
  });
  return () => {
    const db = env.authenticatedContext(uid).firestore();
    const b = writeBatch(db);
    b.set(doc(db, 'pagos/' + ID), pago(ids(nuevos).map(cobroCC)), { merge: true });
    if (fijos) b.update(doc(db, 'contratos/c1'), FIJOS);
    ids(nuevos).forEach((m) => { b.set(doc(db, 'movimientos/' + m), movCC()); b.set(doc(db, 'familiaRenglones/' + m), fila()); });
    ponerTicket(db, b, uid, ['pagos/' + ID, ...ids(nuevos || antes).map((m) => 'movimientos/' + m)]);
    ids(antes).forEach((m) => ['movimientos', 'familiaRenglones'].forEach((c) => b.update(doc(db, c + '/' + m), { anulado: { por: uid, en: serverTimestamp(), motivo: 'x' } })));
    return b.commit();
  };
};
casos['un alquiler a cuenta corriente (empleado)'] = cc('emp1', { nuevos: 1 });
casos['quitar 3 alquileres a cuenta corriente (empleado)'] = cc('emp1', { antes: 3 });
// cobrar o deshacer junto con las expensas y los servicios del contrato
for (const [quien, uid] of [['empleado', 'emp1'], ['administrador', 'admin1']]) {
  casos[`un cobro y el contrato (${quien})`] = escenario(uid, { despues: conMov(1), nuevos: ids(1), fijos: true });
  casos[`6 a 12 cobros y el contrato (${quien})`] = escenario(uid, { antes: conMov(6), despues: conMov(12), nuevos: ids(6, 6), fijos: true });
  casos[`quitar 6 de 12 cobros y el contrato (${quien})`] = escenario(uid, { antes: conMov(12), despues: conMov(6), anular: ids(6, 6), fijos: true });
  casos[`quitar 3 a cuenta corriente y el contrato (${quien})`] = cc(uid, { antes: 3, fijos: true });
}

describe('margen de la regla de pagos', () => {
  test('el peor lote deja libres al menos el piso de expresiones', async () => {
    const margenes = {};
    const solo = process.env.MEDIR_SOLO ? new RegExp(process.env.MEDIR_SOLO) : null;
    for (const [nombre, esc] of Object.entries(casos).filter(([n]) => !solo || solo.test(n))) margenes[nombre] = await medirMargen(reglas, esc);
    console.log('MARGENES\n' + Object.entries(margenes).map(([n, m]) => `${String(m).padStart(5)}  ${n}`).join('\n'));
    for (const [nombre, m] of Object.entries(margenes)) expect(m, nombre).toBeGreaterThanOrEqual(Math.max(PISO, 0));
    expect(Math.min(...Object.values(margenes))).toBeGreaterThanOrEqual(PISO);
  }, 600000);
});
