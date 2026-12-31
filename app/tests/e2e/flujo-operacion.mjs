// Prueba de punta a punta del reemplazo de Arcomercial: importar, cargar a mano, aumentos y recibos.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { ZONA } from './zona.mjs';
import { cancelarYDescartar, guardada } from './ventanas.mjs';

// Vite se lanza con Node (sin npx) para que también ande en Windows y vite.kill() lo cierre
const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5180/';
const CSV = fileURLToPath(new URL('./datos/arcomercial-ejemplo.csv', import.meta.url));
const XLSX = fileURLToPath(new URL('./datos/arcomercial-ejemplo.xlsx', import.meta.url));
const SHOTS = process.env.SHOTS || tmpdir();
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5180', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  // cada prueba arranca con la base de prueba vacía
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');

  const b = await abrirNavegador();
  const errores = [];
  const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { window.__impresiones = 0; window.print = () => { window.__impresiones++; }; window.__abiertos = []; window.open = (u) => { window.__abiertos.push(u); }; });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errores.push(e.message));
  const impresiones = () => pg.evaluate(() => window.__impresiones);
  const ir = async (ruta) => { await guardada(pg); await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(300); };

  await pg.goto(BASE);
  await pg.fill('#loginEmail', 'guillermo@test.com'); await pg.fill('#loginClave', 'clave-admin-1'); await pg.click('#loginBtn');
  await pg.waitForSelector('#inicioTitulo');
  ok('ingreso del administrador', true);

  // ---------- importar ----------
  await ir('#/importar');
  await pg.setInputFiles('#impArchivo', CSV);
  await pg.waitForSelector('text=3. Vista previa');
  ok('por defecto no importa los vencidos (3 de 4)', (await pg.locator('.stat-tile').first().innerText()).startsWith('3'));
  await pg.check('#impVencidos');
  await pg.waitForTimeout(300);
  const vistaPrevia = await pg.locator('.stat-tile').allInnerTexts();
  ok('vista previa: 4 contratos, 4 propiedades, 1 fila con error — ' + vistaPrevia.join(' | ').replace(/\n/g, ' '), vistaPrevia[0].startsWith('4') && vistaPrevia[1].startsWith('4') && vistaPrevia[3].startsWith('1'));
  ok('detecta la columna del inquilino', (await pg.locator('select[data-mapeo="inqNombre"] option:checked').innerText()) === 'Inquilino');
  await pg.screenshot({ path: SHOTS + '/importar.png', fullPage: true });
  await pg.click('[data-accion="importar-confirmar"]');
  await pg.click('#confirmarBtn');
  await pg.waitForSelector('.page-title:has-text("Contratos")');
  await pg.waitForSelector('td:has-text("0154")');
  ok('importa y muestra los contratos activos', (await pg.locator('tbody tr').count()) === 3);
  await ir('#/personas');
  await ir('#/contratos');
  ok('el contrato cuatrimestral se importa cada 4 meses', (await pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().contratos.find((c) => c.numero === '0151').frecuencia; })) === 4);
  await ir('#/personas');
  ok('no duplica a Carlos Pérez (propietario de 2 contratos)', (await pg.locator('td:has-text("Pérez, Carlos")').count()) === 1);

  // ---------- carga a mano: persona, propiedad y contrato ----------
  await ir('#/propiedades');
  await pg.click('[data-accion="nueva-propiedad"]');
  await pg.fill('#prDir', 'Güemes 120'); await pg.fill('#prLoc', 'Moreno');
  await pg.click('#prNuevoOwner');
  await pg.fill('#peNombre', 'Marta'); await pg.fill('#peApellido', 'Gómez'); await pg.fill('#peDni', '20.115.884'); await pg.fill('#peTel', '11 3322-9087');
  await pg.click('#peGuardar');
  await pg.waitForSelector('#prDir');
  await pg.waitForTimeout(400);
  ok('al crear el propietario vuelve a la propiedad sin perder lo escrito', (await pg.inputValue('#prDir')) === 'Güemes 120' && (await pg.inputValue('#prOwner')) !== '');
  await pg.click('#prGuardar');
  await pg.waitForSelector('.ficha-title:has-text("Güemes 120")');
  ok('propiedad creada y ficha abierta', true);
  await pg.click('.tab-btn:has-text("Contrato")');
  await pg.click('[data-accion="nuevo-contrato"]');
  await pg.fill('#ctNumero', '0172');
  await pg.click('[data-nueva-persona="ctTenant"]');
  await pg.fill('#peNombre', 'Andrés'); await pg.fill('#peApellido', 'Villalba'); await pg.fill('#peTel', '11 4467-9982');
  await pg.click('#peGuardar');
  await pg.waitForSelector('#ctNumero');
  await pg.waitForTimeout(400);
  await pg.fill('#ctInicio', ''); await pg.type('#ctInicio', '01092025');
  ok('la fecha se escribe dd/mm/aaaa con las barras solas', (await pg.inputValue('#ctInicio')) === '01/09/2025');
  ok('el fin se completa solo a 2 años: ' + (await pg.inputValue('#ctFin')), (await pg.inputValue('#ctFin')) === '31/08/2027');
  await pg.fill('#ctAlquiler', '470000');
  await pg.click('#ctGaranteBuscar'); await pg.type('#ctGaranteBuscar', 'go');
  await pg.screenshot({ path: SHOTS + '/contrato-form.png' });
  await pg.keyboard.press('Escape'); await pg.fill('#ctGaranteBuscar', ''); await pg.click('#ctNumero');
  await pg.selectOption('#ctTipo', 'Fijo'); await pg.fill('#ctPct', '8'); await pg.selectOption('#ctFrec', '6'); await pg.fill('#ctProx', '01/09/2026');
  await pg.check('#ctExpAplica'); await pg.fill('#ctExpMonto', '15000');
  await pg.selectOption('#ctHonTipo', 'fijo'); await pg.fill('#ctHonValor', '40000');
  await pg.click('#ctGuardar');
  await pg.waitForSelector('.kv-value:has-text("0172")');
  ok('contrato cargado a mano con inquilino nuevo, % fijo, expensas y honorarios fijos', (await pg.locator('.kv-value:has-text("monto fijo")').count()) === 1);
  ok('ficha con fin 31/8/2027 y próxima actualización 1/9/2026', (await pg.locator('.kv-value:has-text("31/8/2027")').count()) === 1 && (await pg.locator('.kv-value:has-text("1/9/2026")').count()) === 1);
  await pg.screenshot({ path: SHOTS + '/ficha-contrato.png', fullPage: true });
  await pg.click('[data-accion="nuevo-contrato"]').catch(() => {});

  // ---------- aumentos ----------
  await ir('#/aumentos');
  await pg.fill('#idxIcl', '7.5'); await pg.click('[data-accion="guardar-indices"]');
  await pg.waitForTimeout(500);
  const filaBelgrano = pg.locator('tr:has-text("Belgrano 1234")');
  const hoyTexto = new Date().toLocaleDateString('es-AR');
  const cargados = await cuandoSeVea(() => pg.locator('#indicesCargados').innerText(), (t) => t.includes(hoyTexto));
  ok('dice cuándo se cargaron los índices: ' + cargados, cargados.startsWith(`Cargados el ${hoyTexto} por `) && !(await pg.locator('#avisoIndices').count()));
  ok('sugiere 610.000 + 7,5% = 655.750 → 656.000 (redondeado a $1.000)', (await filaBelgrano.locator('input').inputValue()) === '656000');
  await filaBelgrano.locator('[data-accion="whatsapp-aumento"]').click();
  const wa = await pg.evaluate(() => window.__abiertos.at(-1));
  ok('WhatsApp al inquilino con el monto nuevo y sin el monto anterior', wa.startsWith('https://web.whatsapp.com/send?phone=5491122117765') && decodeURIComponent(wa).includes('656.000') && !decodeURIComponent(wa).includes('antes'));
  await filaBelgrano.locator('[data-accion="nota-aumento"]').click();
  ok('nota de aumento impresa', (await impresiones()) === 1 && (await pg.locator('#printArea').innerText()).includes('Notificación de actualización'));
  await pg.screenshot({ path: SHOTS + '/aumentos.png', fullPage: true });
  await filaBelgrano.locator('input').fill('660000');
  await filaBelgrano.locator('[data-accion="aplicar-aumento"]').click();
  const confirmacion = await pg.locator('.modal-box').innerText();
  ok('pide confirmar el aumento con los montos', confirmacion.includes('$ 660.000') && !confirmacion.includes('Ojo: los índices'));
  await pg.click('#confirmarBtn');
  await pg.waitForTimeout(600);
  const c154 = async () => (await pg.locator('tr:has-text("Belgrano 1234") td.num').first().innerText()).trim();
  ok('aplica el aumento con monto corregido a mano: ' + (await c154()), (await c154()) === '$ 660.000');
  await pg.click('#toastUndo');
  await pg.waitForTimeout(600);
  ok('deshacer aumento vuelve a 610.000', (await c154()) === '$ 610.000');
  // índices de un mes anterior: aviso arriba y pregunta extra en las confirmaciones (no bloquea)
  const viejo = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15, 12);
  const [dd, mm] = viejo.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }).split('/').map((x) => x.padStart(2, '0'));
  const fechar = await fetch('http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/config/indices?updateMask.fieldPaths=actualizadoEn', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: { actualizadoEn: { timestampValue: viejo.toISOString() } } }) });
  ok('fecha vieja de los índices escrita en el emulador', fechar.ok);
  await pg.waitForSelector('#avisoIndices');
  const banner = await pg.locator('#avisoIndices').innerText();
  ok('aviso de índices de un mes anterior: ' + banner, banner.includes('Estos índices se cargaron el') && banner.includes(viejo.toLocaleDateString('es-AR', { month: 'long' })) && banner.includes(new Date().toLocaleDateString('es-AR', { month: 'long' })) && !(await pg.locator('#indicesCargados').count()));
  const ojo = new RegExp(`Ojo: los índices son del 0?${Number(dd)}/0?${Number(mm)}, ¿son los de este mes\\?`);
  for (const [nombre, boton] of [['de a uno', filaBelgrano.locator('[data-accion="aplicar-aumento"]')], ['todos los pendientes', pg.locator('[data-accion="actualizar-pendientes"]')]]) {
    await boton.click();
    const t = await pg.locator('.modal-box').innerText();
    ok(`la confirmación (${nombre}) pregunta por los índices viejos: ${t.replace(/\n/g, ' ')}`, ojo.test(t));
    await pg.locator('.modal-box button:has-text("Cancelar")').click();
    await pg.waitForSelector('#modalOverlay.show', { state: 'hidden' });
  }
  await pg.click('[data-accion="guardar-indices"]');
  await pg.waitForSelector('#indicesCargados');
  // sin IPC cargado no deja actualizar un contrato por IPC
  await ir('#/aumentos?ver=todos');
  const filaIpc = pg.locator('tr:has-text("Sarmiento 342")');
  ok('contrato por IPC sin índice: el monto queda vacío', (await filaIpc.locator('input').inputValue()) === '' && (await filaIpc.locator('input').getAttribute('placeholder')) === 'Falta IPC');
  await filaIpc.locator('[data-accion="aplicar-aumento"]').click();
  ok('no deja actualizar sin el IPC del mes', (await pg.locator('#toast').innerText()).includes('Falta cargar el IPC') && !(await pg.locator('#modalOverlay.show').count()));
  // deshacer un aumento días después, desde la ficha del contrato
  await filaBelgrano.locator('[data-accion="aplicar-aumento"]').click();
  await pg.click('#confirmarBtn');
  await pg.waitForTimeout(600);
  await ir('#/contratos');
  await pg.click('tr:has-text("Belgrano 1234")');
  await pg.click('.tab-btn:has-text("Contrato")');
  await pg.click('[data-accion="deshacer-aumento"]');
  await pg.click('#confirmarBtn');
  await pg.waitForTimeout(600);
  ok('deshacer el aumento desde la ficha: vuelve a 610.000 y sin historial', (await pg.locator('.kv-value:has-text("$ 610.000")').count()) === 1 && (await pg.locator('[data-accion="deshacer-aumento"]').count()) === 0);
  await ir('#/aumentos');

  // ---------- cobranzas y recibos ----------
  await ir('#/cobranzas');
  await pg.waitForSelector('tr:has-text("Güemes 120")');
  const filaGuemes = pg.locator('tr:has-text("Güemes 120")');
  ok('el cobro del mes sale del contrato con sus expensas (470.000 + 15.000)', (await filaGuemes.locator('td.num').innerText()).includes('485.000'));
  await filaGuemes.locator('[data-accion="cobrar"]').click();
  await pg.fill('#coServ', '8000');
  ok('el total se recalcula al sumar servicios', (await pg.inputValue('#coTotal')) === '$ 493.000');
  ok('al cambiar servicios ofrece usarlos los próximos meses (tildado)', (await pg.locator('#coRecordarFila').isVisible()) && (await pg.isChecked('#coRecordar')));
  await pg.selectOption('#coMedio', 'Transferencia');
  await pg.fill('#coOperacion', 'OP' + Date.now());
  await pg.click('#coOk');
  await pg.waitForSelector('.receipt-box');
  ok('recibo con monto en letras', (await pg.locator('.modal-box').innerText()).includes('Cuatrocientos noventa y tres mil pesos'));
  ok('el recibo aclara que no es factura', (await pg.locator('.modal-box').innerText()).includes('NO VÁLIDO COMO FACTURA'));
  await pg.screenshot({ path: SHOTS + '/recibo.png' });
  await pg.click('#imprimirRecibo');
  ok('imprime el recibo', (await impresiones()) === 2);
  await pg.click('[data-cerrar]');
  await pg.waitForSelector('tr:has-text("Güemes 120") .badge:has-text("Pagado")');
  ok('queda Pagado con medio de pago', (await pg.locator('tr:has-text("Güemes 120")').innerText()).includes('Transferencia'));
  await pg.click('[aria-label="Mes siguiente"]');
  await pg.waitForTimeout(400);
  ok('el mes siguiente ya trae los servicios (470.000 + 15.000 + 8.000)', (await pg.locator('tr:has-text("Güemes 120") td.num').innerText()).includes('493.000'));
  await pg.click('[aria-label="Mes anterior"]');
  await pg.waitForTimeout(400);
  // pago parcial
  const filaSar = pg.locator('tr:has-text("Sarmiento 342")');
  await filaSar.locator('[data-accion="cobrar"]').click();
  await pg.fill('#coMonto', '300000'); await pg.click('#coOk');
  await pg.waitForSelector('.receipt-box');
  const reciboParcial = await pg.locator('.modal-box').innerText();
  ok('pago parcial: recibo "a cuenta" con pagó ahora y saldo pendiente', reciboParcial.includes('300.000 (pago a cuenta)') && reciboParcial.includes('PAGÓ AHORA') || reciboParcial.includes('Pagó ahora'));
  ok('pago parcial: saldo pendiente 260.000', reciboParcial.includes('$ 260.000'));
  await pg.screenshot({ path: SHOTS + '/recibo-parcial.png' });
  await pg.click('[data-cerrar]');
  await pg.waitForSelector('tr:has-text("Sarmiento 342") .badge:has-text("Parcial")');
  ok('queda Parcial', true);
  await filaSar.locator('[data-accion="cobrar"]').click();
  await pg.fill('#coMonto', '300000'); await pg.click('#coOk');
  ok('no deja cobrar más de lo que debe', (await pg.locator('#toast').innerText()).includes('más que lo que debe') && (await pg.locator('#coOk').count()) === 1);
  await pg.fill('#coAlq', '600000');
  ok('el alquiler del mes se puede cambiar (avisa que es solo este mes)', (await pg.inputValue('#coMonto')) === '300000' && (await pg.locator('#coAlqNota').innerText()).includes('Solo para este mes'));
  await pg.click('#coOk');
  await pg.waitForSelector('.receipt-box');
  const reciboFin = await pg.locator('.modal-box').innerText();
  ok('recibo del segundo pago: 300.000, cancela el saldo, total 600.000', reciboFin.includes('300.000 (cancela el saldo del mes)') && reciboFin.includes('$ 600.000') && reciboFin.includes('antes ya había pagado $ 300.000'));
  await pg.screenshot({ path: SHOTS + '/recibo-saldo.png' });
  await pg.click('[data-cerrar]');
  await pg.screenshot({ path: SHOTS + '/cobranzas.png', fullPage: true });
  await pg.click('[data-accion="recibos-del-mes"]');
  ok('avisa los contratos con actualización pendiente antes de imprimir', (await pg.locator('.modal-box').innerText()).includes('Belgrano 1234'));
  await pg.click('#rcOk');
  const docs = await pg.locator('#printArea .doc-page').count();
  ok(`recibos del mes: planilla + 2 por hoja (${docs} hojas para 4 alquileres)`, docs === 3 && (await impresiones()) === 3);
  await pg.click('tr:has-text("Güemes 120") [data-accion="deshacer-cobro"]');
  await pg.check('#dcTodos');
  await pg.click('#confirmarBtn');
  await pg.waitForSelector('tr:has-text("Güemes 120") [data-accion="cobrar"]');
  ok('deshacer cobro lo vuelve a pendiente', true);

  // ---------- buscador y ficha ----------
  await pg.fill('#buscadorGlobal', 'molina');
  await pg.waitForSelector('#resultados.show');
  await pg.click('#resultados .search-result:has-text("Sarmiento 340")'); // la persona va primero, y después su propiedad
  await pg.waitForSelector('.ficha-title:has-text("Sarmiento 340")');
  ok('buscador global encuentra la propiedad por el inquilino', true);
  await pg.click('.tab-btn:has-text("Cobros")');
  ok('ficha muestra el historial de cobros', (await pg.locator('tbody tr').count()) >= 1);

  // ---------- selector de personas con búsqueda ----------
  await ir('#/propiedades');
  await pg.click('[data-accion="nueva-propiedad"]');
  await pg.click('#prOwnerBuscar');
  const opcionesAntes = await pg.locator('.combo-lista.show .combo-op').count();
  await pg.type('#prOwnerBuscar', 'perez');
  ok(`buscar personas por descarte: ${opcionesAntes} → ${await pg.locator('.combo-lista.show .combo-op').count()} con "perez" (sin tilde)`, opcionesAntes > 1 && (await pg.locator('.combo-lista.show .combo-op').count()) === 1);
  await pg.keyboard.press('Enter');
  ok('Enter elige a Pérez, Carlos', (await pg.inputValue('#prOwnerBuscar')) === 'Pérez, Carlos' && (await pg.inputValue('#prOwner')) !== '');
  await cancelarYDescartar(pg);

  // ---------- borrar lo cargado por error (administrador) ----------
  await ir('#/personas');
  await pg.click('[data-accion="nueva-persona"]');
  await pg.fill('#peNombre', 'Error'); await pg.fill('#peApellido', 'Deprueba'); await pg.check('.peRol[value="Contacto"]');
  await pg.click('#peGuardar');
  await pg.waitForSelector('td:has-text("Deprueba")');
  await pg.click('td:has-text("Deprueba")');
  await pg.click('[data-accion="borrar-persona"]');
  await pg.click('#confirmarBtn');
  await pg.waitForSelector('td:has-text("Deprueba")', { state: 'detached' });
  ok('borra una persona cargada por error', true);
  await pg.click('td:has-text("Pérez, Carlos")');
  await pg.click('[data-accion="borrar-persona"]');
  ok('no deja borrar a un propietario con propiedades', (await pg.locator('#toast').innerText()).includes('No se puede borrar') && (await pg.locator('td:has-text("Pérez, Carlos")').count()) === 1);
  await pg.keyboard.press('Escape');
  await ir('#/contratos');
  await pg.click('tr:has-text("Sarmiento 342")');
  await pg.waitForSelector('.ficha-title:has-text("Sarmiento 342")');
  await pg.click('.tab-btn:has-text("Contrato")');
  await pg.click('[data-accion="borrar-contrato"]');
  await pg.waitForTimeout(500);
  ok('no deja borrar un contrato con cobros', (await pg.locator('#toast').innerText()).includes('tiene cobros'));
  await ir('#/contratos');
  await pg.click('tr:has-text("Güemes 120")');
  await pg.waitForSelector('.ficha-title:has-text("Güemes 120")');
  await pg.click('[data-accion="borrar-propiedad"]');
  ok('no deja borrar una propiedad con contrato', (await pg.locator('#toast').innerText()).includes('Borrá primero el contrato'));
  await pg.click('.tab-btn:has-text("Contrato")');
  await pg.click('[data-accion="borrar-contrato"]');
  await pg.click('#confirmarBtn');
  await pg.waitForTimeout(600);
  ok('borra un contrato sin cobros', !(await pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().contratos.some((c) => c.numero === '0172'); })));
  await pg.click('#toastUndo');
  await pg.waitForTimeout(600);
  ok('deshacer recupera el contrato borrado', await pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().contratos.some((c) => c.numero === '0172'); }));

  // ---------- importar el Excel de Arcomercial tal cual ----------
  await ir('#/importar');
  await pg.setInputFiles('#impArchivo', XLSX);
  await pg.waitForSelector('text=3. Vista previa');
  const tiles = await pg.locator('.stat-tile').allInnerTexts();
  ok('lee el .xlsx directo: 2 contratos, 0 errores — ' + tiles.join(' | ').replace(/\n/g, ' '), tiles[0].startsWith('2') && tiles[3].startsWith('0'));
  const previa = await pg.locator('#view').innerText();
  ok('tildes y Ñ intactas, mayúsculas a nombre propio, "/" = dos inquilinos', previa.includes('Albesa, María y Luque, Juan') && previa.includes('Peña, Ana'));
  ok('fechas del Excel bien leídas', previa.includes('1/3/2026') && previa.includes('28/2/2028'));
  ok('avisa que faltan las frecuencias y deja elegirla', previa.includes('Revisar aumento') && (await pg.locator('#impFrec').count()) === 1);
  await pg.selectOption('#impFrec', '4');
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: SHOTS + '/importar-xlsx.png', fullPage: true });
  await pg.click('[data-accion="importar-confirmar"]');
  await pg.click('#confirmarBtn');
  await pg.waitForSelector('.page-title:has-text("Contratos")');
  await pg.waitForSelector('td:has-text("472")');
  await pg.click('[data-valor="revisar"]');
  await pg.waitForTimeout(300);
  ok('filtro "Revisar aumento" con los 2 importados: ' + (await pg.locator('#view tbody tr').allInnerTexts()).join(' / ').replace(/\s+/g, ' '), (await pg.locator('#view tbody tr').count()) === 2);
  await pg.click('tr:has-text("472")');
  await pg.click('.tab-btn:has-text("Contrato")');
  ok('la ficha explica qué revisar', (await pg.locator('.note-banner').innerText()).includes('Revisar aumento'));
  await pg.click('[data-accion="editar-contrato"]');
  ok('se importó cada 4 meses', (await pg.inputValue('#ctFrec')) === '4');
  await pg.click('#ctGuardar');
  await pg.waitForTimeout(600);
  ok('al guardar el contrato se quita la marca', (await pg.locator('.note-banner').count()) === 0);

  // ---------- contrato en dólares ----------
  await ir('#/contratos');
  await pg.click('tr:has-text("473")');
  await pg.click('.tab-btn:has-text("Contrato")');
  await pg.click('[data-accion="editar-contrato"]');
  await pg.selectOption('#ctMoneda', 'USD');
  await pg.fill('#ctAlquiler', '1200');
  await pg.click('#ctGuardar');
  await pg.waitForTimeout(600);
  ok('contrato pasado a dólares y monto corregido desde Editar', (await pg.locator('.kv-value:has-text("US$ 1.200")').count()) === 1);
  await ir('#/cobranzas');
  const filaUsd = pg.locator('tr:has-text("Muñiz 45")');
  ok('cobranzas muestra el alquiler en dólares', (await filaUsd.locator('td.num').innerText()).includes('US$ 1.200'));
  ok('el administrador ve los totales separados por moneda', (await pg.locator('.stat-grid').innerText()).includes('+ US$'));
  await filaUsd.locator('[data-accion="cobrar"]').click();
  await pg.click('#coOk');
  await pg.waitForSelector('.receipt-box');
  const reciboUsd = await pg.locator('.modal-box').innerText();
  ok('recibo en dólares: "US$" y "dólares estadounidenses"', reciboUsd.includes('US$') && reciboUsd.includes('Mil doscientos dólares estadounidenses'));
  await pg.screenshot({ path: SHOTS + '/recibo-usd.png' });
  await pg.click('[data-cerrar]');

  // ---------- columnas de cobranzas ----------
  ok('cobranzas muestra N° y propietario', (await pg.locator('#view thead').innerText()).includes('PROPIETARIO') || (await pg.locator('#view thead').innerText()).includes('Propietario'));

  // ---------- actualizar contratos con una planilla corta ----------
  await ir('#/importar');
  await pg.click('[data-modo="actualizar"]');
  const [descarga] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-accion="importar-planilla"]')]);
  const planilla = await (await import('node:fs/promises')).readFile(await descarga.path(), 'utf8');
  ok('descarga la planilla de contratos para completar', planilla.includes('N° carpeta;Dirección;Inquilino;Monto actual') && planilla.includes('472;'));
  const csvAct = 'N°carpeta/contrato;Monto actual;Última actualización;Tipo de aumento: IPC,ICL, %, Personalizado\n472;700.000;01/09/2026;IPC\n9999;1000;;\n';
  await pg.setInputFiles('#actArchivo', { name: 'actualizar.csv', mimeType: 'text/csv', buffer: Buffer.from(csvAct) });
  await pg.waitForSelector('text=3. Vista previa de los cambios');
  const prevAct = await pg.locator('#view').innerText();
  ok('vista previa: 1 cambio, 1 error (N° inexistente), con antes → después', prevAct.includes('$ 700.000') && prevAct.includes('No hay ningún contrato cargado con el N° 9999') && (await pg.locator('.stat-tile').first().innerText()).startsWith('1'));
  await pg.screenshot({ path: SHOTS + '/actualizar.png', fullPage: true });
  ok('no deja aplicar sin elegir qué hacer con los que no tienen fecha', await pg.locator('[data-accion="importar-aplicar"]').isDisabled());
  await pg.selectOption('#actSinFecha', 'inicio-mes-aplicado');
  await pg.waitForTimeout(300);
  await pg.click('[data-accion="importar-aplicar"]');
  await pg.click('#confirmarBtn');
  await pg.waitForTimeout(800);
  const c472 = await pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().contratos.find((c) => c.numero === '472'); });
  ok('aplica: monto, IPC y próximo aumento = última + 4 meses', c472.alquilerActual === 700000 && c472.tipoAumento === 'IPC' && c472.proxAct === '2027-01-01');
  await pg.click('#toastUndo');
  await pg.waitForTimeout(800);
  const c472b = await pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().contratos.find((c) => c.numero === '472'); });
  ok('deshacer vuelve a los datos anteriores', c472b.alquilerActual === 696000 && c472b.proxAct === '2027-03-01');

  // ---------- honorarios desde la planilla ----------
  const contrato472 = () => pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().contratos.find((c) => c.numero === '472'); });
  const honAntes = JSON.stringify((await contrato472()).honorarios);
  const [descargaHon] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-accion="importar-planilla"]')]);
  const planillaHon = await (await import('node:fs/promises')).readFile(await descargaHon.path(), 'utf8');
  ok('la planilla trae los honorarios actuales', planillaHon.includes('Honorarios tipo;Honorarios valor') && planillaHon.split('\n').some((l) => l.startsWith('472;') && /;(Porcentaje|Fijo);[\d,]+\r?$/.test(l)));
  await pg.setInputFiles('#actArchivo', { name: 'honorarios.csv', mimeType: 'text/csv', buffer: Buffer.from('N° carpeta;Honorarios tipo;Honorarios valor\n472;fijo;25.000\n') });
  await pg.waitForSelector('text=3. Vista previa de los cambios');
  const prevHon = await pg.locator('#view').innerText();
  ok('vista previa de honorarios con antes → después', prevHon.includes('5%') && prevHon.includes('monto fijo $ 25.000'));
  await pg.selectOption('#actSinFecha', 'no');
  await pg.click('[data-accion="importar-aplicar"]');
  await pg.click('#confirmarBtn');
  const hon = await cuandoSeVea(async () => JSON.stringify((await contrato472()).honorarios), (h) => h !== honAntes);
  ok('aplica los honorarios nuevos', hon === '{"tipo":"fijo","valor":25000}');
  await pg.click('#toastUndo');
  const honVuelta = await cuandoSeVea(async () => JSON.stringify((await contrato472()).honorarios), (h) => h === honAntes);
  ok('deshacer devuelve los honorarios anteriores', honVuelta === honAntes);

  // ---------- cambio de moneda desde la planilla: bloquea los que tienen historia, aplica los demás ----------
  const contratoDe = (num) => pg.evaluate(async (n) => { const m = await import('/src/services/datos.js'); return m.datos().contratos.find((c) => c.numero === n); }, num);
  await pg.setInputFiles('#actArchivo', { name: 'moneda.csv', mimeType: 'text/csv', buffer: Buffer.from('N° carpeta;Moneda\n0151;Dólares\n472;Dólares\n') });
  await pg.waitForSelector('text=Contratos que cambian');
  const prevMon = await pg.locator('#view').innerText();
  ok('Importar bloquea cambio de moneda con cobros en la vista previa y deja pasar el otro',
    prevMon.includes('N° 0151') && prevMon.includes('No se puede cambiar la moneda') && prevMon.includes('cobros')
    && (await pg.locator('.stat-tile').first().innerText()).startsWith('1'));
  await pg.selectOption('#actSinFecha', 'no');
  await pg.click('[data-accion="importar-aplicar"]');
  await pg.click('#confirmarBtn');
  const c472Usd = await cuandoSeVea(() => contratoDe('472'), (c) => c?.moneda === 'USD');
  ok('Importar aplica el cambio de moneda solo al contrato sin historia (0151 queda en pesos)',
    c472Usd.moneda === 'USD' && ((await contratoDe('0151')).moneda || 'ARS') === 'ARS');
  await pg.click('#toastUndo');
  const c472Ars = await cuandoSeVea(() => contratoDe('472'), (c) => (c?.moneda || 'ARS') === 'ARS');
  ok('deshacer devuelve la moneda anterior del contrato sin historia', (c472Ars.moneda || 'ARS') === 'ARS');

  // ---------- WhatsApp: web o aplicación, por computadora ----------
  await ir('#/configuracion');
  await pg.selectOption('#cfgWhatsapp', 'app');
  await ir('#/aumentos?ver=todos');
  await pg.locator('tr:has-text("Belgrano 1234") [data-accion="whatsapp-aumento"]').click();
  ok('con "aplicación" abre WhatsApp de escritorio', (await pg.evaluate(() => window.__abiertos.at(-1))).startsWith('whatsapp://send?phone=5491122117765'));

  // ---------- contrato vencido sin renovar ----------
  await ir('#/contratos');
  await pg.click('#view tr:has-text("0149")');
  await pg.click('.tab-btn:has-text("Contrato")');
  await pg.click('[data-accion="editar-contrato"]');
  await pg.fill('#ctFin', '01/10/2026');
  await pg.click('#ctGuardar');
  await pg.waitForTimeout(600);
  ok('la ficha avisa que el contrato está vencido', (await pg.locator('.note-banner').first().innerText()).includes('Contrato vencido el 1/10/2026'));
  await ir('#/');
  ok('Inicio avisa los contratos vencidos y por vencer', /contratos? vencidos?\s+sin renovar ni finalizar/.test(await pg.locator('#avisoContratos').innerText()));
  await pg.click('#view [data-nav="/contratos?filtro=porvencer"]');
  await pg.waitForSelector('.pill.active:has-text("Vencidos y por vencer")');
  ok('lista de vencidos y por vencer con el 0149 primero', (await pg.locator('#view tbody tr').first().innerText()).includes('0149') && (await pg.locator('#view tbody tr').first().innerText()).includes('Vencido'));
  await ir('#/cobranzas');
  ok('el contrato vencido se sigue cobrando, marcado', (await pg.locator('#view tr:has-text("Sarmiento 340")').innerText()).includes('contrato vencido el 1/10/2026'));

  // ---------- deudores ----------
  const mesPasado = await pg.evaluate(async () => { const f = await import('/src/domain/formato.js'); const h = new Date(); const p = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}`; return { per: f.prevPeriodo(p), etiqueta: f.periodoLabel(f.prevPeriodo(p)) }; });
  await ir('#/contratos');
  await pg.click('#view tr:has-text("0154")');
  await pg.click('.tab-btn:has-text("Contrato")');
  await pg.click('[data-accion="editar-contrato"]');
  await pg.selectOption('#ctDeuda', mesPasado.per);
  await pg.click('#ctGuardar');
  await pg.waitForTimeout(600);
  await ir('#/deudores');
  const filaDeuda = pg.locator('#view tr:has-text("Belgrano 1234")');
  ok('Deudores lista al que debe el mes pasado: ' + (await filaDeuda.innerText()).replace(/\s+/g, ' '), (await filaDeuda.locator(`[data-nav*="p=${mesPasado.per}"]`).count()) === 1);
  await filaDeuda.locator('[data-accion="whatsapp-deuda"]').click();
  const waDeuda = decodeURIComponent(await pg.evaluate(() => window.__abiertos.at(-1)));
  ok('WhatsApp de reclamo con el mes y el monto', waDeuda.includes('1122117765') && waDeuda.includes(mesPasado.etiqueta) && waDeuda.includes('pendiente de pago'));
  await pg.screenshot({ path: SHOTS + '/deudores.png', fullPage: true });
  await filaDeuda.locator(`[data-nav*="p=${mesPasado.per}"]`).click();
  await pg.waitForSelector('.page-title:has-text("Cobranzas")');
  ok('tocar el mes lleva a Cobranzas de ese mes, filtrado', (await pg.locator('#view').innerText()).includes(mesPasado.etiqueta) && (await pg.locator('#view tbody tr').count()) === 1);
  await pg.click('#view [data-accion="cobrar"]');
  await pg.click('#coOk');
  await pg.waitForSelector('.receipt-box');
  await pg.click('[data-cerrar]');
  await ir('#/deudores');
  ok('al cobrarlo, ese mes sale de Deudores', (await pg.locator(`#view tr:has-text("Belgrano 1234") [data-nav*="p=${mesPasado.per}"]`).count()) === 0);
  await ir('#/');
  ok('Inicio muestra inquilinos con deuda', (await pg.locator('.stat-grid').innerText()).includes('Inquilinos con deuda'));

  // ---------- ordenar listas y mes del contrato ----------
  await ir('#/cobranzas');
  await pg.selectOption('#ordenLista', 'numero');
  await pg.waitForTimeout(300);
  const nros = (await pg.locator('#view tbody tr td:first-child').allInnerTexts()).map((t) => t.split('\n')[0].trim());
  const ordenados = [...nros].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  ok('Cobranzas ordenada por N° de carpeta: ' + nros.join(', '), nros.length > 2 && nros.join() === ordenados.join());
  await ir('#/contratos');
  await ir('#/cobranzas');
  ok('el orden elegido se recuerda al volver', (await pg.inputValue('#ordenLista')) === 'numero');
  ok('Cobranzas muestra el mes del contrato', /mes \d+ de \d+/.test(await pg.locator('#view tbody').innerText()));
  await pg.locator('#view tr:has-text("Sarmiento 342") [data-accion="ver-recibo"]').click();
  await pg.waitForSelector('#modalOverlay.show .receipt-box');
  ok('el recibo dice qué mes del contrato es', /Mes \d+ de \d+ del contrato/.test(await pg.locator('#modalOverlay.show .receipt-box').innerText()));
  await pg.screenshot({ path: SHOTS + '/recibo-mes.png' });
  await pg.click('#modalOverlay.show [data-cerrar]');
  await ir('#/contratos');
  await pg.selectOption('#ordenLista', 'inquilino');
  await pg.waitForTimeout(300);
  ok('Contratos se puede ordenar por inquilino', (await pg.inputValue('#ordenLista')) === 'inquilino');
  await pg.click('#view tr:has-text("0172")');
  await pg.click('.tab-btn:has-text("Contrato")');
  ok('la ficha del contrato dice qué mes está cursando', /Mes \d+ de 24 \(este mes\)/.test(await pg.locator('.kv-grid').innerText()));
  await pg.screenshot({ path: SHOTS + '/mes-contrato.png', fullPage: true });

  // ---------- contrato sin aumento: cada 24 meses ----------
  await ir('#/contratos');
  await pg.click('#view tr:has-text("473")');
  await pg.click('.tab-btn:has-text("Contrato")');
  await pg.click('[data-accion="editar-contrato"]');
  await pg.selectOption('#ctFrec', '24');
  await pg.click('#ctGuardar');
  await pg.waitForTimeout(600);
  const c473 = await pg.evaluate(async () => { const m = await import('/src/services/datos.js'); return m.datos().contratos.find((c) => c.numero === '473'); });
  ok('cada 24 meses: el próximo aumento pasa al final del contrato (' + c473.proxAct + ')', c473.frecuencia === 24 && c473.proxAct === '2027-06-01');

  // ---------- copia de seguridad ----------
  await ir('#/');
  ok('Inicio recuerda hacer la copia de seguridad', (await pg.locator('#view').innerText()).includes('Copia de seguridad:'));
  await ir('#/configuracion');
  const bajadas = [];
  pg.on('download', (dl) => bajadas.push(dl));
  await pg.click('#cfgCopia');
  for (let i = 0; i < 40 && bajadas.length < 2; i++) await pg.waitForTimeout(250);
  const nombres = bajadas.map((b) => b.suggestedFilename()).sort();
  ok('descarga 2 archivos: ' + nombres.join(', '), nombres.length === 2 && nombres[0].endsWith('.json') && nombres[1].endsWith('.xlsx'));
  const fsx = await import('node:fs/promises');
  const copia = JSON.parse(await fsx.readFile(await bajadas.find((b) => b.suggestedFilename().endsWith('.json')).path(), 'utf8'));
  ok(`la copia completa trae todo: ${copia.contratos.length} contratos, ${copia.pagos.length} cobros, ${copia.personas.length} personas`, copia.contratos.length >= 6 && copia.pagos.length >= 2 && copia.personas.length >= 8 && copia.propiedades.length >= 6);
  const xlsx = await fsx.readFile(await bajadas.find((b) => b.suggestedFilename().endsWith('.xlsx')).path());
  ok('el Excel es un .xlsx válido', xlsx.length > 2000 && xlsx.subarray(0, 2).toString() === 'PK');
  await pg.waitForTimeout(300);
  ok('queda anotada la fecha de la última copia', (await pg.locator('#view').innerText()).includes('Última copia en esta computadora'));
  await ir('#/');
  ok('con la copia hecha, Inicio deja de recordarla', !/copia de seguridad/i.test(await pg.locator('#view').innerText()));

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await b.close();
} finally {
  vite.kill();
}
