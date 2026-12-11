// Prueba de punta a punta de Carmencita (docs/caru.md), contra los emuladores (auth + firestore): npm run test:e2e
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
const BASE = 'http://127.0.0.1:5199/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

// Carga documentos sin pasar por las reglas (datos de mentira para armar cada caso de prueba).
const valor = (v) => (v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) }
  : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(valor) } } : { mapValue: { fields: campos(v) } });
const campos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, valor(v)]));
async function sembrar(ruta, data) {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/${ruta}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: campos(data) }) });
  if (!r.ok) throw new Error('No se pudo sembrar ' + ruta + ': ' + await r.text());
}

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5199', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadaCaru1');
  await crearUsuario('pedro@test.com', 'clave-emp-2', 'empleadoCaru2');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { window.print = () => {}; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    return pg;
  };
  const ir = async (pg, ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  const alta = async (uid, nombre) => {
    await ir(admin, '#/usuarios');
    await admin.fill('#nuUid', uid); await admin.fill('#nuNombre', nombre);
    await admin.click('#nuGuardar');
    await admin.waitForSelector(`td:has-text("${nombre}")`);
  };
  await alta('empleadaCaru1', 'Laura');
  await alta('empleadoCaru2', 'Pedro');

  // evaluar en el navegador, con los servicios de la app
  const enApp = (pg, fn, arg) => pg.evaluate(fn, arg);
  const grupos = (pg) => enApp(pg, async () => (await import('/src/services/caru.js')).leerGrupos());

  // ---------- Etapa 1: grupos ----------
  await ir(admin, '#/usuarios');
  await admin.waitForSelector('#grupoMiembros input[value="empleadaCaru1"]');
  await admin.check('#grupoMiembros input[value="empleadaCaru1"]');
  await admin.click('#grupoGuardar');
  await admin.waitForSelector('#toast.show:has-text("Grupo guardado")');
  ok('el administrador guarda los miembros de Administración', (await grupos(admin)).administracion.miembros.join() === 'empleadaCaru1');
  await admin.click('#toastUndo');
  const deshecho = await cuandoSeVea(() => grupos(admin), (g) => !g.administracion.miembros.length);
  ok('"Deshacer" devuelve los miembros anteriores', deshecho.administracion.miembros.length === 0);
  await admin.waitForSelector('#grupoMiembros input[value="empleadaCaru1"]:not(:checked)');
  await admin.check('#grupoMiembros input[value="empleadaCaru1"]');
  await admin.click('#grupoGuardar');
  await cuandoSeVea(() => grupos(admin), (g) => g.administracion.miembros.length === 1);
  await admin.screenshot({ path: SHOTS + '/carmencita-grupos.png', fullPage: true });

  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola")');
  ok('la empleada lee los grupos', (await grupos(emp)).administracion.miembros.join() === 'empleadaCaru1');
  const equipo = await enApp(emp, async () => (await (await import('/src/services/usuarios.js')).listarUsuarios()).map((u) => u.nombre));
  ok('la empleada lee los perfiles del equipo: ' + equipo.join(', '), equipo.includes('Laura') && equipo.includes('Pedro') && equipo.length === 3);

  // ---------- Etapa 1: copia de seguridad ----------
  await sembrar('caruFlujos/copia', { nombre: 'Copia', pasos: [{ id: 'a' }], soloAdmin: false, activo: false, arranque: 'manual', version: 1 });
  await sembrar('caruCasos/copia', { flujoId: 'copia', titulo: 'Caso de la copia', soloAdmin: false, estado: 'cancelado' });
  await sembrar('caruCasos/copia/eventos/e1', { tipo: 'cancelacion', por: 'empleadaCaru1' });
  await sembrar('caruTareas/copia', { casoId: 'copia', soloAdmin: false, estado: 'cancelada' });
  await sembrar('caruLeads/copia', { direccion: 'Calle de la copia 1', estado: 'inactivo' });
  await sembrar('caruLeads/copia/notas/n1', { texto: 'nota de la copia', por: 'empleadaCaru1' });
  const copia = await enApp(admin, async () => JSON.parse(JSON.stringify(await (await import('/src/services/datos.js')).leerTodo())));
  const tiene = (lista, id) => (lista || []).some((x) => x.id === id);
  ok('la copia incluye flujos, casos, tareas y memoria de ventas', ['caruFlujos', 'caruCasos', 'caruTareas', 'caruLeads'].every((c) => tiene(copia[c], 'copia')));
  ok('la copia incluye los eventos con su caso y las notas con su lead', copia.caruEventos?.some((e) => e.casoId === 'copia' && e.id === 'e1') && copia.caruNotas?.some((n) => n.leadId === 'copia' && n.texto === 'nota de la copia'));
  ok('la copia incluye los grupos (en config)', copia.config.find((c) => c.id === 'grupos')?.grupos.administracion.miembros.join() === 'empleadaCaru1');

  await b.close();
  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
} finally {
  vite.kill();
}
