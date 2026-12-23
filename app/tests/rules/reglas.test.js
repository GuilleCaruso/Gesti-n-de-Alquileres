// Pruebas de las reglas de seguridad (firestore.rules) contra el emulador de Firestore.
// Correr con: npm run test:rules
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, collection, getDocs, query, where, writeBatch, serverTimestamp } from 'firebase/firestore';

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
    await setDoc(doc(db, 'usuarios/admin1'), { nombre: 'Guillermo', rol: 'admin', activo: true });
    await setDoc(doc(db, 'usuarios/emp1'), { nombre: 'Empleado 1', rol: 'empleado', activo: true });
    await setDoc(doc(db, 'usuarios/baja1'), { nombre: 'Ex empleado', rol: 'empleado', activo: false });
    await setDoc(doc(db, 'cuentas/chica'), cta('Caja chica', 'efectivo', false));
    await setDoc(doc(db, 'cuentas/grande'), cta('Caja grande', 'efectivo', true));
    await setDoc(doc(db, 'cuentas/bancouno'), cta('Banco Uno', 'banco', false));
    await setDoc(doc(db, 'cuentas/dolares'), cta('Dólares', 'banco', false, 'USD'));
    await setDoc(doc(db, 'movimientos/m-grande'), { ...mov('admin1', 'grande', 'ingreso', true), monto: 1000 });
    await setDoc(doc(db, 'movimientos/m-bancouno'), { ...mov('emp1', 'bancouno', 'ingreso', false), monto: 500 });
    await setDoc(doc(db, 'contratos/c1'), { numero: '0154' });
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();
const mov = (uid, cuentaId, tipo, soloAdmin, origen = 'cobro') => ({
  cuentaId, moneda: 'ARS', tipo, monto: 100, soloAdmin, creadoPor: uid, fecha: '2026-12-05', creadoEn: serverTimestamp(),
  reparto: [{ titular: 'sinAsignar', monto: 100 }], origen: { tipo: origen, id: 'x' },
});
const marca = (uid, motivo = 'error') => ({ por: uid, en: serverTimestamp(), motivo });
const cta = (nombre, tipo, soloAdmin, moneda = 'ARS') => ({ nombre, tipo, moneda, efectivo: tipo === 'efectivo', soloAdmin, activa: true });

describe('acceso general', () => {
  test('sin iniciar sesión no se lee nada', async () => {
    await assertFails(getDoc(doc(anonimo(), 'contratos/c1')));
  });
  test('un empleado activo lee y carga personas', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'personas/p1'), { nombre: 'Juan' }));
    await assertSucceeds(getDoc(doc(como('emp1'), 'personas/p1')));
  });
  test('un usuario dado de baja no lee nada', async () => {
    await assertFails(getDoc(doc(como('baja1'), 'contratos/c1')));
  });
  test('alguien logueado pero sin perfil en usuarios no lee nada', async () => {
    await assertFails(getDoc(doc(como('desconocido'), 'contratos/c1')));
  });
  test('el empleado no borra contratos', async () => {
    await assertFails(deleteDoc(doc(como('emp1'), 'contratos/c1')));
  });
  test('el administrador borra un contrato cargado por error', async () => {
    await assertSucceeds(deleteDoc(doc(como('admin1'), 'contratos/c1')));
  });
  test('nadie borra cobros, ni siquiera el administrador', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'pagos/p1'), { contractId: 'c1', pagado: 100 }));
    await assertFails(deleteDoc(doc(como('admin1'), 'pagos/p1')));
  });
  test('el empleado no borra personas ni propiedades', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'personas/x1'), { nombre: 'X' }));
    await assertFails(deleteDoc(doc(como('emp1'), 'personas/x1')));
  });
});

describe('usuarios y roles', () => {
  test('un empleado no puede ascenderse a administrador', async () => {
    await assertFails(updateDoc(doc(como('emp1'), 'usuarios/emp1'), { rol: 'admin' }));
  });
  // decisión 8.1 de Guillermo (docs/caru.md): el equipo lee los perfiles; modificarlos sigue siendo del administrador
  test('un empleado ve los perfiles del equipo, sin poder modificarlos', async () => {
    await assertSucceeds(getDoc(doc(como('emp1'), 'usuarios/admin1')));
    await assertFails(updateDoc(doc(como('emp1'), 'usuarios/admin1'), { activo: false }));
  });
  test('la primera vez, el administrador inicial crea su propio perfil', async () => {
    await assertSucceeds(setDoc(doc(como('XbYkLAgjmKQQJB6kOuUnzTqxdnP2'), 'usuarios/XbYkLAgjmKQQJB6kOuUnzTqxdnP2'), { nombre: 'Guillermo', rol: 'admin', activo: true }));
  });
  test('en el proyecto de pruebas, el administrador inicial también crea su perfil', async () => {
    await assertSucceeds(setDoc(doc(como('Gu6P2gWnzSNIHBT1GMiMxa1x8zX2'), 'usuarios/Gu6P2gWnzSNIHBT1GMiMxa1x8zX2'), { nombre: 'Guillermo', rol: 'admin', activo: true }));
  });
  test('cualquier otro usuario nuevo NO puede darse acceso solo', async () => {
    await assertFails(setDoc(doc(como('nuevo1'), 'usuarios/nuevo1'), { nombre: 'Intruso', rol: 'admin', activo: true }));
    await assertFails(setDoc(doc(como('nuevo1'), 'usuarios/nuevo1'), { nombre: 'Intruso', rol: 'empleado', activo: true }));
  });
  test('el administrador lista todos los usuarios', async () => {
    await assertSucceeds(getDocs(collection(como('admin1'), 'usuarios')));
  });
  test('el administrador da acceso a un usuario nuevo', async () => {
    await assertSucceeds(setDoc(doc(como('admin1'), 'usuarios/nuevo2'), { nombre: 'Laura', email: 'l@x.com', rol: 'empleado', activo: true }));
  });
  test('el administrador cambia roles y da de baja', async () => {
    await assertSucceeds(updateDoc(doc(como('admin1'), 'usuarios/emp1'), { activo: false }));
  });
});

describe('caja y bancos', () => {
  test('el empleado ve la caja chica y los bancos', async () => {
    await assertSucceeds(getDoc(doc(como('emp1'), 'cuentas/chica')));
    await assertSucceeds(getDoc(doc(como('emp1'), 'cuentas/bancouno')));
  });
  test('el empleado NO ve la caja grande', async () => {
    await assertFails(getDoc(doc(como('emp1'), 'cuentas/grande')));
  });
  test('el empleado NO ve movimientos de la caja grande, ni pidiendo el documento directo', async () => {
    await assertFails(getDoc(doc(como('emp1'), 'movimientos/m-grande')));
  });
  test('el empleado lista movimientos solo filtrando los que puede ver', async () => {
    const db = como('emp1');
    await assertSucceeds(getDocs(query(collection(db, 'movimientos'), where('soloAdmin', '==', false))));
    await assertFails(getDocs(collection(db, 'movimientos')));
  });
  test('el empleado cobra en efectivo (ingreso a caja chica)', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'movimientos/n1'), mov('emp1', 'chica', 'ingreso', false)));
  });
  test('el empleado NO paga en efectivo (egreso de caja chica)', async () => {
    await assertFails(setDoc(doc(como('emp1'), 'movimientos/n2'), mov('emp1', 'chica', 'egreso', false)));
  });
  test('el empleado paga por transferencia (egreso de Banco Uno)', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'movimientos/n3'), mov('emp1', 'bancouno', 'egreso', false)));
  });
  test('el empleado NO registra nada en la caja grande', async () => {
    await assertFails(setDoc(doc(como('emp1'), 'movimientos/n4'), mov('emp1', 'grande', 'ingreso', true)));
  });
  test('no se puede disfrazar un movimiento de caja grande como visible', async () => {
    await assertFails(setDoc(doc(como('admin1'), 'movimientos/n5'), mov('admin1', 'grande', 'ingreso', false)));
  });
  test('nadie carga un movimiento a nombre de otro', async () => {
    await assertFails(setDoc(doc(como('emp1'), 'movimientos/n6'), mov('admin1', 'bancouno', 'ingreso', false)));
  });
  test('el administrador paga desde la caja grande', async () => {
    await assertSucceeds(setDoc(doc(como('admin1'), 'movimientos/n7'), mov('admin1', 'grande', 'egreso', true, 'liquidacion')));
  });
  test('los movimientos no se borran: se anulan', async () => {
    await assertFails(deleteDoc(doc(como('admin1'), 'movimientos/m-bancouno')));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'movimientos/m-bancouno'), { anulado: marca('emp1') }));
  });
  test('el empleado no puede mover un movimiento a la caja grande', async () => {
    await assertFails(updateDoc(doc(como('emp1'), 'movimientos/m-bancouno'), { cuentaId: 'grande', soloAdmin: true }));
  });
});

describe('cuentas: validación', () => {
  const nueva = () => cta('Nueva', 'billetera', false);
  const crear = (uid, data) => setDoc(doc(como(uid), 'cuentas/nueva'), data);
  test('el administrador crea y edita una cuenta válida', async () => {
    await assertSucceeds(crear('admin1', nueva()));
    await assertSucceeds(updateDoc(doc(como('admin1'), 'cuentas/nueva'), { activa: false }));
  });
  test('el empleado no crea ni edita cuentas', async () => {
    await assertFails(crear('emp1', nueva()));
    await assertFails(updateDoc(doc(como('emp1'), 'cuentas/bancouno'), { nombre: 'Otro' }));
  });
  test('tipo inválido', async () => {
    await assertFails(crear('admin1', { ...nueva(), tipo: 'cripto' }));
  });
  test('moneda inválida', async () => {
    await assertFails(crear('admin1', { ...nueva(), moneda: 'EUR' }));
  });
  test('efectivo, soloAdmin y activa tienen que ser sí o no', async () => {
    for (const campo of ['efectivo', 'soloAdmin', 'activa']) {
      await assertFails(crear('admin1', { ...nueva(), [campo]: 'no' }));
      const sinCampo = nueva();
      delete sinCampo[campo];
      await assertFails(crear('admin1', sinCampo));
    }
  });
  test('efectivo tiene que coincidir con el tipo', async () => {
    await assertFails(crear('admin1', { ...nueva(), efectivo: true }));
    await assertFails(crear('admin1', { ...nueva(), tipo: 'efectivo', efectivo: false }));
  });
  test('una edición no puede dejar la cuenta inválida', async () => {
    await assertFails(updateDoc(doc(como('admin1'), 'cuentas/bancouno'), { moneda: 'EUR' }));
  });
  test('las cuentas no se borran: se desactivan', async () => {
    await assertFails(deleteDoc(doc(como('admin1'), 'cuentas/bancouno')));
  });
  test('el empleado lista cuentas solo filtrando las que puede ver', async () => {
    const db = como('emp1');
    await assertSucceeds(getDocs(query(collection(db, 'cuentas'), where('soloAdmin', '==', false))));
    await assertFails(getDocs(collection(db, 'cuentas')));
  });
});

describe('movimientos: validación', () => {
  const crear = (uid, data, id = 'v1') => setDoc(doc(como(uid), 'movimientos/' + id), data);
  const base = () => mov('admin1', 'bancouno', 'ingreso', false);
  const sin = (campo) => { const m = base(); delete m[campo]; return m; };
  test('la moneda tiene que ser la de la cuenta', async () => {
    await assertFails(crear('admin1', sin('moneda')));
    await assertFails(crear('admin1', { ...base(), moneda: 'USD' }));
    await assertFails(crear('admin1', { ...base(), cuentaId: 'dolares' }));
    await assertSucceeds(crear('admin1', { ...base(), cuentaId: 'dolares', moneda: 'USD' }));
  });
  test('el reparto es una lista no vacía', async () => {
    await assertFails(crear('admin1', sin('reparto')));
    await assertFails(crear('admin1', { ...base(), reparto: [] }));
    await assertFails(crear('admin1', { ...base(), reparto: 'sinAsignar' }));
  });
  test('el origen tiene que ser de la lista del diseño', async () => {
    await assertFails(crear('admin1', sin('origen')));
    await assertFails(crear('admin1', { ...base(), origen: { tipo: 'oficina' } }));
    const tipos = ['cobro', 'gasto', 'arreglo', 'liquidacion', 'retiroHonorarios', 'saldoInicial'];
    for (const t of tipos) await assertSucceeds(crear('admin1', mov('admin1', 'bancouno', 'ingreso', false, t), 'o-' + t));
    // una transferencia va de a pares
    const db = como('admin1');
    const lote = writeBatch(db);
    [['bancouno', 'egreso'], ['chica', 'ingreso']].forEach(([c, tipo]) => lote.set(doc(db, 'movimientos/o-' + tipo), { ...mov('admin1', c, tipo, false, 'transferencia'), transferenciaId: 'o' }));
    await assertSucceeds(lote.commit());
  });
  test('el empleado no crea saldo inicial, retiro de honorarios ni pagos de liquidación', async () => {
    for (const t of ['saldoInicial', 'retiroHonorarios', 'liquidacion']) {
      await assertFails(crear('emp1', mov('emp1', 'bancouno', 'ingreso', false, t)));
      await assertFails(crear('emp1', mov('emp1', 'bancouno', 'egreso', false, t)));
    }
    await assertSucceeds(crear('emp1', mov('emp1', 'bancouno', 'egreso', false, 'gasto')));
  });
  test('un movimiento no nace anulado', async () => {
    await assertFails(crear('admin1', { ...base(), anulado: { por: 'admin1' } }));
  });
});

describe('movimientos: solo se pueden anular', () => {
  const anulado = marca('admin1');
  const en = (uid, id) => doc(como(uid), 'movimientos/' + id);
  const sembrar = (id, data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'movimientos/' + id), data));
  test('el administrador agrega anulado', async () => {
    await assertSucceeds(updateDoc(en('admin1', 'm-grande'), { anulado }));
  });
  test('no se cambia ningún otro campo, ni junto con anulado', async () => {
    await assertFails(updateDoc(en('admin1', 'm-bancouno'), { monto: 1 }));
    await assertFails(updateDoc(en('admin1', 'm-bancouno'), { anulado, monto: 1 }));
    await assertFails(updateDoc(en('admin1', 'm-bancouno'), { actualizadoPor: 'admin1' }));
  });
  test('anulado se agrega una sola vez: no se cambia ni se saca', async () => {
    await assertSucceeds(updateDoc(en('admin1', 'm-bancouno'), { anulado }));
    await assertFails(updateDoc(en('admin1', 'm-bancouno'), { anulado: { ...anulado, motivo: 'otro' } }));
    await assertFails(updateDoc(en('admin1', 'm-bancouno'), { anulado: deleteField() }));
  });
  test('anulado no se puede cargar en falso', async () => {
    await assertFails(updateDoc(en('admin1', 'm-bancouno'), { anulado: false }));
  });
  test('el empleado no anula saldo inicial, retiro de honorarios ni pagos de liquidación', async () => {
    for (const t of ['saldoInicial', 'retiroHonorarios', 'liquidacion']) {
      await sembrar('s-' + t, mov('emp1', 'bancouno', 'ingreso', false, t));
      await assertFails(updateDoc(en('emp1', 's-' + t), { anulado: marca('emp1') }));
    }
  });
  test('el empleado no anula egresos en efectivo ni movimientos de la caja grande', async () => {
    await sembrar('e-chica', mov('emp1', 'chica', 'egreso', false, 'gasto'));
    await assertFails(updateDoc(en('emp1', 'e-chica'), { anulado: marca('emp1') }));
    await assertFails(updateDoc(en('emp1', 'm-grande'), { anulado: marca('emp1') }));
  });
});

describe('transferencias y retiro de honorarios', () => {
  // las dos mitades en un solo lote, como las escribe la app
  const lado = (uid, cuentaId, tipo, id) => ({ ...mov(uid, cuentaId, tipo, cuentaId === 'grande', 'transferencia'), transferenciaId: id });
  const transferir = (uid, origen, destino, id = 't') => {
    const db = como(uid);
    const lote = writeBatch(db);
    lote.set(doc(db, 'movimientos/' + id + '-egreso'), lado(uid, origen, 'egreso', id));
    lote.set(doc(db, 'movimientos/' + id + '-ingreso'), lado(uid, destino, 'ingreso', id));
    return lote.commit();
  };
  const anularPar = (uid, id = 't') => {
    const db = como(uid);
    const lote = writeBatch(db);
    ['-egreso', '-ingreso'].forEach((x) => lote.update(doc(db, 'movimientos/' + id + x), { anulado: marca(uid, 'Transferencia anulada') }));
    return lote.commit();
  };
  const guardado = async (id) => {
    let datos;
    await env.withSecurityRulesDisabled(async (ctx) => { datos = (await getDoc(doc(ctx.firestore(), 'movimientos/' + id))).data(); });
    return datos;
  };
  const nadaEscrito = async () => { expect(await guardado('t-egreso')).toBeUndefined(); expect(await guardado('t-ingreso')).toBeUndefined(); };

  test('el empleado transfiere desde un banco a la caja chica o a otro banco', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'cuentas/billetera'), cta('Billetera', 'billetera', false)));
    await assertSucceeds(transferir('emp1', 'bancouno', 'chica', 'a'));
    await assertSucceeds(transferir('emp1', 'bancouno', 'billetera', 'b'));
  });
  test('el empleado NO transfiere desde efectivo: no se escribe ninguna mitad', async () => {
    await assertFails(transferir('emp1', 'chica', 'bancouno'));
    await nadaEscrito();
  });
  test('el empleado NO transfiere hacia ni desde la caja grande', async () => {
    await assertFails(transferir('emp1', 'bancouno', 'grande'));
    await assertFails(transferir('emp1', 'grande', 'bancouno'));
    await nadaEscrito();
  });
  test('el administrador transfiere desde efectivo y hacia la caja grande', async () => {
    await assertSucceeds(transferir('admin1', 'chica', 'grande'));
  });
  test('el retiro de honorarios es solo del administrador, también desde un banco', async () => {
    const retiro = (uid) => ({ ...mov(uid, 'bancouno', 'egreso', false, 'retiroHonorarios'), reparto: [{ titular: 'honorarios', monto: 100 }] });
    await assertFails(setDoc(doc(como('emp1'), 'movimientos/r1'), retiro('emp1')));
    await assertSucceeds(setDoc(doc(como('admin1'), 'movimientos/r2'), retiro('admin1')));
    await assertFails(updateDoc(doc(como('emp1'), 'movimientos/r2'), { anulado: marca('emp1') }));
    await assertSucceeds(updateDoc(doc(como('admin1'), 'movimientos/r2'), { anulado: marca('admin1') }));
  });
  test('el empleado anula las dos mitades de su transferencia', async () => {
    await transferir('emp1', 'bancouno', 'chica');
    await assertSucceeds(anularPar('emp1'));
  });
  test('el empleado no anula una transferencia que salió de efectivo: no se anula ninguna mitad', async () => {
    await transferir('admin1', 'chica', 'bancouno');
    await assertFails(anularPar('emp1'));
    expect((await guardado('t-ingreso')).anulado).toBeUndefined();
  });
  test('el empleado no anula una transferencia con una mitad en la caja grande', async () => {
    await transferir('admin1', 'bancouno', 'grande');
    await assertFails(anularPar('emp1'));
    expect((await guardado('t-egreso')).anulado).toBeUndefined();
  });
});

describe('cobros, gastos y arreglos nunca en cuentas solo del administrador', () => {
  test('ni siquiera el administrador carga esos movimientos en la caja grande', async () => {
    for (const t of ['cobro', 'gasto', 'arreglo']) {
      await assertFails(setDoc(doc(como('admin1'), 'movimientos/sa-' + t), mov('admin1', 'grande', t === 'cobro' ? 'ingreso' : 'egreso', true, t)));
      await assertSucceeds(setDoc(doc(como('admin1'), 'movimientos/ok-' + t), mov('admin1', 'chica', t === 'cobro' ? 'ingreso' : 'egreso', false, t)));
    }
  });
  test('la caja grande sigue recibiendo transferencias y pagando liquidaciones y retiros', async () => {
    const db = como('admin1');
    const lote = writeBatch(db);
    [['grande', 'egreso'], ['chica', 'ingreso']].forEach(([c, tipo]) => lote.set(doc(db, 'movimientos/g-' + tipo), { ...mov('admin1', c, tipo, c === 'grande', 'transferencia'), transferenciaId: 'g' }));
    await assertSucceeds(lote.commit());
    for (const t of ['liquidacion', 'retiroHonorarios', 'saldoInicial']) {
      await assertSucceeds(setDoc(doc(como('admin1'), 'movimientos/g-' + t), mov('admin1', 'grande', 'egreso', true, t)));
    }
  });
  test('un gasto no se carga desde la caja grande', async () => {
    await assertFails(setDoc(doc(como('admin1'), 'serviciosPagados/sa'), {
      propertyId: 'pr1', ownerId: 'ana', contractId: null, tipo: 'Luz', detalle: '', monto: 100, moneda: 'ARS', fecha: '2026-12-04',
      cuentaId: 'grande', movimientoId: 'x', aCargo: 'propietario', obs: '', creadoPor: 'admin1',
    }));
  });
});

// el movimiento de un gasto o un arreglo, con los datos de su documento
const movDe = (uid, tipo, id, cuentaId, monto, extra = {}) => ({
  ...mov(uid, cuentaId || 'bancouno', 'egreso', cuentaId === 'grande', tipo), moneda: cuentaId === 'dolares' ? 'USD' : 'ARS', monto, reparto: [{ titular: 'sinAsignar', monto }], origen: { tipo, id }, ...extra,
});
const sembrarCon = (ruta, data, tipo) => env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, ruta), data);
  if (data.movimientoId) await setDoc(doc(db, 'movimientos/' + data.movimientoId), movDe('emp1', tipo, ruta.split('/')[1], data.cuentaId, 100));
});
// anula el documento y su movimiento en un lote
const anularCon = async (uid, ruta, cambios = { anulado: marca(uid) }) => {
  let movimientoId;
  await env.withSecurityRulesDisabled(async (ctx) => { movimientoId = (await getDoc(doc(ctx.firestore(), ruta))).data().movimientoId; });
  const db = como(uid);
  const lote = writeBatch(db);
  lote.update(doc(db, ruta), cambios);
  lote.update(doc(db, 'movimientos/' + movimientoId), { anulado: marca(uid) });
  return lote.commit();
};

// anula el pago de un arreglo como la app: suelta lo del pago, lo anota en el historial y anula el movimiento, en un lote
const anularPagoCon = async (uid, ruta, { cambios = {}, movimiento = { anulado: marca(uid) } } = {}) => {
  let antes;
  await env.withSecurityRulesDisabled(async (ctx) => { antes = (await getDoc(doc(ctx.firestore(), ruta))).data(); });
  const db = como(uid);
  const lote = writeBatch(db);
  lote.update(doc(db, ruta), {
    movimientoId: deleteField(), cuentaId: deleteField(), fechaPago: deleteField(), periodoCargo: deleteField(),
    historial: [...(antes.historial || []), { etapa: 'Pago anulado', fecha: '2026-12-05', por: uid }], tuvoPago: true, ...cambios,
  });
  if (movimiento) lote.update(doc(db, 'movimientos/' + antes.movimientoId), movimiento);
  return lote.commit();
};

describe('gastos de propiedades (serviciosPagados)', () => {
  const gasto = (uid, cuentaId = 'bancouno', extra = {}) => ({
    propertyId: 'pr1', ownerId: 'ana', contractId: null, tipo: 'Luz', detalle: '', monto: 100, moneda: 'ARS', fecha: '2026-12-04',
    cuentaId, movimientoId: 'mg', aCargo: 'propietario', obs: '', creadoPor: uid, ...extra,
  });
  const en = (uid, id = 'g1') => doc(como(uid), 'serviciosPagados/' + id);
  const crear = (uid, data, id = 'g1') => {
    const db = como(uid);
    const lote = writeBatch(db);
    const movimientoId = data.movimientoId === 'mg' ? 'mg-' + id : data.movimientoId;
    lote.set(doc(db, 'serviciosPagados/' + id), { ...data, movimientoId });
    lote.set(doc(db, 'movimientos/' + (movimientoId || 'mx')), movDe(uid, 'gasto', id, data.cuentaId, data.monto));
    return lote.commit();
  };
  const sembrar = (id, data) => sembrarCon('serviciosPagados/' + id, { ...data, movimientoId: 'mg-' + id }, 'gasto');
  const anular = (uid, id = 'g1', cambios) => anularCon(uid, 'serviciosPagados/' + id, cambios);
  const guardado = async (ruta) => {
    let datos;
    await env.withSecurityRulesDisabled(async (ctx) => { datos = (await getDoc(doc(ctx.firestore(), ruta))).data(); });
    return datos;
  };
  // el gasto y su movimiento en un solo lote, como los escribe la app
  const loteGasto = (uid, cuentaId) => {
    const db = como(uid);
    const lote = writeBatch(db);
    lote.set(doc(db, 'serviciosPagados/gl'), gasto(uid, cuentaId));
    lote.set(doc(db, 'movimientos/mg'), movDe(uid, 'gasto', 'gl', cuentaId, 100));
    return lote.commit();
  };
  const anularLote = (uid) => {
    const db = como(uid);
    const lote = writeBatch(db);
    lote.update(doc(db, 'serviciosPagados/gl'), { anulado: marca(uid) });
    lote.update(doc(db, 'movimientos/mg'), { anulado: marca(uid) });
    return lote.commit();
  };

  test('un usuario activo carga y lee gastos; uno dado de baja o sin sesión, no', async () => {
    await assertSucceeds(crear('emp1', gasto('emp1')));
    await assertSucceeds(getDoc(en('emp1')));
    await assertSucceeds(getDocs(collection(como('emp1'), 'serviciosPagados')));
    await assertFails(crear('baja1', gasto('baja1'), 'g2'));
    await assertFails(getDoc(en('baja1')));
    await assertFails(setDoc(doc(anonimo(), 'serviciosPagados/g3'), gasto('x')));
  });
  test('el monto es un número mayor que cero', async () => {
    for (const monto of [0, -5, '100', null]) await assertFails(crear('admin1', gasto('admin1', 'bancouno', { monto })));
  });
  test('la moneda es válida y es la de la cuenta', async () => {
    await assertFails(crear('admin1', gasto('admin1', 'bancouno', { moneda: 'EUR' })));
    await assertFails(crear('admin1', gasto('admin1', 'bancouno', { moneda: 'USD' })));
    await assertFails(crear('admin1', gasto('admin1', 'no-existe')));
    await assertSucceeds(crear('admin1', gasto('admin1', 'dolares', { moneda: 'USD' })));
  });
  test('solo a cargo del propietario', async () => {
    await assertFails(crear('admin1', gasto('admin1', 'bancouno', { aCargo: 'inquilino' })));
    const sin = gasto('admin1');
    delete sin.aCargo;
    await assertFails(crear('admin1', sin));
  });
  const delInquilino = (extra = {}) => gasto('admin1', 'bancouno', { aCargo: 'inquilino', contractId: 'c1', periodoCargo: '2026-12', ...extra });
  test('a cargo del inquilino: con contrato y mes del cargo', async () => {
    await assertSucceeds(crear('admin1', delInquilino()));
    for (const extra of [{ contractId: null }, { periodoCargo: null }, { periodoCargo: '2026-13' }, { periodoCargo: 'diciembre' }]) {
      await assertFails(crear('admin1', delInquilino(extra), 'g2'));
    }
    const sinMes = delInquilino();
    delete sinMes.periodoCargo;
    await assertFails(crear('admin1', sinMes, 'g3'));
    await assertFails(crear('admin1', gasto('admin1', 'bancouno', { periodoCargo: '2026-12' }), 'g4'));
    await assertFails(crear('admin1', gasto('admin1', 'bancouno', { aCargo: 'inmobiliaria' }), 'g5'));
  });
  test('un cargo no se anula si ese mes ya tiene cobros', async () => {
    await sembrar('g1', delInquilino());
    const pago = (data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'pagos/c1_2026-12'), data));
    await pago({ contractId: 'c1', pagado: 100, cobros: [{ monto: 100 }] });
    await assertFails(anular('admin1'));
    await assertFails(anular('emp1'));
    await pago({ contractId: 'c1', estado: 'Pendiente', pagado: 0, cobros: [] });
    await assertSucceeds(anular('emp1'));
  });
  test('un cargo sin ningún pago del mes se anula', async () => {
    await sembrar('g1', delInquilino());
    await assertSucceeds(anular('emp1'));
  });
  test('tipo de la lista, y la cuenta y el movimiento indicados', async () => {
    await assertFails(crear('admin1', gasto('admin1', 'bancouno', { tipo: 'Oficina' })));
    await assertFails(crear('admin1', gasto('admin1', 'bancouno', { movimientoId: null })));
  });
  test('no nace anulado ni a nombre de otro', async () => {
    await assertFails(crear('admin1', gasto('admin1', 'bancouno', { anulado: marca('admin1') })));
    await assertFails(crear('emp1', gasto('admin1')));
  });
  test('el empleado paga gastos desde la caja chica, nunca desde la caja grande (regla 15)', async () => {
    await assertSucceeds(crear('emp1', gasto('emp1', 'chica')));
    await assertFails(crear('emp1', gasto('emp1', 'grande'), 'g2'));
    await assertSucceeds(crear('admin1', gasto('admin1', 'chica'), 'a1'));
  });
  test('la única modificación es agregar anulado, una sola vez', async () => {
    await sembrar('g1', gasto('emp1'));
    await assertFails(updateDoc(en('admin1'), { monto: 1 }));
    await assertFails(anular('admin1', 'g1', { anulado: marca('admin1'), monto: 1 }));
    await assertFails(updateDoc(en('admin1'), { actualizadoPor: 'admin1' }));
    await assertFails(anular('admin1', 'g1', { anulado: true }));
    await assertFails(setDoc(en('admin1'), gasto('admin1', 'bancouno', { monto: 5 })));
    await assertSucceeds(anular('emp1'));
    await assertFails(updateDoc(en('admin1'), { anulado: marca('admin1', 'otro') }));
    await assertFails(updateDoc(en('admin1'), { anulado: deleteField() }));
  });
  test('el empleado no anula gastos en efectivo que cargó otro ni los de la caja grande', async () => {
    // el movimiento sembrado es de emp1: se le cambia el autor para el de otra persona
    await sembrar('g-chica', gasto('admin1', 'chica'));
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'movimientos/mg-g-chica'), { creadoPor: 'admin1' }));
    await sembrar('g-grande', gasto('admin1', 'grande'));
    for (const id of ['g-chica', 'g-grande']) {
      await assertFails(anular('emp1', id));
      await assertSucceeds(anular('admin1', id));
    }
  });
  test('los gastos no se borran, ni siquiera por el administrador', async () => {
    await sembrar('g1', gasto('emp1'));
    await assertFails(deleteDoc(en('admin1')));
    await assertFails(deleteDoc(en('emp1')));
  });
  test('gasto y movimiento en un lote: el empleado los carga y los anula juntos', async () => {
    await assertSucceeds(loteGasto('emp1', 'bancouno'));
    await assertSucceeds(anularLote('emp1'));
  });
  test('desde la caja chica el empleado escribe las dos cosas y las anula juntas', async () => {
    await assertSucceeds(loteGasto('emp1', 'chica'));
    await assertSucceeds(anularLote('emp1'));
  });
  test('desde la caja grande el empleado no escribe ninguna de las dos cosas', async () => {
    await assertFails(loteGasto('emp1', 'grande'));
    expect(await guardado('serviciosPagados/gl')).toBeUndefined();
    expect(await guardado('movimientos/mg')).toBeUndefined();
  });
  // por fuera de la app: de la caja chica no sale plata suelta, solo junto con su gasto o su arreglo
  const suelto = (tipo, id, docId = 'suelto') => setDoc(doc(como('emp1'), 'movimientos/' + docId), movDe('emp1', tipo, id, 'chica', 100));
  test('el empleado no saca de la caja chica un egreso sin su gasto o arreglo en el mismo lote', async () => {
    await assertFails(suelto('gasto', 'no-existe'));
    await assertFails(suelto('arreglo', 'no-existe'));
    await sembrar('g1', gasto('admin1', 'chica'));
    // reusando un gasto viejo, aunque apunte a este movimiento
    await assertFails(suelto('gasto', 'g1'));
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'serviciosPagados/g1'), { movimientoId: 'otro' }));
    await assertFails(suelto('gasto', 'g1', 'otro'));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'arreglos/a-viejo'), { etapa: 'Arreglado', movimientoId: 'ya' }));
    await assertFails(suelto('arreglo', 'a-viejo', 'ya'));
  });
  test('el empleado no anula desde la caja chica un egreso cuyo gasto no queda anulado', async () => {
    await sembrar('g1', gasto('emp1', 'chica'));
    await assertFails(updateDoc(doc(como('emp1'), 'movimientos/mg-g1'), { anulado: marca('emp1') }));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'movimientos/huerfano'), movDe('emp1', 'gasto', 'no-existe', 'chica', 100)));
    await assertFails(updateDoc(doc(como('emp1'), 'movimientos/huerfano'), { anulado: marca('emp1') }));
  });
  // que un arreglo pueda soltar su movimiento no afloja los gastos
  test('un gasto no suelta su movimiento, ni anulándolo', async () => {
    await sembrar('g1', gasto('emp1', 'chica'));
    for (const uid of ['emp1', 'admin1']) await assertFails(anularPagoCon(uid, 'serviciosPagados/g1'));
  });
});

describe('arreglos', () => {
  const nuevo = (uid, extra = {}) => ({
    propertyId: 'pr1', ownerId: 'ana', contractId: null, descripcion: 'Pérdida en el baño', especialista: '', urgente: false, etapa: 'Pendiente',
    costo: null, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: '2026-12-01', obs: '', historial: [], creadoPor: uid, ...extra,
  });
  // arreglado, falta pagarle al técnico
  const aPagar = (uid, extra = {}) => nuevo(uid, { etapa: 'Arreglado', fechaArreglado: '2026-12-04', ...extra });
  // lo que escribe el pago
  const pago = (cuentaId = 'bancouno', extra = {}) => ({
    fechaPago: '2026-12-04', costo: 100, moneda: 'ARS', especialista: 'Plomero de prueba', cuentaId, movimientoId: 'ma', pagaQuien: 'propietario', ...extra,
  });
  const pagado = (uid, cuentaId, extra) => ({ ...aPagar(uid), ...pago(cuentaId, extra) });
  const delInq = { pagaQuien: 'inquilino', contractId: 'c1', periodoCargo: '2026-12' };
  const en = (uid, id = 'a1') => doc(como(uid), 'arreglos/' + id);
  const sembrar = (id, data) => sembrarCon('arreglos/' + id, data.movimientoId ? { ...data, movimientoId: 'ma-' + id } : data, 'arreglo');
  // el pago al técnico y su egreso, en un lote
  const pagar = (uid, cambios, id = 'a1') => {
    const db = como(uid);
    const lote = writeBatch(db);
    const movimientoId = cambios.movimientoId === 'ma' ? 'ma-' + id : cambios.movimientoId;
    lote.update(doc(db, 'arreglos/' + id), { ...cambios, movimientoId });
    lote.set(doc(db, 'movimientos/' + (movimientoId || 'mx')), movDe(uid, 'arreglo', id, cambios.cuentaId, cambios.costo));
    return lote.commit();
  };
  const anular = (uid, id = 'a1', opciones) => anularPagoCon(uid, 'arreglos/' + id, opciones);
  const sinReglas = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));

  test('un usuario activo carga, lee y cambia un arreglo; uno dado de baja o sin sesión, no', async () => {
    await assertSucceeds(setDoc(en('emp1'), nuevo('emp1')));
    await assertSucceeds(updateDoc(en('emp1'), { etapa: 'En curso', costo: 50 }));
    await assertSucceeds(getDocs(collection(como('emp1'), 'arreglos')));
    await assertFails(setDoc(en('baja1', 'a2'), nuevo('baja1')));
    await assertFails(getDoc(en('baja1')));
    await assertFails(setDoc(doc(anonimo(), 'arreglos/a3'), nuevo('x')));
  });
  test('nace sin plata, con descripción y quién paga', async () => {
    const malos = [{ etapa: 'Arreglado' }, { etapa: 'Pagado' }, { descripcion: '' }, { pagaQuien: 'oficina' }, { periodoCargo: '2026-12' }, { movimientoId: 'x' }, { cuentaId: 'bancouno' }, { fechaPago: '2026-12-04' }, { tuvoPago: true }, { anulado: marca('admin1') }];
    for (const extra of malos) await assertFails(setDoc(en('admin1'), nuevo('admin1', extra)));
    await assertFails(setDoc(en('emp1'), nuevo('admin1')));
  });
  test('sin pagar se cambia libremente entre las tres etapas; Arreglado exige la fecha, y ninguna admite datos del pago', async () => {
    await sembrar('a1', nuevo('emp1'));
    for (const fechaArreglado of [null, '', 5, '04/12/2026']) await assertFails(updateDoc(en('admin1'), { etapa: 'Arreglado', fechaArreglado }));
    await assertFails(updateDoc(en('admin1'), { etapa: 'Arreglado' }));
    // sin especialista ni costo
    await assertSucceeds(updateDoc(en('emp1'), { etapa: 'Arreglado', fechaArreglado: '2026-12-04' }));
    await assertSucceeds(updateDoc(en('emp1'), { costo: 80, especialista: 'x', fechaArreglado: '2026-12-03' }));
    const delPago = [{ movimientoId: 'x' }, { cuentaId: 'bancouno' }, { fechaPago: '2026-12-04' }, { periodoCargo: '2026-12' }, { tuvoPago: true }, { anulado: marca('admin1') }];
    for (const extra of delPago) await assertFails(updateDoc(en('admin1'), extra));
    await assertSucceeds(updateDoc(en('emp1'), { etapa: 'En curso', fechaArreglado: deleteField() }));
    for (const extra of delPago) await assertFails(updateDoc(en('admin1'), extra));
  });
  test('se paga con todos los datos, y solo uno ya arreglado', async () => {
    await sembrar('a1', aPagar('emp1'));
    for (const extra of [{ costo: 0 }, { costo: '100' }, { especialista: '' }, { moneda: 'USD' }, { movimientoId: null }, { fechaArreglado: null }, { fechaPago: null }, { fechaPago: '4/12/2026' }, { etapa: 'En curso' },
      { periodoCargo: '2026-12' }, { pagaQuien: 'inquilino' }, { ...delInq, periodoCargo: '2026-13' }]) {
      await assertFails(pagar('admin1', pago('bancouno', extra)));
    }
    const { fechaPago, ...sinFecha } = pago();
    await assertFails(pagar('admin1', sinFecha));
    await assertSucceeds(pagar('emp1', pago()));
    await sembrar('a2', aPagar('emp1'));
    await assertSucceeds(pagar('emp1', pago('bancouno', delInq), 'a2'));
    // en un solo paso desde Pendiente o En curso, no
    for (const etapa of ['Pendiente', 'En curso']) {
      await sembrar('a3', nuevo('emp1', { etapa }));
      await assertFails(pagar('admin1', { ...pago(), etapa: 'Arreglado', fechaArreglado: '2026-12-04' }, 'a3'));
    }
  });
  test('no se paga sin su egreso, ni dos veces', async () => {
    await sembrar('a1', aPagar('emp1'));
    for (const uid of ['emp1', 'admin1']) await assertFails(updateDoc(en(uid), pago()));
    await assertSucceeds(pagar('emp1', pago()));
    await assertFails(pagar('admin1', pago('bancouno', { movimientoId: 'otro' })));
  });
  test('nunca desde la caja grande; el empleado sí desde la caja chica (regla 15)', async () => {
    await sembrar('a1', aPagar('emp1'));
    await assertFails(pagar('admin1', pago('grande')));
    await assertFails(pagar('emp1', pago('grande')));
    await assertSucceeds(pagar('emp1', pago('chica')));
  });
  test('pagado no se modifica ni se borra: solo se anula el pago, y se puede volver a pagar', async () => {
    await sembrar('a1', pagado('emp1'));
    for (const cambio of [{ costo: 5 }, { etapa: 'En curso' }, { fechaPago: '2026-12-03' }, { fechaArreglado: '2026-12-03' }, { historial: [] }, { anulado: marca('admin1') }]) await assertFails(updateDoc(en('admin1'), cambio));
    await assertFails(deleteDoc(en('admin1')));
    // junto con la anulación tampoco se cambia otra cosa, ni queda algo del pago, ni se toca el historial de antes
    const de = (por) => ({ etapa: 'Pago anulado', fecha: '2026-12-05', por });
    for (const cambios of [{ costo: 5 }, { descripcion: 'otra' }, { etapa: 'En curso' }, { fechaArreglado: '2026-12-03' }, { cuentaId: 'bancouno' }, { fechaPago: '2026-12-04' }, { movimientoId: 'otro' }, { anulado: marca('admin1') },
      { tuvoPago: deleteField() }, { tuvoPago: false }, { historial: [] }, { historial: [de('emp1')] }, { historial: [de('admin1'), de('admin1')] }]) {
      await assertFails(anular('admin1', 'a1', { cambios }));
    }
    await assertFails(anular('admin1', 'a1', { movimiento: { anulado: true } }));
    await assertSucceeds(anular('emp1'));
    const queda = (await getDoc(en('emp1'))).data();
    expect(queda).toMatchObject({ etapa: 'Arreglado', fechaArreglado: '2026-12-04', costo: 100, especialista: 'Plomero de prueba', tuvoPago: true });
    expect(['movimientoId', 'cuentaId', 'fechaPago', 'periodoCargo'].filter((k) => k in queda)).toEqual([]);
    await assertSucceeds(pagar('emp1', pago('bancouno', { movimientoId: 'segundo' })));
  });
  test('no se suelta el movimiento sin anularlo, ni se anula el movimiento sin soltarlo', async () => {
    for (const [id, cuentaId] of [['a1', 'bancouno'], ['a2', 'chica']]) {
      await sembrar(id, pagado('emp1', cuentaId));
      for (const uid of ['emp1', 'admin1']) {
        await assertFails(anular(uid, id, { movimiento: null }));
        await assertFails(updateDoc(doc(como(uid), 'movimientos/ma-' + id), { anulado: marca(uid) }));
      }
    }
  });
  test('uno viejo (sin fechaPago ni historial) también se anula; uno ya anulado de antes no se toca', async () => {
    const { fechaPago, historial, ...viejo } = pagado('emp1');
    await sembrar('a1', viejo);
    await assertSucceeds(anular('admin1'));
    await sembrar('a2', { ...viejo, anulado: { por: 'admin1', en: new Date() } });
    await sinReglas((db) => updateDoc(doc(db, 'movimientos/ma-a2'), { anulado: { por: 'admin1', en: new Date() } }));
    await assertFails(anular('admin1', 'a2', { movimiento: null }));
    await assertFails(anular('admin1', 'a2', { cambios: { anulado: deleteField() }, movimiento: null }));
    await assertFails(updateDoc(en('admin1', 'a2'), { anulado: deleteField() }));
  });
  test('el empleado anula el pago que hizo hoy desde la caja chica; el de otra persona o de otro día, no', async () => {
    await sembrar('a1', pagado('emp1', 'chica'));
    await assertSucceeds(anular('emp1'));
    const ayer = new Date(Date.now() - 48 * 3600 * 1000);
    for (const [id, cambio] of [['a2', { creadoPor: 'admin1' }], ['a3', { creadoEn: ayer }]]) {
      await sembrar(id, pagado('emp1', 'chica'));
      await sinReglas((db) => updateDoc(doc(db, 'movimientos/ma-' + id), cambio));
      await assertFails(anular('emp1', id));
      await assertSucceeds(anular('admin1', id));
    }
  });
  test('de la caja chica, el empleado no anula un egreso que su arreglo no tenía al empezar el lote', async () => {
    await sembrar('a1', aPagar('emp1'));
    await sinReglas((db) => setDoc(doc(db, 'movimientos/viejo'), movDe('emp1', 'arreglo', 'a1', 'chica', 100)));
    await assertFails(updateDoc(doc(como('emp1'), 'movimientos/viejo'), { anulado: marca('emp1') }));
    const db = como('emp1');
    const lote = writeBatch(db);
    lote.update(doc(db, 'arreglos/a1'), { costo: 5 });
    lote.update(doc(db, 'movimientos/viejo'), { anulado: marca('emp1') });
    await assertFails(lote.commit());
  });
  test('a cargo del inquilino no se anula si ese mes ya tiene cobros', async () => {
    await sembrar('a1', pagado('emp1', 'chica', delInq));
    const mes = (data) => sinReglas((db) => setDoc(doc(db, 'pagos/c1_2026-12'), data));
    await mes({ contractId: 'c1', pagado: 100, cobros: [{ monto: 100 }] });
    await assertFails(anular('admin1'));
    await assertFails(anular('emp1'));
    await mes({ contractId: 'c1', estado: 'Pendiente', pagado: 0, cobros: [] });
    await assertSucceeds(anular('emp1'));
  });
  test('con un pago anulado no se borra, y la marca no se saca editando ni pagando de nuevo', async () => {
    await sembrar('a1', pagado('emp1'));
    await assertSucceeds(anular('emp1'));
    for (const uid of ['emp1', 'admin1']) {
      await assertFails(deleteDoc(en(uid)));
      for (const tuvoPago of [deleteField(), false, null]) {
        await assertFails(updateDoc(en(uid), { tuvoPago }));
        await assertFails(updateDoc(en(uid), { etapa: 'En curso', tuvoPago }));
        await assertFails(pagar(uid, pago('bancouno', { movimientoId: 'otro', tuvoPago })));
      }
    }
    // pisarlo entero sin la marca tampoco
    await assertFails(setDoc(en('admin1'), aPagar('emp1')));
    // editarlo, sí; y sigue sin poder borrarse, también en curso
    await assertSucceeds(updateDoc(en('emp1'), { costo: 90 }));
    await assertSucceeds(updateDoc(en('emp1'), { etapa: 'En curso', fechaArreglado: deleteField() }));
    await assertFails(deleteDoc(en('admin1')));
    await assertSucceeds(updateDoc(en('emp1'), { etapa: 'Arreglado', fechaArreglado: '2026-12-04' }));
    await assertSucceeds(pagar('emp1', pago('bancouno', { movimientoId: 'segundo' })));
    expect((await getDoc(en('emp1'))).data().tuvoPago).toBe(true);
    await assertSucceeds(anular('emp1'));
    await assertFails(deleteDoc(en('admin1')));
  });
  test('el administrador anula uno que tuvo un pago: solo agrega `anulado`, con motivo y firma', async () => {
    await sembrar('a1', aPagar('emp1', { tuvoPago: true }));
    await assertFails(updateDoc(en('emp1'), { anulado: marca('emp1') }));
    const { motivo, ...sinMotivo } = marca('admin1');
    for (const anulado of [sinMotivo, marca('admin1', ''), marca('admin1', '  '), marca('admin1', 5), marca('emp1'), { ...marca('admin1'), en: new Date(0) }, { ...marca('admin1'), otro: 1 }, true]) {
      await assertFails(updateDoc(en('admin1'), { anulado }));
    }
    await assertFails(updateDoc(en('admin1'), { anulado: marca('admin1'), costo: 5 }));
    await assertFails(updateDoc(en('admin1'), { anulado: marca('admin1'), tuvoPago: deleteField() }));
    await assertSucceeds(updateDoc(en('admin1'), { anulado: marca('admin1') }));
    // pagado no, aunque ya haya tenido otro pago; en curso, sí
    await sembrar('a2', { ...pagado('emp1'), tuvoPago: true });
    await assertFails(updateDoc(en('admin1', 'a2'), { anulado: marca('admin1') }));
    await sembrar('a3', nuevo('emp1', { etapa: 'En curso', tuvoPago: true }));
    await assertSucceeds(updateDoc(en('admin1', 'a3'), { anulado: marca('admin1') }));
  });
  test('uno anulado no cambia más: ni se edita, ni se paga, ni se borra, ni pierde `anulado`', async () => {
    const { movimientoId, cuentaId, ...sinMovimiento } = pagado('emp1');
    for (const [id, data] of [['a1', aPagar('emp1', { tuvoPago: true })], ['a2', aPagar('emp1')], ['a3', nuevo('emp1', { etapa: 'En curso', tuvoPago: true })], ['a4', sinMovimiento]]) {
      await sinReglas((db) => setDoc(doc(db, 'arreglos/' + id), { ...data, anulado: { por: 'admin1', en: new Date(), motivo: 'x' } }));
      for (const uid of ['emp1', 'admin1']) {
        for (const cambio of [{ costo: 5 }, { etapa: 'Pendiente' }, { etapa: 'En curso', anulado: deleteField() }, { anulado: deleteField() }, { anulado: marca(uid, 'otro') }, { tuvoPago: deleteField() }, { obs: 'x' }]) {
          await assertFails(updateDoc(en(uid, id), cambio));
        }
        await assertFails(pagar(uid, pago(), id));
        await assertFails(pagar(uid, { ...pago(), anulado: deleteField() }, id));
        await assertFails(deleteDoc(en(uid, id)));
        await assertFails(setDoc(en(uid, id), aPagar('emp1')));
      }
    }
  });
  test('solo el administrador borra, y solo lo que no movió plata; puede recuperarlo', async () => {
    await sembrar('a1', nuevo('emp1'));
    await sembrar('a2', pagado('emp1'));
    await sembrar('a3', aPagar('emp1'));
    await assertFails(deleteDoc(en('emp1')));
    await assertFails(deleteDoc(en('emp1', 'a3')));
    await assertFails(deleteDoc(en('admin1', 'a2')));
    for (const [id, data] of [['a1', nuevo('emp1')], ['a3', aPagar('emp1')]]) {
      await assertSucceeds(deleteDoc(en('admin1', id)));
      await assertSucceeds(setDoc(en('admin1', id), data));
    }
  });
});

describe('liquidaciones', () => {
  const liq = (uid, numero = 1, extra = {}) => ({
    ownerId: 'ana', numero, fecha: '2026-12-05', creadaPor: uid, movimientos: ['m1'], totales: { ARS: { neto: 100 }, USD: { neto: 0 } }, pagos: [], estado: 'Emitida', ...extra,
  });
  const en = (uid, id = '1') => doc(como(uid), 'liquidaciones/' + id);
  const sembrar = (id, data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'liquidaciones/' + id), data));

  test('un usuario activo emite y lee; uno dado de baja o sin sesión, no', async () => {
    await assertSucceeds(setDoc(en('emp1'), liq('emp1')));
    await assertSucceeds(getDocs(collection(como('emp1'), 'liquidaciones')));
    await assertSucceeds(setDoc(en('admin1', '2'), liq('admin1', 2)));
    await assertFails(setDoc(en('baja1', '3'), liq('baja1', 3)));
    await assertFails(getDoc(en('baja1')));
    await assertFails(setDoc(doc(anonimo(), 'liquidaciones/4'), liq('x', 4)));
  });
  test('nace emitida, sin pagos ni anulación, a nombre de quien la emite', async () => {
    const malas = [{ estado: 'Pagada' }, { pagos: [{ monto: 1 }] }, { anulada: { motivo: 'x' } }, { creadaPor: 'otro' }, { movimientos: 'm1' }, { totales: 5 }, { ownerId: null }, { fecha: null }];
    for (const extra of malas) await assertFails(setDoc(en('emp1'), liq('emp1', 1, extra)));
  });
  test('el id del documento es el número, un entero mayor que cero', async () => {
    await assertFails(setDoc(en('emp1', 'otra'), liq('emp1', 1)));
    await assertFails(setDoc(en('emp1', '2'), liq('emp1', 1)));
    await assertFails(setDoc(en('emp1', '0'), liq('emp1', 0)));
    await assertFails(setDoc(en('emp1', '1'), liq('emp1', '1')));
    await assertFails(setDoc(en('emp1', '1.5'), liq('emp1', 1.5)));
  });
  test('un número usado no se pisa: ni el empleado ni el administrador', async () => {
    await sembrar('1', liq('emp1'));
    await assertFails(setDoc(en('emp1'), liq('emp1', 1, { movimientos: ['m2'] })));
    await assertFails(setDoc(en('admin1'), liq('admin1', 1, { ownerId: 'beto', movimientos: ['m2'] })));
  });
  test('el empleado no cambia nada; el administrador solo pagos, estado y anulada', async () => {
    await sembrar('1', liq('emp1'));
    await assertFails(updateDoc(en('emp1'), { estado: 'Pagada' }));
    await assertFails(updateDoc(en('emp1'), { pagos: [{ monto: 100 }] }));
    await assertFails(updateDoc(en('emp1'), { anulada: { motivo: 'x' } }));
    await assertFails(updateDoc(en('admin1'), { totales: {} }));
    await assertFails(updateDoc(en('admin1'), { estado: 'Anulada', movimientos: [] }));
    // desde la Etapa 9 el pago entra junto con su movimiento, en el mismo lote
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'cuentas/banco'), { nombre: 'Banco', tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true }));
    const db = como('admin1');
    const lote = writeBatch(db);
    lote.set(doc(db, 'movimientos/p1'), { cuentaId: 'banco', moneda: 'ARS', tipo: 'egreso', monto: 100, fecha: '2026-12-05', soloAdmin: false, creadoPor: 'admin1', creadoEn: serverTimestamp(),
      reparto: [{ titular: 'prop:ana', monto: 100 }], origen: { tipo: 'liquidacion', id: '1', detalle: 'x' } });
    lote.update(doc(db, 'liquidaciones/1'), { pagos: [{ cuentaId: 'banco', moneda: 'ARS', monto: 100, movimientoId: 'p1' }], estado: 'Pagada', actualizadoPor: 'admin1', actualizadoEn: '2026-12-05' });
    await assertSucceeds(lote.commit());
  });
  test('no se borran, ni siquiera por el administrador', async () => {
    await sembrar('1', liq('emp1'));
    await assertFails(deleteDoc(en('admin1')));
    await assertFails(deleteDoc(en('emp1')));
  });
});

describe('liquidaciones: pagos y anulación', () => {
  const liq = (extra = {}) => ({ ownerId: 'ana', numero: 1, fecha: '2026-12-05', creadaPor: 'emp1', movimientos: ['m1'], totales: { ARS: { neto: 100 }, USD: { neto: 0 } }, pagos: [], estado: 'Emitida', ...extra });
  const linea = (movimientoId, monto = 40) => ({ fecha: '2026-12-06', cuentaId: 'banco', moneda: 'ARS', monto, movimientoId, por: 'admin1' });
  const mov = (monto = 40, extra = {}) => ({ cuentaId: 'banco', moneda: 'ARS', tipo: 'egreso', monto, fecha: '2026-12-06', soloAdmin: false, creadoPor: 'admin1', creadoEn: serverTimestamp(),
    reparto: [{ titular: 'prop:ana', monto }], origen: { tipo: 'liquidacion', id: '1', detalle: 'x' }, ...extra });
  const sembrar = (data, movs = {}) => env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'cuentas/banco'), { nombre: 'Banco', tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true });
    await setDoc(doc(db, 'liquidaciones/1'), data);
    for (const [id, m] of Object.entries(movs)) await setDoc(doc(db, 'movimientos/' + id), m);
  });
  const lote = (uid, cambios, movs = {}, anular = []) => {
    const db = como(uid);
    const b = writeBatch(db);
    Object.entries(movs).forEach(([id, m]) => b.set(doc(db, 'movimientos/' + id), m));
    anular.forEach((id) => b.update(doc(db, 'movimientos/' + id), { anulado: marca(uid, 'x') }));
    b.update(doc(db, 'liquidaciones/1'), cambios);
    return b.commit();
  };
  const parcial = (...lineas) => ({ pagos: lineas, estado: 'Pagada parcial' });

  test('el administrador paga: cada línea con su egreso en el mismo lote, también varias', async () => {
    await sembrar(liq());
    await assertSucceeds(lote('admin1', parcial(linea('p1')), { p1: mov() }));
    await assertSucceeds(lote('admin1', { pagos: [linea('p1'), linea('p2', 10), linea('p3', 20), linea('p4', 5), linea('p5', 25)], estado: 'Pagada' },
      { p2: mov(10), p3: mov(20), p4: mov(5), p5: mov(25) }));
  });
  test('el empleado no paga ni deshace ni anula', async () => {
    await sembrar(liq());
    await assertFails(lote('emp1', parcial(linea('p1')), { p1: mov() }));
    await assertFails(updateDoc(doc(como('emp1'), 'liquidaciones/1'), { estado: 'Anulada', anulada: { motivo: 'x' } }));
  });
  test('un pago sin su movimiento, o con uno que no coincide, no entra', async () => {
    await sembrar(liq(), { viejo: mov() });
    await assertFails(lote('admin1', parcial(linea('p1'))));
    await assertFails(lote('admin1', parcial(linea('viejo'))));
    const malos = [mov(41), mov(40, { tipo: 'ingreso' }), mov(40, { origen: { tipo: 'gasto', id: '1' } }), mov(40, { origen: { tipo: 'liquidacion', id: '2' } }), mov(40, { reparto: [{ titular: 'prop:beto', monto: 40 }] }), mov(40, { cuentaId: 'otra' })];
    for (const m of malos) await assertFails(lote('admin1', parcial(linea('p1')), { p1: m }));
    await assertFails(lote('admin1', parcial(linea('p1'), linea('p2')), { p1: mov() }));
    await assertFails(lote('admin1', { pagos: [linea('p1')], estado: 'Emitida' }, { p1: mov() }));
    await assertFails(lote('admin1', { pagos: [linea('p1')], estado: 'Otra' }, { p1: mov() }));
  });
  test('no se pisan los pagos ya guardados', async () => {
    await sembrar(liq(parcial(linea('p1'))), { p1: mov() });
    await assertFails(lote('admin1', parcial(linea('p2')), { p2: mov() }));
    await assertFails(lote('admin1', parcial(linea('p1', 1), linea('p2')), { p2: mov() }));
  });
  test('deshacer saca solo el último y exige que su movimiento quede anulado', async () => {
    await sembrar(liq(parcial(linea('p1'), linea('p2'))), { p1: mov(), p2: mov() });
    await assertFails(lote('admin1', parcial(linea('p1'))));
    await assertFails(lote('admin1', parcial(linea('p2')), {}, ['p1']));
    await assertFails(lote('admin1', { pagos: [], estado: 'Emitida' }, {}, ['p1', 'p2']));
    await assertSucceeds(lote('admin1', parcial(linea('p1')), {}, ['p2']));
    await assertSucceeds(lote('admin1', { pagos: [], estado: 'Emitida' }, {}, ['p1']));
  });
  test('se anula solo sin pagos, una sola vez, y después no se toca', async () => {
    await sembrar(liq(parcial(linea('p1'))), { p1: mov() });
    const anular = { estado: 'Anulada', anulada: marca('admin1', 'x') };
    await assertFails(lote('admin1', anular));
    await assertFails(lote('admin1', { ...anular, pagos: [] }, {}, ['p1']));
    await sembrar(liq());
    await assertFails(lote('admin1', { estado: 'Anulada' }));
    await assertFails(lote('admin1', { estado: 'Anulada', anulada: 'x' }));
    await assertSucceeds(lote('admin1', anular));
    await assertFails(lote('admin1', { anulada: { motivo: 'otro' } }));
    await assertFails(lote('admin1', parcial(linea('p9')), { p9: mov() }));
  });
});

describe('A1 · pagos: los cobros no se pierden ni se inventan', () => {
  const ID = 'c1_2026-12';
  const cobro = (movimientoId, monto = 100, extra = {}) => ({ fecha: '2026-12-05', monto, medio: 'Efectivo', ...(movimientoId ? { cuentaId: 'chica', movimientoId } : {}), ...extra });
  const pago = (cobros, extra = {}) => ({ contractId: 'c1', periodo: '2026-12', estado: cobros.length ? 'Parcial' : 'Pendiente', pagado: cobros.reduce((s, x) => s + x.monto, 0), cobros, ...extra });
  const movCobro = (uid, monto = 100, extra = {}) => ({ ...mov(uid, 'chica', 'ingreso', false), monto, reparto: [{ titular: 'sinAsignar', monto }], origen: { tipo: 'cobro', id: ID }, fecha: '2026-12-05', creadoEn: serverTimestamp(), ...extra });
  const anulado = (uid) => ({ por: uid, en: serverTimestamp(), motivo: 'Cobro revertido a pendiente' });
  const sinReglas = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
  const arranque = (fechaArranque = '2026-12-01') => sinReglas((db) => setDoc(doc(db, 'config/caja'), { fechaArranque }));
  const sembrarPago = (cobros) => sinReglas(async (db) => {
    await setDoc(doc(db, 'pagos/' + ID), pago(cobros));
    for (const x of cobros.filter((c) => c.movimientoId)) await setDoc(doc(db, 'movimientos/' + x.movimientoId), movCobro('emp1', x.monto));
  });
  // el pago y sus movimientos en un solo lote, como los escribe la app
  const lote = (uid, datos, { nuevos = {}, anular = [], id = ID } = {}) => {
    const db = como(uid);
    const b = writeBatch(db);
    b.set(doc(db, 'pagos/' + id), datos, { merge: true });
    Object.entries(nuevos).forEach(([m, d]) => b.set(doc(db, 'movimientos/' + m), d));
    anular.forEach((m) => b.update(doc(db, 'movimientos/' + m), { anulado: anulado(uid) }));
    return b.commit();
  };
  const ids = (n, desde = 0) => Array.from({ length: n }, (_, i) => 'm' + (desde + i));
  const movs = (uid, lista) => Object.fromEntries(lista.map((m) => [m, movCobro(uid)]));

  test('el empleado y el administrador cobran: el primer cobro y uno parcial más, cada uno con su movimiento', async () => {
    await arranque();
    await assertSucceeds(lote('emp1', pago([cobro('m0')]), { nuevos: movs('emp1', ['m0']) }));
    await assertSucceeds(lote('admin1', pago([cobro('m0'), cobro('m1')]), { nuevos: movs('admin1', ['m1']) }));
  });
  test('sin movimiento: sin caja configurada, cualquiera; con ella, solo el administrador y antes de la fecha de arranque', async () => {
    await assertSucceeds(lote('emp1', pago([cobro(null)])));
    await sinReglas((db) => setDoc(doc(db, 'config/caja'), { otro: 1 }));
    await assertFails(lote('emp1', pago([cobro(null), cobro(null)])));
    await assertSucceeds(lote('admin1', pago([cobro(null), cobro(null)])));
    await arranque();
    await assertFails(lote('emp1', pago([cobro(null), cobro(null), cobro(null, 999999)])));
    await assertFails(lote('admin1', pago([cobro(null), cobro(null), cobro(null)])));
    const viejo = cobro(null, 100, { fecha: '2026-11-30' });
    await assertFails(lote('emp1', pago([cobro(null), cobro(null), viejo])));
    await assertSucceeds(lote('admin1', pago([cobro(null), cobro(null), viejo])));
  });
  test('con caja, el empleado no abre un mes con un cobro sin movimiento; con movimiento sí, también con fecha anterior', async () => {
    await arranque();
    await assertFails(lote('emp1', pago([cobro(null, 100, { fecha: '2020-01-01' })])));
    await assertSucceeds(lote('emp1', pago([cobro('m0', 100, { fecha: '2020-01-01' })]), { nuevos: movs('emp1', ['m0']) }));
  });
  test('12 cobros anteriores a la caja: el administrador los carga en dos tandas', async () => {
    await arranque();
    const viejos = Array.from({ length: 12 }, () => cobro(null, 100, { fecha: '2026-11-30' }));
    await assertSucceeds(lote('admin1', pago(viejos.slice(0, 6))));
    await assertSucceeds(lote('admin1', pago(viejos)));
  });
  test('un mes nuevo tampoco se marca cobrado sin movimiento, ni con la fecha vacía o rara', async () => {
    await arranque();
    for (const fecha of ['2026-12-05', '', '1-1-2020', null]) await assertFails(lote('emp1', pago([cobro(null, 100, { fecha })])));
  });
  test('el id del pago es contrato_mes', async () => {
    await assertFails(lote('emp1', pago([]), { id: 'otro' }));
    await assertFails(lote('emp1', pago([], { periodo: '2027-01' })));
    await assertSucceeds(lote('emp1', pago([])));
  });
  test('contrato y mes no cambian', async () => {
    await sembrarPago([]);
    await assertFails(updateDoc(doc(como('admin1'), 'pagos/' + ID), { contractId: 'c2' }));
    await assertFails(updateDoc(doc(como('emp1'), 'pagos/' + ID), { periodo: '2027-01' }));
  });
  test('el movimiento del cobro tiene que nacer en el lote y coincidir', async () => {
    await arranque();
    await assertFails(lote('emp1', pago([cobro('m0')])));
    const malos = [movCobro('emp1', 1), movCobro('emp1', 100, { origen: { tipo: 'cobro', id: 'c9_2026-12' } }), movCobro('emp1', 100, { origen: { tipo: 'gasto', id: ID } }),
      movCobro('emp1', 100, { cuentaId: 'bancouno' }), movCobro('emp1', 100, { tipo: 'egreso', cuentaId: 'chica' })];
    for (const m of malos) await assertFails(lote('admin1', pago([cobro('m0')]), { nuevos: { m0: m } }));
    await sinReglas((db) => setDoc(doc(db, 'movimientos/viejo'), movCobro('emp1', 100, { creadoEn: new Date('2026-01-01') })));
    await assertFails(lote('emp1', pago([cobro('viejo')])));
  });
  test('dos cobros no comparten un movimiento', async () => {
    await arranque();
    await assertFails(lote('emp1', pago([cobro('m0'), cobro('m0')]), { nuevos: movs('emp1', ['m0']) }));
  });
  test('la historia no se pisa: ni se borra ni se cambia un cobro sin anular su movimiento', async () => {
    await arranque();
    await sembrarPago([cobro('m0'), cobro('m1')]);
    await assertFails(setDoc(doc(como('emp1'), 'pagos/' + ID), pago([])));
    await assertFails(lote('admin1', pago([])));
    await assertFails(lote('admin1', pago([cobro('m0')])));
    await assertFails(lote('admin1', pago([cobro('m0', 1), cobro('m1')])));
    await assertFails(lote('admin1', pago([cobro('m1')]), { anular: ['m0'] }));
    await assertFails(lote('admin1', pago([]), { anular: ['m0'] }));
    await assertFails(updateDoc(doc(como('admin1'), 'pagos/' + ID), { cobros: deleteField() }));
  });
  test('deshacer el último y revertir todo anulando sus movimientos', async () => {
    await arranque();
    await sembrarPago([cobro('m0'), cobro('m1')]);
    await assertSucceeds(lote('emp1', pago([cobro('m0')]), { anular: ['m1'] }));
    await assertSucceeds(lote('emp1', pago([]), { anular: ['m0'] }));
  });
  test('quitar cobro sin movimiento: con caja solo el administrador; sin caja los dos; con movimiento inexistente cualquiera', async () => {
    // sin caja configurada: tanto el empleado como el administrador pueden quitarlo
    await sembrarPago([cobro(null), cobro(null)]);
    await assertSucceeds(lote('emp1', pago([cobro(null)])));
    await assertSucceeds(lote('admin1', pago([])));
    // con caja configurada (incluso sin fechaArranque): solo el administrador
    await sinReglas((db) => setDoc(doc(db, 'config/caja'), { otro: 1 }));
    await sembrarPago([cobro(null), cobro(null)]);
    await assertFails(lote('emp1', pago([cobro(null)])));
    await assertSucceeds(lote('admin1', pago([cobro(null)])));
    await arranque();
    await assertFails(lote('emp1', pago([])));
    await assertSucceeds(lote('admin1', pago([])));
    // mezcla de cobro sin movimiento y con movimiento: con caja el empleado no quita el sin movimiento
    await sembrarPago([cobro(null), cobro('m1')]);
    await assertFails(lote('emp1', pago([]), { anular: ['m1'] }));
    await assertSucceeds(lote('admin1', pago([]), { anular: ['m1'] }));
    // un cobro cuyo movimiento no existe sigue pudiéndose quitar también por el empleado, incluso con caja
    await sinReglas((db) => setDoc(doc(db, 'pagos/' + ID), pago([cobro('fantasma')])));
    await assertSucceeds(lote('emp1', pago([])));
  });
  test('hasta 6 cobros por escritura y 12 en el mes', async () => {
    await arranque();
    const l = (n) => ids(n).map((m) => cobro(m));
    await assertFails(lote('emp1', pago(l(7)), { nuevos: movs('emp1', ids(7)) }));
    await sembrarPago(l(12));
    await assertFails(lote('emp1', pago(l(13)), { nuevos: movs('emp1', ['m12']) }));
    await assertFails(lote('emp1', pago(l(5)), { anular: ids(7, 5) }));
  });
  test('un mes con 12 cobros se revierte y se restaura en dos tandas, como empleado y como administrador', async () => {
    await arranque();
    for (const uid of ['emp1', 'admin1']) {
      await env.clearFirestore();
      await sinReglas(async (db) => {
        await setDoc(doc(db, 'usuarios/' + uid), { rol: uid === 'admin1' ? 'admin' : 'empleado', activo: true });
        await setDoc(doc(db, 'cuentas/chica'), cta('Caja chica', 'efectivo', false));
        await setDoc(doc(db, 'config/caja'), { fechaArranque: '2026-12-01' });
      });
      const a = ids(12).map((m) => cobro(m));
      await assertSucceeds(lote(uid, pago(a.slice(0, 6)), { nuevos: movs(uid, ids(6)) }));
      await assertSucceeds(lote(uid, pago(a), { nuevos: movs(uid, ids(6, 6)) }));
      await assertSucceeds(lote(uid, pago(a.slice(0, 6)), { anular: ids(6, 6) }));
      await assertSucceeds(lote(uid, pago([]), { anular: ids(6) }));
      const b = ids(12, 20).map((m) => cobro(m));
      await assertSucceeds(lote(uid, pago(b.slice(0, 6)), { nuevos: movs(uid, ids(6, 20)) }));
      await assertSucceeds(lote(uid, pago(b), { nuevos: movs(uid, ids(6, 26)) }));
    }
  });
});

describe('A2 · anulaciones firmadas, y el empleado solo lo suyo de hoy', () => {
  const sinReglas = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
  const sembrar = (ruta, data) => sinReglas((db) => setDoc(doc(db, ruta), data));
  const en = (uid, ruta) => doc(como(uid), ruta);
  const anular = (uid, ruta, valor = marca(uid)) => updateDoc(en(uid, ruta), { anulado: valor });
  const suyo = (extra = {}) => ({ ...mov('emp1', 'bancouno', 'ingreso', false, 'saldo'), origen: { tipo: 'cobro', id: 'sin-pago' }, ...extra });
  const hace2dias = () => new Date(Date.now() - 48 * 3600 * 1000);
  const falsas = (uid) => [true, { por: 'admin1x', en: serverTimestamp() }, { por: uid, en: '2020-01-01' }, { por: uid, en: new Date('2020-01-01') }, { por: uid }, { en: serverTimestamp() }];

  test('movimiento: ni a nombre de otro, ni con otra fecha, ni "true"', async () => {
    await sembrar('movimientos/a', suyo());
    for (const uid of ['emp1', 'admin1']) for (const v of falsas(uid)) await assertFails(anular(uid, 'movimientos/a', v));
    await assertFails(anular('emp1', 'movimientos/a', marca('admin1')));
    await assertSucceeds(anular('emp1', 'movimientos/a'));
  });
  test('gasto, arreglo y liquidación: la misma firma', async () => {
    await sembrarCon('serviciosPagados/g', { aCargo: 'propietario', cuentaId: 'bancouno', movimientoId: 'x-g', creadoPor: 'emp1' }, 'gasto');
    await sembrarCon('arreglos/a', { descripcion: 'x', etapa: 'Arreglado', fechaArreglado: '2026-12-04', cuentaId: 'bancouno', movimientoId: 'x-a', pagaQuien: 'propietario' }, 'arreglo');
    await sembrar('liquidaciones/1', { ownerId: 'ana', numero: 1, estado: 'Emitida', pagos: [] });
    for (const v of falsas('admin1')) {
      await assertFails(anularCon('admin1', 'serviciosPagados/g', { anulado: v }));
      await assertFails(anularPagoCon('admin1', 'arreglos/a', { movimiento: { anulado: v } }));
      await assertFails(updateDoc(en('admin1', 'liquidaciones/1'), { estado: 'Anulada', anulada: v }));
    }
    await assertSucceeds(anularCon('admin1', 'serviciosPagados/g'));
    await assertSucceeds(anularPagoCon('admin1', 'arreglos/a'));
  });
  test('el empleado no anula lo que cargó otro, ni firmando como él', async () => {
    await sembrar('movimientos/a', { ...suyo(), creadoPor: 'admin1' });
    await assertFails(anular('emp1', 'movimientos/a'));
    await assertFails(anular('emp1', 'movimientos/a', marca('admin1')));
    await assertSucceeds(anular('admin1', 'movimientos/a'));
  });
  test('el empleado no anula lo suyo de otro día, ni algo sin fecha de creación; el administrador sí', async () => {
    await sembrar('movimientos/viejo', suyo({ creadoEn: hace2dias() }));
    const sinFecha = suyo();
    delete sinFecha.creadoEn;
    await sembrar('movimientos/sin', sinFecha);
    for (const id of ['viejo', 'sin']) {
      await assertFails(anular('emp1', 'movimientos/' + id));
      await assertSucceeds(anular('admin1', 'movimientos/' + id));
    }
  });
  const pares = [
    ['cobro', 'pagos/c1_2026-12', { contractId: 'c1', periodo: '2026-12', pagado: 100, cobros: [{ fecha: '2026-12-05', monto: 100, movimientoId: 'x1' }] }, { cobros: [], estado: 'Pendiente', pagado: 0 }],
    ['gasto', 'serviciosPagados/g1', { aCargo: 'propietario', cuentaId: 'bancouno', movimientoId: 'x1', creadoPor: 'emp1' }, null],
    ['arreglo', 'arreglos/a1', { descripcion: 'x', etapa: 'Arreglado', fechaArreglado: '2026-12-04', cuentaId: 'bancouno', movimientoId: 'x1', pagaQuien: 'propietario' },
      { movimientoId: deleteField(), cuentaId: deleteField(), historial: [{ etapa: 'Pago anulado', fecha: '2026-12-05', por: 'emp1' }], tuvoPago: true }],
  ];
  for (const [tipo, ruta, origen, cambios] of pares) {
    test(`el movimiento de un ${tipo} se anula solo junto con su origen`, async () => {
      await sembrar(ruta, origen);
      await sembrar('movimientos/x1', suyo({ origen: { tipo, id: ruta.split('/')[1] } }));
      await assertFails(anular('emp1', 'movimientos/x1'));
      await assertFails(anular('admin1', 'movimientos/x1'));
      const db = como('emp1');
      const lote = writeBatch(db);
      lote.update(doc(db, ruta), cambios || { anulado: marca('emp1') });
      lote.update(doc(db, 'movimientos/x1'), { anulado: marca('emp1') });
      await assertSucceeds(lote.commit());
    });
  }
  test('un movimiento que ningún documento referencia se puede anular', async () => {
    await sembrar('serviciosPagados/g1', { movimientoId: 'otro' });
    await sembrar('movimientos/x1', suyo({ origen: { tipo: 'gasto', id: 'g1' } }));
    await assertSucceeds(anular('emp1', 'movimientos/x1'));
  });
});

describe('A3 · movimientos: montos y repartos que cierran, transferencias de a pares', () => {
  const sinReglas = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
  const partes = (...l) => l.map(([titular, monto]) => ({ titular, monto }));
  const suelto = (uid, origen, extra = {}) => ({ ...mov(uid, 'bancouno', origen === 'cobro' ? 'ingreso' : 'egreso', false, origen), ...extra });
  const crear = (uid, datos, id = 'z') => setDoc(doc(como(uid), 'movimientos/' + id), datos);
  const mitad = (tipo, extra = {}) => ({ ...mov('emp1', tipo === 'egreso' ? 'bancouno' : 'chica', tipo, false, 'transferencia'), transferenciaId: 't', ...extra });
  const par = (uid, sale, entra, [a, b] = ['t-egreso', 't-ingreso']) => {
    const db = como(uid);
    const lote = writeBatch(db);
    lote.set(doc(db, 'movimientos/' + a), { ...sale, creadoPor: uid });
    lote.set(doc(db, 'movimientos/' + b), { ...entra, creadoPor: uid });
    return lote.commit();
  };

  test('monto finito y razonable, en cualquier movimiento', async () => {
    for (const monto of [Infinity, 1e12, 0, -5, NaN]) await assertFails(crear('admin1', suelto('admin1', 'saldoInicial', { monto, reparto: partes(['sinAsignar', monto]) })));
  });
  test('cobro, gasto y arreglo: cada parte mayor que cero, con titular conocido, y suman el monto', async () => {
    for (const origen of ['cobro', 'gasto', 'arreglo']) {
      const malos = [partes(['cualquiera', 100]), partes(['prop:', 100]), partes(['prop:ana', 5]), partes(['prop:ana', 200], ['sinAsignar', -100]),
        partes(['prop:ana', 100], ['sinAsignar', 0]), partes(['prop:ana', 60], ['sinAsignar', 60]), [{ titular: 'prop:ana', monto: '100' }], []];
      for (const reparto of malos) await assertFails(crear('emp1', suelto('emp1', origen, { reparto }), origen + '-m'));
      await assertSucceeds(crear('emp1', suelto('emp1', origen, { reparto: partes(['prop:ana', 33.34], ['prop:beto', 66.66]) }), origen + '-ok'));
    }
  });
  test('gasto y arreglo: hasta 2 partes y nada a honorarios; el cobro, hasta 6', async () => {
    const tres = partes(['prop:a', 50], ['prop:b', 25], ['sinAsignar', 25]);
    const seis = partes(['prop:a', 50], ['honorarios', 10], ['prop:b', 10], ['prop:c', 10], ['prop:d', 10], ['sinAsignar', 10]);
    for (const origen of ['gasto', 'arreglo']) {
      await assertFails(crear('emp1', suelto('emp1', origen, { reparto: tres })));
      await assertFails(crear('emp1', suelto('emp1', origen, { reparto: partes(['honorarios', 100]) })));
    }
    await assertFails(crear('emp1', suelto('emp1', 'cobro', { reparto: [...seis.slice(0, 5), { titular: 'prop:e', monto: 5 }, { titular: 'sinAsignar', monto: 5 }] })));
    await assertSucceeds(crear('emp1', suelto('emp1', 'cobro', { reparto: seis })));
  });
  test('una mitad de transferencia sola no entra', async () => {
    await assertFails(crear('emp1', mitad('egreso'), 't-egreso'));
    await assertFails(crear('admin1', { ...mitad('egreso'), creadoPor: 'admin1' }, 'cualquiera'));
  });
  test('las dos mitades dicen lo mismo: no pasan saldo de un titular a otro', async () => {
    const todo = partes(['prop:ana', -100000], ['prop:beto', 100001]);
    const sale = mitad('egreso', { monto: 1, reparto: todo });
    const entra = mitad('ingreso', { monto: 1, reparto: todo });
    const malas = [{ monto: 2 }, { reparto: partes(['prop:beto', 1]) }, { tipo: 'egreso' }, { transferenciaId: 'u' }, { cuentaId: 'bancouno' }, { origen: { tipo: 'saldoInicial', id: 'x' } }];
    for (const cambio of malas) await assertFails(par('admin1', sale, { ...entra, ...cambio }));
    await assertFails(par('admin1', sale, entra, ['a', 'b']));
    await assertFails(par('admin1', sale, { ...entra, cuentaId: 'dolares', moneda: 'USD' }));
    await assertSucceeds(par('emp1', sale, entra));
  });
  test('no se completa más tarde con una mitad vieja', async () => {
    await sinReglas((db) => setDoc(doc(db, 'movimientos/t-egreso'), mitad('egreso', { creadoEn: new Date('2026-01-01') })));
    await assertFails(crear('emp1', mitad('ingreso'), 't-ingreso'));
  });
  test('se anulan las dos mitades juntas, nunca una', async () => {
    await par('emp1', mitad('egreso'), mitad('ingreso'));
    for (const uid of ['emp1', 'admin1']) {
      await assertFails(updateDoc(doc(como(uid), 'movimientos/t-egreso'), { anulado: marca(uid) }));
      await assertFails(updateDoc(doc(como(uid), 'movimientos/t-ingreso'), { anulado: marca(uid) }));
    }
  });
  test('una transferencia vieja (ids al azar) la anula solo el administrador', async () => {
    await sinReglas(async (db) => {
      await setDoc(doc(db, 'movimientos/abc'), mitad('egreso'));
      await setDoc(doc(db, 'movimientos/def'), mitad('ingreso'));
    });
    const anular = (uid) => {
      const db = como(uid);
      const lote = writeBatch(db);
      ['abc', 'def'].forEach((m) => lote.update(doc(db, 'movimientos/' + m), { anulado: marca(uid) }));
      return lote.commit();
    };
    await assertFails(anular('emp1'));
    await assertSucceeds(anular('admin1'));
  });
  test('un cobro sin movimiento tampoco acepta un monto disparatado', async () => {
    for (const monto of [Infinity, 1e12, '100', -1]) await assertFails(setDoc(doc(como('emp1'), 'pagos/c1_2026-12'), { contractId: 'c1', periodo: '2026-12', pagado: monto, cobros: [{ fecha: '2026-12-05', monto }] }));
  });
  test('un cobro viejo que apunta a un movimiento que no existe se puede quitar', async () => {
    await sinReglas((db) => setDoc(doc(db, 'pagos/c1_2026-12'), { contractId: 'c1', periodo: '2026-12', cobros: [{ fecha: '2026-12-05', monto: 1, movimientoId: 'fantasma' }] }));
    await assertSucceeds(setDoc(doc(como('emp1'), 'pagos/c1_2026-12'), { contractId: 'c1', periodo: '2026-12', cobros: [] }));
  });
});

describe('pagos: "pagado" es la suma de los cobros', () => {
  const ID = 'c1_2026-12';
  const cobro = (monto) => ({ fecha: '2026-12-05', monto, medio: 'Efectivo' });
  const pago = (cobros, pagado, estado) => ({ contractId: 'c1', periodo: '2026-12', estado, pagado, cobros });
  const en = (uid) => doc(como(uid), 'pagos/' + ID);
  const sembrar = (data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'pagos/' + ID), data));

  test('no se marca pagado sin cobros, ni al crear el mes ni después', async () => {
    for (const uid of ['emp1', 'admin1']) await assertFails(setDoc(en(uid), pago([], 100000, 'Pagado')));
    await assertFails(setDoc(en('emp1'), { contractId: 'c1', periodo: '2026-12', estado: 'Pagado', pagado: 100000 }));
    await sembrar(pago([], 0, 'Pendiente'));
    for (const uid of ['emp1', 'admin1']) await assertFails(updateDoc(en(uid), { estado: 'Pagado', pagado: 100000 }));
  });
  test('lo pagado no puede ser ni más ni menos que los cobros, ni otra cosa que un número', async () => {
    for (const pagado of [100000, 99, 101, '100', null]) await assertFails(setDoc(en('emp1'), pago([cobro(100)], pagado, 'Pagado')));
    await assertFails(setDoc(en('emp1'), { contractId: 'c1', periodo: '2026-12', cobros: [cobro(100)] }));
    await sembrar(pago([cobro(100)], 100, 'Parcial'));
    await assertFails(updateDoc(en('admin1'), { pagado: 100000 }));
    await assertFails(updateDoc(en('admin1'), { pagado: deleteField() }));
  });
  test('un cobro normal, deshacerlo y revertir a pendiente', async () => {
    await assertSucceeds(setDoc(en('emp1'), pago([cobro(60000.1)], 60000.1, 'Parcial')));
    await assertSucceeds(setDoc(en('emp1'), pago([cobro(60000.1), cobro(39999.2)], 99999.3, 'Pagado')));
    await assertSucceeds(setDoc(en('emp1'), pago([cobro(60000.1)], 60000.1, 'Parcial')));
    await assertSucceeds(setDoc(en('emp1'), pago([], 0, 'Pendiente')));
  });
  test('un cobro con un N° de operación de 40 caracteres (la base no limita el largo: lo limita la app)', async () => {
    await assertSucceeds(setDoc(en('emp1'), pago([{ ...cobro(100), medio: 'Transferencia', operacion: 'A'.repeat(40) }], 100, 'Parcial')));
  });
  test('se suman los 12 cobros del mes', async () => {
    const doce = Array.from({ length: 12 }, (_, i) => cobro(i + 1));
    await sembrar(pago(doce.slice(0, 6), 21, 'Parcial'));
    await assertFails(setDoc(en('emp1'), pago(doce, 66, 'Parcial')));
    await assertSucceeds(setDoc(en('emp1'), pago(doce, 78, 'Parcial')));
    await assertSucceeds(setDoc(en('emp1'), pago(doce.slice(0, 6), 21, 'Parcial')));
  });
});

describe('A4 · propietario y honorarios, solo el administrador; los campos clave no se vacían', () => {
  const sinReglas = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
  const contrato = { numero: '1', propertyId: 'pr1', ownerId: 'ana', tenantId: 'juan', inicio: '2026-01-01', fin: '2027-12-31', estado: 'Activo', alquilerActual: 100, honorarios: { tipo: 'porcentaje', valor: 5 } };
  const propiedad = { direccion: 'Calle 1', localidad: 'Moreno', ownerId: 'ana', estado: 'Disponible' };
  const persona = { nombre: 'Ana', apellido: 'Ejemplo', dni: '1' };
  beforeEach(() => sinReglas(async (db) => {
    await setDoc(doc(db, 'propiedades/pr1'), propiedad);
    await setDoc(doc(db, 'propiedades/sin'), { direccion: 'Calle 2', localidad: 'Moreno' });
    await setDoc(doc(db, 'contratos/k'), contrato);
    await setDoc(doc(db, 'personas/ana'), persona);
  }));
  const en = (uid, ruta) => doc(como(uid), ruta);

  test('el empleado no cambia el propietario ni los honorarios de un contrato; el resto sí', async () => {
    for (const c of [{ ownerId: 'complice' }, { honorarios: { tipo: 'porcentaje', valor: 0 } }, { honorarios: deleteField() }]) await assertFails(updateDoc(en('emp1', 'contratos/k'), c));
    await assertSucceeds(updateDoc(en('emp1', 'contratos/k'), { alquilerActual: 120, obs: 'x' }));
    await assertSucceeds(setDoc(en('emp1', 'contratos/k'), { ...contrato, alquilerActual: 130 }, { merge: true }));
    await assertSucceeds(updateDoc(en('admin1', 'contratos/k'), { ownerId: 'beto', honorarios: { tipo: 'fijo', valor: 9 } }));
  });
  test('tampoco el propietario de una propiedad', async () => {
    await assertFails(updateDoc(en('emp1', 'propiedades/pr1'), { ownerId: 'complice' }));
    await assertFails(updateDoc(en('emp1', 'propiedades/sin'), { ownerId: 'complice' }));
    await assertSucceeds(updateDoc(en('emp1', 'propiedades/pr1'), { obs: 'x', estado: 'Alquilada' }));
    await assertSucceeds(updateDoc(en('emp1', 'propiedades/sin'), { obs: 'x' }));
    await assertSucceeds(updateDoc(en('admin1', 'propiedades/pr1'), { ownerId: 'beto' }));
  });
  test('el contrato nuevo del empleado lleva el propietario de la propiedad', async () => {
    await assertFails(setDoc(en('emp1', 'contratos/n1'), { ...contrato, ownerId: 'complice' }));
    await assertFails(setDoc(en('emp1', 'contratos/n2'), { ...contrato, ownerId: null }));
    await assertFails(setDoc(en('emp1', 'contratos/n3'), { ...contrato, propertyId: 'no-existe' }));
    await assertSucceeds(setDoc(en('emp1', 'contratos/n4'), contrato));
    await assertSucceeds(setDoc(en('emp1', 'contratos/n5'), { ...contrato, propertyId: 'sin', ownerId: null }));
    await assertSucceeds(setDoc(en('admin1', 'contratos/n6'), { ...contrato, ownerId: 'otro' }));
    const db = como('emp1');
    const lote = writeBatch(db);
    lote.set(doc(db, 'propiedades/nueva'), propiedad);
    lote.set(doc(db, 'contratos/n7'), { ...contrato, propertyId: 'nueva' });
    await assertSucceeds(lote.commit());
  });
  test('una escritura no vacía los campos clave, ni la del administrador', async () => {
    for (const uid of ['emp1', 'admin1']) {
      await assertFails(setDoc(en(uid, 'personas/ana'), {}));
      await assertFails(updateDoc(en(uid, 'personas/ana'), { apellido: '' }));
      await assertFails(updateDoc(en(uid, 'personas/ana'), { nombre: deleteField() }));
      for (const k of ['direccion', 'localidad', 'ownerId']) {
        await assertFails(updateDoc(en(uid, 'propiedades/pr1'), { [k]: '' }));
        await assertFails(updateDoc(en(uid, 'propiedades/pr1'), { [k]: null }));
      }
      for (const k of ['propertyId', 'tenantId', 'inicio', 'fin', 'estado', 'alquilerActual', 'ownerId']) {
        await assertFails(updateDoc(en(uid, 'contratos/k'), { [k]: deleteField() }));
        await assertFails(updateDoc(en(uid, 'contratos/k'), { [k]: null }));
      }
    }
    await assertSucceeds(updateDoc(en('emp1', 'personas/ana'), { telefono: '2' }));
    await assertSucceeds(updateDoc(en('emp1', 'contratos/k'), { estado: 'Finalizado' }));
  });
  test('un dato viejo incompleto se puede seguir editando', async () => {
    await sinReglas((db) => setDoc(doc(db, 'personas/vieja'), { nombre: 'Solo' }));
    await assertSucceeds(updateDoc(en('emp1', 'personas/vieja'), { telefono: '2' }));
    await assertSucceeds(updateDoc(en('emp1', 'contratos/c1'), { obs: 'x' }));
  });
});

describe('M2 · un gasto o un arreglo no existe sin su egreso', () => {
  const sinReglas = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
  const gasto = (extra = {}) => ({ propertyId: 'pr1', ownerId: 'ana', contractId: 'c1', tipo: 'Otro', monto: 777777, moneda: 'ARS', fecha: '2026-12-04', cuentaId: 'bancouno', movimientoId: 'm', aCargo: 'inquilino', periodoCargo: '2027-01', creadoPor: 'emp1', ...extra });
  const hecho = { fechaPago: '2026-12-04', costo: 5000000, moneda: 'ARS', especialista: 'x', cuentaId: 'bancouno', movimientoId: 'm', pagaQuien: 'inquilino', contractId: 'c1', periodoCargo: '2027-01' };
  const abierto = { propertyId: 'pr1', ownerId: 'ana', descripcion: 'x', etapa: 'Arreglado', fechaArreglado: '2026-12-04', pagaQuien: 'propietario', creadoPor: 'emp1' };
  const escribir = (tipo, movimiento) => {
    const db = como('emp1');
    const lote = writeBatch(db);
    if (tipo === 'gasto') lote.set(doc(db, 'serviciosPagados/g'), gasto());
    else lote.update(doc(db, 'arreglos/g'), hecho);
    if (movimiento) lote.set(doc(db, 'movimientos/m'), movimiento);
    return lote.commit();
  };
  for (const [tipo, monto] of [['gasto', 777777], ['arreglo', 5000000]]) {
    test(`${tipo}: el egreso nace en el mismo lote y coincide`, async () => {
      await sinReglas((db) => setDoc(doc(db, 'arreglos/g'), abierto));
      const bueno = movDe('emp1', tipo, 'g', 'bancouno', monto);
      await assertFails(escribir(tipo, null));
      const malos = [{ monto: 1, reparto: [{ titular: 'sinAsignar', monto: 1 }] }, { origen: { tipo, id: 'otro' } }, { origen: { tipo: tipo === 'gasto' ? 'arreglo' : 'gasto', id: 'g' } }, { tipo: 'ingreso' }];
      for (const cambio of malos) await assertFails(escribir(tipo, { ...bueno, ...cambio }));
      await sinReglas((db) => setDoc(doc(db, 'cuentas/billetera'), cta('Billetera', 'billetera', false)));
      await assertFails(escribir(tipo, { ...bueno, cuentaId: 'billetera' }));
      await sinReglas((db) => setDoc(doc(db, 'movimientos/m'), { ...bueno, creadoEn: new Date('2026-01-01') }));
      await assertFails(escribir(tipo, null));
      await sinReglas((db) => deleteDoc(doc(db, 'movimientos/m')));
      await assertSucceeds(escribir(tipo, bueno));
    });
    test(`${tipo}: no se anula dejando vivo su egreso`, async () => {
      const ruta = (tipo === 'gasto' ? 'serviciosPagados' : 'arreglos') + '/g';
      await sembrarCon(ruta, tipo === 'gasto' ? gasto() : { ...abierto, ...hecho }, tipo);
      await assertFails(updateDoc(doc(como('emp1'), ruta), { anulado: marca('emp1') }));
      await assertFails(updateDoc(doc(como('admin1'), ruta), { anulado: marca('admin1') }));
      if (tipo === 'arreglo') await assertFails(anularPagoCon('admin1', ruta, { movimiento: null }));
      await assertSucceeds((tipo === 'arreglo' ? anularPagoCon : anularCon)('admin1', ruta));
    });
  }
});

describe('M3 · índices ICL e IPC', () => {
  const en = (uid) => doc(como(uid), 'config/indices');
  test('el empleado y el administrador cargan índices razonables', async () => {
    await assertSucceeds(setDoc(en('emp1'), { ICL: 7.5, IPC: 4, actualizadoPor: 'emp1' }));
    await assertSucceeds(setDoc(en('admin1'), { ICL: 0, IPC: -2.5 }));
    await assertSucceeds(setDoc(en('emp1'), { ICL: 1000, IPC: -100 }));
    await assertSucceeds(getDoc(en('emp1')));
  });
  test('ni texto, ni disparates, ni uno solo; tampoco el administrador', async () => {
    for (const uid of ['emp1', 'admin1']) {
      for (const d of [{ ICL: 'x', IPC: 4 }, { ICL: 3, IPC: -500 }, { ICL: 1001, IPC: 4 }, { ICL: Infinity, IPC: 4 }, { ICL: NaN, IPC: 4 }, { ICL: 3 }, {}]) await assertFails(setDoc(en(uid), d));
    }
  });
  test('no se borran', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'config/indices'), { ICL: 3, IPC: 4 }));
    await assertFails(deleteDoc(en('emp1')));
    await assertFails(deleteDoc(en('admin1')));
  });
  test('quien no está activo no los escribe, y el resto de la configuración sigue siendo del administrador', async () => {
    await assertFails(setDoc(en('baja1'), { ICL: 3, IPC: 4 }));
    await assertFails(setDoc(en('desconocido'), { ICL: 3, IPC: 4 }));
    await assertFails(setDoc(doc(como('emp1'), 'config/caja'), { fechaArranque: '2026-12-01' }));
    await assertSucceeds(setDoc(doc(como('admin1'), 'config/caja'), { fechaArranque: '2026-12-01' }));
  });
});

describe('M1 · número de liquidación acotado', () => {
  test('ni el empleado ni el administrador usan un número enorme', async () => {
    const liq = (uid, numero) => ({ ownerId: 'ana', numero, fecha: '2026-12-05', creadaPor: uid, movimientos: ['m1'], totales: {}, pagos: [], estado: 'Emitida' });
    for (const uid of ['emp1', 'admin1']) for (const n of [1000000, 2000000000]) await assertFails(setDoc(doc(como(uid), 'liquidaciones/' + n), liq(uid, n)));
    await assertSucceeds(setDoc(doc(como('emp1'), 'liquidaciones/999999'), liq('emp1', 999999)));
  });
});

describe('L1 · quién cargó un arreglo no cambia', () => {
  test('al editarlo creadoPor queda igual, también para el administrador', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'arreglos/a1'), { descripcion: 'x', etapa: 'Pendiente', pagaQuien: 'propietario', creadoPor: 'admin1' }));
    for (const uid of ['emp1', 'admin1']) {
      await assertFails(updateDoc(doc(como(uid), 'arreglos/a1'), { creadoPor: 'emp1', etapa: 'En curso' }));
      await assertFails(updateDoc(doc(como(uid), 'arreglos/a1'), { creadoPor: deleteField() }));
    }
    await assertSucceeds(updateDoc(doc(como('emp1'), 'arreglos/a1'), { etapa: 'En curso' }));
  });
});

describe('L2 · deudasServicios no se usa: no se escribe', () => {
  test('nadie escribe; los usuarios activos pueden leer', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'deudasServicios/x'), { a: 1 }));
    for (const uid of ['emp1', 'admin1']) {
      await assertFails(setDoc(doc(como(uid), 'deudasServicios/y'), { cualquier: 'cosa' }));
      await assertFails(updateDoc(doc(como(uid), 'deudasServicios/x'), { a: 2 }));
      await assertFails(deleteDoc(doc(como(uid), 'deudasServicios/x')));
      await assertSucceeds(getDoc(doc(como(uid), 'deudasServicios/x')));
    }
  });
});

describe('L3 · movimientos: cuándo se crearon y con qué fecha', () => {
  const crear = (uid, extra) => setDoc(doc(como(uid), 'movimientos/f'), { ...mov(uid, 'bancouno', 'egreso', false, 'gasto'), origen: { tipo: 'saldoInicial', id: 'bancouno' }, ...extra });
  test('creadoEn es la hora del servidor, no la que quiera quien escribe', async () => {
    for (const creadoEn of [new Date('2020-01-01'), new Date(), '2026-12-05', null]) await assertFails(crear('admin1', { creadoEn }));
    const sin = { ...mov('admin1', 'bancouno', 'egreso', false, 'saldoInicial') };
    delete sin.creadoEn;
    await assertFails(setDoc(doc(como('admin1'), 'movimientos/s'), sin));
  });
  test('la fecha es aaaa-mm-dd', async () => {
    for (const fecha of ['', '5/12/2026', '2026-12-5', 20261205, null, '2026-12-05T10:00']) await assertFails(crear('admin1', { fecha }));
    await assertSucceeds(crear('admin1', { fecha: '2026-12-05' }));
  });
});
