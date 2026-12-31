// Deshacer, segunda parte: meses viejos, avisar si ya está liquidado, por qué no se puede y deshacer una renovación.
// Datos ficticios de la semilla; reloj fijo: 15/12/2026.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5252 });
const VENTANA = '#modalOverlay.show #ventanaDeshacer';
try {
  const admin = await app.nueva('admin');
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '');
  const documento = (coleccion, id) => admin.evaluate(async ([c, i]) => (await import('/src/services/datos.js')).leerDelServidor(c, i), [coleccion, id]);
  const fila = (pg, numero) => pg.locator(`#view tr:has(td.c-num:has-text("${numero}"))`);
  const esperar = (pg, sel) => pg.waitForSelector(sel, { timeout: 8000 });

  // ---------- un mes anterior a los que se leen siempre ----------
  await escribir('pagos/con07_2025-03', { contractId: 'con07', periodo: '2025-03', moneda: 'ARS', importe: 400000, expensas: 0, servicios: 0, vencimiento: '2025-03-10', pagado: 400000, estado: 'Pagado', fechaPago: '2025-03-05', medio: 'Efectivo', cobros: [{ monto: 400000, fecha: '2025-03-05', medio: 'Efectivo' }], creadoPor: 'x', actualizadoPor: 'x' });
  const leidos = () => admin.evaluate(async () => (await import('/src/services/datos.js')).datos().pagos.filter((p) => p.periodo < '2025-06').length);
  await ir(admin, '#/cobranzas?p=2026-12');
  ok('en el uso normal ese mes no se lee', (await leidos()) === 0);
  // se mira todo lo que se dibuja desde que se entra: en ningún momento figura impago
  await admin.evaluate(() => { window.vistos = []; new MutationObserver(() => window.vistos.push(document.querySelector('#view .page-title, #view h1')?.innerText + ' ' + ([...document.querySelectorAll('#view tr')].find((x) => x.querySelector('td.c-num')?.innerText.includes('107'))?.innerText || ''))).observe(document.querySelector('#view'), { childList: true, subtree: true }); });
  await ir(admin, '#/cobranzas?p=2025-03');
  const viejo = await cuandoSeVea(() => texto(admin, '#view tr:has(td.c-num:has-text("107"))'), (t) => t.includes('Pagado'));
  ok('un mes viejo ya cobrado figura pagado: ' + viejo, viejo.includes('Pagado') && !viejo.includes('Pendiente'));
  ok('y mientras se leía no figuró impago', await admin.evaluate(() => window.vistos.length > 0 && window.vistos.every((t) => !/Pendiente|Vencido/.test(t))));
  await fila(admin, '107').locator('[data-accion="deshacer-cobro"]').click();
  await esperar(admin, VENTANA);
  await admin.click('#confirmarBtn');
  const deshecho = await cuandoSeVea(() => documento('pagos', 'con07_2025-03'), (p) => p.cobros.length === 0);
  ok('y se puede deshacer', deshecho.cobros.length === 0 && deshecho.pagado === 0);
  await cuandoSeVea(() => texto(admin, '#view tr:has(td.c-num:has-text("107"))'), (t) => !t.includes('Pagado'));
  await admin.click('#toastUndo');
  await cuandoSeVea(() => texto(admin, '#view tr:has(td.c-num:has-text("107"))'), (t) => t.includes('Pagado'));
  await ir(admin, '#/deudores');
  ok('al salir se suelta', (await leidos()) === 0);

  // ---------- deshacer una renovación ----------
  const renovar = async () => {
    await ir(admin, '#/propiedades/pro07?tab=contrato');
    await admin.click('[data-accion="editar-contrato"]');
    await admin.fill('#ctFin', '31/10/2028');
    await admin.fill('#ctAlquiler', '520000');
    await admin.click('#ctGuardar');
    await admin.waitForSelector('#modalOverlay.show', { state: 'detached' });
    await esperar(admin, '#view tr:has-text("Renovación")');
  };
  const datosDe = async () => { const c = await documento('contratos', 'con07'); return [c.fin, c.alquilerActual, c.proxAct, (c.historial || []).length].join(' '); };
  const antes = await datosDe();
  await renovar();
  const BOTON = '#view [data-accion="deshacer-renovacion"]';
  await admin.click(BOTON, { timeout: 8000 });
  await esperar(admin, '#ventanaRenovacion');
  let t = await texto(admin, '#ventanaRenovacion');
  ok('la ventana dice cómo queda: ' + t, ['$ 520.000', '$ 400.000', '31/10/2028', '31/10/2026', '107'].every((x) => t.includes(x)));
  await admin.click('#reOk');
  ok('vuelven la fecha de fin, el alquiler y la próxima actualización: ' + antes, (await cuandoSeVea(datosDe, (x) => x === antes)) === antes);
  await admin.click('#toastUndo');
  ok('y el Deshacer del aviso la restaura', (await cuandoSeVea(datosDe, (x) => x.startsWith('2028-10-31 520000'))).startsWith('2028-10-31 520000'));

  const emp = await app.nueva('empleado', new Date());
  await ir(emp, '#/propiedades/pro07?tab=contrato');
  await emp.click('#view tr:has-text("Renovación") .por-que-no', { timeout: 8000 });
  t = await texto(emp, '#toast');
  ok('el empleado ve por qué no puede: ' + t, t.includes('la deshace el administrador') && (await emp.locator(BOTON).count()) === 0);

  // con un mes renovado ya cobrado
  const cobrar = async (numero, periodo, monto) => {
    await ir(admin, `#/cobranzas?p=${periodo}`);
    await fila(admin, numero).locator('[data-accion="cobrar"]').click();
    await admin.waitForSelector('#coOk');
    await admin.fill('#coMonto', String(monto));
    await admin.selectOption('#coCuenta', 'cta1');
    await admin.click('#coOk');
    await admin.waitForSelector('.receipt-print');
    await cerrarVentana(admin);
  };
  await cobrar('107', '2026-11', 100000);
  await ir(admin, '#/propiedades/pro07?tab=contrato');
  await admin.click(BOTON);
  await esperar(admin, '#ventanaRenovacion');
  t = await texto(admin, '#ventanaRenovacion');
  ok('con un mes renovado cobrado no se puede, y dice cuál: ' + t, t.includes('noviembre 2026') && (await admin.locator('#reOk').count()) === 0);
  await cerrarVentana(admin);

  // ---------- un cobro que ya está liquidado ----------
  await ir(admin, '#/propietarios/per03');
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista');
  await cerrarVentana(admin);
  await ir(admin, '#/cobranzas?p=2026-11');
  await fila(admin, '107').locator('[data-accion="deshacer-cobro"]').click();
  await esperar(admin, VENTANA);
  t = await texto(admin, '#dcLiquidado');
  ok('avisa el número, si está pagada y qué pasa con el saldo: ' + t, /liquidación (N° )?\d+/.test(t) && t.includes('todavía no se pagó') && t.includes('baja $ 95.000') && t.includes('próxima'));
  await admin.click('#confirmarBtn');
  const p = await cuandoSeVea(() => documento('pagos', 'con07_2026-11'), (x) => x.cobros.length === 0);
  ok('y se puede deshacer igual: noviembre debe entero', p.cobros.length === 0 && p.importe === 520000 && p.pagado === 0);
  const l = await admin.evaluate(async () => (await (await import('/src/services/datos.js')).leerTodo()).liquidaciones.find((x) => x.ownerId === 'per03'));
  ok('la liquidación emitida no cambia', l.estado === 'Emitida' && l.movimientos.length > 0);

  // una renovación de antes, que no guardó cómo estaba
  await admin.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    const c = await m.leerDelServidor('contratos', 'con07');
    await m.actualizar('contratos', 'con07', { historial: c.historial.map(({ antes: _, ...x }) => x) });
  });
  await ir(admin, '#/propiedades/pro07?tab=contrato');
  await cuandoSeVea(() => admin.evaluate(async () => (await import('/src/services/datos.js')).datos().contratos.find((x) => x.id === 'con07').historial.some((x) => x.antes)), (x) => !x);
  await admin.click(BOTON);
  await esperar(admin, '#reFin');
  ok('en una vieja pide la fecha de fin, con la probable puesta', (await admin.inputValue('#reFin')) === '31/10/2026');
  await admin.fill('#reFin', '30/09/2026');
  await admin.click('#reOk');
  t = await cuandoSeVea(() => texto(admin, '#toast'), (x) => x.includes('octubre'));
  ok('con otra fecha, vuelve a mirar los cobros: ' + t, t.includes('octubre 2026'));
  await admin.fill('#reFin', '31/10/2026');
  await admin.click('#reOk');
  ok('y con la correcta se deshace', (await cuandoSeVea(datosDe, (x) => x.startsWith('2026-10-31 400000'))).startsWith('2026-10-31 400000'));

  // ---------- un gasto que ya está liquidado ----------
  await ir(admin, '#/propietarios/per01');
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista');
  await cerrarVentana(admin);
  await ir(admin, '#/gastos?p=2026-12');
  await admin.click('[data-accion="anular-gasto"][data-id="gas01"]');
  await esperar(admin, '#modalOverlay.show #confirmarBtn');
  t = await texto(admin, '#modalOverlay.show');
  ok('un gasto liquidado lo avisa antes de anular: ' + t, /liquidación (N° )?\d+/.test(t) && t.includes('sube $ 18.500'));
  await cerrarVentana(admin);

  // ---------- por qué no se puede, como empleado y en el celular ----------
  await emp.setViewportSize({ width: 390, height: 800 });
  await ir(emp, '#/gastos?p=2026-12');
  const signo = emp.locator('#view tr:has-text("Factura de luz") .por-que-no');
  await signo.click({ timeout: 8000 });
  t = await texto(emp, '#toast');
  ok('el gasto de otra persona dice por qué y quién puede: ' + t, t.includes('Lo cargó otra persona') && t.includes('administrador'));
  const caja = await signo.boundingBox();
  ok('se puede tocar con el dedo', caja.width >= 44 && caja.height >= 44);
  ok('sin desborde al costado', await emp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
