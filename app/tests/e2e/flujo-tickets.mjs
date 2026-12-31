// Tickets: cada guardado deja uno, en el mismo lote, y la pantalla que los muestra. Los ejemplos A a D del pedido.
// Datos ficticios de la semilla. El reloj es el real: el ticket lleva la hora del servidor.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok, quieta } from './semilla.mjs';

const app = await arrancar({ puerto: 5258 });
const VENTANA = '#modalOverlay.show #ventanaTicket';
try {
  const emp = await app.nueva('empleado', new Date());
  const admin = await app.nueva('admin', new Date());
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '');
  const todos = () => admin.evaluate(async () => (await (await import('/src/services/tickets.js')).leerTickets({}, { cuantos: 200 })).tickets.map(({ en, ...t }) => t));
  const de = async (accion) => (await todos()).filter((t) => t.accion === accion);
  const fila = (pg, numero) => pg.locator(`#view tr:has(td.c-num:has-text("${numero}"))`);
  const enLista = (pg, accion) => pg.locator(`#tkLista tr[data-ticket="${accion}"]`);
  const verTickets = async (pg, qs = '') => { await ir(pg, '#/inicio'); await ir(pg, '#/tickets' + qs); };
  const abrir = async (pg, accion) => { await enLista(pg, accion).first().click(); await pg.waitForSelector(VENTANA); return texto(pg, VENTANA); };
  const abrirCobro = async (numero, periodo, monto) => {
    await ir(emp, `#/cobranzas?p=${periodo}`);
    await fila(emp, numero).locator('[data-accion="cobrar"]').click();
    await emp.waitForSelector('#coOk');
    await emp.fill('#coMonto', String(monto));
    await emp.selectOption('#coCuenta', 'cta1');
  };

  await ir(emp, '#/tickets');
  ok('sin nada cargado, lo dice', (await texto(emp, '#view')).includes('Hoy todavía no cargaste nada'));
  ok('mirar no dejó ningún ticket', (await todos()).length === 0);

  // ---------- A. cobrar y deshacer, con doble clic ----------
  await abrirCobro('107', '2026-11', 400000);
  await emp.dblclick('#coOk');
  await emp.waitForSelector('.receipt-print');
  await cerrarVentana(emp);
  const cobros = await cuandoSeVea(() => de('cobro'), (l) => l.length > 0);
  ok('A: un cobro con doble clic, un solo ticket', cobros.length === 1);
  const A = cobros[0] || {};
  ok('A: dice quién, qué, de qué mes, cuánto y en qué cuenta: ' + JSON.stringify([A.nombre, A.hizo, A.periodo, A.plata]), A.nombre === 'Laura' && A.hizo === 'Cobró alquiler' && A.periodo === '2026-11' && A.plata?.length === 1 && A.plata[0].monto === 400000 && A.plata[0].cuenta === 'Caja chica');
  await fila(emp, '107').locator('[data-accion="deshacer-cobro"]').click();
  await emp.waitForSelector('#ventanaDeshacer');
  ok('el motivo se ofrece y no hace falta', (await emp.locator('#motivos [data-motivo]').count()) === 6 && (await emp.locator('#confirmarBtn').isEnabled()));
  await emp.click('#motivos [data-motivo="Importe mal"]');
  await emp.click('#confirmarBtn');
  const B = (await cuandoSeVea(() => de('cobro-deshacer'), (l) => l.length > 0))[0] || {};
  ok('A: al deshacerlo, otro ticket que nombra al primero, con su motivo: ' + JSON.stringify([B.anula, B.motivo]), B.anula?.[0] === A.id && B.motivo === 'Importe mal');
  await verTickets(emp);
  ok('Mi día muestra los dos, el último arriba', (await emp.locator('#tkLista tbody tr').evaluateAll((l) => l.map((x) => x.dataset.ticket))).join() === 'cobro-deshacer,cobro');
  ok('el cobro se ve como deshecho', (await enLista(emp, 'cobro').innerText()).includes('deshecho'));
  let t = await abrir(emp, 'cobro');
  ok('y dice quién lo deshizo: ' + t, t.includes('Lo deshizo Laura') && t.includes(B.id) && t.includes('$ 400.000'));
  await emp.click(`${VENTANA} [data-accion="ver-ticket"]`);
  await emp.waitForSelector(`[data-codigo="${B.id}"]`);
  ok('de uno se pasa al otro', (await texto(emp, VENTANA)).includes(A.id));
  await emp.click(`${VENTANA} a:has-text("Los Jazmines")`);
  ok('y a la propiedad', await cuandoSeVea(() => emp.evaluate(() => location.hash), (h) => h.includes('/propiedades/pro07')) === '#/propiedades/pro07');

  // ---------- B. editar un contrato ----------
  const editar = async (cambios) => {
    await ir(admin, '#/propiedades/pro07?tab=contrato');
    await admin.click('[data-accion="editar-contrato"]');
    for (const [id, v] of Object.entries(cambios)) await admin.fill(id, v);
    await admin.click('#ctGuardar');
    await admin.waitForSelector('#modalOverlay.show', { state: 'detached' });
  };
  await editar({ '#ctAlquiler': '450000', '#ctDia': '5' });
  const C = await cuandoSeVea(() => de('contrato-editar'), (l) => l.length > 0);
  ok('B: esos dos cambios y ningún otro: ' + JSON.stringify(C[0]?.cambios), C.length === 1 && JSON.stringify(C[0].cambios) === JSON.stringify([{ campo: 'Vence cada mes el día', antes: '10', ahora: '5' }, { campo: 'Alquiler actual', antes: '$ 400.000', ahora: '$ 450.000' }]));
  await editar({});
  await admin.waitForTimeout(800);
  ok('guardar sin cambiar nada no deja ticket', (await de('contrato-editar')).length === 1);

  // ---------- C. de caja chica al banco ----------
  await ir(admin, '#/caja/cta1');
  await admin.click('#view [data-accion="transferir"]');
  await admin.waitForSelector('#trOrigen');
  await admin.selectOption('#trDestino', 'cta3');
  await admin.selectOption('#trModo', 'monto');
  await admin.selectOption('#trTitular', 'prop:per01');
  await admin.fill('#trMonto', '100000');
  await admin.click('#trOk');
  await admin.waitForSelector('#trResumen');
  await admin.click('#modalOverlay.show .btn-primary');
  const D = await cuandoSeVea(() => de('transferencia'), (l) => l.length > 0);
  ok('C: un solo ticket con las dos cuentas: ' + JSON.stringify(D[0]?.plata), D.length === 1 && D[0].plata.length === 2 && D[0].plata.every((p) => p.monto === 100000) && D[0].plata.map((p) => p.cuenta).join().includes('Caja chica') && D[0].plata.map((p) => p.sentido).sort().join() === 'entro,salio');

  // ---------- D. borrar una persona ----------
  await escribir('personas/perX', { nombre: 'Error', apellido: 'De Carga', roles: ['Inquilino'] });
  await ir(admin, '#/personas');
  await admin.locator('#view tr:has-text("De Carga")').click();
  await admin.click('[data-accion="borrar-persona"]');
  await admin.click('#confirmarBtn');
  const E = (await cuandoSeVea(() => de('persona-borrar'), (l) => l.length > 0))[0] || {};
  ok('D: conserva su nombre y quién la borró: ' + JSON.stringify([E.nombre, E.sobre]), E.sobre?.[0]?.nombre === 'Error De Carga' && E.por === 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await verTickets(admin);
  await abrir(admin, 'persona-borrar');
  ok('D: sin enlace, porque ya no existe', (await admin.locator(`${VENTANA} a`).count()) === 0 && (await texto(admin, VENTANA)).includes('Error De Carga'));
  await cerrarVentana(admin);

  // ---------- un guardado que falla no deja ticket ----------
  const antes = (await todos()).length;
  const falla = await emp.evaluate(async () => {
    const { actualizarUsuario } = await import('/src/services/usuarios.js');
    try { await actualizarUsuario('empleadaRed1', { rol: 'admin' }, { rol: 'empleado' }); return 'guardó'; } catch (e) { return e.code; }
  });
  ok('lo que la base rechaza no deja ticket: ' + falla, falla === 'permission-denied' && (await todos()).length === antes);

  // ---------- sin conexión ----------
  await abrirCobro('103', '2026-10', 90000);
  await emp.context().setOffline(true);
  await emp.click('#coOk');
  await emp.waitForSelector('text=Revisá la conexión', { timeout: 60000 });
  ok('sin conexión no queda ticket', (await todos()).length === antes);
  await emp.context().setOffline(false);
  await cuandoSeVea(async () => { if (await emp.locator('#coOk:not([disabled])').count()) await emp.click('#coOk'); await emp.waitForTimeout(1500); return emp.locator('.receipt-print').count(); }, (n) => n > 0);
  ok('al volver, un cobro y un ticket', (await cuandoSeVea(() => de('cobro'), (l) => l.length > 1)).length === 2);

  // ---------- imprimir el recibo y abrir WhatsApp ----------
  await emp.locator('#modalOverlay.show button:has-text("Imprimir")').first().click();
  ok('imprimir el recibo deja ticket', (await cuandoSeVea(async () => (await todos()).filter((x) => x.trabajo === 'recibos'), (l) => l.length > 0)).length >= 1);
  await cerrarVentana(emp);

  // ---------- quién ve qué ----------
  await ir(admin, '#/caja/cta1');
  await admin.click('#view [data-accion="transferir"]');
  await admin.waitForSelector('#trOrigen');
  await admin.selectOption('#trDestino', 'cta2');
  await admin.selectOption('#trModo', 'monto');
  await admin.selectOption('#trTitular', 'prop:per01');
  await admin.fill('#trMonto', '50000');
  await admin.click('#trOk');
  await admin.waitForSelector('#trResumen');
  await admin.click('#modalOverlay.show .btn-primary');
  const reservado = (await cuandoSeVea(() => de('transferencia'), (l) => l.length > 1))[0];
  ok('lo que toca la caja grande es solo del administrador', reservado.soloAdmin === true);
  await verTickets(emp, '?por=todos&desde=todo');
  ok('el empleado ve lo de todos, menos lo reservado', (await enLista(emp, 'contrato-editar').count()) === 1 && (await enLista(emp, 'transferencia').count()) === 1 && !(await texto(emp, '#view')).includes('Caja grande'));
  ok('y entra ahí sin contadores ni avisos', (await emp.locator('#view .badge:not(.badge-neutral)').count()) === 0);
  await emp.fill('#tkTexto', reservado.id);
  await emp.keyboard.press('Enter');
  await quieta(emp);
  ok('ni buscándolo por su código', (await texto(emp, '#view')).includes('Ningún ticket con eso'));

  // ---------- filtros y buscador ----------
  await verTickets(admin);
  ok('el administrador ve todos', (await enLista(admin, 'transferencia').count()) === 2 && (await enLista(admin, 'cobro').count()) === 2);
  await admin.check('#tkPlata'); await quieta(admin);
  ok('solo los que movieron plata', (await enLista(admin, 'contrato-editar').count()) === 0 && (await enLista(admin, 'cobro').count()) === 2);
  await admin.selectOption('#tkTrabajo', 'caja'); await quieta(admin);
  ok('por tipo', (await admin.locator('#tkLista tbody tr').count()) === 2 && (await enLista(admin, 'transferencia').count()) === 2);
  await verTickets(admin);
  await admin.selectOption('#tkPersona', 'empleadaRed1'); await quieta(admin);
  ok('por persona', (await enLista(admin, 'cobro').count()) === 2 && (await enLista(admin, 'transferencia').count()) === 0);
  await verTickets(admin, '?hasta=2026-01-01');
  ok('por fechas', (await admin.locator('#tkLista').count()) === 0 && (await texto(admin, '#tkSub')).includes('hasta el 01/01/2026'));
  await verTickets(admin);
  for (const [q, accion] of [[A.id, 'cobro'], ['107', 'contrato-editar'], ['jazmines', 'cobro'], ['de carga', 'persona-borrar']]) {
    await admin.fill('#tkTexto', q);
    await admin.keyboard.press('Enter');
    await quieta(admin);
    ok(`busca "${q}"`, (await enLista(admin, accion).count()) > 0);
  }
  ok('y dice en qué fechas busca: ' + await texto(admin, '#tkSub'), /desde el \d\d\/\d\d\/\d{4}/.test(await texto(admin, '#tkSub')));

  // ---------- de a 50 ----------
  for (let i = 0; i < 60; i++) {
    await escribir(`tickets/T-ZZZZ${'23456789'[Math.floor(i / 8)]}${'23456789'[i % 8]}`, { por: 'empleadaRed1', nombre: 'Laura', en: { __ts: new Date(Date.UTC(2026, 0, 1, 12, i)).toISOString() }, trabajo: 'personas', accion: 'persona-editar', soloAdmin: false, movioPlata: false,
      contratos: [], propiedades: [], personas: [], docs: ['personas/x' + i], anulaDocs: [], datos: JSON.stringify({ hizo: 'Editó una persona', plata: [], cambios: [], sobre: [{ que: 'Persona', id: 'x' + i, nombre: 'Prueba ' + i }] }) });
  }
  await verTickets(admin, '?hasta=2026-01-31');
  const filas = () => admin.locator('#tkLista tbody tr').count();
  ok('se ven de a 50', (await filas()) === 50 && (await texto(admin, '#tkLista tbody tr')).includes('Prueba 59'));
  await admin.click('#tkMas'); await quieta(admin);
  ok('y "Ver más" trae el resto, sin repetir', (await filas()) === 60 && (await admin.locator('#tkMas').count()) === 0);

  // ---------- desde las fichas ----------
  const deAlgo = (pg) => pg.locator('#tkLista tbody tr').count();
  await ir(emp, '#/propiedades/pro07?tab=contrato');
  await emp.click('#view [data-nav="/tickets?ct=con07"]'); await quieta(emp);
  ok('"Ver tickets" del contrato: solo los suyos, de cualquier día y persona: ' + await texto(emp, '#tkDe'), (await texto(emp, '#tkDe')).includes('contrato N° 107') && (await deAlgo(emp)) === (await todos()).filter((x) => x.contratos.includes('con07') && !x.soloAdmin).length);
  await ir(emp, '#/propiedades/pro07');
  await emp.click('#view [data-nav="/tickets?pr=pro07"]'); await quieta(emp);
  ok('el de la propiedad', (await texto(emp, '#tkDe')).includes('Los Jazmines') && (await deAlgo(emp)) > 0);
  await emp.click('[data-accion="tickets-sin-ficha"]'); await quieta(emp);
  ok('y se puede salir de ese filtro', (await emp.locator('#tkDe').count()) === 0);
  await ir(emp, '#/personas');
  await emp.locator('#view [data-accion="ver-persona"]').first().click();
  await emp.click('#peFichas [data-nav^="/tickets?pe="]'); await quieta(emp);
  ok('el de la persona, desde su ficha: ' + await texto(emp, '#tkDe'), (await texto(emp, '#tkDe')).startsWith('Solo los de:'));

  // ---------- Excel ----------
  await verTickets(admin, '?tr=contratos');
  const { readSheet } = await import('read-excel-file/node');
  const bajar = async () => { const [a] = await Promise.all([admin.waitForEvent('download'), admin.click('[data-accion="tickets-excel"]')]); return [a, await readSheet(await a.path())]; };
  const [archivo, hoja] = await bajar();
  ok(`el Excel trae lo filtrado y nada más: ${hoja.length - 1} (${archivo.suggestedFilename()})`, /^caruso-tickets-.*\.xlsx$/.test(archivo.suggestedFilename()) && hoja.length - 1 === (await todos()).filter((x) => x.trabajo === 'contratos').length && hoja.slice(1).every((x) => x[3] === 'Contratos'));

  await verTickets(admin, '?q=' + A.id);
  const [, soloUno] = await bajar();
  ok('un cobro deshecho lo dice, aunque el ticket que lo deshizo no esté en el Excel: ' + soloUno[1].at(-1), soloUno.length === 2 && soloUno[1][0] === A.id && soloUno[1].at(-1).startsWith(B.id + ' · Laura'));

  // ---------- quién hace qué ----------
  ok('el empleado no lo ve', (await emp.locator('[data-ruta="ver=quien"]').count()) === 0);
  await ir(emp, '#/tickets?ver=quien');
  ok('ni entrando por la dirección', (await emp.locator('#tkQuien').count()) === 0 && (await emp.locator('#tkBuscar').count()) === 1);
  await verTickets(admin);
  await admin.click('[data-ruta="ver=quien"]');
  await admin.waitForSelector('#tkQuien');
  const cobrosDeLaura = admin.locator('#tkQuien tr:has(td:text-is("Cobros")) button').last();
  const n = Number(await cobrosDeLaura.innerText());
  ok('dice cuántos de cada tipo dejó cada uno: ' + await texto(admin, '#tkQuien'), n > 0 && (await texto(admin, '#tkQuien thead')).toUpperCase().includes('LAURA'));
  await cobrosDeLaura.click(); await quieta(admin);
  ok('tocar un número lleva a esos tickets', (await admin.locator('#tkLista tbody tr').count()) === n && (await admin.locator('#tkTrabajo').inputValue()) === 'cobros');

  // ---------- celular ----------
  for (const pg of [emp, admin]) {
    await pg.setViewportSize({ width: 390, height: 800 });
    await verTickets(pg);
    ok('en el celular no desborda', await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await pg.locator('#tkLista tbody tr').first().click();
    await pg.waitForSelector(VENTANA);
    ok('y el ticket entra en la ventana', await pg.evaluate(() => { const v = document.querySelector('#ventanaTicket'); return v.scrollWidth <= v.clientWidth + 1; }));
    await cerrarVentana(pg);
  }

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
