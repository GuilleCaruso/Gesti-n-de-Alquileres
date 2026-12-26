// Prueba de punta a punta: Carmencita como asistente arriba (botón y panel lateral).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { cambiarTema } from './menu.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5213/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5213', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadaCaru1');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { window.print = () => {}; });
    // sin las tipografías de Google: si tardan, la página no termina de cargar
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    await pg.waitForSelector('.page-title:has-text("Hola")');
    return pg;
  };
  const ir = async (pg, ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = async (pg, sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');
  const numero = async (pg) => ((await pg.locator('#caruBtn .caru-num').count()) ? (await pg.textContent('#caruBtn .caru-num')).trim() : '0');
  const abierto = async (pg) => (await pg.locator('#caruPanel.show').count()) === 1;
  const foco = (pg) => pg.evaluate(() => document.activeElement?.id || '');
  const estilo = (pg, sel) => pg.locator(sel).evaluate((e) => { const s = getComputedStyle(e); return { fondo: s.backgroundColor, color: s.color, letra: s.fontFamily }; });

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadaCaru1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');
  const emp = await nueva('laura@test.com', 'clave-emp-1');

  // un flujo de mentira de un solo paso, y un caso de cada uno vencido hace una semana (así cuenta cualquier día)
  await admin.evaluate(async () => {
    const c = await import('/src/services/caru.js');
    await c.guardarFlujos([{ id: 'prueba', nombre: 'Prueba', arranque: 'manual', activo: true, soloAdmin: false,
      pasos: [{ id: 'uno', tipo: 'tilde', titulo: 'Llamar', pregunta: '¿Llamaste al propietario?', plazo: { dias: 0, desde: 'pasoAnterior' }, responsable: { tipo: 'iniciador' }, luego: { accion: 'terminar', resultado: 'Hecho' } }] }]);
  });
  const arrancar = (pg, titulo) => pg.evaluate(async (t) => {
    const c = await import('/src/services/caru.js');
    const { iniciarCaso } = await import('/src/domain/caru.js');
    const { listarUsuarios } = await import('/src/services/usuarios.js');
    const { auth } = await import('/src/services/firebase.js');
    const usuarios = await listarUsuarios();
    const usuario = usuarios.find((u) => u.uid === auth.currentUser.uid);
    const flujo = (await c.flujosDelServidor()).find((f) => f.id === 'prueba');
    const hace = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    await c.crearCaso(iniciarCaso({ flujo, titulo: t, origen: { tipo: 'manual' }, usuario, usuarios, hoy: hace }));
  }, titulo);
  await arrancar(admin, 'Caso del administrador');
  await arrancar(emp, 'Caso de Laura');

  // ---------- el botón ----------
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#caruBtn .caru-num');
  ok('Carmencita no está en el menú de secciones', (await admin.locator('#navList [data-nav="/carmencita"]').count()) === 0);
  ok('Inicio sin la tarjeta de Carmencita', (await admin.locator('#inicioCarmencita').count()) === 0);
  const caja = await admin.locator('#caruBtn').boundingBox();
  ok('es una campana de 40 px, como los otros botones de la barra', Math.round(caja.width) === 40 && Math.round(caja.height) === 40 && (await admin.locator('#caruBtn > svg').count()) === 1);
  const n = await admin.locator('#caruBtn .caru-num').boundingBox();
  ok('el número va arriba a la derecha', n.x + n.width / 2 > caja.x + caja.width / 2 && n.y + n.height / 2 < caja.y + caja.height / 2);
  ok('aria-label y nombre al pasar el mouse', (await admin.getAttribute('#caruBtn', 'aria-label')) === 'Carmencita' && (await admin.getAttribute('#caruBtn', 'title')) === 'Carmencita');
  ok('el número es el de las tareas vencidas o de hoy', (await numero(admin)) === '1');
  const colores = async () => {
    const boton = await estilo(admin, '#caruBtn');
    const num = await estilo(admin, '#caruBtn .caru-num');
    const texto = await admin.evaluate(() => getComputedStyle(document.body).color);
    return boton.fondo === 'rgba(0, 0, 0, 0)' && boton.color === texto && num.fondo === 'rgb(241, 151, 73)';
  };
  ok('campana del color del texto y número naranja (claro)', await colores());
  await cambiarTema(admin);
  ok('los mismos colores en oscuro', await colores());

  // ---------- el panel ----------
  ok('cerrado al entrar', !(await abierto(admin)));
  await admin.click('#caruBtn');
  await admin.waitForSelector('#caruPanel.show .car-carta:has-text("Caso del administrador")');
  await admin.waitForTimeout(400);
  const p = await admin.locator('#caruPanel').boundingBox();
  ok('420 px pegado a la derecha', Math.round(p.width) === 420 && Math.round(p.x + p.width) === 1280);
  ok('es un diálogo con nombre', (await admin.getAttribute('#caruPanel', 'role')) === 'dialog' && (await admin.getAttribute('#caruPanel', 'aria-label')) === 'Carmencita');
  ok('saluda y dice cuántas hay', (await texto(admin, '#caruPanel')).includes('Soy Carmencita') && (await texto(admin, '#caruPanel')).includes('1 tarea para hoy'));
  ok('solo las mías, con las atrasadas', !(await texto(admin, '#caruPanel')).includes('Caso de Laura') && (await admin.locator('#caruPanel #caruPAtrasadas .car-carta').count()) === 1);
  ok('el foco entra al panel', (await foco(admin)) === 'caruCerrar');
  for (let i = 0; i < 25; i++) await admin.keyboard.press('Tab');
  ok('Tab no se escapa del panel', await admin.evaluate(() => !!document.activeElement.closest('#caruPanel')));
  // Casos y Ventas pasaron a ser pestañas; Flujos queda solo en pantalla completa
  ok('pestañas, "+ Nuevo" y pantalla completa', (await admin.locator('#caruPanel [data-car-tab]').count()) === 3
    && (await admin.locator('#caruPanel [data-nav="/carmencita?t=nuevo"]').count()) === 1 && (await admin.locator('#caruPanel [data-nav="/carmencita"]').count()) === 1);
  await admin.screenshot({ path: SHOTS + '/carmencita-panel-oscuro.png' });
  await admin.click('#caruCerrar');
  await cambiarTema(admin);

  // cerrar: X, Esc, afuera y el mismo botón; el foco vuelve al botón
  const abrir = async () => { await admin.click('#caruBtn'); await admin.waitForSelector('#caruPanel.show .car-carta'); };
  await abrir(); await admin.click('#caruCerrar');
  ok('la X cierra y el foco vuelve', !(await abierto(admin)) && (await foco(admin)) === 'caruBtn');
  await abrir(); await admin.keyboard.press('Escape');
  ok('Esc cierra y el foco vuelve', !(await abierto(admin)) && (await foco(admin)) === 'caruBtn');
  await abrir(); await admin.mouse.click(100, 450);
  ok('tocar afuera cierra y el foco vuelve', !(await abierto(admin)) && (await foco(admin)) === 'caruBtn');

  // una ventana abierta desde el panel: Esc cierra solo la ventana
  await abrir();
  await admin.click('#caruPanel .car-carta-btn');
  await admin.click('#caruPanel [data-accion="car-reprogramar"]');
  await admin.waitForSelector('#modalOverlay.show');
  await admin.keyboard.press('Escape');
  ok('Esc con una ventana encima cierra solo la ventana', (await admin.locator('#modalOverlay.show').count()) === 0 && (await abierto(admin)));

  // datos nuevos con el panel abierto: sigue abierto y se actualiza
  await arrancar(admin, 'Segundo caso');
  await admin.click('#caruPanel .back-link');
  // mismo flujo, responsable y día: las dos van en una tarjeta
  await admin.waitForSelector('#caruPanel .car-carta:has-text("2 tareas de Prueba")');
  ok('lo nuevo aparece sin cerrar el panel', (await abierto(admin)) && (await numero(admin)) === '2');

  // responder desde el panel
  await admin.click('#caruPanel .car-carta-btn');
  await admin.click('#caruPanel .car-tarea:has-text("Segundo caso") [data-accion="car-responder"]');
  const queda = await cuandoSeVea(() => numero(admin), (t) => t === '1');
  ok('responder desde el panel baja el número', queda === '1' && (await abierto(admin)));

  // ---------- empleada, accesos y celular ----------
  await ir(emp, '#/inicio');
  await emp.waitForSelector('#caruBtn .caru-num');
  ok('la empleada: botón y sin tarjeta en Inicio', (await numero(emp)) === '1' && (await emp.locator('#inicioCarmencita').count()) === 0);
  await emp.click('#caruBtn');
  await emp.waitForSelector('#caruPanel.show .car-carta:has-text("Caso de Laura")');
  ok('la empleada no tiene Flujos', (await emp.locator('#caruPanel :text-is("Flujos")').count()) === 0 && (await emp.locator('#caruPanel [data-car-tab="ventas"]').count()) === 1);
  await emp.click('#caruPanel [data-car-tab="casos"]');
  await emp.click('#caruPanel [data-nav="/carmencita?t=casos"]');
  await emp.waitForSelector('#carCasos');
  ok('el acceso lleva a la pantalla y cierra el panel', !(await abierto(emp)) && (await emp.evaluate(() => location.hash)) === '#/carmencita?t=casos');
  await ir(emp, '#/carmencita');
  await emp.waitForSelector('#view .car-carta:has-text("Caso de Laura")');
  ok('la ruta de Carmencita sigue andando', true);

  await emp.setViewportSize({ width: 390, height: 780 });
  await emp.click('#caruBtn');
  // el panel recuerda la pestaña
  await emp.click('#caruPanel [data-car-tab="hoy"]');
  await emp.waitForSelector('#caruPanel.show .car-carta');
  await emp.waitForTimeout(400);
  const cel = await emp.locator('#caruPanel').boundingBox();
  const x = await emp.locator('#caruCerrar').boundingBox();
  ok('en el celular, pantalla completa con la X a la vista', Math.round(cel.width) === 390 && Math.round(cel.height) === 780 && x.y >= 0 && x.x + x.width <= 390);
  await emp.screenshot({ path: SHOTS + '/carmencita-panel-celular.png' });
  await emp.emulateMedia({ media: 'print' });
  ok('el panel no se imprime', !(await emp.locator('#caruPanel').isVisible()));
  await emp.emulateMedia({ media: null });

  // la pantalla completa en oscuro
  await ir(admin, '#/carmencita');
  if ((await admin.evaluate(() => document.documentElement.getAttribute('data-theme'))) !== 'dark') await cambiarTema(admin);
  const fondo = (await estilo(admin, 'body')).fondo.match(/\d+/g).map(Number);
  ok('la pantalla de Carmencita en oscuro', fondo[0] < 60 && fondo[1] < 60);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
