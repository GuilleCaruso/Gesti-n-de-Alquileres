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
  ok('si config/indices no existe todavía, cuenta como leído en cero y se puede cargar', (await pg.inputValue('#idxIcl')) === '0' && (await pg.inputValue('#idxIpc')) === '0' && (await pg.locator('[data-accion="guardar-indices"]').isEnabled()));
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
  await ir('#/deudores?tab=finalizados');
  const fila = pg.locator('#view tr:has-text("Salida 2")');
  await pg.waitForSelector('#view tr:has-text("Salida 2")');
  ok('el finalizado sigue en Deudores', (await fila.innerText()).includes('Finalizó el'));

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
  await pg.waitForSelector('#modalOverlay.show .receipt-box');
  await pg.click('.modal-box [data-cerrar]'); // el recibo que se abre al cobrar
  await ir('#/deudores?tab=finalizados');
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

  // con la lectura de índices demorada: no aparece el trimestral, no se ven ceros ni cantidades, y no se puede guardar
  const ctxDemora = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
  await ctxDemora.addInitScript(() => { window.impresiones = 0; window.print = () => { window.impresiones += 1; }; });
  await ctxDemora.route('**/src/services/datos.js', async (route) => {
    const res = await route.fetch();
    const cuerpo = (await res.text()).replace(
      /\bonSnapshot\b/,
      'onSnapshot as __onSnapshot',
    ).replace(
      /from\s+["'][^"']*firebase_firestore[^"']*["'];/,
      (m) => `${m}\nconst onSnapshot = (ref, ...rest) => { if (ref?.path === 'config/indices') { let baja = () => {}; const errCb = rest.length >= 2 && typeof rest[rest.length - 1] === 'function' ? rest[rest.length - 1] : null; window.__soltarIndices = () => { baja = __onSnapshot(ref, ...rest); }; window.__fallarIndices = () => { if (errCb) errCb(new Error('falla simulada')); }; return () => baja(); } return __onSnapshot(ref, ...rest); };`,
    );
    await route.fulfill({ response: res, body: cuerpo });
  });
  const dem = await ctxDemora.newPage();
  dem.on('pageerror', (e) => errores.push(e.message));
  await dem.goto(BASE + '#/aumentos?filtro=manuales');
  await dem.fill('#loginEmail', 'carmen@test.com'); await dem.fill('#loginClave', 'clave-emp-1'); await dem.click('#loginBtn');
  await cuandoSeVea(
    () => dem.evaluate(async () => {
      const m = await import('/src/services/datos.js');
      return m.datos().contratos.length >= 4 && typeof window.__soltarIndices === 'function';
    }),
    Boolean,
  );
  await dem.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const textoDemora = await dem.locator('#view').innerText();
  ok('con índices demorados muestra Cargando y no muestra el trimestral ni la lista manual ni cantidades',
    textoDemora.includes('Cargando') && !textoDemora.includes('Auto 3') && !textoDemora.includes('Seis 6') && !textoDemora.includes('Requieren actualización manual') && !textoDemora.includes('actualización vencida'));
  ok('con índices demorados no se ven casillas en cero', (await dem.locator('#idxIcl, #idxIpc').count()) === 0);
  const sinGuardarDemora = await dem.evaluate(async (autoId) => {
    const { acciones } = await import('/src/ui/modulos/aumentos.js');
    const { datos } = await import('/src/services/datos.js');
    const boton = document.querySelector('[data-accion="guardar-indices"]');
    if (!boton) {
      acciones['guardar-indices']({ d: datos() });
      acciones['aplicar-aumento']({ d: datos(), ds: { id: autoId } });
      acciones['actualizar-pendientes']({ d: datos(), ds: {} });
      acciones['nota-aumento']({ d: datos(), ds: { id: autoId } });
      acciones['notas-pendientes']({ d: datos(), ds: {} });
    }
    return {
      sinBoton: !boton,
      sinModal: !document.getElementById('modalOverlay')?.classList.contains('show'),
      sinImpresion: window.impresiones === 0,
    };
  }, auto.id);
  const indicesEnBase = await pg.evaluate(async () => (await import('/src/services/datos.js')).leerDelServidor('config', 'indices'));
  ok('con índices demorados no se puede guardar, aplicar ni imprimir notas',
    sinGuardarDemora.sinBoton && sinGuardarDemora.sinModal && sinGuardarDemora.sinImpresion && indicesEnBase?.ICL === 7.5);

  await dem.evaluate(() => window.__soltarIndices());
  await dem.waitForSelector('#view tr:has-text("Seis 6")');
  const listaDespues = await dem.locator('#view tbody').innerText();
  ok('al llegar los índices se muestran los valores reales y no aparece el trimestral', (await dem.inputValue('#idxIcl')) === '7.5' && !listaDespues.includes('Auto 3'));

  // si ya se leyeron y se corta la conexión, la pantalla sigue funcionando como hoy
  await ctxDemora.setOffline(true);
  await dem.evaluate(() => { location.hash = '#/contratos'; });
  await dem.waitForSelector('#view .page-title:has-text("Contratos")');
  await dem.evaluate(() => { location.hash = '#/aumentos?filtro=manuales'; });
  await dem.waitForSelector('#view tr:has-text("Seis 6")');
  ok('si ya se leyeron y se corta la conexión, la pantalla sigue como hoy', (await dem.inputValue('#idxIcl')) === '7.5' && !(await dem.locator('#view').innerText()).includes('No se pudieron leer'));
  await ctxDemora.setOffline(false);

  // al salir o detener datos vuelve a "sin leer"
  const trasDetener = await dem.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    const antes = m.datos().indicesListos;
    m.detenerDatos();
    const d = m.datos();
    return { antes, despues: d.indicesListos, error: d.errorIndices, icl: d.indices.ICL, ipc: d.indices.IPC };
  });
  ok('al salir o cambiar de usuario vuelve a "sin leer"', trasDetener.antes === true && trasDetener.despues === false && trasDetener.error === false && trasDetener.icl === 0 && trasDetener.ipc === 0);
  await ctxDemora.close();

  // si falla la lectura de los índices: avisa y no deja guardar, aplicar ni imprimir notas
  const ctxError = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
  await ctxError.addInitScript(() => { window.impresiones = 0; window.print = () => { window.impresiones += 1; }; });
  await ctxError.route('**/src/services/datos.js', async (route) => {
    const res = await route.fetch();
    const cuerpo = (await res.text()).replace(
      /\bonSnapshot\b/,
      'onSnapshot as __onSnapshot',
    ).replace(
      /from\s+["'][^"']*firebase_firestore[^"']*["'];/,
      (m) => `${m}\nconst onSnapshot = (ref, ...rest) => { if (ref?.path === 'config/indices') { const errCb = rest.length >= 2 && typeof rest[rest.length - 1] === 'function' ? rest[rest.length - 1] : null; window.__fallarIndices = () => { if (errCb) errCb(new Error('falla simulada')); }; return () => {}; } return __onSnapshot(ref, ...rest); };`,
    );
    await route.fulfill({ response: res, body: cuerpo });
  });
  const errPg = await ctxError.newPage();
  errPg.on('pageerror', (e) => errores.push(e.message));
  await errPg.goto(BASE + '#/aumentos');
  await errPg.fill('#loginEmail', 'carmen@test.com'); await errPg.fill('#loginClave', 'clave-emp-1'); await errPg.click('#loginBtn');
  await cuandoSeVea(() => errPg.evaluate(() => typeof window.__fallarIndices === 'function'), Boolean);
  await errPg.evaluate(() => window.__fallarIndices());
  const textoError = await cuandoSeVea(() => errPg.locator('#view').innerText(), (t) => t.includes('No se pudieron leer'));
  const bloqError = await errPg.evaluate(async (autoId) => {
    const { acciones } = await import('/src/ui/modulos/aumentos.js');
    const { datos } = await import('/src/services/datos.js');
    const hayAcciones = document.querySelectorAll('[data-accion="guardar-indices"], [data-accion="aplicar-aumento"], [data-accion="actualizar-pendientes"], [data-accion="notas-pendientes"]').length;
    if (!hayAcciones) {
      acciones['guardar-indices']({ d: datos() });
      acciones['aplicar-aumento']({ d: datos(), ds: { id: autoId } });
      acciones['actualizar-pendientes']({ d: datos(), ds: {} });
      acciones['nota-aumento']({ d: datos(), ds: { id: autoId } });
      acciones['notas-pendientes']({ d: datos(), ds: {} });
    }
    return {
      sinBotones: hayAcciones === 0,
      sinModal: !document.getElementById('modalOverlay')?.classList.contains('show'),
      sinImpresion: window.impresiones === 0,
      aviso: document.getElementById('toast')?.innerText || '',
    };
  }, auto.id);
  ok('si falla la lectura de los índices, avisa y no deja guardar, aplicar ni imprimir notas',
    textoError.includes('No se pudieron leer los índices') && bloqError.sinBotones && bloqError.sinModal && bloqError.sinImpresion && bloqError.aviso.includes('No se pudieron leer los índices'));
  await ctxError.close();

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
  await emp.setViewportSize({ width: 1200, height: 900 });
  ok('en la lista manual los botones entran en la pantalla', await emp.locator('#view .table-wrap').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await emp.screenshot({ path: SHOTS + '/aumentos-manuales.png', fullPage: true });

  // ---------- avisar los aumentos a todos por WhatsApp (la empleada) ----------
  for (const [numero, direccion, telefono] of [['731', 'Aviso 1', '11 5555-0731'], ['732', 'Aviso 2', '11 5555-0732']]) {
    const inquilino = await guardar('personas', { nombre: 'Vecina', apellido: numero, telefono, roles: ['Inquilino'] });
    await alta(numero, direccion, { tenantId: inquilino, proxAct: `${mes(0)}-01` });
  }
  // sin abrir WhatsApp de verdad: se anota el enlace
  await emp.evaluate(() => { window.abiertos = []; window.open = (u) => { window.abiertos.push(u); }; location.hash = '#/aumentos'; });
  await emp.waitForSelector('#view tr:has-text("Aviso 2")');
  await emp.click('[data-accion="actualizar-pendientes"]');
  await emp.click('#confirmarBtn');
  await emp.click('[data-accion="avisar-todos"]:has-text("(2)")');
  const faltan = () => emp.locator('#avisosFaltan').innerText();
  ok('el panel arranca con los dos pendientes', (await faltan()) === 'Faltan 2 de 2');
  const siguiente = emp.locator('[data-accion="avisar-siguiente"]');
  await siguiente.dblclick();
  ok('un doble clic abre un solo WhatsApp', (await cuandoSeVea(faltan, (t) => t.startsWith('Faltan 1'))) === 'Faltan 1 de 2' && (await emp.evaluate(() => window.abiertos.length)) === 1);
  await siguiente.click();
  const listo = await cuandoSeVea(faltan, (t) => t.startsWith('Faltan 0'));
  ok('quedan todos avisados: ' + listo, listo.includes('Faltan 0 de 2') && listo.includes('Listo: se avisó a todos'));
  const enlaces = await emp.evaluate(() => window.abiertos.map(decodeURIComponent));
  ok('cada enlace va a su teléfono, con el encabezado y el monto nuevo', enlaces.length === 2
    && enlaces.every((u, i) => u.includes(`phone=549115555073${i + 1}`) && u.includes('text=Notificación automática de aumento de alquiler:\nHola Vecina!') && u.includes(`Aviso ${i + 1} pasa a ser de $ 108.000`)));
  const fila731 = emp.locator('.aviso-fila:has-text("Aviso 1")');
  ok('queda quién avisó', /Avisado el \d+\/\d+ por Carmen/.test(await fila731.innerText()));
  for (const [nombre, tema, ancho] of [['claro', 'light', 1200], ['oscuro', 'dark', 1200], ['celular', 'light', 375]]) {
    await emp.setViewportSize({ width: ancho, height: 800 });
    await emp.evaluate((t) => { document.documentElement.dataset.theme = t; }, tema);
    await emp.screenshot({ path: `${SHOTS}/avisos-${nombre}.png` });
  }
  await emp.setViewportSize({ width: 1200, height: 900 });
  await fila731.locator('[data-accion="pedir-desmarcar"]').click();
  await fila731.locator('[data-accion="desmarcar-aviso"]').click();
  ok('desmarcar lo vuelve a dejar pendiente', (await cuandoSeVea(faltan, (t) => t.startsWith('Faltan 1'))) === 'Faltan 1 de 2' && (await fila731.innerText()).includes('Pendiente'));

  // el aumento del otro se rehízo en la misma fecha con otro monto: vuelve a faltar y se avisa de nuevo
  const c732 = await pg.evaluate(async () => (await import('/src/services/datos.js')).datos().contratos.find((c) => c.numero === '732'));
  await pg.evaluate(async (c) => { const m = await import('/src/services/datos.js'); await m.actualizar('contratos', c.id, { alquilerActual: 120000, historial: [{ ...c.historial.at(-1), nuevo: 120000 }] }); }, c732);
  ok('otro monto en la misma fecha vuelve a faltar', (await cuandoSeVea(faltan, (t) => t.startsWith('Faltan 2'))) === 'Faltan 2 de 2' && (await emp.locator('.aviso-fila:has-text("Aviso 2")').innerText()).includes('Se le dijo $ 108.000'));
  await siguiente.click();
  await cuandoSeVea(faltan, (t) => t.startsWith('Faltan 1'));
  await siguiente.click();
  const rehecho = await cuandoSeVea(faltan, (t) => t.startsWith('Faltan 0'));
  ok('al avisar de nuevo reemplaza el aviso viejo', rehecho.includes('Faltan 0 de 2') && (await emp.evaluate(() => decodeURIComponent(window.abiertos.at(-1)))).includes('$ 120.000'));

  // "Ya se avisó": lo anota sin abrir WhatsApp
  await fila731.locator('[data-accion="pedir-desmarcar"]').click();
  await fila731.locator('[data-accion="desmarcar-aviso"]').click();
  await cuandoSeVea(faltan, (t) => t.startsWith('Faltan 1'));
  const enlacesAntes = await emp.evaluate(() => window.abiertos.length);
  await fila731.locator('[data-accion="ya-se-aviso"]').click();
  const marcado = await cuandoSeVea(faltan, (t) => t.startsWith('Faltan 0'));
  ok('"Ya se avisó" marca la fila, baja "Faltan" y no arma ningún enlace', marcado.includes('Faltan 0 de 2') && (await fila731.innerText()).includes('Avisado el')
    && (await emp.evaluate(() => window.abiertos.length)) === enlacesAntes);
  const enBase = await emp.evaluate(async (id) => (await import('/src/services/datos.js')).leerDelServidor('avisosAumento', id), `${await fila731.getAttribute('data-contrato')}_${mes(0)}-01`);
  ok('"Ya se avisó" queda guardado en la base', enBase?.nuevo === 108000 && enBase?.por === 'empleadaTanda2');

  await emp.waitForTimeout(1100); // pasa el freno del último WhatsApp
  // si no se puede anotar, WhatsApp se abre igual y avisa
  const abiertos = await emp.evaluate(async () => {
    const { acciones } = await import('/src/ui/modulos/aumentos.js');
    const d = (await import('/src/services/datos.js')).datos();
    const c = d.contratos.find((x) => x.numero === '731');
    const antes = window.abiertos.length;
    acciones['whatsapp-aumento']({ d: { ...d, contratos: [{ ...c, id: 'no-existe' }] }, ds: { id: 'no-existe', aplicado: '1' } });
    return window.abiertos.length - antes;
  });
  const toast = await cuandoSeVea(() => emp.locator('#toast').innerText(), (t) => t.includes('No se pudo marcar'));
  ok('si falla el registro abre WhatsApp y avisa', abiertos === 1 && toast.includes('No se pudo marcar como avisado'));
  await ctxEmp.close();

  // ---------- punto 5: mes proporcional ----------
  const [anio, nmes] = mes(0).split('-').map(Number);
  const diasMes = new Date(Date.UTC(anio, nmes, 0)).getUTCDate();
  const parte = (dias) => Math.round((310000 * dias) / diasMes / 100) * 100;
  const plata = (n) => '$ ' + n.toLocaleString('es-AR');
  const fechaCorta = (d) => `${d}/${nmes}/${anio}`;
  const alquiler = { alquilerActual: 310000, alquilerInicial: 310000 };
  const entra = await alta('721', 'Entra 17', { ...alquiler, inicio: `${mes(0)}-17`, diaVencimiento: 28 });
  await alta('722', 'Sale 15', { ...alquiler, fin: `${mes(0)}-15`, diaVencimiento: 1, deudaDesde: mes(0) });
  await alta('723', 'Sale Fin', { ...alquiler, fin: `${mes(0)}-${diasMes}` });
  await ir(`#/cobranzas?p=${mes(0)}&q=72`);
  await pg.waitForSelector('#view tr:has-text("Entra 17")');
  const renglon = (direccion) => pg.locator(`#view tr:has-text("${direccion}")`).innerText();
  const [r17, r15, rFin] = [await renglon('Entra 17'), await renglon('Sale 15'), await renglon('Sale Fin')];
  ok('el que empieza el 17 se cobra desde ese día', r17.includes(plata(parte(diasMes - 16))) && r17.includes(`proporcional: ${diasMes - 16} de ${diasMes} días`));
  ok('el que termina el 15 se cobra hasta ese día', r15.includes(plata(parte(15))) && r15.includes(`proporcional: 15 de ${diasMes} días`));
  ok('el que termina el último día se cobra entero', rFin.includes(plata(310000)) && !rFin.includes('proporcional'));
  if (Number(hoy.slice(8, 10)) > 1) {
    await ir('#/deudores');
    await pg.waitForSelector('#view tr:has-text("Sale 15")');
    ok('Deudores reclama el proporcional', (await renglon('Sale 15')).includes(plata(parte(15))));
  }
  await ir(`#/cobranzas?p=${mes(0)}&q=721`);
  await pg.click('#view tr:has-text("Entra 17") [data-accion="cobrar"]');
  const ventana = await pg.locator('.modal-box').innerText();
  ok('al cobrar avisa que es proporcional y muestra el mes entero', ventana.includes('Mes proporcional') && ventana.includes(`del 17 al ${diasMes}`) && ventana.includes(plata(310000)));
  await pg.fill('#coAlq', '1000');
  ok('el importe se puede cambiar', (await pg.locator('#coAlqNota').innerText()).includes(`el proporcional es ${plata(parte(diasMes - 16))}`));
  await pg.fill('#coAlq', String(parte(diasMes - 16)));
  await pg.click('#coOk');
  const p5 = await cuandoSeVea(() => dato('pagos', `${entra.id}_${mes(0)}`), (p) => p?.estado === 'Pagado');
  ok('queda cobrado el proporcional', p5?.importe === parte(diasMes - 16));
  const recibo = await cuandoSeVea(() => pg.locator('.modal-box').innerText(), (t) => t.includes('Correspondiente a'));
  ok('el recibo dice los días que cubre', recibo.includes(`(del ${fechaCorta(17)} al ${fechaCorta(diasMes)})`));
  await pg.click('.modal-box [data-cerrar]');
  await ir(`#/cobranzas?p=${mes(0)}`);
  await pg.click('[data-accion="recibos-del-mes"]');
  await pg.click('#rcOk');
  const hojas = await pg.locator('#printArea .receipt-box').allInnerTexts();
  const hoja = (direccion) => hojas.find((t) => t.includes(direccion)) || '';
  ok('recibos del mes: días reales en el proporcional', hoja('Sale 15').includes(`(del ${fechaCorta(1)} al ${fechaCorta(15)})`) && hoja('Sale 15').includes(plata(parte(15))));
  ok('recibos del mes: el mes entero sale como siempre', hoja('Sale Fin').includes(`(del ${fechaCorta(1)} al ${fechaCorta(diasMes)})`));
  await ir(`#/cobranzas?p=${mes(0)}&q=722`);
  await pg.screenshot({ path: SHOTS + '/proporcional.png', fullPage: true });

  // un mes que ya estaba registrado con el importe entero (de antes de este cambio) no se presenta como proporcional
  const previo = await alta('724', 'Previo 15', { ...alquiler, inicio: `${mes(0)}-15` });
  await pg.evaluate(async ([id, periodo]) => { const m = await import('/src/services/datos.js'); await m.guardar('pagos', `${id}_${periodo}`, { contractId: id, periodo, importe: 310000, moneda: 'ARS', estado: 'Pendiente', pagado: 0, cobros: [], vencimiento: `${periodo}-10` }); }, [previo.id, mes(0)]);
  await ir(`#/cobranzas?p=${mes(0)}&q=724`);
  await pg.waitForSelector('#view tr:has-text("Previo 15")');
  await pg.click('#view tr:has-text("Previo 15") [data-accion="cobrar"]');
  ok('un mes ya registrado entero no dice que es proporcional', (await pg.inputValue('#coAlq')) === '310000' && !(await pg.locator('.modal-box').innerText()).includes('Mes proporcional'));
  await pg.click('.modal-box [data-cerrar]');

  ok('sin errores de JavaScript', errores.length === 0);
  await pg.screenshot({ path: SHOTS + '/tanda2.png', fullPage: true });
  await b.close();
} finally {
  vite.kill();
}
