// Prueba de punta a punta de las correcciones de la revisión general (un bloque por punto del informe).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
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
const BASE = 'http://127.0.0.1:5198/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hoy = new Date();
const HOY = iso(hoy);
const PERIODO = HOY.slice(0, 7);
const mesesAtras = (n) => iso(new Date(hoy.getFullYear(), hoy.getMonth() - n, 1)).slice(0, 7);
const aTexto = (s) => s.split('-').reverse().join('/');

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5198', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
let b;
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoCorr1');

  b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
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
  // vuelve recién cuando la app ya dibujó la pantalla nueva (su onhashchange corre antes que este aviso)
  const ir = (pg, ruta) => pg.evaluate((r) => new Promise((listo) => {
    if (location.hash === r) return listo();
    addEventListener('hashchange', () => listo(), { once: true });
    location.hash = r;
  }), ruta);
  const texto = (pg, sel) => pg.locator(sel).innerText();

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoCorr1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // contratos de mentira, uno por caso
  const ids = await admin.evaluate(async (anio) => {
    const m = await import('/src/services/datos.js');
    const ownerId = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    const tenantId = await m.guardar('personas', null, { nombre: 'Juan', apellido: 'Prueba', telefono: '11 0000-0000', roles: ['Inquilino'] });
    const ids = { ownerId, tenantId };
    for (const [clave, numero, direccion, extra = {}] of [['uno', '1', 'Calle Uno 100'], ['dos', '10', 'Calle Dos 200']]) {
      const propertyId = await m.guardar('propiedades', null, { direccion, localidad: 'Moreno', tipo: 'Casa', ownerId, estado: 'Disponible' });
      ids[clave] = await m.guardar('contratos', null, { numero, propertyId, ownerId, tenantId, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
        inicio: `${anio - 3}-01-01`, fin: `${anio + 2}-12-31`, proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28,
        honorarios: { tipo: 'porcentaje', valor: 5 }, ...extra });
      ids[clave + 'Prop'] = propertyId;
    }
    return ids;
  }, hoy.getFullYear());

  // ---------- A1: la deuda controlada desde hace más de un año ----------
  const VIEJO = mesesAtras(15);
  await admin.evaluate(async ({ id, periodo }) => {
    const m = await import('/src/services/datos.js');
    await m.guardar('pagos', `${id}_${periodo}`, { contractId: id, periodo, moneda: 'ARS', importe: 100000, expensas: 0, servicios: 0, pagado: 100000, estado: 'Pagado',
      fechaPago: `${periodo}-10`, medio: 'Efectivo', cobros: [{ monto: 100000, fecha: `${periodo}-10`, medio: 'Efectivo' }] });
    await m.actualizar('contratos', id, { deudaDesde: periodo });
  }, { id: ids.uno, periodo: VIEJO });
  await admin.reload();
  await admin.waitForSelector('.page-title');
  await ir(admin, '#/deudores');
  await admin.waitForSelector('#view tr:has-text("Calle Uno 100")');
  ok('A1: el mes cobrado hace 15 meses no figura como deuda', (await admin.locator(`#view [data-nav*="p=${VIEJO}"]`).count()) === 0);
  ok('A1: los meses sin cobrar sí', (await admin.locator(`#view tr:has-text("Calle Uno 100") [data-nav*="p=${mesesAtras(14)}"]`).count()) === 1);

  // ---------- A2: no se cobra con fecha futura ----------
  const fila = (pg, direccion) => pg.locator(`#view tr:has-text("${direccion}")`);
  const abrirCobro = async (pg, direccion) => {
    await ir(pg, '#/cobranzas');
    await fila(pg, direccion).locator('[data-accion="cobrar"]').click();
    await pg.waitForSelector('#coOk');
  };
  const pagoDe = (contrato, periodo = PERIODO) => admin.evaluate(async (id) => { const m = await import('/src/services/datos.js'); const p = await m.leer('pagos', id); return p && JSON.parse(JSON.stringify(p)); }, `${contrato}_${periodo}`);
  const manana = iso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1));
  await abrirCobro(admin, 'Calle Dos 200');
  await admin.fill('#coFecha', aTexto(manana));
  await admin.click('#coOk');
  const avisoFecha = await cuandoSeVea(() => texto(admin, '#toast'), (x) => x.includes('no puede ser posterior a hoy'));
  ok('A2: avisa que la fecha no puede ser posterior a hoy', avisoFecha.includes('no puede ser posterior a hoy'));
  ok('A2: y no guarda', (await pagoDe(ids.dos)) === null);
  await admin.evaluate(() => document.getElementById('modalOverlay').classList.remove('show'));

  // ---------- M1: sin los cobros no se muestra deuda ----------
  const sinPagos = await admin.evaluate(async () => {
    const deudores = await import('/src/ui/modulos/deudores.js');
    const cobranzas = await import('/src/ui/modulos/cobranzas.js');
    const { datos } = await import('/src/services/datos.js');
    const base = datos();
    const params = new URLSearchParams();
    const con = (extra) => ({ ...base, pagos: [], pagosListos: false, ...extra });
    const pantallas = (d) => [deudores.vista({ d, params }), cobranzas.vista({ d, params }), cobranzas.cobrosContratoHtml(d, base.contratos[0])];
    return { listos: base.pagosListos, cargando: pantallas(con({})), error: pantallas(con({ errorPagos: true })) };
  });
  const sinDeuda = (h) => !h.includes('Vencido') && !h.includes('Reclamar') && !h.includes('data-accion="cobrar"');
  ok('M1: la app marca los cobros como leídos cuando llegan', sinPagos.listos === true);
  ok('M1: Deudores, Cobranzas y la ficha muestran "Cargando…" hasta que llegan', sinPagos.cargando.every((h) => h.includes('Cargando') && sinDeuda(h)));
  ok('M1: si la lectura falla, lo dicen', sinPagos.error.every((h) => h.includes('No se pudieron leer los cobros') && sinDeuda(h)));

  // ---------- M2: la ficha dice lo mismo que Cobranzas y Deudores ----------
  await ir(admin, `#/propiedades/${ids.dosProp}?tab=cobros`);
  await admin.waitForSelector('#view tbody tr');
  ok('M2: la ficha no marca como vencidos meses anteriores al control de deuda', (await admin.locator('#view tbody tr').count()) === 1);

  // ---------- M4: un rechazo de la base no se disfraza de falta de conexión ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola")');
  await emp.evaluate(async () => {
    const { intentar } = await import('/src/ui/base.js');
    const m = await import('/src/services/datos.js');
    await intentar(() => m.guardar('cuentas', null, { nombre: 'No puedo', tipo: 'banco' }), 'Guardado');
  });
  ok('M4: al empleado le dice que la base no lo permite', (await texto(emp, '#toast')).includes('La base no permite este cambio'));

  // ---------- M11: al ingresar, la falta de conexión no es "contraseña incorrecta" ni "sin acceso" ----------
  const entrarCortando = async (patron) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
    await ctx.route(patron, (r) => r.abort());
    const pg = await ctx.newPage();
    await pg.goto(BASE);
    await pg.fill('#loginEmail', 'laura@test.com'); await pg.fill('#loginClave', 'clave-emp-1'); await pg.click('#loginBtn');
    return { ctx, pg };
  };
  const sinAuth = await entrarCortando((u) => u.port === '9099');
  await sinAuth.pg.waitForSelector('#loginError:not(:empty)');
  ok('M11: sin conexión no dice contraseña incorrecta', (await texto(sinAuth.pg, '#loginError')).includes('Revisá la conexión'));
  await sinAuth.ctx.close();
  const sinBase = await entrarCortando((u) => u.port === '8080');
  await sinBase.pg.waitForSelector('.login-box .section-title', { timeout: 60000 });
  ok('M11: sin conexión con la base no dice "Todavía no tenés acceso"', (await texto(sinBase.pg, '.login-box')).includes('No se pudo conectar') && (await sinBase.pg.locator('#reintentarBtn').count()) === 1);
  await sinBase.ctx.close();

  // ---------- M5: "Deshacer" un cobro también devuelve las expensas y servicios del contrato ----------
  const contrato = (id) => admin.evaluate(async (x) => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leer('contratos', x))); }, id);
  await abrirCobro(admin, 'Calle Dos 200');
  await admin.fill('#coExp', '7000');
  await admin.fill('#coServ', '3000');
  await admin.click('#coOk');
  await admin.waitForSelector('#modalOverlay.show .receipt-box');
  await admin.click('#modalOverlay.show [data-cerrar]');
  let c = await cuandoSeVea(() => contrato(ids.dos), (x) => x.serviciosMes === 3000);
  ok('M5: el cobro guarda las expensas y servicios en el contrato', c.expensas?.monto === 7000 && c.serviciosMes === 3000);
  await admin.click('#toastUndo');
  c = await cuandoSeVea(() => contrato(ids.dos), (x) => !x.serviciosMes);
  ok('M5: "Deshacer" los devuelve como estaban', !c.expensas?.aplica && !c.expensas?.monto && !c.serviciosMes);

  // ---------- M8: qué es "cobrado" en cada pantalla ----------
  await ir(admin, '#/');
  await admin.waitForSelector('#inicioGrafico');
  ok('M8: Inicio aclara que es por fecha de pago', (await texto(admin, '#inicioGrafico h2')).includes('por fecha de pago'));
  await ir(admin, '#/cobranzas');
  await admin.waitForSelector('#view .stat-grid');
  ok('M8: Cobranzas aclara que es por mes de alquiler', (await texto(admin, '#view .stat-grid')).toLowerCase().includes('cobrado de este mes de alquiler'));

  // ---------- M9: cambiar la fecha de arranque con movimientos pide confirmación ----------
  const ARRANQUE = PERIODO + '-01';
  await admin.evaluate(async (arranque) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const cuenta = { ...caja.armarCuenta({ nombre: 'Banco A', tipo: 'banco', moneda: 'ARS', soloAdmin: false, activa: true }), orden: 1 };
    const id = await m.guardar('cuentas', null, cuenta);
    await m.guardarFechaArranque(arranque);
    await m.crearMovimiento(caja.armarSaldoInicial({ cuenta: { id, ...cuenta }, monto: 1000, fecha: arranque, uid: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2' }));
  }, ARRANQUE);
  const arranqueGuardado = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return (await m.leer('config', 'caja')).fechaArranque; });
  const OTRA = PERIODO + '-02';
  await ir(admin, '#/configuracion');
  await admin.click('[data-accion="fecha-arranque"]');
  await admin.fill('#faFecha', aTexto(OTRA));
  await admin.click('#faOk');
  const pregunta = await cuandoSeVea(() => texto(admin, '#modalOverlay .modal-box'), (x) => x.includes('Ya hay movimientos'));
  ok('M9: explica el efecto y pide confirmar', pregunta.includes('Ya hay movimientos') && pregunta.includes('saldos iniciales') && (await admin.locator('#confirmarBtn').count()) === 1);
  ok('M9: sin confirmar no cambia', (await arranqueGuardado()) === ARRANQUE);
  if (await admin.locator('#confirmarBtn').count()) await admin.click('#confirmarBtn');
  ok('M9: confirmando, cambia', (await cuandoSeVea(arranqueGuardado, (x) => x === OTRA)) === OTRA);

  // ---------- M10: si falla un cambio en Usuarios, se avisa ----------
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'fantasmaCorr1'); await admin.fill('#nuNombre', 'Fantasma');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Fantasma")');
  // lo borran por fuera mientras la lista sigue en pantalla: el cambio tiene que fallar
  const borrado = await fetch('http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/usuarios/fantasmaCorr1', { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  if (!borrado.ok) throw new Error('No se pudo borrar el usuario de prueba');
  await admin.click('[data-activo="fantasmaCorr1"]');
  ok('M10: avisa que no se pudo', /No se pudo|no permite/.test(await cuandoSeVea(() => texto(admin, '#toast'), (x) => /No se pudo|no permite/.test(x))));
  ok('M10: y la lista queda como está en la base', (await cuandoSeVea(async () => (await admin.locator('#view table').count()) === 1 && (await admin.locator('td:has-text("Fantasma")').count()) === 0, (x) => x)));

  // ---------- B6: Inicio también cuenta el mes actual vencido ----------
  const textosDeuda = await admin.evaluate(async () => {
    const { vistaInicio } = await import('/src/ui/inicio.js');
    const { datos } = await import('/src/services/datos.js');
    const d = { ...datos(), contratos: [], pagos: [], arreglosAbiertos: [] };
    const perfil = (rol) => ({ rol, activo: true, nombre: 'X', uid: 'x' });
    return vistaInicio(perfil('admin'), d) + vistaInicio(perfil('empleado'), d);
  });
  ok('B6: no dice "meses anteriores"', !/meses anteriores/i.test(textosDeuda) && textosDeuda.includes('Alquileres vencidos sin pagar') && textosDeuda.includes('Nadie tiene alquileres vencidos'));

  // ---------- B7: un contrato ya vencido "venció", no "termina" ----------
  await admin.evaluate(async ({ ownerId, tenantId, fin, anio }) => {
    const m = await import('/src/services/datos.js');
    const propertyId = await m.guardar('propiedades', null, { direccion: 'Calle Tres 300', localidad: 'Moreno', tipo: 'Casa', ownerId, estado: 'Disponible' });
    await m.guardar('contratos', null, { numero: '100', propertyId, ownerId, tenantId, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
      inicio: `${anio - 3}-01-01`, fin, proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } });
  }, { ownerId: ids.ownerId, tenantId: ids.tenantId, anio: hoy.getFullYear(), fin: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 0)) });
  await ir(emp, '#/');
  await emp.waitForSelector('#inicioPorTerminar:has-text("N° 100")', { timeout: 10000 });
  const terminar = await texto(emp, '#inicioPorTerminar');
  ok('B7: dice "Venció el"', terminar.includes('Venció el') && !terminar.includes('Termina el'));

  // el contrato 1 no tiene que traer también el 10 y el 100: el 10 también tiene que deber para que se note
  await admin.evaluate(async ({ id, desde }) => { const m = await import('/src/services/datos.js'); await m.actualizar('contratos', id, { deudaDesde: desde }); }, { id: ids.dos, desde: mesesAtras(1) });
  await ir(admin, '#/');
  await admin.waitForSelector('#inicioAtencion [data-nav^="/deudores?q=1&"], #inicioAtencion [data-nav="/deudores?q=1"]');
  await admin.locator('#inicioAtencion [data-nav^="/deudores?q=1&"], #inicioAtencion [data-nav="/deudores?q=1"]').first().click();
  await admin.waitForSelector('#view table');
  ok('B8: muestra solo ese contrato, con el número en el buscador', (await admin.locator('#view tbody tr').count()) === 1 && (await admin.inputValue('#filtroDeudores')) === '1');
  // con el "1" seleccionado llega un cambio de la base y la pantalla se redibuja: lo escrito tiene que reemplazarlo igual
  // seleccionar en un solo paso dentro de la página: un redibujo no se puede meter en el medio
  await admin.evaluate(() => { const el = document.getElementById('filtroDeudores'); el.focus(); el.select(); window.__buscadorViejo = el; });
  await admin.evaluate(async (id) => { const m = await import('/src/services/datos.js'); await m.actualizar('contratos', id, { nota: 'redibujo' }); }, ids.uno);
  await admin.waitForFunction(() => !window.__buscadorViejo.isConnected);
  await admin.keyboard.insertText('calle');
  ok('B8: escribiendo otra cosa vuelve la búsqueda normal', (await admin.inputValue('#filtroDeudores')) === 'calle' && (await admin.locator('#view tbody tr').count()) >= 2);

  // ---------- B9: en el celular, las tarjetas de Cobranzas y Deudores van de a dos ----------
  await admin.setViewportSize({ width: 390, height: 844 });
  for (const [ruta, nombre] of [['#/cobranzas', 'Cobranzas'], ['#/deudores', 'Deudores']]) {
    await ir(admin, ruta);
    await admin.waitForSelector('#view .stat-tile');
    const cajas = await admin.locator('#view .stat-tile').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), der: r.right }; }));
    ok(`B9: ${nombre}, de a dos y dentro de la pantalla`, new Set(cajas.map((c) => c.x)).size <= 2 && cajas.every((c) => c.der <= 390));
    await admin.screenshot({ path: join(SHOTS, `correcciones-b9-${nombre.toLowerCase()}.png`) });
  }
  await admin.setViewportSize({ width: 1280, height: 900 });

  // ---------- B10: la tarjeta de caja no ofrece cuentas inactivas sin saldo ----------
  await admin.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre: 'Cuenta vieja', tipo: 'banco', moneda: 'ARS', soloAdmin: false, activa: false }), orden: 2 });
  });
  await ir(admin, '#/');
  await admin.waitForSelector('#inicioCajaSel optgroup option:has-text("Banco A")', { state: 'attached' });
  ok('B10: la cuenta inactiva sin saldo no se ofrece', (await admin.locator('#inicioCajaSel option:has-text("Cuenta vieja")').count()) === 0);

  // ---------- fin ----------
  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
} finally {
  await b?.close();
  vite.kill();
}
