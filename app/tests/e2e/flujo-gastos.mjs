// Prueba de punta a punta de Gastos de propiedades (a cargo del propietario).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { readSheet } from 'read-excel-file/node';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { irPorMenu } from './menu.mjs';
import { guardada } from './ventanas.mjs';

// Vite se lanza con Node (sin npx) para que también ande en Windows y vite.kill() lo cierre
const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5184/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const dos = (n) => String(n).padStart(2, '0');
const hoy = new Date();
const ARRANQUE = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-01`;
const HOY = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`;
const aTexto = (iso) => iso.split('-').reverse().join('/');
const vispera = new Date(hoy.getFullYear(), hoy.getMonth(), 0);
const ANTES = `${dos(vispera.getDate())}/${dos(vispera.getMonth() + 1)}/${vispera.getFullYear()}`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5184', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  // cada prueba arranca con la base de prueba vacía
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoGastos1');

  const b = await abrirNavegador();
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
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
  await admin.fill('#nuUid', 'empleadoGastos1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // ---------- sin fecha de arranque ----------
  await irPorMenu(admin, '/gastos');
  await admin.waitForSelector('#view .empty-state-title:has-text("Falta configurar la caja")');
  ok('sin fecha de arranque la pantalla lo explica y no deja cargar', (await admin.locator('[data-accion="nuevo-gasto"]').count()) === 0);

  // personas, propiedades (sin inquilino), cuentas y un cobro de mentira
  const ids = await admin.evaluate(async (fecha) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const ids = {};
    ids.ana = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    ids.beto = await m.guardar('personas', null, { nombre: 'Beto', apellido: 'Ficticio', roles: ['Propietario'] });
    ids.uno = await m.guardar('propiedades', null, { direccion: 'Calle Uno 100', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ids.ana });
    ids.dos = await m.guardar('propiedades', null, { direccion: 'Calle Dos 200', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible' });
    ids.tres = await m.guardar('propiedades', null, { direccion: 'Pasaje Tres 300', localidad: 'Pueblo Prueba', tipo: 'Local comercial', estado: 'Disponible', ownerId: ids.beto });
    let orden = 1;
    for (const [nombre, tipo, soloAdmin] of [['Banco Uno', 'banco', false], ['Billetera Uno', 'billetera', false], ['Caja chica de prueba', 'efectivo', false], ['Caja reservada', 'efectivo', true]]) {
      ids[nombre] = await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda: 'ARS', soloAdmin, activa: true }), orden: orden++ });
    }
    await m.guardarFechaArranque(fecha);
    await m.crearMovimiento({ cuentaId: ids['Banco Uno'], moneda: 'ARS', tipo: 'ingreso', monto: 50000, fecha, soloAdmin: false,
      reparto: [{ titular: 'prop:' + ids.ana, monto: 50000 }], origen: { tipo: 'cobro', id: 'ejemplo', detalle: 'Alquiler de ejemplo' } });
    return ids;
  }, ARRANQUE);

  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });
  const opciones = async (pg, sel) => (await pg.locator(sel + ' option').allInnerTexts()).filter((t) => !t.startsWith('Elegí'));
  const entrarCuenta = async (pg, nombre) => {
    await ir(pg, '#/caja');
    await pg.click(`#view tr:has-text("${nombre}")`);
    await pg.waitForSelector(`.page-title:has-text("${nombre}")`);
    await pg.waitForSelector('#cajaSaldo');
  };
  const abrirAlta = async (pg) => {
    await ir(pg, '#/gastos');
    await pg.click('[data-accion="nuevo-gasto"]');
    await pg.waitForSelector('#gaPropiedadBuscar');
  };
  const elegirPropiedad = async (pg, escrito) => {
    await pg.fill('#gaPropiedadBuscar', escrito);
    await pg.press('#gaPropiedadBuscar', 'Enter');
  };
  const completar = async (pg, { propiedad, tipo, monto, cuenta, detalle = '', fecha }) => {
    await elegirPropiedad(pg, propiedad);
    await pg.selectOption('#gaTipo', tipo);
    await pg.fill('#gaMonto', monto);
    await pg.selectOption('#gaCuenta', { label: cuenta });
    await pg.fill('#gaDetalle', detalle);
    if (fecha) await pg.fill('#gaFecha', fecha);
  };

  // Dato viejo: antes de la Etapa 5 se podía usar una cuenta solo del administrador. Se arma salteando las reglas.
  const DOCS = 'http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents';
  const aValor = (v) => (v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(aValor) } }
    : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aValor(x)])) } }
      : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : { stringValue: v });
  const forzar = async (ruta, campos) => {
    const mascara = Object.keys(campos).map((k) => 'updateMask.fieldPaths=' + k).join('&');
    const r = await fetch(`${DOCS}/${ruta}?${mascara}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: aValor(campos).mapValue.fields }) });
    if (!r.ok) throw new Error('No se pudo armar el dato viejo: ' + await r.text());
  };

  // ---------- el empleado carga un gasto de luz en una propiedad sin inquilino ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('#inicioTitulo:has-text("Laura")');
  await irPorMenu(emp, '/gastos');
  await emp.waitForSelector('#view .empty-state-title:has-text("No hay gastos")');
  await abrirAlta(emp);
  const cuentasEmp = (await opciones(emp, '#gaCuenta')).join();
  ok('el empleado puede elegir la caja chica, nunca la caja reservada: ' + cuentasEmp, cuentasEmp === 'Banco Uno,Billetera Uno,Caja chica de prueba');
  await emp.fill('#gaPropiedadBuscar', 'pueblo');
  ok('el buscador muestra las propiedades que coinciden', (await emp.locator('.combo-lista.show .combo-op').count()) === 3);
  await emp.fill('#gaPropiedadBuscar', 'pueblo ejem');
  ok('y descarta por dirección, localidad o propietario', (await emp.locator('.combo-lista.show .combo-op').count()) === 1 && (await texto(emp, '.combo-lista.show')).includes('Calle Uno 100'));
  ok('la fecha viene con la de hoy', (await emp.inputValue('#gaFecha')) === aTexto(HOY));
  await completar(emp, { propiedad: 'uno', tipo: 'Luz', monto: '12000', cuenta: 'Banco Uno', detalle: 'Bimestre de prueba', fecha: ANTES });
  ok('con propietario no hay aviso de "Sin asignar"', !(await emp.locator('#gaAviso').isVisible()));
  await emp.click('#gaGuardar');
  await emp.waitForSelector('#toast:has-text("desde el")');
  ok('no deja cargar un gasto anterior a la fecha de arranque', ((await base()).serviciosPagados.length) === 0);
  await emp.fill('#gaFecha', aTexto(HOY));
  await emp.click('#gaGuardar');
  await emp.waitForSelector('#toast:has-text("Gasto guardado")');
  await emp.waitForSelector('#gastosLista td:has-text("Calle Uno 100")');
  const lista = await texto(emp, '#gastosLista');
  ok('aparece en el mes: ' + lista, lista.includes('Luz') && lista.includes('Bimestre de prueba') && lista.includes('Banco Uno') && lista.includes('Ana Ejemplo') && lista.includes('$ 12.000'));
  ok('total del mes', (await texto(emp, '#gastosTotal')).includes('$ 12.000'));
  let todo = await cuandoSeVea(base, (t) => t.movimientos.some((m) => m.id === t.serviciosPagados[0]?.movimientoId));
  const g = todo.serviciosPagados[0];
  const mg = todo.movimientos.find((m) => m.id === g.movimientoId);
  ok('el gasto guarda los datos del diseño', g.propertyId === ids.uno && g.ownerId === ids.ana && g.contractId === null && g.aCargo === 'propietario' && g.moneda === 'ARS' && g.cuentaId === ids['Banco Uno'] && g.creadoPor === 'empleadoGastos1');
  ok('y su movimiento: ' + JSON.stringify(mg?.origen), mg?.tipo === 'egreso' && mg.origen.tipo === 'gasto' && mg.origen.id === g.id && mg.origen.detalle === 'Luz – Calle Uno 100' && mg.reparto[0].titular === 'prop:' + ids.ana && mg.periodo === HOY.slice(0, 7) && mg.propertyId === ids.uno);
  await emp.screenshot({ path: SHOTS + '/gastos-empleado.png', fullPage: true });
  await emp.click('[aria-label="Mes anterior"]');
  await emp.waitForSelector('#view .empty-state-title:has-text("No hay gastos")');
  ok('el mes anterior no tiene gastos', (await texto(emp, '#gastosTotal')).includes('$ 0'));
  await emp.click('[aria-label="Mes siguiente"]');
  await emp.waitForSelector('#gastosLista td:has-text("Calle Uno 100")');

  await entrarCuenta(emp, 'Banco Uno');
  ok('en Caja la fila del propietario baja', (await texto(emp, '#cajaTitulares')).includes('$ 38.000') && (await texto(emp, '#cajaSaldo')).includes('$ 38.000'));
  ok('el movimiento dice de qué gasto es', (await texto(emp, '#cajaMovimientos')).includes('Gasto – Luz – Calle Uno 100'));
  ok('un gasto no se anula desde Caja', (await emp.locator('#cajaMovimientos [data-accion="anular-movimiento"]').count()) === 0);

  // ---------- anular ----------
  await ir(emp, '#/gastos');
  await emp.click('#gastosLista [data-accion="anular-gasto"]');
  await emp.waitForSelector('#modalOverlay.show #confirmarBtn');
  const pregunta = await texto(emp, '.modal-box');
  ok('anular pide confirmación: ' + pregunta, pregunta.includes('¿Anular el gasto') && pregunta.includes('$ 12.000') && !(await base()).serviciosPagados[0].anulado);
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#gastosLista .badge:has-text("anulado")');
  todo = await cuandoSeVea(base, (t) => t.serviciosPagados[0].anulado && t.movimientos.find((m) => m.id === g.movimientoId)?.anulado);
  ok('se anulan el gasto y el movimiento juntos, sin borrarlos', todo.serviciosPagados.length === 1 && todo.serviciosPagados[0].anulado?.por === 'empleadoGastos1' && todo.movimientos.find((m) => m.id === g.movimientoId).anulado?.por === 'empleadoGastos1');
  ok('anulado no suma en el total ni se vuelve a anular', (await texto(emp, '#gastosTotal')).includes('$ 0') && (await emp.locator('[data-accion="anular-gasto"]').count()) === 0);
  await entrarCuenta(emp, 'Banco Uno');
  ok('anulado, la fila del propietario vuelve', (await texto(emp, '#cajaTitulares')).includes('$ 50.000') && (await texto(emp, '#cajaSaldo')).includes('$ 50.000'));

  // ---------- propiedad sin propietario ----------
  await abrirAlta(emp);
  await completar(emp, { propiedad: 'calle dos', tipo: 'Agua', monto: '1500.50', cuenta: 'Billetera Uno' });
  ok('avisa que la propiedad no tiene propietario', (await texto(emp, '#gaAviso')).includes('Sin asignar'));
  await emp.click('#gaGuardar');
  await emp.waitForSelector('#gastosLista td:has-text("Calle Dos 200")');
  todo = await cuandoSeVea(base, (t) => t.movimientos.some((m) => m.id === t.serviciosPagados.find((x) => x.propertyId === ids.dos)?.movimientoId));
  const sinDueno = todo.serviciosPagados.find((x) => x.propertyId === ids.dos);
  ok('queda en "Sin asignar", con los centavos', sinDueno.ownerId === null && todo.movimientos.find((m) => m.id === sinDueno.movimientoId).reparto[0].titular === 'sinAsignar' && (await texto(emp, '#gastosTotal')).includes('$ 1.500,50'));

  // ---------- el administrador sí paga en efectivo ----------
  await abrirAlta(admin);
  const cuentasAdmin = (await opciones(admin, '#gaCuenta')).join();
  ok('el administrador puede elegir efectivo, pero no la cuenta solo del administrador: ' + cuentasAdmin, cuentasAdmin === 'Banco Uno,Billetera Uno,Caja chica de prueba');
  await completar(admin, { propiedad: 'tres', tipo: 'Municipal', monto: '7000', cuenta: 'Caja chica de prueba' });
  await admin.click('#gaGuardar');
  await admin.waitForSelector('#gastosLista td:has-text("Pasaje Tres 300")');
  const enEfectivo = (await base()).serviciosPagados.find((x) => x.cuentaId === ids['Caja chica de prueba']);
  ok('el administrador carga un gasto en efectivo', !!enEfectivo);
  await forzar('serviciosPagados/' + enEfectivo.id, { cuentaId: ids['Caja reservada'] });
  await forzar('movimientos/' + enEfectivo.movimientoId, { cuentaId: ids['Caja reservada'], soloAdmin: true });
  await ir(emp, '#/gastos');
  const filaTres = emp.locator('#gastosLista tr:has-text("Pasaje Tres 300")');
  await filaTres.waitFor();
  await cuandoSeVea(() => filaTres.innerText(), (t) => t.includes('otra cuenta'));
  ok('el empleado no ve el nombre de la caja reservada ni puede anular ese gasto', (await filaTres.innerText()).includes('otra cuenta') && !(await texto(emp, '#view')).includes('Caja reservada') && (await filaTres.locator('[data-accion="anular-gasto"]').count()) === 0);

  // ---------- filtros ----------
  await emp.selectOption('#gastosPropietario', { label: 'Beto Ficticio' });
  await emp.waitForFunction(() => document.querySelectorAll('#gastosLista tbody tr').length === 1);
  ok('filtro por propietario', (await texto(emp, '#gastosLista')).includes('Pasaje Tres 300') && (await texto(emp, '#gastosTotal')).includes('$ 7.000'));
  await emp.selectOption('#gastosPropietario', '');
  await emp.selectOption('#gastosPropiedad', { label: 'Calle Dos 200' });
  await emp.waitForFunction(() => document.querySelectorAll('#gastosLista tbody tr').length === 1);
  ok('filtro por propiedad', (await texto(emp, '#gastosLista')).includes('Calle Dos 200') && (await texto(emp, '#gastosTotal')).includes('$ 1.500,50'));

  // ---------- una propiedad con gastos no se borra (regla 12) ----------
  await ir(admin, '#/propiedades/' + ids.uno);
  await admin.click('[data-accion="borrar-propiedad"]');
  await admin.waitForSelector('#toast:has-text("tiene gastos")');
  ok('no deja borrar una propiedad con gastos, aunque estén anulados', (await admin.locator('#modalOverlay.show').count()) === 0 && (await base()).propiedades.some((p) => p.id === ids.uno));

  // ---------- copia de seguridad ----------
  await ir(admin, '#/configuracion');
  const bajadas = [];
  admin.on('download', (dl) => bajadas.push(dl));
  await admin.click('#cfgCopia');
  for (let i = 0; i < 40 && bajadas.length < 2; i++) await admin.waitForTimeout(250);
  const json = bajadas.find((x) => x.suggestedFilename().endsWith('.json'));
  const copia = json ? JSON.parse(await readFile(await json.path(), 'utf8')) : {};
  const excel = bajadas.find((x) => x.suggestedFilename().endsWith('.xlsx'));
  const hoja = excel ? await readSheet(await excel.path(), 'Gastos') : [];
  ok('la copia trae los gastos, en el Excel y en el .json', hoja.length === 4 && copia.serviciosPagados?.length === 3);

  // ---------- el empleado paga desde la caja chica y lo anula (regla 15) ----------
  await abrirAlta(emp);
  await completar(emp, { propiedad: 'calle dos', tipo: 'Gas', monto: '800', cuenta: 'Caja chica de prueba' });
  await emp.click('#gaGuardar');
  await emp.waitForSelector('#toast:has-text("Gasto guardado")');
  const enChica = (t) => t.serviciosPagados.find((x) => x.monto === 800);
  const movDe = (t) => t.movimientos.find((m) => m.id === enChica(t)?.movimientoId);
  let t = await cuandoSeVea(base, (x) => !!movDe(x));
  ok('el empleado carga un gasto pagado desde la caja chica, con su egreso', enChica(t).cuentaId === ids['Caja chica de prueba'] && movDe(t).tipo === 'egreso' && movDe(t).creadoPor === 'empleadoGastos1');
  await emp.locator('#gastosLista tr:has-text("$ 800") [data-accion="anular-gasto"]').click();
  await emp.click('#confirmarBtn');
  t = await cuandoSeVea(base, (x) => !!movDe(x)?.anulado);
  ok('y lo anula: la plata vuelve a la caja chica', !!enChica(t).anulado && movDe(t).anulado?.por === 'empleadoGastos1');

  // ---------- pagar servicios de complejo: 3 propiedades de Ana ----------
  await admin.evaluate(async (ownerId) => {
    const m = await import('/src/services/datos.js');
    for (const n of [1, 2]) await m.guardar('propiedades', null, { direccion: `Complejo Mitre ${n}`, localidad: 'Pueblo Prueba', tipo: 'Departamento', estado: 'Disponible', ownerId });
  }, ids.ana);
  await ir(emp, '#/gastos');
  await cuandoSeVea(() => emp.evaluate(async () => (await import('/src/services/datos.js')).datos().propiedades.length), (n) => n === 5);
  await emp.click('[data-accion="pagar-complejo"]');
  await emp.fill('#gcPropietarioBuscar', 'ficticio');
  await emp.press('#gcPropietarioBuscar', 'Enter');
  ok('muestra solo las propiedades del propietario elegido', (await emp.locator('#gcPropiedades [data-casilla]').count()) === 1);
  await emp.fill('#gcPropietarioBuscar', 'ejemplo');
  await emp.press('#gcPropietarioBuscar', 'Enter');
  ok('y ofrece las mismas cuentas que "Nuevo gasto", sin opción de cargarlo al inquilino', (await opciones(emp, '#gaCuenta')).join() === cuentasEmp && (await emp.locator('#gaQuien').count()) === 0);
  await emp.selectOption('#gaTipo', 'Agua');
  await emp.fill('#gaMonto', '100');
  await emp.selectOption('#gaCuenta', { label: 'Banco Uno' });
  await emp.check('#gcTodas');
  const partesEn = (pg) => pg.locator('#gcPropiedades [data-monto]').evaluateAll((l) => l.map((x) => x.value).join());
  ok('divide en partes iguales y la última absorbe el centavo: ' + await partesEn(emp), (await partesEn(emp)) === '33.33,33.33,33.34');
  await emp.locator('#gcPropiedades [data-monto]').first().fill('30');
  ok('corregida a mano, dice cuánto falta', (await texto(emp, '#gcFalta')) === 'Faltan $ 3,33 para llegar al monto total');
  await emp.click('#gcGuardar');
  await emp.waitForSelector('#toast:has-text("Faltan $ 3,33")');
  ok('y no guarda nada', (await base()).serviciosPagados.every((x) => !x.grupoComplejo));
  await emp.locator('#gcPropiedades [data-monto]').first().fill('33.33');
  await emp.evaluate(() => { const b = document.querySelector('#gcGuardar'); b.click(); b.click(); });
  await emp.waitForSelector('#toast:has-text("Pago guardado")');
  const delComplejo = (x) => x.serviciosPagados.filter((y) => y.grupoComplejo);
  t = await cuandoSeVea(base, (x) => delComplejo(x).length >= 3);
  ok('con doble clic guarda un gasto por propiedad, con el mismo grupo', delComplejo(t).length === 3 && new Set(delComplejo(t).map((x) => x.grupoComplejo)).size === 1
    && delComplejo(t).every((x) => x.ownerId === ids.ana && x.aCargo === 'propietario') && delComplejo(t).map((x) => x.detalle).sort()[0] === 'Servicios de complejo (1 de 3)');
  const filaGrupo = emp.locator('#gastosLista tr:has-text("servicios de complejo")');
  await filaGrupo.waitFor();
  const grupo = (await filaGrupo.innerText()).replace(/\s+/g, ' ');
  ok('el historial los muestra como uno: ' + grupo, (await filaGrupo.count()) === 1 && grupo.includes('Agua – servicios de complejo · 3 propiedades') && grupo.includes('$ 100'));
  await filaGrupo.locator('summary').click();
  ok('con el detalle desplegable', (await filaGrupo.locator('[data-parte]:visible').count()) === 3);
  await emp.selectOption('#gastosPropiedad', { label: 'Complejo Mitre 1' });
  await emp.waitForSelector('#gastosLista tr:has-text("1 de 3 propiedades")');
  await emp.selectOption('#gastosPropiedad', '');
  await emp.waitForSelector('#gastosLista tr:has-text("· 3 propiedades")');
  await filaGrupo.locator('[data-accion="anular-complejo"]').click();
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#toast:has-text("Pago anulado")');
  t = await cuandoSeVea(base, (x) => delComplejo(x).every((y) => y.anulado));
  ok('anular antes de liquidar anula los tres gastos y sus movimientos', delComplejo(t).every((x) => x.anulado?.por === 'empleadoGastos1' && t.movimientos.find((m) => m.id === x.movimientoId)?.anulado));

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
