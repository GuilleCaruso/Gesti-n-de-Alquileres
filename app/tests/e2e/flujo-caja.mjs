// Prueba de punta a punta de Cuentas y saldos (Configuración → Cuentas y Caja y bancos).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { ZONA } from './zona.mjs';
import { irPorMenu } from './menu.mjs';
import { cancelarYDescartar, guardada } from './ventanas.mjs';

// Vite se lanza con Node (sin npx) para que también ande en Windows y vite.kill() lo cierre
const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5181/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

// el arranque es el día 1 del mes en curso, así el saldo inicial aparece en "movimientos del mes"
const hoy = new Date();
const mes = String(hoy.getMonth() + 1).padStart(2, '0');
const ARRANQUE = `01/${mes}/${hoy.getFullYear()}`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5181', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  // cada prueba arranca con la base de prueba vacía
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoCaja1');

  const b = await abrirNavegador();
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    return pg;
  };
  const ir = async (pg, ruta) => { await guardada(pg); await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = (pg, sel) => pg.locator(sel).innerText();

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoCaja1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // ---------- Configuración → Cuentas ----------
  await ir(admin, '#/configuracion');
  await admin.waitForSelector('#cfgCuentas td, #cfgCuentas .empty-state:has-text("Todavía no hay cuentas")');
  const crearCuenta = async (nombre, tipo, soloAdmin) => {
    await admin.click('[data-accion="nueva-cuenta"]');
    await admin.fill('#cuNombre', nombre); await admin.selectOption('#cuTipo', tipo);
    if (soloAdmin) await admin.check('#cuSoloAdmin');
    await admin.click('#cuOk');
    await admin.waitForSelector(`#cfgCuentas tr:has-text("${nombre}")`);
  };
  await crearCuenta('Banco de prueba', 'banco', false);
  await crearCuenta('Caja reservada', 'efectivo', true);
  const filaBanco = admin.locator('#cfgCuentas tr:has-text("Banco de prueba")');
  const filaReservada = admin.locator('#cfgCuentas tr:has-text("Caja reservada")');
  ok('el administrador crea dos cuentas, una solo para administrador', (await filaReservada.innerText()).includes('Solo administrador') && (await filaBanco.innerText()).includes('Todos'));
  ok('efectivo se deduce del tipo', await admin.evaluate(async () => { const m = await import('/src/services/datos.js'); const c = m.datos().cuentas; return c.find((x) => x.nombre === 'Caja reservada').efectivo === true && c.find((x) => x.nombre === 'Banco de prueba').efectivo === false; }));

  await filaBanco.locator('[data-accion="saldo-inicial"]').click();
  ok('sin fecha de arranque no deja cargar el saldo inicial', (await texto(admin, '#toast')).includes('fecha de arranque'));
  await admin.click('[data-accion="fecha-arranque"]');
  await admin.fill('#faFecha', ARRANQUE);
  await admin.click('#faOk');
  await admin.waitForSelector('#cfgArranque:not(:has-text("sin cargar"))');
  ok('guarda la fecha de arranque', true);

  const cargarSaldo = async (fila, monto) => {
    await fila.locator('[data-accion="saldo-inicial"]').click();
    await admin.fill('#siMonto', monto);
    await admin.click('#siOk');
    await fila.locator('[data-accion="anular-saldo"]').waitFor();
    // la fila cambia antes de que termine de guardarse: recién ahí se cierra la ventana
    await admin.waitForFunction(() => !document.getElementById('modalOverlay').classList.contains('show'));
  };
  await cargarSaldo(filaBanco, '1500000');
  ok('carga el saldo inicial: ' + (await filaBanco.innerText()).replace(/\s+/g, ' '), (await filaBanco.innerText()).includes('$ 1.500.000') && (await filaBanco.locator('[data-accion="saldo-inicial"]').count()) === 0);
  await admin.screenshot({ path: SHOTS + '/cuentas.png', fullPage: true });

  await filaBanco.locator('[data-accion="editar-cuenta"]').click();
  await admin.selectOption('#cuMoneda', 'USD');
  await admin.click('#cuOk');
  await admin.waitForSelector('#toast:has-text("No se puede cambiar la moneda")');
  ok('no deja cambiar la moneda de una cuenta con movimientos', true);
  await cancelarYDescartar(admin);

  // ---------- Caja y bancos (administrador) ----------
  await ir(admin, '#/');
  // Cambiado a propósito con el nuevo Inicio: el administrador lee los movimientos en Inicio (tarjeta Caja y bancos). El empleado no: ver flujo-inicio.mjs.
  ok('el administrador lee los movimientos en Inicio, para la tarjeta de caja', (await admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().movimientosDe; })) === 'caja');
  await irPorMenu(admin, '/caja');
  await admin.waitForSelector('#cajaTotal');
  ok('el administrador ve saldo y total: ' + (await texto(admin, '#cajaTotal')).replace(/\s+/g, ' '), (await texto(admin, '#view tr:has-text("Banco de prueba")')).includes('$ 1.500.000') && (await texto(admin, '#cajaTotal')).includes('$ 1.500.000'));

  // segundo saldo, en la cuenta reservada: suma al total; al anularlo (con confirmación) deja de sumar
  await ir(admin, '#/configuracion');
  await cargarSaldo(filaReservada, '200000');
  await ir(admin, '#/caja');
  await admin.waitForSelector('#cajaTotal:has-text("$ 1.700.000")');
  ok('el total incluye la cuenta solo para administrador', true);
  await ir(admin, '#/configuracion');
  await filaReservada.locator('[data-accion="anular-saldo"]').click();
  ok('anular pide confirmación', (await texto(admin, '.modal-box')).includes('¿Anular el saldo inicial'));
  await admin.click('#confirmarBtn');
  await filaReservada.locator('[data-accion="saldo-inicial"]').waitFor();
  await ir(admin, '#/caja');
  await admin.waitForSelector('#cajaTotal:has-text("$ 1.500.000")');
  ok('el saldo anulado deja de contar', true);

  // un cobro de ejemplo (en esta etapa Cobranzas todavía no genera movimientos) para ver el reparto
  await admin.evaluate(async (fecha) => {
    const m = await import('/src/services/datos.js');
    const ownerId = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    const c = m.datos().cuentas.find((x) => x.nombre === 'Banco de prueba');
    await m.crearMovimiento({ cuentaId: c.id, moneda: 'ARS', tipo: 'ingreso', monto: 100000, fecha, soloAdmin: false,
      reparto: [{ titular: 'prop:' + ownerId, monto: 95000 }, { titular: 'honorarios', monto: 5000 }], origen: { tipo: 'cobro', id: 'ejemplo' } });
  }, `${hoy.getFullYear()}-${mes}-01`);
  await admin.click('#view tr:has-text("Banco de prueba")');
  await admin.waitForSelector('#cajaTitulares td:has-text("Ana Ejemplo")');
  const titAdmin = await texto(admin, '#cajaTitulares');
  ok('saldo por titular (administrador): propietario, honorarios y sin asignar', titAdmin.includes('$ 95.000') && titAdmin.includes('Honorarios') && titAdmin.includes('Sin asignar') && (await texto(admin, '#cajaSaldo')).includes('$ 1.600.000'));
  ok('muestra los movimientos del mes', (await admin.locator('#cajaMovimientos tbody tr').count()) === 2 && (await texto(admin, '#cajaMovimientos')).includes('Saldo inicial'));
  await admin.screenshot({ path: SHOTS + '/caja-detalle.png', fullPage: true });
  await admin.click('[aria-label="Mes anterior"]');
  await admin.waitForSelector('#cajaMovimientos .empty-state');
  ok('el mes anterior no tiene movimientos', true);

  // ---------- empleado ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  await irPorMenu(emp, '/caja');
  await emp.waitForSelector('#view tr:has-text("Banco de prueba")');
  const vistaEmp = await texto(emp, '#view');
  ok('el empleado ve las cuentas comunes con su saldo', vistaEmp.includes('$ 1.600.000'));
  ok('el empleado NO ve la cuenta solo para administrador', !vistaEmp.includes('Caja reservada'));
  ok('el empleado NO ve el total general', (await emp.locator('#cajaTotal').count()) === 0 && !vistaEmp.includes('Total en cajas y bancos'));
  await emp.screenshot({ path: SHOTS + '/caja-empleado.png', fullPage: true });
  await emp.click('#view tr:has-text("Banco de prueba")');
  await emp.waitForSelector('#cajaTitulares td:has-text("Ana Ejemplo")');
  const titEmp = await texto(emp, '#cajaTitulares');
  ok('el empleado no ve la fila Honorarios', titEmp.includes('Sin asignar') && !titEmp.includes('Honorarios'));
  const idReservada = await admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().cuentas.find((x) => x.nombre === 'Caja reservada').id; });
  await ir(emp, '#/caja/' + idReservada);
  ok('entrando por link a la cuenta reservada, el empleado no ve nada', (await texto(emp, '#view')).includes('No se encontró la cuenta'));
  await ir(emp, '#/configuracion');
  ok('el empleado no ve Configuración → Cuentas', (await emp.locator('#cfgCuentas').count()) === 0);

  // ---------- copia de seguridad ----------
  await ir(admin, '#/configuracion');
  const bajadas = [];
  admin.on('download', (dl) => bajadas.push(dl));
  await admin.click('#cfgCopia');
  for (let i = 0; i < 40 && bajadas.length < 2; i++) await admin.waitForTimeout(250);
  const json = bajadas.find((x) => x.suggestedFilename().endsWith('.json'));
  const copia = json ? JSON.parse(await readFile(await json.path(), 'utf8')) : {};
  ok('la copia incluye cuentas, movimientos y la fecha de arranque', copia.cuentas?.length === 2 && copia.movimientos?.length === 3 && !!copia.config?.find((x) => x.id === 'caja')?.fechaArranque);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
