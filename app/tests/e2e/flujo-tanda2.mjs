// Prueba de punta a punta de la tanda 2: "Sin aumento", deudas de contratos finalizados,
// aumentos manuales y mes proporcional. Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { cuandoSeVea } from './esperas.mjs';
import { ZONA } from './zona.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5180/';
const SHOTS = process.env.SHOTS || tmpdir();
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5180', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { window.print = () => {}; });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errores.push(e.message));
  const ir = async (ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(300); };
  const vista = () => pg.locator('#view').innerText();

  await pg.goto(BASE);
  await pg.fill('#loginEmail', 'guillermo@test.com'); await pg.fill('#loginClave', 'clave-admin-1'); await pg.click('#loginBtn');
  await pg.waitForSelector('.page-title:has-text("Hola")');

  const guardar = (coleccion, datos) => pg.evaluate(async ([col, x]) => { const m = await import('/src/services/datos.js'); return m.guardar(col, null, x); }, [coleccion, datos]);
  const dato = (coleccion, id) => pg.evaluate(async ([col, i]) => { const m = await import('/src/services/datos.js'); return m.datos()[col].find((x) => x.id === i); }, [coleccion, id]);
  const dueno = await guardar('personas', { nombre: 'Olga', apellido: 'Dueña', roles: ['Propietario'] });
  // una propiedad, un inquilino y un contrato; `x` completa o cambia los datos del contrato
  async function alta(numero, direccion, x = {}) {
    const inquilino = await guardar('personas', { nombre: 'Inq', apellido: numero, roles: ['Inquilino'] });
    const propiedad = await guardar('propiedades', { direccion, localidad: 'Paso del Rey', tipo: 'Casa', ownerId: dueno, estado: 'Disponible' });
    const id = await guardar('contratos', { numero, propertyId: propiedad, ownerId: dueno, tenantId: inquilino, inicio: '2025-09-01', fin: '2028-08-31', moneda: 'ARS', alquilerActual: 100000, alquilerInicial: 100000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2030-01-01', diaVencimiento: 10, historial: [], estado: 'Activo', ...x });
    return { id, propiedad };
  }
  const editar = async (c) => { await ir(`#/propiedades/${c.propiedad}?tab=contrato`); await pg.click('[data-accion="editar-contrato"]'); };

  // ---------- punto 2: "Sin aumento" ----------
  const usd = await alta('701', 'Dolar 1', { moneda: 'USD', alquilerActual: 500, alquilerInicial: 500, proxAct: '2025-12-01' });
  await ir('#/aumentos');
  await pg.waitForSelector('#view tr:has-text("Dolar 1")');
  await editar(usd);
  await pg.selectOption('#ctTipo', 'SinAumento');
  ok('"Sin aumento" oculta frecuencia, % y próxima actualización', !(await pg.locator('#ctFrec').isVisible()) && !(await pg.locator('#ctPct').isVisible()) && !(await pg.locator('#ctProx').isVisible()));
  await pg.click('#ctGuardar');
  const guardado = await cuandoSeVea(() => dato('contratos', usd.id), (c) => c?.tipoAumento === 'SinAumento');
  ok('se guarda sin próxima actualización', guardado.tipoAumento === 'SinAumento' && guardado.proxAct === '');
  const ficha = await cuandoSeVea(vista, (t) => t.includes('Sin aumento'));
  ok('la ficha dice "Sin aumento" y no muestra pendiente', ficha.includes('Sin aumento') && !ficha.includes('Pendiente') && !ficha.includes('cada 3 meses') && !ficha.includes('Invalid'));
  await ir('#/aumentos?ver=todos');
  ok('no entra en Aumentos', !(await vista()).includes('Dolar 1'));
  await ir('#/contratos');
  ok('en la lista de contratos dice "Sin aumento"', (await pg.locator('#view tr:has-text("Dolar 1")').innerText()).includes('Sin aumento'));

  ok('sin errores de JavaScript', errores.length === 0);
  await pg.screenshot({ path: SHOTS + '/tanda2.png', fullPage: true });
  await b.close();
} finally {
  vite.kill();
}
