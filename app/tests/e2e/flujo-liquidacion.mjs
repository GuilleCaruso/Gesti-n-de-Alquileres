// Prueba de punta a punta de la Etapa 8: emitir e imprimir liquidaciones.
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
const BASE = 'http://127.0.0.1:5188/';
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

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5188', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoLiquida1');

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
  await admin.fill('#nuUid', 'empleadoLiquida1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');
  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });

  // ---------- datos de mentira: el ejemplo de Ana del diseño ----------
  const ids = await admin.evaluate(async ({ fecha, periodo, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, dni: rol === 'Propietario' ? '10.000.000' : '', roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.nadie = await persona('Nora', 'Sinmovimientos', 'Propietario');
    ids.juan = await persona('Juan', 'Prueba', 'Inquilino');
    const propiedad = (direccion) => m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ids.ana });
    ids.casaA = await propiedad('Casa A 100');
    ids.deptoB = await propiedad('Depto B 200');
    ids.casaC = await propiedad('Casa C 300');
    const contrato = (numero, propertyId) => m.guardar('contratos', null, {
      numero, propertyId, ownerId: ids.ana, tenantId: ids.juan, estado: 'Activo', moneda: 'ARS', alquilerActual: 500000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
      proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } });
    const cA = await contrato('11', ids.casaA);
    const cB = await contrato('12', ids.deptoB);
    let orden = 1;
    for (const [nombre, tipo, moneda] of [['Banco Uno', 'banco', 'ARS'], ['Billetera Uno', 'billetera', 'ARS'], ['Caja chica de prueba', 'efectivo', 'ARS'], ['Banco Dólar', 'banco', 'USD']]) {
      ids[nombre] = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda, soloAdmin: false, activa: true }), orden: orden++ });
    }
    await m.guardarFechaArranque(fecha);
    const ana = 'prop:' + ids.ana;
    const mov = (nombre, tipo, reparto, origen, detalle, extra = {}) => m.crearMovimiento({ cuentaId: ids[nombre], moneda: nombre === 'Banco Dólar' ? 'USD' : 'ARS', soloAdmin: false, tipo, fecha, periodo,
      monto: reparto.reduce((s, r) => s + r[1], 0), reparto: reparto.map(([titular, monto]) => ({ titular, monto })), origen: { tipo: origen, id: 'ejemplo', detalle }, ...extra });
    await mov('Banco Uno', 'ingreso', [[ana, 513000], ['honorarios', 27000]], 'cobro', 'Alquiler – Casa A 100 – Ana Ejemplo', { propertyId: ids.casaA, contractId: cA });
    await mov('Caja chica de prueba', 'ingreso', [[ana, 285000], ['honorarios', 15000]], 'cobro', 'Alquiler – Depto B 200 – Ana Ejemplo', { propertyId: ids.deptoB, contractId: cB });
    ids.luz = await mov('Billetera Uno', 'egreso', [[ana, 12000]], 'gasto', 'Luz – Depto B 200', { propertyId: ids.deptoB });
    await mov('Banco Uno', 'egreso', [[ana, 30000]], 'arreglo', 'Plomero – Casa C 300', { propertyId: ids.casaC });
    await mov('Banco Dólar', 'ingreso', [[ana, 190], ['honorarios', 10]], 'cobro', 'Alquiler en dólares – Casa A 100', { propertyId: ids.casaA, contractId: cA });
    return ids;
  }, { fecha: ARRANQUE, periodo: PERIODO, anio: hoy.getFullYear() });
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('.page-title:has-text("Hola")');

  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  const abrirFicha = async (pg, id) => {
    await ir(pg, `#/propietarios/${id}`);
    await pg.waitForSelector('#fichaSaldo');
  };

  // ---------- nada que emitir ----------
  await abrirFicha(emp, ids.nadie);
  await emp.click('[data-accion="emitir-liquidacion"]');
  await emp.waitForSelector('#toast:has-text("No hay nada para liquidar")');
  ok('sin movimientos ni saldo no se emite, y se explica', (await base()).liquidaciones.length === 0);

  // ---------- el empleado emite e imprime ----------
  await abrirFicha(emp, ids.ana);
  await emp.click('[data-accion="emitir-liquidacion"]');
  const resumen = await texto(emp, '#lqResumen');
  ok('antes de guardar muestra el resumen: ' + resumen, resumen.includes('5 movimientos') && resumen.includes('$ 756.000') && resumen.includes('US$ 190') && (await base()).liquidaciones.length === 0);
  await emp.click('#lqEmitir');
  await emp.waitForSelector('#lqVista');
  const vista = await texto(emp, '#lqVista');
  ok('el papel tiene número, propietario e inmobiliaria', vista.includes('N° 0001') && vista.includes('Ana Ejemplo') && vista.includes('10.000.000') && vista.includes('Caruso Propiedades'));
  ok('detalle por propiedad: ' + vista.slice(0, 600), vista.includes('Casa A 100') && vista.includes('Juan Prueba') && vista.includes('$ 540.000') && vista.includes('$ -27.000') && vista.includes('Gasto – Luz') && vista.includes('Arreglo – Plomero'));
  ok('totales en pesos y en dólares por separado', vista.includes('Cobrado $ 840.000') && vista.includes('Honorarios $ -42.000') && vista.includes('Neto a favor del propietario $ 756.000') && vista.includes('Neto a favor del propietario US$ 190'));
  const RESUMEN = 'Alquileres cobrados $ 840.000 Honorarios $ -42.000 Gastos $ -12.000 Arreglos $ -30.000 Neto a favor del propietario $ 756.000';
  const pie = await texto(emp, '#lqVista .doc-resumen');
  ok('al final, el resumen total solo de la moneda con dos alquileres, con lo que tiene algo: ' + pie, pie.toUpperCase().startsWith('RESUMEN TOTAL EN PESOS') && pie.includes(RESUMEN)
    && !pie.toUpperCase().includes('EN DÓLARES') && !pie.includes('US$') && !pie.includes('Saldo anterior') && !pie.includes('Adelantos'));
  const mayus = vista.toUpperCase();
  ok('con espacio para la firma y la aclaración, y que no es factura', vista.includes('Firma del propietario') && vista.includes('Aclaración') && mayus.includes('DOCUMENTO NO VÁLIDO COMO FACTURA'));
  await emp.screenshot({ path: SHOTS + '/liquidacion.png' });
  await emp.click('#lqImprimir');
  const impreso = await emp.evaluate(() => [window.impresiones, document.getElementById('printArea').textContent]);
  ok('se imprime', impreso[0] === 1 && impreso[1].includes('Firma del propietario') && impreso[1].includes('Casa C 300'));
  ok('lo impreso termina con el resumen total, antes de la firma', impreso[1].indexOf('Resumen total') > impreso[1].indexOf('Casa C 300') && impreso[1].indexOf('Resumen total') < impreso[1].indexOf('Firma del propietario'));
  await emp.emulateMedia({ media: 'print' });
  await emp.setViewportSize({ width: 794, height: 1123 });
  await emp.screenshot({ path: SHOTS + '/liquidacion-papel.png', fullPage: true });
  await emp.emulateMedia({ media: 'screen' });
  await emp.setViewportSize({ width: 1280, height: 900 });
  let todo = await cuandoSeVea(base, (t) => t.liquidaciones.length === 1);
  const l = todo.liquidaciones[0];
  ok('queda guardada como Emitida, sin pagos y sin mover plata', l.id === '1' && l.estado === 'Emitida' && l.pagos.length === 0 && l.movimientos.length === 5 && l.totales.ARS.neto === 756000 && l.creadaPor === 'empleadoLiquida1' && todo.movimientos.length === 5);
  await emp.click('#modalOverlay.show [data-cerrar]');
  await emp.waitForSelector('#fichaLiquidaciones tr:has-text("N° 0001")');
  const fila = await texto(emp, '#fichaLiquidaciones tbody tr');
  ok('aparece en la lista de la ficha: ' + fila, fila.includes('N° 0001') && fila.includes('$ 756.000') && fila.includes('Emitida'));
  ok('el saldo no cambia por emitir', (await texto(emp, '#fichaSaldo')).includes('$ 756.000'));

  // ---------- la segunda trae lo pendiente, y explica lo anulado después ----------
  await admin.evaluate(async (x) => {
    const m = await import('/src/services/datos.js');
    await m.anularMovimiento(x.ids.luz, 'de prueba');
    await m.crearMovimiento({ cuentaId: x.ids['Billetera Uno'], moneda: 'ARS', soloAdmin: false, tipo: 'egreso', fecha: x.fecha, monto: 1150, propertyId: x.ids.casaA, reparto: [{ titular: 'prop:' + x.ids.ana, monto: 1150 }], origen: { tipo: 'gasto', id: 'otro', detalle: 'Agua – Casa A 100' } });
  }, { ids, fecha: ARRANQUE });
  await emp.waitForFunction(() => document.getElementById('fichaSaldo')?.textContent.includes('766.850'));
  // "Ver sin emitir": el mismo papel, con el neto ya redondeado para abajo, sin guardar nada
  await emp.click('[data-accion="previsualizar-liquidacion"]');
  await emp.waitForSelector('#lqPrevia');
  const previa = await texto(emp, '#modalOverlay.show');
  ok('"Ver sin emitir" muestra la diferencia en honorarios, y sin cobros no hay resumen: ' + previa.slice(-500), previa.includes('Honorarios $ -850 Gastos $ -1.150')
    && previa.includes('Neto a favor del propietario $ 766.000') && !previa.toUpperCase().includes('RESUMEN TOTAL') && !previa.includes('Redondeo') && (await base()).liquidaciones.length === 1 && (await base()).movimientos.every((m) => m.origen.tipo !== 'ajusteHonorarios'));
  await emp.click('#modalOverlay.show [data-cerrar]');
  await emp.click('[data-accion="emitir-liquidacion"]');
  ok('el ajuste no se cuenta como movimiento nuevo', (await texto(emp, '#lqResumen')).includes('1 movimiento nuevo'));
  await emp.click('#lqEmitir');
  await emp.waitForSelector('#lqVista:has-text("N° 0002")');
  const segunda = await texto(emp, '#lqVista');
  ok('la segunda trae el saldo anterior: ' + segunda.slice(-700), segunda.includes('Saldo anterior $ 768.000') && segunda.includes('ajuste por operaciones anuladas después de la liquidación N° 0001') && segunda.includes('Neto a favor del propietario $ 766.000') && !segunda.includes('766.850') && !segunda.includes('Redondeo') && !segunda.includes('A pagar') && segunda.includes('Sin movimientos nuevos'));
  todo = await cuandoSeVea(base, (t) => t.liquidaciones.length === 2);
  const ajuste = todo.movimientos.find((m) => m.id === 'red-2');
  ok('la diferencia queda anotada del propietario a honorarios, sin mover plata: ' + JSON.stringify(ajuste?.reparto), ajuste.monto === 0 && ajuste.cuentaId === ids['Banco Uno']
    && ajuste.reparto[0].monto === -850 && ajuste.reparto[1].titular === 'honorarios' && ajuste.reparto[1].monto === 850);
  await emp.waitForFunction(() => document.getElementById('fichaSaldo')?.textContent.includes('766.000'));
  await emp.click('#modalOverlay.show [data-cerrar]');
  const lista = await texto(emp, '#fichaLiquidaciones');
  ok('la anterior queda incluida en la nueva: ' + lista, lista.includes('Incluida en la N° 0002') && lista.includes('Emitida'));

  // ---------- reimprimir la primera: es lo que se firmó ----------
  await ir(admin, `#/propietarios/${ids.ana}`);
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("N° 0001")');
  await admin.locator('#fichaLiquidaciones tbody tr').last().locator('[data-accion="imprimir-liquidacion"]').click();
  const otra = await admin.evaluate(() => document.getElementById('printArea').textContent.replace(/\s+/g, ' '));
  ok('se puede reimprimir tal como se emitió', otra.includes('N° 0001') && otra.includes('756.000') && otra.includes('Gasto – Luz'));

  // las emitidas antes no tienen cómo se componía lo cobrado: se ven como se firmaron, sin resumen
  const viejas = await admin.evaluate(async () => {
    const ui = await import('/src/ui/modulos/liquidaciones.js');
    const m = await import('/src/services/datos.js');
    const papel = (extra) => {
      const l = structuredClone(m.datos().liquidaciones.find((x) => x.id === '2'));
      for (const t of Object.values(l.totales)) { delete t.alquileres; delete t.expensas; delete t.reintegros; }
      Object.assign(l.totales.ARS, { neto: 766850 }, extra);
      const hoja = document.createElement('div');
      hoja.innerHTML = ui.liquidacionHtml(m.datos(), { rol: 'admin', activo: true }, l);
      return hoja.textContent.replace(/\s+/g, ' ');
    };
    return [papel({}), papel({ redondeo: 150, aPagar: 767000 })];
  });
  ok('una emitida antes del redondeo muestra su neto solo', viejas[0].includes('Neto a favor del propietario$ 766.850') && !viejas[0].includes('Redondeo') && !viejas[0].includes('Resumen total'));
  ok('una emitida con el redondeo a la vista sigue igual', viejas[1].includes('Redondeo+ $ 150') && viejas[1].includes('A pagar$ 767.000') && !viejas[1].includes('Resumen total'));

  // ---------- pagar: se paga el neto y el saldo queda en 0 ----------
  const delPropietario = async () => (await base()).movimientos.filter((m) => !m.anulado && m.moneda === 'ARS')
    .reduce((s, m) => s + (m.tipo === 'egreso' ? -1 : 1) * m.reparto.filter((r) => r.titular === 'prop:' + ids.ana).reduce((x, r) => x + r.monto, 0), 0);
  await admin.click('[data-accion="pagar-liquidacion"]');
  await admin.locator('#pgCuentas tr:has-text("Banco Uno") [data-usar]').click();
  await admin.locator('#pgCuentas tr:has-text("Caja chica") [data-usar]').click();
  const puestos = [await admin.inputValue(`#pg_${ids['Banco Uno']}`), await admin.inputValue(`#pg_${ids['Caja chica de prueba']}`)];
  ok('"Usar" suma el neto: ' + puestos, puestos[0] === '482150' && puestos[1] === '283850');
  await admin.click('#pgOk');
  await admin.click('#pgConfirmar');
  todo = await cuandoSeVea(base, (t) => t.liquidaciones.some((x) => x.id === '2' && x.pagos.length === 2));
  ok('se pagan $ 766.000 y en pesos no queda saldo; faltan los dólares', todo.liquidaciones.find((x) => x.id === '2').estado === 'Pagada parcial'
    && todo.movimientos.filter((m) => m.origen.tipo === 'liquidacion').reduce((s, m) => s + m.monto, 0) === 766000 && (await delPropietario()) === 0);

  // ---------- deshacer el pago y anular devuelven todo ----------
  await admin.waitForSelector('[data-accion="deshacer-pago"]');
  await admin.click('[data-accion="deshacer-pago"]');
  await admin.click('#confirmarBtn');
  await cuandoSeVea(base, (t) => t.liquidaciones.find((x) => x.id === '2').pagos.length === 1);
  await admin.waitForSelector('[data-accion="deshacer-pago"]');
  await admin.click('[data-accion="deshacer-pago"]');
  await admin.click('#confirmarBtn');
  await cuandoSeVea(base, (t) => t.liquidaciones.find((x) => x.id === '2').pagos.length === 0);
  ok('sin pagos, vuelve a deberse el neto', (await delPropietario()) === 766000);
  await admin.waitForSelector('[data-accion="anular-liquidacion"]');
  await admin.click('[data-accion="anular-liquidacion"]');
  ok('la confirmación avisa que también se deshace el ajuste de honorarios', (await texto(admin, '#modalOverlay.show')).includes('También se deshace el ajuste de honorarios de esta liquidación.'));
  await admin.click('#confirmarBtn');
  todo = await cuandoSeVea(base, (t) => t.liquidaciones.find((x) => x.id === '2').estado === 'Anulada');
  ok('al anular se anula el ajuste y el saldo vuelve a su valor', todo.movimientos.find((m) => m.id === 'red-2').anulado && (await delPropietario()) === 766850);

  // ---------- servicios de complejo: 3 propiedades de Nora, descontados en su liquidación ----------
  await admin.evaluate(async (ownerId) => {
    const m = await import('/src/services/datos.js');
    for (const n of [1, 2, 3]) await m.guardar('propiedades', null, { direccion: `Complejo Mitre ${n}`, localidad: 'Pueblo Prueba', tipo: 'Departamento', estado: 'Disponible', ownerId });
  }, ids.nadie);
  await ir(admin, '#/gastos');
  await admin.click('[data-accion="pagar-complejo"]');
  await admin.fill('#gcPropietarioBuscar', 'sinmov');
  await admin.press('#gcPropietarioBuscar', 'Enter');
  await admin.selectOption('#gaTipo', 'Agua');
  await admin.fill('#gaDetalle', 'Complejo Mitre 1200');
  await admin.fill('#gaMonto', '80000');
  await admin.selectOption('#gaCuenta', { label: 'Banco Uno' });
  await admin.check('#gcTodas');
  await admin.click('#gcGuardar');
  await admin.waitForSelector('#toast:has-text("Pago guardado")');
  await abrirFicha(admin, ids.nadie);
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista');
  const deNora = await texto(admin, '#lqVista');
  ok('la liquidación muestra cada parte en su propiedad y descuenta el total', [1, 2, 3].every((n) => deNora.includes(`Complejo Mitre ${n}`)) && deNora.includes('$ -26.666,66') && deNora.includes('$ -26.666,68'));
  const liqDe = (t) => t.liquidaciones.find((x) => x.ownerId === ids.nadie);
  todo = await cuandoSeVea(base, (t) => !!liqDe(t));
  ok('neto: ' + liqDe(todo).totales.ARS.neto, liqDe(todo).totales.ARS.neto === -80000 && liqDe(todo).movimientos.length === 3);
  await admin.click('#modalOverlay.show [data-cerrar]');
  await ir(admin, '#/gastos');
  await admin.click('[data-accion="anular-complejo"]');
  await admin.waitForSelector('#toast:has-text("ya está en la liquidación N°")');
  ok('ya liquidado, no se anula ninguna parte y se explica', (await admin.locator('#modalOverlay.show').count()) === 0 && (await base()).serviciosPagados.filter((g) => g.grupoComplejo).every((g) => !g.anulado));

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
