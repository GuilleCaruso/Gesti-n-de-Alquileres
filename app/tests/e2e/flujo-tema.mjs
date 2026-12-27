// Prueba de punta a punta de la nuevo diseño: tema claro/oscuro y que la impresión no cambie.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador, esTipografiaBloqueada } from './navegador.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { ZONA } from './zona.mjs';
import { abrirMenuUsuario, cambiarTema } from './menu.mjs';
import { guardada } from './ventanas.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5190/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const dos = (n) => String(n).padStart(2, '0');
const hoy = new Date();
const PERIODO = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}`;
const ARRANQUE = `${PERIODO}-01`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5190', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoTema1');

  const b = await abrirNavegador();
  const errores = [];
  const nueva = async (email, clave, opciones = {}) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 }, ...opciones });
    await ctx.addInitScript(() => { window.impresiones = 0; window.print = () => { window.impresiones += 1; }; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => { if (m.type() === 'error' && !esTipografiaBloqueada(m)) errores.push(m.text()); });
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    return pg;
  };
  const ir = async (pg, ruta) => { await guardada(pg); await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const tema = (pg) => pg.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const fondo = (pg, sel) => pg.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, sel);
  const luz = (rgb) => { const [r, g, b] = rgb.match(/\d+/g).map(Number); return (r + g + b) / 3; };

  const admin = await nueva('guillermo@test.com', 'clave-admin-1', { colorScheme: 'dark' });
  await admin.waitForSelector('.page-title:has-text("Hola")');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoTema1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // ---------- por defecto claro (aunque el sistema esté en oscuro) y el botón ----------
  ok('por defecto el tema es claro, aunque el sistema operativo esté en oscuro', (await tema(admin)) === null && luz(await fondo(admin, 'body')) > 200);
  const boton = admin.locator('#temaBtn');
  ok('el botón avisa a qué tema cambia', (await boton.getAttribute('aria-label')) === 'Cambiar a tema oscuro');
  await admin.fill('#buscadorGlobal', 'xyz');
  await cambiarTema(admin);
  ok('al tocarlo pasa a oscuro, con fondo oscuro, sin perder lo escrito en el buscador', (await tema(admin)) === 'dark' && luz(await fondo(admin, 'body')) < 60 && (await admin.inputValue('#buscadorGlobal')) === 'xyz' && (await boton.getAttribute('aria-label')) === 'Cambiar a tema claro');
  ok('la barra de arriba es oscura en oscuro', luz(await fondo(admin, '.topbar')) < 60);
  await admin.reload();
  await admin.waitForSelector('.page-title');
  ok('el tema se recuerda al recargar', (await tema(admin)) === 'dark' && (await boton.getAttribute('aria-label')) === 'Cambiar a tema claro');
  // sin parpadeo: aplicado antes de que cargue el código de la app
  const ctxSin = await b.newContext({ timezoneId: ZONA });
  const pgSin = await ctxSin.newPage();
  await pgSin.goto(BASE);
  await pgSin.evaluate(() => localStorage.setItem('caruso.tema', 'oscuro'));
  await pgSin.route('**/src/main.js*', (r) => r.abort());
  await pgSin.reload({ waitUntil: 'domcontentloaded' });
  ok('el tema oscuro ya está puesto antes de que arranque la app (sin parpadeo)', (await tema(pgSin)) === 'dark' && luz(await fondo(pgSin, 'body')) < 60);
  await ctxSin.close();
  await cambiarTema(admin);
  ok('vuelve a claro y se recuerda', (await tema(admin)) === null && (await admin.evaluate(() => localStorage.getItem('caruso.tema'))) === 'claro');

  // ---------- datos de mentira ----------
  const ids = await admin.evaluate(async ({ fecha, periodo, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, dni: rol === 'Propietario' ? '10.000.000' : '', roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.juan = await persona('Juan', 'Prueba', 'Inquilino');
    ids.casaA = await m.guardar('propiedades', null, { direccion: 'Casa A 100', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ids.ana });
    ids.cA = await m.guardar('contratos', null, { numero: '11', propertyId: ids.casaA, ownerId: ids.ana, tenantId: ids.juan, estado: 'Activo', moneda: 'ARS', alquilerActual: 500000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
      proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } });
    ids.banco = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre: 'Banco Uno', tipo: 'banco', moneda: 'ARS', soloAdmin: false, activa: true }), orden: 1 });
    await m.guardar('pagos', `${ids.cA}_${periodo}`, { contractId: ids.cA, periodo, moneda: 'ARS', importe: 500000, expensas: 0, servicios: 0, pagado: 500000, estado: 'Pagado', fechaPago: fecha, medio: 'Transferencia', vencimiento: `${periodo}-28`, cobros: [{ monto: 500000, fecha, medio: 'Transferencia' }] });
    await m.guardarFechaArranque(fecha);
    await m.crearMovimiento({ cuentaId: ids.banco, moneda: 'ARS', soloAdmin: false, tipo: 'ingreso', fecha, periodo, monto: 500000, reparto: [{ titular: 'prop:' + ids.ana, monto: 475000 }, { titular: 'honorarios', monto: 25000 }],
      origen: { tipo: 'cobro', id: `${ids.cA}_${periodo}`, detalle: 'Alquiler – Casa A 100 – Ana Ejemplo' }, propertyId: ids.casaA, contractId: ids.cA });
    return ids;
  }, { fecha: ARRANQUE, periodo: PERIODO, anio: hoy.getFullYear() });
  await ir(admin, "#/inicio");
  await admin.reload();
  await admin.waitForSelector('.page-title:has-text("Hola")');

  // ---------- el buscador global encuentra un DNI escrito sin puntos ----------
  // los resultados se calculan al escribir, una sola vez: se escribe recién cuando las personas ya llegaron
  await cuandoSeVea(() => admin.evaluate(async () => (await import('/src/services/datos.js')).datos().personas.length), (n) => n >= 2);
  for (const escrito of ['10000000', '10 000 000']) {
    await admin.fill('#buscadorGlobal', escrito);
    await admin.waitForSelector('#resultados.show');
    const res = await admin.locator('#resultados').innerText();
    ok(`el buscador global encuentra el DNI 10.000.000 escribiendo "${escrito}"`, res.includes('Ejemplo') && res.includes('DNI 10.000.000'));
  }
  await admin.fill('#buscadorGlobal', '');

  // ---------- la impresión es igual con cualquier tema ----------
  // Se juntan: el HTML impreso, el estilo calculado de cada elemento (en modo impresión) y una captura de la hoja.
  const huella = async (pg, etiqueta) => {
    await pg.emulateMedia({ media: 'print' });
    await pg.setViewportSize({ width: 794, height: 1123 });
    await pg.evaluate(() => document.fonts.ready);
    const r = await pg.evaluate(() => {
      const area = document.getElementById('printArea');
      const props = ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor', 'borderLeftColor', 'borderRightColor', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'opacity', 'textDecorationColor'];
      const estilos = [...area.querySelectorAll('*')].map((e) => { const c = getComputedStyle(e); return e.tagName + ':' + props.map((p) => c[p]).join('|'); }).join('\n');
      return { html: area.innerHTML, estilos, base: getComputedStyle(area).fontFamily };
    });
    const png = await pg.locator('#printArea').screenshot();
    await pg.emulateMedia({ media: 'screen' });
    await pg.setViewportSize({ width: 1280, height: 900 });
    return { ...r, png: png.toString('base64'), etiqueta };
  };
  const cerrarModal = async (pg) => { if (await pg.locator('#modalOverlay.show').count()) await pg.click('#modalOverlay.show [data-cerrar]'); };
  const imprimirTodo = async (pg) => {
    const huellas = {};
    await ir(pg, '#/cobranzas');
    await pg.locator(`#view tr:has-text("Casa A 100") [data-accion="ver-recibo"]`).click();
    await pg.waitForSelector('#modalOverlay.show .receipt-box');
    huellas.recibo = { vistaPrevia: await pg.evaluate(() => getComputedStyle(document.querySelector('#modalOverlay .receipt-box')).backgroundColor) };
    await pg.click('#imprimirRecibo');
    Object.assign(huellas.recibo, await huella(pg, 'recibo'));
    await cerrarModal(pg);
    await pg.click('[data-accion="recibos-del-mes"]');
    await pg.click('#rcOk');
    huellas.recibosMes = await huella(pg, 'recibos del mes');
    await ir(pg, `#/propietarios/${ids.ana}`);
    await pg.waitForSelector('#fichaSaldo');
    const hayLiq = await pg.locator('[data-accion="imprimir-liquidacion"]').count();
    if (!hayLiq) { await pg.click('[data-accion="emitir-liquidacion"]'); await pg.click('#lqEmitir'); await pg.waitForSelector('#lqVista'); }
    else { await pg.locator('[data-accion="ver-liquidacion"]').first().click(); await pg.waitForSelector('#lqVista'); }
    huellas.vistaLiquidacion = await pg.evaluate(() => getComputedStyle(document.querySelector('#lqVista')).backgroundColor);
    await pg.click('#lqImprimir');
    huellas.liquidacion = await huella(pg, 'liquidación');
    await cerrarModal(pg);
    await ir(pg, '#/caja');
    await pg.waitForSelector('[data-accion="resumen-imprimir"]');
    await pg.click('[data-accion="resumen-imprimir"]');
    huellas.resumen = await huella(pg, 'resumen del mes');
    return huellas;
  };
  const claro = await imprimirTodo(admin);
  ok('se imprimen recibo, recibos del mes, liquidación y resumen (con el tema claro): ' + Object.entries(claro).filter(([k]) => k !== 'vistaLiquidacion').map(([k, h]) => k + ' ' + (h.html || '').length).join(', '), ['recibo', 'recibosMes', 'liquidacion', 'resumen'].every((k) => claro[k].html.length > 200));
  await cambiarTema(admin);
  ok('pasa a oscuro', (await tema(admin)) === 'dark');
  const oscuro = await imprimirTodo(admin);
  for (const k of ['recibo', 'recibosMes', 'liquidacion', 'resumen']) {
    ok(`${claro[k].etiqueta}: el contenido impreso es el mismo con tema oscuro`, claro[k].html === oscuro[k].html);
    ok(`${claro[k].etiqueta}: cada elemento se imprime con los mismos colores y tipografías`, claro[k].estilos === oscuro[k].estilos);
    ok(`${claro[k].etiqueta}: la hoja es idéntica a simple vista`, claro[k].png === oscuro[k].png);
  }
  ok('la vista previa del recibo y de la liquidación siguen blancas con tema oscuro', oscuro.recibo.vistaPrevia === 'rgb(255, 255, 255)' && oscuro.vistaLiquidacion === 'rgb(255, 255, 255)');
  ok('lo impreso va en blanco y negro sobre blanco', /color: ?rgb\(17, 17, 17\)|rgb\(17, 17, 17\)/.test(oscuro.liquidacion.estilos) && oscuro.liquidacion.estilos.includes('rgb(255, 255, 255)'));

  // ---------- cada pantalla en oscuro, con los dos roles ----------
  const pantallas = async (pg, nombre) => {
    const rutas = await pg.evaluate(() => [...document.querySelectorAll('#navList [data-nav]')].map((x) => x.dataset.nav));
    rutas.unshift('/inicio');
    let bien = rutas.length > 5;
    for (const r of rutas) {
      await ir(pg, '#' + r);
      const f = await fondo(pg, 'body');
      const s = await pg.evaluate(() => { const e = document.querySelector('.content'); return e ? getComputedStyle(e).color : ''; });
      if (luz(f) > 60 || luz(s) < 150) { bien = false; console.log('  pantalla clara o ilegible: ' + r + ' ' + f + ' ' + s); }
    }
    ok(`${nombre}: ${rutas.length} pantallas en oscuro con fondo oscuro y texto claro`, bien);
    await pg.screenshot({ path: SHOTS + `/oscuro-${nombre}.png`, fullPage: true });
  };
  await pantallas(admin, 'admin');
  await ir(admin, '#/inicio');
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  ok('el empleado también tiene el botón', (await emp.locator('#temaBtn').count()) === 1);
  await cambiarTema(emp);
  ok('y funciona', (await tema(emp)) === 'dark');
  await pantallas(emp, 'empleado');
  await emp.setViewportSize({ width: 390, height: 800 });
  await ir(emp, '#/inicio');
  await abrirMenuUsuario(emp);
  ok('en el celular el botón de tema se ve en el menú de usuario', await emp.locator('#temaBtn').isVisible());
  await emp.screenshot({ path: SHOTS + '/oscuro-celular.png', fullPage: true });

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
