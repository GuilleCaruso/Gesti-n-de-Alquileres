// Margen de las reglas de `arreglos` y de su movimiento frente al límite de 1000 expresiones (ver margen.js).
// Falla si pagar al técnico o anular el pago, en su peor caso (empleado, caja chica, a cargo del inquilino), deja menos libres que el piso.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { deleteField, doc, setDoc, updateDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { medirMargen } from './margen.js';

const reglas = readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8');
const PISO = 320;

const historial = [{ etapa: 'Pendiente', fecha: '2026-12-01', por: 'emp1' }, { etapa: 'En curso', fecha: '2026-12-02', por: 'emp1' }, { etapa: 'Arreglado', fecha: '2026-12-04', por: 'emp1' }];
const aPagar = { tuvoPago: true, propertyId: 'pr1', ownerId: 'ana', contractId: null, descripcion: 'Pérdida', especialista: '', urgente: false, etapa: 'Arreglado', costo: null, moneda: 'ARS', pagaQuien: 'propietario',
  fechaAviso: '2026-12-01', fechaArreglado: '2026-12-04', obs: '', historial, creadoPor: 'emp1' };
const paso = (etapa) => ({ etapa, fecha: '2026-12-05', por: 'emp1' });
const pago = { fechaPago: '2026-12-05', costo: 100, especialista: 'x', cuentaId: 'chica', movimientoId: 'm', pagaQuien: 'inquilino', contractId: 'c1', periodoCargo: '2026-12', historial: [...historial, paso('Pago al técnico')] };
const movimiento = () => ({ cuentaId: 'chica', moneda: 'ARS', tipo: 'egreso', monto: 100, soloAdmin: false, creadoPor: 'emp1', fecha: '2026-12-05', creadoEn: serverTimestamp(), reparto: [{ titular: 'prop:ana', monto: 100 }], origen: { tipo: 'arreglo', id: 'a1' } });

const escenario = (pagado, escribir) => async (env) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'usuarios/emp1'), { rol: 'empleado', activo: true });
    await setDoc(doc(db, 'cuentas/chica'), { nombre: 'Caja chica', tipo: 'efectivo', moneda: 'ARS', efectivo: true, soloAdmin: false, activa: true });
    await setDoc(doc(db, 'pagos/c1_2026-12'), { contractId: 'c1', periodo: '2026-12', pagado: 0, cobros: [] });
    await setDoc(doc(db, 'arreglos/a1'), aPagar);
    if (pagado) {
      await updateDoc(doc(db, 'arreglos/a1'), pago);
      await setDoc(doc(db, 'movimientos/m'), movimiento());
    }
  });
  return () => {
    const db = env.authenticatedContext('emp1').firestore();
    const lote = writeBatch(db);
    escribir(lote, (ruta) => doc(db, ruta));
    return lote.commit();
  };
};
const casos = {
  pagar: escenario(false, (lote, en) => { lote.update(en('arreglos/a1'), pago); lote.set(en('movimientos/m'), movimiento()); }),
  'anular el pago': escenario(true, (lote, en) => {
    lote.update(en('arreglos/a1'), { movimientoId: deleteField(), cuentaId: deleteField(), fechaPago: deleteField(), periodoCargo: deleteField(), historial: [...pago.historial, paso('Pago anulado')], tuvoPago: true });
    lote.update(en('movimientos/m'), { anulado: { por: 'emp1', en: serverTimestamp(), motivo: 'x' } });
  }),
};

test('pagar al técnico y anular el pago dejan libres al menos el piso de expresiones', async () => {
  const margenes = {};
  for (const [nombre, caso] of Object.entries(casos)) for (const coleccion of ['arreglos', 'movimientos']) margenes[`${nombre} · ${coleccion}`] = await medirMargen(reglas, caso, coleccion);
  console.log('Expresiones libres:', margenes);
  expect(Math.min(...Object.values(margenes))).toBeGreaterThanOrEqual(PISO);
}, 300000);
