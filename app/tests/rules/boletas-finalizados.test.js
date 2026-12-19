// Pruebas de seguridad para `boletasFinalizados` (firestore.rules) contra el emulador de Firestore.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, serverTimestamp } from 'firebase/firestore';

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
    await setDoc(doc(db, 'usuarios/emp1'), { nombre: 'Laura', rol: 'empleado', activo: true });
    await setDoc(doc(db, 'usuarios/baja1'), { nombre: 'Ex', rol: 'empleado', activo: false });
    await setDoc(doc(db, 'propiedades/p1'), { direccion: 'Calle 1', localidad: 'Moreno', ownerId: 'owner1' });
    await setDoc(doc(db, 'contratos/cFin'), {
      numero: '101', estado: 'Finalizado', moneda: 'ARS',
      propertyId: 'p1', tenantId: 't1', ownerId: 'owner1',
      inicio: '2025-01-01', fin: '2026-12-31', alquilerActual: 100000,
    });
    await setDoc(doc(db, 'contratos/cAct'), {
      numero: '102', estado: 'Activo', moneda: 'ARS',
      propertyId: 'p1', tenantId: 't2', ownerId: 'owner1',
      inicio: '2026-01-01', fin: '2027-12-31', alquilerActual: 100000,
    });
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

const firma = (uid) => ({ actualizadoPor: uid, actualizadoEn: serverTimestamp() });
const boletaValida = (uid, extra = {}) => ({
  contractId: 'cFin',
  concepto: 'Luz',
  periodoDesde: '2026-10',
  periodoHasta: null,
  monto: 18500,
  moneda: 'ARS',
  detalle: '',
  creadoPor: uid,
  creadoEn: serverTimestamp(),
  ...firma(uid),
  ...extra,
});

describe('boletasFinalizados: lectura y creación', () => {
  test('usuarios activos (empleado y admin) leen y crean en un contrato finalizado con firma y datos válidos', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'boletasFinalizados/b1'), boletaValida('emp1')));
    await assertSucceeds(getDoc(doc(como('emp1'), 'boletasFinalizados/b1')));
    await assertSucceeds(getDoc(doc(como('admin1'), 'boletasFinalizados/b1')));
    await assertSucceeds(setDoc(doc(como('admin1'), 'boletasFinalizados/b2'), boletaValida('admin1', {
      concepto: 'Otro', detalle: 'Pintura', periodoDesde: '2026-09', periodoHasta: '2026-10', monto: 50, moneda: 'USD',
    })));
    await assertSucceeds(setDoc(doc(como('emp1'), 'boletasFinalizados/b3'), boletaValida('emp1', {
      concepto: 'Alquiler', detalle: 'Alquiler viejo', periodoDesde: '2026-07', monto: 90000,
    })));
  });

  test('sin sesión, dado de baja o sin perfil no pueden leer ni crear', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'boletasFinalizados/b1'), boletaValida('emp1')));
    await assertFails(getDoc(doc(anonimo(), 'boletasFinalizados/b1')));
    await assertFails(getDoc(doc(como('baja1'), 'boletasFinalizados/b1')));
    await assertFails(getDoc(doc(como('desconocido'), 'boletasFinalizados/b1')));
    await assertFails(setDoc(doc(como('baja1'), 'boletasFinalizados/b2'), boletaValida('baja1')));
  });

  test('rechaza crear si el contrato no existe o sigue activo', async () => {
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/bNo'), boletaValida('emp1', { contractId: 'inexistente' })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/bAct'), boletaValida('emp1', { contractId: 'cAct' })));
  });

  test('rechaza datos inválidos, Otro sin detalle, período invertido, sin firma o ya pagada/anulada', async () => {
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x1'), boletaValida('emp1', { concepto: 'Cable' })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x2'), boletaValida('emp1', { concepto: 'Otro', detalle: '   ' })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x3'), boletaValida('emp1', { periodoDesde: '2026-13' })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x4'), boletaValida('emp1', { periodoDesde: '2026-10', periodoHasta: '2026-09' })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x5'), boletaValida('emp1', { monto: 0 })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x6'), boletaValida('emp1', { monto: -10 })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x7'), boletaValida('emp1', { moneda: 'EUR' })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x8'), boletaValida('emp1', { creadoPor: 'admin1' })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x9'), boletaValida('emp1', { pagada: { fecha: '2026-12-01', nota: '', por: 'emp1', en: serverTimestamp() } })));
    await assertFails(setDoc(doc(como('emp1'), 'boletasFinalizados/x10'), boletaValida('emp1', { anulada: { motivo: 'x', por: 'emp1', en: serverTimestamp() } })));
  });
});

describe('boletasFinalizados: pago, deshacer, anular, inmutabilidad y borrado', () => {
  beforeEach(async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'boletasFinalizados/b1'), boletaValida('emp1')));
  });

  test('marca como pagada con firma y fecha válida, y deshace el pago', async () => {
    await assertSucceeds(updateDoc(doc(como('emp1'), 'boletasFinalizados/b1'), {
      pagada: { fecha: '2026-12-10', nota: 'Comprobante WA', por: 'emp1', en: serverTimestamp() },
      ...firma('emp1'),
    }));
    // ya pagada no se vuelve a pagar ni se anula sin deshacer antes
    await assertFails(updateDoc(doc(como('emp1'), 'boletasFinalizados/b1'), {
      anulada: { motivo: 'error', por: 'emp1', en: serverTimestamp() },
      ...firma('emp1'),
    }));
    // deshacer el pago
    await assertSucceeds(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), {
      pagada: null,
      ...firma('admin1'),
    }));
  });

  test('rechaza marcar pagada con fecha inválida o firma falsa', async () => {
    await assertFails(updateDoc(doc(como('emp1'), 'boletasFinalizados/b1'), {
      pagada: { fecha: '10/12/2026', nota: '', por: 'emp1', en: serverTimestamp() },
      ...firma('emp1'),
    }));
    await assertFails(updateDoc(doc(como('emp1'), 'boletasFinalizados/b1'), {
      pagada: { fecha: '2026-12-10', nota: '', por: 'admin1', en: serverTimestamp() },
      ...firma('emp1'),
    }));
  });

  test('anula con motivo y firma; una anulada no cambia más', async () => {
    await assertFails(updateDoc(doc(como('emp1'), 'boletasFinalizados/b1'), {
      anulada: { motivo: '   ', por: 'emp1', en: serverTimestamp() },
      ...firma('emp1'),
    }));
    await assertFails(updateDoc(doc(como('emp1'), 'boletasFinalizados/b1'), {
      anulada: { motivo: 'error', por: 'admin1', en: serverTimestamp() },
      ...firma('emp1'),
    }));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'boletasFinalizados/b1'), {
      anulada: { motivo: 'Cargada por error', por: 'emp1', en: serverTimestamp() },
      ...firma('emp1'),
    }));
    // una vez anulada, no cambia más (ni admin puede tocarla)
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), {
      anulada: null,
      ...firma('admin1'),
    }));
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), {
      pagada: { fecha: '2026-12-10', nota: '', por: 'admin1', en: serverTimestamp() },
      ...firma('admin1'),
    }));
  });

  test('importe, concepto, período, moneda, detalle y contrato no cambian después de creados', async () => {
    const pago = { pagada: { fecha: '2026-12-10', nota: '', por: 'admin1', en: serverTimestamp() }, ...firma('admin1') };
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), { ...pago, monto: 99999 }));
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), { ...pago, concepto: 'Gas' }));
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), { ...pago, periodoDesde: '2026-11' }));
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), { ...pago, periodoHasta: '2026-11' }));
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), { ...pago, moneda: 'USD' }));
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), { ...pago, detalle: 'otro' }));
    await assertFails(updateDoc(doc(como('admin1'), 'boletasFinalizados/b1'), { ...pago, contractId: 'cAct' }));
  });

  test('nadie puede borrar boletas, ni el administrador', async () => {
    await assertFails(deleteDoc(doc(como('emp1'), 'boletasFinalizados/b1')));
    await assertFails(deleteDoc(doc(como('admin1'), 'boletasFinalizados/b1')));
  });
});

describe('contratos: deudaCerrada', () => {
  const cierreValido = (uid = 'admin1', extra = {}) => ({
    hasta: '2026-12',
    motivo: 'Pagó antes de usar la app',
    detalle: '',
    por: uid,
    en: serverTimestamp(),
    ...extra,
  });

  test('administrador crea, cambia y quita deudaCerrada en contrato finalizado', async () => {
    await assertSucceeds(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1'),
      ...firma('admin1'),
    }));
    await assertSucceeds(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1', { motivo: 'Otro', detalle: 'Acuerdo firmado' }),
      ...firma('admin1'),
    }));
    await assertSucceeds(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: deleteField(),
      ...firma('admin1'),
    }));
  });

  test('empleado no puede crear, cambiar ni quitar deudaCerrada (tampoco al crear contrato)', async () => {
    await assertFails(updateDoc(doc(como('emp1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('emp1'),
      ...firma('emp1'),
    }));
    await assertFails(setDoc(doc(como('emp1'), 'contratos/cNuevoEmp'), {
      numero: '103', estado: 'Finalizado', moneda: 'ARS',
      propertyId: 'p1', tenantId: 't3', ownerId: 'owner1',
      inicio: '2025-01-01', fin: '2026-12-31', alquilerActual: 100000,
      deudaCerrada: cierreValido('emp1'),
    }));
    // admin la pone y empleado intenta quitarla o cambiarla
    await assertSucceeds(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1'),
      ...firma('admin1'),
    }));
    await assertFails(updateDoc(doc(como('emp1'), 'contratos/cFin'), {
      deudaCerrada: deleteField(),
      ...firma('emp1'),
    }));
    await assertFails(updateDoc(doc(como('emp1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('emp1', { motivo: 'Incobrable' }),
      ...firma('emp1'),
    }));
  });

  test('rechaza deudaCerrada en contrato activo, firma falsa, claves extra o formato inválido', async () => {
    await assertFails(updateDoc(doc(como('admin1'), 'contratos/cAct'), {
      deudaCerrada: cierreValido('admin1'),
      ...firma('admin1'),
    }));
    await assertFails(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('emp1'),
      ...firma('admin1'),
    }));
    await assertFails(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1', { en: new Date('2026-12-01T12:00:00Z') }),
      ...firma('admin1'),
    }));
    await assertFails(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1', { hasta: '2026-13' }),
      ...firma('admin1'),
    }));
    await assertFails(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1', { motivo: 'Inventado' }),
      ...firma('admin1'),
    }));
    await assertFails(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1', { motivo: 'Otro', detalle: '   ' }),
      ...firma('admin1'),
    }));
    await assertFails(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1', { extra: 1 }),
      ...firma('admin1'),
    }));
  });

  test('el empleado puede editar un contrato que ya tiene deudaCerrada sin tocar ese campo', async () => {
    await assertSucceeds(updateDoc(doc(como('admin1'), 'contratos/cFin'), {
      deudaCerrada: cierreValido('admin1'),
      ...firma('admin1'),
    }));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'contratos/cFin'), {
      obs: 'Nota editada por empleado',
      ...firma('emp1'),
    }));
  });

  test('administrador puede recuperar un contrato finalizado borrado conservando deudaCerrada firmada', async () => {
    await assertSucceeds(setDoc(doc(como('admin1'), 'contratos/cRec'), {
      numero: '104', estado: 'Finalizado', moneda: 'ARS',
      propertyId: 'p1', tenantId: 't4', ownerId: 'owner1',
      inicio: '2025-01-01', fin: '2026-12-31', alquilerActual: 100000,
      deudaCerrada: cierreValido('admin1'),
    }));
  });
});
