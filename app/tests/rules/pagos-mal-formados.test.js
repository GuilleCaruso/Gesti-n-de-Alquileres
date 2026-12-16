// Qué hace la regla de `pagos` con datos mal formados. Se fija lo que hace HOY (aunque a veces sorprenda),
// para que simplificar la regla (ver docs/notas/2026-12-15-reglas-pagos-margen.md) no cambie ninguna respuesta.
// Cada caso: [nombre, quién escribe, doc que ya había (o null), datos nuevos, movimientos que nacen en el lote, opciones]. El resultado esperado está en ESPERADO.
// Para ver lo que da una versión de las reglas sin comparar: DESCUBRIR=1 npm run test:rules
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, writeBatch, serverTimestamp } from 'firebase/firestore';

let env;
const ID = 'c1_2026-12';
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-caruso-malformados',
    firestore: { rules: readFileSync(process.env.MEDIR_REGLAS || resolve(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });

const hoy = () => new Date();
const movDe = (uid, extra = {}) => ({ cuentaId: 'chica', moneda: 'ARS', tipo: 'ingreso', monto: 100, soloAdmin: false, creadoPor: uid, fecha: '2026-12-05', creadoEn: serverTimestamp(),
  reparto: [{ titular: 'sinAsignar', monto: 100 }], origen: { tipo: 'cobro', id: ID }, ...extra });
const doc0 = (cobros, extra = {}) => ({ contractId: 'c1', periodo: '2026-12', estado: 'Parcial', pagado: 100, cobros, ...extra });
const cm = (extra = {}, id = 'm0') => ({ fecha: '2026-12-05', monto: 100, medio: 'Efectivo', cuentaId: 'chica', movimientoId: id, ...extra }); // cobro con movimiento
const sm = (extra = {}) => ({ fecha: '2026-11-30', monto: 100, medio: 'Efectivo', ...extra }); // cobro sin movimiento (anterior a la caja)
const sinClave = (obj, k) => { const o = { ...obj }; delete o[k]; return o; };

// [nombre, uid, antes, despues, nuevos, opciones]
const casos = [
  // `cobros` que no es lista
  ['cobros es un texto', 'emp1', null, doc0('x', { pagado: 0 }), []],
  ['cobros es un número', 'emp1', null, doc0(5, { pagado: 0 }), []],
  ['cobros es un mapa', 'emp1', null, doc0({}, { pagado: 0 }), []],
  ['cobros es null', 'emp1', null, doc0(null, { pagado: 0 }), []],
  ['cobros es true', 'emp1', null, doc0(true, { pagado: 0 }), []],
  ['cobros falta, pagado 0', 'emp1', null, sinClave(doc0([], { pagado: 0 }), 'cobros'), []],
  ['cobros falta, pagado falta', 'emp1', null, sinClave(sinClave(doc0([]), 'cobros'), 'pagado'), []],
  ['cobros lista vacía, pagado falta', 'emp1', null, sinClave(doc0([]), 'pagado'), []],
  // elementos que no son cobros
  ['un cobro es un número', 'emp1', null, doc0([5], { pagado: 0 }), []],
  ['un cobro es un texto', 'emp1', null, doc0(['x'], { pagado: 0 }), []],
  ['un cobro es null', 'emp1', null, doc0([null], { pagado: 0 }), []],
  ['un cobro es un mapa vacío', 'admin1', null, doc0([{}], { pagado: 0 }), []],
  // monto
  ['con movimiento: monto falta', 'emp1', null, doc0([sinClave(cm(), 'monto')], { pagado: 0 }), ['m0']],
  ['con movimiento: monto es texto', 'emp1', null, doc0([cm({ monto: '100' })]), ['m0']],
  ['con movimiento: monto negativo', 'emp1', null, doc0([cm({ monto: -100 })], { pagado: -100 }), ['m0']],
  ['con movimiento: monto negativo y movimiento negativo', 'emp1', null, doc0([cm({ monto: -100 })], { pagado: -100 }), [['m0', { monto: -100 }]]],
  ['con movimiento: monto null', 'emp1', null, doc0([cm({ monto: null })], { pagado: 0 }), ['m0']],
  ['con movimiento: monto true', 'emp1', null, doc0([cm({ monto: true })], { pagado: 0 }), ['m0']],
  ['con movimiento: monto NaN', 'emp1', null, doc0([cm({ monto: NaN })], { pagado: NaN }), ['m0']],
  ['con movimiento: monto Infinity', 'emp1', null, doc0([cm({ monto: Infinity })], { pagado: Infinity }), [['m0', { monto: Infinity }]]],
  ['con movimiento: monto 0 y movimiento 0', 'emp1', null, doc0([cm({ monto: 0 })], { pagado: 0 }), [['m0', { monto: 0 }]]],
  ['con movimiento: monto con 3 decimales dentro de la tolerancia', 'emp1', null, doc0([cm({ monto: 100.004 })], { pagado: 100.004 }), ['m0']],
  ['con movimiento: monto con diferencia de 1 centavo', 'emp1', null, doc0([cm({ monto: 100.011 })], { pagado: 100.011 }), ['m0']],
  ['sin movimiento: monto falta', 'admin1', null, doc0([sinClave(sm(), 'monto')], { pagado: 0 }), []],
  ['sin movimiento: monto es texto', 'admin1', null, doc0([sm({ monto: '100' })]), []],
  ['sin movimiento: monto negativo', 'admin1', null, doc0([sm({ monto: -1 })], { pagado: -1 }), []],
  ['sin movimiento: monto null', 'admin1', null, doc0([sm({ monto: null })], { pagado: 0 }), []],
  ['sin movimiento: monto NaN', 'admin1', null, doc0([sm({ monto: NaN })], { pagado: NaN }), []],
  ['sin movimiento: monto Infinity', 'admin1', null, doc0([sm({ monto: Infinity })], { pagado: Infinity }), []],
  ['sin movimiento: monto 1e12', 'admin1', null, doc0([sm({ monto: 1e12 })], { pagado: 1e12 }), []],
  ['sin movimiento: monto justo bajo el tope', 'admin1', null, doc0([sm({ monto: 999999999999 })], { pagado: 999999999999 }), []],
  ['sin movimiento: monto 0', 'admin1', null, doc0([sm({ monto: 0 })], { pagado: 0 }), []],
  // movimientoId
  ['movimientoId vacío', 'emp1', null, doc0([cm({}, '')]), []],
  ['movimientoId vacío, administrador', 'admin1', null, doc0([cm({}, '')]), []],
  ['movimientoId es un número', 'emp1', null, doc0([cm({ movimientoId: 5 })]), []],
  ['movimientoId es true', 'emp1', null, doc0([cm({ movimientoId: true })]), []],
  ['movimientoId es un mapa', 'emp1', null, doc0([cm({ movimientoId: {} })]), []],
  ['movimientoId es una lista', 'emp1', null, doc0([cm({ movimientoId: [] })]), []],
  ['movimientoId null explícito, administrador (como sin movimiento)', 'admin1', null, doc0([sm({ movimientoId: null })]), []],
  ['movimientoId null explícito, empleado con caja', 'emp1', null, doc0([sm({ movimientoId: null })]), []],
  ['dos movimientoId null explícitos juntos, administrador', 'admin1', null, doc0([sm({ movimientoId: null }), sm({ movimientoId: null })], { pagado: 200 }), []],
  ['dos cobros sin la clave movimientoId juntos, administrador', 'admin1', null, doc0([sm(), sm()], { pagado: 200 }), []],
  ['movimientoId que no existe', 'emp1', null, doc0([cm({}, 'fantasma')]), []],
  ['con movimientoId pero sin cuentaId', 'emp1', null, doc0([sinClave(cm(), 'cuentaId')]), ['m0']],
  ['con movimientoId y cuentaId de otro tipo', 'emp1', null, doc0([cm({ cuentaId: 5 })]), ['m0']],
  // un movimientoId numérico contra un cobro sin la clave (el valor por defecto es la posición en la lista)
  ['dos ya cargados; agrega un movimientoId numérico 3 y uno sin movimiento', 'admin1', doc0([sm(), sm()], { pagado: 200 }), doc0([sm(), sm(), cm({ movimientoId: 3 }), sm()], { pagado: 400 }), ['3']],
  ['dos ya cargados; agrega un movimientoId numérico 1 y uno sin movimiento', 'admin1', doc0([sm(), sm()], { pagado: 200 }), doc0([sm(), sm(), cm({ movimientoId: 1 }), sm()], { pagado: 400 }), ['1']],
  // el mismo valor como número y como texto
  ['dos cobros con el mismo movimiento, uno como número y otro como texto', 'admin1', null, doc0([cm({ movimientoId: 100 }), cm({}, '100')], { pagado: 200 }), ['100']],
  // fecha
  ['fecha con formato bueno pero imposible (con movimiento)', 'emp1', null, doc0([cm({ fecha: '2026-13-45' })]), ['m0']],
  ['fecha con barras', 'emp1', null, doc0([cm({ fecha: '5/12/2026' })]), ['m0']],
  ['fecha es un número', 'emp1', null, doc0([cm({ fecha: 20261205 })]), ['m0']],
  ['fecha es null', 'emp1', null, doc0([cm({ fecha: null })]), ['m0']],
  ['fecha falta', 'emp1', null, doc0([sinClave(cm(), 'fecha')]), ['m0']],
  ['fecha con mes 00', 'emp1', null, doc0([cm({ fecha: '2026-00-10' })]), ['m0']],
  ['fecha con mes 12 y día 32', 'emp1', null, doc0([cm({ fecha: '2026-12-32' })]), ['m0']],
  ['fecha con día 00', 'emp1', null, doc0([cm({ fecha: '2026-12-00' })]), ['m0']],
  ['fecha 31 de febrero (límite aceptado)', 'emp1', null, doc0([cm({ fecha: '2026-02-31' })]), ['m0']],
  ['fecha con hora', 'emp1', null, doc0([cm({ fecha: '2026-12-05T10:00' })]), ['m0']],
  ['fecha con texto atrás', 'emp1', null, doc0([cm({ fecha: 'x2026-12-05' })]), ['m0']],
  ['fecha con salto de línea al final', 'emp1', null, doc0([cm({ fecha: '2026-12-05\n' })]), ['m0']],
  ['fecha imposible sin movimiento, anterior al arranque', 'admin1', null, doc0([sm({ fecha: '2026-00-00' })]), []],
  ['fecha es un número sin movimiento', 'admin1', null, doc0([sm({ fecha: 20261105 })]), []],
  ['fecha falta sin movimiento', 'admin1', null, doc0([sinClave(sm(), 'fecha')]), []],
  ['fecha igual a la de arranque sin movimiento', 'admin1', null, doc0([sm({ fecha: '2026-12-01' })]), []],
  // pagado
  ['pagado es un texto', 'emp1', null, doc0([cm()], { pagado: '100' }), ['m0']],
  ['pagado es null', 'emp1', null, doc0([cm()], { pagado: null }), ['m0']],
  ['pagado falta con un cobro', 'emp1', null, sinClave(doc0([cm()]), 'pagado'), ['m0']],
  ['pagado es true', 'emp1', null, doc0([cm()], { pagado: true }), ['m0']],
  ['pagado es NaN', 'emp1', null, doc0([cm()], { pagado: NaN }), ['m0']],
  ['pagado es una lista', 'emp1', null, doc0([cm()], { pagado: [100] }), ['m0']],
  ['pagado con 4 milésimas de diferencia', 'emp1', null, doc0([cm()], { pagado: 100.004 }), ['m0']],
  ['pagado con 5 milésimas de diferencia', 'emp1', null, doc0([cm()], { pagado: 100.005 }), ['m0']],
  ['pagado con 1 centavo de diferencia', 'emp1', null, doc0([cm()], { pagado: 100.01 }), ['m0']],
  ['pagado sin cobros y distinto de 0', 'emp1', null, doc0([], { pagado: 1 }), []],
  ['pagado correcto con un cobro', 'emp1', null, doc0([cm()]), ['m0']],
  // campos de más y del contrato
  ['un cobro con campos de más', 'emp1', null, doc0([cm({ operacion: 'A1', adelanto: 5, otro: { x: 1 } })]), ['m0']],
  ['el mes con campos de más', 'emp1', null, doc0([cm()], { cosa: 1 }), ['m0']],
  ['contractId no es texto', 'emp1', null, doc0([], { contractId: 5, pagado: 0 }), []],
  ['periodo no es texto', 'emp1', null, doc0([], { periodo: 5, pagado: 0 }), []],
  // lo que ya había mal formado en la base (datos viejos) y se toca
  ['existente sin cobros: se cambia el estado', 'emp1', { contractId: 'c1', periodo: '2026-12' }, { contractId: 'c1', periodo: '2026-12', estado: 'Pendiente' }, []],
  ['existente con cobros texto: se deja igual', 'emp1', doc0('x', { pagado: 0 }), doc0('x', { pagado: 0, estado: 'otro' }), []],
  ['existente con cobros texto: se pasa a lista vacía', 'emp1', doc0('x', { pagado: 0 }), doc0([], { pagado: 0 }), []],
  ['existente con cobro sin monto: se agrega uno', 'emp1', doc0([sinClave(cm(), 'monto')], { pagado: 0 }), doc0([sinClave(cm(), 'monto'), cm({}, 'm1')], { pagado: 100 }), ['m1'], { movs: ['m0'] }],
  ['existente con cobro sin monto: se quita', 'emp1', doc0([sinClave(cm(), 'monto')], { pagado: 0 }), doc0([], { pagado: 0 }), [], { movs: ['m0'], anular: ['m0'] }],
  ['existente con cobro sin monto: se deja igual', 'emp1', doc0([sinClave(cm(), 'monto')], { pagado: 0 }), doc0([sinClave(cm(), 'monto')], { pagado: 0, estado: 'otro' }), [], { movs: ['m0'] }],
  ['existente con pagado de texto: se deja igual', 'emp1', doc0([cm()], { pagado: '100' }), doc0([cm()], { pagado: '100' }), [], { movs: ['m0'] }],
  ['existente con pagado que no cuadra: se agrega uno bien cargado', 'emp1', doc0([cm()], { pagado: 5 }), doc0([cm(), cm({}, 'm1')], { pagado: 200 }), ['m1'], { movs: ['m0'] }],
  ['existente con pagado que no cuadra: se deja igual', 'emp1', doc0([cm()], { pagado: 5 }), doc0([cm()], { pagado: 5 }), [], { movs: ['m0'] }],
  ['existente con cobros: se cambia el primero', 'emp1', doc0([cm()]), doc0([cm({ monto: 50 })], { pagado: 50 }), [], { movs: ['m0'] }],
  // quitar
  ['quitar un cobro con movimientoId vacío', 'emp1', doc0([cm({}, '')]), doc0([], { pagado: 0 }), []],
  ['quitar un cobro con movimientoId numérico', 'emp1', doc0([cm({ movimientoId: 5 })]), doc0([], { pagado: 0 }), []],
  ['quitar un cobro con movimientoId null explícito', 'emp1', doc0([sm({ movimientoId: null })]), doc0([], { pagado: 0 }), []],
  ['quitar un cobro sin movimiento, empleado', 'emp1', doc0([sm()]), doc0([], { pagado: 0 }), []],
  ['quitar un cobro sin movimiento, administrador', 'admin1', doc0([sm()]), doc0([], { pagado: 0 }), []],
  ['sin caja: quitar un cobro sin movimiento, empleado', 'emp1', doc0([sm()]), doc0([], { pagado: 0 }), [], { sinCaja: true }],
  ['quitar un cobro cuyo movimiento no existe', 'emp1', doc0([cm({}, 'fantasma')]), doc0([], { pagado: 0 }), []],
  ['quitar un cobro con el movimiento sin anular', 'emp1', doc0([cm()]), doc0([], { pagado: 0 }), [], { movs: ['m0'] }],
  ['quitar un cobro anulando su movimiento', 'emp1', doc0([cm()]), doc0([], { pagado: 0 }), [], { movs: ['m0'], anular: ['m0'] }],
  ['quitar con pagado que no cuadra', 'emp1', doc0([cm(), cm({}, 'm1')], { pagado: 200 }), doc0([cm()], { pagado: 200 }), [], { movs: ['m0', 'm1'], anular: ['m1'] }],
  ['quitar con pagado de texto', 'emp1', doc0([cm(), cm({}, 'm1')], { pagado: 200 }), doc0([cm()], { pagado: '100' }), [], { movs: ['m0', 'm1'], anular: ['m1'] }],
  // sin la caja configurada
  ['sin caja: cobro sin movimiento del empleado', 'emp1', null, doc0([sm({ fecha: '2026-12-05' })]), [], { sinCaja: true }],
  ['sin caja: cobro sin movimiento sin monto', 'emp1', null, doc0([sinClave(sm(), 'monto')], { pagado: 0 }), [], { sinCaja: true }],
  ['sin caja: cobro sin movimiento con fecha rara', 'emp1', null, doc0([sm({ fecha: 5 })]), [], { sinCaja: true }],
  ['sin caja: cobro sin movimiento con monto de texto', 'emp1', null, doc0([sm({ monto: '100' })]), [], { sinCaja: true }],
  ['caja sin fecha de arranque: administrador sin movimiento', 'admin1', null, doc0([sm({ fecha: '2030-01-01' })]), [], { cajaSinArranque: true }],
  ['caja con fecha de arranque de otro tipo: administrador sin movimiento', 'admin1', null, doc0([sm()]), [], { arranque: 5 }],
];

// lo que hace la regla de hoy con cada caso (true = la base lo permite)
const ESPERADO = {
  "cobros es un texto": false,
  "cobros es un número": false,
  "cobros es un mapa": false,
  "cobros es null": false,
  "cobros es true": false,
  "cobros falta, pagado 0": true,
  "cobros falta, pagado falta": true,
  "cobros lista vacía, pagado falta": true,
  "un cobro es un número": false,
  "un cobro es un texto": false,
  "un cobro es null": false,
  "un cobro es un mapa vacío": false,
  "con movimiento: monto falta": false,
  "con movimiento: monto es texto": false,
  "con movimiento: monto negativo": false,
  "con movimiento: monto negativo y movimiento negativo": false,
  "con movimiento: monto null": false,
  "con movimiento: monto true": false,
  "con movimiento: monto NaN": false,
  "con movimiento: monto Infinity": false,
  "con movimiento: monto 0 y movimiento 0": false,
  "con movimiento: monto con 3 decimales dentro de la tolerancia": true,
  "con movimiento: monto con diferencia de 1 centavo": true,
  "sin movimiento: monto falta": false,
  "sin movimiento: monto es texto": false,
  "sin movimiento: monto negativo": false,
  "sin movimiento: monto null": false,
  "sin movimiento: monto NaN": false,
  "sin movimiento: monto Infinity": false,
  "sin movimiento: monto 1e12": false,
  "sin movimiento: monto justo bajo el tope": true,
  "sin movimiento: monto 0": true,
  "movimientoId vacío": false,
  "movimientoId vacío, administrador": false,
  "movimientoId es un número": false,
  "movimientoId es true": false,
  "movimientoId es un mapa": false,
  "movimientoId es una lista": false,
  "movimientoId null explícito, administrador (como sin movimiento)": true,
  "movimientoId null explícito, empleado con caja": false,
  "dos movimientoId null explícitos juntos, administrador": false,
  "dos cobros sin la clave movimientoId juntos, administrador": true,
  "movimientoId que no existe": false,
  "con movimientoId pero sin cuentaId": false,
  "con movimientoId y cuentaId de otro tipo": false,
  "fecha con formato bueno pero imposible (con movimiento)": false,
  "fecha con barras": false,
  "fecha es un número": false,
  "fecha es null": false,
  "fecha falta": false,
  "fecha con mes 00": false,
  "fecha con mes 12 y día 32": false,
  "fecha con día 00": false,
  "fecha 31 de febrero (límite aceptado)": true,
  "fecha con hora": false,
  "fecha con texto atrás": false,
  "fecha con salto de línea al final": false,
  "fecha imposible sin movimiento, anterior al arranque": false,
  "fecha es un número sin movimiento": false,
  "fecha falta sin movimiento": false,
  "fecha igual a la de arranque sin movimiento": false,
  "pagado es un texto": false,
  "pagado es null": false,
  "pagado falta con un cobro": false,
  "pagado es true": false,
  "pagado es NaN": false,
  "pagado es una lista": false,
  "pagado con 4 milésimas de diferencia": true,
  "pagado con 5 milésimas de diferencia": true,
  "pagado con 1 centavo de diferencia": false,
  "pagado sin cobros y distinto de 0": false,
  "pagado correcto con un cobro": true,
  "un cobro con campos de más": true,
  "el mes con campos de más": true,
  "contractId no es texto": false,
  "periodo no es texto": false,
  "existente sin cobros: se cambia el estado": true,
  "existente con cobros texto: se deja igual": false,
  "existente con cobros texto: se pasa a lista vacía": false,
  "existente con cobro sin monto: se agrega uno": false,
  "existente con cobro sin monto: se quita": true,
  "existente con cobro sin monto: se deja igual": false,
  "existente con pagado de texto: se deja igual": false,
  "existente con pagado que no cuadra: se agrega uno bien cargado": true,
  "existente con pagado que no cuadra: se deja igual": false,
  "existente con cobros: se cambia el primero": false,
  "quitar un cobro con movimientoId vacío": false,
  "quitar un cobro con movimientoId numérico": true,
  "quitar un cobro con movimientoId null explícito": false,
  "quitar un cobro sin movimiento, empleado": false,
  "quitar un cobro sin movimiento, administrador": true,
  "sin caja: quitar un cobro sin movimiento, empleado": true,
  "quitar un cobro cuyo movimiento no existe": true,
  "quitar un cobro con el movimiento sin anular": false,
  "quitar un cobro anulando su movimiento": true,
  "quitar con pagado que no cuadra": false,
  "quitar con pagado de texto": false,
  "sin caja: cobro sin movimiento del empleado": true,
  "sin caja: cobro sin movimiento sin monto": false,
  "sin caja: cobro sin movimiento con fecha rara": false,
  "sin caja: cobro sin movimiento con monto de texto": false,
  "caja sin fecha de arranque: administrador sin movimiento": true,
  "caja con fecha de arranque de otro tipo: administrador sin movimiento": false,
  "dos ya cargados; agrega un movimientoId numérico 3 y uno sin movimiento": false,
  "dos ya cargados; agrega un movimientoId numérico 1 y uno sin movimiento": false,
  "dos cobros con el mismo movimiento, uno como número y otro como texto": false,
};

beforeEach(async () => {
  await env.clearFirestore();
});

async function correr([, uid, antes, despues, nuevos, op = {}]) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'usuarios/admin1'), { rol: 'admin', activo: true });
    await setDoc(doc(db, 'usuarios/emp1'), { rol: 'empleado', activo: true });
    await setDoc(doc(db, 'cuentas/chica'), { nombre: 'Caja chica', tipo: 'efectivo', moneda: 'ARS', efectivo: true, soloAdmin: false, activa: true });
    if (!op.sinCaja) await setDoc(doc(db, 'config/caja'), op.cajaSinArranque ? { otro: 1 } : { fechaArranque: 'arranque' in op ? op.arranque : '2026-12-01' });
    if (antes) await setDoc(doc(db, 'pagos/' + ID), antes);
    for (const m of op.movs || []) await setDoc(doc(db, 'movimientos/' + m), { ...movDe('emp1'), creadoEn: hoy() });
  });
  const db = env.authenticatedContext(uid).firestore();
  const b = writeBatch(db);
  b.set(doc(db, 'pagos/' + ID), despues);
  for (const n of nuevos) { const [m, extra] = Array.isArray(n) ? n : [n, {}]; b.set(doc(db, 'movimientos/' + m), movDe(uid, extra)); }
  for (const m of op.anular || []) b.update(doc(db, 'movimientos/' + m), { anulado: { por: uid, en: serverTimestamp(), motivo: 'x' } });
  // algunos valores raros (NaN, infinitos) hacen que el emulador conteste "error de aplicación" después de reintentar mucho: no es un permiso
  const lento = new Promise((r) => setTimeout(() => r(false), 8000));
  return Promise.race([b.commit().then(() => true, () => false), lento]);
}

describe('pagos: datos mal formados (se fija lo que hace la regla)', () => {
  test('los nombres de los casos no se repiten', () => {
    const nombres = casos.map((c) => c[0]);
    expect(new Set(nombres).size).toBe(nombres.length);
  });
  if (process.env.DESCUBRIR) {
    test('descubrir', async () => {
      const salida = [];
      for (const c of casos) { await env.clearFirestore(); salida.push(`  ${JSON.stringify(c[0])}: ${await correr(c)},`); }
      console.log('ESPERADO_INICIO\n' + salida.join('\n') + '\nESPERADO_FIN');
    }, 600000);
  } else {
    test.each(casos.map((c) => [c[0], c]))('%s', async (nombre, c) => {
      expect(nombre in ESPERADO, 'falta el resultado esperado de este caso').toBe(true);
      expect(await correr(c)).toBe(ESPERADO[nombre]);
    }, 20000);
  }
});
