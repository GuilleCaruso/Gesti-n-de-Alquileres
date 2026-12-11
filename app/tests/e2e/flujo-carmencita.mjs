// Prueba de punta a punta de Carmencita (docs/caru.md), contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5199/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

// Carga documentos sin pasar por las reglas (datos de mentira para armar cada caso de prueba).
const valor = (v) => (v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) }
  : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(valor) } } : { mapValue: { fields: campos(v) } });
const campos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, valor(v)]));
async function sembrar(ruta, data) {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/${ruta}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: campos(data) }) });
  if (!r.ok) throw new Error('No se pudo sembrar ' + ruta + ': ' + await r.text());
}

async function borrarDoc(ruta) {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/${ruta}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  if (!r.ok) throw new Error('No se pudo borrar ' + ruta);
}

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5199', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadaCaru1');
  await crearUsuario('pedro@test.com', 'clave-emp-2', 'empleadoCaru2');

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

  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  await admin.waitForSelector('.page-title:has-text("Hola")');
  const alta = async (uid, nombre) => {
    await ir(admin, '#/usuarios');
    await admin.fill('#nuUid', uid); await admin.fill('#nuNombre', nombre);
    await admin.click('#nuGuardar');
    await admin.waitForSelector(`td:has-text("${nombre}")`);
  };
  await alta('empleadaCaru1', 'Laura');
  await alta('empleadoCaru2', 'Pedro');

  // evaluar en el navegador, con los servicios de la app
  const enApp = (pg, fn, arg) => pg.evaluate(fn, arg);
  const grupos = (pg) => enApp(pg, async () => (await import('/src/services/caru.js')).leerGrupos());

  // ---------- Etapa 1: grupos ----------
  await ir(admin, '#/usuarios');
  await admin.waitForSelector('#grupoMiembros input[value="empleadaCaru1"]');
  await admin.check('#grupoMiembros input[value="empleadaCaru1"]');
  await admin.click('#grupoGuardar');
  await admin.waitForSelector('#toast.show:has-text("Grupo guardado")');
  ok('el administrador guarda los miembros de Administración', (await grupos(admin)).administracion.miembros.join() === 'empleadaCaru1');
  await admin.click('#toastUndo');
  const deshecho = await cuandoSeVea(() => grupos(admin), (g) => !g.administracion.miembros.length);
  ok('"Deshacer" devuelve los miembros anteriores', deshecho.administracion.miembros.length === 0);
  await admin.waitForSelector('#grupoMiembros input[value="empleadaCaru1"]:not(:checked)');
  await admin.check('#grupoMiembros input[value="empleadaCaru1"]');
  await admin.click('#grupoGuardar');
  await cuandoSeVea(() => grupos(admin), (g) => g.administracion.miembros.length === 1);
  await admin.screenshot({ path: SHOTS + '/carmencita-grupos.png', fullPage: true });

  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await emp.waitForSelector('.page-title:has-text("Hola")');
  ok('la empleada lee los grupos', (await grupos(emp)).administracion.miembros.join() === 'empleadaCaru1');
  const equipo = await enApp(emp, async () => (await (await import('/src/services/usuarios.js')).listarUsuarios()).map((u) => u.nombre));
  ok('la empleada lee los perfiles del equipo: ' + equipo.join(', '), equipo.includes('Laura') && equipo.includes('Pedro') && equipo.length === 3);

  // ---------- Etapa 1: copia de seguridad ----------
  await sembrar('caruFlujos/copia', { nombre: 'Copia', pasos: [{ id: 'a' }], soloAdmin: false, activo: false, arranque: 'manual', version: 1 });
  await sembrar('caruCasos/copia', { flujoId: 'copia', titulo: 'Caso de la copia', soloAdmin: false, estado: 'cancelado' });
  await sembrar('caruCasos/copia/eventos/e1', { tipo: 'cancelacion', por: 'empleadaCaru1' });
  await sembrar('caruTareas/copia', { casoId: 'copia', soloAdmin: false, estado: 'cancelada' });
  await sembrar('caruLeads/copia', { direccion: 'Calle de la copia 1', estado: 'inactivo' });
  await sembrar('caruLeads/copia/notas/n1', { texto: 'nota de la copia', por: 'empleadaCaru1' });
  const copia = await enApp(admin, async () => JSON.parse(JSON.stringify(await (await import('/src/services/datos.js')).leerTodo())));
  const tiene = (lista, id) => (lista || []).some((x) => x.id === id);
  ok('la copia incluye flujos, casos, tareas y memoria de ventas', ['caruFlujos', 'caruCasos', 'caruTareas', 'caruLeads'].every((c) => tiene(copia[c], 'copia')));
  ok('la copia incluye los eventos con su caso y las notas con su lead', copia.caruEventos?.some((e) => e.casoId === 'copia' && e.id === 'e1') && copia.caruNotas?.some((n) => n.leadId === 'copia' && n.texto === 'nota de la copia'));
  ok('la copia incluye los grupos (en config)', copia.config.find((c) => c.id === 'grupos')?.grupos.administracion.miembros.join() === 'empleadaCaru1');

  // ---------- Etapa 2: cargar los flujos y arrancar una reparación ----------
  // se sacan los documentos de mentira de la copia: no son flujos de verdad
  for (const ruta of ['caruFlujos/copia', 'caruCasos/copia', 'caruTareas/copia', 'caruLeads/copia']) await borrarDoc(ruta);

  const dia = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const escrito = (iso) => iso.split('-').reverse().join('/');
  const habil = (iso) => (new Date(iso + 'T12:00:00').getDay() === 0 ? dia(Math.round((new Date(iso + 'T12:00:00') - new Date(dia() + 'T12:00:00')) / 86400000) + 1) : iso);
  const base = () => enApp(admin, async () => JSON.parse(JSON.stringify(await (await import('/src/services/datos.js')).leerTodo())));
  const hasta = (listo) => cuandoSeVea(base, listo);
  const aviso = (pg, texto) => pg.waitForSelector(`#toast.show:has-text("${texto}")`);
  const texto = async (pg, selector) => (await pg.textContent(selector)).replace(/\s+/g, ' ');

  await ir(admin, '#/carmencita?t=flujos');
  await admin.click('[data-accion="car-flujos"]');
  await admin.click('#carFlujosOk');
  await aviso(admin, 'Flujos cargados');
  let todo = await hasta((x) => x.caruFlujos.length === 8);
  const flujo = (x, id) => x.caruFlujos.find((f) => f.id === id);
  ok('se cargan los 8 flujos de la versión 1', todo.caruFlujos.length === 8);
  ok('responsables por defecto: reparación el grupo, tasación el administrador y el Pedido quien arranca',
    flujo(todo, 'reparacion').pasos[0].responsable.valor === 'administracion' && flujo(todo, 'tasacion').pasos[1].responsable.tipo === 'admin' && flujo(todo, 'tasacion').pasos[0].responsable.tipo === 'iniciador');
  await admin.waitForSelector('#carFlujos td:has-text("Reparación")');
  await admin.click('[data-accion="car-flujos"]');
  await admin.selectOption('#carR_avisos', 'usuario:empleadoCaru2');
  await admin.click('#carFlujosOk');
  await aviso(admin, 'Responsables guardados');
  todo = await hasta((x) => flujo(x, 'avisos').version === 2);
  ok('"Cambiar responsables" sube la versión y cambia el responsable y el de la recurrencia',
    flujo(todo, 'avisos').pasos[0].responsable.valor === 'empleadoCaru2' && flujo(todo, 'avisos').recurrencia.responsable.valor === 'empleadoCaru2');

  await sembrar('propiedades/p1', { direccion: 'Calle Uno 100', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: 'dueno1' });
  await sembrar('arreglos/ar1', { propertyId: 'p1', ownerId: 'dueno1', contractId: null, descripcion: 'Pérdida en el baño', etapa: 'Pendiente', urgente: false, fechaAviso: dia(), moneda: 'ARS', pagaQuien: 'propietario', historial: [] });

  await ir(emp, '#/inicio');
  await emp.waitForSelector('#inicioCarmencita:has-text("Nada para hoy")');
  ok('Inicio: la tarjeta de Carmencita sin tareas', true);
  await ir(emp, '#/carmencita?t=flujos');
  ok('la empleada no ve la pestaña Flujos', (await emp.locator('[data-param="t"][data-valor="flujos"]').count()) === 0);
  await ir(emp, '#/carmencita?t=nuevo');
  await emp.waitForSelector('#carArreglo');
  await emp.selectOption('#carArreglo', 'ar1');
  await emp.click('[data-accion="car-reparacion"]');
  await emp.waitForSelector('#confirmarBtn');
  ok('arrancar un caso pide confirmación', true);
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#carPendientes .car-tarea:has-text("¿Cuál es la causa?")');
  ok('queda en el caso, con id fijo', (await emp.evaluate(() => location.hash)) === '#/carmencita/rep_ar1');
  const hoyHabil = habil(dia()) === dia();
  const numero = async (pg) => ((await pg.locator('.nav-badge').count()) ? (await pg.textContent('.nav-badge')).trim() : '0');
  ok('el menú cuenta la tarea de su grupo: ' + (await numero(emp)), (await numero(emp)) === (hoyHabil ? '1' : '0'));

  const tarea = (x, pasoId, casoId = 'rep_ar1', estado = 'pendiente') => x.caruTareas.find((t) => t.casoId === casoId && t.pasoId === pasoId && t.estado === estado);
  await emp.click('#carPendientes [data-accion="car-tomar"]');
  await aviso(emp, 'La tarea es tuya');
  todo = await hasta((x) => tarea(x, 'causa')?.responsableUid === 'empleadaCaru1');
  ok('la toma', tarea(todo, 'causa').responsableUid === 'empleadaCaru1');

  const responder = async (pg, pregunta, llenar) => {
    await pg.locator(`.car-tarea:has-text("${pregunta}") [data-accion="car-abrir"]`).click();
    await llenar();
    await pg.click('#carResponder');
  };
  const conTexto = () => emp.fill('#carValor', 'Cañería rota');
  await responder(emp, '¿Cuál es la causa?', conTexto);
  await aviso(emp, 'Sigue: Técnico y visita');
  await emp.click('#toastUndo');
  await aviso(emp, 'Respuesta deshecha');
  todo = await hasta((x) => tarea(x, 'causa') && tarea(x, 'visita', 'rep_ar1', 'cancelada'));
  ok('"Deshacer" devuelve la tarea y cancela la siguiente', !!tarea(todo, 'causa') && !tarea(todo, 'visita'));
  await emp.waitForSelector('.car-tarea:has-text("¿Cuál es la causa?")');
  await responder(emp, '¿Cuál es la causa?', conTexto);
  await responder(emp, '¿Qué técnico va y cuándo?', async () => { await emp.fill('#car_c_tecnico', 'Plomero'); await emp.fill('#car_c_fecha', escrito(dia(3))); });
  await emp.waitForSelector('.car-tarea:has-text("¿De cuánto es el presupuesto?")');
  todo = await hasta((x) => tarea(x, 'presupuesto'));
  ok('el presupuesto vence el día de la visita', tarea(todo, 'presupuesto').vence === habil(dia(3)));

  ok('sin tomarla no se puede reprogramar', (await emp.locator('.car-tarea:has-text("presupuesto") [data-accion="car-reprogramar"]').count()) === 0);
  await emp.click('.car-tarea:has-text("presupuesto") [data-accion="car-tomar"]');
  await emp.click('.car-tarea:has-text("presupuesto") [data-accion="car-reprogramar"]');
  await emp.fill('#carNueva', escrito(dia(5)));
  await emp.click('#carReprogramar');
  await aviso(emp, 'Reprogramada para el');
  todo = await hasta((x) => tarea(x, 'presupuesto')?.reprogramaciones === 1);
  ok('reprogramar cambia la fecha y suma una', tarea(todo, 'presupuesto').vence === habil(dia(5)) && tarea(todo, 'presupuesto').alerta === false);

  await emp.click('.car-tarea:has-text("presupuesto") [data-accion="car-ayuda"]');
  await emp.fill('#carAyuda', 'No sé a quién llamar');
  await emp.click('#carAnotar');
  await aviso(emp, 'Anotado');
  todo = await hasta((x) => x.caruEventos.some((e) => e.tipo === 'pedidoAyuda'));
  ok('"esto me cuesta" queda como evento del caso', todo.caruEventos.some((e) => e.tipo === 'pedidoAyuda' && e.valor === 'No sé a quién llamar' && e.casoId === 'rep_ar1'));

  await responder(emp, '¿De cuánto es el presupuesto?', () => emp.fill('#carValor', '50000'));
  await emp.waitForSelector('.car-tarea:has-text("¿El propietario aprobó?")');
  const opcion = (valor) => emp.click(`.car-tarea:has-text("¿El propietario aprobó?") [data-accion="car-responder"][data-valor="${valor}"]`);
  const antes = tarea(await hasta((x) => tarea(x, 'aprobo')), 'aprobo').vence;
  await opcion('Todavía no respondió');
  await aviso(emp, 'Te lo vuelvo a preguntar');
  todo = await hasta((x) => tarea(x, 'aprobo')?.vence === habil(dia(2)));
  ok('"Todavía no respondió" deja un recordatorio sin sumar reprogramaciones', tarea(todo, 'aprobo').vence === habil(dia(2)) && tarea(todo, 'aprobo').reprogramaciones === 0);
  await emp.click('#toastUndo');
  await aviso(emp, 'Volvió a como estaba');
  todo = await hasta((x) => tarea(x, 'aprobo')?.vence === antes);
  ok('"Deshacer" del recordatorio vuelve a la fecha de antes', tarea(todo, 'aprobo').vence === antes);
  await emp.waitForSelector('.car-tarea:has-text("¿El propietario aprobó?")');
  await opcion('Sí');
  await emp.click('.car-tarea:has-text("¿El trabajo está terminado?") [data-valor="si"]');
  await emp.waitForSelector('.car-tarea:has-text("Pasá el arreglo")');
  ok('el paso final lleva a Arreglos', (await emp.locator('.car-tarea [data-nav="/arreglos"]').count()) === 1);
  await emp.click('.car-tarea:has-text("Pasá el arreglo") [data-valor="tilde"]');
  await aviso(emp, 'Caso terminado: Resuelto');
  const caso = (x, id = 'rep_ar1') => x.caruCasos.find((c) => c.id === id);
  todo = await hasta((x) => caso(x).estado === 'cerrado');
  ok('la reparación termina "Resuelto" y queda quién la cerró', caso(todo).resultado === 'Resuelto' && caso(todo).cerradoPor === 'empleadaCaru1');
  await emp.waitForSelector('#carHistoria:has-text("Cañería rota")');
  const historia = await texto(emp, '#carHistoria');
  ok('el caso cuenta lo que pasó', historia.includes('Arrancó el caso') && historia.includes('$ 50.000') && historia.includes('esto me cuesta') && historia.includes('Laura'));
  await emp.screenshot({ path: SHOTS + '/carmencita-caso.png', fullPage: true });
  ok('"Deshacer" solo en la última respuesta', (await emp.locator('#carHistoria [data-accion="car-deshacer"]').count()) === 1);
  // deshacer desde el caso lo reabre
  await emp.locator('#carHistoria .car-evento:has-text("Registrar en Arreglos") [data-accion="car-deshacer"]').click();
  await aviso(emp, 'Respuesta deshecha');
  todo = await hasta((x) => caso(x).estado === 'abierto');
  ok('"Deshacer" desde el caso lo reabre', caso(todo).estado === 'abierto' && !('resultado' in caso(todo)));
  await emp.click('.car-tarea:has-text("Pasá el arreglo") [data-valor="tilde"]');
  await hasta((x) => caso(x).estado === 'cerrado');

  await ir(emp, '#/carmencita?t=nuevo');
  await emp.waitForSelector('#carArreglo');
  await emp.selectOption('#carArreglo', 'ar1');
  await emp.click('[data-accion="car-reparacion"]');
  await emp.waitForSelector('#carHistoria');
  ok('la misma reparación no se arranca dos veces: va al caso', (await base()).caruCasos.length === 1);
  await ir(emp, '#/carmencita?t=casos&e=terminados');
  await emp.waitForSelector('#carCasos td:has-text("Calle Uno 100")');
  ok('el caso figura en Terminados', (await texto(emp, '#carCasos')).includes('Resuelto'));

  // ---------- Etapa 2: tasación, avisos, derivar, reprogramar por una respuesta y cancelar ----------
  await ir(admin, '#/inicio');
  await admin.waitForSelector('#inicioCarmencita');
  await ir(emp, '#/carmencita?t=nuevo');
  await emp.click('.car-nuevo:has-text("Tasación") [data-accion="car-empezar"]');
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('.car-tarea:has-text("¿Quién pide la tasación")');
  await responder(emp, '¿Quién pide la tasación', async () => { await emp.fill('#car_c_direccion', 'Calle Dos 200'); await emp.fill('#car_c_nombre', 'Persona de prueba'); });
  await aviso(admin, 'Carmencita —');
  ok('al administrador le avisa la tarea nueva', true);
  todo = await hasta((x) => x.caruLeads.length === 1);
  const tasacion = todo.caruCasos.find((c) => c.flujoId === 'tasacion');
  ok('el Pedido guarda el lead y pone la dirección en el título', todo.caruLeads[0].direccion === 'Calle Dos 200' && tasacion.titulo === 'Tasación – Calle Dos 200' && tasacion.leadId === todo.caruLeads[0].id);
  await admin.waitForSelector('#inicioCarmencita:has-text("Calle Dos 200")', { timeout: hoyHabil ? 10000 : 1000 }).catch((e) => { if (hoyHabil) throw e; });
  ok('Inicio muestra la tarea del administrador', !hoyHabil || (await numero(admin)) === '1');

  await ir(admin, '#/carmencita/' + tasacion.id);
  await responder(admin, '¿Cuándo es la visita?', async () => { await admin.fill('#carValor', escrito(dia())); await admin.fill('#carHora', '10:00'); });
  await admin.waitForSelector('.car-tarea:has-text("¿Se hizo la visita?")');
  await admin.click('.car-tarea:has-text("¿Se hizo la visita?") [data-valor="no"]');
  await admin.fill('#carNueva', escrito(dia(1)));
  await admin.click('#carReprogramar');
  todo = await hasta((x) => tarea(x, 'hecha', tasacion.id)?.reprogramaciones === 1);
  ok('"No se hizo la visita" pide la fecha nueva y suma una reprogramación', tarea(todo, 'hecha', tasacion.id).vence === habil(dia(1)));
  await admin.click('.car-tarea:has-text("¿Se hizo la visita?") [data-accion="car-derivar"]');
  await admin.selectOption('#carA', 'empleadoCaru2');
  await admin.click('#carDerivar');
  await aviso(admin, 'Derivada a Pedro');
  todo = await hasta((x) => tarea(x, 'hecha', tasacion.id)?.responsableUid === 'empleadoCaru2');
  ok('el administrador deriva y queda anotado', todo.caruEventos.some((e) => e.tipo === 'derivacion' && e.valor === 'empleadoCaru2'));
  await ir(emp, '#/carmencita/' + tasacion.id);
  await emp.waitForSelector('#carPendientes .car-tarea');
  ok('la empleada no deriva, no cancela ni responde lo de otro',
    (await emp.locator('[data-accion="car-derivar"], [data-accion="car-cancelar"], #carPendientes [data-accion="car-responder"]').count()) === 0);
  await admin.click('[data-accion="car-cancelar"]');
  await admin.click('#confirmarBtn');
  await aviso(admin, 'Caso cancelado');
  todo = await hasta((x) => caso(x, tasacion.id).estado === 'cancelado');
  ok('cancelar el caso cierra sus tareas pendientes', !todo.caruTareas.some((t) => t.casoId === tasacion.id && t.estado === 'pendiente'));
  await ir(admin, '#/carmencita');
  await admin.waitForSelector('#view .empty-state-title:has-text("No tenés tareas"), #view .car-tarea');
  await admin.screenshot({ path: SHOTS + '/carmencita-hoy.png', fullPage: true });

  await b.close();
  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
} finally {
  vite.kill();
}
