// "Hoy" es el día de Argentina aunque la computadora esté en otro huso: navegador en Europe/Madrid, con el reloj
// fijo el 31/12/2026 a las 22:30 de Argentina (ya es 01/01/2027 en Madrid y en UTC).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5214/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5214', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const ctx = await b.newContext({ timezoneId: 'Europe/Madrid', viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { window.print = () => {}; });
  const pg = await ctx.newPage();
  await pg.clock.setFixedTime(new Date('2027-01-01T01:30:00Z')); // 31/12/2026 22:30 en Argentina
  pg.on('pageerror', (e) => errores.push(e.message));
  await pg.goto(BASE);
  const reloj = await pg.evaluate(() => ({ iso: new Date().toISOString(), dia: new Date().getDate(), zona: Intl.DateTimeFormat().resolvedOptions().timeZone }));
  ok('la prueba parte de la PC en Madrid, ya en el 01/01/2027: ' + JSON.stringify(reloj), reloj.zona === 'Europe/Madrid' && reloj.dia === 1 && reloj.iso.startsWith('2027-01-01'));
  await pg.fill('#loginEmail', 'guillermo@test.com'); await pg.fill('#loginClave', 'clave-admin-1'); await pg.click('#loginBtn');
  await pg.waitForSelector('.page-title:has-text("Hola")');

  await pg.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    const ownerId = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    const tenantId = await m.guardar('personas', null, { nombre: 'Juan', apellido: 'Prueba', roles: ['Inquilino'] });
    const propertyId = await m.guardar('propiedades', null, { direccion: 'Calle Fin de Año 31', localidad: 'Moreno', tipo: 'Casa', ownerId, estado: 'Disponible' });
    await m.guardar('contratos', null, { numero: '1', propertyId, ownerId, tenantId, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
      inicio: '2026-01-01', fin: '2028-12-31', proxAct: '2028-12-01', frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, deudaDesde: '2026-01',
      honorarios: { tipo: 'porcentaje', valor: 5 } });
  });

  await pg.evaluate(() => { location.hash = '#/cobranzas'; });
  await pg.waitForSelector('#view tr:has-text("Calle Fin de Año 31")');
  const vista = await pg.locator('#view').innerText();
  ok('Cobranzas abre en diciembre de 2026', /diciembre 2026/i.test(vista) && !/enero 2027/i.test(vista));
  await pg.locator('#view tr:has-text("Calle Fin de Año 31") [data-accion="cobrar"]').click();
  await pg.waitForSelector('#coOk');
  ok('Registrar cobro propone 31/12/2026', (await pg.inputValue('#coFecha')) === '31/12/2026');

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
