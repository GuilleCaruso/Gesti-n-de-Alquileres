// Cuentas de la familia: cada caso escribe el lote como lo escribe la app, o como lo haría alguien por fuera de ella.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-caruso', firestore: { rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env.cleanup(); });

const CUENTAS = { banco: {}, chica: { tipo: 'efectivo', efectivo: true }, grande: { soloAdmin: true }, vieja: { soloAdmin: true, activa: false }, dolares: { moneda: 'USD' }, grandeUsd: { tipo: 'efectivo', efectivo: true, moneda: 'USD', soloAdmin: true } };
const sembrar = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
beforeEach(async () => {
  await env.clearFirestore();
  await sembrar(async (db) => {
    for (const [uid, rol, activo] of [['admin1', 'admin', true], ['admin2', 'admin', true], ['emp1', 'empleado', true], ['emp2', 'empleado', true], ['ex1', 'empleado', false]]) await setDoc(doc(db, 'usuarios/' + uid), { rol, activo });
    for (const [id, extra] of Object.entries(CUENTAS)) await setDoc(doc(db, 'cuentas/' + id), { nombre: id, tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
    for (const id of ['due', 'cor', 'baja', 'nadie']) await setDoc(doc(db, 'personas/' + id), { nombre: id, apellido: 'Prueba' });
    const familiar = (tipo, activo = true) => ({ tipo, activo, grupos: [], fijos: [], creadoPor: 'admin1' });
    await setDoc(doc(db, 'familiares/due'), familiar('dueno'));
    await setDoc(doc(db, 'familiares/cor'), familiar('corriente'));
    await setDoc(doc(db, 'familiares/baja'), familiar('corriente', false));
    await setDoc(doc(db, 'config/caja'), { fechaArranque: '2026-10-01' });
    await setDoc(doc(db, 'propiedades/p1'), { direccion: 'Mitre 1', localidad: 'Prueba', ownerId: 'ana' });
    await setDoc(doc(db, 'contratos/c1'), { propertyId: 'p1', ownerId: 'ana', tenantId: 'otro', tenantId2: 'cor', estado: 'Activo' });
    await setDoc(doc(db, 'contratos/c2'), { propertyId: 'p1', ownerId: 'ana', tenantId: 'otro', estado: 'Activo' });
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const F = '2026-12-10';
const firma = (uid, extra = {}) => ({ por: uid, en: serverTimestamp(), ...extra });
const fila = (uid, extra = {}) => ({ personaId: 'cor', tipo: 'pagamos', fecha: F, concepto: 'Farmacia', monto: 100, moneda: 'ARS', reservado: false, cuentaId: 'banco', creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
const mov = (uid, id, extra = {}) => ({ cuentaId: 'banco', moneda: 'ARS', tipo: 'egreso', monto: 100, fecha: F, reparto: [{ titular: 'cc:cor', monto: 100 }], origen: { tipo: 'familia', id, detalle: 'x' }, soloAdmin: false, creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
const sinCampo = (o, ...ks) => Object.fromEntries(Object.entries(o).filter(([k]) => !ks.includes(k)));
const DUENO = { fila: { personaId: 'due', tipo: 'dueno', estado: 'aprobado' }, mov: { reparto: [{ titular: 'honorarios', monto: 100 }] } };
const SU_BANCO = { fila: { tipo: 'suBancoNuestro' }, mov: { monto: 0, valor: 100, reparto: [{ titular: 'cc:cor', monto: -100 }, { titular: 'honorarios', monto: 100 }] } };

// crea renglón y movimiento juntos; `null` saltea uno
function par(uid, id, f, m, mas = () => {}) {
  const db = como(uid);
  const l = writeBatch(db);
  if (f) l.set(doc(db, 'familiaRenglones/' + id), f);
  if (m) l.set(doc(db, 'movimientos/' + id), m);
  mas(l, db);
  return l.commit();
}
const cargar = (uid, id, { fila: f = {}, mov: m = {} } = {}, sin = []) => par(uid, id, sinCampo(fila(uid, f), ...sin), mov(uid, id, m));
const pedido = (uid, extra = {}) => fila(uid, { personaId: 'due', tipo: 'dueno', estado: 'pendiente', cuentaId: 'grande', ...extra });
const anularPar = (uid, id, cuales = ['familiaRenglones', 'movimientos'], mas = () => {}) => {
  const db = como(uid);
  const l = writeBatch(db);
  cuales.forEach((c) => l.update(doc(db, `${c}/${id}`), { anulado: firma(uid, { motivo: 'x' }) }));
  mas(l, db);
  return l.commit();
};

describe('quién tiene cuenta', () => {
  const nuevo = (uid, extra = {}) => ({ tipo: 'corriente', activo: true, grupos: [], fijos: [], creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
  test('la da de alta solo el administrador, con una persona que existe, y no se borra', async () => {
    await assertFails(setDoc(doc(como('emp1'), 'familiares/nadie'), nuevo('emp1')));
    await assertFails(setDoc(doc(como('admin1'), 'familiares/noexiste'), nuevo('admin1')));
    await assertFails(setDoc(doc(como('admin1'), 'familiares/nadie'), nuevo('admin1', { tipo: 'otro' })));
    await assertSucceeds(setDoc(doc(como('admin1'), 'familiares/nadie'), nuevo('admin1')));
    await assertFails(deleteDoc(doc(como('admin1'), 'familiares/nadie')));
    await assertFails(deleteDoc(doc(como('admin1'), 'personas/nadie')));
    await assertFails(getDoc(doc(como('ex1'), 'familiares/cor')));
  });
  test('el empleado cambia grupos y gastos fijos, no el estado; el tipo no lo cambia nadie', async () => {
    await assertSucceeds(updateDoc(doc(como('emp1'), 'familiares/cor'), { grupos: [{ id: 'g', nombre: 'Personal' }], fijos: [{ id: 'f' }] }));
    await assertFails(updateDoc(doc(como('emp1'), 'familiares/cor'), { activo: false }));
    await assertFails(updateDoc(doc(como('admin1'), 'familiares/cor'), { tipo: 'dueno' }));
    await assertFails(updateDoc(doc(como('ex1'), 'familiares/cor'), { grupos: [] }));
    await assertSucceeds(updateDoc(doc(como('admin1'), 'familiares/cor'), { activo: false }));
  });
});

describe('lo que mueve la caja', () => {
  test('cada carga, con su movimiento: administrador y empleado sí, inactivo no', async () => {
    for (const uid of ['admin1', 'emp1']) {
      await assertSucceeds(cargar(uid, uid + 'pag'));
      await assertSucceeds(cargar(uid, uid + 'tra', { fila: { tipo: 'transferencia' }, mov: { tipo: 'ingreso' } }));
      await assertSucceeds(cargar(uid, uid + 'ban', SU_BANCO, ['cuentaId']));
      await assertSucceeds(cargar(uid, uid + 'due', DUENO));
      // regla 15: un gasto de la familia también sale de la caja chica
      await assertSucceeds(cargar(uid, uid + 'chi', { fila: { ...DUENO.fila, cuentaId: 'chica' }, mov: { ...DUENO.mov, cuentaId: 'chica' } }));
      for (const tipo of ['suyo', 'informativo']) await assertSucceeds(par(uid, uid + tipo, sinCampo(fila(uid, { tipo }), 'cuentaId'), null));
    }
    await assertFails(cargar('ex1', 'x'));
  });
  test('uno sin el otro, no', async () => {
    await assertFails(par('emp1', 'a', fila('emp1'), null));
    await assertFails(par('emp1', 'a', null, mov('emp1', 'a')));
    await assertFails(par('admin1', 'a', null, mov('admin1', 'a')));
    await assertFails(par('emp1', 'a', sinCampo(fila('emp1', { tipo: 'suyo' }), 'cuentaId'), mov('emp1', 'a')));
    // el renglón de otro movimiento que ya existía
    await assertSucceeds(cargar('emp1', 'b'));
    await assertFails(par('emp1', 'c', null, mov('emp1', 'b')));
  });
  test('el reparto es exacto: nunca la plata de un propietario ni la de otra persona', async () => {
    const malos = [
      { mov: { reparto: [{ titular: 'prop:ana', monto: 100 }] } },
      { mov: { reparto: [{ titular: 'cc:otra', monto: 100 }] } },
      { mov: { reparto: [{ titular: 'cc:cor', monto: 50 }, { titular: 'prop:ana', monto: 50 }] } },
      { mov: { reparto: [{ titular: 'cc:cor', monto: 90 }] } },
      { mov: { reparto: [{ titular: 'honorarios', monto: 100 }] } },
      { mov: { tipo: 'ingreso' } },
      { mov: { monto: 90, reparto: [{ titular: 'cc:cor', monto: 90 }] } },
      { mov: { fecha: '2026-12-09' } },
      { mov: { origen: { tipo: 'familia', id: 'otro' } } },
      { fila: { moneda: 'USD' } },
      { fila: { tipo: 'transferencia' } },
      { fila: DUENO.fila, mov: { reparto: [{ titular: 'prop:ana', monto: 100 }] } },
      { fila: DUENO.fila, mov: { reparto: [{ titular: 'sinAsignar', monto: 100 }] } },
      { fila: DUENO.fila, mov: { tipo: 'ingreso', ...DUENO.mov } },
    ];
    for (const m of malos) for (const uid of ['emp1', 'admin1']) await assertFails(cargar(uid, 'mal', m));
    for (const r of [[{ titular: 'cc:cor', monto: -100 }, { titular: 'prop:ana', monto: 100 }], [{ titular: 'honorarios', monto: 100 }], [{ titular: 'cc:cor', monto: -50 }, { titular: 'honorarios', monto: 100 }]]) await assertFails(cargar('admin1', 'mal', { ...SU_BANCO, mov: { ...SU_BANCO.mov, reparto: r } }, ['cuentaId']));
  });
  test('la cuenta corriente no se mueve por otro camino', async () => {
    const db = como('admin1');
    const suelto = (extra) => setDoc(doc(db, 'movimientos/s'), mov('admin1', 's', extra));
    for (const tipo of ['liquidacion', 'saldoInicial', 'retiroHonorarios', 'cobro', 'gasto', 'arreglo']) {
      await assertFails(suelto({ origen: { tipo, id: 'x' } }));
      await assertFails(suelto({ origen: { tipo, id: 'x' }, monto: 0, valor: 100, reparto: SU_BANCO.mov.reparto }));
    }
  });
  test('ni persona inexistente, ni dada de baja, ni de otro tipo, ni un tipo de renglón inventado', async () => {
    for (const personaId of ['nadie', 'noexiste', 'baja', 'due']) await assertFails(cargar('admin1', 'x', { fila: { personaId }, mov: { reparto: [{ titular: 'cc:' + personaId, monto: 100 }] } }));
    await assertFails(cargar('admin1', 'x', { ...DUENO, fila: { ...DUENO.fila, personaId: 'cor' } }));
    for (const tipo of ['deuda', 'favor', 'contra', 'gasto', 'x']) for (const uid of ['emp1', 'admin1']) await assertFails(par(uid, 'x', sinCampo(fila(uid, { tipo }), 'cuentaId'), null));
    await assertFails(cargar('emp1', 'x', { fila: { inventado: 1 } }));
    await assertFails(cargar('emp1', 'x', { fila: { creadoPor: 'admin1' } }));
    await assertFails(cargar('emp1', 'x', { fila: { creadoEn: new Date(2020, 1, 1) } }));
  });
  test('cuenta corriente con una cuenta solo del administrador: él sí, en pesos y dólares; el empleado, ni cargar ni anular ni ver el movimiento', async () => {
    for (const [cuentaId, moneda] of [['grande', 'ARS'], ['grandeUsd', 'USD']]) {
      for (const [tipo, sentido] of [['pagamos', 'egreso'], ['transferencia', 'ingreso']]) {
        const id = cuentaId + tipo;
        const datos = { fila: { tipo, cuentaId, moneda }, mov: { tipo: sentido, cuentaId, moneda, soloAdmin: true } };
        await assertFails(cargar('emp1', id, datos));
        // tampoco mintiendo en el movimiento, ni el renglón solo
        await assertFails(cargar('emp1', id, { ...datos, mov: { ...datos.mov, soloAdmin: false } }));
        await assertFails(par('emp1', id, fila('emp1', datos.fila), null));
        await assertFails(cargar('ex1', id, datos));
        await assertFails(cargar('admin1', id, { ...datos, mov: { ...datos.mov, soloAdmin: false } }));
        await assertFails(cargar('admin1', id, { ...datos, mov: { ...datos.mov, reparto: [{ titular: 'prop:ana', monto: 100 }] } }));
        // el renglón no se le puede esconder al empleado: el saldo es el mismo para todos
        await assertFails(cargar('admin1', id, { ...datos, fila: { ...datos.fila, reservado: true } }));
        await assertSucceeds(cargar('admin1', id, datos));
        await assertSucceeds(getDoc(doc(como('emp1'), 'familiaRenglones/' + id)));
        await assertFails(getDoc(doc(como('emp1'), 'movimientos/' + id)));
        for (const cuales of [undefined, ['familiaRenglones'], ['movimientos']]) await assertFails(anularPar('emp1', id, cuales));
        for (const cuales of [['familiaRenglones'], ['movimientos']]) await assertFails(anularPar('admin1', id, cuales));
        await assertSucceeds(anularPar('admin1', id));
      }
      await assertFails(getDoc(doc(como('emp1'), 'cuentas/' + cuentaId)));
    }
  });
  test('lo suyo tampoco: quien dejó de ser administrador no anula lo que cargó desde una de esas cuentas', async () => {
    await cargar('admin1', 'a', { fila: { cuentaId: 'grande' }, mov: { cuentaId: 'grande', soloAdmin: true } });
    await sembrar((db) => updateDoc(doc(db, 'usuarios/admin1'), { rol: 'empleado' }));
    await assertFails(anularPar('admin1', 'a'));
    await assertFails(anularPar('admin1', 'a', ['familiaRenglones']));
  });
  test('un dueño, desde una cuenta solo del administrador: reservado', async () => {
    const grande = { cuentaId: 'grande' };
    await assertFails(cargar('admin1', 'x', { fila: { ...DUENO.fila, ...grande }, mov: { ...DUENO.mov, ...grande, soloAdmin: true } }));
    const bien = { fila: { ...DUENO.fila, ...grande, reservado: true }, mov: { ...DUENO.mov, ...grande, soloAdmin: true } };
    await assertFails(cargar('emp1', 'x', bien));
    await assertSucceeds(cargar('admin1', 'res', bien));
    await assertFails(cargar('admin1', 'x', { ...DUENO, fila: { ...DUENO.fila, reservado: true } }));
    // el empleado no lo lee: ni el renglón, ni el movimiento, ni la cuenta
    for (const ruta of ['familiaRenglones/res', 'movimientos/res', 'cuentas/grande']) await assertFails(getDoc(doc(como('emp1'), ruta)));
    await assertFails(getDocs(collection(como('emp1'), 'familiaRenglones')));
    await assertSucceeds(getDocs(query(collection(como('emp1'), 'familiaRenglones'), where('reservado', '==', false))));
    await assertFails(getDocs(query(collection(como('ex1'), 'familiaRenglones'), where('reservado', '==', false))));
    await assertFails(anularPar('emp1', 'res'));
    await assertSucceeds(anularPar('admin1', 'res'));
  });
});

describe('anular', () => {
  test('juntos, una vez; el empleado solo lo suyo del día', async () => {
    await cargar('emp1', 'a');
    await assertFails(anularPar('emp1', 'a', ['familiaRenglones']));
    await assertFails(anularPar('emp1', 'a', ['movimientos']));
    await assertFails(anularPar('admin1', 'a', ['movimientos']));
    await assertFails(anularPar('emp2', 'a'));
    await assertSucceeds(anularPar('emp1', 'a'));
    await assertFails(anularPar('admin1', 'a'));
    await cargar('emp1', 'b', { fila: { cuentaId: 'chica' }, mov: { cuentaId: 'chica' } });
    await assertSucceeds(anularPar('emp1', 'b'));
    await cargar('emp1', 'v');
    await sembrar(async (db) => { for (const c of ['familiaRenglones', 'movimientos']) await updateDoc(doc(db, c + '/v'), { creadoEn: Timestamp.fromMillis(Date.now() - 3 * 86400000) }); });
    await assertFails(anularPar('emp1', 'v'));
    // también con la persona dada de baja
    await sembrar((db) => updateDoc(doc(db, 'familiares/cor'), { activo: false }));
    await assertSucceeds(anularPar('admin1', 'v'));
  });
  test('un renglón no se edita ni se borra', async () => {
    await cargar('emp1', 'a');
    for (const cambio of [{ monto: 1 }, { moneda: 'USD' }, { personaId: 'due' }, { tipo: 'informativo' }, { cuentaId: 'chica' }, { reservado: true }]) await assertFails(updateDoc(doc(como('admin1'), 'familiaRenglones/a'), cambio));
    await assertFails(deleteDoc(doc(como('admin1'), 'familiaRenglones/a')));
  });
});

describe('pedidos para pagar desde una cuenta reservada', () => {
  const pedir = (uid, extra) => setDoc(doc(como(uid), 'familiaRenglones/ped'), pedido(uid, extra));
  const aprobar = (uid, { cambios = {}, movim = {}, sinMov = false } = {}) => {
    const db = como(uid);
    const l = writeBatch(db);
    l.update(doc(db, 'familiaRenglones/ped'), { estado: 'aprobado', fecha: '2026-12-11', fechaPedido: F, resuelto: firma(uid), ...cambios });
    if (!sinMov) l.set(doc(db, 'movimientos/ped'), mov(uid, 'ped', { ...DUENO.mov, cuentaId: 'grande', soloAdmin: true, fecha: '2026-12-11', ...movim }));
    return l.commit();
  };
  const estado = (uid, e, extra = {}) => updateDoc(doc(como(uid), 'familiaRenglones/ped'), { estado: e, resuelto: firma(uid, extra) });
  test('el empleado pide y no mueve plata', async () => {
    await assertFails(pedir('ex1'));
    for (const mal of [{ cuentaId: 'banco' }, { cuentaId: 'vieja' }, { cuentaId: 'noexiste' }, { moneda: 'USD' }, { personaId: 'cor' }, { reservado: true }, { estado: 'aprobado' }, { estado: 'x' }, { resuelto: {} }]) await assertFails(pedir('emp1', mal));
    await assertFails(par('emp1', 'ped', pedido('emp1'), mov('emp1', 'ped', { ...DUENO.mov, cuentaId: 'grande', soloAdmin: true })));
    await assertSucceeds(pedir('emp1'));
    expect((await getDoc(doc(como('admin1'), 'movimientos/ped'))).exists()).toBe(false);
  });
  test('lo aprueba solo el administrador, con su movimiento, una sola vez', async () => {
    await pedir('emp1');
    await assertFails(aprobar('emp1'));
    await assertFails(aprobar('admin1', { sinMov: true }));
    await assertFails(aprobar('admin1', { cambios: { monto: 200 }, movim: { monto: 200, reparto: [{ titular: 'honorarios', monto: 200 }] } }));
    await assertFails(aprobar('admin1', { movim: { cuentaId: 'banco', soloAdmin: false } }));
    await assertFails(aprobar('admin1', { cambios: { fechaPedido: '2026-12-01' } }));
    await assertFails(aprobar('admin1', { movim: { fecha: F } }));
    // dos a la vez: entra una
    const r = await Promise.allSettled([aprobar('admin1'), aprobar('admin2')]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    await assertFails(aprobar('admin1'));
    await assertFails(estado('emp1', 'cancelado'));
    // el que lo pidió no lo anula: la plata salió de una cuenta reservada
    await assertFails(anularPar('emp1', 'ped'));
    await assertSucceeds(anularPar('admin1', 'ped'));
  });
  test('rechazar es del administrador y con motivo; cancelar, de quien lo pidió', async () => {
    await pedir('emp1');
    await assertFails(estado('emp1', 'rechazado', { motivo: 'no' }));
    await assertFails(estado('admin1', 'rechazado'));
    await assertFails(estado('admin1', 'rechazado', { motivo: '  ' }));
    await assertFails(estado('emp2', 'cancelado'));
    await assertFails(anularPar('admin1', 'ped', ['familiaRenglones']));
    await assertSucceeds(estado('emp1', 'cancelado'));
    await assertFails(aprobar('admin1'));
    await assertFails(estado('emp1', 'pendiente'));
    await sembrar((db) => setDoc(doc(db, 'familiaRenglones/ped'), { ...pedido('emp1'), creadoEn: new Date() }));
    await assertSucceeds(estado('admin1', 'rechazado', { motivo: 'Ya estaba pago' }));
    await assertFails(aprobar('admin1'));
  });
});

describe('informativo y deuda', () => {
  const convertir = (uid, tipo, cambios) => updateDoc(doc(como(uid), 'familiaRenglones/i'), { tipo, cambios });
  test('lo pasa el administrador, ida y vuelta, y queda anotado', async () => {
    await par('emp1', 'i', sinCampo(fila('emp1', { tipo: 'informativo' }), 'cuentaId'), null);
    const uno = { a: 'deuda', ...firma('admin1') };
    await assertFails(convertir('emp1', 'deuda', { 1: { a: 'deuda', ...firma('emp1') } }));
    await assertFails(convertir('admin1', 'suyo', { 1: { ...uno, a: 'suyo' } }));
    await assertFails(convertir('admin1', 'deuda', {}));
    await assertFails(convertir('admin1', 'deuda', { 2: uno }));
    await assertFails(convertir('admin1', 'deuda', { 1: { a: 'deuda', ...firma('emp1') } }));
    await assertSucceeds(convertir('admin1', 'deuda', { 1: uno }));
    const antes = (await getDoc(doc(como('admin1'), 'familiaRenglones/i'))).data().cambios;
    await assertFails(convertir('admin1', 'informativo', { 1: { a: 'informativo', ...firma('admin1') } }));
    await assertSucceeds(convertir('admin1', 'informativo', { ...antes, 2: { a: 'informativo', ...firma('admin1') } }));
    await cargar('admin1', 'p');
    await assertFails(updateDoc(doc(como('admin1'), 'familiaRenglones/p'), { tipo: 'informativo', cambios: { 1: { a: 'informativo', ...firma('admin1') } } }));
  });
});

describe('alquiler a la cuenta corriente', () => {
  const cobro = (movimientoId, extra = {}) => ({ fecha: F, monto: 100, medio: 'Cuenta corriente', cuentaId: 'banco', movimientoId, cuentaCorriente: 'cor', ...extra });
  const pago = (cobros, contractId = 'c1') => ({ contractId, periodo: '2026-12', estado: cobros.length ? 'Pagado' : 'Pendiente', pagado: cobros.reduce((s, c) => s + c.monto, 0), cobros });
  const REPARTO = [{ titular: 'cc:cor', monto: -100 }, { titular: 'prop:ana', monto: 90 }, { titular: 'honorarios', monto: 10 }];
  const alquiler = (uid, id, { f = {}, m = {}, c = 'c1', conPago = true, conFila = true } = {}) => par(uid, id,
    conFila ? sinCampo(fila(uid, { tipo: 'alquiler', contractId: c, periodo: '2026-12', ...f }), 'cuentaId') : null,
    mov(uid, id, { tipo: 'ingreso', monto: 0, valor: 100, reparto: REPARTO, origen: { tipo: 'cobro', id: c + '_2026-12' }, contractId: c, periodo: '2026-12', ...m }),
    (l, db) => { if (conPago) l.set(doc(db, `pagos/${c}_2026-12`), pago([cobro(id)], c)); });
  test('todo junto, y se deshace todo junto', async () => {
    await assertFails(alquiler('ex1', 'a'));
    await assertFails(alquiler('emp1', 'a', { conFila: false }));
    await assertSucceeds(alquiler('emp1', 'a'));
    await assertFails(anularPar('emp1', 'a'));
    await assertFails(anularPar('emp1', 'a', ['movimientos'], (l, db) => l.set(doc(db, 'pagos/c1_2026-12'), pago([]))));
    await assertSucceeds(anularPar('emp1', 'a', undefined, (l, db) => l.set(doc(db, 'pagos/c1_2026-12'), pago([]))));
    await assertSucceeds(alquiler('admin1', 'b'));
  });
  test('ni de otro inquilino, ni por otro importe, ni sin descontarlo de la cuenta corriente', async () => {
    const malos = [
      { c: 'c2' }, { f: { monto: 50 } }, { f: { periodo: '2026-11' } }, { m: { valor: 50 } }, { m: { monto: 100 } },
      { m: { reparto: REPARTO.slice(1) } }, { m: { reparto: [{ titular: 'cc:cor', monto: -100 }] } }, { m: { reparto: [{ titular: 'cc:cor', monto: -90 }, ...REPARTO.slice(1)] } },
      { m: { reparto: [{ titular: 'cc:cor', monto: -100 }, { titular: 'prop:ana', monto: 200 }] } }, { m: { reparto: [{ titular: 'cc:cor', monto: -100 }, { titular: 'cc:otra', monto: 100 }] } },
      { m: { cuentaId: 'grande', soloAdmin: true } },
    ];
    for (const x of malos) for (const uid of ['emp1', 'admin1']) await assertFails(alquiler(uid, 'x', x));
    // un cobro común no puede traer su cuenta corriente
    await assertFails(alquiler('admin1', 'x', { m: { monto: 100, reparto: [{ titular: 'cc:cor', monto: 100 }] } }));
  });
});

describe('gasto de una propiedad pagado desde su banco', () => {
  const gasto = (uid, extra = {}) => ({ propertyId: 'p1', ownerId: 'ana', tipo: 'Luz', monto: 100, moneda: 'ARS', fecha: F, cuentaId: 'banco', movimientoId: 'g', aCargo: 'propietario', pagadoPor: 'cor', creadoPor: uid, ...extra });
  const R = [{ titular: 'cc:cor', monto: -100 }, { titular: 'prop:ana', monto: 100 }];
  const cargarGasto = (uid, { g = {}, f = {}, m = {}, sinFila, sin = [] } = {}) => par(uid, 'g', sinFila ? null : sinCampo(fila(uid, { tipo: 'suBancoNuestro', gastoId: 'gasto1', ...f }), 'cuentaId'),
    sinCampo(mov(uid, 'g', { monto: 0, valor: 100, reparto: R, origen: { tipo: 'gasto', id: 'gasto1' }, ...m }), ...sin), (l, db) => l.set(doc(db, 'serviciosPagados/gasto1'), sinCampo(gasto(uid, g), ...sin)));
  test('los tres juntos, al cargar y al anular', async () => {
    for (const mal of [{ sinFila: true }, { g: { pagadoPor: 'otra' } }, { g: { monto: 50 } }, { sin: ['pagadoPor'] }, { sin: ['valor'] }, { f: { gastoId: 'otro' } }, { m: { reparto: [R[0], { titular: 'honorarios', monto: 100 }] } }]) await assertFails(cargarGasto('emp1', mal));
    await assertSucceeds(cargarGasto('emp1'));
    const anular = (cuales) => { const db = como('emp1'); const l = writeBatch(db); cuales.forEach((r) => l.update(doc(db, r), { anulado: firma('emp1', { motivo: 'x' }) })); return l.commit(); };
    const TRES = ['serviciosPagados/gasto1', 'movimientos/g', 'familiaRenglones/g'];
    for (const falta of TRES) await assertFails(anular(TRES.filter((x) => x !== falta)));
    await assertSucceeds(anular(TRES));
  });
  test('un gasto común no puede decir que lo pagó otro', async () => {
    await assertFails(par('emp1', 'g', null, mov('emp1', 'g', { reparto: [{ titular: 'prop:ana', monto: 100 }], origen: { tipo: 'gasto', id: 'gasto1' } }), (l, db) => l.set(doc(db, 'serviciosPagados/gasto1'), gasto('emp1'))));
  });
});

describe('importación', () => {
  const imp = (uid, extra = {}) => ({ personaId: 'cor', moneda: 'ARS', archivo: 'x.xlsx', filas: [{ tipo: 'informativo', monto: 5 }, { tipo: 'favor', monto: 5 }], cambios: {}, creadoPor: uid, creadoEn: serverTimestamp(), ...extra });
  const ref = (uid) => doc(como(uid), 'familiaImportaciones/h');
  test('solo el administrador importa, convierte y deshace; la misma planilla no entra dos veces', async () => {
    await assertFails(setDoc(ref('emp1'), imp('emp1')));
    for (const mal of [{ personaId: 'due' }, { personaId: 'noexiste' }, { filas: [] }, { moneda: 'x' }, { cambios: { 1: {} } }, { extra: 1 }]) await assertFails(setDoc(ref('admin1'), imp('admin1', mal)));
    await assertSucceeds(setDoc(ref('admin1'), imp('admin1')));
    await assertFails(setDoc(ref('admin1'), imp('admin1')));
    await assertSucceeds(getDoc(ref('emp1')));
    await assertFails(getDoc(ref('ex1')));
    await assertFails(updateDoc(ref('admin1'), { filas: [] }));
    const cambio = (uid, fila_, a = 'gasto') => ({ cambios: { 1: { fila: fila_, a, ...firma(uid) } } });
    await assertFails(updateDoc(ref('emp1'), cambio('emp1', 0)));
    await assertFails(updateDoc(ref('admin1'), cambio('admin1', 1)));
    await assertFails(updateDoc(ref('admin1'), cambio('admin1', 7)));
    await assertFails(updateDoc(ref('admin1'), cambio('admin1', 0, 'transferencia')));
    await assertSucceeds(updateDoc(ref('admin1'), cambio('admin1', 0)));
    await assertFails(updateDoc(ref('emp1'), { anulado: firma('emp1') }));
    await assertSucceeds(updateDoc(ref('admin1'), { anulado: firma('admin1') }));
    await assertFails(updateDoc(ref('admin1'), { anulado: firma('admin1') }));
    await assertFails(deleteDoc(ref('admin1')));
  });
});
