// Prueba de punta a punta de la Etapa 5: frenos de borrado y gastos a cargo del inquilino.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { cerrarVentana, guardada } from './ventanas.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5185/';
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
const HOY = `${PERIODO}-${dos(hoy.getDate())}`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5185', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoCargos1');

  const b = await abrirNavegador();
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
  const ir = async (pg, ruta) => { await guardada(pg); await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = async (pg, sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('#inicioTitulo');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoCargos1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });
  const cerrar = () => cerrarVentana(admin);

  // ---------- datos de mentira ----------
  const ids = await admin.evaluate(async ({ arranque, hoy: fecha, anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.juan = await persona('Juan', 'Prueba', 'Inquilino');
    ids.vieja = await persona('Dora', 'Anterior', 'Propietario');
    ids.mov = await persona('Elsa', 'Movida', 'Propietario');
    ids.libre = await persona('Fede', 'Suelto', 'Contacto');
    const propiedad = (direccion, ownerId) => m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId });
    const contrato = (numero, propertyId, tenantId, extra = {}) => m.guardar('contratos', null, {
      numero, propertyId, ownerId: ids.ana, tenantId, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
      proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 }, ...extra });
    ids.casa = await propiedad('Calle Uno 100', ids.ana);
    ids.casaVieja = await propiedad('Calle Vieja 900', ids.ana);
    ids.contrato = await contrato('1', ids.casa, ids.juan);
    // vence el 31: nunca figura en Deudores, tampoco del 29 al 31
    ids.contratoVacio = await contrato('9', ids.casaVieja, ids.juan, { diaVencimiento: 31 });
    let orden = 1;
    for (const [nombre, tipo, soloAdmin] of [['Banco Uno', 'banco', false], ['Caja chica de prueba', 'efectivo', false], ['Caja reservada', 'efectivo', true]]) {
      ids[nombre] = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda: 'ARS', soloAdmin, activa: true }), orden: orden++ });
    }
    await m.guardarFechaArranque(arranque);
    // un gasto viejo: nombra a Dora (que ya no figura en nada más) y al contrato N° 9 (sin cobros)
    const gastoId = m.nuevoId('serviciosPagados'); const movimientoId = m.nuevoId('movimientos');
    await m.guardarGasto({ gastoId, movimientoId,
      gasto: { propertyId: ids.casaVieja, ownerId: ids.vieja, contractId: ids.contratoVacio, tipo: 'Agua', detalle: '', monto: 10, moneda: 'ARS', fecha, cuentaId: ids['Banco Uno'], movimientoId, aCargo: 'propietario', obs: '' },
      movimiento: { cuentaId: ids['Banco Uno'], moneda: 'ARS', tipo: 'egreso', monto: 10, fecha, soloAdmin: false, reparto: [{ titular: 'sinAsignar', monto: 10 }], origen: { tipo: 'gasto', id: gastoId, detalle: 'Agua' } } });
    // un movimiento anulado: lo único que nombra a Elsa
    const mid = await m.crearMovimiento({ cuentaId: ids['Banco Uno'], moneda: 'ARS', tipo: 'ingreso', monto: 5, fecha, soloAdmin: false, reparto: [{ titular: 'prop:' + ids.mov, monto: 5 }], origen: { tipo: 'cobro', id: 'viejo', detalle: 'Alquiler de ejemplo' } });
    await m.anularMovimiento({ id: mid }, 'de prueba');
    return ids;
  }, { arranque: ARRANQUE, hoy: HOY, anio: hoy.getFullYear() });

  // se vuelve a entrar: escribiendo apenas se abre la app, el emulador a veces deja a ese oyente con la foto anterior
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('#inicioTitulo');

  // ---------- frenos de borrado ----------
  await ir(admin, `#/propiedades/${ids.casaVieja}?tab=contrato`);
  await admin.click('[data-accion="borrar-contrato"]');
  await admin.waitForSelector('#toast:has-text("gastos o movimientos")');
  ok('no se borra un contrato sin cobros pero con gastos', (await base()).contratos.some((c) => c.id === ids.contratoVacio));
  const intentarBorrar = async (nombre) => {
    await ir(admin, '#/personas');
    await admin.click(`#view tr:has-text("${nombre}")`);
    await admin.click('[data-accion="borrar-persona"]');
  };
  for (const [apellido, caso] of [['Anterior', 'gastos'], ['Movida', 'un movimiento anulado']]) {
    await intentarBorrar(apellido);
    await admin.waitForSelector('#toast:has-text("figura en gastos o movimientos")');
    ok(`no se borra una persona que figura en ${caso}`, (await base()).personas.some((p) => p.apellido === apellido));
    await cerrar();
    await admin.waitForTimeout(3000); // que se vaya el aviso anterior
  }
  await intentarBorrar('Suelto');
  await admin.waitForSelector('#confirmarBtn');
  ok('una persona sin historia sí se puede borrar, con confirmación', true);
  await cerrar();

  // ---------- gasto de luz a cargo del inquilino (lo carga el empleado) ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('#inicioTitulo:has-text("Laura")');
  const nuevoGasto = async (pg, propiedad, { tipo, monto, paga }) => {
    await ir(pg, '#/gastos');
    await pg.click('[data-accion="nuevo-gasto"]');
    await pg.fill('#gaPropiedadBuscar', propiedad);
    await pg.press('#gaPropiedadBuscar', 'Enter');
    await pg.selectOption('#gaTipo', tipo);
    await pg.fill('#gaMonto', monto);
    await pg.selectOption('#gaCuenta', { label: 'Banco Uno' });
    if (paga) await pg.selectOption('#gaQuien', paga);
  };
  await ir(emp, '#/gastos');
  await emp.click('[data-accion="nuevo-gasto"]');
  ok('sin elegir propiedad no se puede cargar al inquilino', await emp.locator('#gaQuien option[value="inquilino"]').isDisabled());
  await emp.click('#modalOverlay.show [data-cerrar]');
  await nuevoGasto(emp, 'calle uno', { tipo: 'Luz', monto: '12000', paga: 'inquilino' });
  ok('el mes del cargo viene con el actual', (await emp.inputValue('#gaMes')) === PERIODO);
  await emp.click('#gaGuardar');
  await emp.waitForSelector('#gastosLista td:has-text("a cargo del inquilino")');
  let todo = await cuandoSeVea(base, (t) => t.serviciosPagados.some((g) => g.tipo === 'Luz'));
  const luz = todo.serviciosPagados.find((g) => g.tipo === 'Luz');
  ok('el gasto guarda quién paga, el contrato y el mes', luz.aCargo === 'inquilino' && luz.contractId === ids.contrato && luz.periodoCargo === PERIODO);

  const fila = (pg) => pg.locator('#view tr:has-text("Calle Uno 100")');
  await ir(emp, '#/cobranzas');
  await fila(emp).waitFor();
  ok('en Cobranzas el mes suma el reintegro: ' + (await fila(emp).innerText()).replace(/\s+/g, ' '), (await fila(emp).innerText()).includes('$ 112.000') && (await fila(emp).innerText()).includes('reintegros $ 12.000'));

  // ---------- cobro: honorarios solo sobre el alquiler ----------
  const cobrar = async (pg, monto) => {
    await ir(pg, '#/cobranzas');
    await fila(pg).locator('[data-accion="cobrar"]').click();
    await pg.waitForSelector('#coOk');
    if (monto) await pg.fill('#coMonto', monto);
    await pg.selectOption('#coMedio', 'Transferencia');
    await pg.fill('#coOperacion', 'OP' + Date.now());
    await pg.selectOption('#coCuenta', { label: 'Banco Uno' });
  };
  await cobrar(emp);
  ok('la ventana muestra el reintegro y el total', (await texto(emp, '#coCargos')).includes('Reintegro – Luz – $ 12.000') && (await emp.inputValue('#coTotal')).includes('112.000') && (await emp.inputValue('#coMonto')) === '112000');
  await emp.fill('#coMonto', '112001');
  await emp.click('#coOk');
  await emp.waitForSelector('#toast:has-text("más que lo que debe")');
  await emp.fill('#coMonto', '112000');
  await emp.click('#coOk');
  await emp.waitForSelector('#modalOverlay.show .receipt-box');
  const recibo = await texto(emp, '#modalOverlay .receipt-box');
  ok('el recibo muestra el reintegro y el total: ' + recibo, recibo.includes('Reintegro – Luz – $ 12.000') && recibo.includes('Total del mes $ 112.000') && recibo.includes('112.000'));
  await emp.screenshot({ path: SHOTS + '/cargos-recibo.png' });
  await emp.click('#modalOverlay.show [data-cerrar]');
  const cuentaDe = async () => {
    const t = await base();
    const t2 = {};
    t.movimientos.filter((m) => !m.anulado && ['cobro', 'gasto'].includes(m.origen.tipo) && m.propertyId === ids.casa).forEach((m) => m.reparto.forEach((r) => { t2[r.titular] = (t2[r.titular] || 0) + (m.tipo === 'egreso' ? -r.monto : r.monto); }));
    return t2;
  };
  let t = await cuandoSeVea(cuentaDe, (x) => x['prop:' + ids.ana] === 95000 && x.honorarios === 5000);
  ok('el propietario queda neto y Honorarios solo sobre el alquiler: ' + JSON.stringify(t), t['prop:' + ids.ana] === 95000 && t.honorarios === 5000);
  todo = await cuandoSeVea(base, (x) => x.pagos[0]?.cobros[0]?.cargos === 12000);
  ok('el pago anota cuánto fue a reintegros, sin copiar el gasto', todo.pagos[0].cobros[0].cargos === 12000 && todo.pagos[0].cargos === undefined);

  // ---------- no se anula con cobros ----------
  await ir(emp, '#/gastos');
  await emp.locator('#gastosLista tr:has-text("Luz") [data-accion="anular-gasto"]').click();
  await emp.waitForSelector('#toast:has-text("Primero deshacé los cobros")');
  ok('no se anula un cargo de un mes con cobros', !(await base()).serviciosPagados.find((g) => g.id === luz.id).anulado);

  // ---------- un cargo en un mes ya pagado vuelve a figurar con saldo ----------
  await nuevoGasto(emp, 'calle uno', { tipo: 'Gas', monto: '3000', paga: 'inquilino' });
  await emp.click('#gaGuardar');
  await emp.waitForFunction(() => !document.querySelector('#modalOverlay.show')); // recién ahí se guardó
  await ir(emp, '#/cobranzas');
  await fila(emp).locator('.badge:has-text("Parcial")').waitFor();
  ok('el mes pagado vuelve a figurar con saldo, y se puede deshacer', (await fila(emp).innerText()).includes('$ 115.000') && (await fila(emp).locator('[data-accion="deshacer-cobro"]').count()) === 1);
  // el vencimiento es el 28: se adelanta para que aparezca en Deudores cualquier día del mes
  await admin.evaluate(async (id) => { const m = await import('/src/services/datos.js'); await m.actualizar('pagos', id, { vencimiento: '2000-01-01' }); }, `${ids.contrato}_${PERIODO}`);
  await ir(emp, '#/deudores');
  await emp.waitForSelector('#view tr:has-text("Calle Uno 100")');
  ok('aparece en Deudores por el reintegro: ' + (await fila(emp).innerText()).replace(/\s+/g, ' '), (await fila(emp).innerText()).includes('$ 3.000'));
  await cobrar(emp);
  await emp.click('#coOk');
  await emp.waitForSelector('#modalOverlay.show .receipt-box');
  await emp.click('#modalOverlay.show [data-cerrar]');
  // los importes no cambian con este pago: se espera a que llegue antes de mirar que sigan iguales
  await cuandoSeVea(base, (x) => x.pagos[0]?.cobros.length === 2 && x.movimientos.filter((m) => !m.anulado && m.origen.tipo === 'cobro' && m.propertyId === ids.casa).length === 2);
  t = await cuentaDe();
  ok('el segundo pago es todo reintegro: sin honorarios nuevos ' + JSON.stringify(t), t['prop:' + ids.ana] === 95000 && t.honorarios === 5000);
  await ir(emp, '#/deudores');
  await emp.waitForSelector('#view .empty-state-title:has-text("No hay deudas")');
  ok('cobrado, deja de deber', true);

  // ---------- recibos del mes por el importe completo ----------
  // la página del administrador tiene que tener el cargo y el segundo cobro del empleado antes de imprimir y de deshacer
  await cuandoSeVea(() => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); const d = m.datos(); return d.cargos.gastos.some((g) => g.tipo === 'Gas') && d.pagos.some((p) => p.cobros?.length === 2); }), Boolean);
  await ir(admin, '#/cobranzas');
  await admin.click('[data-accion="recibos-del-mes"]');
  await admin.click('#rcOk');
  const impreso = await admin.evaluate(() => document.getElementById('printArea').textContent.replace(/\s+/g, ' '));
  ok('los recibos del mes salen con los reintegros', impreso.includes('Reintegro – Luz') && impreso.includes('Reintegro – Gas') && impreso.includes('115.000'));

  // ---------- deshacer los cobros y anular el cargo ----------
  await ir(admin, '#/cobranzas');
  await fila(admin).locator('[data-accion="deshacer-cobro"]').click();
  await admin.waitForSelector('#confirmarBtn');
  if (await admin.locator('#dcTodos').count()) await admin.check('#dcTodos');
  await admin.click('#confirmarBtn');
  await fila(admin).locator('[data-accion="cobrar"]').waitFor();
  await ir(admin, '#/gastos');
  await admin.locator('#gastosLista tr:has-text("Gas") [data-accion="anular-gasto"]').click();
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#gastosLista tr:has-text("Gas") .badge:has-text("anulado")');
  await ir(admin, '#/cobranzas');
  await fila(admin).waitFor();
  ok('sin cobros, el cargo se anula y deja de sumarse', (await fila(admin).innerText()).includes('$ 112.000'));

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
