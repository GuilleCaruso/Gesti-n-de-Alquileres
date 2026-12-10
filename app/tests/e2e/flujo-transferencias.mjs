// Prueba de punta a punta de transferencias, retiro de honorarios y detalle de movimientos en Caja y bancos.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readSheet } from 'read-excel-file/node';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';

// Vite se lanza con Node (sin npx) para que también ande en Windows y vite.kill() lo cierre
const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5183/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const hoy = new Date();
const mes = String(hoy.getMonth() + 1).padStart(2, '0');
const ARRANQUE = `${hoy.getFullYear()}-${mes}-01`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5183', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  // cada prueba arranca con la base de prueba vacía
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoTransf1');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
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
  await admin.fill('#nuUid', 'empleadoTransf1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // cuentas, personas y movimientos de mentira
  await admin.evaluate(async (fecha) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ana = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    const beto = await m.guardar('personas', null, { nombre: 'Beto', apellido: 'Ficticio', roles: ['Propietario'] });
    const ids = {};
    let orden = 1;
    for (const [nombre, tipo, soloAdmin] of [['Banco A', 'banco', false], ['Billetera A', 'billetera', false], ['Caja chica de prueba', 'efectivo', false], ['Caja reservada', 'efectivo', true]]) {
      ids[nombre] = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda: 'ARS', soloAdmin, activa: true }), orden: orden++ });
    }
    await m.guardarFechaArranque(fecha);
    const cargar = (cuenta, tipo, reparto, origen = 'cobro') => m.crearMovimiento({
      cuentaId: ids[cuenta], moneda: 'ARS', tipo, monto: reparto.reduce((s, r) => s + r[1], 0), fecha, soloAdmin: false,
      reparto: reparto.map(([titular, monto]) => ({ titular, monto })), origen: { tipo: origen, id: 'ejemplo', detalle: origen === 'cobro' ? 'Alquiler de ejemplo – Calle Uno 100 – Ana Ejemplo' : 'Gasto de ejemplo' },
    });
    await cargar('Banco A', 'ingreso', [['prop:' + ana, 513000], ['honorarios', 27000]]);
    await cargar('Banco A', 'ingreso', [['prop:' + beto, 100000]]);
    await cargar('Billetera A', 'ingreso', [['prop:' + ana, 50000]]);
    await cargar('Billetera A', 'egreso', [['prop:' + beto, 12000]], 'gasto');
  }, ARRANQUE);

  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });
  const entrarCuenta = async (pg, nombre) => {
    await ir(pg, '#/caja');
    await pg.click(`#view tr:has-text("${nombre}")`);
    await pg.waitForSelector(`.page-title:has-text("${nombre}")`);
    await pg.waitForSelector('#cajaSaldo');
  };
  const opciones = async (pg, sel) => (await pg.locator(sel + ' option').allInnerTexts()).filter((t) => !t.startsWith('Elegí'));
  const transferencias = async () => (await base()).movimientos.filter((m) => m.transferenciaId);
  const confirmarTransferencia = async (pg) => {
    await pg.click('#trConfirmar');
    await pg.waitForSelector('#toast:has-text("Transferencia hecha")');
  };

  // ---------- lo de un propietario: del banco a la caja reservada ----------
  await entrarCuenta(admin, 'Banco A');
  await admin.click('#view [data-accion="transferir"]');
  await admin.waitForSelector('#trOrigen');
  ok('desde el detalle, el origen viene elegido', (await admin.locator('#trOrigen option:checked').innerText()) === 'Banco A');
  ok('el origen no se ofrece como destino: ' + (await opciones(admin, '#trDestino')).join(), (await opciones(admin, '#trDestino')).join() === 'Billetera A,Caja chica de prueba,Caja reservada');
  await admin.selectOption('#trDestino', { label: 'Caja reservada' });
  await admin.selectOption('#trModo', 'titular');
  ok('el administrador puede elegir propietarios y Honorarios: ' + (await opciones(admin, '#trTitular')).join(' / '), (await opciones(admin, '#trTitular')).length === 3 && (await opciones(admin, '#trTitular')).some((t) => t.startsWith('Honorarios')));
  await admin.selectOption('#trTitular', { label: (await opciones(admin, '#trTitular')).find((x) => x.includes('Ana')) });
  await admin.click('#trOk');
  await admin.waitForSelector('#trResumen');
  const resumen = await texto(admin, '#trResumen');
  ok('antes de confirmar muestra el resumen: ' + resumen, /Pasa \$ 513\.000 de .*Ana.* de Banco A a Caja reservada/.test(resumen));
  ok('sin confirmar no se escribe nada', (await transferencias()).length === 0);
  await admin.screenshot({ path: SHOTS + '/transferencia-resumen.png' });
  await confirmarTransferencia(admin);
  let t = await transferencias();
  ok('se guardan las dos mitades con el mismo reparto y transferenciaId', t.length === 2 && t[0].transferenciaId === t[1].transferenciaId && JSON.stringify(t[0].reparto) === JSON.stringify(t[1].reparto) && t.map((m) => m.tipo).sort().join() === 'egreso,ingreso');
  await admin.waitForSelector('#cajaSaldo:has-text("$ 127.000")');
  ok('en el banco ya no está lo de Ana', !(await texto(admin, '#cajaTitulares')).includes('Ana'));
  ok('el movimiento dice a dónde fue', /Transferencia a Caja reservada – .*Ana/.test(await texto(admin, '#cajaMovimientos')));
  await entrarCuenta(admin, 'Caja reservada');
  ok('lo de Ana está en la caja reservada', (await texto(admin, '#cajaTitulares')).includes('$ 513.000') && /Transferencia desde Banco A – .*Ana/.test(await texto(admin, '#cajaMovimientos')));

  // ---------- un monto que supera lo del titular ----------
  await entrarCuenta(admin, 'Banco A');
  await admin.click('#view [data-accion="transferir"]');
  await admin.selectOption('#trDestino', { label: 'Billetera A' });
  await admin.selectOption('#trModo', 'monto');
  await admin.selectOption('#trTitular', { label: (await opciones(admin, '#trTitular')).find((x) => x.includes('Beto')) });
  await admin.fill('#trMonto', '100001');
  await admin.click('#trOk');
  await admin.waitForSelector('#toast:has-text("supera")');
  ok('no deja pasar más de lo que tiene el titular', (await admin.locator('#trResumen').count()) === 0 && (await transferencias()).length === 2);
  await admin.click('#modalOverlay.show [data-cerrar]');

  // ---------- todo ----------
  await ir(admin, '#/caja');
  await admin.click('#view [data-accion="transferir"]');
  await admin.selectOption('#trOrigen', { label: 'Billetera A' });
  await admin.selectOption('#trDestino', { label: 'Banco A' });
  await admin.selectOption('#trModo', 'todo');
  ok('en "todo" no se pide titular ni monto', !(await admin.locator('#trTitular').isVisible()) && !(await admin.locator('#trMonto').isVisible()));
  await admin.click('#trOk');
  await admin.waitForSelector('#trResumen');
  ok('resumen de "todo": ' + (await texto(admin, '#trResumen')), (await texto(admin, '#trResumen')).includes('Pasa todo ($ 38.000) de Billetera A a Banco A'));
  await confirmarTransferencia(admin);
  await entrarCuenta(admin, 'Billetera A');
  ok('"todo": la cuenta de origen queda en cero y sin titulares', (await texto(admin, '#cajaSaldo')).includes('$ 0') && (await texto(admin, '#cajaTitulares')).includes('No hay saldos'));
  await entrarCuenta(admin, 'Banco A');
  const tit = await texto(admin, '#cajaTitulares');
  ok('"todo": cada titular se muda, también el negativo: ' + tit, tit.includes('$ 50.000') && tit.includes('$ 88.000') && (await texto(admin, '#cajaSaldo')).includes('$ 165.000'));

  // ---------- retiro de honorarios ----------
  await admin.click('#view [data-accion="retirar-honorarios"]');
  await admin.waitForSelector('#rhMonto');
  await admin.fill('#rhMonto', '28000');
  await admin.click('#rhOk');
  await admin.waitForSelector('#toast:has-text("supera")');
  await admin.fill('#rhMonto', '20000');
  await admin.click('#rhOk');
  await admin.waitForSelector('#rhResumen');
  ok('el retiro pide confirmación: ' + (await texto(admin, '#rhResumen')), (await texto(admin, '#rhResumen')).includes('$ 20.000') && (await base()).movimientos.every((m) => m.origen.tipo !== 'retiroHonorarios'));
  await admin.click('#rhConfirmar');
  await admin.waitForSelector('#cajaSaldo:has-text("$ 145.000")');
  ok('retirados: quedan $ 7.000 de honorarios', (await texto(admin, '#cajaTitulares')).includes('$ 7.000') && (await texto(admin, '#cajaMovimientos')).includes('Retiro de honorarios'));

  // ---------- filtro por titular ----------
  await admin.selectOption('#cajaFiltro', { label: 'Honorarios' });
  await admin.waitForSelector('#cajaMovimientos th:has-text("Parte")');
  const soloHon = await texto(admin, '#cajaMovimientos');
  ok('filtro Honorarios: muestra su parte de cada movimiento: ' + soloHon, (await admin.locator('#cajaMovimientos tbody tr').count()) === 2 && soloHon.includes('$ 27.000') && soloHon.includes('$ -20.000') && soloHon.includes('Alquiler de ejemplo'));
  await admin.screenshot({ path: SHOTS + '/transferencia-filtro.png', fullPage: true });
  await admin.selectOption('#cajaFiltro', '');
  await admin.waitForSelector('#cajaMovimientos th:has-text("Monto")');

  // ---------- anular una transferencia ----------
  await entrarCuenta(admin, 'Caja reservada');
  await admin.click('#cajaMovimientos [data-accion="anular-movimiento"]');
  ok('anular pide confirmación', (await texto(admin, '.modal-box')).includes('dos movimientos'));
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#cajaSaldo:has-text("$ 0")');
  t = (await transferencias()).filter((m) => m.anulado);
  ok('se anulan los dos movimientos juntos, sin borrarlos', t.length === 2 && t[0].transferenciaId === t[1].transferenciaId && (await transferencias()).length === 4);
  ok('anulada, ya no se puede anular de nuevo', (await admin.locator('#cajaMovimientos [data-accion="anular-movimiento"]').count()) === 0);
  await entrarCuenta(admin, 'Banco A');
  ok('lo de Ana volvió al banco', (await texto(admin, '#cajaSaldo')).includes('$ 658.000') && (await texto(admin, '#cajaTitulares')).includes('$ 563.000'));

  // ---------- empleado ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  await ir(emp, '#/caja');
  await emp.waitForSelector('#view tr:has-text("Banco A")');
  ok('el empleado no tiene retiro de honorarios', (await emp.locator('[data-accion="retirar-honorarios"]').count()) === 0);
  await emp.click('#view [data-accion="transferir"]');
  const origenes = (await opciones(emp, '#trOrigen')).join();
  ok('el empleado no puede elegir origen en efectivo: ' + origenes, origenes === 'Banco A,Billetera A');
  await emp.selectOption('#trOrigen', { label: 'Banco A' });
  const destinos = (await opciones(emp, '#trDestino')).join();
  ok('el empleado no puede elegir destino reservado: ' + destinos, destinos === 'Billetera A,Caja chica de prueba');
  await emp.selectOption('#trDestino', { label: 'Caja chica de prueba' });
  await emp.selectOption('#trModo', 'monto');
  const titulares = await opciones(emp, '#trTitular');
  ok('el empleado no puede elegir Honorarios: ' + titulares.join(' / '), titulares.length === 2 && !titulares.join().includes('Honorarios'));
  await emp.selectOption('#trTitular', { label: titulares.find((x) => x.includes('Beto')) });
  await emp.fill('#trMonto', '10000');
  await emp.click('#trOk');
  await confirmarTransferencia(emp);
  await entrarCuenta(emp, 'Caja chica de prueba');
  ok('el empleado pasa plata del banco a la caja chica', (await texto(emp, '#cajaSaldo')).includes('$ 10.000') && /Transferencia desde Banco A – .*Beto/.test(await texto(emp, '#cajaMovimientos')));
  ok('desde una caja en efectivo el empleado no tiene "Transferir"', (await emp.locator('#view [data-accion="transferir"]').count()) === 0);
  await entrarCuenta(emp, 'Banco A');
  const vistaEmp = await texto(emp, '#view');
  ok('en el detalle el empleado no ve Honorarios ni el nombre de la caja reservada: ' + vistaEmp, !/honorarios/i.test(vistaEmp) && !vistaEmp.includes('Caja reservada') && vistaEmp.includes('otra cuenta'));
  ok('el filtro del empleado no ofrece Honorarios', !(await opciones(emp, '#cajaFiltro')).includes('Honorarios'));
  await ir(emp, (await emp.evaluate(() => location.hash)) + '?t=honorarios');
  ok('ni forzándolo por la dirección', !/honorarios/i.test(await texto(emp, '#view')));
  await emp.screenshot({ path: SHOTS + '/transferencia-empleado.png', fullPage: true });
  await entrarCuenta(emp, 'Caja chica de prueba');
  await emp.click('#cajaMovimientos [data-accion="anular-movimiento"]');
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#cajaSaldo:has-text("$ 0")');
  const anulados = await cuandoSeVea(async () => (await transferencias()).filter((m) => m.anulado), (x) => x.length === 4);
  ok('el empleado anula su transferencia', anulados.length === 4);

  // ---------- el administrador anula un retiro ----------
  await entrarCuenta(admin, 'Banco A');
  await admin.click('#cajaMovimientos tr:has-text("Retiro de honorarios") [data-accion="anular-movimiento"]');
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#cajaSaldo:has-text("$ 678.000")');
  ok('anulado el retiro, los honorarios vuelven', (await texto(admin, '#cajaTitulares')).includes('$ 27.000'));

  // ---------- copia de seguridad ----------
  await ir(admin, '#/configuracion');
  const bajadas = [];
  admin.on('download', (dl) => bajadas.push(dl));
  await admin.click('#cfgCopia');
  for (let i = 0; i < 40 && bajadas.length < 2; i++) await admin.waitForTimeout(250);
  const json = bajadas.find((x) => x.suggestedFilename().endsWith('.json'));
  const copia = json ? JSON.parse(await readFile(await json.path(), 'utf8')) : {};
  const excel = bajadas.find((x) => x.suggestedFilename().endsWith('.xlsx'));
  const hoja = excel ? await readSheet(await excel.path(), 'Movimientos') : [[]];
  const col = hoja[0].indexOf('Transferencia (id)');
  ok('la copia trae las transferencias con su id, en el Excel y en el .json', col > 0 && hoja.slice(1).filter((f) => f[col]).length === 6 && copia.movimientos?.filter((m) => m.transferenciaId).length === 6);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
