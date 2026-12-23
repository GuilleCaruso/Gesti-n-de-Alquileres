// Prueba de punta a punta: tarjeta de Arreglos en Inicio y Resumen del mes en Caja y bancos.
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
const BASE = 'http://127.0.0.1:5191/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const dos = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const hoy = new Date();
const PERIODO = iso(hoy).slice(0, 7);
const ANTERIOR_FECHA = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 15);
const PERIODO_ANTERIOR = iso(ANTERIOR_FECHA).slice(0, 7);
const ARRANQUE = iso(ANTERIOR_FECHA).slice(0, 8) + '01';
const haceDias = (n) => iso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - n));
// "$ 1.234" → 1234 (lo que muestra Caja y bancos)
const numero = (t) => Number(t.replace(/[^\d,-]/g, '').replace(',', '.'));

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5191', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoResumen1');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    await ctx.addInitScript(() => { window.print = () => {}; });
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
  await admin.fill('#nuUid', 'empleadoResumen1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  await emp.waitForSelector('#inicioArreglos:has-text("Sin arreglos pendientes")');
  ok('sin arreglos abiertos, Inicio dice "Sin arreglos pendientes"', true);

  // ---------- datos de mentira ----------
  const ids = await admin.evaluate(async ({ arranque, anterior, actual, hace, hoyReal }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const arr = await import('/src/domain/arreglos.js');
    const ids = {};
    ids.ana = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    const propiedad = async (direccion) => { const id = await m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ids.ana }); return { id, direccion, ownerId: ids.ana }; };
    const uno = await propiedad('Calle Uno 100');
    const dos = await propiedad('Pasaje Dos 200');
    const tres = await propiedad('Calle Tres 300');
    await m.guardarFechaArranque(arranque);
    const cuenta = async (nombre, tipo, moneda, orden) => m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda, soloAdmin: false, activa: true }), orden });
    ids.banco = await cuenta('Banco Uno', 'banco', 'ARS', 1);
    ids.chica = await cuenta('Caja chica', 'efectivo', 'ARS', 2);
    ids.dolares = await cuenta('Dólares', 'banco', 'USD', 3);
    const mov = (cuentaId, moneda, tipo, monto, fecha, reparto, origen) => m.crearMovimiento({ cuentaId, moneda, tipo, monto, fecha, soloAdmin: false, reparto, origen });
    // mes anterior
    await mov(ids.banco, 'ARS', 'ingreso', 100000, anterior, [{ titular: 'sinAsignar', monto: 100000 }], { tipo: 'saldoInicial', id: ids.banco, detalle: 'Saldo inicial' });
    await mov(ids.dolares, 'USD', 'ingreso', 1000, anterior, [{ titular: 'sinAsignar', monto: 1000 }], { tipo: 'saldoInicial', id: ids.dolares, detalle: 'Saldo inicial' });
    // este mes: un cobro, un gasto, una transferencia, un cobro en dólares y un cobro anulado
    await mov(ids.banco, 'ARS', 'ingreso', 50000, actual, [{ titular: 'prop:' + ids.ana, monto: 47500 }, { titular: 'honorarios', monto: 2500 }], { tipo: 'cobro', id: 'c1', detalle: 'Alquiler del mes – Calle Uno 100 – Ana Ejemplo' });
    await mov(ids.banco, 'ARS', 'egreso', 10000, actual, [{ titular: 'prop:' + ids.ana, monto: 10000 }], { tipo: 'gasto', id: 'g1', detalle: 'Luz – Calle Uno 100' });
    await mov(ids.dolares, 'USD', 'ingreso', 500, actual, [{ titular: 'prop:' + ids.ana, monto: 500 }], { tipo: 'cobro', id: 'c2', detalle: 'Alquiler del mes – Pasaje Dos 200 – Ana Ejemplo' });
    // transferencia de 20.000 del banco a la caja chica (las dos mitades en un lote) y un cobro cargado por error, anulado
    const reparto = [{ titular: 'prop:' + ids.ana, monto: 20000 }];
    const mitad = (cuentaId, tipo) => ({ id: `trResumen-${tipo}`, data: { cuentaId, moneda: 'ARS', tipo, monto: 20000, fecha: actual, soloAdmin: false, reparto, origen: { tipo: 'transferencia', id: 'trResumen', detalle: 'Transferencia' }, transferenciaId: 'trResumen' } });
    await m.guardarMovimientos([mitad(ids.banco, 'egreso'), mitad(ids.chica, 'ingreso')]);
    const error = await mov(ids.banco, 'ARS', 'ingreso', 99999, actual, [{ titular: 'sinAsignar', monto: 99999 }], { tipo: 'cobro', id: 'x', detalle: 'Cobro cargado por error' });
    await m.anularMovimiento(error, 'cargado por error');
    // arreglos: dos abiertos (uno urgente y más nuevo) y uno ya arreglado: solo los abiertos se leen en Inicio
    const admin = { uid: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', rol: 'admin', activo: true };
    const armar = (propiedad, descripcion, extra = {}) => arr.armarArreglo({ propiedad, contratos: [], descripcion, especialista: '', urgente: false, fechaAviso: hace[0], costo: 0, moneda: 'ARS', pagaQuien: 'propietario', etapa: 'Pendiente', obs: '', usuario: admin, hoy: hoyReal, ...extra });
    ids.persiana = await m.guardar('arreglos', null, armar(uno, 'Persiana trabada', { fechaAviso: hace[0] }));
    ids.gas = await m.guardar('arreglos', null, armar(dos, 'Pérdida de gas', { urgente: true, etapa: 'En curso', fechaAviso: hace[1] }));
    const viejo = armar(tres, 'Goteras viejas', { fechaAviso: hace[2] });
    ids.goteras = await m.guardar('arreglos', null, viejo);
    const movimientoId = m.nuevoId('movimientos');
    const hecho = arr.marcarArreglado({ arreglo: viejo, fecha: hoyReal, costo: 0, especialista: '', moneda: 'ARS', usuario: admin, hoy: hoyReal });
    await m.actualizar('arreglos', ids.goteras, hecho);
    const pago = arr.armarPago({ arreglo: { id: ids.goteras, ...viejo, ...hecho }, movimientoId, propiedad: tres, contratos: [], fecha: actual, costo: 8000, especialista: 'Plomero de prueba', moneda: 'ARS',
      cuenta: m.datos().cuentas.find((c) => c.id === ids.banco), pagaQuien: 'propietario', usuario: admin, fechaArranque: arranque, hoy: hoyReal });
    await m.guardarPagoArreglo({ arregloId: ids.goteras, movimientoId, ...pago });
    return { ...ids, propiedades: { uno, dos, tres } };
  }, { arranque: ARRANQUE, anterior: iso(ANTERIOR_FECHA), actual: `${PERIODO}-01`, hace: [10, 3, 40].map(haceDias), hoyReal: iso(hoy) });
  ok('datos de mentira cargados', !!ids.banco);

  // ---------- Inicio: tarjeta de Arreglos (empleado) ----------
  await emp.waitForSelector('#inicioArreglos:has-text("Pérdida de gas")');
  await emp.waitForSelector('#inicioArreglos:has-text("1 pendiente ·")'); // el tercero pasó a Arreglado y sale de la tarjeta
  const tarjeta = await texto(emp, '#inicioArreglos');
  ok('cuenta pendientes, en curso y urgentes: ' + tarjeta, tarjeta.includes('1 pendiente') && tarjeta.includes('1 en curso') && tarjeta.includes('1 urgente'));
  const orden = await emp.locator('#inicioArreglos [data-nav*="pr="]').allInnerTexts();
  ok('lo urgente va primero, con etapa y días', orden.length === 2 && orden[0].includes('Pérdida de gas') && orden[0].includes('En curso') && orden[0].includes('hace 3 días') && orden[0].includes('Pasaje Dos 200')
    && orden[1].includes('Persiana trabada') && orden[1].includes('Pendiente') && orden[1].includes('hace 10 días'));
  ok('no cuenta el arreglo ya arreglado', !tarjeta.includes('Goteras viejas'));
  ok('lo urgente se marca con el color de alerta', (await emp.locator('#inicioArreglos .badge-danger').count()) === 1);
  ok('Inicio lee solo los abiertos, no todo el historial', await emp.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().arreglosAbiertos.length === 2 && m.datos().arreglos === null; }));
  await emp.screenshot({ path: SHOTS + '/inicio-arreglos.png', fullPage: true });
  await emp.locator('#inicioArreglos [data-nav*="pr="]').first().click();
  await emp.waitForSelector('#arreglosLista tr:has-text("Pérdida de gas")');
  ok('un arreglo lleva a su pestaña, filtrado por su propiedad', (await emp.evaluate(() => location.hash)).includes('t=encurso') && (await emp.locator('#arreglosLista tbody tr').count()) === 1);
  await ir(emp, '#/inicio');
  await emp.click('#inicioArreglos [data-nav="/arreglos"]');
  await emp.waitForSelector('#arreglosLista');
  ok('la tarjeta lleva a Arreglos', (await emp.evaluate(() => location.hash)) === '#/arreglos');
  await ir(emp, '#/inicio');
  await emp.waitForSelector('#inicioArreglos:has-text("Pérdida de gas")');
  ok('al salir de Inicio se deja de leer lo abierto', await (async () => { await ir(emp, '#/caja'); return emp.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().arreglosAbiertos === null; }); })());

  // ---------- Caja y bancos: el empleado no ve el resumen ----------
  await emp.waitForSelector('#view table');
  ok('el empleado no ve "Resumen del mes"', (await emp.locator('#cajaResumen').count()) === 0 && !(await texto(emp, '#view')).includes('Resumen del mes'));

  // ---------- Caja y bancos: el administrador descarga el resumen ----------
  await ir(admin, '#/caja');
  await admin.waitForSelector('#cajaResumen');
  await admin.waitForSelector('#view tbody tr:has-text("Banco Uno")');
  const saldosPantalla = {};
  for (const fila of await admin.locator('#view .table-wrap tbody tr').all()) {
    const celdas = await fila.locator('td').allInnerTexts();
    saldosPantalla[celdas[0].trim()] = numero(celdas[2]);
  }
  ok('Caja y bancos muestra los saldos esperados: ' + JSON.stringify(saldosPantalla), saldosPantalla['Banco Uno'] === 112000 && saldosPantalla['Caja chica'] === 20000 && saldosPantalla['Dólares'] === 1500);

  const bajar = async (boton) => {
    const [bajada] = await Promise.all([admin.waitForEvent('download'), admin.click(boton)]);
    return bajada;
  };
  const leer = async (bajada) => {
    const camino = await bajada.path();
    return { Resumen: await readSheet(camino, 'Resumen'), Movimientos: await readSheet(camino, 'Movimientos'), Propietario: await readSheet(camino, 'Por propietario') };
  };
  const actual = await bajar('[data-accion="resumen-excel"]');
  ok('el archivo se llama caruso-resumen-aaaa-mm.xlsx', actual.suggestedFilename() === `caruso-resumen-${PERIODO}.xlsx`);
  const hojas = await leer(actual);
  const fila = (h, nombre) => hojas[h].find((r) => r[0] === nombre);
  ok('Resumen: una fila por cuenta con inicio, entradas, salidas y final', JSON.stringify(fila('Resumen', 'Banco Uno')) === JSON.stringify(['Banco Uno', 'Pesos', 100000, 50000, 38000, 112000])
    && JSON.stringify(fila('Resumen', 'Caja chica')) === JSON.stringify(['Caja chica', 'Pesos', 0, 20000, 0, 20000]) && JSON.stringify(fila('Resumen', 'Dólares')) === JSON.stringify(['Dólares', 'Dólares', 1000, 500, 0, 1500]));
  ok('los saldos finales del Excel son los de Caja y bancos', ['Banco Uno', 'Caja chica', 'Dólares'].every((n) => fila('Resumen', n)[5] === saldosPantalla[n]));
  ok('totales por moneda, sin mezclar pesos con dólares', JSON.stringify(fila('Resumen', 'Total pesos')) === JSON.stringify(['Total pesos', 'Pesos', 100000, 70000, 38000, 132000])
    && JSON.stringify(fila('Resumen', 'Total dólares')) === JSON.stringify(['Total dólares', 'Dólares', 1000, 500, 0, 1500]));
  const movs = hojas.Movimientos.slice(1);
  ok('Movimientos: los 7 del mes, uno ANULADO que no suma', movs.length === 7 && movs.filter((r) => r[8] === 'ANULADO').length === 1 && movs.find((r) => r[8] === 'ANULADO')[4] === 99999);
  ok('Movimientos: origen, titular y quién lo cargó', movs.some((r) => r[5] === 'Transferencia a Caja chica' && r[3] === 'Salida' && r[6] === 'Ana Ejemplo' && r[7] && r[7] !== 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2')
    && movs.some((r) => String(r[5]).startsWith('Alquiler del mes – Calle Uno 100') && r[3] === 'Entrada') && movs.some((r) => String(r[5]).startsWith('Arreglo – ') && r[3] === 'Salida'));
  const total = (nombre, moneda) => hojas.Propietario.find((r) => r[0] === nombre && r[2] === moneda)?.[3];
  ok('Por propietario: total de Ana y Honorarios', total('Total Ana Ejemplo', 'Pesos') === 29500 && total('Total Ana Ejemplo', 'Dólares') === 500 && total('Total Honorarios', 'Pesos') === 2500);

  // mes anterior: su saldo final es el saldo inicial de este mes
  await admin.click('#cajaResumen [aria-label="Mes anterior"]');
  await admin.waitForSelector(`#cajaResumen [data-periodo="${PERIODO_ANTERIOR}"]`);
  const anterior = await bajar('[data-accion="resumen-excel"]');
  ok('el mes anterior se llama con su mes', anterior.suggestedFilename() === `caruso-resumen-${PERIODO_ANTERIOR}.xlsx`);
  const previo = (await leer(anterior)).Resumen;
  ok('el saldo final del mes anterior es el saldo inicial de este mes', ['Banco Uno', 'Caja chica', 'Dólares'].every((n) => previo.find((r) => r[0] === n)[5] === fila('Resumen', n)[2]));

  await admin.click('[data-accion="resumen-imprimir"]');
  const hoja = await admin.evaluate(() => document.getElementById('printArea').innerText.replace(/\s+/g, ' '));
  ok('imprime la hoja Resumen con logo, mes y totales: ' + hoja.slice(0, 120), hoja.includes('Resumen de cuentas') && hoja.includes('Banco Uno') && hoja.includes('Total pesos') && hoja.includes('Total dólares') && (await admin.locator('#printArea img.doc-logo').count()) === 1);
  await admin.screenshot({ path: SHOTS + '/caja-resumen.png', fullPage: true });

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
