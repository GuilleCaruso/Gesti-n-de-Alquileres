// Margen de la regla de `contratos` frente al límite de 1000 expresiones (ver margen.js), en sus escrituras más caras.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { deleteField, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { medirMargen } from './margen.js';

const reglas = readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8');
const PISO = 400;

const en = new Date(2026, 10, 30);
const base = { propertyId: 'p1', ownerId: 'ana', tenantId: 'juan', inicio: '2025-01-01', fin: '2026-12-31', alquilerActual: 100, honorarios: { tipo: 'porcentaje', valor: 5 } };
const entrega = { fecha: '2026-11-30', cargada: '2026-11-30', lecturas: { Gas: 1 }, servicios: [{ tipo: 'Gas' }], cerrados: {} };
const antes = { estado: 'Finalizado', finalizadoEl: '2026-11-30', finalizadoFirma: { por: 'emp1', en }, entrega: { ...entrega, por: 'emp1', en }, deudaDesde: '2026-10',
  deudaCerrada: { hasta: '2026-11', motivo: 'Otro', detalle: 'x', por: 'admin1', en } };
const sin = Object.fromEntries([...Object.keys(antes), 'reactivado'].map((k) => [k, deleteField()]));
const firma = (uid) => ({ por: uid, en: serverTimestamp() });
const reactivar = (previo) => ({ ...sin, estado: 'Activo', deudaDesde: '2026-12', reactivado: { ...firma('admin1'), antes: previo } });

const escenario = (uid, contrato, cambios, previo) => async (env) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'usuarios/' + uid), { rol: uid === 'admin1' ? 'admin' : 'empleado', activo: true });
    await setDoc(doc(db, 'contratos/c'), { ...base, ...contrato });
  });
  const ref = doc(env.authenticatedContext(uid).firestore(), 'contratos/c');
  if (previo) await updateDoc(ref, previo);
  await getDoc(ref);
  return () => updateDoc(ref, cambios);
};
const finalizar = { estado: 'Finalizado', finalizadoEl: '2026-12-01', finalizadoFirma: firma('emp1'), entrega: { ...entrega, ...firma('emp1') } };
const casos = {
  'finalizar (empleado)': escenario('emp1', { estado: 'Activo' }, finalizar),
  'deshacer finalizar (empleado)': escenario('emp1', { estado: 'Activo' }, { estado: 'Activo', entrega: deleteField(), finalizadoFirma: deleteField() }, finalizar),
  reactivar: escenario('admin1', antes, reactivar(antes)),
  'deshacer reactivar': escenario('admin1', antes, { ...sin, ...antes }, reactivar(antes)),
};

test('finalizar, reactivar y sus Deshacer dejan libres al menos el piso de expresiones', async () => {
  const margenes = {};
  for (const [nombre, caso] of Object.entries(casos)) margenes[nombre] = await medirMargen(reglas, caso, 'contratos');
  console.log('Expresiones libres:', margenes);
  expect(Math.min(...Object.values(margenes))).toBeGreaterThanOrEqual(PISO);
}, 300000);
