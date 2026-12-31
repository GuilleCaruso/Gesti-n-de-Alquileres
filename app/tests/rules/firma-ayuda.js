// Lo común de las pruebas de reglas del cobro de la firma: el lote se arma con las mismas funciones que usa la app.
import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { armarAnularFirma, armarFirma } from '../../src/domain/firma.js';
import { ponerTicket } from './ticket-ayuda.js';

export const HOY = '2026-12-29';
export const CONTRATO = { propertyId: 'casa', ownerId: 'ana', tenantId: 'juan', estado: 'Activo', inicio: '2026-12-01', fin: '2028-11-30', moneda: 'ARS', alquilerActual: 400000,
  honorarios: { tipo: 'porcentaje', valor: 5 }, deudaDesde: '2026-12', primerMesFirma: '2026-12', deposito: 400000, honorariosFirma: 600000 };
const CUENTAS = [{ id: 'caja', efectivo: true, moneda: 'ARS', soloAdmin: false, activa: true, nombre: 'Caja', tipo: 'efectivo' }, { id: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, nombre: 'Banco', tipo: 'banco' },
  { id: 'grande', efectivo: true, moneda: 'ARS', soloAdmin: true, activa: true, nombre: 'Grande', tipo: 'efectivo' }];
export const enCaja = (mes, deposito, honorarios) => ({ cuentaId: 'caja', medio: 'Efectivo', mes, deposito, honorarios });
export const enBanco = (mes, deposito, honorarios) => ({ cuentaId: 'banco', medio: 'Transferencia', operacion: 'OP1234', mes, deposito, honorarios });
export const DOS = [enCaja(200000, 200000, 300000), enBanco(200000, 200000, 300000)];

export async function sembrar(env, contrato = CONTRATO) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'usuarios/admin1'), { rol: 'admin', activo: true });
    for (const u of ['emp1', 'emp2']) await setDoc(doc(db, 'usuarios/' + u), { rol: 'empleado', activo: true });
    await setDoc(doc(db, 'usuarios/viejo'), { rol: 'admin', activo: false });
    await setDoc(doc(db, 'config/caja'), { fechaArranque: '2026-12-01' });
    for (const { id, ...c } of CUENTAS) await setDoc(doc(db, 'cuentas/' + id), c);
    await setDoc(doc(db, 'contratos/c1'), contrato);
  });
}

export const armar = (uid, partes, { contrato = CONTRATO, ...extra } = {}) => armarFirma({ contrato: { id: 'c1', ...contrato }, propiedad: { direccion: 'Calle Falsa 1' }, propietario: { nombre: 'Ana', apellido: 'Dueña' },
  firmas: [], pagos: [], cuentas: CUENTAS, partes, fecha: HOY, fechaArranque: '2026-12-01', hoy: HOY, uid, ...extra });

// `cambiar(r)`: para probar lotes armados por fuera de la app; `sin`: ids de documentos que no se mandan.
export function cobrar(env, uid, r, { cambiar, sin = [] } = {}) {
  const db = env.authenticatedContext(uid).firestore();
  const b = writeBatch(db);
  const docs = {
    ['cobrosFirma/' + r.id]: { ...structuredClone(r.firma), creadoPor: uid, creadoEn: serverTimestamp() },
    ...Object.fromEntries(r.movimientos.map((m) => ['movimientos/' + m.id, { ...m.data, creadoEn: serverTimestamp() }])),
    ...(r.pago ? { ['pagos/' + r.pagoId]: r.pago } : {}),
  };
  if (cambiar) cambiar(docs);
  Object.entries(docs).filter(([ruta]) => !sin.includes(ruta)).forEach(([ruta, data]) => b.set(doc(db, ruta), data, ruta.startsWith('pagos/') ? { merge: true } : {}));
  ponerTicket(db, b, uid, Object.keys(docs), { accion: 'firma' });
  return b.commit();
}

export function anular(env, uid, r, { sin = [], soloMovimientos = false } = {}) {
  const db = env.authenticatedContext(uid).firestore();
  const b = writeBatch(db);
  const marca = { anulado: { por: uid, en: serverTimestamp(), motivo: 'x' } };
  const plan = armarAnularFirma({ id: r.id, ...r.firma }, r.pago);
  if (!soloMovimientos) b.update(doc(db, 'cobrosFirma/' + r.id), marca);
  plan.movimientos.filter((id) => !sin.includes(id)).forEach((id) => b.update(doc(db, 'movimientos/' + id), marca));
  ponerTicket(db, b, uid, ['cobrosFirma/' + r.id, ...plan.movimientos.map((id) => 'movimientos/' + id)], { accion: 'firma-anular' });
  if (plan.pagoId) b.set(doc(db, 'pagos/' + plan.pagoId), plan.pago, { merge: true });
  return b.commit();
}
