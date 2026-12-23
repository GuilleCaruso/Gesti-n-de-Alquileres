// Prueba de punta a punta: pestañas en Deudores ("Con contrato vigente" y "Ya se fueron")
// y constancia de boletas impagas en contratos finalizados. Corre contra los emuladores: npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { cuandoSeVea } from './esperas.mjs';
import { ZONA } from './zona.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5219/';
const SHOTS = process.env.SHOTS || tmpdir();
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5219', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
let b;
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empBoletas1');

  b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(() => {
    window.print = () => {};
    window.__wa = [];
    window.open = (u) => { window.__wa.push(u); return {}; };
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errores.push(e.message));

  await pg.goto(BASE);
  await pg.fill('#loginEmail', 'guillermo@test.com'); await pg.fill('#loginClave', 'clave-admin-1'); await pg.click('#loginBtn');
  await pg.waitForSelector('.page-title:has-text("Hola")');

  const ir = async (ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(350); };
  const texto = async (sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');
  const hoy = await pg.evaluate(async () => (await import('/src/ui/base.js')).hoyIso());
  const mes = (n) => { const [y, m] = hoy.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };

  // datos ficticios: una cuenta de caja, un vencido sin finalizar (sigue en vigentes),
  // un contrato sin deuda que vamos a finalizar, y un finalizado con deuda de alquiler
  const ids = await pg.evaluate(async ({ hoyIso, mesMenos3, mesMenos2, mesMenos1, mesMas1 }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const dueno = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    const alta = async (numero, direccion, nombreInq, tel, extra = {}) => {
      const tenantId = await m.guardar('personas', null, { nombre: nombreInq, apellido: 'Prueba', telefono: tel, roles: ['Inquilino'] });
      const propertyId = await m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', ownerId: dueno, estado: 'Disponible' });
      const id = await m.guardar('contratos', null, {
        numero, propertyId, ownerId: dueno, tenantId, inicio: `${mesMenos3}-01`, fin: '2028-12-31',
        moneda: 'ARS', alquilerActual: 100000, alquilerInicial: 100000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2030-01-01',
        diaVencimiento: 10, historial: [], estado: 'Activo', deudaDesde: mesMenos2, ...extra,
      });
      return { id, propertyId };
    };
    const cta = { ...caja.armarCuenta({ nombre: 'Banco Prueba', tipo: 'banco', moneda: 'ARS', soloAdmin: false, activa: true }), orden: 1 };
    const cuentaId = await m.guardar('cuentas', null, cta);
    await m.guardarFechaArranque(`${mesMenos2}-01`);
    await m.crearMovimiento(caja.armarSaldoInicial({ cuenta: { id: cuentaId, ...cta }, monto: 50000, fecha: `${mesMenos2}-01`, uid: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2' }));

    const vencidoActivo = await alta('801', 'Calle Vigente 100', 'Marcos', '11 4111-1111', { fin: `${mesMenos1}-15`, deudaDesde: mesMenos2 });
    const sinDeuda = await alta('802', 'Calle Salida 200', 'Carla', '11 4222-2222', { inicio: `${mesMas1}-01`, deudaDesde: mesMas1 });
    const finConAlq = await alta('803', 'Calle Mixta 300', 'Diego', '11 4333-3333', { estado: 'Finalizado', finalizadoEl: hoyIso, deudaDesde: mesMenos2 });
    return { vencidoActivo, sinDeuda, finConAlq };
  }, { hoyIso: hoy, mesMenos3: mes(-3), mesMenos2: mes(-2), mesMenos1: mes(-1), mesMas1: mes(1) });

  // foto inicial de Inicio, Cobranzas y Caja para comprobar al final que nada cambió
  await ir('#/inicio');
  await pg.waitForSelector('#inicioCaja');
  const inicioAntes = await cuandoSeVea(() => pg.locator('#view .ini-tile').allInnerTexts(), (l) => l.length >= 4);
  const movsAntes = await pg.evaluate(async () => (await (await import('/src/services/datos.js')).leerTodo()).movimientos.length);
  await ir(`#/cobranzas?p=${mes(0)}`);
  await pg.waitForSelector('#view .stat-tile');
  const cobranzasAntes = await pg.locator('#view .stat-tile').allInnerTexts();

  // ---------- 1. Finalizar un contrato sin deuda ----------
  await ir(`#/propiedades/${ids.sinDeuda.propertyId}?tab=contrato`);
  await pg.click('[data-accion="finalizar-contrato"]');
  await pg.click('#confirmarBtn');
  await cuandoSeVea(() => pg.evaluate(async (id) => (await import('/src/services/datos.js')).datos().contratos.find((x) => x.id === id)?.estado, ids.sinDeuda.id), (e) => e === 'Finalizado');

  // ---------- 2. Pestañas en Deudores y búsqueda cruzada ----------
  await ir('#/deudores');
  await pg.waitForSelector('#view tr:has-text("Calle Vigente 100")');
  const txtVig = await texto('#view');
  ok('el vencido sin finalizar sigue en "Con contrato vigente"', txtVig.includes('Calle Vigente 100') && !txtVig.includes('Calle Mixta 300'));
  ok('las pestañas muestran sus cantidades', txtVig.includes('Con contrato vigente (1)') && txtVig.includes('Ya se fueron (1)'));

  // buscar un finalizado desde "Con contrato vigente" avisa y ofrece pasar a "Ya se fueron"
  await pg.fill('#filtroDeudores', 'Mixta');
  await pg.waitForSelector('#avisoOtraPestana');
  ok('la búsqueda cruzada avisa que el resultado está en "Ya se fueron"', (await texto('#avisoOtraPestana')).includes('Ya se fueron'));
  await pg.click('#avisoOtraPestana button');
  await pg.waitForSelector('#view tr:has-text("Calle Mixta 300")');
  ok('el acceso del aviso abre la otra pestaña conservando la búsqueda', (await pg.evaluate(() => location.hash)).includes('tab=finalizados') && (await texto('#view tbody')).includes('Finalizó el'));
  await pg.fill('#filtroDeudores', '');

  // ---------- 3. Agregar boleta al contrato finalizado sin deuda ----------
  await pg.click('[data-accion="nueva-boleta"]');
  await pg.waitForSelector('#boContrato');
  await pg.selectOption('#boContrato', ids.sinDeuda.id);
  ok('propone la moneda del contrato', (await pg.inputValue('#boMoneda')) === 'ARS');
  // "Otro" exige detalle
  await pg.selectOption('#boConcepto', 'Otro');
  await pg.fill('#boDesde', mes(-1));
  await pg.fill('#boMonto', '15000');
  await pg.click('#boGuardar');
  await pg.waitForSelector('#toast.show:has-text("detalle")');
  ok('con "Otro" el detalle es obligatorio', (await pg.locator('#boGuardar').isVisible()));

  // cargamos boleta de Luz con período desde-hasta
  await pg.selectOption('#boConcepto', 'Luz');
  await pg.fill('#boDesde', mes(-2));
  await pg.fill('#boHasta', mes(-1));
  await pg.fill('#boMonto', '18500');
  await pg.fill('#boDetalle', 'Medidor 42');
  await pg.click('#boGuardar');
  await pg.waitForSelector('#view tr:has-text("Calle Salida 200")');
  const filaSalida = await texto('#view tr:has-text("Calle Salida 200")');
  ok('la boleta aparece en "Ya se fueron" con su detalle y total propio',
    filaSalida.includes('Luz') && filaSalida.includes('Medidor 42') && filaSalida.includes('$ 18.500') && filaSalida.includes('1 boleta'));

  // boleta duplicada: avisa antes de guardar y deja guardar igual
  await pg.locator('#view tr:has-text("Calle Salida 200") [data-accion="nueva-boleta"]').click();
  await pg.waitForSelector('#boConcepto');
  await pg.selectOption('#boConcepto', 'Luz');
  await pg.fill('#boDesde', mes(-2));
  await pg.fill('#boHasta', mes(-1));
  await pg.fill('#boMonto', '2500');
  await pg.click('#boGuardar');
  await pg.waitForSelector('#boDup');
  ok('si ya hay boleta pendiente del mismo contrato, concepto y período, avisa antes de guardar', (await texto('#boDup')).includes('Ya hay una boleta pendiente') && (await texto('#boGuardar')).includes('Guardar igual'));
  await pg.click('#boGuardar');
  await cuandoSeVea(() => texto('#view tr:has-text("Calle Salida 200")'), (t) => t.includes('2 boletas'));
  ok('al confirmar "Guardar igual" guarda la segunda boleta y actualiza el total', (await texto('#view tr:has-text("Calle Salida 200")')).includes('$ 21.000'));

  // agregar una boleta en USD desde la ficha del contrato finalizado (sin mezclar monedas)
  await ir(`#/propiedades/${ids.finConAlq.propertyId}?tab=contrato&c=${ids.finConAlq.id}`);
  await pg.waitForSelector('[data-accion="nueva-boleta"]');
  await pg.click('[data-accion="nueva-boleta"]');
  await pg.waitForSelector('#boConcepto');
  await pg.selectOption('#boConcepto', 'Daños');
  await pg.selectOption('#boMoneda', 'USD');
  await pg.fill('#boDesde', mes(-1));
  await pg.fill('#boMonto', '50');
  await pg.fill('#boDetalle', 'Pintura');
  await pg.click('#boGuardar');
  await pg.waitForSelector('#fichaBoletas:has-text("Daños")');
  ok('desde la ficha del contrato finalizado se agrega la boleta y se ve su total', (await texto('#view')).includes('Total boletas pendientes: US$ 50'));

  // volver a "Ya se fueron": indicadores separados (alquileres nunca se suman a boletas, monedas separadas)
  await ir('#/deudores?tab=finalizados');
  await pg.waitForSelector('#view tr:has-text("Calle Mixta 300")');
  const tilesFin = await pg.locator('#view .stat-tile').allInnerTexts();
  const tilesTexto = tilesFin.join(' | ').replace(/\s+/g, ' ');
  ok('los totales de "Ya se fueron" separan alquileres de boletas y no mezclan monedas',
    tilesTexto.includes('2 Ex inquilinos con deuda') && tilesTexto.includes('3 Boletas pendientes') && tilesTexto.includes('$ 21.000 + US$ 50'));

  // comprobar que nada se corta a 1366x768 ni en celular 390px
  const corteDesktop = await pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  await pg.setViewportSize({ width: 390, height: 844 });
  const corteMovil = await pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  ok('la pestaña "Ya se fueron" entra en 1366x768 y en celular 390px sin desborde horizontal', corteDesktop && corteMovil);
  await pg.setViewportSize({ width: 1366, height: 768 });
  await pg.screenshot({ path: join(SHOTS, 'deudores-finalizados.png'), fullPage: true });

  // ---------- 4. Reclamar por WhatsApp en los 3 casos ----------
  // caso solo boletas
  await pg.locator('#view tr:has-text("Calle Salida 200") [data-accion="whatsapp-deuda"]').click();
  const waSoloBoletas = decodeURIComponent(await pg.evaluate(() => window.__wa.at(-1) || ''));
  ok('WhatsApp solo boletas no habla de alquileres y pide comprobante', !/alquiler/i.test(waSoloBoletas) && waSoloBoletas.includes('Total de boletas: $ 21.000') && /comprobante/i.test(waSoloBoletas));

  // caso alquileres + boletas
  await pg.locator('#view tr:has-text("Calle Mixta 300") [data-accion="whatsapp-deuda"]').click();
  const waMixto = decodeURIComponent(await pg.evaluate(() => window.__wa.at(-1) || ''));
  ok('WhatsApp mixto separa alquileres y boletas con sus totales y pide comprobante',
    waMixto.includes('Alquileres:') && waMixto.includes('Total de alquileres:') && waMixto.includes('Boletas:') && waMixto.includes('Total de boletas: US$ 50') && /comprobante/i.test(waMixto));

  // caso contrato vigente: queda igual que hoy
  await ir('#/deudores');
  await pg.waitForSelector('#view tr:has-text("Calle Vigente 100")');
  await pg.locator('#view tr:has-text("Calle Vigente 100") [data-accion="whatsapp-deuda"]').click();
  const waVigente = decodeURIComponent(await pg.evaluate(() => window.__wa.at(-1) || ''));
  ok('WhatsApp de contrato vigente queda igual que hoy', waVigente.includes('del alquiler de Calle Vigente 100 está pendiente de pago:') && !/boleta/i.test(waVigente));

  // ---------- 5. Pagó, Deshacer y Anular ----------
  await ir('#/deudores?tab=finalizados');
  const filaSalidaSel = '#view > .table-wrap tr:has-text("Calle Salida 200")';
  await pg.waitForSelector(filaSalidaSel);
  await pg.locator(`${filaSalidaSel} .boleta-item:has-text("18.500") [data-accion="pagar-boleta"]`).click();
  await pg.waitForSelector('#boPagarOk');
  await pg.fill('#boNotaPago', 'Mandó foto del ticket');
  await pg.click('#boPagarOk');
  await cuandoSeVea(() => texto(filaSalidaSel), (t) => t.includes('1 boleta'));
  ok('al marcar "Pagó" sale de pendientes y queda en el historial plegado con quién y cuándo',
    (await pg.locator('#historialBoletas').count()) === 1 && !(await pg.locator('#historialBoletas').getAttribute('open')));
  await pg.click('#historialBoletas > summary');
  const histTexto = await texto('#historialBoletas');
  ok('el historial muestra fecha, nota y usuario', histTexto.includes('Pagada') && histTexto.includes('Mandó foto del ticket') && histTexto.includes('guillermo'));

  // deshacer el pago desde el historial
  await pg.locator('#historialBoletas [data-accion="deshacer-pago-boleta"]').click();
  await pg.click('#confirmarBtn');
  await cuandoSeVea(() => texto(filaSalidaSel), (t) => t.includes('2 boletas'));
  ok('"Deshacer" devuelve la boleta a pendientes', (await texto(filaSalidaSel)).includes('$ 21.000'));

  // anular con motivo
  await pg.locator(`${filaSalidaSel} .boleta-item:has-text("2.500") [data-accion="anular-boleta"]`).click();
  await pg.waitForSelector('#boAnularOk');
  await pg.fill('#boMotivoAnular', 'Duplicada por error');
  await pg.click('#boAnularOk');
  await cuandoSeVea(() => texto(filaSalidaSel), (t) => t.includes('1 boleta'));
  await pg.click('#historialBoletas > summary');
  const histAnu = await texto('#historialBoletas');
  ok('al anular queda en el historial plegado con motivo y sin botón de edición/deshacer',
    histAnu.includes('Anulada') && histAnu.includes('Duplicada por error') && (await pg.locator('#historialBoletas [data-accion="deshacer-pago-boleta"]').count()) === 0);

  // ---------- 6. Freno de borrado de contrato con boletas y copia de seguridad ----------
  await ir(`#/propiedades/${ids.sinDeuda.propertyId}?tab=contrato&c=${ids.sinDeuda.id}`);
  await pg.click('[data-accion="borrar-contrato"]');
  await pg.waitForSelector('#toast.show:has-text("boletas")');
  const todo = await pg.evaluate(async () => JSON.parse(JSON.stringify(await (await import('/src/services/datos.js')).leerTodo())));
  ok('un contrato con boletas cargadas no se puede borrar', todo.contratos.some((c) => c.id === ids.sinDeuda.id));
  const tieneHoja = await pg.evaluate(async (datosTodo) => (await import('/src/domain/copia.js')).hojasCopia(datosTodo).some((h) => h.sheet === 'Boletas finalizados'), todo);
  ok('la copia de seguridad (.json y Excel) incluye boletasFinalizados', todo.boletasFinalizados?.length === 3 && tieneHoja);

  // ---------- 6b. Empleado: no ve totales monetarios (regla 14) y puede cargar/pagar/anular boletas ----------
  await ir('#/usuarios');
  await pg.fill('#nuUid', 'empBoletas1'); await pg.fill('#nuNombre', 'Laura'); await pg.click('#nuGuardar');
  await pg.waitForSelector('td:has-text("Laura")');
  const ctxEmp = await b.newContext({ timezoneId: ZONA, viewport: { width: 1366, height: 768 } });
  const emp = await ctxEmp.newPage();
  emp.on('pageerror', (e) => errores.push(e.message));
  await emp.goto(BASE + '#/deudores?tab=finalizados');
  await emp.fill('#loginEmail', 'laura@test.com'); await emp.fill('#loginClave', 'clave-emp-1'); await emp.click('#loginBtn');
  await emp.waitForSelector('#view > .table-wrap tr:has-text("Calle Salida 200")');
  const tilesEmp = (await emp.locator('#view .stat-tile').allInnerTexts()).join(' | ');
  ok('el empleado no ve totales monetarios agregados en "Ya se fueron" (regla 14)',
    !tilesEmp.includes('Deuda de alquiler') && !tilesEmp.includes('Total boletas') && tilesEmp.includes('Boletas pendientes'));
  ok('el empleado no ve el botón "Corregir deuda"', (await emp.locator('[data-accion="corregir-deuda"]').count()) === 0);
  await emp.locator('#view > .table-wrap tr:has-text("Calle Salida 200") [data-accion="nueva-boleta"]').click();
  await emp.waitForSelector('#boConcepto');
  await emp.selectOption('#boConcepto', 'Agua');
  await emp.fill('#boDesde', mes(-1));
  await emp.fill('#boMonto', '4000');
  await emp.click('#boGuardar');
  await cuandoSeVea(() => emp.locator('#view > .table-wrap tr:has-text("Calle Salida 200")').innerText(), (t) => t.includes('Agua'));
  await emp.locator('#view > .table-wrap tr:has-text("Calle Salida 200") .boleta-item:has-text("Agua") [data-accion="anular-boleta"]').click();
  await emp.waitForSelector('#boAnularOk');
  await emp.fill('#boMotivoAnular', 'Anulada por empleada');
  await emp.click('#boAnularOk');
  await cuandoSeVea(() => emp.locator('#view > .table-wrap tr:has-text("Calle Salida 200")').innerText(), (t) => !t.includes('Agua'));
  ok('el empleado puede cargar y anular boletas', true);
  await ctxEmp.close();

  // ---------- 7. Error / sin leer boletas: no muestra "no debe nada" y bloquea reclamo ----------
  const sinLectura = await pg.evaluate(async (cid) => {
    const deudores = await import('/src/ui/modulos/deudores.js');
    const { datos } = await import('/src/services/datos.js');
    const base = datos();
    const params = new URLSearchParams('tab=finalizados');
    const htmlCargando = deudores.vista({ d: { ...base, boletasFinalizados: null, boletasListas: false, errorBoletas: false }, params });
    const dErr = { ...base, boletasFinalizados: null, boletasListas: false, errorBoletas: true };
    const htmlError = deudores.vista({ d: dErr, params });
    const dErrSinAlq = { ...base, contratos: [], pagos: [], boletasFinalizados: null, boletasListas: true, errorBoletas: true };
    const htmlErrSinAlq = deudores.vista({ d: dErrSinAlq, params });
    const waAntes = window.__wa.length;
    deudores.acciones['whatsapp-deuda']({ d: dErr, ds: { id: cid } });
    return {
      cargandoOk: htmlCargando.includes('Cargando') && !htmlCargando.includes('No hay deudas'),
      errorOk: htmlError.includes('No se pudieron leer las boletas') && !htmlError.includes('No hay deudas'),
      errorSinAlqOk: htmlErrSinAlq.includes('Ya se fueron (!)') && htmlErrSinAlq.includes('>—</div><div class="stat-label">Ex inquilinos con deuda') && !htmlErrSinAlq.includes('No hay deudas'),
      bloqueoReclamo: window.__wa.length === waAntes,
    };
  }, ids.finConAlq.id);
  ok('sin leer muestra Cargando, con error avisa, muestra "—" / "(!)" y bloquea reclamar',
    sinLectura.cargandoOk && sinLectura.errorOk && sinLectura.errorSinAlqOk && sinLectura.bloqueoReclamo);

  // ---------- 8. Cobranzas, Caja e Inicio no cambiaron ----------
  await ir('#/inicio');
  await pg.waitForSelector('#inicioCaja');
  const inicioDespues = await pg.locator('#view .ini-tile').allInnerTexts();
  const movsDespues = await pg.evaluate(async () => (await (await import('/src/services/datos.js')).leerTodo()).movimientos.length);
  const pagosAntesCierre = await pg.evaluate(async () => (await (await import('/src/services/datos.js')).leerTodo()).pagos.length);
  await ir(`#/cobranzas?p=${mes(0)}`);
  await pg.waitForSelector('#view .stat-tile');
  const cobranzasDespues = await pg.locator('#view .stat-tile').allInnerTexts();
  ok('Caja, Cobranzas e Inicio no cambiaron al cargar/pagar/anular boletas',
    movsDespues === movsAntes && JSON.stringify(cobranzasDespues) === JSON.stringify(cobranzasAntes) && JSON.stringify(inicioDespues) === JSON.stringify(inicioAntes));

  // ---------- 9. Corregir deuda: concurrencia, Opción A, Deshacer y Opción B (con Alquiler) ----------
  await ir('#/deudores?tab=finalizados');
  const filaMixta = '#view > .table-wrap tr:has-text("Calle Mixta 300")';
  await pg.waitForSelector(filaMixta);
  await pg.locator(`${filaMixta} [data-accion="corregir-deuda"]`).click();
  await pg.waitForSelector('#cdOptNada');
  const resumenA = await texto('#cdResumenNada');
  ok('Opción A muestra meses, boletas e importes a cerrar y avisa que las anuladas no se reactivan',
    resumenA.includes('Daños') && resumenA.includes('US$ 50') && resumenA.includes('no se reactivan'));

  // Mientras la ventana está abierta, el empleado agrega una boleta al mismo contrato: al confirmar avisa y no guarda
  const ctxEmp2 = await b.newContext({ timezoneId: ZONA, viewport: { width: 1366, height: 768 } });
  const emp2 = await ctxEmp2.newPage();
  emp2.on('pageerror', (e) => errores.push(e.message));
  await emp2.goto(BASE + '#/deudores?tab=finalizados');
  await emp2.fill('#loginEmail', 'laura@test.com'); await emp2.fill('#loginClave', 'clave-emp-1'); await emp2.click('#loginBtn');
  await emp2.waitForSelector(filaMixta);
  await emp2.locator(`${filaMixta} [data-accion="nueva-boleta"]`).click();
  await emp2.waitForSelector('#boConcepto');
  await emp2.selectOption('#boConcepto', 'Gas');
  await emp2.fill('#boDesde', mes(-1));
  await emp2.fill('#boMonto', '9500');
  await emp2.fill('#boDetalle', 'Cargada mientras admin confirmaba');
  await emp2.click('#boGuardar');
  await cuandoSeVea(
    () => pg.evaluate(async (cid) => (await import('/src/services/datos.js')).datos().boletasFinalizados?.some((x) => x.contractId === cid && x.concepto === 'Gas' && !x.anulada && !x.pagada), ids.finConAlq.id),
    (hay) => hay === true,
  );
  await pg.selectOption('#cdMotivo', 'Pagó antes de usar la app');
  await pg.click('#cdGuardar');
  await pg.waitForSelector('#toast.show:has-text("Los datos cambiaron mientras confirmabas")');
  const estadoTrasBloqueo = await pg.evaluate(async (cid) => {
    const d = (await import('/src/services/datos.js')).datos();
    const c = d.contratos.find((x) => x.id === cid);
    const gas = (d.boletasFinalizados || []).find((x) => x.contractId === cid && x.concepto === 'Gas');
    return { cerrada: !!c?.deudaCerrada, gasPendiente: !!gas && !gas.anulada && !gas.pagada };
  }, ids.finConAlq.id);
  ok('si el empleado agrega una boleta con la ventana abierta, avisa, no cierra la deuda y la boleta nueva sigue pendiente',
    !estadoTrasBloqueo.cerrada && estadoTrasBloqueo.gasPendiente);
  await ctxEmp2.close();
  // Cerrar y reabrir la ventana para continuar con Opción A ahora viendo también la boleta nueva
  await pg.click('#modalOverlay [data-cerrar]');
  await pg.locator(`${filaMixta} [data-accion="corregir-deuda"]`).click();
  await pg.waitForSelector('#cdOptNada');
  await pg.selectOption('#cdMotivo', 'Pagó antes de usar la app');
  await pg.click('#cdGuardar');
  await cuandoSeVea(() => pg.locator(filaMixta).count(), (n) => n === 0);
  await pg.waitForSelector('#historialDeudasCerradas');
  await pg.click('#historialDeudasCerradas > summary');
  const histCerr = await texto('#historialDeudasCerradas');
  ok('Opción A cierra deuda calculada, anula boleta pendiente y aparece en "Deudas cerradas"',
    histCerr.includes('Calle Mixta 300') && histCerr.includes('Pagó antes de usar la app') && histCerr.includes('guillermo'));

  // Deshacer cierre de deuda: vuelve deuda calculada, NO revive boleta anulada
  await pg.locator('#historialDeudasCerradas [data-accion="deshacer-cierre-deuda"]').click();
  await pg.waitForSelector('#confirmarBtn');
  const txtConf = await texto('#modalOverlay');
  ok('confirmación de Deshacer aclara que no revive boletas anuladas ni borra deudas manuales',
    txtConf.includes('No revive boletas anuladas') && txtConf.includes('deudas cargadas a mano'));
  await pg.click('#confirmarBtn');
  await pg.waitForSelector(filaMixta);
  const filaMixtaDeshecha = await texto(filaMixta);
  ok('Deshacer devuelve los meses calculados sin revivir la boleta anulada',
    filaMixtaDeshecha.includes('Alquileres') && !filaMixtaDeshecha.includes('Daños'));

  // Opción B: "Debe otra cosa" cargando una deuda con concepto "Alquiler"
  await pg.locator(`${filaMixta} [data-accion="corregir-deuda"]`).click();
  await pg.waitForSelector('#cdOptOtra');
  await pg.click('#cdOptOtra');
  await pg.selectOption('#cdMotivo', 'Se arregló con el inquilino');
  await pg.fill('#cdDetalle', 'Acuerdo final');
  await pg.selectOption('#cdConcepto0', 'Alquiler');
  await pg.fill('#cdDesde0', mes(-2));
  await pg.fill('#cdMonto0', '65000');
  await pg.fill('#cdDetItem0', 'Saldo acordado');
  await pg.click('#cdGuardar');
  await cuandoSeVea(() => texto(filaMixta), (t) => t.includes('Saldo acordado') && !t.includes('Alquileres'));
  const filaMixtaB = await texto(filaMixta);
  ok('Opción B cierra meses calculados y carga "Alquiler" como "Otras deudas" (sin llamarlo boleta)',
    filaMixtaB.includes('Otras deudas') && filaMixtaB.includes('$ 65.000') && !filaMixtaB.includes('boleta'));
  await pg.locator(`${filaMixta} [data-accion="whatsapp-deuda"]`).click();
  const waAlqManual = decodeURIComponent(await pg.evaluate(() => window.__wa.at(-1) || ''));
  ok('WhatsApp con concepto Alquiler usa "otras deudas" y nunca "boleta"',
    waAlqManual.includes('otras deudas') && waAlqManual.includes('$ 65.000') && !/boleta/i.test(waAlqManual));

  // Caja, pagos y movimientos no cambiaron tras Opción A, Deshacer y Opción B
  const todoFinal = await pg.evaluate(async () => {
    const t = await (await import('/src/services/datos.js')).leerTodo();
    return { movs: t.movimientos.length, pagos: t.pagos.length };
  });
  ok('Corregir deuda (A, Deshacer y B) no creó pagos ni movimientos de caja',
    todoFinal.movs === movsAntes && todoFinal.pagos === pagosAntesCierre);

  // ---------- 10. Botón Volver en la barra de escritorio ----------
  // En una pestaña nueva sin historial previo, Volver aparece deshabilitado sin mover la barra
  const pgNueva = await ctx.newPage();
  pgNueva.on('pageerror', (e) => errores.push(e.message));
  await pgNueva.goto(BASE + '#/deudores?tab=finalizados');
  await pgNueva.waitForSelector('#volverBtn');
  const estadoInicialVolver = await pgNueva.evaluate(() => {
    const b = document.getElementById('volverBtn');
    const tieneNav = Boolean(window.navigation && typeof window.navigation.canGoBack === 'boolean');
    return {
      visible: getComputedStyle(b).display !== 'none',
      aria: b.getAttribute('aria-label'),
      title: b.title,
      disabled: b.disabled,
      tieneNav,
    };
  });
  ok('Volver está visible en escritorio con aria-label/title y deshabilitado al inicio',
    estadoInicialVolver.visible && estadoInicialVolver.aria === 'Volver' && estadoInicialVolver.title === 'Volver'
    && (!estadoInicialVolver.tieneNav || estadoInicialVolver.disabled));

  // Filtrar en Deudores (replaceState: no suma pasos), entrar a una ficha y volver conservando filtro y pestaña
  await pgNueva.fill('#filtroDeudores', 'Mixta');
  await pgNueva.waitForSelector('#view > .table-wrap tr:has-text("Calle Mixta 300")');
  await pgNueva.locator('#view > .table-wrap tr:has-text("Calle Mixta 300") a[data-nav*="tab=contrato"]').click();
  await pgNueva.waitForSelector('#fichaDeudaCerrada');
  ok('al navegar a otra pantalla Volver se habilita', !(await pgNueva.locator('#volverBtn').isDisabled()));
  await pgNueva.click('#volverBtn');
  await pgNueva.waitForSelector('#filtroDeudores');
  const hashVuelto = await pgNueva.evaluate(() => location.hash);
  const valorFiltro = await pgNueva.inputValue('#filtroDeudores');
  ok('Volver regresa a la pantalla anterior conservando pestaña y filtro',
    hashVuelto.includes('/deudores') && hashVuelto.includes('tab=finalizados') && valorFiltro === 'Mixta');

  // Con una Entrada sin guardar, Volver pregunta igual que hoy
  await pgNueva.evaluate(() => { location.hash = '#/entrada'; });
  await pgNueva.waitForSelector('button:has-text("Nueva entrada")');
  await pgNueva.click('button:has-text("Nueva entrada")');
  await pgNueva.waitForSelector('#entP1Dir');
  await pgNueva.fill('#entP1Dir', 'Calle Sin Guardar 999');
  await pgNueva.click('#volverBtn');
  await pgNueva.waitForSelector('#capaSalidaEntrada');
  ok('con una Entrada sin guardar, Volver pregunta antes de salir',
    (await pgNueva.locator('#capaSalidaEntrada').innerText()).includes('cambios sin guardar'));
  await pgNueva.click('#entSalirDescartar');
  await pgNueva.waitForSelector('button:has-text("Nueva entrada")');
  ok('al confirmar salir sin guardar, Volver completa la navegación atrás',
    (await pgNueva.evaluate(() => location.hash)) === '#/entrada');
  await pgNueva.close();

  ok('sin errores de JavaScript: ' + JSON.stringify(errores), errores.length === 0);
} finally {
  await b?.close();
  vite.kill();
}
