// Prueba de punta a punta: N° de operación en los cobros por transferencia (campo, duplicado, recibo y Excel).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readSheet } from 'read-excel-file/node';
import { ZONA } from './zona.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5196/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hoy = new Date();
const PERIODO = iso(hoy).slice(0, 7);
const ARRANQUE = PERIODO + '-01';
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MES = `${MESES[hoy.getMonth()]} ${hoy.getFullYear()}`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5196', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { window.print = () => {}; });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errores.push(e.message));
  const ir = async (ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = (sel) => pg.locator(sel).innerText();

  await pg.goto(BASE);
  await pg.fill('#loginEmail', 'guillermo@test.com'); await pg.fill('#loginClave', 'clave-admin-1'); await pg.click('#loginBtn');
  await pg.waitForSelector('.page-title:has-text("Hola")');

  await pg.evaluate(async ({ anio, arranque }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ownerId = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    const tenantId = await m.guardar('personas', null, { nombre: 'Juan', apellido: 'Prueba', roles: ['Inquilino'] });
    for (const [numero, direccion] of [['11', 'Calle Uno 100'], ['22', 'Calle Dos 200'], ['33', 'Calle Tres 300']]) {
      const propertyId = await m.guardar('propiedades', null, { direccion, localidad: 'Moreno', tipo: 'Casa', ownerId, estado: 'Disponible' });
      await m.guardar('contratos', null, { numero, propertyId, ownerId, tenantId, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
        inicio: `${anio - 3}-01-01`, fin: `${anio + 2}-12-31`, proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28,
        honorarios: { tipo: 'porcentaje', valor: 5 } });
    }
    let orden = 1;
    for (const [nombre, tipo] of [['Banco A', 'banco'], ['Caja chica de prueba', 'efectivo']]) {
      await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda: 'ARS', soloAdmin: false, activa: true }), orden: orden++ });
    }
    await m.guardarFechaArranque(arranque);
  }, { anio: hoy.getFullYear(), arranque: ARRANQUE });

  const base = () => pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });
  const pagoDe = async (direccion) => {
    const d = await base();
    const c = d.contratos.find((x) => x.propertyId === d.propiedades.find((p) => p.direccion === direccion).id);
    return { pago: d.pagos.find((x) => x.contractId === c.id && x.periodo === PERIODO), movs: d.movimientos.filter((x) => x.contractId === c.id) };
  };
  const fila = (direccion) => pg.locator(`#view tr:has-text("${direccion}")`);
  const abrirCobro = async (direccion) => {
    await ir('#/cobranzas');
    await fila(direccion).locator('[data-accion="cobrar"]').click();
    await pg.waitForSelector('#coOk');
  };
  const porTransferencia = async (direccion, operacion) => {
    await abrirCobro(direccion);
    await pg.selectOption('#coMedio', 'Transferencia');
    await pg.selectOption('#coCuenta', { label: 'Banco A' });
    await pg.fill('#coOperacion', operacion);
  };
  const confirmar = async (boton = '#coOk') => {
    await pg.click(boton);
    await pg.waitForSelector('#modalOverlay.show .receipt-box');
    const recibo = await texto('#modalOverlay .receipt-box');
    await pg.click('#modalOverlay.show [data-cerrar]');
    return recibo;
  };
  const deshacer = async (direccion) => {
    await ir('#/cobranzas');
    await fila(direccion).locator('[data-accion="deshacer-cobro"]').click();
    await fila(direccion).locator('[data-accion="cobrar"]').waitFor();
  };

  // ---------- efectivo: sin campo y sin renglón en el recibo ----------
  await abrirCobro('Calle Uno 100');
  ok('en efectivo no aparece el N° de operación', !(await pg.locator('#coOperacion').isVisible()));
  await pg.selectOption('#coCuenta', { label: 'Caja chica de prueba' });
  const efectivo = await confirmar();
  ok('el recibo en efectivo no nombra medio de pago ni operación', !efectivo.includes('Medio de pago') && !efectivo.includes('Op. N°'));
  ok('en efectivo no se guarda número', (await pagoDe('Calle Uno 100')).pago.cobros[0].operacion === undefined);

  // ---------- transferencia: obligatorio ----------
  await porTransferencia('Calle Dos 200', '');
  ok('por transferencia aparece el campo', await pg.locator('#coOperacion').isVisible());
  await pg.click('#coOk');
  await pg.waitForSelector('#toast:has-text("Cargá el N° de operación")');
  await pg.fill('#coOperacion', '1-2');
  await pg.click('#coOk');
  await pg.waitForSelector('#toast:has-text("de 4 a 40")');
  ok('sin número válido no cobra', (await pagoDe('Calle Dos 200')).pago === undefined);
  await pg.fill('#coOperacion', ' ab-12.34 cd ');
  await pg.screenshot({ path: SHOTS + '/numero-operacion.png' });
  const recibo = await confirmar();
  ok('el recibo muestra el medio y el número: ' + recibo.replace(/\s+/g, ' '), recibo.includes('Transferencia – Op. N° AB1234CD'));
  let dos = await pagoDe('Calle Dos 200');
  ok('se guarda normalizado en el cobro y no en el movimiento', dos.pago.cobros[0].operacion === 'AB1234CD' && dos.movs.length === 1 && !JSON.stringify(dos.movs[0]).includes('AB1234CD'));
  await ir('#/cobranzas');
  await fila('Calle Dos 200').locator('[data-accion="ver-recibo"]').click();
  ok('"Recibo" de la lista también lo muestra', (await texto('#modalOverlay .receipt-box')).includes('Op. N° AB1234CD'));
  await pg.click('#modalOverlay.show [data-cerrar]');

  // ---------- recibos del mes: sin cambios ----------
  await pg.click('[data-accion="recibos-del-mes"]');
  await pg.click('#rcOk');
  ok('los recibos del mes no llevan número', !(await pg.evaluate(() => document.getElementById('printArea').innerText)).includes('Op. N°'));

  // ---------- duplicado ----------
  await porTransferencia('Calle Tres 300', 'AB 1234 CD');
  await pg.click('#coOk');
  await pg.waitForSelector('#coDup:visible');
  const aviso = await texto('#coDup');
  ok('avisa dónde se registró: ' + aviso, aviso.includes(`Este comprobante ya se registró en el contrato N° 22, ${MES}`));
  ok('sin confirmar no guarda', (await pagoDe('Calle Tres 300')).pago === undefined);
  await pg.fill('#coOperacion', 'AB1234CE');
  ok('al cambiar el número el aviso se va', !(await pg.locator('#coDup').isVisible()));
  await pg.fill('#coOperacion', 'AB1234CD');
  await pg.click('#coOk');
  await pg.waitForSelector('#coDup:visible');
  await pg.screenshot({ path: SHOTS + '/numero-duplicado.png' });
  await confirmar('#coDupOk');
  ok('confirmando se guarda igual', (await pagoDe('Calle Tres 300')).pago.cobros[0].operacion === 'AB1234CD');

  // ---------- deshacer libera el número ----------
  await deshacer('Calle Tres 300');
  await deshacer('Calle Dos 200');
  await porTransferencia('Calle Dos 200', 'AB1234CD');
  await confirmar();
  ok('deshecho el cobro, el número queda libre', (await pagoDe('Calle Dos 200')).pago.cobros[0].operacion === 'AB1234CD');

  // ---------- un cobro de hace más de un año (no está cargado en pantalla) ----------
  await pg.evaluate(async (periodo) => {
    const m = await import('/src/services/datos.js');
    const c = m.datos().contratos.find((x) => x.numero === '11');
    await m.guardar('pagos', `${c.id}_${periodo}`, { contractId: c.id, periodo, moneda: 'ARS', importe: 100000, expensas: 0, servicios: 0, pagado: 100000, estado: 'Pagado',
      fechaPago: `${periodo}-10`, medio: 'Transferencia', cobros: [{ monto: 100000, fecha: `${periodo}-10`, medio: 'Transferencia', operacion: 'VIEJO123' }] });
  }, `${hoy.getFullYear() - 2}-03`);
  await porTransferencia('Calle Tres 300', 'viejo123');
  await pg.click('#coOk');
  await pg.waitForSelector('#coDup:visible');
  ok('también avisa por un cobro viejo', (await texto('#coDup')).includes(`contrato N° 11, Marzo ${hoy.getFullYear() - 2}`));
  await pg.click('#modalOverlay.show [data-cerrar]');

  // ---------- 40 caracteres: campos apilados, número entero a la vista y guardado completo ----------
  const CAMPOS = ['#coMedio', '#coCuenta', '#coOperacion'];
  const apilados = async (donde) => {
    // el ancho de la columna es scrollWidth: en 320px el campo de fecha (desde antes) la ensancha unos píxeles
    const grilla = pg.locator('#modalOverlay .form-grid');
    const [marco, columna, ...cajas] = await Promise.all([grilla.boundingBox(), grilla.evaluate((e) => e.scrollWidth), ...CAMPOS.map((s) => pg.locator(s).boundingBox())]);
    ok(`${donde}: medio, cuenta y N° de operación, uno debajo del otro y a todo el ancho`,
      cajas.every((x, i) => Math.abs(x.x - marco.x) < 2 && Math.abs(x.width - columna) < 2 && (i === 0 || x.y >= cajas[i - 1].y + cajas[i - 1].height)));
  };
  // ancho y alto del contenido contra los del campo: si sobra contenido, el número se ve cortado
  const entero = () => pg.locator('#coOperacion').evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight);
  const ANCHO_MAXIMO = 'W'.repeat(40); // las letras más anchas
  const LARGO = '1234567890ABCDEFGHIJ1234567890ABCDEFGHIJ';
  for (const [tema, width, height] of [['claro', 1280, 900], ['oscuro', 1280, 900], ['claro', 360, 740], ['oscuro', 320, 700]]) {
    await pg.setViewportSize({ width, height });
    await pg.evaluate((t) => { if (t === 'oscuro') document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme; }, tema);
    await porTransferencia('Calle Tres 300', ANCHO_MAXIMO);
    const donde = `${tema} ${width}px`;
    await apilados(donde);
    ok(`${donde}: 40 letras anchas se ven enteras`, await entero());
    await pg.fill('#coOperacion', LARGO);
    ok(`${donde}: 40 caracteres se ven enteros`, await entero());
    await pg.locator('#coOperacion').scrollIntoViewIfNeeded();
    await pg.screenshot({ path: `${SHOTS}/operacion-40-${tema}-${width}.png` });
    await pg.click('#modalOverlay.show [data-cerrar]');
  }
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.evaluate(() => { delete document.documentElement.dataset.theme; });

  await porTransferencia('Calle Tres 300', LARGO + 'K');
  await pg.click('#coOk');
  await pg.waitForSelector('#toast:has-text("de 4 a 40")');
  ok('41 caracteres no se cobran', !(await pagoDe('Calle Tres 300')).pago?.cobros?.length);
  await pg.fill('#coOperacion', LARGO);
  await pg.press('#coOperacion', 'Enter');
  ok('Enter no agrega un salto de línea', (await pg.inputValue('#coOperacion')) === LARGO);
  const reciboLargo = await confirmar();
  ok('el recibo muestra los 40 caracteres', reciboLargo.includes(`Op. N° ${LARGO}`));
  ok('los 40 caracteres se guardan completos', (await pagoDe('Calle Tres 300')).pago.cobros[0].operacion === LARGO);
  await ir('#/cobranzas');
  await fila('Calle Tres 300').locator('[data-accion="ver-recibo"]').click();
  await pg.click('#imprimirRecibo');
  await pg.emulateMedia({ media: 'print' });
  await pg.setViewportSize({ width: 794, height: 1123 }); // A4
  ok('impreso, el renglón con 40 caracteres no se sale del recibo', await pg.evaluate((n) => {
    const renglon = [...document.querySelectorAll('#printArea .receipt-row')].find((x) => x.innerText.includes(n));
    const valor = renglon?.querySelector('.rv');
    return !!valor && renglon.scrollWidth <= renglon.clientWidth && valor.getBoundingClientRect().right <= renglon.getBoundingClientRect().right + 1;
  }, LARGO));
  await pg.screenshot({ path: SHOTS + '/operacion-40-impreso.png' });
  await pg.emulateMedia({ media: null });
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.click('#modalOverlay.show [data-cerrar]');

  // ---------- Excel del resumen del mes ----------
  await ir('#/caja');
  await pg.waitForSelector('#cajaResumen');
  const [bajada] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-accion="resumen-excel"]')]);
  const movs = await readSheet(await bajada.path(), 'Movimientos');
  const col = movs[0].indexOf('N° de operación');
  ok('el Excel trae la columna con el número del cobro vigente', col > 0 && movs.filter((r) => r[col] === 'AB1234CD' && r[8] !== 'ANULADO').length === 1);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
