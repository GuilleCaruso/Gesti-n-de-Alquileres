// Ver sin emitir, emitida pendiente de pago, aviso en Inicio y pestañas de Propietarios.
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
const BASE = 'http://127.0.0.1:5189/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const dos = (n) => String(n).padStart(2, '0');
const hoy = new Date();
const PERIODO = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}`;
const ant = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
const ANTERIOR = `${ant.getFullYear()}-${dos(ant.getMonth() + 1)}`;
const ARRANQUE = `${PERIODO}-01`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5189', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoPendiente1');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1366, height: 768 } });
    await ctx.addInitScript(() => { window.impresiones = 0; window.print = () => { window.impresiones += 1; }; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    return pg;
  };
  const ir = async (pg, ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = async (pg, sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoPendiente1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');
  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });

  // Ana: cobro del mes sin liquidar. Beto: su cobro se liquida y se paga; los $ 400 del redondeo van a honorarios.
  // Caro: su inquilino debe el mes pasado. Dani: su contrato controla la deuda desde este mes.
  const ids = await admin.evaluate(async ({ fecha, periodo, anterior, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.beto = await persona('Beto', 'Ficticio', 'Propietario');
    ids.caro = await persona('Caro', 'Inventada', 'Propietario');
    ids.dani = await persona('Dani', 'Muestra', 'Propietario');
    ids.juan = await persona('Juan', 'Prueba', 'Inquilino');
    const contrato = async (numero, ownerId, direccion, deudaDesde) => {
      const propertyId = await m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId });
      return m.guardar('contratos', null, { numero, propertyId, ownerId, tenantId: ids.juan, estado: 'Activo', moneda: 'ARS', alquilerActual: 250000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
        proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 1, deudaDesde, honorarios: { tipo: 'porcentaje', valor: 5 } });
    };
    await contrato('21', ids.caro, 'Calle Caro 1', anterior);
    await contrato('22', ids.dani, 'Calle Dani 2', periodo);
    ids.banco = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre: 'Banco Uno', tipo: 'banco', moneda: 'ARS', soloAdmin: false, activa: true }), orden: 1 });
    await m.guardarFechaArranque(fecha);
    const mov = (dueno, monto) => m.crearMovimiento({ cuentaId: ids.banco, moneda: 'ARS', soloAdmin: false, tipo: 'ingreso', fecha, periodo, monto,
      reparto: [{ titular: 'prop:' + dueno, monto }], origen: { tipo: 'cobro', id: 'ejemplo', detalle: 'Alquiler' } });
    await mov(ids.ana, 300000);
    await mov(ids.beto, 100400);
    return ids;
  }, { fecha: ARRANQUE, periodo: PERIODO, anterior: ANTERIOR, anio: hoy.getFullYear() });
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('.page-title:has-text("Hola")');

  const ficha = async (pg, id) => { await ir(pg, `#/propietarios/${id}`); await pg.waitForSelector('#fichaSaldo'); };
  const cerrar = () => admin.click('#modalOverlay.show [data-cerrar]');

  // ---------- ver sin emitir ----------
  await ficha(admin, ids.beto);
  await admin.click('[data-accion="previsualizar-liquidacion"]');
  await admin.waitForSelector('#lqPrevia');
  const previa = await texto(admin, '#modalOverlay.show');
  ok('la vista previa dice que no está emitida y cuánto hay que pagar, sin botón de imprimir', previa.includes('no está emitida') && previa.includes('A pagar: $ 100.000') && previa.includes('Neto a favor del propietario $ 100.000')
    && (await admin.locator('#lqImprimir:visible').count()) === 0);
  await admin.screenshot({ path: SHOTS + '/pp-previa.png' });
  await cerrar();
  ok('ver sin emitir no guarda nada', (await base()).liquidaciones.length === 0);

  // ---------- emitir desde la vista previa e imprimir dos veces ----------
  await admin.click('[data-accion="previsualizar-liquidacion"]');
  await admin.click('#lqPrevEmitir');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqPagar');
  await admin.click('#lqImprimir');
  await admin.click('#lqImprimir');
  ok('se imprime las veces que haga falta', (await admin.evaluate(() => window.impresiones)) === 2);
  ok('la recién emitida tiene a mano anular y registrar pago', (await admin.locator('#lqAnular:visible, #lqPagar:visible').count()) === 2);
  await cerrar();
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Emitida, pendiente de pago")');
  ok('queda "Emitida, pendiente de pago"', (await base()).liquidaciones[0].estado === 'Emitida');

  // ---------- anular desde la recién emitida ----------
  await ficha(admin, ids.ana);
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.click('#lqAnular');
  const pregunta = await texto(admin, '#modalOverlay.show');
  ok('la confirmación nombra la acción y el propietario: ' + pregunta, pregunta.includes('¿Anular la liquidación N° 0002 de Ana Ejemplo?'));
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Anulada")');
  ok('anulada desde la vista', true);

  // ---------- el aviso en Inicio ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  await emp.waitForSelector('#inicioArreglos:has-text("Sin arreglos")');
  ok('el empleado no ve el aviso', (await emp.locator('#avisoSinPagar').count()) === 0 && (await emp.locator('[data-accion="resumen-liquidacion"]').count()) === 0);
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#avisoSinPagar');
  const hoyCorto = `${dos(hoy.getDate())}/${dos(hoy.getMonth() + 1)}`;
  const aviso = await texto(admin, '#avisoSinPagar');
  ok('avisa la emitida sin pagar y no la anulada: ' + aviso, aviso.includes(`Liquidación emitida a Beto Ficticio el ${hoyCorto}. ¿Se le pagó?`) && !aviso.includes('Ana'));
  ok('el aviso muestra la línea corta del resumen', aviso.includes('Se le paga el alquiler, ya cobrado'));
  await admin.screenshot({ path: SHOTS + '/pp-inicio.png' });
  await admin.click('#avisoSinPagar [data-accion="todavia-no"]');
  ok('"Todavía no" deja el aviso', (await admin.locator('#avisoSinPagar').count()) === 1);
  // Clic directo en "Sí, registrar pago" sigue abriendo la ventana de pago con la línea corta
  await admin.click('#avisoSinPagar [data-accion="pagar-liquidacion"]');
  await admin.waitForSelector('#pgCuentas');
  ok('"Sí, registrar pago" directo abre el pago con la línea corta', (await texto(admin, '#pgResumenAlq')).includes('Se le paga el alquiler, ya cobrado'));
  await cerrar();
  // Ver resumen → Ver liquidación completa → volver al resumen → pasar a Registrar pago
  await admin.click('#avisoSinPagar [data-accion="resumen-liquidacion"]');
  await admin.waitForSelector('#lqResumenModal');
  const resModal = await texto(admin, '#lqResumenModal');
  ok('Ver resumen muestra propietario, importe y motivo', resModal.includes('Beto Ficticio') && resModal.includes('A pagar $ 100.000') && resModal.includes('pagado por el inquilino'));
  await admin.click('#lqResumenModal [data-accion="ver-liquidacion"]');
  await admin.waitForSelector('#lqVista');
  await cerrar();
  await admin.click('#avisoSinPagar [data-accion="resumen-liquidacion"]');
  await admin.waitForSelector('#lqResumenModal');
  await admin.click('#lqResumenModal [data-accion="pagar-liquidacion"]');
  await admin.waitForSelector('#pgCuentas');
  const pgResumen = await texto(admin, '#pgResumenAlq');
  ok('Pagar liquidación muestra la línea corta sin botón', pgResumen.includes('Se le paga el alquiler, ya cobrado') && (await admin.locator('#pgResumenAlq button').count()) === 0);
  await admin.locator('#pgCuentas tr:has-text("Banco Uno") [data-usar]').click();
  await admin.click('#pgOk');
  await admin.click('#pgConfirmar');
  await admin.waitForSelector('#avisoSinPagar', { state: 'detached' });
  const pagada = await cuandoSeVea(base, (t) => t.liquidaciones.some((x) => x.numero === 1 && x.estado === 'Pagada'));
  ok('desde Ver resumen se puede registrar el pago y el aviso se va', pagada.liquidaciones.find((x) => x.numero === 1).pagos[0].monto === 100000);

  // deshacer el pago, desde la vista
  await ficha(admin, ids.beto);
  await admin.locator('#fichaLiquidaciones [data-accion="ver-liquidacion"]').first().click();
  await admin.click('#lqDeshacer');
  const deshacer = await texto(admin, '#modalOverlay.show');
  ok('deshacer nombra al propietario', deshacer.includes('de Beto Ficticio'));
  await cerrar();

  // ---------- pestañas ----------
  const pestana = async (t, periodo = '') => {
    await ir(admin, `#/propietarios?t=${t}${periodo ? '&p=' + periodo : ''}`);
    await admin.waitForSelector('#propietariosLista:not(:has-text("Cargando"))');
    return texto(admin, '#propietariosLista');
  };
  await ir(admin, '#/propietarios');
  await admin.waitForSelector('#propietariosPestanas');
  ok('"Todos" es la lista de siempre', (await admin.locator('#propietariosLista tbody tr').count()) === 4 && (await texto(admin, '#propietariosPestanas')).includes('Todos (4)'));

  const liquidados = await pestana('liquidados');
  ok('Liquidados: entra Beto (Pagada); la anulada de Ana no: ' + liquidados, liquidados.includes('Ficticio') && liquidados.includes('Pagada') && !liquidados.includes('Ejemplo'));
  const aLiquidar = await pestana('aliquidar');
  ok('A liquidar: entra Ana; Beto, que ya cobró todo, no: ' + aLiquidar, aLiquidar.includes('Ejemplo') && !aLiquidar.includes('Ficticio'));
  ok('cada pestaña dice cuántos son', (await texto(admin, '#propietariosPestanas')).includes('A liquidar (1)') && (await texto(admin, '#propietariosPestanas')).includes('Liquidados (1)'));
  ok('las pestañas, en orden y con su nombre', (await admin.locator('#propietariosPestanas .tab-btn').allTextContents()).map((t) => t.replace(/ \(.*\)$/, '')).join(' · ') === 'Todos · A liquidar · Liquidados · Emitida sin pagar · Pagados con faltantes · Pagado');

  await ir(admin, '#/propietarios?t=impagos');
  await admin.waitForSelector('#propietariosPestanas .tab-btn.active:has-text("Todos")');
  ok('un link viejo a "Falta pagar" abre Todos', (await admin.locator('#propietariosLista tbody tr').count()) === 4);

  const pagado = await pestana('pagados');
  ok('Pagado: Beto, con número, importe, estado y alquileres: ' + pagado, pagado.includes('Ficticio') && pagado.includes('N° 0001') && pagado.includes('$ 100.000') && pagado.includes('Se le paga el alquiler, ya cobrado'));
  ok('Beto no está en "Emitida sin pagar" ni en "Pagados con faltantes"', !(await pestana('emitidas')).includes('Ficticio') && !(await pestana('faltantes')).includes('Ficticio'));
  await pestana('pagados');
  await admin.locator('#propietariosLista tr:has-text("Ficticio")').click();
  await admin.waitForSelector('#fichaSaldo');
  await admin.locator('#view button:has-text("Propietarios")').click();
  await admin.waitForSelector('#propietariosPestanas .tab-btn.active:has-text("Pagado (1)")');
  ok('un clic lleva a la ficha y al volver sigue en la misma pestaña', (await admin.evaluate(() => location.hash)).includes('t=pagados'));
  await admin.click('[data-param="p"][aria-label="Mes anterior"]');
  await admin.waitForSelector('#propietariosLista:has-text("No hay liquidaciones pagadas completas en")');
  ok('al cambiar de mes, sigue en la pestaña', (await admin.evaluate(() => location.hash)).includes('p=' + ANTERIOR));

  // una emitida sin pagar en Liquidados
  await ficha(admin, ids.ana);
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqPagar');
  await cerrar();
  const despues = await pestana('liquidados');
  ok('la emitida figura "falta pagar al propietario" y Ana sale de "A liquidar"', despues.includes('Emitida, falta pagar al propietario') && !(await pestana('aliquidar')).includes('Ejemplo'));
  const emitidas = await pestana('emitidas');
  ok('Emitida sin pagar: Ana', emitidas.includes('Ejemplo') && !emitidas.includes('Ficticio'));
  await pestana('liquidados');
  await admin.screenshot({ path: SHOTS + '/pp-liquidados.png' });

  // ---------- resumen con adelanto en Inicio ----------
  await ficha(admin, ids.caro);
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.waitForSelector('#lqAdelantos');
  await admin.click('#lqAdelantos summary');
  await admin.locator('.lqAdelanto').first().check();
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqPagar');
  await cerrar();
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#avisoSinPagar [data-liquidacion]:has-text("Caro Inventada")');
  const filaCaro = await texto(admin, '#avisoSinPagar [data-liquidacion]:has-text("Caro Inventada")');
  ok('el aviso con adelanto lo aclara en la línea corta: ' + filaCaro, filaCaro.includes('1 no lo pagó el inquilino (adelantado)'));
  await admin.locator('#avisoSinPagar [data-liquidacion]:has-text("Caro Inventada") [data-accion="resumen-liquidacion"]').click();
  await admin.waitForSelector('#lqResumenModal');
  const resCaro = await texto(admin, '#lqResumenModal');
  ok('el modal de resumen explica el adelanto: ' + resCaro, resCaro.includes('Calle Caro 1') && resCaro.includes('Juan Prueba') && resCaro.includes('no lo pagó el inquilino: lo adelantó la inmobiliaria'));
  await cerrar();
  await ir(emp, '#/inicio');
  await emp.waitForSelector('#inicioArreglos');
  ok('el empleado sigue sin ver el aviso ni resúmenes', (await emp.locator('#avisoSinPagar, [data-accion="resumen-liquidacion"]').count()) === 0);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
