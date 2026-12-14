// Prueba de punta a punta de la Etapa 10: un mes completo, operando por la pantalla.
//
// CUENTAS HECHAS A MANO (todo en el mes actual, las cuentas empiezan en 0). Honorarios 5% en los tres contratos.
//   Gasto Luz 12.000 (propietario, Depto B)  Billetera: Ana -12.000
//   Gasto Agua 8.000 (inquilino, Casa A)     Banco: Ana -8.000
//   Arreglo 30.000 (propietario, Casa C)     Banco: Ana -30.000
//   Cobro Casa A 508.000 (500.000 + 8.000)   Banco: Ana +483.000 (475.000 + 8.000 sin honorarios), Honorarios +25.000
//   Cobro parcial Depto B 200.000 de 300.000 Caja chica: Ana +190.000, Honorarios +10.000
//   Cobro Local D US$ 1.000                  Banco Dólar: Beto +950, Honorarios +50
//   -> Banco 470.000 (Ana 445.000, Honorarios 25.000) · Ana en total 623.000
//   Transferencia "lo de Ana" Banco -> Caja grande: 445.000
//   Liquidación de Ana: cobrado 708.000 - honorarios 35.000 - gastos 20.000 - arreglos 30.000 = 623.000
//   A pagar (redondeado) 625.000. Pago: Caja grande 445.000 + Caja chica 180.000 (los 2.000 quedan en contra)
//   Retiro de honorarios desde el Banco: 25.000
// SALDOS FINALES            Ana        Beto      Honorarios   total
//   Banco                     0                          0         0
//   Billetera                 0                                -12.000   (compensación -12.000)
//   Caja chica                0                     10.000      22.000   (compensación +12.000)
//   Caja grande               0                                      0
//   Banco Dólar                     US$ 950         US$ 50   US$ 1.000
//   total                     0     US$ 950  10.000 y US$ 50
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readSheet } from 'read-excel-file/node';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5190/';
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

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5190', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadoMes001');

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
  await admin.fill('#nuUid', 'empleadoMes001'); await admin.fill('#nuNombre', 'Laura');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Laura")');
  const base = () => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(await m.leerTodo())); });

  // ---------- personas, propiedades y contratos inventados ----------
  const ids = await admin.evaluate(async (anio) => {
    const m = await import('/src/services/datos.js');
    const ids = {};
    const persona = (nombre, apellido, rol) => m.guardar('personas', null, { nombre, apellido, roles: [rol] });
    ids.ana = await persona('Ana', 'Ejemplo', 'Propietario');
    ids.beto = await persona('Beto', 'Muestra', 'Propietario');
    const juan = await persona('Juan', 'Prueba', 'Inquilino');
    const carla = await persona('Carla', 'Ensayo', 'Inquilino');
    const dario = await persona('Dario', 'Ficticio', 'Inquilino');
    const propiedad = (direccion, ownerId) => m.guardar('propiedades', null, { direccion, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId });
    const contrato = (numero, propertyId, ownerId, tenantId, moneda, alquilerActual) => m.guardar('contratos', null, {
      numero, propertyId, ownerId, tenantId, estado: 'Activo', moneda, alquilerActual, inicio: `${anio - 1}-01-01`, fin: `${anio + 2}-12-31`,
      proxAct: `${anio + 2}-12-01`, frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } });
    ids.casaA = await propiedad('Casa A 100', ids.ana);
    ids.deptoB = await propiedad('Depto B 200', ids.ana);
    await propiedad('Casa C 300', ids.ana);
    const localD = await propiedad('Local D 400', ids.beto);
    await contrato('21', ids.casaA, ids.ana, juan, 'ARS', 500000);
    await contrato('22', ids.deptoB, ids.ana, carla, 'ARS', 300000);
    await contrato('23', localD, ids.beto, dario, 'USD', 1000);
    return ids;
  }, hoy.getFullYear());
  await ir(admin, '#/inicio');
  await admin.reload();
  await admin.waitForSelector('.page-title:has-text("Hola")');

  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola, Laura")');

  // ---------- Inicio sin fecha de arranque ----------
  await admin.waitForSelector('#avisoCaja');
  ok('el administrador ve "Caja sin configurar"', (await texto(admin, '#avisoCaja')).includes('Caja sin configurar'));
  await emp.waitForSelector('.stat-grid');
  await emp.waitForTimeout(800);
  ok('el empleado no ve ese aviso', (await emp.locator('#avisoCaja').count()) === 0);
  ok('Inicio ya no dice "Próximamente"', !(await texto(admin, '#view')).includes('Próximamente'));

  // ---------- puesta en marcha: fecha de arranque y cuentas, en Configuración ----------
  await admin.click('#avisoCaja a');
  await admin.waitForSelector('[data-accion="fecha-arranque"]');
  await admin.click('[data-accion="fecha-arranque"]');
  await admin.fill('#faFecha', ARRANQUE.split('-').reverse().join('/'));
  await admin.click('#faOk');
  await admin.waitForSelector('#cfgArranque:not(:has-text("sin cargar"))');
  for (const [nombre, tipo, moneda, soloAdmin] of [['Banco Inventado', 'banco', 'ARS'], ['Billetera Inventada', 'billetera', 'ARS'], ['Caja chica de prueba', 'efectivo', 'ARS'], ['Caja grande de prueba', 'efectivo', 'ARS', true], ['Banco Dólar Inventado', 'banco', 'USD']]) {
    await admin.click('[data-accion="nueva-cuenta"]');
    await admin.fill('#cuNombre', nombre); await admin.selectOption('#cuTipo', tipo); await admin.selectOption('#cuMoneda', moneda);
    if (soloAdmin) await admin.check('#cuSoloAdmin');
    await admin.click('#cuOk');
    await admin.waitForSelector(`#cfgCuentas tr:has-text("${nombre}")`);
  }
  await ir(admin, '#/inicio');
  await admin.waitForSelector('.stat-grid');
  ok('con la fecha cargada el aviso desaparece', (await admin.locator('#avisoCaja').count()) === 0);

  // ---------- gastos (el empleado) ----------
  // al empleado le tienen que haber llegado las cuentas y la fecha que cargó el administrador (no ve la caja grande)
  await cuandoSeVea(() => emp.evaluate(async () => { const m = await import('/src/services/datos.js'); const d = m.datos(); return !!d.caja?.fechaArranque && d.cuentas.length === 4; }), Boolean);
  const gasto = async (propiedad, tipo, monto, cuenta, paga) => {
    await ir(emp, '#/gastos');
    await emp.click('[data-accion="nuevo-gasto"]');
    await emp.fill('#gaPropiedadBuscar', propiedad);
    await emp.press('#gaPropiedadBuscar', 'Enter');
    await emp.selectOption('#gaTipo', tipo);
    await emp.fill('#gaMonto', monto);
    await emp.selectOption('#gaCuenta', { label: cuenta });
    if (paga) await emp.selectOption('#gaQuien', paga);
    await emp.click('#gaGuardar');
    await emp.waitForSelector(`#gastosLista tr:has-text("${tipo}")`);
  };
  await gasto('Depto B', 'Luz', '12000', 'Billetera Inventada');
  await gasto('Casa A 100', 'Agua', '8000', 'Banco Inventado', 'inquilino');

  // ---------- un arreglo (el empleado) ----------
  await ir(emp, '#/arreglos');
  await emp.click('[data-accion="nuevo-arreglo"]');
  await emp.fill('#arPropiedadBuscar', 'Casa C 300');
  await emp.press('#arPropiedadBuscar', 'Enter');
  await emp.fill('#arDescripcion', 'Pérdida en el baño');
  await emp.click('#arGuardar');
  await emp.locator('#arreglosLista tr:has-text("Pérdida") [data-accion="arreglo-listo"]').click();
  await emp.fill('#arCosto', '30000');
  await emp.fill('#arEspecialista', 'Plomero de prueba');
  await emp.selectOption('#arCuenta', { label: 'Banco Inventado' });
  await emp.click('#arListo');
  await emp.waitForSelector('#toast.show');
  await ir(emp, '#/arreglos?t=arreglados');
  await emp.waitForSelector('#arreglosLista tr:has-text("se descuenta en la próxima liquidación")');
  ok('el arreglo queda esperando la liquidación', true);

  // ---------- cobros: completo con reintegro, parcial y en dólares ----------
  const fila = (pg, direccion) => pg.locator(`#view tr:has-text("${direccion}")`);
  const cobrar = async (direccion, { monto, medio, cuenta }) => {
    await ir(admin, '#/cobranzas');
    await fila(admin, direccion).locator('[data-accion="cobrar"]').click();
    await admin.waitForSelector('#coOk');
    if (monto) await admin.fill('#coMonto', monto);
    await admin.selectOption('#coMedio', medio);
    if (medio === 'Transferencia') await admin.fill('#coOperacion', 'OP' + Date.now());
    await admin.selectOption('#coCuenta', { label: cuenta });
    await admin.click('#coOk');
    await admin.waitForSelector('#modalOverlay.show .receipt-box');
    const recibo = await texto(admin, '#modalOverlay .receipt-box');
    await admin.click('#modalOverlay.show [data-cerrar]');
    return recibo;
  };
  // el cobro se arma con lo que tiene la página del administrador: primero le tiene que llegar el cargo del empleado
  await cuandoSeVea(() => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().cargos.gastos.some((g) => g.tipo === 'Agua'); }), Boolean);
  const recibo = await cobrar('Casa A', { medio: 'Transferencia', cuenta: 'Banco Inventado' });
  ok('el recibo muestra el cargo al inquilino: ' + recibo, recibo.includes('Reintegro – Agua – $ 8.000') && recibo.includes('508.000'));
  await cobrar('Depto B', { monto: '200000', medio: 'Efectivo', cuenta: 'Caja chica de prueba' });
  await cobrar('Local D', { medio: 'Transferencia', cuenta: 'Banco Dólar Inventado' });
  await ir(admin, '#/cobranzas');
  await fila(admin, 'Depto B').waitFor();
  ok('el cobro parcial se ve como Parcial', (await fila(admin, 'Depto B').innerText()).includes('Parcial'));

  // saldos por cuenta y por titular, sumados acá y no por la app
  const saldos = async () => {
    const t = await base();
    const nombreCuenta = (id) => t.cuentas.find((c) => c.id === id).nombre;
    const titular = (x) => (x === 'prop:' + ids.ana ? 'Ana' : x === 'prop:' + ids.beto ? 'Beto' : x);
    const r = {};
    t.movimientos.filter((m) => !m.anulado).forEach((m) => m.reparto.forEach((p) => {
      const fila = (r[nombreCuenta(m.cuentaId)] ||= {});
      fila[titular(p.titular)] = Math.round(((fila[titular(p.titular)] || 0) + (m.tipo === 'egreso' ? -p.monto : p.monto)) * 100) / 100;
    }));
    return r;
  };
  const igual = (a, b) => { const orden = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v)); return orden(a) === orden(b); };
  const despuesDeCobrar = {
    'Banco Inventado': { Ana: 445000, honorarios: 25000 }, 'Billetera Inventada': { Ana: -12000 },
    'Caja chica de prueba': { Ana: 190000, honorarios: 10000 }, 'Banco Dólar Inventado': { Beto: 950, honorarios: 50 },
  };
  let s = await cuandoSeVea(saldos, (x) => igual(x, despuesDeCobrar));
  ok('después de cobrar: ' + JSON.stringify(s), igual(s, despuesDeCobrar));

  // ---------- transferencia a la caja grande ----------
  const entrarCuenta = async (nombre) => {
    await ir(admin, '#/caja');
    await admin.click(`#view tr:has-text("${nombre}")`);
    await admin.waitForSelector(`.page-title:has-text("${nombre}")`);
    await admin.waitForSelector('#cajaSaldo');
  };
  // la ventana de transferir usa los movimientos de la página: tienen que estar los de los gastos y el arreglo del empleado
  await cuandoSeVea(() => admin.evaluate(async () => { const m = await import('/src/services/datos.js'); const origenes = (m.datos().movimientos || []).map((x) => x.origen.tipo); return origenes.filter((x) => x === 'gasto').length === 2 && origenes.includes('arreglo'); }), Boolean);
  await entrarCuenta('Banco Inventado');
  await admin.click('#view [data-accion="transferir"]');
  await admin.selectOption('#trDestino', { label: 'Caja grande de prueba' });
  await admin.selectOption('#trModo', 'titular');
  await admin.selectOption('#trTitular', { label: (await admin.locator('#trTitular option').allInnerTexts()).find((x) => x.includes('Ana')) });
  await admin.click('#trOk');
  await admin.click('#trConfirmar');
  await admin.waitForSelector('#toast:has-text("Transferencia hecha")');

  // ---------- liquidación: emitir, imprimir y pagar ----------
  await ir(admin, `#/propietarios/${ids.ana}`);
  await admin.waitForSelector('#fichaSaldo:has-text("623.000")');
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista:has-text("N° 0001")');
  await admin.click('#lqImprimir');
  const papel = await admin.evaluate(() => [window.impresiones, document.getElementById('printArea').textContent.replace(/\s+/g, ' ')]);
  ok('la liquidación se imprime con sus totales: ' + papel[1].slice(-600), papel[0] >= 1 && ['Cobrado$ 708.000', 'Honorarios$ -35.000', 'Gastos$ -20.000', 'Arreglos$ -30.000', 'Total$ 623.000', 'Redondeo$ +2.000', 'A pagar$ 625.000', 'Firma del propietario'].every((x) => papel[1].replace(/ (?=\$)/g, '').includes(x)));
  ok('el arreglo sale bajo la propiedad vacía, con su propia sección', /Casa C 300\s*Concepto\s*Fecha\s*Monto\s*Arreglo – Pérdida en el baño/.test(papel[1]));
  await admin.click('#modalOverlay.show [data-cerrar]');

  // ---------- en el celular ----------
  const desborda = async (pg) => pg.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    const modal = document.querySelector('#modalOverlay.show .modal-box');
    // la hoja que se ve antes de imprimir tampoco se corta, y ningún importe se parte en dos renglones
    const hoja = document.querySelector('#modalOverlay.show .doc-preview');
    if (hoja && hoja.scrollWidth > hoja.clientWidth + 1) return `hoja ${hoja.scrollWidth} en ${hoja.clientWidth}`;
    if (hoja && [...hoja.querySelectorAll('td, th')].some((c) => c.scrollWidth > c.clientWidth + 1)) return 'columnas encimadas';
    const partido = [...document.querySelectorAll('#fichaSaldo .stat-value')].find((x) => x.getClientRects().length && x.offsetHeight > parseFloat(getComputedStyle(x).fontSize) * 1.8);
    if (!modal && partido) return 'importe partido: ' + partido.innerText;
    if (modal) { const r = modal.getBoundingClientRect(); return r.left < -1 || r.right > ancho + 1 || modal.scrollWidth > modal.clientWidth + 1 ? `ventana ${modal.scrollWidth} en ${modal.clientWidth}` : ''; }
    return document.documentElement.scrollWidth > ancho + 1 ? `página ${document.documentElement.scrollWidth} en ${ancho}` : '';
  });
  const celular = async (nombre, archivo) => {
    await admin.waitForTimeout(300);
    const mal = await desborda(admin);
    await admin.screenshot({ path: `${SHOTS}/celular-${archivo}.png` });
    ok(`en el celular no se desborda: ${nombre} ${mal}`, mal === '');
  };
  await admin.setViewportSize({ width: 390, height: 844 });
  for (const [ruta, nombre, espera] of [['inicio', 'Inicio', '.stat-grid'], ['gastos', 'Gastos', '#gastosLista'], ['arreglos?t=arreglados', 'Arreglos', '#arreglosLista'], ['propietarios', 'Propietarios', '#view table'], [`propietarios/${ids.ana}`, 'ficha del propietario', '#fichaLiquidaciones'], ['caja', 'Caja y bancos', '#cajaTotal']]) {
    await ir(admin, '#/' + ruta);
    await admin.waitForSelector(espera);
    await celular(nombre, ruta.split(/[/?]/)[0] + (ruta.includes('/') ? '-ficha' : ''));
  }
  await ir(admin, `#/propietarios/${ids.ana}`);
  await admin.click('[data-accion="ver-liquidacion"]');
  await admin.waitForSelector('#lqVista');
  await celular('la liquidación', 'liquidacion');
  await admin.click('#modalOverlay.show [data-cerrar]');
  await admin.click('[data-accion="pagar-liquidacion"]');
  await admin.waitForSelector('#pgCuentas');
  await celular('el pago', 'pago');
  await admin.click('#modalOverlay.show [data-cerrar]');
  await admin.setViewportSize({ width: 1280, height: 900 });

  let todo = await base();
  const cuentaId = (nombre) => todo.cuentas.find((c) => c.nombre === nombre).id;
  await admin.click('[data-accion="pagar-liquidacion"]');
  await admin.locator('#pgCuentas tr:has-text("Caja grande") [data-usar]').click();
  await admin.locator('#pgCuentas tr:has-text("Caja chica") [data-usar]').click();
  ok('"Usar" completa el importe redondeado', (await admin.inputValue(`#pg_${cuentaId('Caja grande de prueba')}`)) === '445000' && (await admin.inputValue(`#pg_${cuentaId('Caja chica de prueba')}`)) === '180000');
  await admin.click('#pgOk');
  await admin.click('#pgConfirmar');
  await admin.waitForSelector('#fichaLiquidaciones tr:has-text("Pagada")');
  await admin.waitForFunction(() => document.getElementById('fichaSaldo').textContent.includes('-2.000'));
  const porCuenta = await texto(admin, '#fichaCuentas');
  ok('la ficha: quedan en contra los $ 2.000 del redondeo, en una sola cuenta (lo demás lo compensa la app): ' + porCuenta,
    porCuenta.includes('Billetera Inventada') && porCuenta.includes('-2.000') && !porCuenta.includes('Caja chica'));
  await ir(admin, '#/arreglos?t=arreglados');
  await admin.waitForSelector('#arreglosLista tr:has-text("Pagado")');
  ok('el arreglo a cargo del propietario queda Pagado', true);

  // ---------- retiro de honorarios ----------
  await entrarCuenta('Banco Inventado');
  await admin.click('#view [data-accion="retirar-honorarios"]');
  await admin.fill('#rhMonto', '25000');
  await admin.click('#rhOk');
  await admin.click('#rhConfirmar');
  await admin.waitForSelector('#cajaSaldo:has-text("$ 0")');

  s = await saldos();
  ok('SALDOS FINALES por cuenta y titular: ' + JSON.stringify(s), igual(s, {
    'Banco Inventado': { Ana: 0, honorarios: 0 }, 'Billetera Inventada': { Ana: -2000, compensacion: -10000 }, 'Caja chica de prueba': { Ana: 0, honorarios: 10000, compensacion: 10000 },
    'Caja grande de prueba': { Ana: 0 }, 'Banco Dólar Inventado': { Beto: 950, honorarios: 50 },
  }));
  await ir(admin, `#/propietarios/${ids.beto}`);
  await admin.waitForSelector('#fichaSaldo:has-text("US$ 950")');
  ok('a Beto se le deben sus dólares', true);

  // ---------- copia de seguridad ----------
  await ir(admin, '#/configuracion');
  const bajadas = [];
  admin.on('download', (dl) => bajadas.push(dl));
  await admin.click('#cfgCopia');
  for (let i = 0; i < 40 && bajadas.length < 2; i++) await admin.waitForTimeout(250);
  const json = bajadas.find((x) => x.suggestedFilename().endsWith('.json'));
  const copia = json ? JSON.parse(await readFile(await json.path(), 'utf8')) : {};
  const cuantos = Object.fromEntries(['cuentas', 'movimientos', 'serviciosPagados', 'arreglos', 'liquidaciones', 'pagos', 'config'].map((k) => [k, copia[k]?.length]));
  ok('la copia .json trae todas las colecciones: ' + JSON.stringify(cuantos), cuantos.cuentas === 5 && cuantos.movimientos === 13 && cuantos.serviciosPagados === 2 && cuantos.arreglos === 1 && cuantos.liquidaciones === 1 && cuantos.pagos === 3 && cuantos.config >= 1);
  const excel = bajadas.find((x) => x.suggestedFilename().endsWith('.xlsx'));
  const filas = {};
  for (const hoja of ['Cuentas', 'Movimientos', 'Gastos', 'Arreglos', 'Liquidaciones']) filas[hoja] = (await readSheet(await excel.path(), hoja)).length - 1;
  ok('y el Excel sus hojas: ' + JSON.stringify(filas), filas.Cuentas === 5 && filas.Movimientos === 13 && filas.Gastos === 2 && filas.Arreglos === 1 && filas.Liquidaciones === 1);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
