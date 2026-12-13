// Prueba de punta a punta: pagar una liquidación desde una cuenta donde el propietario no tiene plata.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5209/';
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

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5209', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoComp01');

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
  const hasta = (pg, sel, que) => cuandoSeVea(() => texto(pg, sel), (t) => t.includes(que));

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoComp01'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // ---------- Ana tiene $ 300.000 en el Banco A y nada en el Banco B ----------
  const ids = await admin.evaluate(async ({ fecha, periodo }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    ids.ana = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    let orden = 1;
    for (const nombre of ['Banco A', 'Banco B']) ids[nombre] = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo: 'banco', moneda: 'ARS', soloAdmin: false, activa: true }), orden: orden++ });
    await m.guardarFechaArranque(fecha);
    await m.crearMovimiento({ cuentaId: ids['Banco A'], moneda: 'ARS', soloAdmin: false, tipo: 'ingreso', fecha, periodo, monto: 300000,
      reparto: [{ titular: 'prop:' + ids.ana, monto: 300000 }], origen: { tipo: 'cobro', id: 'ejemplo', detalle: 'Alquiler de prueba' } });
    return ids;
  }, { fecha: ARRANQUE, periodo: PERIODO });
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('.page-title:has-text("Hola")');

  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');

  // ---------- emitir y pagar todo desde el Banco B ----------
  await ir(admin, `#/propietarios/${ids.ana}`);
  await admin.waitForSelector('#fichaSaldo');
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista:has-text("N° 0001")');
  await admin.click('#modalOverlay.show [data-cerrar]');
  await admin.click('[data-accion="pagar-liquidacion"]');
  await admin.fill(`#pg_${ids['Banco B']}`, '300000');
  await admin.click('#pgOk');
  const resumen = await texto(admin, '#modalOverlay.show');
  ok('antes de registrar dice qué compensación se anota: ' + resumen, resumen.includes('Banco A → Banco B: $ 300.000') && resumen.includes('Pagada'));
  await admin.click('#pgConfirmar');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Pagada")');
  ok('Ana queda en 0 y sin plata en ninguna cuenta: ' + await hasta(admin, '#fichaCuentas', 'No tiene plata'), (await texto(admin, '#fichaCuentas')).includes('No tiene plata en ninguna cuenta') && (await texto(admin, '#fichaSaldo')).includes('$ 0'));

  const verCaja = async (pg) => { await ir(pg, '#/caja'); await pg.waitForSelector('#cajaCompensacion'); };
  for (const [quien, pg] of [['administrador', admin], ['empleado', emp]]) {
    await verCaja(pg);
    ok(`${quien}: la compensación entre cuentas: ` + await hasta(pg, '#cajaCompensacion', '$ 300.000'), (await texto(pg, '#cajaCompensacion')).includes('Banco A → Banco B: $ 300.000'));
    ok(`${quien}: los saldos son los del banco`, (await texto(pg, `tr[data-nav="/caja/${ids['Banco A']}"]`)).includes('$ 300.000') && /\$ -300\.000/.test(await texto(pg, `tr[data-nav="/caja/${ids['Banco B']}"]`)));
    await ir(pg, `#/caja/${ids['Banco B']}`);
    await pg.waitForSelector('#cajaMovimientos tr:has-text("Compensación")');
    ok(`${quien}: el detalle del Banco B muestra la fila de compensación`, (await texto(pg, '#cajaTitulares')).includes('Compensación') && !(await texto(pg, '#cajaTitulares')).includes('Ana') && (await texto(pg, '#cajaMovimientos')).includes('Compensación – Liquidación N° 0001 – Ana Ejemplo'));
    ok(`${quien}: la compensación no se anula sola`, (await pg.locator('#cajaMovimientos tr:has-text("Compensación") [data-accion="anular-movimiento"]').count()) === 0);
  }
  await verCaja(admin);
  await admin.screenshot({ path: join(SHOTS, 'compensacion-caja.png'), fullPage: true });

  // ---------- deshacer el pago deja todo como antes ----------
  await ir(admin, `#/propietarios/${ids.ana}`);
  await admin.waitForSelector('[data-accion="deshacer-pago"]');
  await admin.click('[data-accion="deshacer-pago"]');
  ok('la confirmación avisa que también se anula la compensación', (await texto(admin, '#modalOverlay.show')).includes('compensación'));
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Emitida")');
  ok('Ana vuelve a tener los $ 300.000 en el Banco A', (await hasta(admin, '#fichaCuentas', '$ 300.000')).includes('Banco A') && !(await texto(admin, '#fichaCuentas')).includes('Banco B'));
  await ir(admin, '#/caja');
  await admin.waitForSelector(`tr[data-nav="/caja/${ids['Banco B']}"]`);
  ok('ya no hay compensación entre cuentas', (await cuandoSeVea(() => admin.locator('#cajaCompensacion').count(), (n) => n === 0)) === 0);
  ok('los saldos vuelven', (await texto(admin, `tr[data-nav="/caja/${ids['Banco B']}"]`)).includes('$ 0'));

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
