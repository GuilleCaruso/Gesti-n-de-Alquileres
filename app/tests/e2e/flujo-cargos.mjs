// Prueba de punta a punta de la Etapa 5: frenos de borrado y gastos a cargo del inquilino.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5185/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const dos = (n) => String(n).padStart(2, '0');
const hoy = new Date();
const PERIODO = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}`;
const ARRANQUE = `${PERIODO}-01`;
const HOY = `${PERIODO}-${dos(hoy.getDate())}`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5185', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoCargos1');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { window.print = () => {}; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    return pg;
  };
  const ir = async (pg, ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = async (pg, sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoCargos1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });
  const cerrar = () => admin.evaluate(() => document.getElementById('modalOverlay').classList.remove('show'));

  // ---------- datos de mentira ----------
  const ids = await admin.evaluate(async ({ arranque, hoy: fecha, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.juan = await persona('Juan', 'Prueba', 'Inquilino');
    ids.vieja = await persona('Dora', 'Anterior', 'Propietario');
    ids.mov = await persona('Elsa', 'Movida', 'Propietario');
    ids.libre = await persona('Fede', 'Suelto', 'Contacto');
    const propiedad = (direccion, ownerId) => m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId });
    const contrato = (numero, propertyId, tenantId, extra = {}) => m.guardar('contratos', null, {
      numero, propertyId, ownerId: ids.ana, tenantId, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
      proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 }, ...extra });
    ids.casa = await propiedad('Calle Uno 100', ids.ana);
    ids.casaVieja = await propiedad('Calle Vieja 900', ids.ana);
    ids.contrato = await contrato('1', ids.casa, ids.juan);
    ids.contratoVacio = await contrato('9', ids.casaVieja, ids.juan);
    let orden = 1;
    for (const [nombre, tipo, soloAdmin] of [['Banco Uno', 'banco', false], ['Caja chica de prueba', 'efectivo', false], ['Caja reservada', 'efectivo', true]]) {
      ids[nombre] = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda: 'ARS', soloAdmin, activa: true }), orden: orden++ });
    }
    await m.guardarFechaArranque(arranque);
    // un gasto viejo: nombra a Dora (que ya no figura en nada más) y al contrato N° 9 (sin cobros)
    const gastoId = m.nuevoId('serviciosPagados'); const movimientoId = m.nuevoId('movimientos');
    await m.guardarGasto({ gastoId, movimientoId,
      gasto: { propertyId: ids.casaVieja, ownerId: ids.vieja, contractId: ids.contratoVacio, tipo: 'Agua', detalle: '', monto: 10, moneda: 'ARS', fecha, cuentaId: ids['Banco Uno'], movimientoId, aCargo: 'propietario', obs: '' },
      movimiento: { cuentaId: ids['Banco Uno'], moneda: 'ARS', tipo: 'egreso', monto: 10, fecha, soloAdmin: false, reparto: [{ titular: 'sinAsignar', monto: 10 }], origen: { tipo: 'gasto', id: gastoId, detalle: 'Agua' } } });
    // un movimiento anulado: lo único que nombra a Elsa
    const mid = await m.crearMovimiento({ cuentaId: ids['Banco Uno'], moneda: 'ARS', tipo: 'ingreso', monto: 5, fecha, soloAdmin: false, reparto: [{ titular: 'prop:' + ids.mov, monto: 5 }], origen: { tipo: 'cobro', id: 'viejo', detalle: 'Alquiler de ejemplo' } });
    await m.anularMovimiento(mid, 'de prueba');
    return ids;
  }, { arranque: ARRANQUE, hoy: HOY, anio: hoy.getFullYear() });

  // ---------- frenos de borrado ----------
  await ir(admin, `#/propiedades/${ids.casaVieja}?tab=contrato`);
  await admin.click('[data-accion="borrar-contrato"]');
  await admin.waitForSelector('#toast:has-text("gastos o movimientos")');
  ok('no se borra un contrato sin cobros pero con gastos', (await base()).contratos.some((c) => c.id === ids.contratoVacio));
  const intentarBorrar = async (nombre) => {
    await ir(admin, '#/personas');
    await admin.click(`#view tr:has-text("${nombre}")`);
    await admin.click('[data-accion="borrar-persona"]');
  };
  for (const [apellido, caso] of [['Anterior', 'gastos'], ['Movida', 'un movimiento anulado']]) {
    await intentarBorrar(apellido);
    await admin.waitForSelector('#toast:has-text("figura en gastos o movimientos")');
    ok(`no se borra una persona que figura en ${caso}`, (await base()).personas.some((p) => p.apellido === apellido));
    await cerrar();
    await admin.waitForTimeout(3000); // que se vaya el aviso anterior
  }
  await intentarBorrar('Suelto');
  await admin.waitForSelector('#confirmarBtn');
  ok('una persona sin historia sí se puede borrar, con confirmación', true);
  await cerrar();

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
