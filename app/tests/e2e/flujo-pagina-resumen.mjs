// Página /resumen en el teléfono: los mismos números que Inicio, filas que se despliegan, sin internet, tamaños y temas.
// La página se prueba compilada (como se publica): la copia para abrir sin internet depende de los archivos finales.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AHORA, arrancar, crearUsuario, cuandoSeVea, escribir, ok, quieta } from './semilla.mjs';
import { ZONA } from './zona.mjs';

const APP = join(dirname(fileURLToPath(import.meta.url)), '../..');
const VITE_BIN = join(APP, 'node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const URL_RESUMEN = 'http://127.0.0.1:5291/resumen/';
const dist = mkdtempSync(join(tmpdir(), 'caruso-resumen-'));
const env = { ...process.env, VITE_EMULADOR: '1' };

const compilar = spawnSync(process.execPath, [VITE_BIN, 'build', '--outDir', dist, '--logLevel', 'error'], { cwd: APP, env, encoding: 'utf8' });
if (compilar.status !== 0) throw new Error('No se pudo compilar: ' + compilar.stderr);
const servidor = spawn(process.execPath, [VITE_BIN, 'preview', '--outDir', dist, '--port', '5291', '--strictPort', '--host', '127.0.0.1'], { cwd: APP, env, stdio: 'ignore' });
let app;
try {
  app = await arrancar({ puerto: 5290 });
  for (let i = 0; i < 60; i++) { try { await fetch(URL_RESUMEN); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('lector@test.com', 'clave-lector-1', 'lector1');
  await crearUsuario('sinalta@test.com', 'clave-lector-2', 'sinalta1');
  await escribir('lectores/lector1', { activo: true });
  await escribir('contratos/con09', { numero: '109', propertyId: 'pro09', ownerId: 'per01', tenantId: 'per21', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: '2026-12-01', fin: '2028-11-30', proxAct: '2027-03-01', frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10, honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 }, serviciosMes: 0, historial: [], deudaDesde: '2026-12' });

  // ---------- lo que ve el administrador en Inicio ----------
  const admin = await app.nueva('admin');
  await quieta(admin);
  await admin.waitForSelector('#inicioHonorarios');
  const inicio = await admin.evaluate(() => {
    const t = (s) => document.querySelector(s)?.innerText.trim();
    const tarjetas = [...document.querySelectorAll('.ini-tile')].map((x) => ({ valor: x.querySelector('.stat-value').innerText.trim(), sub: x.querySelector('.ini-sub').innerText.trim() }));
    return { cobrados: tarjetas[0].valor, deben: tarjetas[1], falta: tarjetas[2], honorarios: t('#inicioHonorarios'), contratos: t('#avisoContratos'), arreglos: t('#inicioArreglos .cell-sub'),
      meses: [...document.querySelectorAll('#inicioGrafico .ini-mes')].map((x) => [x.querySelector('span').innerText, x.querySelector('b').innerText]) };
  });

  // ---------- el teléfono ----------
  const navegador = admin.context().browser();
  const errores = [];
  const telefono = async (extra = {}) => {
    const ctx = await navegador.newContext({ timezoneId: ZONA, locale: 'es-AR', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ...extra });
    const pg = await ctx.newPage();
    await pg.clock.setFixedTime(AHORA);
    pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(URL_RESUMEN);
    return pg;
  };
  const entrar = async (pg, email, clave) => { await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn'); };
  // letra chica, cosas chicas para tocar o algo que se sale
  const revisar = (pg) => pg.evaluate(() => {
    const mal = [];
    if (document.documentElement.scrollWidth > innerWidth) mal.push(`se sale ${document.documentElement.scrollWidth - innerWidth}px`);
    const camino = document.createTreeWalker(document.getElementById('resumen'), NodeFilter.SHOW_TEXT);
    while (camino.nextNode()) { const e = camino.currentNode.parentElement; if (camino.currentNode.data.trim() && e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < (e.closest('.chica, .salir') ? 16 : 18)) mal.push('letra chica: ' + camino.currentNode.data.trim()); }
    document.querySelectorAll('button, summary, input, a').forEach((e) => { if (e.offsetParent && e.getBoundingClientRect().height < 48) mal.push('chico para tocar: ' + (e.innerText || e.id)); });
    return mal;
  });
  const bien = async (pg, donde) => { const mal = await revisar(pg); ok(`${donde}: letra, tamaño para tocar y ancho ${JSON.stringify(mal)}`, mal.length === 0); };

  const pg = await telefono();
  await pg.waitForSelector('#loginForm');
  await bien(pg, 'ingreso');
  await pg.screenshot({ path: SHOTS + '/resumen-ingreso.png' });
  await entrar(pg, 'lector@test.com', 'clave-lector-1');
  await pg.waitForSelector('#cobrados');
  const texto = (s) => pg.locator(s).innerText();
  const plano = async (s) => (await texto(s)).replace(/\s+/g, ' ').trim();

  // ---------- los mismos números que Inicio ----------
  ok(`cobrados: ${inicio.cobrados}`, (await texto('#cobrados')) === inicio.cobrados.replace(' / ', ' de '));
  const dolares = inicio.falta.sub.match(/US\$ [\d.]+/)?.[0];
  ok(`falta cobrar: ${inicio.falta.valor}`, (await plano('#falta')) === `Falta cobrar ${inicio.falta.valor}${dolares ? ` y ${dolares}` : ''}`);
  ok(`inquilinos que deben: ${inicio.deben.valor}, ${inicio.deben.sub}`, (await plano('#deben summary')) === `${inicio.deben.valor} inquilinos deben ${inicio.deben.sub}`);
  const honorarios = [await texto('#honorarios'), await texto('#honorarios + .chica b')].join(' + ');
  ok(`honorarios: ${inicio.honorarios}`, honorarios === inicio.honorarios && inicio.honorarios.includes('US$'));
  ok('noviembre tiene un cobro sin movimiento: su total no se muestra', (await pg.locator('#honorariosAntes').count()) === 0);
  ok(`arreglos: ${inicio.arreglos}`, inicio.arreglos === '1 pendiente, 1 en curso, 1 urgente' && (await plano('#arreglos summary')) === '1 arreglo urgente Hay otro sin urgencia');
  ok(`contratos: ${inicio.contratos}`, inicio.contratos.startsWith('1 contrato vencido') && (await plano('#contratos summary')) === '1 contrato por terminar Ya venció');
  const meses = await pg.locator('.fila-mes').evaluateAll((l) => l.map((x) => [x.querySelector('span').innerText, x.querySelector('b').innerText]));
  ok('cobrado por mes: ' + JSON.stringify(meses), meses.length >= 2 && JSON.stringify(meses) === JSON.stringify(inicio.meses));
  ok('propiedades: ' + await plano('#propiedades'), (await plano('#propiedades')) === 'Propiedades 9 alquiladas 0 desocupadas Este mes entró 1 y no se fue nadie');
  ok('frase y hora', (await texto('.mes h1')) === 'Diciembre viene atrasado' && (await texto('#actualizado')) === 'Actualizado a las 12:00' && (await texto('header b')) === 'Martes 15 de diciembre');
  await pg.screenshot({ path: SHOTS + '/resumen.png', fullPage: true });

  // ---------- se despliega ahí mismo ----------
  await pg.click('#deben summary');
  ok('al tocar aparecen quiénes deben, sin cambiar de pantalla', (await pg.locator('#deben li').first().isVisible()) && pg.url() === URL_RESUMEN && (await plano('#deben li >> nth=0')).includes('Debe 3 meses'));
  await pg.screenshot({ path: SHOTS + '/resumen-abierta.png', fullPage: true });
  await pg.click('#arreglos summary'); await pg.click('#contratos summary');
  ok('sin enlaces a otras pantallas', (await pg.locator('#resumen a').count()) === 0);
  await bien(pg, '390 px, todo abierto');
  for (const ancho of [360, 430]) { await pg.setViewportSize({ width: ancho, height: 844 }); await bien(pg, ancho + ' px'); }
  await pg.setViewportSize({ width: 360, height: 844 });
  await pg.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await bien(pg, '360 px con la letra al doble');
  await pg.screenshot({ path: SHOTS + '/resumen-letra-doble.png', fullPage: true });
  await pg.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.emulateMedia({ colorScheme: 'dark' });
  await pg.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  ok('sigue el tema oscuro del teléfono', (await pg.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(10, 22, 19)');
  await pg.screenshot({ path: SHOTS + '/resumen-oscuro.png', fullPage: true });
  await pg.emulateMedia({ colorScheme: 'light' });

  // ---------- lo recién leído no se vuelve a leer ----------
  await escribir('arreglos/arr90', { propertyId: 'pro03', ownerId: 'per01', contractId: null, descripcion: 'Pérdida de agua', urgente: true, etapa: 'Pendiente', costo: 0, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: '2026-12-14', historial: [] });
  await pg.reload();
  await pg.waitForSelector('#cobrados');
  await pg.waitForTimeout(3000); // lo que tardaría de sobra en leer todo de nuevo
  ok('antes de media hora muestra lo guardado, con su hora', (await plano('#arreglos summary')).startsWith('1 ') && (await texto('#actualizado')) === 'Actualizado a las 12:00');
  await pg.clock.setFixedTime(new Date(AHORA.getTime() + 31 * 60000));
  await pg.reload();
  ok('después de media hora busca de nuevo', (await cuandoSeVea(() => plano('#arreglos'), (t) => t.startsWith('2 '))).startsWith('2 ') && (await texto('#actualizado')) === 'Actualizado a las 12:31');

  // ---------- sin internet ----------
  await cuandoSeVea(() => pg.evaluate(async () => (await (await caches.open('resumen')).keys()).length), (n) => n >= 5);
  await pg.clock.setFixedTime(new Date(AHORA.getTime() + 26 * 3600000));
  await pg.context().setOffline(true);
  await pg.reload();
  await pg.waitForSelector('#aviso', { timeout: 30000 });
  ok('sin internet abre y muestra lo último, con su día y su hora: ' + await plano('#aviso'), (await plano('#aviso')).startsWith('No hay internet. Estos son los últimos datos, del martes 15 de diciembre a las 12:31.') && (await plano('#arreglos summary')).startsWith('2 '));
  await bien(pg, 'sin internet');
  await pg.screenshot({ path: SHOTS + '/resumen-sin-internet.png' });
  await pg.context().setOffline(false);
  ok('al volver internet se actualiza solo', (await cuandoSeVea(() => pg.locator('#aviso').count(), (n) => n === 0)) === 0 && (await texto('#actualizado')) === 'Actualizado a las 14:00');
  ok('la app de la oficina sigue sin copia para usar sin internet', (await admin.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)) === 0);

  // ---------- la app de la oficina no lo deja entrar ----------
  await pg.goto('http://127.0.0.1:5291/');
  await pg.waitForSelector('text=Todavía no tenés acceso');
  ok('en la app de la oficina no tiene acceso', true);
  await pg.goto(URL_RESUMEN);
  await pg.waitForSelector('#cobrados');

  // ---------- cerrar sesión ----------
  pg.once('dialog', (d) => d.dismiss());
  await pg.click('[data-salir]');
  ok('si no confirma, sigue adentro', await pg.locator('#cobrados').isVisible());
  pg.once('dialog', (d) => d.accept());
  await pg.click('[data-salir]');
  await pg.waitForSelector('#loginForm');
  ok('al cerrar sesión no queda nada guardado', (await pg.evaluate(() => localStorage.getItem('caruso.resumen'))) === null);

  // ---------- sin alta, y a quien se la sacan ----------
  await entrar(pg, 'sinalta@test.com', 'clave-lector-2');
  await pg.waitForSelector('text=Todavía no tenés acceso');
  ok('sin alta no ve ningún número', !/\$/.test(await texto('#resumen')));
  await bien(pg, 'sin acceso');
  const otro = await telefono();
  await entrar(otro, 'lector@test.com', 'clave-lector-1');
  await otro.waitForSelector('#cobrados');
  await escribir('lectores/lector1', { activo: false });
  await otro.reload();
  await otro.waitForSelector('text=Todavía no tenés acceso');
  ok('si le sacan el permiso, tampoco queda lo guardado', (await otro.evaluate(() => localStorage.getItem('caruso.resumen'))) === null);

  ok('sin errores en la página: ' + JSON.stringify([...errores, ...app.errores]), errores.length + app.errores.length === 0);
} finally {
  if (app) await app.cerrar();
  servidor.kill();
}
