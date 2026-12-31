// Prueba de punta a punta del cobro con cuenta (Cobranzas → movimiento → Caja y bancos).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { periodoLabel } from '../../src/domain/formato.js';
import { cancelarYDescartar, guardada } from './ventanas.mjs';

// Vite se lanza con Node (sin npx) para que también ande en Windows y vite.kill() lo cierre
const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5182/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const aTexto = (s) => s.split('-').reverse().join('/');
const hoy = new Date();
const HOY = iso(hoy);
const ARRANQUE = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
const ANTES = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 0)); // el día anterior al arranque

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5182', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  // cada prueba arranca con la base de prueba vacía
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoCobro1');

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
  const texto = (pg, sel) => pg.locator(sel).innerText();

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('#inicioTitulo');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoCobro1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  // contratos de mentira, uno por caso
  await admin.evaluate(async (anio) => {
    const m = await import('/src/services/datos.js');
    const ownerId = await m.guardar('personas', null, { nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] });
    const tenantId = await m.guardar('personas', null, { nombre: 'Juan', apellido: 'Prueba', roles: ['Inquilino'] });
    const fijo = { tipo: 'fijo', valor: 50000 };
    const casos = [['Calle Antes 10', 100000], ['Calle Uno 100', 500000], ['Calle Dos 200', 300000], ['Calle Dolar 300', 1200, 'USD'], ['Calle Suelta 400', 80000, 'ARS', ''], ['Calle Reservada 500', 200000],
      ['Calle Fija 600', 100000, 'ARS', ownerId, fijo], ['Calle Fija 700', 100000, 'ARS', ownerId, fijo], ['Calle Doce 800', 130000], ['Calle Doce 900', 130000]];
    let n = 1;
    for (const [direccion, alquiler, moneda = 'ARS', dueno = ownerId, honorarios = { tipo: 'porcentaje', valor: 5 }] of casos) {
      const propertyId = await m.guardar('propiedades', null, { direccion, localidad: 'Moreno', tipo: 'Casa', ownerId: dueno, estado: 'Disponible' });
      await m.guardar('contratos', null, { numero: String(n++), propertyId, ownerId: dueno, tenantId, estado: 'Activo', moneda, alquilerActual: alquiler,
        inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`, proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28,
        honorarios });
    }
  }, hoy.getFullYear());

  const base = (pg) => pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });
  const pagoDe = async (direccion) => {
    const d = await base(admin);
    const pr = d.propiedades.find((x) => x.direccion === direccion);
    const c = d.contratos.find((x) => x.propertyId === pr.id);
    return { contrato: c, pago: d.pagos.find((x) => x.contractId === c.id), movs: d.movimientos.filter((x) => x.contractId === c.id) };
  };
  const fila = (pg, direccion) => pg.locator(`#view tr:has-text("${direccion}")`);
  const abrirCobro = async (pg, direccion) => {
    await ir(pg, '#/cobranzas');
    await fila(pg, direccion).locator('[data-accion="cobrar"]').click();
    await pg.waitForSelector('#coOk');
  };
  const confirmarCobro = async (pg) => {
    await pg.click('#coOk');
    await pg.waitForSelector('#modalOverlay.show .receipt-box');
    await pg.click('#modalOverlay.show [data-cerrar]');
  };
  const opciones = async (pg) => (await pg.locator('#coCuenta option').allInnerTexts()).filter((t) => !t.startsWith('Elegí'));
  const entrarCuenta = async (pg, nombre) => {
    await ir(pg, '#/caja');
    await pg.click(`#view tr:has-text("${nombre}")`);
    await pg.waitForSelector('#cajaSaldo');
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
  const pasarAReservada = async (direccion) => {
    const d = await base(admin);
    const reservada = d.cuentas.find((x) => x.nombre === 'Caja reservada').id;
    const { pago, movs } = await pagoDe(direccion);
    const m = movs.find((x) => !x.anulado);
    await forzar('movimientos/' + m.id, { cuentaId: reservada, soloAdmin: true });
    await forzar('pagos/' + pago.id, { cobros: pago.cobros.map((x) => (x.movimientoId === m.id ? { ...x, cuentaId: reservada } : x)) });
    await admin.waitForTimeout(500);
  };

  // ---------- sin fecha de arranque: como hoy ----------
  await abrirCobro(admin, 'Calle Antes 10');
  ok('sin fecha de arranque el cobro no pide cuenta', !(await admin.locator('#coCuenta').isVisible()));
  await confirmarCobro(admin);
  const sin = await pagoDe('Calle Antes 10');
  ok('sin fecha de arranque: pago sin cuenta y sin movimiento', sin.pago.estado === 'Pagado' && !sin.pago.cobros[0].cuentaId && !sin.pago.cobros[0].movimientoId && sin.movs.length === 0);

  // ---------- cuentas y fecha de arranque ----------
  await admin.evaluate(async (arranque) => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    let orden = 1;
    for (const [nombre, tipo, soloAdmin] of [['Banco A', 'banco', false], ['Billetera A', 'billetera', false], ['Caja chica de prueba', 'efectivo', false], ['Caja reservada', 'efectivo', true]]) {
      await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre, tipo, moneda: 'ARS', soloAdmin, activa: true }), orden: orden++ });
    }
    await m.guardarFechaArranque(arranque);
  }, ARRANQUE);

  // ---------- cobro por transferencia ----------
  await abrirCobro(admin, 'Calle Uno 100');
  await admin.waitForSelector('#coCuenta');
  await admin.fill('#coFecha', aTexto(ANTES));
  ok('con fecha de pago anterior al arranque no pide cuenta', !(await admin.locator('#coCuenta').isVisible()));
  await admin.fill('#coFecha', aTexto(HOY));
  ok('desde la fecha de arranque pide la cuenta', await admin.locator('#coCuenta').isVisible());
  ok('efectivo ofrece las cajas, nunca la solo del administrador: ' + (await opciones(admin)).join(', '), (await opciones(admin)).join() === 'Caja chica de prueba');
  await admin.selectOption('#coMedio', 'Transferencia');
  await admin.fill('#coOperacion', 'OP' + Date.now());
  ok('transferencia ofrece bancos y billeteras: ' + (await opciones(admin)).join(', '), (await opciones(admin)).join() === 'Banco A,Billetera A');
  await admin.click('#coOk');
  await admin.waitForSelector('#toast:has-text("Elegí la cuenta")');
  ok('sin elegir la cuenta no cobra', (await pagoDe('Calle Uno 100')).pago === undefined);
  await admin.selectOption('#coCuenta', { label: 'Banco A' });
  await admin.screenshot({ path: SHOTS + '/cobro-cuenta.png' });
  await confirmarCobro(admin);
  let uno = await pagoDe('Calle Uno 100');
  const mov1 = uno.movs[0];
  ok('el cobro guarda la cuenta y el movimiento', uno.movs.length === 1 && uno.pago.cobros[0].movimientoId === mov1.id && uno.pago.cobros[0].cuentaId === mov1.cuentaId && mov1.origen.id === uno.pago.id);
  ok('reparto: propietario 475.000 y honorarios 25.000', JSON.stringify(mov1.reparto.map((r) => r.monto)) === '[475000,25000]' && mov1.reparto[0].titular === 'prop:' + uno.contrato.ownerId);
  await entrarCuenta(admin, 'Banco A');
  await admin.waitForSelector('#cajaTitulares td:has-text("Ana Ejemplo")');
  const tit = await texto(admin, '#cajaTitulares');
  ok('la cuenta muestra saldo y reparto', (await texto(admin, '#cajaSaldo')).includes('$ 500.000') && tit.includes('$ 475.000') && tit.includes('Honorarios') && tit.includes('$ 25.000'));
  const detalle = await texto(admin, '#cajaMovimientos');
  ok('el movimiento dice de qué alquiler es: ' + detalle.replace(/\s+/g, ' '), /Alquiler \S+ \d{4} – Calle Uno 100 – Ana Ejemplo/.test(detalle));
  await admin.screenshot({ path: SHOTS + '/cobro-caja.png', fullPage: true });

  // ---------- revertir a pendiente y restaurar ----------
  await ir(admin, '#/cobranzas');
  await fila(admin, 'Calle Uno 100').locator('[data-accion="deshacer-cobro"]').click();
  await admin.click('#confirmarBtn');
  await fila(admin, 'Calle Uno 100').locator('[data-accion="cobrar"]').waitFor();
  uno = await pagoDe('Calle Uno 100');
  ok('revertir a pendiente anula el movimiento, sin borrarlo', uno.pago.estado === 'Pendiente' && uno.movs.length === 1 && uno.movs[0].anulado.motivo === 'Cobro revertido a pendiente');
  await admin.click('#toastUndo');
  await admin.waitForSelector('#toast:has-text("Cobro restaurado")');
  uno = await pagoDe('Calle Uno 100');
  const vigente = uno.movs.filter((m) => !m.anulado);
  ok('restaurar crea un movimiento nuevo enlazado al cobro', uno.pago.estado === 'Pagado' && uno.movs.length === 2 && vigente.length === 1 && vigente[0].id !== mov1.id && uno.pago.cobros[0].movimientoId === vigente[0].id);
  await entrarCuenta(admin, 'Banco A');
  ok('restaurado, el saldo vuelve a estar', (await texto(admin, '#cajaSaldo')).includes('$ 500.000'));
  await ir(admin, '#/cobranzas');
  await fila(admin, 'Calle Uno 100').locator('[data-accion="deshacer-cobro"]').click();
  await admin.click('#confirmarBtn');
  await fila(admin, 'Calle Uno 100').locator('[data-accion="cobrar"]').waitFor();
  await entrarCuenta(admin, 'Banco A');
  ok('deshacer el cobro: el saldo vuelve a cero', (await texto(admin, '#cajaSaldo')).includes('$ 0') && (await texto(admin, '#cajaMovimientos')).includes('anulado'));

  // ---------- pago a cuenta y "Deshacer" del aviso ----------
  await abrirCobro(admin, 'Calle Uno 100');
  await admin.fill('#coMonto', '200000');
  await admin.selectOption('#coMedio', 'Transferencia');
  await admin.fill('#coOperacion', 'OP' + Date.now());
  await admin.selectOption('#coCuenta', { label: 'Billetera A' });
  await confirmarCobro(admin);
  await admin.click('#toastUndo');
  await admin.waitForSelector('#toast:has-text("Cobro deshecho")');
  uno = await pagoDe('Calle Uno 100');
  ok('"Deshacer" del aviso vuelve el pago y anula su movimiento', uno.pago.estado === 'Pendiente' && uno.pago.cobros.length === 0 && uno.movs.length === 3 && uno.movs.every((m) => m.anulado));

  // ---------- unos centavos de más: lo pagado sigue siendo la suma de los cobros ----------
  await abrirCobro(admin, 'Calle Uno 100');
  await admin.fill('#coMonto', '500000.4');
  await admin.selectOption('#coMedio', 'Transferencia');
  await admin.fill('#coOperacion', 'OP' + Date.now());
  await admin.selectOption('#coCuenta', { label: 'Billetera A' });
  await confirmarCobro(admin);
  uno = await pagoDe('Calle Uno 100');
  ok('cobrando centavos de más, lo pagado es exactamente lo cobrado', uno.pago.estado === 'Pagado' && uno.pago.pagado === 500000.4);
  await admin.click('#toastUndo');
  await admin.waitForSelector('#toast:has-text("Cobro deshecho")');

  // ---------- sin cuenta posible / sin propietario ----------
  await abrirCobro(admin, 'Calle Dolar 300');
  ok('sin cuentas en dólares lo avisa en la ventana', (await texto(admin, '#coCuentaNota')).includes('No hay ninguna cuenta'));
  await admin.click('#coOk');
  await admin.waitForSelector('#toast:has-text("No hay ninguna cuenta")');
  ok('sin cuenta posible no deja cobrar', (await pagoDe('Calle Dolar 300')).pago === undefined);
  await admin.click('#modalOverlay.show [data-cerrar]');
  await abrirCobro(admin, 'Calle Suelta 400');
  ok('avisa que el contrato no tiene propietario', (await texto(admin, '#coSinDueno')).includes('Sin asignar'));
  await admin.selectOption('#coMedio', 'Transferencia');
  await admin.fill('#coOperacion', 'OP' + Date.now());
  await admin.selectOption('#coCuenta', { label: 'Banco A' });
  await confirmarCobro(admin);
  const suelta = await pagoDe('Calle Suelta 400');
  const reparto = suelta.movs[0].reparto;
  ok('sin propietario todo queda sin asignar', reparto.length === 1 && reparto[0].titular === 'sinAsignar' && reparto[0].monto === 80000);

  await abrirCobro(admin, 'Calle Reservada 500');
  await admin.selectOption('#coCuenta', { label: 'Caja chica de prueba' });
  await confirmarCobro(admin);
  await pasarAReservada('Calle Reservada 500');

  // ---------- honorarios fijos: cada cobro completa lo que falta ----------
  const cobrarParte = async (direccion, monto, cuenta) => {
    await abrirCobro(admin, direccion);
    await admin.fill('#coMonto', monto);
    await admin.selectOption('#coMedio', cuenta === 'Banco A' ? 'Transferencia' : 'Efectivo');
    if (cuenta === 'Banco A') await admin.fill('#coOperacion', 'OP' + Date.now());
    await admin.selectOption('#coCuenta', { label: cuenta });
    await confirmarCobro(admin);
  };
  const honorariosDe = async (direccion) => {
    const { pago, movs } = await pagoDe(direccion);
    return pago.cobros.map((x) => movs.find((m) => m.id === x.movimientoId).reparto.find((r) => r.titular === 'honorarios')?.monto || 0).join();
  };
  await cobrarParte('Calle Fija 600', '30000', 'Banco A');
  await cobrarParte('Calle Fija 600', '40000', 'Banco A');
  ok('fijo 50.000 con pagos de 30.000 y 40.000: honorarios ' + (await honorariosDe('Calle Fija 600')), (await honorariosDe('Calle Fija 600')) === '30000,20000');
  await admin.click('#toastUndo');
  await admin.waitForSelector('#toast:has-text("Cobro deshecho")');
  await cobrarParte('Calle Fija 600', '40000', 'Banco A');
  ok('deshecho el segundo cobro, el siguiente vuelve a completar lo que falta', (await honorariosDe('Calle Fija 600')) === '30000,20000');
  await cobrarParte('Calle Fija 700', '30000', 'Caja chica de prueba');
  await pasarAReservada('Calle Fija 700');

  // ---------- empleado ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('#inicioTitulo:has-text("Laura")');
  await abrirCobro(emp, 'Calle Dos 200');
  await emp.waitForSelector('#coCuenta');
  ok('el empleado en efectivo solo ve su caja, ya elegida: ' + (await opciones(emp)).join(', '), (await opciones(emp)).join() === 'Caja chica de prueba' && (await emp.inputValue('#coCuenta')) !== '');
  await confirmarCobro(emp);
  await entrarCuenta(emp, 'Caja chica de prueba');
  await emp.waitForSelector('#cajaTitulares td:has-text("Ana Ejemplo")');
  const titEmp = await texto(emp, '#cajaTitulares');
  ok('el empleado cobra en efectivo y ve el saldo del propietario, sin Honorarios', (await texto(emp, '#cajaSaldo')).includes('$ 300.000') && titEmp.includes('$ 285.000') && !titEmp.includes('Honorarios'));
  await emp.screenshot({ path: SHOTS + '/cobro-empleado.png', fullPage: true });
  await ir(emp, '#/cobranzas');
  await fila(emp, 'Calle Reservada 500').locator('[data-accion="deshacer-cobro"]').click();
  await emp.waitForSelector('#dcMotivo:has-text("administrador")');
  await emp.click('#modalOverlay.show [data-cerrar]');
  ok('el empleado no deshace un cobro de la cuenta reservada', (await pagoDe('Calle Reservada 500')).pago.estado === 'Pagado');
  await abrirCobro(emp, 'Calle Fija 700');
  await emp.click('#coOk');
  await emp.waitForSelector('#toast:has-text("lo tiene que cobrar el administrador")');
  const frenado = await pagoDe('Calle Fija 700');
  ok('honorarios fijos con un cobro previo en la cuenta reservada: el resto lo cobra el administrador', frenado.pago.cobros.length === 1 && frenado.movs.length === 1);
  await emp.click('#modalOverlay.show [data-cerrar]');
  await ir(emp, '#/cobranzas');
  await fila(emp, 'Calle Dos 200').locator('[data-accion="deshacer-cobro"]').click();
  await emp.click('#confirmarBtn');
  await fila(emp, 'Calle Dos 200').locator('[data-accion="cobrar"]').waitFor();
  await entrarCuenta(emp, 'Caja chica de prueba');
  ok('el empleado deshace su cobro y el saldo vuelve', (await texto(emp, '#cajaSaldo')).includes('$ 0'));

  // ---------- con la caja en marcha, un cobro sin cuenta lo carga el administrador ----------
  const antesDe = await cuandoSeVea(() => pagoDe('Calle Dos 200'), (x) => x.pago?.estado === 'Pendiente' && x.pago.cobros.length === 0 && x.movs.length === 1 && x.movs.every((m) => m.anulado));
  await abrirCobro(emp, 'Calle Dos 200');
  await emp.fill('#coFecha', aTexto(ANTES));
  await emp.click('#coOk');
  await emp.waitForSelector('#toast:has-text("Ese cobro lo carga el administrador")');
  let viejo = await pagoDe('Calle Dos 200');
  ok('el empleado no cobra con fecha anterior al arranque, y se lo dice', viejo.pago.cobros.length === 0 && viejo.movs.length === antesDe.movs.length);
  await cancelarYDescartar(emp);
  await abrirCobro(admin, 'Calle Dos 200');
  await admin.fill('#coFecha', aTexto(ANTES));
  await confirmarCobro(admin);
  viejo = await pagoDe('Calle Dos 200');
  ok('el administrador sí lo carga, sin movimiento', viejo.pago.cobros.length === 1 && !viejo.pago.cobros[0].movimientoId && viejo.movs.length === antesDe.movs.length);
  await ir(emp, '#/cobranzas');
  await fila(emp, 'Calle Dos 200').locator('[data-accion="deshacer-cobro"]').click();
  await emp.waitForSelector('#dcMotivo:has-text("lo tiene que deshacer el administrador")');
  await emp.click('#modalOverlay.show [data-cerrar]');
  viejo = await pagoDe('Calle Dos 200');
  ok('el empleado no deshace un cobro sin movimiento con la caja configurada', viejo.pago.cobros.length === 1);
  await ir(admin, '#/cobranzas');
  await fila(admin, 'Calle Dos 200').locator('[data-accion="deshacer-cobro"]').click();
  await admin.waitForSelector('#confirmarBtn');
  const pregSinCuenta = await texto(admin, '#modalOverlay.show');
  const mesActual = periodoLabel(HOY.slice(0, 7)).toLowerCase();
  ok('al administrador se le pide confirmación con inquilino, mes e importe: ' + pregSinCuenta.replace(/\s+/g, ' '),
    pregSinCuenta.includes('Juan Prueba') && pregSinCuenta.toLowerCase().includes(mesActual) && pregSinCuenta.includes('$ 300.000'));
  await admin.click('#modalOverlay.show [data-cerrar]');
  ok('si el administrador cancela, el cobro sin cuenta sigue guardado', (await pagoDe('Calle Dos 200')).pago.cobros.length === 1);
  await fila(admin, 'Calle Dos 200').locator('[data-accion="deshacer-cobro"]').click();
  await admin.waitForSelector('#confirmarBtn');
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#toast:has-text("Cobro revertido a pendiente")');
  const revertido = await cuandoSeVea(() => pagoDe('Calle Dos 200'), (x) => x.pago.cobros.length === 0);
  ok('al confirmar, el administrador revierte el cobro sin cuenta', revertido.pago.cobros.length === 0);

  // ---------- un mes con 12 pagos: revertir y restaurar va en tandas ----------
  for (const [pg, rol, direccion] of [[admin, 'el administrador', 'Calle Doce 800'], [emp, 'el empleado', 'Calle Doce 900']]) {
    for (let i = 0; i < 12; i++) {
      await abrirCobro(pg, direccion);
      await pg.fill('#coMonto', '10000');
      await pg.selectOption('#coMedio', 'Efectivo');
      await pg.selectOption('#coCuenta', { label: 'Caja chica de prueba' });
      await confirmarCobro(pg);
    }
    await abrirCobro(pg, direccion);
    await pg.fill('#coMonto', '1000');
    await pg.click('#coOk');
    await pg.waitForSelector('#toast:has-text("máximo")');
    await cancelarYDescartar(pg);
    const lleno = await cuandoSeVea(() => pagoDe(direccion), (x) => x.pago?.cobros.length === 12);
    ok(`${rol}: el pago número 13 del mes se frena con un aviso`, lleno.pago.cobros.length === 12);
    await ir(pg, '#/cobranzas');
    await fila(pg, direccion).locator('[data-accion="deshacer-cobro"]').click();
    await pg.check('#dcTodos');
    await pg.click('#confirmarBtn');
    await pg.waitForSelector('#toast:has-text("Cobro revertido a pendiente")');
    let doce = await cuandoSeVea(() => pagoDe(direccion), (x) => x.pago.cobros.length === 0 && x.movs.length === 12 && x.movs.every((m) => m.anulado));
    ok(`${rol}: revierte los 12 pagos y anula sus 12 movimientos`, doce.pago.estado === 'Pendiente' && doce.pago.cobros.length === 0 && doce.movs.length === 12 && doce.movs.every((m) => m.anulado));
    await pg.click('#toastUndo');
    await pg.waitForSelector('#toast:has-text("Cobro restaurado")');
    doce = await cuandoSeVea(() => pagoDe(direccion), (x) => x.pago.cobros.length === 12 && x.movs.filter((m) => !m.anulado).length === 12);
    const vivos = doce.movs.filter((m) => !m.anulado);
    ok(`${rol}: restaura los 12 pagos con movimientos nuevos`, doce.pago.estado === 'Parcial' && doce.pago.pagado === 120000 && doce.pago.cobros.length === 12 && vivos.length === 12 && doce.pago.cobros.every((x) => vivos.some((m) => m.id === x.movimientoId)));
  }

  // ---------- propietario y honorarios: los cambia solo el administrador ----------
  const dos = (await pagoDe('Calle Dos 200')).contrato;
  const otroDueno = await admin.evaluate(async ({ propertyId }) => {
    const m = await import('/src/services/datos.js');
    const id = await m.guardar('personas', null, { nombre: 'Beto', apellido: 'Cambio', roles: ['Propietario'] });
    await m.actualizar('propiedades', propertyId, { ownerId: id });
    return id;
  }, dos);
  // el formulario se arma con lo que el empleado ya tiene: se espera a que le llegue el propietario nuevo
  await cuandoSeVea(() => emp.evaluate(async (id) => { const m = await import('/src/services/datos.js'); return m.datos().propiedades.find((x) => x.id === id)?.ownerId; }, dos.propertyId), (x) => x === otroDueno);
  await ir(emp, `#/propiedades/${dos.propertyId}?tab=contrato`);
  await emp.click('[data-accion="editar-contrato"]');
  ok('el empleado ve propietario y honorarios bloqueados, y por qué', await emp.locator('#ctHonValor').isDisabled() && await emp.locator('#ctHonTipo').isDisabled()
    && (await texto(emp, '#ctOwnerNota')).includes('lo actualiza el administrador') && (await emp.inputValue('#ctOwner')).includes('Ejemplo'));
  await emp.fill('#ctObs', 'editado por Laura');
  await emp.click('#ctGuardar');
  await emp.waitForSelector('#toast:has-text("Contrato actualizado")');
  const editado = await cuandoSeVea(async () => (await pagoDe('Calle Dos 200')).contrato, (c) => c.obs === 'editado por Laura');
  ok('el empleado edita el resto del contrato sin tocar propietario ni honorarios', editado.obs === 'editado por Laura' && editado.ownerId === dos.ownerId && editado.ownerId !== otroDueno && JSON.stringify(editado.honorarios) === JSON.stringify(dos.honorarios));
  await emp.click('[data-accion="editar-propiedad"]');
  ok('el propietario de la propiedad también está bloqueado', await emp.locator('#prOwnerBuscar').isDisabled() && await emp.locator('#prNuevoOwner').isDisabled());
  await emp.fill('#prObs', 'llaves en la oficina');
  await emp.click('#prGuardar');
  await emp.waitForSelector('#toast:has-text("Propiedad actualizada")');
  const prop = await cuandoSeVea(async () => (await base(admin)).propiedades.find((x) => x.id === dos.propertyId), (x) => x.obs === 'llaves en la oficina');
  ok('el empleado edita la propiedad y el propietario queda igual', prop.obs === 'llaves en la oficina' && prop.ownerId === otroDueno);

  // ---------- moneda de un contrato con historia (también para el empleado) ----------
  const contratoConCobros = (await pagoDe('Calle Doce 900')).contrato;
  await ir(emp, `#/propiedades/${contratoConCobros.propertyId}?tab=contrato`);
  await emp.click('[data-accion="editar-contrato"]');
  await emp.selectOption('#ctMoneda', 'USD');
  await emp.click('#ctGuardar');
  await emp.waitForSelector('#toast:has-text("No se puede cambiar la moneda")');
  const avisoMoneda = await texto(emp, '#toast');
  ok('empleado no puede cambiar moneda de un contrato con cobros: ' + avisoMoneda,
    avisoMoneda.includes('cobros') && avisoMoneda.includes('deshacé') && avisoMoneda.includes('finalizalo')
    && (await pagoDe('Calle Doce 900')).contrato.moneda === 'ARS');
  await cancelarYDescartar(emp);
  // Calle Dos 200 tuvo un cobro que se deshizo: lo deshecho no bloquea corregir la moneda y luego se cobra en la moneda nueva
  await ir(emp, `#/propiedades/${dos.propertyId}?tab=contrato`);
  await emp.click('[data-accion="editar-contrato"]');
  await emp.selectOption('#ctMoneda', 'USD');
  await emp.fill('#ctAlquiler', '300');
  await emp.click('#ctGuardar');
  await emp.waitForSelector('#toast:has-text("Contrato actualizado")');
  const dosUsd = await cuandoSeVea(async () => (await pagoDe('Calle Dos 200')).contrato, (c) => c.moneda === 'USD' && c.alquilerActual === 300);
  ok('empleado puede cambiar moneda cuando el cobro fue deshecho', dosUsd.moneda === 'USD' && dosUsd.alquilerActual === 300);
  await admin.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    const caja = await import('/src/domain/caja.js');
    await m.guardar('cuentas', null, { ...caja.armarCuenta({ nombre: 'Caja dólares', tipo: 'efectivo', moneda: 'USD', soloAdmin: false, activa: true }), orden: 9 });
  });
  await cuandoSeVea(() => emp.evaluate(async () => (await import('/src/services/datos.js')).datos().cuentas.some((c) => c.nombre === 'Caja dólares')), Boolean);
  await ir(emp, '#/cobranzas');
  const filaDosUsd = await cuandoSeVea(() => fila(emp, 'Calle Dos 200').innerText(), (t) => t.includes('US$ 300'));
  ok('tras deshacer y pasar a USD, el mismo mes figura en US$ 300 en Cobranzas', filaDosUsd.includes('US$ 300'));
  await abrirCobro(emp, 'Calle Dos 200');
  await emp.selectOption('#coMedio', 'Efectivo');
  await emp.selectOption('#coCuenta', { label: 'Caja dólares' });
  await confirmarCobro(emp);
  const cobradoUsd = await cuandoSeVea(() => pagoDe('Calle Dos 200'), (x) => x.pago?.moneda === 'USD' && x.pago?.estado === 'Pagado');
  ok('ese mismo mes se puede cobrar en dólares tras corregir el contrato', cobradoUsd.pago.moneda === 'USD' && cobradoUsd.pago.pagado === 300 && cobradoUsd.pago.importe === 300);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
