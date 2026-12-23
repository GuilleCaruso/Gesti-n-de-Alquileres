// Lo común de las pruebas de la red de seguridad (cortes, impresión, cerrar ventana, renovación y cálculos):
// arranca la app contra los emuladores, carga siempre los mismos datos ficticios y fija el reloj del navegador.
// Los datos se escriben directo en el emulador (sin pasar por las reglas), con ids y fechas fijas, para que el orden
// de las listas y lo impreso no cambien de una corrida a otra.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';

export { cuandoSeVea } from './esperas.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const AUTH = 'http://127.0.0.1:9099';
const FIRESTORE = 'http://127.0.0.1:8080';
const DOCS = `${FIRESTORE}/v1/projects/demo-caruso/databases/(default)/documents`;

// El "hoy" del navegador en estas pruebas: martes 15/12/2026 al mediodía.
export const AHORA = new Date('2026-12-15T12:00:00-03:00');
export const HOY = '2026-12-15';

export const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };
// Falla conocida: hoy no pasa y se sabe. La suite queda en verde; el día que pase, avisa (en rojo) para sacar la marca.
export const conocida = (n, c, motivo) => {
  if (!c) { console.log(`CONOCIDA ${n} — ${motivo}`); return; }
  console.log(`FALLA ${n} — ya se arregló: sacá la marca de falla conocida`);
  process.exitCode = 1;
};

// ---------- datos ficticios ----------
export const OPERACION_LARGA = 'ABCDEFGHIJ1234567890KLMNOPQRST0987654321'; // 40 caracteres
export const DIRECCION_LARGA = 'Avenida del Ejemplo de Nombre Muy Largo 2350, Torre 2, Piso 11, Departamento C';

const persona = (nombre, apellido, rol, extra = {}) => ({ nombre, apellido, roles: [rol], telefono: '11 0000-0000', ...extra });
const PERSONAS = {
  per01: persona('Ana', 'Ejemplo', 'Propietario', { dni: '10.000.000', email: 'ana.ejemplo@prueba.invalid' }),
  per02: persona('Maximiliano Sebastián', 'Prueba de Apellido Larguísimo', 'Propietario', { dni: '11.000.000', email: 'maximiliano.apellido.larguisimo@prueba.invalid' }),
  per03: persona('Bruno', 'Modelo', 'Propietario'),
  per11: persona('Juan', 'Prueba', 'Inquilino', { dni: '20.000.000' }),
  per12: persona('Mirta', 'Hipótesis', 'Inquilino'),
  per13: persona('Hugo', 'Falso', 'Inquilino'),
  per14: persona('Javier', 'Maqueta', 'Inquilino'),
  per15: persona('Karina', 'Boceto', 'Inquilino'),
  per16: persona('María de los Ángeles', 'Ensayo Supuesto Imaginario', 'Inquilino', { email: 'maria.ensayo.supuesto@prueba.invalid' }),
  per17: persona('Darío', 'Ficticio', 'Inquilino'),
  per18: persona('Elena', 'Muestra', 'Inquilino'),
  per21: persona('Fabián', 'Garante', 'Garante'),
};

const propiedad = (direccion, ownerId, extra = {}) => ({ direccion, localidad: 'Pueblo Prueba', tipo: 'Departamento', estado: 'Disponible', ownerId, ...extra });
const PROPIEDADES = {
  pro01: propiedad('Las Lilas 640, PB A', 'per01'),
  pro02: propiedad(DIRECCION_LARGA, 'per02', { localidad: 'Villa de los Ejemplos del Oeste' }),
  pro03: propiedad('Los Nogales 501', 'per01'),
  pro04: propiedad('Los Robles 78', 'per03'),
  pro05: propiedad('Las Tipas 31', 'per02'),
  pro06: propiedad('Los Ceibos 455, 2° B', 'per01'),
  pro07: propiedad('Los Jazmines 15', 'per03'),
  pro08: propiedad('Las Magnolias 87', 'per02'),
  pro09: propiedad('Las Camelias 72', 'per01'),
};

const contrato = (numero, propertyId, tenantId, extra = {}) => ({
  numero, propertyId, ownerId: PROPIEDADES[propertyId].ownerId, tenantId, estado: 'Activo', moneda: 'ARS', alquilerActual: 450000, alquilerInicial: 300000,
  inicio: '2025-03-01', fin: '2027-02-28', proxAct: '2027-03-01', frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10,
  honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 }, serviciosMes: 0, historial: [], deudaDesde: '2026-12', ...extra,
});
const CONTRATOS = {
  con01: contrato('101', 'pro01', 'per11', { proxAct: '2026-12-01', expensas: { aplica: true, monto: 45000 }, serviciosMes: 12000 }),
  con02: contrato('102', 'pro02', 'per16', { tenantId2: 'per18', guarantorId: 'per21', alquilerActual: 1250000, proxAct: '2026-12-01', expensas: { aplica: true, monto: 185000 } }),
  con03: contrato('103', 'pro03', 'per12', { alquilerActual: 90000, deudaDesde: '2026-10', proxAct: '2027-01-01' }),
  con04: contrato('104', 'pro04', 'per13', { alquilerActual: 450000, deudaDesde: '2026-11', proxAct: '2027-01-01', frecuencia: 6 }),
  con05: contrato('105', 'pro05', 'per14', { alquilerActual: 495000, deudaDesde: '2026-11', proxAct: '2027-01-01', tipoAumento: 'Personalizado', revisarAumento: true }),
  con06: contrato('106', 'pro06', 'per17', { alquilerActual: 1200, moneda: 'USD', tipoAumento: 'Fijo', pctFijo: 5, proxAct: '2027-01-01' }),
  // vencido sin renovar: octubre cobrado, noviembre y diciembre sin cobrar
  con07: contrato('107', 'pro07', 'per15', { alquilerActual: 400000, inicio: '2024-11-01', fin: '2026-10-31', deudaDesde: '2026-10', proxAct: '2026-12-01', frecuencia: 12 }),
  con08: contrato('108', 'pro08', 'per18', { alquilerActual: 380000, proxAct: '2026-12-01', frecuencia: 4, tipoAumento: 'IPC' }),
};

const cuenta = (nombre, tipo, orden, extra = {}) => ({ nombre, tipo, efectivo: tipo === 'efectivo', moneda: 'ARS', soloAdmin: false, activa: true, orden, ...extra });
const CUENTAS = {
  cta1: cuenta('Caja chica', 'efectivo', 1),
  cta2: cuenta('Caja grande', 'efectivo', 2, { soloAdmin: true }),
  cta3: cuenta('Banco de Ejemplo Cooperativo del Oeste', 'banco', 3),
  cta4: cuenta('Billetera de Prueba', 'billetera', 4),
  cta5: cuenta('Banco en dólares de prueba', 'banco', 5, { moneda: 'USD' }),
};

// Los cobros ya registrados. Los de diciembre con movimiento de caja llevan cuenta.
const cobro = (contractId, periodo, importe, extra = {}) => {
  const { cobros, expensas = 0, servicios = 0, moneda = 'ARS', ...resto } = extra;
  const total = importe + expensas + servicios;
  const lista = cobros || [{ monto: total, fecha: `${periodo}-05`, medio: 'Efectivo' }];
  const pagado = lista.reduce((s, x) => s + x.monto, 0);
  const ultimo = lista[lista.length - 1];
  return [`${contractId}_${periodo}`, { contractId, periodo, moneda, importe, expensas, servicios, vencimiento: `${periodo}-10`, pagado, estado: pagado >= total ? 'Pagado' : 'Parcial', fechaPago: ultimo.fecha, medio: ultimo.medio, cobros: lista, ...resto }];
};
const PAGOS = Object.fromEntries([
  cobro('con01', '2026-12', 450000, { expensas: 45000, servicios: 12000, cobros: [{ monto: 507000, fecha: '2026-12-05', medio: 'Efectivo', cuentaId: 'cta1', movimientoId: 'mov01' }] }),
  cobro('con02', '2026-12', 1250000, { expensas: 185000, cobros: [{ monto: 1435000, fecha: '2026-12-07', medio: 'Transferencia', operacion: OPERACION_LARGA, cuentaId: 'cta3', movimientoId: 'mov02' }] }),
  cobro('con06', '2026-12', 1200, { moneda: 'USD', cobros: [{ monto: 1200, fecha: '2026-12-09', medio: 'Transferencia', operacion: '0000123456', cuentaId: 'cta5', movimientoId: 'mov03' }] }),
  cobro('con08', '2026-12', 380000, { cobros: [{ monto: 200000, fecha: '2026-12-08', medio: 'Efectivo', cuentaId: 'cta1', movimientoId: 'mov04' }] }),
  cobro('con07', '2026-10', 400000),
  cobro('con04', '2026-11', 450000, { cobros: [{ monto: 450000, fecha: '2026-11-08', medio: 'Efectivo' }] }),
]);

const creado = { creadoPor: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', creadoEn: { __ts: '2026-11-20T15:00:00Z' } };
const movimiento = (cuentaId, tipo, monto, fecha, reparto, origen, extra = {}) => ({
  cuentaId, moneda: CUENTAS[cuentaId].moneda, soloAdmin: CUENTAS[cuentaId].soloAdmin, tipo, monto, fecha, reparto, origen, ...creado, ...extra,
});
const delCobro = (id, cuentaId, contractId, monto, fecha) => {
  const c = CONTRATOS[contractId];
  const honorarios = Math.round(monto * 0.05);
  return movimiento(cuentaId, 'ingreso', monto, fecha, [{ titular: 'prop:' + c.ownerId, monto: monto - honorarios }, { titular: 'honorarios', monto: honorarios }],
    { tipo: 'cobro', id: `${contractId}_2026-12`, detalle: `Alquiler – ${PROPIEDADES[c.propertyId].direccion}` }, { propertyId: c.propertyId, contractId, periodo: '2026-12' });
};
const MOVIMIENTOS = {
  mov00: movimiento('cta1', 'ingreso', 100000, '2026-10-01', [{ titular: 'sinAsignar', monto: 100000 }], { tipo: 'saldoInicial', id: 'cta1', detalle: 'Saldo inicial' }),
  mov01: delCobro('mov01', 'cta1', 'con01', 507000, '2026-12-05'),
  mov02: delCobro('mov02', 'cta3', 'con02', 1435000, '2026-12-07'),
  mov03: delCobro('mov03', 'cta5', 'con06', 1200, '2026-12-09'),
  mov04: delCobro('mov04', 'cta1', 'con08', 200000, '2026-12-08'),
  mov05: movimiento('cta3', 'egreso', 18500, '2026-12-10', [{ titular: 'prop:per01', monto: 18500 }], { tipo: 'gasto', id: 'gas01', detalle: 'Luz – Las Lilas 640, PB A' }, { propertyId: 'pro01', contractId: 'con01', periodo: '2026-12' }),
  mov06: movimiento('cta4', 'egreso', 18500, '2026-12-11', [{ titular: 'sinAsignar', monto: 18500 }], { tipo: 'gasto', id: 'gas02', detalle: 'Agua – gasto de prueba' }, { propertyId: 'pro03', contractId: 'con03', periodo: '2026-12' }),
};

const gasto = (propertyId, contractId, tipo, monto, fecha, cuentaId, movimientoId, extra = {}) => ({
  propertyId, ownerId: PROPIEDADES[propertyId].ownerId, contractId, tipo, detalle: '', monto, moneda: 'ARS', fecha, cuentaId, movimientoId, aCargo: 'propietario', obs: '', ...creado, ...extra,
});
const GASTOS = {
  gas01: gasto('pro01', 'con01', 'Luz', 18500, '2026-12-10', 'cta3', 'mov05', { detalle: 'Factura de luz de las partes comunes del edificio' }),
  gas02: gasto('pro03', 'con03', 'Agua', 18500, '2026-12-11', 'cta4', 'mov06'),
};

const arreglo = (propertyId, descripcion, extra = {}) => ({
  propertyId, ownerId: PROPIEDADES[propertyId].ownerId, contractId: null, descripcion, especialista: 'Especialista de Prueba', urgente: false, etapa: 'Pendiente', costo: 25000,
  moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: '2026-12-05', obs: '', historial: [], ...creado, ...extra,
});
const ARREGLOS = {
  arr01: arreglo('pro01', 'Sin gas desde ayer: revisar la conexión del calefón y avisar al inquilino cuando esté resuelto', { urgente: true }),
  arr02: arreglo('pro02', 'Humedad en el dormitorio', { etapa: 'En curso' }),
  arr03: arreglo('pro01', 'Cambio de la cerradura de la puerta de entrada del edificio', { etapa: 'Arreglado', fechaArreglado: '2026-12-07' }),
  arr04: arreglo('pro02', 'Pintura', { etapa: 'Arreglado', fechaArreglado: '2026-12-07', tuvoPago: true }),
};

// ---------- emuladores ----------
const valor = (v) => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(valor) } };
  if (v.__ts) return { timestampValue: v.__ts };
  return { mapValue: { fields: campos(v) } };
};
const campos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, valor(v)]));

export async function escribir(ruta, data) {
  const r = await fetch(`${DOCS}/${ruta}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: campos(data) }) });
  if (!r.ok) throw new Error(`No se pudo cargar ${ruta}: ${await r.text()}`);
}

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

async function cargarDatos() {
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadaRed1');
  await escribir('usuarios/empleadaRed1', { nombre: 'Laura', email: 'laura@test.com', rol: 'empleado', activo: true });
  const colecciones = { personas: PERSONAS, propiedades: PROPIEDADES, contratos: CONTRATOS, pagos: PAGOS, cuentas: CUENTAS, movimientos: MOVIMIENTOS, serviciosPagados: GASTOS, arreglos: ARREGLOS };
  for (const [nombre, documentos] of Object.entries(colecciones)) {
    await Promise.all(Object.entries(documentos).map(([id, data]) => escribir(`${nombre}/${id}`, data)));
  }
  await escribir('config/caja', { fechaArranque: '2026-10-01' });
  await escribir('config/indices', { ICL: 7.5, IPC: 6 });
}

// Deja la base de prueba vacía, carga los datos y arranca la app y el navegador.
// `bloquearFuentes`: sin las tipografías de Google, para que una captura no dependa de la red.
export async function arrancar({ puerto, viewport = { width: 1366, height: 768 }, bloquearFuentes = false }) {
  const base = `http://127.0.0.1:${puerto}/`;
  const vite = spawn(process.execPath, [VITE_BIN, '--port', String(puerto), '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
  let navegador = null;
  const cerrar = async () => { if (navegador) await navegador.close(); vite.kill(); };
  try {
    await fetch(`${AUTH}/emulator/v1/projects/demo-caruso/accounts`, { method: 'DELETE' });
    await fetch(`${FIRESTORE}/emulator/v1/projects/demo-caruso/databases/(default)/documents`, { method: 'DELETE' });
    let arriba = false;
    for (let i = 0; i < 60 && !arriba; i++) { try { await fetch(base); arriba = true; } catch { await new Promise((r) => setTimeout(r, 500)); } }
    if (!arriba) throw new Error('Vite no arrancó en ' + base);
    await cargarDatos();
    navegador = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  } catch (e) { await cerrar(); throw e; }

  const errores = [];
  const nueva = async (quien = 'admin', ahora = AHORA) => {
    const ctx = await navegador.newContext({ timezoneId: ZONA, locale: 'es-AR', viewport });
    await ctx.addInitScript(() => { window.print = () => {}; window.open = () => {}; });
    if (bloquearFuentes) await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const pg = await ctx.newPage();
    await pg.clock.setFixedTime(ahora);
    pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(base);
    const [email, clave] = quien === 'admin' ? ['guillermo@test.com', 'clave-admin-1'] : ['laura@test.com', 'clave-emp-1'];
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    await pg.waitForSelector('.page-title:has-text("Hola")');
    return pg;
  };
  return { nueva, errores, cerrar };
}

// Cambia de pantalla y espera a que deje de decir "Cargando…" y a que la tabla no cambie más.
export async function ir(pg, ruta) {
  await pg.evaluate((r) => { location.hash = r; }, ruta);
  await quieta(pg);
}
export async function quieta(pg) {
  let antes = null;
  for (let i = 0; i < 40; i++) {
    await pg.waitForTimeout(250);
    const ahora = await pg.evaluate(() => document.getElementById('view').innerHTML);
    if (ahora === antes && !ahora.includes('Cargando…')) return;
    antes = ahora;
  }
  throw new Error('La pantalla no terminó de cargar: ' + await pg.evaluate(() => location.hash));
}

// se cierra sin pasar por la app: las pruebas no dependen de cómo se cierre una ventana
export const cerrarVentana = (pg) => pg.evaluate(() => document.getElementById('modalOverlay').classList.remove('show'));
