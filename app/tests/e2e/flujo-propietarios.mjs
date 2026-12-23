// Prueba de punta a punta de la Etapa 7: lista y ficha de propietarios, con el mismo saldo para los dos roles.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';
import { irPorMenu } from './menu.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5187/';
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

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5187', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoPropietarios1');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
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
  await admin.fill('#nuUid', 'empleadoPropietarios1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // ---------- datos de mentira: el ejemplo de Ana del diseño ----------
  const ids = await admin.evaluate(async ({ fecha, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, roles: [rol], telefono: '11 0000-0000' });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.beto = await persona('Beto', 'Ficticio', 'Propietario');
    ids.juan = await persona('Juan', 'Prueba', 'Inquilino');
    const propiedad = (direccion, ownerId) => m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId });
    ids.casa = await propiedad('Casa A 100', ids.ana);
    ids.vacia = await propiedad('Casa C 300', ids.ana);
    ids.otra = await propiedad('Local 500', ids.beto);
    const contrato = (numero, propertyId, ownerId) => m.guardar('contratos', null, {
      numero, propertyId, ownerId, tenantId: ids.juan, estado: 'Activo', moneda: 'ARS', alquilerActual: 500000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
      proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } });
    await contrato('11', ids.casa, ids.ana);
    await contrato('22', ids.otra, ids.ana); // distinto del dueño de la propiedad
    let orden = 1;
    const cuentas = {};
    for (const [nombre, tipo, soloAdmin, moneda] of [['Banco Uno', 'banco', false, 'ARS'], ['Billetera Uno', 'billetera', false, 'ARS'], ['Caja chica de prueba', 'efectivo', false, 'ARS'], ['Caja reservada', 'efectivo', true, 'ARS'], ['Banco Dólar', 'banco', false, 'USD']]) {
      const data = { ...caja.armarCuenta({ nombre, tipo, moneda, soloAdmin, activa: true }), orden: orden++ };
      const id = await m.guardar('cuentas', null, data);
      ids[nombre] = id; cuentas[nombre] = { id, ...data };
    }
    await m.guardarFechaArranque(fecha);
    const mov = (nombre, tipo, reparto, origen, detalle) => m.crearMovimiento({ cuentaId: ids[nombre], moneda: cuentas[nombre].moneda, soloAdmin: cuentas[nombre].soloAdmin, tipo, fecha,
      monto: reparto.reduce((s, r) => s + r[1], 0), reparto: reparto.map(([titular, monto]) => ({ titular, monto })), origen: { tipo: origen, id: 'ejemplo', detalle } });
    const ana = 'prop:' + ids.ana;
    await mov('Banco Uno', 'ingreso', [[ana, 513000], ['honorarios', 27000]], 'cobro', 'Alquiler casa A');
    await mov('Caja chica de prueba', 'ingreso', [[ana, 285000], ['honorarios', 15000]], 'cobro', 'Alquiler depto B');
    await mov('Billetera Uno', 'egreso', [[ana, 12000]], 'gasto', 'Luz');
    await mov('Banco Uno', 'egreso', [[ana, 30000]], 'arreglo', 'Plomero');
    await mov('Banco Dólar', 'ingreso', [[ana, 200]], 'cobro', 'Alquiler en dólares');
    // lo de Ana en el banco pasa a la caja reservada
    const par = [['Banco Uno', 'egreso'], ['Caja reservada', 'ingreso']].map(([nombre, tipo]) => ({ id: 't1-' + tipo, data: {
      cuentaId: ids[nombre], moneda: 'ARS', soloAdmin: cuentas[nombre].soloAdmin, tipo, fecha, monto: 483000, reparto: [{ titular: ana, monto: 483000 }], transferenciaId: 't1', origen: { tipo: 'transferencia', id: 't1', detalle: 'Transferencia' } } }));
    await m.guardarMovimientos(par);
    const gastoId = m.nuevoId('serviciosPagados'); const movimientoId = m.nuevoId('movimientos');
    await m.guardarGasto({ gastoId, movimientoId,
      gasto: { propertyId: ids.casa, ownerId: ids.ana, contractId: null, tipo: 'Agua', detalle: 'bimestre de prueba', monto: 1000, moneda: 'ARS', fecha, cuentaId: ids['Billetera Uno'], movimientoId, aCargo: 'propietario', obs: '' },
      movimiento: { cuentaId: ids['Billetera Uno'], moneda: 'ARS', tipo: 'egreso', monto: 1000, fecha, soloAdmin: false, reparto: [{ titular: ana, monto: 1000 }], origen: { tipo: 'gasto', id: gastoId, detalle: 'Agua' } } });
    await m.guardar('arreglos', null, { propertyId: ids.vacia, ownerId: ids.ana, contractId: null, descripcion: 'Pintura del frente', especialista: '', urgente: true, etapa: 'Pendiente', costo: null, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: fecha, obs: '', historial: [] });
    // hecho y sin pagar: se ve con los abiertos, no en los movimientos del mes, y no baja el saldo
    await m.guardar('arreglos', null, { propertyId: ids.vacia, ownerId: ids.ana, contractId: null, descripcion: 'Techo reparado', especialista: 'Techista', urgente: false, etapa: 'Arreglado', costo: 99000, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: fecha, fechaArreglado: fecha, obs: '', historial: [] });
    return ids;
  }, { fecha: ARRANQUE, anio: hoy.getFullYear() });
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('.page-title:has-text("Hola")');
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');

  // 756.000 del ejemplo, menos el agua de 1.000
  const SALDO = '$ 755.000';
  for (const [pg, rol] of [[admin, 'el administrador'], [emp, 'el empleado']]) {
    await irPorMenu(pg, '/propietarios');
    await pg.waitForSelector('#propietariosLista tr:has-text("Ejemplo")');
    const fila = await texto(pg, '#propietariosLista tr:has-text("Ejemplo")');
    ok(`${rol} ve en la lista las propiedades y el saldo: ${fila}`, fila.includes('1 alquilada(s) · 1 vacía(s)') && fila.includes(SALDO) && fila.includes('US$ 200'));
    ok(`${rol} no ve un total general`, !(await texto(pg, '#view')).toLowerCase().includes('total'));
  }
  await emp.fill('#filtroPropietarios', 'ficti');
  await emp.waitForTimeout(300);
  ok('el buscador achica la lista', (await emp.locator('#propietariosLista tbody tr').count()) === 1);
  await emp.fill('#filtroPropietarios', '');
  await emp.selectOption('#ordenLista', 'saldo');
  await emp.waitForTimeout(300);
  ok('se puede ordenar por saldo', (await texto(emp, '#propietariosLista tbody tr:first-child')).includes('Ejemplo'));

  const ficha = async (pg) => {
    await pg.click('#propietariosLista tr:has-text("Ejemplo")');
    await pg.waitForSelector('#fichaSaldo');
    await pg.waitForSelector('#fichaCuentas table');
  };
  await ficha(admin);
  ok('la ficha del administrador tiene el mismo saldo: ' + await texto(admin, '#fichaSaldo'), (await texto(admin, '#fichaSaldo')).includes(SALDO) && (await texto(admin, '#fichaSaldo')).includes('US$ 200'));
  const cuentasAdmin = await texto(admin, '#fichaCuentas');
  ok('y ve cada cuenta, también la reservada: ' + cuentasAdmin, cuentasAdmin.includes('Caja reservada $ 483.000') && cuentasAdmin.includes('Caja chica de prueba $ 285.000') && cuentasAdmin.includes('Billetera Uno $ -13.000') && !cuentasAdmin.includes('Otras cuentas'));
  await admin.screenshot({ path: SHOTS + '/propietario-admin.png', fullPage: true });

  await ficha(emp);
  ok('el empleado llega al mismo saldo', (await texto(emp, '#fichaSaldo')).includes(SALDO));
  const cuentasEmp = await texto(emp, '#fichaCuentas');
  ok('con "Otras cuentas" en lugar de la reservada: ' + cuentasEmp, cuentasEmp.includes('Otras cuentas $ 483.000') && !cuentasEmp.includes('reservada'));
  const todaLaFicha = await texto(emp, '#view');
  ok('sin nada de honorarios', !todaLaFicha.includes('Honorarios') && !todaLaFicha.includes('27.000'));
  ok('propiedades alquiladas y vacías', (await texto(emp, '#fichaPropiedades')).includes('Casa A 100') && (await texto(emp, '#fichaPropiedades')).includes('Juan Prueba') && (await texto(emp, '#fichaPropiedades')).includes('sin inquilino'));
  ok('contratos, arreglos sin terminar y gastos del mes', (await texto(emp, '#fichaContratos')).includes('N° 11') && (await texto(emp, '#fichaArreglos')).includes('Pintura del frente') && (await texto(emp, '#fichaGastos')).includes('Gasto – Agua – bimestre de prueba'));
  const abiertos = await texto(emp, '#fichaArreglos');
  ok('el arreglo hecho y sin pagar va con los abiertos, marcado "a pagar", y no en los movimientos del mes: ' + abiertos, /Techo reparado Arreglado a pagar/i.test(abiertos) && !(await texto(emp, '#fichaGastos')).includes('Techo reparado'));
  ok('todavía sin liquidaciones', (await texto(emp, '#fichaLiquidaciones')).includes('Todavía no hay liquidaciones'));
  await emp.click('[aria-label="Mes anterior"]');
  await emp.waitForSelector('#fichaGastos:has-text("No hay gastos ni arreglos")');
  ok('el mes anterior está vacío', true);
  const aviso = await texto(emp, '#view .note-banner');
  ok('avisa que contrato y propiedad no coinciden: ' + aviso, aviso.includes('N° 22') && aviso.includes('Ana Ejemplo') && aviso.includes('Beto Ficticio') && aviso.includes('Avisale al administrador'));
  await emp.screenshot({ path: SHOTS + '/propietario-empleado.png', fullPage: true });
  await emp.setViewportSize({ width: 390, height: 800 });
  await emp.waitForTimeout(300);
  ok('en el celular la ficha no desborda a lo ancho', await emp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await emp.setViewportSize({ width: 1280, height: 900 });

  // salir y volver: los datos se vuelven a leer
  await ir(emp, '#/cobranzas');
  await ir(emp, `#/propietarios/${ids.ana}`);
  await emp.waitForSelector('#fichaSaldo');
  ok('al volver, la ficha se ve de nuevo', (await texto(emp, '#fichaSaldo')).includes(SALDO));

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
