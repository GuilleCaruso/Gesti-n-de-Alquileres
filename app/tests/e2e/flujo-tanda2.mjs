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

  // ---------- punto 4: actualización manual en Aumentos ----------
  await crearUsuario('carmen@test.com', 'clave-emp-1', 'empleadaTanda2');
  await ir('#/usuarios');
  await pg.fill('#nuUid', 'empleadaTanda2'); await pg.fill('#nuNombre', 'Carmen'); await pg.click('#nuGuardar');
  await pg.waitForSelector('td:has-text("Carmen")');
  const vencida = { proxAct: '2025-12-01' };
  const auto = await alta('711', 'Auto 3', vencida);
  const seis = await alta('712', 'Seis 6', { proxAct: '2026-09-01', frecuencia: 6 }); // al actualizarlo, la próxima queda en 2027
  const anual = await alta('713', 'Anual 12', { ...vencida, frecuencia: 12, tipoAumento: 'Fijo', pctFijo: 20 });
  await alta('714', 'Charla 1', { ...vencida, tipoAumento: 'Personalizado' });
  await ir('#/aumentos');
  await pg.fill('#idxIcl', '7.5'); await pg.click('[data-accion="guardar-indices"]');
  await pg.waitForSelector('#view tr:has-text("Seis 6")');
  const casilla = (direccion) => pg.locator(`#view tr:has-text("${direccion}") input[id^="nuevo_"]`);
  ok('el trimestral sigue con el monto sugerido', await cuandoSeVea(() => casilla('Auto 3').inputValue(), (v) => v === '108000') === '108000');
  ok('a un semestral por ICL no se le sugiere el índice del mes', (await casilla('Seis 6').inputValue()) === '' && (await casilla('Seis 6').getAttribute('placeholder')) === 'A mano');

  // la empleada entra directo con el enlace
  const ctxEmp = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
  const emp = await ctxEmp.newPage();
  emp.on('pageerror', (e) => errores.push(e.message));
  await emp.goto(BASE + '#/aumentos?filtro=manuales');
  await emp.fill('#loginEmail', 'carmen@test.com'); await emp.fill('#loginClave', 'clave-emp-1'); await emp.click('#loginBtn');
  await emp.waitForSelector('#view tr:has-text("Seis 6")');
  const lista = await emp.locator('#view tbody').innerText();
  ok('la lista manual muestra cada contrato con su motivo', /Seis 6[\s\S]*Aumenta cada 6 meses/.test(lista) && /Anual 12[\s\S]*Aumenta cada 12 meses/.test(lista) && /Charla 1[\s\S]*Personalizado: acuerdo entre partes/.test(lista));
  ok('los trimestrales no están en la lista manual', !lista.includes('Auto 3'));
  const filaEmp = (direccion) => emp.locator(`#view tr:has-text("${direccion}")`);
  ok('el porcentaje fijo viene cargado y calculado', (await filaEmp('Anual 12').locator('input[id^="pct_"]').inputValue()) === '20' && (await filaEmp('Anual 12').locator('input[id^="nuevo_"]').inputValue()) === '120000');
  await filaEmp('Seis 6').locator('input[id^="pct_"]').fill('12');
  ok('al escribir el %, se calcula el alquiler nuevo', (await filaEmp('Seis 6').locator('input[id^="nuevo_"]').inputValue()) === '112000');
  await filaEmp('Seis 6').locator('[data-accion="aplicar-aumento"]').click();
  await emp.click('#confirmarBtn');
  const c6 = await cuandoSeVea(() => dato('contratos', seis.id), (c) => c?.alquilerActual === 112000);
  ok('la empleada actualiza de a uno y queda el % en el historial', c6.alquilerActual === 112000 && c6.historial.at(-1).indice === 'ICL 12%');
  await emp.click('[data-accion="actualizar-pendientes"]');
  const texto = await emp.locator('.modal-box').innerText();
  ok('"Actualizar todos" avisa cuántos quedan a mano', texto.includes('Actualizar 1 contrato') && texto.includes('2 requieren actualización manual'));
  await emp.click('#confirmarBtn');
  const c3 = await cuandoSeVea(() => dato('contratos', auto.id), (c) => c?.alquilerActual === 108000);
  ok('"Actualizar todos" aplica el trimestral y no toca los manuales', c3.alquilerActual === 108000 && (await dato('contratos', anual.id)).alquilerActual === 100000);
  ok('en la lista manual los botones entran en la pantalla', await emp.locator('#view .table-wrap').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await emp.screenshot({ path: SHOTS + '/aumentos-manuales.png', fullPage: true });
  await ctxEmp.close();

  ok('sin errores de JavaScript', errores.length === 0);
  await pg.screenshot({ path: SHOTS + '/tanda2.png', fullPage: true });
  await b.close();
} finally {
  vite.kill();
}
