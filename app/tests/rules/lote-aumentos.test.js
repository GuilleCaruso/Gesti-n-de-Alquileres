// Reglas para "Actualizar todos" en Aumentos: un solo lote de 100 contratos (y de 200, el tope de la app), cada uno con su ticket, como empleado y como administrador.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { initializeTestEnvironment, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { ponerTicket } from './ticket-ayuda.js';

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
    const seed = writeBatch(db);
    for (let i = 0; i < 200; i++) {
      seed.set(doc(db, 'contratos', `lote_${i}`), {
        numero: String(i + 1), propertyId: `pr_${i}`, ownerId: 'ana', tenantId: `inq_${i}`,
        estado: 'Activo', moneda: 'ARS', inicio: '2026-01-01', fin: '2027-12-31',
        alquilerActual: 100000, proxAct: '2026-12-01', frecuencia: 3, tipoAumento: 'ICL',
        honorarios: { tipo: 'porcentaje', valor: 5 }, historial: [], revisarAumento: false,
      });
    }
    await seed.commit();
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();

function actualizar(uid, cuantos = 100) {
  const db = como(uid);
  const lote = writeBatch(db);
  for (let i = 0; i < cuantos; i++) {
    ponerTicket(db, lote, uid, [`contratos/lote_${i}`], { accion: 'aumento' });
    lote.update(doc(db, 'contratos', `lote_${i}`), {
      alquilerActual: 110000,
      proxAct: '2027-03-01',
      historial: [{ fecha: '2026-12-01', registrado: '2026-12-16', anterior: 100000, nuevo: 110000, indice: 'ICL 10%' }],
      revisarAumento: false,
      actualizadoPor: uid,
      actualizadoEn: serverTimestamp(),
    });
  }
  return lote.commit();
}

describe('lote de 100 contratos en Aumentos ("Actualizar todos")', () => {
  test('como empleado entra en un solo lote', async () => {
    await assertSucceeds(actualizar('emp1'));
  });

  test('como administrador entra en un solo lote', async () => {
    await assertSucceeds(actualizar('admin1'));
  });

  test('200 contratos con sus 200 tickets entran', async () => {
    await assertSucceeds(actualizar('emp1', 200));
    await assertSucceeds(actualizar('admin1', 200));
  });
});
