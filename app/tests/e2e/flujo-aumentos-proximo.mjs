// Prueba de punta a punta: aumentos del mes siguiente (se aplican desde el 25) y el flujo de Carmencita.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { fdate } from '../../src/domain/formato.js';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5211/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

// El reloj del navegador se fija en un día del mes en curso: la prueba da lo mismo cualquier día que se corra.
const dos = (n) => String(n).padStart(2, '0');
const hoy = new Date();
const y = hoy.getFullYear();
const m = hoy.getMonth() + 1;
const ESTE = `${y}-${dos(m)}`;
const SIGUIENTE = m === 12 ? `${y + 1}-01` : `${y}-${dos(m + 1)}`;
const elDia = (d) => new Date(y, m - 1, d, 12, 0, 0);
const texto2 = fdate;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5211', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { window.impresiones = 0; window.print = () => { window.impresiones += 1; }; window.abiertos = []; window.open = (u) => { window.abiertos.push(u); return {}; }; });
  const pg = await ctx.newPage();
  await pg.clock.setFixedTime(elDia(10));
  pg.on('pageerror', (e) => errores.push(e.message));
  await pg.goto(BASE);
  await pg.fill('#loginEmail', 'guillermo@test.com'); await pg.fill('#loginClave', 'clave-admin-1'); await pg.click('#loginBtn');
  await pg.waitForSelector('.page-title:has-text("Hola")');
  const ir = async (ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = async (sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');
  const hasta = (sel, que) => cuandoSeVea(() => texto(sel), (t) => t.includes(que));

  const ids = await pg.evaluate(async ({ prox }) => {
    const d = await import('/src/services/datos.js');
    const c = await import('/src/services/caru.js');
    const ids = {};
    ids.juan = await d.guardar('personas', null, { nombre: 'Juan', apellido: 'Prueba', telefono: '11 5555-0000', roles: ['Inquilino'] });
    ids.ana = await d.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    for (const [clave, numero, direccion, extra] of [['a', '31', 'Calle Uno 1', { tipoAumento: 'ICL', frecuencia: 3 }], ['m', '32', 'Calle Dos 2', { tipoAumento: 'IPC', frecuencia: 6 }]]) {
      const propertyId = await d.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ids.ana });
      ids[clave] = await d.guardar('contratos', null, { numero, propertyId, ownerId: ids.ana, tenantId: ids.juan, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
        inicio: '2025-01-01', fin: '2030-12-31', proxAct: `${prox}-01`, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 }, historial: [], ...extra });
    }
    await d.guardarIndices(10, 8);
    const resp = { tipo: 'admin' };
    await c.guardarFlujos([{ id: 'aumentos', nombre: 'Aumentos del mes', descripcion: '', arranque: 'recurrente', activo: true, soloAdmin: false, version: 1,
      recurrencia: { frecuencia: 'mensual', dia: 1, responsable: resp },
      pasos: [{ id: 'lista', tipo: 'checklist', titulo: 'Aumentos', pregunta: '¿Hiciste los aumentos del mes?', plazo: { dias: 0, desde: 'pasoAnterior' }, items: ['Aplicar'], responsable: resp,
        luego: { accion: 'terminar', resultado: 'Hecho' }, enlace: { modulo: 'aumentos', filtro: 'manuales' } }] }]);
    return ids;
  }, { prox: SIGUIENTE });

  // ---------- antes del 25 se ven, pero no se aplican ----------
  await ir('#/aumentos?filtro=proximo');
  await pg.waitForSelector(`#nuevo_${ids.a}`);
  ok('la vista del mes siguiente trae los dos contratos', (await texto('#view')).includes('Calle Uno 1') && (await texto('#view')).includes('Calle Dos 2'));
  ok('antes del 25 no se puede aplicar y lo dice', (await pg.locator('#view [data-accion="aplicar-aumento"]').first().isDisabled())
    && (await pg.locator('[data-accion="actualizar-pendientes"]').isDisabled()) && (await texto('#view')).includes(`Se pueden aplicar desde el ${texto2(`${ESTE}-25`)}`));

  // ---------- desde el 25 ----------
  await pg.clock.setFixedTime(elDia(25));
  await ir('#/aumentos'); await ir('#/aumentos?filtro=proximo');
  ok('el calculado viene sugerido y el manual pide el %', (await pg.inputValue(`#nuevo_${ids.a}`)) === '110000' && (await pg.locator(`#pct_${ids.m}`).count()) === 1);
  await pg.click('[data-accion="actualizar-pendientes"]');
  ok('"Actualizar todos" dice desde cuándo rige y que el manual no se toca', (await texto('#modalOverlay.show')).includes(texto2(`${SIGUIENTE}-01`)) && (await texto('#modalOverlay.show')).includes('1 requiere actualización manual'));
  await pg.click('#confirmarBtn');
  await pg.waitForSelector(`#view tr:has-text("Calle Uno 1"):has-text("Aplicado")`);
  await pg.fill(`#pct_${ids.m}`, '5');
  await pg.click(`[data-accion="aplicar-aumento"][data-id="${ids.m}"]`);
  await pg.click('#confirmarBtn');
  await pg.waitForSelector(`#view tr:has-text("Calle Dos 2"):has-text("Aplicado")`);
  await pg.screenshot({ path: join(SHOTS, 'aumentos-proximo.png'), fullPage: true });

  await pg.click(`[data-accion="whatsapp-aumento"][data-id="${ids.a}"]`);
  const mensaje = await pg.evaluate(() => decodeURIComponent(window.abiertos.at(-1) || ''));
  ok('el WhatsApp de uno ya aplicado dice el monto y desde cuándo: ' + mensaje, mensaje.includes(texto2(`${SIGUIENTE}-01`)) && mensaje.includes('110.000'));
  const filaAvisada = await cuandoSeVea(() => pg.locator(`#view tr:has-text("Calle Uno 1")`).innerText(), (t) => t.includes('Avisado el'));
  ok('la fila aplicada queda marcada como avisada', filaAvisada.includes('Avisado el'));
  await pg.click(`[data-accion="nota-aumento"][data-id="${ids.a}"]`);
  const nota = await cuandoSeVea(() => pg.evaluate(() => document.querySelector('#printArea')?.textContent || ''), (t) => t.includes('110.000'));
  ok('la nota impresa dice desde cuándo rige', nota.includes(texto2(`${SIGUIENTE}-01`)) && nota.includes('110.000') && nota.includes('100.000'));

  // ---------- este mes no cambia ----------
  const fila = `#view tr:has-text("Calle Uno 1")`;
  await ir(`#/cobranzas?p=${ESTE}`); await pg.waitForSelector(fila);
  ok('Cobranzas de este mes sigue con el monto viejo: ' + await texto(fila), (await texto(fila)).includes('100.000') && !(await texto(fila)).includes('110.000'));
  await ir(`#/cobranzas?p=${SIGUIENTE}`); await pg.waitForSelector(fila);
  ok('la del mes que viene sale con el nuevo: ' + await texto(fila), (await texto(fila)).includes('110.000'));
  await ir('#/contratos'); await pg.waitForSelector(fila);
  ok('la lista de contratos muestra el vigente y desde cuándo cambia: ' + await texto(fila), (await texto(fila)).includes('100.000') && (await texto(fila)).includes(`Desde ${texto2(`${SIGUIENTE}-01`)}`));

  // ---------- deshacer ----------
  await ir('#/aumentos?filtro=proximo');
  await pg.click(`[data-accion="deshacer-proximo"][data-id="${ids.a}"]`);
  await pg.click('#confirmarBtn');
  await pg.waitForSelector(`[data-accion="aplicar-aumento"][data-id="${ids.a}"]`);
  await ir('#/contratos'); await pg.waitForSelector(fila);
  ok('deshacer lo deja como antes', !(await hasta(fila, '100.000')).includes('Desde'));

  // ---------- Carmencita: el flujo ya cargado se pasa al día 25 ----------
  await ir('#/carmencita?t=flujos');
  await pg.waitForSelector('[data-accion="car-aumentos-25"]');
  await pg.click('[data-accion="car-aumentos-25"]');
  await pg.click('#confirmarBtn');
  await pg.waitForSelector('#carFlujos tr:has-text("Aumentos del mes siguiente")');
  ok('queda el día 25 y el aviso desaparece', (await texto('#carFlujos tr:has-text("Aumentos del mes siguiente")')).includes('El día 25') && (await pg.locator('[data-accion="car-aumentos-25"]').count()) === 0);
  const flujo = await pg.evaluate(async () => (await (await import('/src/services/caru.js')).flujosDelServidor()).find((f) => f.id === 'aumentos'));
  ok('conserva quién se ocupa y sube la versión', flujo.version === 2 && flujo.recurrencia.responsable.tipo === 'admin' && flujo.pasos[0].responsable.tipo === 'admin');

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
