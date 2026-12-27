// Carmencita: el panel con pestañas y Hoy como calendario (semana, mes, tarjetas agrupadas y franja de atrasadas).
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { tmpdir } from 'node:os';
import { arrancar, cuandoSeVea, escribir, ir, ok, quieta } from './semilla.mjs';
import { armarFlujo, FLUJOS_V1 } from '../../src/domain/caru-flujos.js';
import { cambiarTema } from './menu.mjs';

const SHOTS = process.env.SHOTS || tmpdir();
const LUNES = new Date('2026-12-14T09:00:00-03:00');
const ADMIN = 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2';
const EMPLEADA = 'empleadaRed1';
const creada = { __ts: '2026-12-01T15:00:00Z' };

const app = await arrancar({ puerto: 5237 });
try {
  await escribir('config/grupos', { grupos: { administracion: { nombre: 'Administración', miembros: [EMPLEADA] } } });
  const flujos = Object.fromEntries(FLUJOS_V1.map((f) => [f.id, armarFlujo(f)]));
  // un flujo como los del editor, con un nombre de usuario; los jueves
  flujos.cartel = armarFlujo({ id: 'cartel', nombre: 'Revisar carteles', arranque: 'recurrente', recurrencia: { frecuencia: 'semanal', dia: 4 }, responsablePorDefecto: { tipo: 'admin' },
    pasos: [{ id: 'a', tipo: 'tilde', titulo: 'Carteles', pregunta: '¿Revisaste los carteles?', plazo: { dias: 0, desde: 'pasoAnterior' }, luego: { accion: 'terminar', resultado: 'Hecho' } }] });
  for (const [id, f] of Object.entries(flujos)) await escribir(`caruFlujos/${id}`, f);

  // una tarea cargada a mano, con su caso
  const sembrar = async (id, flujoId, responsableUid, vence, extra = {}) => {
    const flujo = flujos[flujoId];
    const paso = flujo.pasos[0];
    await escribir(`caruCasos/c_${id}`, { flujoId, flujoVersion: 1, pasos: flujo.pasos, titulo: `${flujo.nombre} – ${id}`, soloAdmin: false, estado: 'abierto', origen: { tipo: 'manual' }, creadoPor: ADMIN, creadoEn: creada });
    await escribir(`caruTareas/${id}`, { casoId: `c_${id}`, pasoId: paso.id, titulo: paso.titulo, pregunta: paso.pregunta, soloAdmin: false, grupo: null, responsableUid, vence, hora: null,
      atrasada: false, estado: 'pendiente', reprogramaciones: 0, alerta: false, intento: 0, anteriorId: null, creadaEn: creada, ...extra });
  };

  // ---------- el administrador no tiene nada propio y el equipo tiene una atrasada ----------
  await sembrar('deLaEmpleada', 'liquidaciones', EMPLEADA, '2026-12-10');
  const admin = await app.nueva('admin', LUNES);
  const panel = admin.locator('#caruPanel');
  const hash = () => admin.evaluate(() => location.hash);
  const texto = async (sel) => (await admin.locator(sel).first().innerText()).replace(/\s+/g, ' ');
  const abrirPanel = async () => { await admin.click('#caruBtn'); await admin.waitForSelector('#caruPanel.show .caru-tabs'); };

  await abrirPanel();
  await admin.waitForSelector('#caruPDelEquipo');
  ok('sin tareas propias, dice cuántas hay del equipo', (await texto('#caruPDelEquipo')).includes('No tenés tareas. Hay 1 del equipo'));
  ok('el panel no se queda en "No tenés tareas para hoy"', !(await panel.innerText()).includes('No tenés tareas para hoy'));
  await admin.click('#caruPDelEquipo button');
  await admin.waitForSelector('#caruPAtrasadas .car-carta:has-text("desde el 10/12")');
  ok('el enlace "Todas" muestra las del equipo y queda elegido en el selector', (await admin.inputValue('#caruPVer')) === 'todas');
  await admin.selectOption('#caruPVer', '');
  await admin.waitForSelector('#caruPDelEquipo');
  ok('el selector del panel vuelve a "Mías"', (await admin.locator('#caruPAtrasadas').count()) === 0);
  await admin.click('#caruCerrar');

  // ---------- la semana del 14/12 ----------
  for (const [id, propiedad] of [['con09', 'pro09'], ['con10', 'pro03'], ['con11', 'pro06']]) {
    await escribir(`contratos/${id}`, { numero: '2' + id.slice(3), propertyId: propiedad, ownerId: 'per01', tenantId: 'per11', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
      inicio: '2024-02-01', fin: '2027-01-22', proxAct: '2027-03-01', frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10 });
  }
  await sembrar('rep1', 'reparacion', ADMIN, '2026-12-16');
  await sembrar('rep2', 'reparacion', ADMIN, '2026-12-16');
  await sembrar('rep3', 'reparacion', ADMIN, '2026-12-16');
  await sembrar('arca1', 'arca', ADMIN, '2026-12-16');
  await sembrar('tas1', 'tasacion', EMPLEADA, '2026-12-18');
  await sembrar('aum1', 'aumentos', ADMIN, '2026-12-15');
  await sembrar('lejos', 'liquidaciones', EMPLEADA, '2027-01-20');
  await escribir('caruLeads/lead1', { direccion: 'Pasaje Ficha 10', contacto: { nombre: 'Persona de Prueba', telefono: '11 0000-0000' }, origen: 'tasacion', estado: 'activo', motivo: 'venta', casos: [] });
  await escribir('config/caru', { fechaArranque: '2026-12-13' });
  await admin.reload();
  await admin.waitForSelector('#inicioTitulo');
  const creados = await cuandoSeVea(() => admin.evaluate(async () => (await (await import('/src/services/datos.js')).leerTodo()).caruCasos.map((c) => c.id).filter((c) => c.startsWith('re')).sort().join()), (x) => x.split(',').length === 5);
  ok('el motor crea deudores, avisos y las tres renovaciones: ' + creados, creados === 'rec_avisos_2026-W51,rec_deudores_2026-12,renov_con09_2027-01-22,renov_con10_2027-01-22,renov_con11_2027-01-22');

  await ir(admin, '#/carmencita?ver=todas');
  await admin.waitForSelector('#carAtrasadas .car-carta:has-text("3 renovaciones")');
  const enFranja = (t) => admin.locator(`#carAtrasadas .car-carta:has-text("${t}")`);
  ok('las renovaciones atrasadas van juntas, con su fecha original', (await enFranja('3 renovaciones').innerText()).includes('desde el 23/11') && (await enFranja('3 renovaciones').innerText()).includes('Administración'));
  const deudores = enFranja('Revisión de deudores');
  ok('deudores está atrasada desde el día 11', (await deudores.innerText()).includes('desde el 11/12'));
  ok('la semana va del lunes 14 al domingo 20', (await admin.locator('.car-dia').count()) === 7 && (await texto('#carCalTitulo')) === '14/12 al 20/12/2026'
    && (await admin.locator('#carDeHoy[data-dia="2026-12-14"]').count()) === 1);
  ok('lo atrasado no se repite en los días', (await admin.locator('.car-dia .car-carta:has-text("renovaciones"), .car-dia [data-flujo="deudores"]').count()) === 0);
  const tres = admin.locator('.car-dia[data-dia="2026-12-16"] [data-flujo="reparacion"]');
  ok('tres reparaciones del mismo día y responsable, en una sola tarjeta', (await tres.count()) === 1 && (await tres.innerText()).includes('3 reparaciones'));
  const color = (l) => l.first().evaluate((e) => getComputedStyle(e).borderTopColor);
  const colores = [await color(deudores), await color(enFranja('3 renovaciones')), await color(tres), await color(admin.locator('.car-dia [data-flujo="arca"]'))];
  ok('cada tipo tiene su color y deudores es azul: ' + colores.join(' '), new Set(colores).size === 4 && colores[0] === 'rgb(34, 84, 159)');
  const anticipada = admin.locator('.car-dia[data-dia="2026-12-17"] .car-anticipada:has-text("Revisar carteles")');
  ok('la del jueves todavía no existe: punteada y sin acciones', (await anticipada.innerText()).includes('Se crea el jueves 17/12')
    && (await anticipada.evaluate((e) => getComputedStyle(e).borderTopStyle)) === 'dashed' && (await anticipada.locator('button').count()) === 0);
  await admin.screenshot({ path: SHOTS + '/carmencita-semana-claro.png', fullPage: true });

  const filasDeudores = async () => { await ir(admin, '#/deudores'); return admin.locator('#view tbody tr').count(); };
  const enDeudores = await filasDeudores();
  await ir(admin, '#/carmencita?ver=todas');
  ok('la tarjeta dice las deudas que muestra Deudores: ' + enDeudores, enDeudores > 0 && (await deudores.innerText()).includes(`${enDeudores} deudas pendientes`));
  await deudores.locator('.car-carta-btn').click();
  await quieta(admin);
  ok('tocar deudores lleva a Deudores', (await hash()) === '#/deudores');
  await ir(admin, '#/carmencita?ver=todas');
  await admin.click('.car-dia [data-flujo="aumentos"] .car-carta-btn');
  await quieta(admin);
  ok('tocar aumentos lleva a Aumentos', (await hash()).startsWith('#/aumentos'));
  await ir(admin, '#/carmencita?ver=todas');
  await deudores.locator('.car-carta-responder').click();
  await admin.waitForSelector('.car-detalle .car-tarea [data-accion="car-abrir"]');
  ok('"Responder" abre la tarea de deudores para marcarla', (await texto('.car-detalle')).includes('¿Revisaste los deudores?'));
  await admin.click('#view .back-link');

  await tres.locator('.car-carta-btn').click();
  await admin.waitForSelector('.car-detalle .car-tarea');
  ok('una tarjeta agrupada abre sus tareas, con sus acciones', (await admin.locator('.car-detalle .car-tarea').count()) === 3
    && (await admin.locator('.car-detalle .car-tarea').first().locator('[data-accion="car-reprogramar"], [data-accion="car-derivar"]').count()) === 2);
  await admin.click('#view .back-link');
  await admin.click('.car-dia [data-flujo="arca"] .car-carta-btn');
  await admin.waitForSelector('.car-detalle .car-tarea');
  ok('una tarjeta suelta abre la tarea', (await admin.locator('.car-detalle .car-tarea').count()) === 1);
  await admin.click('#view .back-link');

  await admin.click('[data-param="f"][aria-label="Semana siguiente"]');
  await admin.waitForSelector('#carCalTitulo:has-text("21/12 al 27/12/2026")');
  ok('la flecha pasa a la semana siguiente y las atrasadas siguen arriba', (await enFranja('3 renovaciones').count()) === 1 && (await admin.locator('#carDeHoy').count()) === 0);
  await admin.click('[data-param="f"]:has-text("Esta semana")');
  await admin.waitForSelector('#carDeHoy');
  await admin.click('[data-param="vista"]:has-text("Mes")');
  await admin.waitForSelector('.car-cal-mes');
  ok('vista de mes', (await texto('#carCalTitulo')) === 'diciembre 2026' && (await admin.locator('.car-dia').count()) === 35 && (await admin.locator('.car-dia[data-dia="2026-12-16"] [data-flujo="reparacion"]').count()) === 1);
  await admin.click('[data-param="f"][aria-label="Mes siguiente"]');
  await admin.waitForSelector('.car-dia[data-dia="2027-01-20"] .car-carta');
  ok('el mes siguiente muestra lo que vence lejos', (await texto('#carCalTitulo')) === 'enero 2027');
  await admin.screenshot({ path: SHOTS + '/carmencita-mes.png', fullPage: true });

  // ---------- el panel: pestañas sin salir de la pantalla ----------
  await ir(admin, '#/inicio');
  await abrirPanel();
  await admin.selectOption('#caruPVer', 'todas');
  await admin.waitForSelector('#caruPAtrasadas .car-carta:has-text("3 renovaciones")');
  ok('Hoy del panel: agenda por día con las mismas tarjetas', (await admin.locator('#caruPDeHoy [data-flujo="avisos"]').count()) === 1
    && (await admin.locator('#caruPProximas [data-flujo="reparacion"]:has-text("3 reparaciones")').count()) === 1
    && (await admin.locator('#caruPProximas .car-anticipada:has-text("Revisar carteles")').count()) === 1 && (await admin.locator('#caruPProximas:has-text("20/01")').count()) === 0);
  ok('las pestañas son Hoy, Casos y Ventas (sin Flujos)', (await admin.locator('#caruPanel [data-car-tab]').allInnerTexts()).join() === 'Hoy,Casos,Ventas');
  const completa = () => admin.getAttribute('#caruPanel .caru-accesos [data-nav]', 'data-nav');
  await admin.screenshot({ path: SHOTS + '/carmencita-panel-hoy.png' });

  await admin.click('#caruPanel [data-flujo="reparacion"] .car-carta-btn');
  await admin.waitForSelector('#caruPanel .car-detalle .car-tarea');
  ok('una tarjeta se abre dentro del panel', (await admin.locator('#caruPanel .car-tarea').count()) === 3 && (await hash()) === '#/inicio');
  await admin.click('#caruPanel .back-link');

  await admin.click('#caruPanel [data-car-tab="casos"]');
  await admin.waitForSelector('#caruPCasos .caru-fila');
  const fila = admin.locator('#caruPCasos .caru-fila:has-text("– tas1")');
  ok('Casos en el panel: título, paso actual y responsable, sin salir', (await fila.innerText()).includes('Pedido · Laura') && (await hash()) === '#/inicio' && (await completa()) === '/carmencita?t=casos');
  await fila.click();
  await admin.waitForSelector('#carPendientes');
  ok('tocar un caso lo abre en pantalla completa', (await hash()) === '#/carmencita/c_tas1' && (await admin.locator('#caruPanel.show').count()) === 0);

  await ir(admin, '#/inicio');
  await abrirPanel();
  await admin.click('#caruPanel [data-car-tab="ventas"]');
  await admin.waitForSelector('#caruPVentas .caru-fila:has-text("Pasaje Ficha 10")');
  ok('Ventas en el panel: nombre y estado, sin salir', (await texto('#caruPVentas')).includes('Activo') && (await hash()) === '#/inicio' && (await completa()) === '/carmencita?t=ventas');
  await admin.click('#caruPanel .caru-accesos [data-nav]');
  await admin.waitForSelector('#carVentas');
  ok('"Abrir en pantalla completa" abre la pestaña que se está mirando', (await hash()) === '#/carmencita?t=ventas');
  await ir(admin, '#/inicio');
  await abrirPanel();
  await admin.click('#caruPVentas .caru-fila');
  await admin.waitForSelector('#carFicha');
  ok('tocar una ficha la abre en pantalla completa', (await hash()) === '#/carmencita?t=ventas&l=lead1');
  await ir(admin, '#/inicio');
  await abrirPanel();
  await admin.click('#caruPanel [data-car-tab="hoy"]');
  ok('en Hoy, la pantalla completa respeta de quién se mira', (await completa()) === '/carmencita?ver=todas');
  await admin.click('#caruPanel .caru-cab [data-nav="/carmencita?t=nuevo"]');
  await admin.waitForSelector('#view .car-nuevo');
  ok('"+ Nuevo" abre Nuevo', (await hash()) === '#/carmencita?t=nuevo' && (await admin.locator('#caruPanel.show').count()) === 0);

  // ---------- 320 px y oscuro ----------
  const sinCorte = async (sel = 'body, .content') => {
    const mal = await admin.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.tagName}.${e.className} ${e.scrollWidth}>${e.clientWidth}`), sel);
    if (mal.length) console.log('      se corta: ' + mal.join(' · '));
    return !mal.length;
  };
  const sale = (sel) => admin.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > document.documentElement.clientWidth + 1); }).length, sel);
  await cambiarTema(admin);
  for (const [nombre, ancho] of [['1366', 1366], ['320', 320]]) {
    await admin.setViewportSize({ width: ancho, height: 768 });
    for (const [vista, ruta] of [['semana', '#/carmencita?ver=todas'], ['mes', '#/carmencita?ver=todas&vista=mes']]) {
      await ir(admin, ruta);
      ok(`${vista} en oscuro a ${nombre} px sin cortes`, (await sinCorte()) && (await sale('#view .car-carta, #view .car-dia, #view .car-cal-barra button')) === 0);
      await admin.screenshot({ path: `${SHOTS}/carmencita-${vista}-oscuro-${nombre}.png`, fullPage: true });
    }
    await ir(admin, '#/inicio');
    await abrirPanel();
    for (const tab of ['hoy', 'casos', 'ventas']) {
      await admin.click(`#caruPanel [data-car-tab="${tab}"]`);
      await admin.waitForTimeout(400);
      ok(`panel ${tab} a ${nombre} px sin cortes`, (await sinCorte('#caruCuerpo, .caru-panel')) && (await sale('#caruPanel button, #caruPanel select, #caruPanel .car-carta')) === 0);
    }
    await admin.click('#caruPanel [data-car-tab="hoy"]');
    await admin.waitForTimeout(300);
    await admin.screenshot({ path: `${SHOTS}/carmencita-panel-oscuro-${nombre}.png` });
    await admin.click('#caruCerrar');
  }

  // ---------- la empleada ----------
  const emp = await app.nueva('empleado', LUNES);
  await ir(emp, '#/carmencita');
  await emp.waitForSelector('#carAtrasadas .car-carta:has-text("3 renovaciones")');
  ok('la empleada ve lo de su grupo y no tiene selector', (await emp.locator('#carVer').count()) === 0 && (await emp.locator('.car-dia [data-flujo="reparacion"]').count()) === 0);
  await emp.click('#caruBtn');
  await emp.waitForSelector('#caruPanel.show .caru-tabs');
  await emp.click('#caruPanel [data-car-tab="casos"]');
  await emp.waitForSelector('#caruPCasos .caru-fila');
  ok('y en Casos ve el paso de los de otros', (await emp.locator('#caruPCasos .caru-fila:has-text("– rep1")').innerText()).includes('Causa'));

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
