// Prueba de punta a punta de la Etapa 9: pagar, deshacer y anular liquidaciones.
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
const ARRANQUE = `${PERIODO}-01`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5189', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoPagos01');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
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
  await admin.fill('#nuUid', 'empleadoPagos01'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');
  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });

  // ---------- el ejemplo de Ana: cobros, un gasto y un arreglo ----------
  const ids = await admin.evaluate(async ({ fecha, periodo, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const arr = await import('/src/domain/arreglos.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.juan = await persona('Juan', 'Prueba', 'Inquilino');
    const propiedades = {};
    for (const [clave, direccion] of [['casaA', 'Casa A 100'], ['deptoB', 'Depto B 200'], ['casaC', 'Casa C 300']]) {
      const data = { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ids.ana };
      ids[clave] = await m.guardar('propiedades', null, data);
      propiedades[clave] = { id: ids[clave], ...data };
    }
    const contrato = (numero, propertyId) => m.guardar('contratos', null, {
      numero, propertyId, ownerId: ids.ana, tenantId: ids.juan, estado: 'Activo', moneda: 'ARS', alquilerActual: 500000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
      proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } });
    const cA = await contrato('11', ids.casaA);
    const cB = await contrato('12', ids.deptoB);
    const cuentas = {};
    let orden = 1;
    for (const [nombre, tipo, soloAdmin] of [['Banco Uno', 'banco', false], ['Billetera Uno', 'billetera', false], ['Caja chica de prueba', 'efectivo', false], ['Caja grande de prueba', 'efectivo', true]]) {
      const data = { ...caja.armarCuenta({ nombre, tipo, moneda: 'ARS', soloAdmin, activa: true }), orden: orden++ };
      ids[nombre] = await m.guardar('cuentas', null, data);
      cuentas[nombre] = { id: ids[nombre], ...data };
    }
    await m.guardarFechaArranque(fecha);
    const ana = 'prop:' + ids.ana;
    const mov = (nombre, tipo, reparto, origen, detalle, extra) => m.crearMovimiento({ cuentaId: ids[nombre], moneda: 'ARS', soloAdmin: false, tipo, fecha, periodo,
      monto: reparto.reduce((s, r) => s + r[1], 0), reparto: reparto.map(([titular, monto]) => ({ titular, monto })), origen: { tipo: origen, id: 'ejemplo', detalle }, ...extra });
    await mov('Banco Uno', 'ingreso', [[ana, 513000], ['honorarios', 27000]], 'cobro', 'Alquiler – Casa A 100', { propertyId: ids.casaA, contractId: cA });
    await mov('Caja chica de prueba', 'ingreso', [[ana, 285000], ['honorarios', 15000]], 'cobro', 'Alquiler – Depto B 200', { propertyId: ids.deptoB, contractId: cB });
    await mov('Billetera Uno', 'egreso', [[ana, 12000]], 'gasto', 'Luz – Depto B 200', { propertyId: ids.deptoB });
    const admin = { uid: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', rol: 'admin', activo: true };
    const pedido = arr.armarArreglo({ propiedad: propiedades.casaC, contratos: [], descripcion: 'Plomero', especialista: 'Pérez de Prueba', urgente: false, fechaAviso: fecha, costo: 30000, moneda: 'ARS', pagaQuien: 'propietario', etapa: 'Pendiente', obs: '', usuario: admin, hoy: fecha });
    ids.arreglo = await m.guardar('arreglos', null, pedido);
    const movimientoId = m.nuevoId('movimientos');
    const hecho = arr.marcarArreglado({ arreglo: pedido, fecha, costo: 30000, especialista: 'Pérez de Prueba', moneda: 'ARS', usuario: admin, hoy: fecha });
    await m.actualizar('arreglos', ids.arreglo, hecho);
    const pago = arr.armarPago({ arreglo: { id: ids.arreglo, ...pedido, ...hecho }, movimientoId, propiedad: propiedades.casaC, contratos: [], fecha, costo: 30000, especialista: 'Pérez de Prueba', moneda: 'ARS', cuenta: cuentas['Banco Uno'], pagaQuien: 'propietario', usuario: admin, fechaArranque: fecha, hoy: fecha });
    await m.guardarPagoArreglo({ arregloId: ids.arreglo, movimientoId, ...pago });
    return ids;
  }, { fecha: ARRANQUE, periodo: PERIODO, anio: hoy.getFullYear() });
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('.page-title:has-text("Hola")');

  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  const abrirFicha = async (pg) => { await ir(pg, `#/propietarios/${ids.ana}`); await pg.waitForSelector('#fichaSaldo'); };
  const saldos = async () => {
    const t = await base();
    const caja = {};
    for (const nombre of ['Banco Uno', 'Billetera Uno', 'Caja chica de prueba', 'Caja grande de prueba']) {
      caja[nombre] = t.movimientos.filter((m) => !m.anulado && m.cuentaId === ids[nombre]).reduce((s, m) => s + (m.tipo === 'ingreso' ? 1 : -1) * m.monto, 0);
    }
    return { t, caja };
  };
  const arregloDice = async (pg, que) => {
    await ir(pg, '#/arreglos?t=arreglados');
    await pg.waitForSelector(`#arreglosLista:has-text("${que}")`);
    return true;
  };

  // ---------- emitir ----------
  await abrirFicha(admin);
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista:has-text("N° 0001")');
  await admin.click('#modalOverlay.show [data-cerrar]');
  await admin.waitForSelector('[data-accion="pagar-liquidacion"]');
  ok('el arreglo dice en qué liquidación está, y que falta pagarla', await arregloDice(admin, 'En la liquidación N° 0001, pendiente de pago'));

  // ---------- pasar "lo de Ana" del banco a la caja grande ----------
  await admin.evaluate(async (x) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const t = await m.leerTodo();
    const de = (n) => t.cuentas.find((c) => c.id === x.ids[n]);
    const r = caja.armarTransferencia({ origen: de('Banco Uno'), destino: de('Caja grande de prueba'), modo: 'titular', titular: 'prop:' + x.ids.ana, movimientos: t.movimientos,
      usuario: { uid: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', rol: 'admin', activo: true }, fecha: x.fecha, transferenciaId: m.nuevoId('movimientos') });
    await m.guardarMovimientos(r.movimientos.map((mv) => ({ id: caja.idMitad(mv), data: mv })));
  }, { ids, fecha: ARRANQUE });
  ok('la caja grande tiene lo que estaba de Ana en el banco', (await saldos()).caja['Caja grande de prueba'] === 483000);

  // ---------- el empleado no paga ni anula ----------
  await abrirFicha(emp);
  await emp.waitForSelector('#fichaLiquidaciones tr:has-text("N° 0001")');
  ok('el empleado no ve pagar, deshacer ni anular', (await emp.locator('[data-accion="pagar-liquidacion"], [data-accion="deshacer-pago"], [data-accion="anular-liquidacion"]').count()) === 0);

  // ---------- aviso si el neto no sale de los movimientos ----------
  // se anula por fuera de las reglas un movimiento ya liquidado, y después se repone
  const liquidado = (await base()).movimientos.find((m) => m.origen.tipo === 'gasto').id;
  const marcar = async (fields) => {
    const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/movimientos/${liquidado}?updateMask.fieldPaths=anulado`,
      { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields }) });
    if (!r.ok) throw new Error('No se pudo armar el caso: ' + await r.text());
    // lo escrito por fuera le llega unos instantes después a la página del administrador
    await cuandoSeVea(() => admin.evaluate(async (id) => { const m = await import('/src/services/datos.js'); const x = m.datos().movimientos?.find((y) => y.id === id); return x && !!x.anulado; }, liquidado), (x) => x === !!fields.anulado);
  };
  await marcar({ anulado: { mapValue: { fields: { motivo: { stringValue: 'prueba' } } } } });
  await abrirFicha(admin);
  await admin.click('[data-accion="pagar-liquidacion"]');
  await admin.waitForSelector('#pgAviso');
  ok('avisa si lo pendiente no coincide con los movimientos: ' + await texto(admin, '#pgAviso'), (await texto(admin, '#pgAviso')).includes('$ 768.000') && (await texto(admin, '#pgAviso')).includes('$ 756.000'));
  await admin.click('#modalOverlay.show [data-cerrar]');
  await marcar({});

  // ---------- pagar desde dos cuentas ----------
  await abrirFicha(admin);
  await admin.click('[data-accion="pagar-liquidacion"]');
  const sugeridas = await texto(admin, '#pgCuentas');
  ok('sugiere primero donde hay plata del propietario: ' + sugeridas, sugeridas.indexOf('Caja grande') < sugeridas.indexOf('Caja chica') && sugeridas.indexOf('Caja chica') < sugeridas.indexOf('Banco Uno'));
  await admin.fill(`#pg_${ids['Caja grande de prueba']}`, '800000');
  await admin.click('#pgOk');
  await admin.waitForSelector('#toast:has-text("más que lo pendiente")');
  ok('no deja pagar más que lo pendiente', (await base()).liquidaciones[0].pagos.length === 0);
  await admin.fill(`#pg_${ids['Caja grande de prueba']}`, '');
  await admin.locator('#pgCuentas tr:has-text("Caja grande") [data-usar]').click();
  await admin.locator('#pgCuentas tr:has-text("Caja chica") [data-usar]').click();
  ok('"Usar" pone lo que hay sin pasarse', (await admin.inputValue(`#pg_${ids['Caja grande de prueba']}`)) === '483000' && (await admin.inputValue(`#pg_${ids['Caja chica de prueba']}`)) === '273000');
  await admin.screenshot({ path: SHOTS + '/pago.png' });
  await admin.click('#pgOk');
  await admin.waitForSelector('#pgEmitida:not(:has-text("…"))');
  ok('antes de registrar el pago dice quién la emitió y, si coincide, no avisa nada: ' + await texto(admin, '#pgEmitida'), (await texto(admin, '#pgEmitida')).startsWith('Emitida por ') && (await admin.locator('#pgAviso').count()) === 0);
  const resumen = await texto(admin, '#pgResumen');
  ok('muestra el resumen antes de guardar: ' + resumen, resumen.includes('$ 483.000') && resumen.includes('$ 273.000') && resumen.includes('Pagada') && (await base()).liquidaciones[0].pagos.length === 0);
  await admin.click('#pgConfirmar');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Pagada")');
  let s = await saldos();
  ok('queda Pagada, con sus dos egresos', s.t.liquidaciones[0].estado === 'Pagada' && s.t.liquidaciones[0].pagos.length === 2 && s.t.movimientos.filter((m) => m.origen.tipo === 'liquidacion' && !m.anulado).length === 2);
  ok('los saldos de las cuentas: ' + JSON.stringify(s.caja), s.caja['Caja grande de prueba'] === 0 && s.caja['Caja chica de prueba'] === 27000 && s.caja['Banco Uno'] === 27000 && s.caja['Billetera Uno'] === -12000);
  await admin.waitForFunction(() => /\$ 0(?![\d.])/.test(document.getElementById('fichaSaldo').textContent));
  ok('el saldo de Ana queda en 0', true);
  ok('ya no se puede anular (tiene pagos) ni pagar', (await admin.locator('[data-accion="anular-liquidacion"], [data-accion="pagar-liquidacion"]').count()) === 0);
  ok('el arreglo figura Liquidado', await arregloDice(admin, 'Liquidado en la N° 0001'));
  ok('también para el empleado', await arregloDice(emp, 'Liquidado en la N° 0001'));
  await abrirFicha(emp);
  await emp.locator('#fichaLiquidaciones [data-accion="imprimir-liquidacion"]').first().click();
  const papel = await emp.evaluate(() => document.getElementById('printArea').textContent.replace(/\s+/g, ' '));
  ok('el empleado imprime sin ver el nombre de la caja grande: ' + papel.slice(-400), papel.includes('otra cuenta') && !papel.includes('Caja grande') && papel.includes('Caja chica de prueba'));

  // ---------- deshacer, uno por uno ----------
  await abrirFicha(admin);
  await admin.click('[data-accion="deshacer-pago"]');
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Pagada parcial")');
  s = await saldos();
  ok('deshacer el último devuelve la plata a la caja chica', s.t.liquidaciones[0].pagos.length === 1 && s.caja['Caja chica de prueba'] === 300000 && (await texto(admin, '#fichaSaldo')).includes('$ 273.000'));
  ok('el arreglo vuelve a estar pendiente de pago en esa liquidación', await arregloDice(admin, 'En la liquidación N° 0001, pendiente de pago'));
  await abrirFicha(admin);
  await admin.click('[data-accion="deshacer-pago"]');
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('[data-accion="anular-liquidacion"]');
  s = await saldos();
  ok('sin pagos vuelve a Emitida', s.t.liquidaciones[0].estado === 'Emitida' && s.caja['Caja grande de prueba'] === 483000);

  // ---------- anular y volver a emitir ----------
  await admin.click('[data-accion="anular-liquidacion"]');
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Anulada")');
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista:has-text("N° 0002")');
  s = await saldos();
  const [vieja, nuevaLiq] = s.t.liquidaciones.slice().sort((a, b) => a.numero - b.numero);
  ok('la anulada no se borra y libera sus movimientos', vieja.estado === 'Anulada' && !!vieja.anulada && nuevaLiq.movimientos.length === 4 && nuevaLiq.totales.ARS.neto === 756000);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
