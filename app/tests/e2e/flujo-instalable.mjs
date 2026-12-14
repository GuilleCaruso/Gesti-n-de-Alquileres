// App instalable: manifiesto e íconos servidos, el chequeo de instalabilidad de Chrome y el botón de Configuración.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://localhost:5190/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5190', '--strictPort', '--host', 'localhost'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', email: 'guillermo@test.com', password: 'clave-admin-1' }) });
  if (!(await r.json()).localId) throw new Error('No se pudo crear el usuario');

  // ---------- lo que se sirve ----------
  for (const [archivo, nombre] of [['manifest.webmanifest', 'Caruso Propiedades'], ['manifest-pruebas.webmanifest', 'Caruso PRUEBAS']]) {
    const res = await fetch(BASE + archivo);
    const m = await res.json();
    ok(`${archivo}: se sirve como manifiesto`, res.ok && res.headers.get('content-type').includes('application/manifest+json') && m.name === nombre);
    const iconos = await Promise.all(m.icons.map((i) => fetch(BASE + i.src.slice(1))));
    ok(`${archivo}: sus ${m.icons.length} íconos son imágenes`, iconos.length === 4 && iconos.every((x) => x.ok && x.headers.get('content-type') === 'image/png'));
  }

  // ---------- el chequeo de Chrome (en una ventana de incógnito no deja instalar: perfil guardado en disco) ----------
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'caruso-perfil-')), { timezoneId: ZONA, viewport: { width: 1366, height: 768 }, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const pg = ctx.pages()[0] || await ctx.newPage();
  const errores = [];
  pg.on('pageerror', (e) => errores.push(e.message));
  await pg.goto(BASE);
  const cdp = await ctx.newCDPSession(pg);
  const manifiesto = await cuandoSeVea(() => cdp.send('Page.getAppManifest'), (x) => !!x.url && !!x.data);
  ok('Chrome lee el manifiesto sin errores: ' + JSON.stringify(manifiesto.errors), manifiesto.url.endsWith('/manifest.webmanifest') && manifiesto.errors.length === 0);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  ok('pasa el chequeo de instalabilidad: ' + JSON.stringify(installabilityErrors), installabilityErrors.length === 0);
  ok('sin service worker', (await pg.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)) === 0);

  // ---------- el botón de Configuración ----------
  await pg.fill('#loginEmail', 'guillermo@test.com'); await pg.fill('#loginClave', 'clave-admin-1'); await pg.click('#loginBtn');
  await pg.waitForSelector('.page-title:has-text("Hola")');
  await pg.evaluate(() => { location.hash = '#/configuracion'; });
  await pg.waitForSelector('#cfgInstalacion > *');
  // el navegador de las pruebas puede ofrecerlo solo o no: se simula el ofrecimiento para ver el botón
  await pg.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = async () => { window.pedidos = (window.pedidos || 0) + 1; };
    e.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(e);
  });
  await pg.waitForSelector('#cfgInstalar');
  await pg.screenshot({ path: SHOTS + '/instalar.png' });
  await pg.click('#cfgInstalar');
  await pg.waitForSelector('#cfgInstalarAyuda');
  ok('el botón abre la instalación una vez; si no se acepta, queda cómo hacerlo desde el menú', (await pg.evaluate(() => window.pedidos)) === 1 && (await pg.locator('#cfgInstalarAyuda').innerText()).includes('menú ⋮'));
  await pg.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await pg.waitForSelector('#cfgInstalada');
  ok('instalada: no hay botón', (await pg.locator('#cfgInstalar').count()) === 0);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await ctx.close();
} finally {
  vite.kill();
}
