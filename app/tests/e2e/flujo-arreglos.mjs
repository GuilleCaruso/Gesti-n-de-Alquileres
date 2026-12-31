// Prueba de punta a punta de la Etapa 6: arreglos.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { cancelarYDescartar, cerrarVentana, guardada } from './ventanas.mjs';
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
  const reentrar = async (pg) => {
    await ir(pg, '#/inicio');
    await pg.reload();
    await pg.waitForSelector('#inicioTitulo');
  };

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('#inicioTitulo');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empleadoArreglos1'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');

  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });
  const cerrar = () => cerrarVentana(admin);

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
  // las dos ventanas: marcar arreglado (desde Pendientes o En curso) y registrar el pago (desde A pagar)
  const marcar = async (pg, que, { costo, especialista } = {}) => {
    await fila(pg, que).locator('[data-accion="arreglo-listo"]').click();
    if (costo) await pg.fill('#arCosto', costo);
    if (especialista) await pg.fill('#arEspecialista', especialista);
    await pg.click('#arListo');
    await pg.waitForSelector('#toast:has-text("Arreglo terminado")');
    await fila(pg, que).waitFor({ state: 'detached' });
  };
  const abrirPago = async (pg, que) => {
    await ir(pg, '#/arreglos?t=apagar');
    await fila(pg, que).locator('[data-accion="pagar-arreglo"]').click();
    await pg.waitForSelector('#arPagar');
  };
  const pagarDesde = async (pg, cuenta) => {
    await pg.selectOption('#arCuenta', { label: cuenta });
    await pg.click('#arPagar');
    await pg.waitForSelector('#toast:has-text("Pago registrado")');
  };
  const anularPago = async (pg, que) => {
    await ir(pg, '#/arreglos?t=arreglados');
    await fila(pg, que).locator('[data-accion="anular-pago-arreglo"]').click();
    await pg.waitForSelector('#confirmarBtn');
  };
  const arreglo = async (que) => (await base()).arreglos.find((a) => a.descripcion === que);

  // ---------- alta y etapas (el empleado) ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('#inicioTitulo:has-text("Laura")');
  await irPorMenu(emp, '/arreglos');
  await emp.waitForSelector('#view .empty-state-title:has-text("No hay arreglos pendientes")');
  await emp.click('[data-accion="nuevo-arreglo"]');
  await emp.fill('#arPropiedadBuscar', 'PASAJE TRES,300');
  ok('el buscador de propiedad encuentra una dirección escrita con coma', (await emp.locator('.combo-lista.show .combo-op').count()) === 1);
  await emp.fill('#arPropiedadBuscar', 'tres');
  await emp.press('#arPropiedadBuscar', 'Enter');
  ok('sin contrato activo no se le puede cargar a un inquilino', await emp.locator('#arQuien option[value="inquilino"]').isDisabled());
  await cancelarYDescartar(emp);
  await alta(emp, { propiedad: 'tres', que: 'Persiana trabada' });
  await alta(emp, { propiedad: 'tres', que: 'Pérdida de gas', urgente: true });
  const primera = await texto(emp, '#arreglosLista tbody tr:first-child');
  ok('lo urgente va primero y marcado: ' + primera, primera.includes('Pérdida de gas') && primera.includes('urgente'));
  ok('el empleado no puede borrar', (await emp.locator('[data-accion="borrar-arreglo"]').count()) === 0);
  await fila(emp, 'Pérdida de gas').locator('[data-accion="arreglo-en-curso"]').click();
  await emp.click('[data-param="t"][data-valor="encurso"]');
  await fila(emp, 'Pérdida de gas').waitFor();
  let a = await cuandoSeVea(() => arreglo('Pérdida de gas'), (x) => x?.etapa === 'En curso');
  ok('pasa a En curso y queda en el historial', a.etapa === 'En curso' && a.historial.length === 2 && a.ownerId === ids.beto);

  // ---------- Arreglado: el trabajo está hecho, no mueve plata ----------
  const pestana = (pg, t) => pg.locator(`.pill[data-valor="${t}"]`).innerText();
  ok('cuatro pestañas en orden', (await emp.locator('.pill[data-param="t"]').allInnerTexts()).map((t) => t.replace(/ \(.*/, '')).join() === 'Pendientes,En curso,Arreglados,A pagar');
  await fila(emp, 'Pérdida de gas').locator('[data-accion="arreglo-listo"]').click();
  ok('la ventana corta no pide cuenta', (await emp.locator('#arCuenta, #arQuien').count()) === 0);
  await emp.click('#modalOverlay.show [data-cerrar]');
  await marcar(emp, 'Pérdida de gas');
  await emp.click('#toastUndo');
  await fila(emp, 'Pérdida de gas').waitFor();
  a = await cuandoSeVea(() => arreglo('Pérdida de gas'), (x) => x?.etapa === 'En curso');
  ok('Deshacer lo deja como estaba', a.etapa === 'En curso' && a.historial.length === 2 && !('fechaArreglado' in a));
  await marcar(emp, 'Pérdida de gas');
  a = await cuandoSeVea(() => arreglo('Pérdida de gas'), (x) => x?.etapa === 'Arreglado');
  ok('arreglado sin costo ni especialista, sin fecha de arranque de la caja y sin mover plata', a.fechaArreglado && a.costo === null && !a.movimientoId && !(await base()).movimientos.length);
  await emp.click('[data-param="t"][data-valor="arreglados"]');
  await fila(emp, 'Pérdida de gas').waitFor();
  ok('en Arreglados figura que falta pagarle al técnico', (await fila(emp, 'Pérdida de gas').innerText()).includes('Falta pagarle al técnico'));
  await emp.click('[data-param="t"][data-valor="apagar"]');
  await fila(emp, 'Pérdida de gas').waitFor();
  ok('y en A pagar, con su cantidad y sin filtro de mes', (await pestana(emp, 'apagar')) === 'A pagar (1)' && (await emp.locator('[aria-label="Mes anterior"]').count()) === 0);
  ok('en A pagar el empleado no puede borrar', (await emp.locator('[data-accion="borrar-arreglo"]').count()) === 0);
  await fila(emp, 'Pérdida de gas').locator('[data-accion="volver-en-curso"]').click();
  await emp.waitForSelector('#toast:has-text("Volvió a En curso")');
  a = await cuandoSeVea(() => arreglo('Pérdida de gas'), (x) => x?.etapa === 'En curso');
  ok('puede volver a En curso, sin la fecha de arreglado', a.etapa === 'En curso' && !('fechaArreglado' in a));
  await emp.click('#toastUndo');
  await fila(emp, 'Pérdida de gas').waitFor();
  await fila(emp, 'Pérdida de gas').locator('[data-accion="editar-arreglo"]').click();
  await emp.fill('#arCosto', '7000');
  await emp.click('#arGuardar');
  a = await cuandoSeVea(() => arreglo('Pérdida de gas'), (x) => x?.costo === 7000);
  ok('se edita y sigue arreglado', a.costo === 7000 && a.etapa === 'Arreglado' && !!a.fechaArreglado);

  // ---------- el pago al técnico ----------
  await emp.waitForSelector('#modalOverlay.show', { state: 'hidden' });
  await fila(emp, 'Pérdida de gas').locator('[data-accion="pagar-arreglo"]').click();
  await emp.waitForSelector('#toast:has-text("fecha de arranque")');
  ok('sin fecha de arranque no se puede pagar', !(await arreglo('Pérdida de gas')).movimientoId);
  await admin.evaluate(async (f) => { const m = await import('/src/services/datos.js'); await m.guardarFechaArranque(f); }, ARRANQUE);
  await reentrar(emp);
  await abrirPago(emp, 'Pérdida de gas');
  ok('viene con el costo ya cargado', (await emp.inputValue('#arCosto')) === '7000');
  const cuentas = (await emp.locator('#arCuenta option').allInnerTexts()).filter((t) => !t.startsWith('Elegí')).join();
  ok('el empleado le paga al especialista desde bancos o la caja chica, nunca la reservada: ' + cuentas, cuentas === 'Banco Uno,Caja chica de prueba');
  await emp.fill('#arCosto', '8000');
  await emp.selectOption('#arCuenta', { label: 'Banco Uno' });
  await emp.click('#arPagar');
  await emp.waitForSelector('#toast:has-text("especialista")');
  await emp.fill('#arEspecialista', 'Gasista de prueba');
  await emp.click('#arPagar');
  await emp.waitForSelector('#toast:has-text("Pago registrado")');
  await emp.click('[data-param="t"][data-valor="arreglados"]');
  await fila(emp, 'Pérdida de gas').waitFor();
  ok('pagado, falta descontarlo en la liquidación', (await fila(emp, 'Pérdida de gas').innerText()).includes('Pagado al técnico – se descuenta en la próxima liquidación'));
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
  await marcar(emp, 'Vidrio roto', { costo: '12000', especialista: 'Vidriero de prueba' });
  const cobro = (pg) => pg.locator('#view tr:has-text("Calle Uno 100")');
  await ir(emp, '#/cobranzas');
  await cobro(emp).waitFor();
  ok('sin pagarle al técnico no se le suma nada al inquilino', (await cobro(emp).innerText()).includes('$ 100.000') && !(await cobro(emp).innerText()).includes('112.000'));
  await abrirPago(emp, 'Vidrio roto');
  ok('el mes del cargo viene con el actual', (await emp.inputValue('#arMes')) === PERIODO);
  ok('y lo ya cargado viene puesto', (await emp.inputValue('#arCosto')) === '12000' && (await emp.inputValue('#arEspecialista')) === 'Vidriero de prueba' && (await emp.inputValue('#arQuien')) === 'inquilino');
  await pagarDesde(emp, 'Caja chica de prueba');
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
  await fila(emp, 'Vidrio roto').locator('.cell-sub a:text-is("Cobrado al inquilino")').waitFor();
  ok('cobrado el mes, el arreglo figura Cobrado al inquilino', true);
  await fila(emp, 'Vidrio roto').locator('[data-accion="anular-pago-arreglo"]').click();
  await emp.waitForSelector('#toast:has-text("Primero deshacé los cobros")');
  const cobrado = await cuandoSeVea(() => arreglo('Vidrio roto'), (x) => !!x?.movimientoId);
  ok('no se anula si ese mes tiene cobros', !!cobrado.movimientoId && !cobrado.historial.some((h) => h.etapa === 'Pago anulado'));
  await ir(admin, '#/cobranzas');
  await cobro(admin).locator('[data-accion="deshacer-cobro"]').click();
  await admin.click('#confirmarBtn');
  await cobro(admin).locator('[data-accion="cobrar"]').waitFor();
  // el empleado no puede anular hasta que le llegue que el administrador deshizo el cobro
  await cuandoSeVea(() => emp.evaluate(async (id) => { const m = await import('/src/services/datos.js'); return m.datos().pagos.find((p) => p.id === id)?.cobros?.length; }, `${ids.contrato}_${PERIODO}`), (n) => n === 0);
  await ir(emp, '#/arreglos?t=arreglados');
  await fila(emp, 'Vidrio roto').locator('[data-accion="anular-pago-arreglo"]').click();
  await emp.waitForSelector('#confirmarBtn');
  ok('anular pide confirmación', (await texto(emp, '.modal-box')).includes('¿Anular el pago al técnico'));
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#toast:has-text("Pago anulado")');
  todo = await cuandoSeVea(base, (t) => !t.arreglos.find((y) => y.descripcion === 'Vidrio roto').movimientoId);
  a = todo.arreglos.find((x) => x.descripcion === 'Vidrio roto');
  ok('el arreglo vuelve a estar a pagar, con lo suyo, y su movimiento queda anulado', a.etapa === 'Arreglado' && a.costo === 12000 && a.especialista === 'Vidriero de prueba' && !!a.fechaArreglado
    && !['movimientoId', 'cuentaId', 'fechaPago', 'periodoCargo', 'anulado'].some((k) => k in a) && a.tuvoPago === true && !!todo.movimientos.find((m) => m.id === cobrado.movimientoId).anulado);
  ok('en el historial queda quién anuló y cuándo', a.historial.at(-1).etapa === 'Pago anulado' && a.historial.at(-1).por === 'empleadoArreglos1' && !!a.historial.at(-1).fecha);
  await ir(emp, '#/arreglos?t=apagar');
  await fila(emp, 'Vidrio roto').waitFor();
  ok('y se ve en A pagar', true);
  await ir(emp, '#/cobranzas');
  await cobro(emp).waitFor();
  ok('anulado, deja de sumarse al alquiler', (await cobro(emp).innerText()).includes('$ 100.000'));

  // ---------- pagar de nuevo, liquidar, y anular ----------
  await abrirPago(emp, 'Vidrio roto');
  await emp.selectOption('#arQuien', 'propietario');
  await pagarDesde(emp, 'Banco Uno');
  const repagado = await cuandoSeVea(() => arreglo('Vidrio roto'), (x) => !!x?.movimientoId);
  ok('se puede volver a pagar, con otro movimiento', !!repagado.movimientoId && repagado.movimientoId !== cobrado.movimientoId && !('periodoCargo' in repagado));
  await ir(admin, `#/propietarios/${ids.beto}`);
  await admin.waitForSelector('#fichaGastos:has-text("Pérdida de gas")');
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista');
  ok('entra en la liquidación del propietario', (await texto(admin, '#lqVista')).includes('Arreglo – Pérdida de gas') && (await texto(admin, '#lqVista')).includes('$ -8.000'));
  await admin.click('#modalOverlay.show [data-cerrar]');
  await ir(emp, '#/arreglos?t=arreglados');
  await fila(emp, 'Pérdida de gas').locator('.cell-sub a:text-is("En la liquidación N° 0001, pendiente de pago")').waitFor();
  ok('ya en una liquidación dice en cuál y no ofrece "Anular pago"', (await fila(emp, 'Pérdida de gas').locator('[data-accion="anular-pago-arreglo"]').count()) === 0
    && (await fila(emp, 'Pérdida de gas').locator('.por-que-no').getAttribute('data-motivo')).startsWith('Ya está en la liquidación N° 0001')
    && (await fila(emp, 'Vidrio roto').locator('[data-accion="anular-pago-arreglo"]').count()) === 1);
  // el control sigue estando: una pantalla abierta de antes, con el botón todavía a la vista, no anula nada
  await emp.evaluate((id) => {
    const boton = Object.assign(document.createElement('button'), { id: 'botonViejo' });
    Object.assign(boton.dataset, { accion: 'anular-pago-arreglo', id });
    document.getElementById('view').append(boton);
    boton.click();
  }, (await arreglo('Pérdida de gas')).id);
  await emp.waitForSelector('#toast:has-text("ya está en la liquidación N° 0001")');
  ok('ya liquidado no se anula el pago y se dice en cuál', (await emp.locator('#modalOverlay.show').count()) === 0 && !!(await arreglo('Pérdida de gas')).movimientoId);
  await ir(admin, `#/propietarios/${ids.beto}`);
  await admin.click('[data-accion="anular-liquidacion"]');
  await admin.click('#confirmarBtn');
  await cuandoSeVea(base, (t) => t.liquidaciones[0].estado === 'Anulada');
  await anularPago(emp, 'Pérdida de gas');
  await emp.click('#confirmarBtn');
  todo = await cuandoSeVea(base, (t) => !t.arreglos.find((x) => x.descripcion === 'Pérdida de gas').movimientoId);
  ok('anulada la liquidación, el pago se anula y la plata vuelve a la cuenta', !todo.arreglos.find((x) => x.descripcion === 'Pérdida de gas').movimientoId && !!todo.movimientos.find((m) => m.id === mov.id).anulado);

  // ---------- el que tuvo un pago no se borra: el administrador lo anula ----------
  await ir(emp, '#/arreglos?t=apagar');
  await fila(emp, 'Pérdida de gas').waitFor();
  ok('el empleado no puede anular el arreglo', (await emp.locator('[data-accion="anular-arreglo"]').count()) === 0);
  await ir(admin, '#/arreglos?t=apagar');
  await fila(admin, 'Pérdida de gas').locator('[data-accion="anular-arreglo"]').waitFor();
  ok('con un pago anulado, el administrador ve "Anular arreglo" y no "Borrar"', (await fila(admin, 'Pérdida de gas').locator('[data-accion="borrar-arreglo"]').count()) === 0);
  const vivos = (t) => t.movimientos.filter((m) => !m.anulado).map((m) => m.id).sort().join();
  const antesDeAnular = await base();
  await fila(admin, 'Pérdida de gas').locator('[data-accion="anular-arreglo"]').click();
  await admin.click('#arAnular');
  await admin.waitForSelector('#toast:has-text("Escribí el motivo")');
  await admin.fill('#arMotivo', 'Cargado dos veces');
  await admin.click('#arAnular');
  await admin.waitForSelector('#toast:has-text("Arreglo anulado")');
  await fila(admin, 'Pérdida de gas').waitFor({ state: 'detached' });
  todo = await cuandoSeVea(base, (t) => !!t.arreglos.find((x) => x.descripcion === 'Pérdida de gas').anulado);
  a = todo.arreglos.find((x) => x.descripcion === 'Pérdida de gas');
  ok('sale de A pagar, con su motivo y sin tocar la caja', a.anulado.motivo === 'Cargado dos veces' && !!a.anulado.por && vivos(todo) === vivos(antesDeAnular) && todo.movimientos.length === antesDeAnular.movimientos.length);
  await ir(admin, '#/arreglos?t=arreglados');
  await fila(admin, 'Pérdida de gas').locator('.badge:has-text("anulado")').waitFor();
  ok('se ve en Arreglados como anulado, con el motivo y sin botones', (await fila(admin, 'Pérdida de gas').innerText()).includes('Cargado dos veces') && (await fila(admin, 'Pérdida de gas').locator('button').count()) === 0);

  // ---------- los de antes: pagados al marcarlos (sin fechaPago) y anulados ----------
  await admin.evaluate(async ({ propertyId, ownerId, cuentaId, fecha }) => {
    // se cargan por la API del emulador, como administrador de la base: hoy la app ya no los escribe así
    const campos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'object' ? { mapValue: { fields: campos(v) } } : { stringValue: v }]));
    const viejo = { propertyId, ownerId, etapa: 'Arreglado', especialista: 'Herrero', costo: 500, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: fecha, fechaArreglado: fecha, cuentaId };
    for (const [id, extra] of [['v1', { descripcion: 'Reja vieja', movimientoId: 'mv1' }], ['v2', { descripcion: 'Portón viejo', movimientoId: 'mv2', anulado: { por: 'x', motivo: 'Arreglo anulado' } }]]) {
      const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/arreglos/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: campos({ ...viejo, ...extra }) }) });
      if (!r.ok) throw new Error(await r.text());
    }
  }, { propertyId: ids.tres, ownerId: ids.beto, cuentaId: ids['Banco Uno'], fecha: ARRANQUE });
  await ir(admin, '#/arreglos?t=arreglados');
  await fila(admin, 'Reja vieja').waitFor();
  await fila(admin, 'Portón viejo').locator('.badge:has-text("anulado")').waitFor();
  ok('uno viejo figura pagado y uno ya anulado sigue como anulado, sin botón', (await fila(admin, 'Reja vieja').innerText()).includes('Pagado al técnico') && (await fila(admin, 'Portón viejo').locator('button').count()) === 0);
  await ir(admin, '#/arreglos?t=apagar');
  ok('ninguno de los dos aparece en A pagar', (await fila(admin, 'Reja vieja').count()) === 0 && (await fila(admin, 'Portón viejo').count()) === 0);

  // ---------- los nombres llevan a su ficha, y Volver regresa a lo mismo ----------
  const ruta = (pg) => pg.evaluate(() => location.hash);
  const enArreglados = `#/arreglos?t=arreglados&p=${ARRANQUE.slice(0, 7)}&due=${ids.beto}`;
  await ir(admin, enArreglados);
  await fila(admin, 'Reja vieja').locator('a:text-is("Beto Ficticio")').click();
  await admin.waitForSelector('.page-title:text-is("Beto Ficticio")');
  ok('tocar el propietario abre su ficha', (await ruta(admin)) === `#/propietarios/${ids.beto}`);
  await admin.click('#volverBtn');
  await fila(admin, 'Reja vieja').waitFor();
  ok('Volver regresa a la misma pestaña, mes y filtro', (await ruta(admin)) === enArreglados
    && (await admin.locator('.pill.active').innerText()) === 'Arreglados' && (await admin.inputValue('#arreglosPropietario')) === ids.beto);
  const direccionDe = fila(admin, 'Reja vieja').locator('a:text-is("Pasaje Tres 300")');
  const reja = await direccionDe.evaluate((a) => { const antes = getComputedStyle(a).textDecorationLine; const igual = getComputedStyle(a).color === getComputedStyle(a.parentElement).color; return { antes, igual }; });
  await direccionDe.focus();
  await admin.keyboard.press('Shift+Tab');
  await admin.keyboard.press('Tab');
  ok('el link se ve como texto y se subraya con el foco del teclado', reja.antes === 'none' && reja.igual
    && (await direccionDe.evaluate((a) => document.activeElement === a && getComputedStyle(a).textDecorationLine)) === 'underline');
  await admin.keyboard.press('Enter');
  await admin.waitForSelector('.ficha-title:has-text("Pasaje Tres 300")');
  ok('con Enter, la dirección abre su ficha', (await ruta(admin)) === `#/propiedades/${ids.tres}`);

  // en una fila que ya lleva a otro lado, el nombre hace solo lo suyo
  await ir(admin, '#/contratos');
  const contratoUno = admin.locator('#view tr:has-text("Calle Uno 100")');
  await contratoUno.locator('a:text-is("Juan Prueba")').click();
  await admin.waitForSelector('#modalOverlay.show');
  ok('tocar el inquilino abre sus datos y no la ficha de la fila', (await texto(admin, '.modal-box')).includes('Juan') && (await ruta(admin)) === '#/contratos');
  await admin.click('#modalOverlay.show button:text-is("Cancelar")');
  await contratoUno.locator('a:text-is("Calle Uno 100")').click();
  await admin.waitForSelector('.ficha-title:has-text("Calle Uno 100")');
  ok('tocar la dirección va a la propiedad, no al contrato de la fila', (await ruta(admin)) === `#/propiedades/${ids.casa}`);
  await admin.click('#volverBtn');
  await contratoUno.locator('td').last().click();
  await admin.waitForSelector('#view [data-accion="editar-contrato"]');
  ok('y el resto de la fila sigue llevando al contrato, a un solo paso de Volver', (await ruta(admin)) === `#/propiedades/${ids.casa}?tab=contrato`);
  await admin.click('#volverBtn');
  await contratoUno.waitFor();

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
