// Adelantos de alquileres sin cobrar: se adelantan, se recuperan cuando el inquilino paga, y se deshacen.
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
const MES_ANTERIOR = `${['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][ant.getMonth()]} ${ant.getFullYear()}`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5189', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoAdelantos1');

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
  await admin.fill('#nuUid', 'empleadoAdelantos1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');
  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });

  // Tres inquilinos de Ana deben el mes pasado: Juan va a pagar todo, Pedro una parte y Marta nunca.
  const ids = await admin.evaluate(async ({ fecha, anterior, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, roles: [rol] });
    const ids = { ana: await persona('Ana', 'Ejemplo', 'Propietario') };
    for (const [clave, nombre, numero] of [['juan', 'Juan', '31'], ['pedro', 'Pedro', '32'], ['marta', 'Marta', '33']]) {
      ids[clave] = await persona(nombre, 'Prueba', 'Inquilino');
      const propertyId = await m.guardar('propiedades', null, { direccion: 'Calle ' + nombre, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ids.ana });
      await m.guardar('contratos', null, { numero, propertyId, ownerId: ids.ana, tenantId: ids[clave], estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
        proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 1, deudaDesde: anterior, honorarios: { tipo: 'porcentaje', valor: 5 } });
    }
    ids.banco = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre: 'Banco Uno', tipo: 'banco', moneda: 'ARS', soloAdmin: false, activa: true }), orden: 1 });
    await m.guardarFechaArranque(fecha);
    await m.crearMovimiento({ cuentaId: ids.banco, moneda: 'ARS', soloAdmin: false, tipo: 'ingreso', fecha, monto: 50000,
      reparto: [{ titular: 'honorarios', monto: 50000 }], origen: { tipo: 'cobro', id: 'viejo', detalle: 'Honorarios de ejemplo' } });
    return ids;
  }, { fecha: ARRANQUE, anterior: ANTERIOR, anio: hoy.getFullYear() });
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('.page-title:has-text("Hola")');

  const ficha = async () => { await ir(admin, `#/propietarios/${ids.ana}`); await admin.waitForSelector('#fichaSaldo'); };
  const cerrar = () => admin.click('#modalOverlay.show [data-cerrar]');
  const movs = async () => (await base()).movimientos.filter((x) => !x.anulado);
  const parte = (m, t) => m.reparto.filter((r) => r.titular === t).reduce((a, r) => a + r.monto, 0);
  const total = async (t) => (await movs()).reduce((a, m) => a + (m.tipo === 'egreso' ? -1 : 1) * parte(m, t), 0);

  // ---------- adelantar tres meses ----------
  await ficha();
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.waitForSelector('#lqAdelantos');
  await admin.locator('#lqAdelantos summary').click();
  const opciones = await texto(admin, '#lqAdelantos');
  ok('ofrece los meses adeudados con lo que recibiría: ' + opciones, opciones.includes('Juan Prueba') && opciones.includes('debe $ 100.000, recibe $ 95.000'));
  for (const nombre of ['Juan', 'Pedro', 'Marta']) await admin.locator(`#lqAdelantos label:has-text("${nombre} Prueba"):has-text("${MES_ANTERIOR}") input`).check();
  ok('el resumen suma los adelantos', (await texto(admin, '#lqResumen')).includes('Neto a favor del propietario: $ 285.000'));
  await admin.screenshot({ path: SHOTS + '/ad-emitir.png' });
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqPagar');
  const papel = await texto(admin, '#lqVista');
  ok('en el papel van en renglones propios: ' + papel, papel.includes(`Adelanto – Juan Prueba – ${MES_ANTERIOR} (no cobrado) · honorarios ya descontados`) && papel.includes('Adelantos (alquileres no cobrados) $ 285.000') && papel.includes('Cobrado $ 0'));
  await admin.locator('#lqVista').screenshot({ path: SHOTS + '/ad-papel.png' });
  await cerrar();
  ok('cada peso tiene dueño: lo absorbido queda en negativo', (await total('adelantos')) === -285000 && (await total('prop:' + ids.ana)) === 285000);

  await ir(admin, `#/caja/${ids.banco}`);
  await admin.waitForSelector('#cajaTitulares');
  ok('en la cuenta figura "Gastos absorbidos"', (await texto(admin, '#cajaTitulares')).includes('Gastos absorbidos'));
  await admin.click('[data-accion="retirar-honorarios"]');
  await admin.waitForTimeout(300);
  ok('lo adelantado no se puede retirar como honorarios', (await admin.locator('#rhCuenta').count()) === 0);

  // ---------- las observaciones ----------
  await ir(admin, '#/deudores');
  await admin.waitForSelector('.obs-adelanto');
  const deudores = await texto(admin, '#view');
  ok('siguen en Deudores, con la observación', deudores.includes('Juan Prueba') && /Adelantado al propietario el \d\d\/\d\d \(liquidación N° 0001\)/.test(deudores));
  await ficha();
  await admin.waitForSelector('#fichaAdelantos');
  ok('la misma observación en la ficha del propietario', (await texto(admin, '#fichaAdelantos')).includes('(liquidación N° 0001)'));
  await ir(admin, '#/personas');
  await admin.locator('#view tr:has-text("Juan")').click();
  await admin.waitForSelector('#peAdelantos');
  ok('y en la del inquilino', (await texto(admin, '#peAdelantos')).includes('Adelantado al propietario el'));
  await cerrar();

  // ---------- el inquilino paga ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  const cobrar = async (carpeta, monto, operacion) => {
    await ir(emp, `#/cobranzas?p=${ANTERIOR}&q=${carpeta}`);
    await emp.locator(`#view tr:has-text("Calle") [data-accion="cobrar"]`).first().click();
    await emp.fill('#coMonto', String(monto));
    await emp.selectOption('#coMedio', 'Transferencia');
    await emp.selectOption('#coCuenta', ids.banco);
    await emp.fill('#coOperacion', operacion);
    await emp.click('#coOk');
    await emp.waitForSelector('#modalOverlay.show .receipt-box');
    const recibo = await texto(emp, '#modalOverlay.show .receipt-box');
    await emp.click('#modalOverlay.show [data-cerrar]');
    return recibo;
  };
  const recibo = await cobrar('31', 100000, '111111');
  ok('el recibo sale como siempre, sin nombrar el adelanto', recibo.includes('100.000') && !/adelant/i.test(recibo));
  await cobrar('32', 40000, '222222');
  const cobros = await cuandoSeVea(base, (t) => t.movimientos.filter((x) => x.origen.tipo === 'cobro' && x.periodo === ANTERIOR).length === 2);
  const delMes = cobros.movimientos.filter((x) => x.origen.tipo === 'cobro' && x.periodo === ANTERIOR).sort((a, b) => b.monto - a.monto);
  ok('el cobro completo no va otra vez al propietario', parte(delMes[0], 'adelantos') === 95000 && parte(delMes[0], 'honorarios') === 5000 && parte(delMes[0], 'prop:' + ids.ana) === 0);
  ok('el parcial recupera esa parte', parte(delMes[1], 'adelantos') === 38000 && parte(delMes[1], 'honorarios') === 2000);
  ok('el propietario sigue con lo mismo', (await total('prop:' + ids.ana)) === 285000 && (await total('adelantos')) === -152000);

  await ir(admin, '#/caja');
  await admin.waitForSelector('#cajaAbsorbidos tr:has-text("Recuperado en parte")');
  const absorbidos = await texto(admin, '#cajaAbsorbidos');
  ok('"Gastos absorbidos": uno recuperado, uno en parte y el que no paga, pendiente: ' + absorbidos,
    /Juan Prueba.*\$ 95\.000 \$ 95\.000.*Recuperado/.test(absorbidos) && /Pedro Prueba.*\$ 95\.000 \$ 38\.000.*Recuperado en parte/.test(absorbidos) && /Marta Prueba.*\$ 95\.000 \$ 0.*Pendiente/.test(absorbidos));
  await admin.screenshot({ path: SHOTS + '/ad-absorbidos.png' });

  // ---------- anular ----------
  await ficha();
  await admin.locator('#fichaLiquidaciones [data-accion="anular-liquidacion"]').click();
  await admin.waitForSelector('#toast:has-text("primero deshacé ese cobro"), .toast:has-text("primero deshacé ese cobro")');
  ok('con algo recuperado no se anula', (await base()).liquidaciones[0].estado === 'Emitida');

  // deshacer los dos cobros: los adelantos vuelven a Pendiente
  for (const carpeta of ['31', '32']) {
    await ir(admin, `#/cobranzas?p=${ANTERIOR}&q=${carpeta}`);
    await admin.locator('#view tr:has-text("Calle") [data-accion="deshacer-cobro"]').first().click();
    if (await admin.locator('#confirmarBtn').count()) await admin.click('#confirmarBtn');
    await admin.waitForSelector(`#view tr:has-text("Calle") [data-accion="cobrar"]:has-text("Cobrar")`);
  }
  await cuandoSeVea(base, (t) => t.pagos.every((p) => !(p.cobros || []).length));
  await ir(admin, '#/caja');
  await admin.waitForSelector('#cajaAbsorbidos');
  ok('deshacer el cobro deja el adelanto pendiente', !(await texto(admin, '#cajaAbsorbidos')).includes('Recuperado'));

  await ficha();
  await admin.locator('#fichaLiquidaciones [data-accion="anular-liquidacion"]').click();
  const pregunta = await texto(admin, '#modalOverlay.show');
  ok('la confirmación avisa que se deshacen los adelantos', pregunta.includes('de Ana Ejemplo') && pregunta.includes('Los alquileres adelantados se deshacen'));
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Anulada")');
  await admin.waitForSelector('#fichaAdelantos', { state: 'detached' });
  ok('anulada: no queda nada absorbido ni a favor', (await total('adelantos')) === 0 && (await total('prop:' + ids.ana)) === 0);

  // ---------- adelantar de nuevo, pagar y deshacer el pago ----------
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.locator('#lqAdelantos summary').click();
  await admin.locator(`#lqAdelantos label:has-text("Marta Prueba"):has-text("${MES_ANTERIOR}") input`).check();
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqPagar');
  await admin.click('#lqPagar');
  await admin.waitForSelector('#pgCuentas');
  await admin.locator('#pgCuentas tr:has-text("Banco Uno") [data-usar]').click();
  await admin.click('#pgOk');
  await admin.click('#pgConfirmar');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Pagada")');
  await admin.locator('#fichaLiquidaciones [data-accion="deshacer-pago"]').click();
  ok('deshacer el pago dice qué pasa con los adelantos', (await texto(admin, '#modalOverlay.show')).includes('para deshacerlos, anulala después'));
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Emitida, pendiente de pago")');
  await admin.locator('#fichaLiquidaciones tr:has-text("Emitida") [data-accion="anular-liquidacion"]').click();
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#fichaAdelantos', { state: 'detached' });
  ok('y al anular se deshacen', (await total('adelantos')) === 0);

  // ---------- adelanta un empleado: el administrador se entera por una tarea ----------
  await ir(emp, `#/propietarios/${ids.ana}`);
  await emp.waitForSelector('#fichaSaldo');
  await emp.click('[data-accion="emitir-liquidacion"]');
  await emp.locator('#lqAdelantos summary').click();
  await emp.locator(`#lqAdelantos label:has-text("Marta Prueba"):has-text("${MES_ANTERIOR}") input`).check();
  await emp.click('#lqEmitir');
  await emp.waitForSelector('#lqVista');
  ok('el empleado adelanta, y no ve "Pagar"', (await emp.locator('#lqPagar').count()) === 0);
  await emp.click('#modalOverlay.show [data-cerrar]');
  const conTarea = await cuandoSeVea(base, (t) => t.caruTareas.length === 1);
  const tarea = conTarea.caruTareas[0];
  ok('queda una sola tarea: ' + tarea.pregunta, tarea.id === 'adel_3' && tarea.pregunta === `Laura adelantó $ 95.000 a Ana Ejemplo (Marta Prueba, ${MES_ANTERIOR})`);

  await ir(admin, '#/carmencita');
  const card = admin.locator('#view [data-tarea="adel_3"]');
  // en el calendario del día; al tocarla se abre la tarjeta de la tarea
  // En fin de semana la tarea vence el lunes, que ya es la semana siguiente.
  const abrirTarea = async () => {
    await admin.waitForSelector('#view .car-dia');
    if (!(await admin.locator('#view [data-car-grupo="adel_3"]').count())) await admin.click('#view [aria-label="Semana siguiente"]');
    await admin.locator('#view [data-car-grupo="adel_3"]').click();
  };
  await abrirTarea();
  await card.waitFor();
  ok('dice quién, cuánto, a quién y qué mes', (await card.innerText()).includes(`Laura adelantó $ 95.000 a Ana Ejemplo (Marta Prueba, ${MES_ANTERIOR})`));
  const botones = await card.locator('button').allInnerTexts();
  ok('con una sola acción, "Visto", y el enlace: ' + botones.join(' | '), botones.map((x) => x.trim()).join('|') === 'Visto|Ver caso|Ver liquidación →');
  await admin.screenshot({ path: SHOTS + '/ad-tarea.png' });
  await card.locator('button:has-text("Ver liquidación")').click();
  await admin.waitForSelector('#modalOverlay.show #lqVista');
  ok('el enlace abre esa liquidación', (await texto(admin, '#lqVista')).includes('Marta Prueba') && !(await admin.evaluate(() => location.hash)).includes('liq='));
  await cerrar();
  await admin.waitForTimeout(600);
  ok('y no se vuelve a abrir sola', (await admin.locator('#modalOverlay.show').count()) === 0);
  await ir(admin, '#/carmencita');
  if (!(await card.isVisible())) await abrirTarea();
  await card.locator('button:has-text("Visto")').click();
  await cuandoSeVea(base, (t) => t.caruTareas[0].estado === 'hecha');
  ok('"Visto" la termina', (await base()).caruCasos[0].estado === 'cerrado');

  // ---------- contrato con honorarios fijos y pago parcial en cuenta solo del administrador ----------
  const DOCS = 'http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents';
  const aValor = (v) => (v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(aValor) } }
    : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aValor(x)])) } }
      : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : { stringValue: v });
  const crearDoc = async (col, docId, campos) => {
    const r = await fetch(`${DOCS}/${col}?documentId=${encodeURIComponent(docId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: aValor(campos).mapValue.fields }) });
    if (!r.ok) throw new Error('No se pudo armar el dato de prueba: ' + await r.text());
  };
  const extra = await admin.evaluate(async ({ ana, anterior, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const sofia = await m.guardar('personas', null, { nombre: 'Sofia', apellido: 'Fija', roles: ['Inquilino'] });
    const propFija = await m.guardar('propiedades', null, { direccion: 'Calle Fija 34', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ana });
    const contFijo = await m.guardar('contratos', null, {
      numero: '34', propertyId: propFija, ownerId: ana, tenantId: sofia, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
      inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`, proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5,
      diaVencimiento: 1, deudaDesde: anterior, honorarios: { tipo: 'fijo', valor: 10000 },
    });
    const cajaAdmin = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre: 'Caja reservada', tipo: 'efectivo', moneda: 'ARS', soloAdmin: true, activa: true }), orden: 2 });
    return { propFija, contFijo, cajaAdmin };
  }, { ana: ids.ana, anterior: ANTERIOR, anio: hoy.getFullYear() });
  await crearDoc('movimientos', 'mov_solo_admin_fijo', {
    cuentaId: extra.cajaAdmin, moneda: 'ARS', soloAdmin: true, tipo: 'ingreso', fecha: ARRANQUE, monto: 30000,
    reparto: [{ titular: 'prop:' + ids.ana, monto: 20000 }, { titular: 'honorarios', monto: 10000 }],
    origen: { tipo: 'cobro', id: `${extra.contFijo}_${ANTERIOR}`, detalle: 'Alquiler parcial' },
    propertyId: extra.propFija, contractId: extra.contFijo, periodo: ANTERIOR, creadoPor: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2',
  });
  await crearDoc('pagos', `${extra.contFijo}_${ANTERIOR}`, {
    contractId: extra.contFijo, periodo: ANTERIOR, moneda: 'ARS', importe: 100000, expensas: 0, servicios: 0,
    vencimiento: `${ANTERIOR}-01`, estado: 'Parcial', pagado: 30000, fechaPago: ARRANQUE, medio: 'Efectivo',
    cobros: [{ fecha: ARRANQUE, monto: 30000, medio: 'Efectivo', cuentaId: extra.cajaAdmin, movimientoId: 'mov_solo_admin_fijo' }],
  });
  await cuandoSeVea(() => emp.evaluate(async (id) => { const m = await import('/src/services/datos.js'); return m.datos().pagos.some((p) => p.id === id); }, `${extra.contFijo}_${ANTERIOR}`), Boolean);
  await ir(emp, `#/propietarios/${ids.ana}`);
  await emp.waitForSelector('#fichaSaldo');
  await emp.click('[data-accion="emitir-liquidacion"]');
  await emp.waitForSelector('#lqAdelantosAviso');
  const avisoOmitido = await texto(emp, '#lqAdelantosAviso');
  await emp.locator('#lqAdelantos summary').click();
  const listaAdelantos = await texto(emp, '#lqAdelantos');
  ok('empleado emitiendo con honorarios fijos en cuenta reservada: la ventana se abre, avisa cuál es y omite ese contrato: ' + avisoOmitido,
    avisoOmitido.includes('N° 34') && avisoOmitido.includes('Calle Fija 34') && !listaAdelantos.includes('Sofia Fija') && listaAdelantos.includes('Juan Prueba'));
  await emp.click('#modalOverlay.show [data-cerrar]');

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
