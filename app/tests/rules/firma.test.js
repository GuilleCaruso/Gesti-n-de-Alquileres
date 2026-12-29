// Reglas del cobro de la firma: el documento, sus movimientos y el mes nacen y se anulan juntos.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { anular, armar, cobrar, CONTRATO, DOS, enBanco, enCaja, sembrar } from './firma-ayuda.js';

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-caruso', firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); await sembrar(env); });

const como = (uid) => env.authenticatedContext(uid).firestore();
const TODO = [enCaja(400000, 400000, 600000)];
const MES = 'movimientos/fir-c1_1-0-m';
const DEP = 'movimientos/fir-c1_1-0-d';
const HON = 'movimientos/fir-c1_1-0-h';
const FIRMA = 'cobrosFirma/c1_1';
const mal = (cambiar, uid = 'emp1', partes = TODO) => assertFails(cobrar(env, uid, armar(uid, partes), { cambiar }));
const comoAyer = (r) => env.withSecurityRulesDisabled(async (ctx) => {
  const ayer = new Date(Date.now() - 2 * 86400000);
  for (const ruta of ['cobrosFirma/' + r.id, ...r.movimientos.map((m) => 'movimientos/' + m.id)]) await updateDoc(doc(ctx.firestore(), ruta), { creadoEn: ayer });
});

describe('cobrar', () => {
  test('empleado y administrador, en una o en dos cuentas', async () => {
    await assertSucceeds(cobrar(env, 'emp1', armar('emp1', TODO)));
    await env.clearFirestore();
    await sembrar(env);
    await assertSucceeds(cobrar(env, 'admin1', armar('admin1', DOS)));
    await assertSucceeds(getDocs(collection(como('emp2'), 'cobrosFirma')));
  });
  test('por partes: numera seguido, sin saltear ni repetir', async () => {
    const primera = armar('emp1', [enCaja(0, 100000, 0)]);
    await assertSucceeds(cobrar(env, 'emp1', primera));
    // otra persona que no vio el primero: arma el mismo número y no entra
    await assertFails(cobrar(env, 'emp2', armar('emp2', [enCaja(0, 100000, 0)])));
    const firmas = [{ id: primera.id, ...primera.firma }];
    await assertFails(cobrar(env, 'emp1', armar('emp1', [enCaja(0, 1000, 0)], { firmas: [{ ...firmas[0], n: 2 }] })));
    await assertSucceeds(cobrar(env, 'emp2', armar('emp2', [enCaja(400000, 300000, 600000)], { firmas })));
  });
  test('un contrato de antes guarda lo pactado; uno que ya lo tiene, no', async () => {
    const { honorariosFirma, ...viejo } = CONTRATO;
    const r = armar('emp1', [enCaja(0, 400000, 0)], { contrato: viejo, pactado: { honorarios: 600000 } });
    await assertFails(cobrar(env, 'emp1', r)); // en la base el contrato sí lo tiene
    await sembrar(env, viejo);
    await assertFails(cobrar(env, 'emp1', r, { cambiar: (d) => { d[FIRMA].pactado.honorarios = -1; } }));
    await assertSucceeds(cobrar(env, 'emp1', r));
  });
  test('ni el inactivo, ni sin sesión, ni a nombre de otro', async () => {
    await assertFails(cobrar(env, 'viejo', armar('viejo', TODO)));
    await assertFails(getDocs(collection(como('viejo'), 'cobrosFirma')));
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'cobrosFirma')));
    await mal((d) => { d[FIRMA].creadoPor = 'emp2'; });
  });
  test('nunca en una cuenta solo del administrador, ni él', async () => {
    const aGrande = (d) => { d[FIRMA].partes = [{ ...d[FIRMA].partes[0], cuentaId: 'grande' }]; Object.keys(d).filter((k) => k.startsWith('mov')).forEach((k) => { d[k].cuentaId = 'grande'; }); };
    await mal(aGrande);
    await mal((d) => { aGrande(d); Object.keys(d).filter((k) => k.startsWith('mov')).forEach((k) => { d[k].soloAdmin = true; }); }, 'admin1', [enCaja(0, 400000, 600000)]);
  });
  test('el depósito va entero al propietario y los honorarios enteros a honorarios', async () => {
    await mal((d) => { d[DEP].reparto = [{ titular: 'honorarios', monto: 400000 }]; });
    await mal((d) => { d[DEP].reparto = [{ titular: 'prop:ana', monto: 380000 }, { titular: 'honorarios', monto: 20000 }]; });
    await mal((d) => { d[DEP].reparto = [{ titular: 'prop:beto', monto: 400000 }]; });
    await mal((d) => { d[DEP].reparto = [{ titular: 'sinAsignar', monto: 400000 }]; });
    await mal((d) => { d[HON].reparto = [{ titular: 'prop:ana', monto: 600000 }]; });
    // el dueño y el contrato son los de verdad
    await mal((d) => { d[FIRMA].ownerId = 'beto'; d[DEP].reparto = [{ titular: 'prop:beto', monto: 400000 }]; });
    await mal((d) => { d[FIRMA].propertyId = 'otra'; [MES, DEP, HON].forEach((k) => { d[k].propertyId = 'otra'; }); });
  });
  test('cada movimiento dice lo mismo que su parte', async () => {
    await mal((d) => { d[DEP].monto = 500000; d[DEP].reparto[0].monto = 500000; });
    await mal((d) => { d[FIRMA].partes = [{ ...d[FIRMA].partes[0], deposito: 1 }]; });
    await mal((d) => { d[HON].cuentaId = 'banco'; });
    await mal((d) => { d[HON].tipo = 'egreso'; });
    await mal((d) => { d[HON].fecha = '2026-12-01'; });
    await mal((d) => { d[HON].origen = { ...d[HON].origen, tipo: 'deposito' }; });
    await mal((d) => { d[MES].origen = { ...d[MES].origen, id: 'c1_2026-11' }; });
    await mal((d) => { d[FIRMA].periodo = '2026-11'; });
    await mal((d) => { d[FIRMA].periodo = null; });
    await mal((d) => { d[HON].parte = 1; });
  });
  test('ni firma sin sus movimientos, ni movimientos sin su firma, ni el mes sin su pago', async () => {
    const r = armar('emp1', TODO);
    for (const falta of [FIRMA, MES, DEP, HON, 'pagos/c1_2026-12']) await assertFails(cobrar(env, 'emp1', r, { sin: [falta] }));
    await assertFails(cobrar(env, 'emp1', r, { cambiar: (d) => { delete d[DEP].firmaId; } }));
    await assertFails(cobrar(env, 'emp1', r, { cambiar: (d) => { delete d[MES].firmaId; } }));
    await assertFails(cobrar(env, 'admin1', armar('admin1', TODO), { sin: [FIRMA] }));
  });
  test('un movimiento que ya existía no sirve para otra firma', async () => {
    const r = armar('emp1', [enCaja(0, 100000, 0)]);
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), DEP), { ...r.movimientos[0].data, creadoEn: new Date() }));
    await assertFails(cobrar(env, 'emp1', r, { sin: [DEP] }));
    await assertFails(cobrar(env, 'emp1', r));
    // y a una firma ya cobrada no se le agregan movimientos
    await env.clearFirestore();
    await sembrar(env);
    const otra = armar('emp1', [enCaja(0, 0, 600000)]);
    await assertSucceeds(cobrar(env, 'emp1', otra));
    await assertFails(setDoc(doc(como('emp1'), DEP), { ...r.movimientos[0].data, creadoEn: serverTimestamp() }));
  });
  test('datos raros', async () => {
    await mal((d) => { d[FIRMA].otro = 1; });
    await mal((d) => { d[FIRMA].partes = [{ ...d[FIRMA].partes[0], otro: 1 }]; });
    await mal((d) => { d[FIRMA].moneda = 'USD'; });
    await mal((d) => { d[FIRMA].anulado = { por: 'emp1', en: serverTimestamp() }; });
    await mal((d) => { d[FIRMA].partes = [...d[FIRMA].partes, { cuentaId: 'banco', medio: 'Transferencia', mes: 0, deposito: 0, honorarios: 0 }]; });
    await mal((d) => { d[FIRMA].partes = [...d[FIRMA].partes, { cuentaId: 'banco', medio: 'Transferencia', mes: 0, deposito: -5, honorarios: 5 }]; });
    await sembrar(env, { ...CONTRATO, estado: 'Finalizado' });
    await assertFails(cobrar(env, 'emp1', armar('emp1', TODO)));
  });
});

describe('anular', () => {
  test('entero y de una vez: el empleado lo suyo de hoy, el administrador cualquiera', async () => {
    const r = armar('emp1', DOS);
    await cobrar(env, 'emp1', r);
    await assertFails(anular(env, 'emp2', r));
    await assertSucceeds(anular(env, 'emp1', r));
    await assertFails(anular(env, 'admin1', r)); // ya estaba
  });
  test('lo de otro día solo lo anula el administrador', async () => {
    const r = armar('emp1', DOS);
    await cobrar(env, 'emp1', r);
    await comoAyer(r);
    await assertFails(anular(env, 'emp1', r));
    await assertSucceeds(anular(env, 'admin1', r));
  });
  test('una parte sola, nunca: ni movimientos sueltos ni la firma sin ellos', async () => {
    const r = armar('emp1', DOS);
    await cobrar(env, 'emp1', r);
    for (const uid of ['emp1', 'admin1']) {
      for (const m of r.movimientos) await assertFails(anular(env, uid, r, { sin: [m.id] }));
      await assertFails(anular(env, uid, r, { soloMovimientos: true }));
      await assertFails(updateDoc(doc(como(uid), DEP), { anulado: { por: uid, en: serverTimestamp(), motivo: 'x' } }));
    }
  });
  test('no se edita ni se borra', async () => {
    const r = armar('emp1', [enBanco(0, 400000, 0)]);
    await cobrar(env, 'emp1', r);
    await assertFails(updateDoc(doc(como('admin1'), FIRMA), { fecha: '2026-12-01' }));
    await assertFails(deleteDoc(doc(como('admin1'), FIRMA)));
    await assertFails(deleteDoc(doc(como('admin1'), DEP)));
  });
});

test('los honorarios de la firma del contrato los cambia solo el administrador', async () => {
  await assertFails(updateDoc(doc(como('emp1'), 'contratos/c1'), { honorariosFirma: 1 }));
  await assertSucceeds(updateDoc(doc(como('admin1'), 'contratos/c1'), { honorariosFirma: 1 }));
  await assertSucceeds(updateDoc(doc(como('emp1'), 'contratos/c1'), { obs: 'x' }));
});
