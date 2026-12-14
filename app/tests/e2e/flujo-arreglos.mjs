// Prueba de punta a punta de la Etapa 6: arreglos.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { irPorMenu } from './menu.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5186/';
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

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5186', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoArreglos1');

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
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
  const ir = async (pg, ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = async (pg, sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');
  const reentrar = async (pg) => {
    await ir(pg, '#/inicio');
    await pg.reload();
    await pg.waitForSelector('.page-title:has-text("Hola")');
  };

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoArreglos1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });
  const cerrar = () => admin.evaluate(() => document.getElementById('modalOverlay').classList.remove('show'));

  // ---------- datos de mentira ----------
  const ids = await admin.evaluate(async ({ anio }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.beto = await persona('Beto', 'Ficticio', 'Propietario');
    ids.carla = await persona('Carla', 'Anterior', 'Propietario');
    ids.juan = await persona('Juan', 'Prueba', 'Inquilino');
    const propiedad = (direccion, ownerId) => m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId });
    const contrato = (numero, propertyId) => m.guardar('contratos', null, {
      numero, propertyId, ownerId: ids.ana, tenantId: ids.juan, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
      proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } });
    ids.casa = await propiedad('Calle Uno 100', ids.ana);
    ids.tres = await propiedad('Pasaje Tres 300', ids.beto);
    ids.cuatro = await propiedad('Calle Cuatro 400', ids.carla);
    ids.cinco = await propiedad('Calle Cinco 500', ids.ana);
    ids.contrato = await contrato('1', ids.casa);
    ids.contratoSinCobros = await contrato('5', ids.cinco);
    let orden = 1;
    for (const [nombre, tipo, soloAdmin] of [['Banco Uno', 'banco', false], ['Caja chica de prueba', 'efectivo', false], ['Caja reservada', 'efectivo', true]]) {
      ids[nombre] = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda: 'ARS', soloAdmin, activa: true }), orden: orden++ });
    }
    return ids;
  }, { anio: hoy.getFullYear() });
  await reentrar(admin);

  const fila = (pg, textoFila) => pg.locator(`#arreglosLista tr:has-text("${textoFila}")`);
  const alta = async (pg, { propiedad, que, urgente, paga, costo }) => {
    await ir(pg, '#/arreglos');
    await pg.click('[data-accion="nuevo-arreglo"]');
    await pg.fill('#arPropiedadBuscar', propiedad);
    await pg.press('#arPropiedadBuscar', 'Enter');
    await pg.fill('#arDescripcion', que);
    if (urgente) await pg.check('#arUrgente');
    if (paga) await pg.selectOption('#arQuien', paga);
    if (costo) await pg.fill('#arCosto', costo);
    await pg.click('#arGuardar');
    await fila(pg, que).waitFor();
  };
  const arreglo = async (que) => (await base()).arreglos.find((a) => a.descripcion === que);

  // ---------- alta y etapas (el empleado) ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  await irPorMenu(emp, '/arreglos');
  await emp.waitForSelector('#view .empty-state-title:has-text("No hay arreglos pendientes")');
  await emp.click('[data-accion="nuevo-arreglo"]');
  await emp.fill('#arPropiedadBuscar', 'PASAJE TRES,300');
  ok('el buscador de propiedad encuentra una dirección escrita con coma', (await emp.locator('.combo-lista.show .combo-op').count()) === 1);
  await emp.fill('#arPropiedadBuscar', 'tres');
  await emp.press('#arPropiedadBuscar', 'Enter');
  ok('sin contrato activo no se le puede cargar a un inquilino', await emp.locator('#arQuien option[value="inquilino"]').isDisabled());
  await emp.click('#modalOverlay.show [data-cerrar]');
  await alta(emp, { propiedad: 'tres', que: 'Persiana trabada' });
  await alta(emp, { propiedad: 'tres', que: 'Pérdida de gas', urgente: true });
  const primera = await texto(emp, '#arreglosLista tbody tr:first-child');
  ok('lo urgente va primero y marcado: ' + primera, primera.includes('Pérdida de gas') && primera.includes('urgente'));
  ok('el empleado no puede borrar', (await emp.locator('[data-accion="borrar-arreglo"]').count()) === 0);
  await fila(emp, 'Pérdida de gas').locator('[data-accion="arreglo-listo"]').click();
  await emp.waitForSelector('#toast:has-text("fecha de arranque")');
  const sinFecha = await cuandoSeVea(() => arreglo('Pérdida de gas'), Boolean);
  ok('sin fecha de arranque no se puede dar por arreglado', !sinFecha.movimientoId);
  await fila(emp, 'Pérdida de gas').locator('[data-accion="arreglo-en-curso"]').click();
  await emp.click('[data-param="t"][data-valor="encurso"]');
  await fila(emp, 'Pérdida de gas').waitFor();
  let a = await cuandoSeVea(() => arreglo('Pérdida de gas'), (x) => x?.etapa === 'En curso');
  ok('pasa a En curso y queda en el historial', a.etapa === 'En curso' && a.historial.length === 2 && a.ownerId === ids.beto);

  await admin.evaluate(async (f) => { const m = await import('/src/services/datos.js'); await m.guardarFechaArranque(f); }, ARRANQUE);
  await reentrar(emp);
  await ir(emp, '#/arreglos?t=encurso');
  await fila(emp, 'Pérdida de gas').locator('[data-accion="arreglo-listo"]').click();
  const cuentas = (await emp.locator('#arCuenta option').allInnerTexts()).filter((t) => !t.startsWith('Elegí')).join();
  ok('el empleado le paga al especialista desde bancos o la caja chica, nunca la reservada: ' + cuentas, cuentas === 'Banco Uno,Caja chica de prueba');
  await emp.fill('#arCosto', '8000');
  await emp.selectOption('#arCuenta', { label: 'Banco Uno' });
  await emp.click('#arListo');
  await emp.waitForSelector('#toast:has-text("especialista")');
  await emp.fill('#arEspecialista', 'Gasista de prueba');
  await emp.click('#arListo');
  await emp.waitForSelector('#toast:has-text("Arreglo terminado")');
  await emp.click('[data-param="t"][data-valor="arreglados"]');
  await fila(emp, 'Pérdida de gas').waitFor();
  ok('arreglado, falta descontarlo en la liquidación', (await fila(emp, 'Pérdida de gas').innerText()).includes('se descuenta en la próxima liquidación'));
  let todo = await cuandoSeVea(base, (t) => t.movimientos.some((m) => m.id === t.arreglos.find((x) => x.descripcion === 'Pérdida de gas')?.movimientoId));
  a = todo.arreglos.find((x) => x.descripcion === 'Pérdida de gas');
  const mov = todo.movimientos.find((m) => m.id === a.movimientoId);
  ok('su egreso baja la parte del propietario: ' + JSON.stringify(mov?.origen), mov?.tipo === 'egreso' && mov.monto === 8000 && mov.origen.tipo === 'arreglo' && mov.origen.detalle === 'Pérdida de gas – Pasaje Tres 300' && mov.reparto[0].titular === 'prop:' + ids.beto);
  await ir(emp, '#/caja');
  await emp.click('#view tr:has-text("Banco Uno")');
  await emp.waitForSelector('#cajaMovimientos tr:has-text("Arreglo")');
  ok('en Caja se ve de qué arreglo es', (await texto(emp, '#cajaMovimientos')).includes('Arreglo – Pérdida de gas – Pasaje Tres 300'));
  await emp.screenshot({ path: SHOTS + '/arreglos-caja.png', fullPage: true });

  // ---------- a cargo del inquilino: se suma al alquiler ----------
  await alta(emp, { propiedad: 'uno', que: 'Vidrio roto', paga: 'inquilino' });
  await fila(emp, 'Vidrio roto').locator('[data-accion="arreglo-listo"]').click();
  ok('el mes del cargo viene con el actual', (await emp.inputValue('#arMes')) === PERIODO);
  await emp.fill('#arCosto', '12000');
  await emp.fill('#arEspecialista', 'Vidriero de prueba');
  await emp.selectOption('#arCuenta', { label: 'Banco Uno' });
  await emp.click('#arListo');
  await emp.waitForSelector('#toast:has-text("Arreglo terminado")');
  const cobro = (pg) => pg.locator('#view tr:has-text("Calle Uno 100")');
  await ir(emp, '#/cobranzas');
  await cobro(emp).waitFor();
  ok('en Cobranzas el mes suma el arreglo: ' + (await cobro(emp).innerText()).replace(/\s+/g, ' '), (await cobro(emp).innerText()).includes('$ 112.000'));
  await cobro(emp).locator('[data-accion="cobrar"]').click();
  await emp.waitForSelector('#coOk');
  ok('la ventana de cobro nombra el arreglo', (await texto(emp, '#coCargos')).includes('Reintegro – Arreglo – Vidrio roto'));
  await emp.selectOption('#coMedio', 'Transferencia');
  await emp.fill('#coOperacion', 'OP' + Date.now());
  await emp.selectOption('#coCuenta', { label: 'Banco Uno' });
  await emp.click('#coOk');
  await emp.waitForSelector('#modalOverlay.show .receipt-box');
  await emp.click('#modalOverlay.show [data-cerrar]');
  await ir(emp, '#/arreglos?t=arreglados');
  await fila(emp, 'Vidrio roto').locator('.cell-sub:text-is("Pagado")').waitFor();
  ok('cobrado el mes, el arreglo figura Pagado', true);
  await fila(emp, 'Vidrio roto').locator('[data-accion="anular-arreglo"]').click();
  await emp.waitForSelector('#toast:has-text("Primero deshacé los cobros")');
  const cobrado = await cuandoSeVea(() => arreglo('Vidrio roto'), (x) => !!x?.movimientoId);
  ok('no se anula si ese mes tiene cobros', !cobrado.anulado);
  await ir(admin, '#/cobranzas');
  await cobro(admin).locator('[data-accion="deshacer-cobro"]').click();
  await cobro(admin).locator('[data-accion="cobrar"]').waitFor();
  // el empleado no puede anular hasta que le llegue que el administrador deshizo el cobro
  await cuandoSeVea(() => emp.evaluate(async (id) => { const m = await import('/src/services/datos.js'); return m.datos().pagos.find((p) => p.id === id)?.cobros?.length; }, `${ids.contrato}_${PERIODO}`), (n) => n === 0);
  await ir(emp, '#/arreglos?t=arreglados');
  await fila(emp, 'Vidrio roto').locator('[data-accion="anular-arreglo"]').click();
  await emp.waitForSelector('#confirmarBtn');
  ok('anular pide confirmación', (await texto(emp, '.modal-box')).includes('¿Anular el arreglo'));
  await emp.click('#confirmarBtn');
  await fila(emp, 'Vidrio roto').locator('.badge:has-text("anulado")').waitFor();
  todo = await cuandoSeVea(base, (t) => {
    const x = t.arreglos.find((y) => y.descripcion === 'Vidrio roto');
    return x.anulado && t.movimientos.find((m) => m.id === x.movimientoId).anulado;
  });
  a = todo.arreglos.find((x) => x.descripcion === 'Vidrio roto');
  ok('se anulan el arreglo y su movimiento, sin borrarlos', a.anulado && todo.movimientos.find((m) => m.id === a.movimientoId).anulado);
  await ir(emp, '#/cobranzas');
  await cobro(emp).waitFor();
  ok('anulado, deja de sumarse al alquiler', (await cobro(emp).innerText()).includes('$ 100.000'));

  // ---------- borrar lo cargado por error (solo el administrador) ----------
  await alta(admin, { propiedad: 'tres', que: 'Cargado por error' });
  await fila(admin, 'Cargado por error').locator('[data-accion="borrar-arreglo"]').click();
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#toast:has-text("Arreglo borrado")');
  await admin.click('#toastUndo');
  await fila(admin, 'Cargado por error').waitFor();
  ok('un borrado se puede deshacer', !!(await arreglo('Cargado por error')));
  await fila(admin, 'Cargado por error').locator('[data-accion="borrar-arreglo"]').click();
  await admin.click('#confirmarBtn');
  await fila(admin, 'Cargado por error').waitFor({ state: 'detached' });
  ok('y borrar saca solo lo que no movió plata', !(await arreglo('Cargado por error')) && !!(await arreglo('Pérdida de gas')));

  // ---------- frenos de borrado: los arreglos son historia ----------
  await alta(admin, { propiedad: 'cuatro', que: 'Pintura del frente' });
  await alta(admin, { propiedad: 'cinco', que: 'Canilla' });
  await ir(admin, `#/propiedades/${ids.cuatro}`);
  await admin.click('[data-accion="borrar-propiedad"]');
  await admin.waitForSelector('#toast:has-text("arreglos registrados")');
  ok('no se borra una propiedad con arreglos', (await base()).propiedades.some((p) => p.id === ids.cuatro));
  await ir(admin, `#/propiedades/${ids.cinco}?tab=contrato`);
  await admin.waitForTimeout(3000); // que se vaya el aviso anterior
  await admin.click('[data-accion="borrar-contrato"]');
  await admin.waitForSelector('#toast:has-text("arreglos registrados")');
  ok('ni un contrato sin cobros pero con arreglos', (await base()).contratos.some((c) => c.id === ids.contratoSinCobros));
  await admin.evaluate(async (x) => { const m = await import('/src/services/datos.js'); await m.actualizar('propiedades', x.cuatro, { ownerId: x.ana }); }, ids);
  await admin.waitForTimeout(3000);
  await ir(admin, '#/personas');
  await admin.click('#view tr:has-text("Anterior")');
  await admin.click('[data-accion="borrar-persona"]');
  await admin.waitForSelector('#toast:has-text("o en arreglos")');
  ok('ni una persona que figura en un arreglo', (await base()).personas.some((p) => p.id === ids.carla));
  await cerrar();

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
