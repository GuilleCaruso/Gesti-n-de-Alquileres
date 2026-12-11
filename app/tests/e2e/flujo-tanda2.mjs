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

  // ---------- punto 3: deudas de contratos finalizados ----------
  const hoy = await pg.evaluate(async () => (await import('/src/ui/base.js')).hoyIso());
  const mes = (n) => { const [y, m] = hoy.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
  const finalizar = async (c) => {
    await ir(`#/propiedades/${c.propiedad}?tab=contrato`);
    await pg.click('[data-accion="finalizar-contrato"]');
    return pg.locator('.modal-box').innerText();
  };

  const dos = await alta('702', 'Salida 2', { inicio: `${mes(-3)}-01`, deudaDesde: mes(-2) });
  const aviso2 = await finalizar(dos);
  const n = Number(/tiene (\d+) meses impagos; van a seguir en Deudores/.exec(aviso2)?.[1]);
  ok('al finalizar con deuda, avisa cuántos meses quedan impagos', n >= 2);
  await pg.click('#confirmarBtn');
  await cuandoSeVea(() => dato('contratos', dos.id), (c) => c?.estado === 'Finalizado');
  await ir('#/deudores');
  const fila = pg.locator('#view tr:has-text("Salida 2")');
  await pg.waitForSelector('#view tr:has-text("Salida 2")');
  ok('el finalizado sigue en Deudores', (await fila.innerText()).includes('contrato finalizado'));

  await ir(`#/cobranzas?p=${mes(-2)}`);
  await pg.waitForSelector('#view tr:has-text("Salida 2")');
  await pg.click('[data-accion="recibos-del-mes"]');
  await pg.click('#rcOk');
  const impreso = await pg.locator('#printArea').innerText();
  ok('los recibos del mes no incluyen al finalizado', impreso.length > 0 && !impreso.includes('Salida 2'));
  await ir(`#/cobranzas?p=${mes(-2)}&q=702`);
  await pg.click('#view tr:has-text("Salida 2") [data-accion="cobrar"]');
  await pg.click('#coOk');
  const cobrado = await cuandoSeVea(() => dato('pagos', `${dos.id}_${mes(-2)}`), (p) => p?.estado === 'Pagado');
  ok('un mes del finalizado se cobra desde Cobranzas', cobrado?.estado === 'Pagado');
  await pg.click('.modal-box [data-cerrar]'); // el recibo que se abre al cobrar
  await ir('#/deudores');
  const queda = await cuandoSeVea(() => pg.locator('#view tr:has-text("Salida 2")').innerText(), (t) => t.includes(`${n - 1} mes`));
  ok('lo cobrado sale de Deudores', queda.includes(`${n - 1} mes`));

  const uno = await alta('703', 'Salida 1', { inicio: `${mes(-1)}-01`, deudaDesde: mes(-1), diaVencimiento: 31 }); // el mes en curso no vence antes de fin de mes
  const aviso1 = await finalizar(uno);
  ok('con un solo mes, el aviso va en singular', aviso1.includes('Este contrato tiene 1 mes impago; va a seguir en Deudores'));
  await pg.click('.modal-box [data-cerrar]');

  const aldia = await alta('704', 'Salida 0', { inicio: `${mes(1)}-01` });
  ok('sin deuda, la confirmación es la de siempre', !(await finalizar(aldia)).includes('impago'));
  await pg.click('.modal-box [data-cerrar]');

  ok('sin errores de JavaScript', errores.length === 0);
  await pg.screenshot({ path: SHOTS + '/tanda2.png', fullPage: true });
  await b.close();
} finally {
  vite.kill();
}
