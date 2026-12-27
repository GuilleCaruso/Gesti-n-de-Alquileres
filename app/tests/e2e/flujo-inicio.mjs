// Prueba de punta a punta de la nuevo Inicio (administrador y empleado).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador, esTipografiaBloqueada } from './navegador.mjs';
import { ZONA } from './zona.mjs';
import { cambiarTema } from './menu.mjs';
import { guardada } from './ventanas.mjs';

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
const hoy = new Date();
const PERIODO = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}`;
const ARRANQUE = `${PERIODO}-01`;

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5191', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoInicio1');

  const b = await abrirNavegador();
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { window.print = () => {}; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => { if (m.type() === 'error' && !esTipografiaBloqueada(m)) errores.push(m.text()); });
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    return pg;
  };
  const ir = async (pg, ruta) => { await guardada(pg); await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const texto = async (pg, sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');
  const movimientos = (pg) => pg.evaluate(async () => { const m = await import('/src/services/datos.js'); const d = m.datos(); return { de: d.movimientosDe, n: d.movimientos ? d.movimientos.length : null }; });

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoInicio1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // ---------- datos de mentira ----------
  const ids = await admin.evaluate(async ({ hoyIso, anterior, actual, hace, deudaDesde }) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    const arr = await import('/src/domain/arreglos.js');
    const sumarDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, dni: '', roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.juan = await persona('Juan', 'Perez', 'Inquilino');
    ids.laura = await persona('Laura', 'Gomez', 'Inquilino');
    const prop = async (direccion) => ({ id: await m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: ids.ana }), direccion, ownerId: ids.ana });
    const casaA = await prop('Casa A 100'); const casaB = await prop('Casa B 200');
    const contrato = (numero, propiedad, tenantId, extra) => m.guardar('contratos', null, { numero, propertyId: propiedad.id, ownerId: ids.ana, tenantId, estado: 'Activo', moneda: 'ARS', alquilerActual: 400000, inicio: sumarDias(hoyIso, -400),
      fin: sumarDias(hoyIso, 700), proxAct: sumarDias(hoyIso, 600), frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 }, ...extra });
    ids.c1 = await contrato('101', casaA, ids.juan, { deudaDesde });
    ids.c2 = await contrato('4587', casaB, ids.laura, { fin: sumarDias(hoyIso, 12) });
    // un cobro del mes anterior (antes del arranque): alimenta el gráfico
    await m.guardar('pagos', `${ids.c2}_${anterior.slice(0, 7)}`, { contractId: ids.c2, periodo: anterior.slice(0, 7), moneda: 'ARS', importe: 400000, expensas: 0, servicios: 0, pagado: 400000, estado: 'Pagado', fechaPago: anterior, medio: 'Efectivo', vencimiento: anterior.slice(0, 7) + '-28', cobros: [{ monto: 400000, fecha: anterior, medio: 'Efectivo' }] });
    await m.guardarFechaArranque(actual);
    const cuenta = (nombre, tipo, moneda, orden) => m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda, soloAdmin: false, activa: true }), orden });
    ids.banco = await cuenta('Banco Uno', 'banco', 'ARS', 1);
    ids.chica = await cuenta('Caja chica', 'efectivo', 'ARS', 2);
    ids.billetera = await cuenta('Billetera Uno', 'billetera', 'ARS', 3);
    ids.dolares = await cuenta('Dólares', 'banco', 'USD', 4);
    const mov = (cuentaId, moneda, tipo, monto, reparto, origen) => m.crearMovimiento({ cuentaId, moneda, tipo, monto, fecha: actual, soloAdmin: false, reparto, origen });
    const ana = 'prop:' + ids.ana;
    await mov(ids.banco, 'ARS', 'ingreso', 100000, [{ titular: 'sinAsignar', monto: 100000 }], { tipo: 'saldoInicial', id: ids.banco, detalle: 'Saldo inicial' });
    await mov(ids.banco, 'ARS', 'ingreso', 400000, [{ titular: ana, monto: 380000 }, { titular: 'honorarios', monto: 20000 }], { tipo: 'cobro', id: 'c1', detalle: 'Alquiler – Casa B 200' });
    await mov(ids.chica, 'ARS', 'ingreso', 50000, [{ titular: ana, monto: 50000 }], { tipo: 'cobro', id: 'c2', detalle: 'Alquiler' });
    await mov(ids.billetera, 'ARS', 'ingreso', 20000, [{ titular: 'sinAsignar', monto: 20000 }], { tipo: 'saldoInicial', id: ids.billetera, detalle: 'Saldo inicial' });
    await mov(ids.dolares, 'USD', 'ingreso', 700, [{ titular: ana, monto: 700 }], { tipo: 'cobro', id: 'c3', detalle: 'Alquiler en dólares' });
    const adminU = { uid: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', rol: 'admin', activo: true };
    const armar = (propiedad, descripcion, extra = {}) => arr.armarArreglo({ propiedad, contratos: [], descripcion, especialista: '', urgente: false, fechaAviso: hace, costo: 0, moneda: 'ARS', pagaQuien: 'propietario', etapa: 'Pendiente', obs: '', usuario: adminU, hoy: hoyIso, ...extra });
    await m.guardar('arreglos', null, armar(casaA, 'Persiana trabada'));
    await m.guardar('arreglos', null, armar(casaB, 'Olor a gas', { urgente: true, fechaAviso: hoyIso }));
    return ids;
  }, (() => {
    const iso = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
    const prev = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 15);
    const hace = new Date(hoy); hace.setDate(hace.getDate() - 6);
    const dm = new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1);
    return { hoyIso: iso(hoy), anterior: iso(prev), actual: ARRANQUE, hace: iso(hace), deudaDesde: iso(dm).slice(0, 7) };
  })());
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('#inicioCajaTotal');

  // ---------- administrador ----------
  const casa = admin.locator('.ini-head .casa');
  ok('la casa de fondo se ve en la computadora', await casa.isVisible());
  ok('el saludo y el mes', (await texto(admin, '.ini-head')).includes('Hola, guillermo') || (await texto(admin, '.ini-head')).includes('Hola,'));
  const tiles = await texto(admin, '.stat-grid');
  ok('las 4 tarjetas de siempre: ' + tiles, ['Alquileres cobrados este mes', 'Inquilinos con deuda', 'Falta cobrar este mes', 'Aumentos pendientes'].every((t) => tiles.includes(t)) && tiles.includes('por cobrar'));
  const atencion = await texto(admin, '#inicioAtencion');
  ok('atención inmediata: el deudor, el arreglo urgente y el contrato por terminar: ' + atencion, /Juan Perez/.test(atencion) && /Debe [23] meses · \$/.test(atencion) && atencion.includes('Olor a gas') && atencion.includes('Contrato N° 4587') && atencion.includes('En 12 días'));
  const filasAtencion = await admin.locator('#inicioAtencion .ini-fila').count();
  ok('máximo 5 filas', filasAtencion >= 3 && filasAtencion <= 5);
  ok('lo más atrasado va primero', (await admin.locator('#inicioAtencion .ini-fila').first().innerText()).includes('Juan Perez'));
  await admin.locator('#inicioAtencion .ini-fila:has-text("Juan Perez")').click();
  await admin.waitForSelector('#filtroDeudores');
  ok('el deudor lleva a Deudores filtrado por su contrato', (await admin.inputValue('#filtroDeudores')) === '101' && (await admin.locator('#view tbody tr').count()) === 1 && (await texto(admin, '#view tbody')).includes('Casa A 100'));
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#inicioAtencion .ini-fila');
  await admin.locator('#inicioAtencion .ini-fila:has-text("Contrato N° 4587")').click();
  await admin.waitForSelector('#filtroContratos');
  ok('el contrato lleva a Contratos filtrado por su N°', (await admin.inputValue('#filtroContratos')) === '4587' && (await texto(admin, '#view tbody')).includes('Casa B 200') && (await admin.locator('#view tbody tr').count()) === 1);
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#inicioArreglos .ini-arreglo');
  ok('la tarjeta de Arreglos: urgente primero, con etapa y días', (await admin.locator('#inicioArreglos .ini-arreglo').first().innerText()).includes('Olor a gas') && (await texto(admin, '#inicioArreglos')).includes('1 urgente'));
  const grafico = await admin.locator('#inicioGrafico .ini-barra').evaluateAll((els) => els.map((e) => e.getAttribute('title')));
  ok('el gráfico tiene 6 meses, solo el anterior tiene lo cobrado: ' + grafico.join(' | '), grafico.length === 6 && grafico[4].includes('$ 400.000') && grafico.filter((t) => !t.includes('$ 0')).length === 1);
  ok('el mes actual dice "hasta hoy"', (await texto(admin, '#inicioGrafico')).includes('hasta hoy') && (await texto(admin, '#inicioGrafico .ini-meses')).includes('(hoy)'));
  ok('accesos rápidos del administrador', (await admin.locator('.ini-rapido').allInnerTexts()).join() === 'Cobranzas,Gastos,Arreglos,Contratos');

  // ---------- caja y bancos ----------
  const totalInicio = () => texto(admin, '#inicioCajaTotal');
  ok('Todas: el total en pesos y dólares por separado: ' + await totalInicio(), (await totalInicio()) === '$ 570.000 + US$ 700');
  ok('lista las cuentas con su saldo', (await texto(admin, '#inicioCaja')).includes('Banco Uno $ 500.000') && (await texto(admin, '#inicioCaja')).includes('Dólares US$ 700'));
  ok('por pagar a propietarios y honorarios del mes', (await texto(admin, '#inicioPorPagar')) === '$ 430.000 + US$ 700' && (await texto(admin, '#inicioHonorarios')) === '$ 20.000');
  await ir(admin, '#/caja');
  await admin.waitForSelector('#cajaTotal');
  const totalCaja = await texto(admin, '#cajaTotal .stat-value');
  ok('el total de Todas coincide con Caja y bancos: ' + totalCaja, totalCaja === '$ 570.000 + US$ 700');
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#inicioCajaSel');
  await admin.selectOption('#inicioCajaSel', 'efectivo');
  ok('Efectivo: solo la caja chica', (await totalInicio()) === '$ 50.000' && (await admin.locator('#inicioCaja .ini-cuentas .ini-linea').count()) === 1);
  await admin.selectOption('#inicioCajaSel', 'bancos');
  ok('Bancos y billeteras: banco, billetera y dólares, sin sumar monedas: ' + await totalInicio(), (await totalInicio()) === '$ 520.000 + US$ 700' && (await admin.locator('#inicioCaja .ini-cuentas .ini-linea').count()) === 3);
  await admin.selectOption('#inicioCajaSel', { label: 'Banco Uno' });
  ok('una cuenta: su saldo', (await totalInicio()) === '$ 500.000');
  await admin.reload();
  await admin.waitForSelector('#inicioCajaSel');
  ok('la selección se recuerda al recargar', (await admin.inputValue('#inicioCajaSel')) === 'cuenta:' + ids.banco && (await totalInicio()) === '$ 500.000');
  await admin.locator('#inicioCaja .ini-link[data-nav^="/caja/"]').click();
  await admin.waitForSelector('#cajaSaldo');
  ok('"Ver en Caja y bancos" abre la cuenta elegida y el saldo coincide', (await texto(admin, '#cajaSaldo .stat-value')) === '$ 500.000' && (await admin.evaluate(() => location.hash)) === '#/caja/' + ids.banco);
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#inicioCajaSel');
  await admin.selectOption('#inicioCajaSel', 'todas');
  ok('"Resumen del mes" lleva a Caja y bancos', await admin.locator('#inicioCaja [data-nav="/caja"]').count() === 2);
  await admin.screenshot({ path: SHOTS + '/inicio-admin-claro.png', fullPage: true });
  // los movimientos se leen una vez y se conservan mientras dure la sesión
  await ir(admin, '#/cobranzas');
  ok('el administrador conserva los movimientos al salir de Inicio', (await movimientos(admin)).de === 'caja' && (await movimientos(admin)).n > 0);
  // un administrador sin cuentas elegidas de un tipo ve "Sin cuentas"
  await admin.evaluate(() => localStorage.setItem('caruso.cajaInicio', 'cuenta:borrada'));
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#inicioCajaSel');
  ok('una cuenta que ya no existe vuelve a Todas', (await admin.inputValue('#inicioCajaSel')) === 'todas');
  await cambiarTema(admin);
  await admin.screenshot({ path: SHOTS + '/inicio-admin-oscuro.png', fullPage: true });
  await cambiarTema(admin);
  await admin.setViewportSize({ width: 390, height: 800 });
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#inicioCajaSel');
  ok('en el celular la casa se oculta y no hay scroll de costado', !(await casa.isVisible()) && (await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)));
  await admin.screenshot({ path: SHOTS + '/inicio-admin-celular.png', fullPage: true });

  // ---------- empleado ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');
  await emp.waitForSelector('#inicioArreglos .ini-arreglo');
  const todo = await texto(emp, '.content');
  ok('el empleado no ve ningún monto: ' + todo.slice(0, 300), !todo.includes('$') && !todo.includes('US$'));
  ok('ni la caja, ni el gráfico, ni el aviso de copia', (await emp.locator('#inicioCaja, #inicioGrafico, #inicioPorPagar').count()) === 0 && !todo.includes('copia de seguridad') && !todo.includes('Caja sin configurar'));
  const tilesEmp = await texto(emp, '.stat-grid');
  ok('la tercera tarjeta es "Arreglos abiertos": ' + tilesEmp, tilesEmp.includes('Arreglos abiertos') && tilesEmp.includes('2') && tilesEmp.includes('1 urgente') && !tilesEmp.includes('Falta cobrar'));
  ok('la tarjeta de Arreglos va primero', await emp.evaluate(() => document.querySelector('.ini-grid').firstElementChild.id === 'inicioArreglos'));
  const deudores = await texto(emp, '#inicioDeudores');
  ok('inquilinos con deuda: meses, sin plata: ' + deudores, /Juan Perez/.test(deudores) && /Debe [23] meses/.test(deudores) && !deudores.includes('$'));
  const terminar = await texto(emp, '#inicioPorTerminar');
  ok('contratos por terminar: fin de contrato, no día de pago: ' + terminar, terminar.includes('N° 4587 · Casa B 200') && terminar.includes('Termina el') && terminar.includes('En 12 días'));
  ok('accesos rápidos del empleado', (await emp.locator('.ini-rapido').allInnerTexts()).join() === 'Cobranzas,Gastos,Arreglos,Propietarios');
  ok('el empleado no lee los movimientos en Inicio', (await movimientos(emp)).n === null);
  await ir(emp, '#/caja');
  await emp.waitForSelector('#view table');
  await ir(emp, '#/inicio');
  await emp.waitForSelector('#inicioArreglos .ini-arreglo');
  ok('ni al volver de Caja y bancos', (await movimientos(emp)).n === null);
  await emp.screenshot({ path: SHOTS + '/inicio-empleado-claro.png', fullPage: true });
  await cambiarTema(emp);
  await emp.screenshot({ path: SHOTS + '/inicio-empleado-oscuro.png', fullPage: true });
  await emp.setViewportSize({ width: 390, height: 800 });
  await ir(emp, '#/inicio');
  await emp.waitForSelector('#inicioArreglos .ini-arreglo');
  ok('el empleado en el celular: sin scroll de costado', await emp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await emp.screenshot({ path: SHOTS + '/inicio-empleado-celular.png', fullPage: true });

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
