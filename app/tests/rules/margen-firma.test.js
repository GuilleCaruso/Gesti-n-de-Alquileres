// Margen frente al límite de 1000 expresiones por escritura (ver margen.js) al cobrar y anular la firma en su peor caso:
// dos cuentas con los tres conceptos, y un contrato de antes (que además guarda lo pactado).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { anular, armar, cobrar, CONTRATO, DOS, sembrar } from './firma-ayuda.js';
import { medirMargen } from './margen.js';

const reglas = readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8');
const PISO = 110;
const { honorariosFirma, ...viejo } = CONTRATO;
const lote = (uid) => armar(uid, DOS, { contrato: viejo, pactado: { honorarios: 600000 } });
const casos = {
  'cobrar (empleado)': async (env) => { await sembrar(env, viejo); return () => cobrar(env, 'emp1', lote('emp1')); },
  'anular (empleado)': async (env) => { await sembrar(env, viejo); await cobrar(env, 'emp1', lote('emp1')); return () => anular(env, 'emp1', lote('emp1')); },
};

test('cobrar y anular la firma dejan libres al menos el piso de expresiones', async () => {
  const margenes = {};
  for (const coleccion of ['cobrosFirma', 'movimientos', 'pagos']) {
    for (const [nombre, caso] of Object.entries(casos)) margenes[`${coleccion}: ${nombre}`] = await medirMargen(reglas, caso, coleccion);
  }
  console.log('Expresiones libres:', margenes);
  expect(Math.min(...Object.values(margenes))).toBeGreaterThanOrEqual(PISO);
}, 600000);
