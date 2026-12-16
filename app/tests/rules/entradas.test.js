// Pruebas de reglas de seguridad de `entradas` en firestore.rules (incluye lote de confirmación grande).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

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
    await setDoc(doc(db, 'usuarios/emp1'), { nombre: 'Anto', rol: 'empleado', activo: true });
    await setDoc(doc(db, 'usuarios/emp2'), { nombre: 'Juan', rol: 'empleado', activo: true });
    await setDoc(doc(db, 'usuarios/baja1'), { nombre: 'Ex', rol: 'empleado', activo: false });
  });
});

const como = (uid) => env.authenticatedContext(uid).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();

const firma = (uid) => ({ actualizadoPor: uid, actualizadoEn: serverTimestamp() });
const borradorNuevo = (uid, extra = {}) => ({
  estado: 'borrador',
  version: 1,
  creadoPor: uid,
  creadoEn: serverTimestamp(),
  propiedad: { modo: 'nueva', id: null, datos: { direccion: 'Los Pinos 10', localidad: 'Villa Prueba' } },
  condiciones: { numero: '801', alquiler: 300000 },
  ...firma(uid),
  ...extra,
});

describe('entradas: acceso, ciclo de vida y permisos', () => {
  test('sin sesión o usuario inactivo no lee ni crea entradas', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'entradas/e1'), borradorNuevo('emp1')));
    await assertFails(getDoc(doc(anonimo(), 'entradas/e1')));
    await assertFails(getDoc(doc(como('baja1'), 'entradas/e1')));
    await assertFails(setDoc(doc(como('baja1'), 'entradas/e2'), borradorNuevo('baja1')));
    await assertFails(setDoc(doc(como('desconocido'), 'entradas/e3'), borradorNuevo('desconocido')));
  });

  test('empleado crea borrador, otro empleado lo lee y edita subiendo versión, y envía a confirmar', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'entradas/e1'), borradorNuevo('emp1')));
    await assertSucceeds(getDoc(doc(como('emp2'), 'entradas/e1')));
    // editar borrador subiendo versión 1 -> 2
    await assertSucceeds(updateDoc(doc(como('emp2'), 'entradas/e1'), {
      'condiciones.numero': '802', version: 2, ...firma('emp2'),
    }));
    // enviar a confirmar 2 -> 3
    await assertSucceeds(updateDoc(doc(como('emp2'), 'entradas/e1'), {
      estado: 'para_confirmar', version: 3, enviadoPor: 'emp2', enviadoEn: serverTimestamp(), ...firma('emp2'),
    }));
    // editar enviada la vuelve a borrador 3 -> 4 (no puede quedar en para_confirmar)
    await assertFails(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      'condiciones.numero': '803', version: 4, ...firma('emp1'),
    }));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      'condiciones.numero': '803', estado: 'borrador', version: 4, enviadoPor: deleteField(), enviadoEn: deleteField(), ...firma('emp1'),
    }));
  });

  test('control de concurrencia: no se puede saltear ni repetir versión', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'entradas/e1'), borradorNuevo('emp1')));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/e1'), { version: 2, ...firma('emp1') }));
    // emp2 intenta guardar creyendo que la versión sigue en 1 (manda 2) -> rechazado
    await assertFails(updateDoc(doc(como('emp2'), 'entradas/e1'), { version: 2, ...firma('emp2') }));
    // saltear a 4 -> rechazado
    await assertFails(updateDoc(doc(como('emp2'), 'entradas/e1'), { version: 4, ...firma('emp2') }));
  });

  test('empleado no puede crear confirmada, ni confirmar, ni devolver con comentario de admin, ni borrar', async () => {
    await assertFails(setDoc(doc(como('emp1'), 'entradas/eConf'), borradorNuevo('emp1', {
      estado: 'confirmada', confirmadoPor: 'emp1', confirmadoEn: serverTimestamp(),
    })));
    await assertSucceeds(setDoc(doc(como('emp1'), 'entradas/e1'), borradorNuevo('emp1')));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      estado: 'para_confirmar', version: 2, enviadoPor: 'emp1', enviadoEn: serverTimestamp(), ...firma('emp1'),
    }));
    // empleado intenta devolver con campo devolucion -> rechazado
    await assertFails(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      estado: 'borrador', version: 3, enviadoPor: deleteField(), enviadoEn: deleteField(),
      devolucion: { por: 'emp1', en: serverTimestamp(), comentario: 'trampa' }, ...firma('emp1'),
    }));
    // empleado intenta confirmar (aunque cree contrato en el lote) -> rechazado
    const dbEmp = como('emp1');
    const loteEmp = writeBatch(dbEmp);
    loteEmp.set(doc(dbEmp, 'propiedades/pr1'), { direccion: 'X 1', localidad: 'Y', ownerId: 'o1' });
    loteEmp.set(doc(dbEmp, 'contratos/c1'), { propertyId: 'pr1', ownerId: 'o1', tenantId: 't1', inicio: '2027-01-01', fin: '2028-12-31', estado: 'Activo', alquilerActual: 100, entradaId: 'e1', creadoEn: serverTimestamp() });
    loteEmp.update(doc(dbEmp, 'entradas/e1'), {
      estado: 'confirmada', version: 3, confirmadoPor: 'emp1', confirmadoEn: serverTimestamp(),
      resultado: { contratoId: 'c1' }, ...firma('emp1'),
    });
    await assertFails(loteEmp.commit());
    // nadie borra
    await assertFails(deleteDoc(doc(como('emp1'), 'entradas/e1')));
    await assertFails(deleteDoc(doc(como('admin1'), 'entradas/e1')));
  });

  test('admin devuelve con comentario; empleado conserva la devolución al editar y la limpia al reenviar', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'entradas/e1'), borradorNuevo('emp1')));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      estado: 'para_confirmar', version: 2, enviadoPor: 'emp1', enviadoEn: serverTimestamp(), ...firma('emp1'),
    }));
    // devolución sin comentario falla
    await assertFails(updateDoc(doc(como('admin1'), 'entradas/e1'), {
      estado: 'borrador', version: 3, enviadoPor: deleteField(), enviadoEn: deleteField(),
      devolucion: { por: 'admin1', en: serverTimestamp(), comentario: '' }, ...firma('admin1'),
    }));
    // devolución válida
    await assertSucceeds(updateDoc(doc(como('admin1'), 'entradas/e1'), {
      estado: 'borrador', version: 3, enviadoPor: deleteField(), enviadoEn: deleteField(),
      devolucion: { por: 'admin1', en: serverTimestamp(), comentario: 'Falta DNI del garante' }, ...firma('admin1'),
    }));
    // empleado no puede borrar devolucion mientras edita en borrador
    await assertFails(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      version: 4, devolucion: deleteField(), ...firma('emp1'),
    }));
    // empleado edita dejando devolucion intacta -> OK
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      'condiciones.numero': '805', version: 4, ...firma('emp1'),
    }));
    // empleado reenvía limpiando devolucion -> OK
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      estado: 'para_confirmar', version: 5, enviadoPor: 'emp1', enviadoEn: serverTimestamp(),
      devolucion: deleteField(), ...firma('emp1'),
    }));
  });

  test('descarte con motivo obligatorio; una descartada no se puede editar', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'entradas/e1'), borradorNuevo('emp1')));
    await assertFails(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      estado: 'descartada', version: 2, descartada: { por: 'emp1', en: serverTimestamp(), motivo: '' }, ...firma('emp1'),
    }));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      estado: 'descartada', version: 2, descartada: { por: 'emp1', en: serverTimestamp(), motivo: 'Operación caída' }, ...firma('emp1'),
    }));
    await assertFails(updateDoc(doc(como('admin1'), 'entradas/e1'), { estado: 'borrador', version: 3, ...firma('admin1') }));
  });

  test('admin no puede confirmar sin crear contrato nuevo en el mismo lote', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'entradas/e1'), borradorNuevo('emp1')));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/e1'), {
      estado: 'para_confirmar', version: 2, enviadoPor: 'emp1', enviadoEn: serverTimestamp(), ...firma('emp1'),
    }));
    // sin contrato en el lote -> rechazado
    await assertFails(updateDoc(doc(como('admin1'), 'entradas/e1'), {
      estado: 'confirmada', version: 3, confirmadoPor: 'admin1', confirmadoEn: serverTimestamp(),
      resultado: { contratoId: 'no-existe' }, ...firma('admin1'),
    }));
  });
});

describe('entradas: lote de confirmación más grande (todo nuevo, 2 inquilinos, 5 garantes)', () => {
  test('admin confirma en un solo writeBatch de 11 escrituras y la entrada queda inmutable', async () => {
    await assertSucceeds(setDoc(doc(como('emp1'), 'entradas/eBig'), borradorNuevo('emp1')));
    await assertSucceeds(updateDoc(doc(como('emp1'), 'entradas/eBig'), {
      estado: 'para_confirmar', version: 2, enviadoPor: 'emp1', enviadoEn: serverTimestamp(), ...firma('emp1'),
    }));

    const dbAdmin = como('admin1');
    const lote = writeBatch(dbAdmin);
    const alta = { creadoPor: 'admin1', creadoEn: serverTimestamp(), actualizadoPor: 'admin1', actualizadoEn: serverTimestamp() };

    // 1 propietario + 2 inquilinos + 5 garantes = 8 personas nuevas
    lote.set(doc(dbAdmin, 'personas/own1'), { nombre: 'Prop', apellido: 'Uno', roles: ['Propietario'], ...alta });
    lote.set(doc(dbAdmin, 'personas/ten1'), { nombre: 'Inq', apellido: 'Uno', roles: ['Inquilino'], ...alta });
    lote.set(doc(dbAdmin, 'personas/ten2'), { nombre: 'Inq', apellido: 'Dos', roles: ['Inquilino'], ...alta });
    const gIds = ['gar1', 'gar2', 'gar3', 'gar4', 'gar5'];
    gIds.forEach((gid, i) => {
      lote.set(doc(dbAdmin, `personas/${gid}`), { nombre: 'Gar', apellido: `N${i + 1}`, domicilio: `Calle ${i + 1}`, roles: ['Garante'], ...alta });
    });
    // 1 propiedad nueva
    lote.set(doc(dbAdmin, 'propiedades/prBig'), {
      tipo: 'Casa', direccion: 'Av. Ficticia 999', localidad: 'Villa Prueba', partido: 'Moreno', ownerId: 'own1', estado: 'Disponible', ...alta,
    });
    // 1 contrato nuevo con los 5 garantes
    lote.set(doc(dbAdmin, 'contratos/conBig'), {
      numero: '900', propertyId: 'prBig', ownerId: 'own1', tenantId: 'ten1', tenantId2: 'ten2',
      guarantorId: 'gar1', guarantorIds: gIds, inicio: '2027-01-01', fin: '2028-12-31',
      moneda: 'ARS', alquilerActual: 500000, alquilerInicial: 500000, diaVencimiento: 10,
      tipoAumento: 'ICL', frecuencia: 3, proxAct: '2027-04-01', honorarios: { tipo: 'porcentaje', valor: 5 },
      estado: 'Activo', historial: [], entradaId: 'eBig', ...alta,
    });
    // 1 actualización de la entrada a confirmada
    lote.update(doc(dbAdmin, 'entradas/eBig'), {
      estado: 'confirmada',
      version: 3,
      confirmadoPor: 'admin1',
      confirmadoEn: serverTimestamp(),
      resultado: { contratoId: 'conBig', propertyId: 'prBig', ownerId: 'own1', tenantIds: ['ten1', 'ten2'], guarantorIds: gIds },
      ...firma('admin1'),
    });

    await assertSucceeds(lote.commit());

    // Una vez confirmada, nadie (ni empleado ni admin) puede editarla ni borrarla
    await assertFails(updateDoc(doc(como('emp1'), 'entradas/eBig'), { estado: 'borrador', version: 4, ...firma('emp1') }));
    await assertFails(updateDoc(doc(como('admin1'), 'entradas/eBig'), { estado: 'borrador', version: 4, ...firma('admin1') }));
    await assertFails(deleteDoc(doc(como('admin1'), 'entradas/eBig')));
  });
});
