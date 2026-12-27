// Prueba de punta a punta de Carmencita (docs/caru.md), contra los emuladores (auth + firestore): npm run test:e2e
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './navegador.mjs';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { cancelarYDescartar, guardada } from './ventanas.mjs';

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
  // esperar el valor: leído apenas aparece el aviso, a veces todavía viene vacío
  const guardado = await cuandoSeVea(() => grupos(admin), (g) => g.administracion?.miembros.join() === 'empleadaCaru1');
  ok('el administrador guarda los miembros de Administración', guardado.administracion?.miembros.join() === 'empleadaCaru1');
  await admin.click('#toastUndo');
  const deshecho = await cuandoSeVea(() => grupos(admin), (g) => g.administracion && !g.administracion.miembros.length);
  ok('"Deshacer" devuelve los miembros anteriores', deshecho.administracion.miembros.length === 0);
  await admin.waitForSelector('#grupoMiembros input[value="empleadaCaru1"]:not(:checked)');
  await admin.check('#grupoMiembros input[value="empleadaCaru1"]');
  await admin.click('#grupoGuardar');
  await cuandoSeVea(() => grupos(admin), (g) => g.administracion?.miembros.length === 1);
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
  // Hoy muestra una semana (lunes a domingo): en fin de semana, lo que se corre al lunes queda en la siguiente.
  const verSemanaDe = async (pg, iso) => {
    await pg.waitForSelector('#view .car-dia');
    const dias = await pg.locator('#view .car-dia').evaluateAll((es) => es.map((e) => e.dataset.dia));
    if (iso > dias.at(-1)) await pg.click('#view [aria-label="Semana siguiente"]');
    else if (iso < dias[0]) await pg.click('#view [aria-label="Semana anterior"]');
  };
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
  // etapa 4: "Cambiar responsables" pasó al editor ("Quién se ocupa")
  const guardarEditor = async (pg) => {
    await pg.click('[data-accion="fe-guardar"]');
    await pg.click('#confirmarBtn');
    await aviso(pg, 'Flujo guardado');
  };
  await admin.click('#carFlujos tr:has-text("Mejorar avisos") button:has-text("Editar")');
  await admin.selectOption('#fe_quien', 'usuario:empleadoCaru2');
  await guardarEditor(admin);
  todo = await hasta((x) => flujo(x, 'avisos').version === 2);
  ok('"Quién se ocupa" sube la versión y cambia el responsable y el de la recurrencia',
    flujo(todo, 'avisos').pasos[0].responsable.valor === 'empleadoCaru2' && flujo(todo, 'avisos').recurrencia.responsable.valor === 'empleadoCaru2');

  await sembrar('propiedades/p1', { direccion: 'Calle Uno 100', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: 'dueno1' });
  await sembrar('arreglos/ar1', { propertyId: 'p1', ownerId: 'dueno1', contractId: null, descripcion: 'Pérdida en el baño', etapa: 'Pendiente', urgente: false, fechaAviso: dia(), moneda: 'ARS', pagaQuien: 'propietario', historial: [] });

  await ir(emp, '#/inicio');
  await emp.click('#caruBtn');
  await emp.waitForSelector('#caruPanel.show:has-text("No tenés tareas para hoy")');
  ok('el panel de Carmencita sin tareas', true);
  await ir(emp, '#/carmencita?t=flujos');
  ok('la empleada no ve la pestaña Flujos', (await emp.locator('[data-param="t"][data-valor="flujos"]').count()) === 0);
  // uno anulado estando En curso no se ofrece
  await sembrar('arreglos/arAnulado', { propertyId: 'p2', ownerId: 'dueno1', descripcion: 'Cargado dos veces', etapa: 'En curso', fechaAviso: dia(), moneda: 'ARS', pagaQuien: 'propietario', historial: [], tuvoPago: true, anulado: { por: 'x', motivo: 'x' } });
  await ir(emp, '#/carmencita?t=nuevo');
  await emp.waitForSelector('#carArreglo');
  const llego = await cuandoSeVea(() => enApp(emp, async () => (await import('/src/services/datos.js')).datos().arreglosAbiertos?.some((a) => a.id === 'arAnulado')), Boolean);
  ok('un arreglo anulado no se ofrece para empezar una reparación', llego && (await emp.locator('#carArreglo option[value="arAnulado"]').count()) === 0 && (await emp.locator('#carArreglo option[value="ar1"]').count()) === 1);
  await emp.selectOption('#carArreglo', 'ar1');
  await emp.click('[data-accion="car-reparacion"]');
  await emp.waitForSelector('#confirmarBtn');
  ok('arrancar un caso pide confirmación', true);
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#carPendientes .car-tarea:has-text("¿Cuál es la causa?")');
  ok('queda en el caso, con id fijo', (await emp.evaluate(() => location.hash)) === '#/carmencita/rep_ar1');
  const hoyHabil = habil(dia()) === dia();
  const numero = async (pg) => ((await pg.locator('#caruBtn .caru-num').count()) ? (await pg.textContent('#caruBtn .caru-num')).trim() : '0');
  ok('el botón cuenta la tarea de su grupo: ' + (await numero(emp)), (await numero(emp)) === (hoyHabil ? '1' : '0'));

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
  await admin.click('#caruBtn');
  await admin.waitForSelector('#caruPanel.show');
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
  await admin.waitForSelector('#caruPanel:has-text("Calle Dos 200")', { timeout: hoyHabil ? 10000 : 1000 }).catch((e) => { if (hoyHabil) throw e; });
  ok('el panel muestra la tarea del administrador', !hoyHabil || (await numero(admin)) === '1');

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
  await admin.waitForSelector('#view .empty-state-title:has-text("No tenés tareas"), #view .car-carta, #view #carDelEquipo');
  await admin.screenshot({ path: SHOTS + '/carmencita-hoy.png', fullPage: true });

  // ---------- Etapa 3: fecha de arranque, motor diario y los botones del contrato y del arreglo ----------
  const contrato = async (id, numero, propiedad, fin) => {
    await sembrar('propiedades/' + propiedad, { direccion: `Calle ${numero} ${numero}00`, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: 'dueno1' });
    await sembrar('contratos/' + id, { numero: String(numero), propertyId: propiedad, ownerId: 'dueno1', tenantId: 'inquilino1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
      inicio: dia(-700), fin, proxAct: dia(400), frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } });
  };
  await contrato('cCruzaHoy', 2, 'p2', dia(60));
  await contrato('cCruzoAntes', 3, 'p3', dia(55));
  await contrato('cCerca', 4, 'p4', dia(10));
  const casosDe = (x, contractId) => x.caruCasos.filter((c) => c.contractId === contractId);
  const config = (x) => x.config.find((c) => c.id === 'caru');

  await ir(emp, '#/configuracion');
  ok('la empleada no ve la fecha de arranque', (await emp.locator('#cfgCaru').count()) === 0);
  await ir(admin, '#/configuracion');
  await admin.click('#cfgCaru [data-accion="car-fecha"]');
  await admin.fill('#carFecha', escrito(dia()));
  await admin.click('#carFechaOk');
  await admin.click('#confirmarBtn');
  todo = await hasta((x) => config(x)?.ultimaCorrida === dia() && casosDe(x, 'cCruzaHoy').length === 1);
  ok('con la fecha puesta, el motor corre y anota el día', config(todo).fechaArranque === dia() && config(todo).ultimaCorrida === dia());
  ok('el contrato que cruza hoy los 60 días queda con su renovación', casosDe(todo, 'cCruzaHoy')[0]?.id === `renov_cCruzaHoy_${dia(60)}`);
  ok('los que habían cruzado antes del arranque, también', casosDe(todo, 'cCruzoAntes').length === 1 && casosDe(todo, 'cCerca').length === 1);
  await admin.waitForSelector('#cfgCaru:has-text("Arranca el")');
  await admin.click('#cfgCaru [data-accion="car-fecha"]');
  await admin.fill('#carFecha', escrito(dia(-1)));
  await admin.click('#carFechaOk');
  await aviso(admin, 'no se puede adelantar');
  ok('la fecha no se puede adelantar', config(await base()).fechaArranque === dia());
  await cancelarYDescartar(admin);
  await ir(emp, '#/carmencita');
  // Hoy es un calendario: la renovación es una tarjeta (puede caer en los días o en las atrasadas)
  const renov = await base();
  const esRenov = new Set(renov.caruCasos.filter((c) => c.flujoId === 'renovacion').map((c) => c.id));
  await verSemanaDe(emp, renov.caruTareas.filter((t) => t.estado === 'pendiente' && esRenov.has(t.casoId)).map((t) => t.vence).sort()[0]);
  await emp.waitForSelector('#view .car-carta[data-flujo="renovacion"]');
  ok('la renovación aparece en Hoy', true);

  // se pone al día: como si nadie hubiera abierto la app en 40 días (la abre la empleada, sola)
  const atrasar = async () => {
    await admin.goto('about:blank');
    await sembrar('config/caru', { fechaArranque: dia(-40), ultimaCorrida: dia(-40) });
    await emp.reload();
    const x = await cuandoSeVea(async () => { const r = await fetch('http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/config/caru', { headers: { Authorization: 'Bearer owner' } }); return (await r.json()).fields.ultimaCorrida.stringValue; }, (v) => v === dia());
    await admin.goto(BASE);
    await admin.waitForSelector('.page-title:has-text("Hola")');
    return x;
  };
  ok('la empleada corre el motor y anota el día', (await atrasar()) === dia());
  todo = await base();
  const recurrentes = (x) => x.caruCasos.filter((c) => c.origen.tipo === 'recurrente');
  const de = (flujoId) => recurrentes(todo).filter((c) => c.flujoId === flujoId).length;
  // como máximo una por flujo, por más que hayan pasado 40 días (según qué día se corra, alguna mensual todavía no toca).
  // Un domingo, los avisos de los lunes no se crean: mañana nacen los de la semana nueva.
  const domingo = new Date().getDay() === 0;
  ok(`se pone al día sin acumular atrasos (avisos ${de('avisos')}, aumentos ${de('aumentos')})`, de('avisos') === (domingo ? 0 : 1) && ['aumentos', 'deudores', 'arca'].every((f) => de(f) <= 1));
  ok('lo atrasado vence hoy y queda marcado', todo.caruTareas.filter((t) => recurrentes(todo).some((c) => c.id === t.casoId)).every((t) => (t.atrasada ? t.vence === habil(dia()) : t.vence >= dia())));
  ok('no duplica las renovaciones que había', casosDe(todo, 'cCruzoAntes').length === 1 && casosDe(todo, 'cCruzaHoy').length === 1);
  const cuantos = todo.caruCasos.length;
  await atrasar();
  ok('correr dos veces no duplica casos', (await base()).caruCasos.length === cuantos);

  // cargado después de la corrida: el motor todavía no lo vio, se arranca a mano
  await contrato('cAMano', 5, 'p5', dia(10));
  await ir(emp, '#/propiedades/p5?tab=contrato');
  await emp.click('[data-accion="car-renovacion"]');
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#carPendientes .car-tarea:has-text("¿El propietario renueva?")');
  ok('"Iniciar renovación" usa el mismo id que la automática', (await emp.evaluate(() => location.hash)) === `#/carmencita/renov_cAMano_${dia(10)}`);
  // un domingo vence el lunes, así que ese día todavía no figura atrasada
  const aMano = (await base()).caruTareas.find((t) => t.casoId === `renov_cAMano_${dia(10)}`);
  ok('con el plazo pasado, vence hoy (o el lunes) como atrasada', aMano.atrasada === true && aMano.vence === habil(dia())
    && (await emp.locator('#carPendientes .badge-danger:has-text("Atrasada")').count()) === (domingo ? 0 : 1));
  await ir(emp, '#/propiedades/p5?tab=contrato');
  await emp.click('[data-accion="car-renovacion"]');
  await emp.waitForSelector('#carHistoria');
  ok('tocarlo de nuevo lleva al mismo caso', casosDe(await base(), 'cAMano').length === 1);

  await sembrar('arreglos/ar2', { propertyId: 'p2', ownerId: 'dueno1', contractId: 'cCruzaHoy', descripcion: 'Persiana trabada', etapa: 'Pendiente', urgente: false, fechaAviso: dia(), moneda: 'ARS', pagaQuien: 'propietario', historial: [] });
  await ir(emp, '#/arreglos');
  await emp.locator('#arreglosLista tr:has-text("Persiana trabada") [data-accion="car-seguir"]').click();
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#carPendientes .car-tarea:has-text("¿Cuál es la causa?")');
  ok('"Seguir con Carmencita" arranca la reparación del arreglo', (await emp.evaluate(() => location.hash)) === '#/carmencita/rep_ar2');
  await ir(emp, '#/arreglos');
  await emp.locator('#arreglosLista tr:has-text("Pérdida en el baño") [data-accion="car-seguir"]').click();
  await emp.waitForSelector('#carHistoria');
  ok('si el arreglo ya tiene caso, va directo', (await emp.evaluate(() => location.hash)) === '#/carmencita/rep_ar1');
  await ir(emp, '#/carmencita');
  await emp.waitForSelector('#view .car-dia');
  if (!(await emp.locator('#view .car-carta').count())) await emp.click('#view [aria-label="Semana siguiente"]');
  await emp.waitForSelector('#view .car-carta');
  await emp.screenshot({ path: SHOTS + '/carmencita-hoy-empleada.png', fullPage: true });

  // ---------- Etapa 4: editor de flujos ----------
  await ir(admin, '#/carmencita?t=flujos');
  await admin.click('button:has-text("Nuevo flujo")');
  await admin.waitForSelector('#carEditor #fe_nombre');
  await admin.fill('#fe_nombre', 'Entrega de cartel');
  await admin.fill('#fe_p1_titulo', 'Cartel');
  await admin.fill('#fe_p1_pregunta', '¿Pusiste el cartel?');
  await admin.click('[data-accion="fe-paso"]');
  await admin.waitForSelector('#fe_p2_titulo');
  await admin.fill('#fe_p2_titulo', 'Foto');
  await admin.fill('#fe_p2_pregunta', 'Escribí dónde quedó');
  await admin.selectOption('#fe_p2_tipo', 'texto');
  await admin.click('[data-paso-id="p1"] [data-accion="fe-abrir"]');
  await admin.selectOption('#fe_p1_d_si', 'ir');
  await admin.selectOption('#fe_p1_d_si_paso', '');
  await admin.click('[data-accion="fe-guardar"]');
  await admin.waitForSelector('#feErrores');
  ok('no deja guardar un "ir a" que no lleva a ningún paso', (await texto(admin, '#feErrores')).includes('va a un paso que no existe') && !(await base()).caruFlujos.some((f) => f.nombre === 'Entrega de cartel'));
  await admin.selectOption('#fe_p1_d_si_paso', 'p2');
  // la pantalla se redibuja sola (llega un dato) y lo escrito sigue
  await sembrar('personas/redibujo', { nombre: 'Otra', apellido: 'Persona' });
  await admin.waitForTimeout(600);
  ok('un redibujo no borra lo que se está editando', (await admin.inputValue('#fe_nombre')) === 'Entrega de cartel');
  await admin.screenshot({ path: SHOTS + '/carmencita-editor.png', fullPage: true });
  await guardarEditor(admin);
  const nuevoGuardado = await hasta((x) => x.caruFlujos.some((f) => f.nombre === 'Entrega de cartel'));
  const cartel = nuevoGuardado.caruFlujos.find((f) => f.nombre === 'Entrega de cartel');
  ok('el flujo nuevo queda activo, a mano, versión 1', cartel.activo === true && cartel.arranque === 'manual' && cartel.version === 1 && cartel.pasos[0].si.paso === 'p2' && cartel.pasos[1].luego.accion === 'terminar');

  await ir(admin, '#/carmencita?t=nuevo');
  await admin.click('.car-nuevo:has-text("Entrega de cartel") [data-accion="car-empezar"]');
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#carPendientes .car-tarea:has-text("¿Pusiste el cartel?")');
  const casoCartel = (await admin.evaluate(() => location.hash)).split('/').pop();
  await admin.click('#carPendientes [data-accion="car-responder"][data-valor="si"]');
  await admin.waitForSelector('#carPendientes .car-tarea:has-text("Escribí dónde quedó")');
  ok('el flujo creado en el editor se arranca y avanza', true);

  // editar el flujo no cambia el caso en curso, y desactivarlo lo saca de Nuevo
  await ir(admin, `#/carmencita?t=flujos&f=${cartel.id}`);
  await admin.click('[data-paso-id="p2"] [data-accion="fe-abrir"]');
  await admin.fill('#fe_p2_pregunta', 'Pregunta cambiada');
  await admin.uncheck('#fe_activo');
  await guardarEditor(admin);
  const editado = await hasta((x) => x.caruFlujos.find((f) => f.id === cartel.id).version === 2);
  const casoDespues = editado.caruCasos.find((c) => c.id === casoCartel);
  ok('el caso en curso sigue con su copia de los pasos', casoDespues.pasos[1].pregunta === 'Escribí dónde quedó' && editado.caruFlujos.find((f) => f.id === cartel.id).pasos[1].pregunta === 'Pregunta cambiada');
  await ir(admin, '#/carmencita?t=nuevo');
  await admin.waitForSelector('.car-nuevo');
  ok('un flujo desactivado no aparece en Nuevo (y no se borra)', (await admin.locator('.car-nuevo:has-text("Entrega de cartel")').count()) === 0);

  // renovación: solo los pasos
  await ir(admin, '#/carmencita?t=flujos&f=renovacion');
  await admin.waitForSelector('#fe_nombre');
  ok('en renovación no se cambian el nombre ni el arranque', (await admin.isDisabled('#fe_nombre')) && (await admin.isDisabled('#fe_arranque')) && (await admin.isDisabled('#fe_activo')));
  await admin.click('[data-accion="fe-cancelar"].btn');
  await admin.waitForSelector('.car-nuevo'); // cancelar vuelve a la pantalla de la que se vino
  await ir(admin, '#/carmencita?t=flujos');
  await admin.waitForSelector('#carFlujos');

  // una lista larga de puntos se puede recorrer entera (el campo tiene 5 renglones y barra)
  await admin.click('button:has-text("Nuevo flujo")');
  await admin.waitForSelector('#carEditor #fe_nombre');
  await admin.selectOption('#fe_p1_tipo', 'checklist');
  await admin.fill('#fe_p1_items', Array.from({ length: 12 }, (_, i) => `Punto ${i + 1}`).join('\n'));
  ok('con 12 puntos la lista tiene barra y no corta las palabras', await admin.locator('#fe_p1_items').evaluate((e) => {
    const estilo = getComputedStyle(e);
    return e.scrollHeight > e.clientHeight && estilo.overflowY !== 'hidden' && estilo.wordBreak === 'normal';
  }));
  await admin.click('[data-accion="fe-cancelar"].btn');
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#carFlujos');

  // ---------- Etapa 5: memoria de ventas, planilla, alertas y vista de todos ----------
  const pedir = async (datosPedido) => {
    await ir(emp, '#/carmencita?t=nuevo');
    await emp.click('.car-nuevo:has-text("Tasación") [data-accion="car-empezar"]');
    await emp.click('#confirmarBtn');
    await emp.waitForSelector('#carPendientes .car-tarea:has-text("¿Quién pide la tasación")');
    const casoId = (await emp.evaluate(() => location.hash)).split('/').pop();
    await emp.click('#carPendientes [data-accion="car-abrir"]');
    for (const [campoId, v] of Object.entries(datosPedido)) await emp.fill('#car_c_' + campoId, v);
    await emp.click('#carResponder');
    return casoId;
  };
  const ficha = (x) => x.caruLeads.find((f) => f.direccion === 'Pasaje Ficha 10');
  const primero = await pedir({ direccion: 'Pasaje Ficha 10', nombre: 'Persona de la ficha', telefono: '11 4000-0000' });
  todo = await hasta((x) => ficha(x));
  ok('el Pedido abre la ficha en Ventas, activa', ficha(todo).estado === 'activo' && ficha(todo).casos.join() === primero);

  const enCaso = '#carPendientes .car-tarea';
  const pregunta = (t) => admin.waitForSelector(`${enCaso}:has-text("${t}")`);
  await ir(admin, '#/carmencita/' + primero);
  await pregunta('¿Cuándo es la visita?');
  await responder(admin, '¿Cuándo es la visita?', async () => { await admin.fill('#carValor', escrito(dia())); await admin.fill('#carHora', '11:00'); });
  await pregunta('¿Se hizo la visita?');
  for (let i = 1; i <= 3; i++) {
    await admin.click(`${enCaso} [data-valor="no"]`);
    await admin.fill('#carNueva', escrito(dia(1)));
    await admin.click('#carReprogramar');
    await hasta((x) => tarea(x, 'hecha', primero)?.reprogramaciones === i);
  }
  await admin.waitForSelector(`${enCaso}.car-alerta:has-text("Reprogramada 3 veces")`);
  ok('a la tercera reprogramación la tarea queda en rojo', true);
  await ir(emp, '#/carmencita/' + primero);
  await emp.waitForSelector(`${enCaso}.car-alerta`);
  ok('la empleada también la ve en rojo', true);
  await ir(emp, '#/carmencita');
  ok('la empleada no tiene lista de alertas ni selector', (await emp.locator('#carAlertas, #carVer').count()) === 0);
  await ir(admin, '#/carmencita');
  await admin.waitForSelector('#carAlertas:has-text("Pasaje Ficha 10")');
  ok('el administrador tiene la lista de Alertas en Hoy', (await texto(admin, '#carAlertas')).includes('3 reprogramaciones'));
  const menu = await numero(admin);
  await admin.selectOption('#carVer', 'empleadaCaru1');
  await admin.waitForSelector('#view .car-dia');
  if (!(await admin.locator('#view .car-carta:has-text("Calle"), #view .empty-state-title:has-text("No hay tareas")').count())) await admin.click('#view [aria-label="Semana siguiente"]');
  await admin.waitForSelector('#view .car-carta:has-text("Calle"), #view .empty-state-title:has-text("No hay tareas")');
  ok('el selector muestra las de otra persona sin cambiar el número del menú', (await numero(admin)) === menu && (await admin.locator('#view .car-carta:has-text("Pasaje Ficha 10")').count()) === 0);
  await admin.selectOption('#carVer', 'todas');
  // La visita quedó para mañana: en fin de semana cae el lunes, que ya es la semana siguiente.
  await verSemanaDe(admin, tarea(await base(), 'hecha', primero).vence);
  await admin.waitForSelector('#view .car-carta:has-text("Pasaje Ficha 10")');
  ok('con "Todas" aparecen las de todos', true);
  await admin.screenshot({ path: SHOTS + '/carmencita-alertas.png', fullPage: true });

  await ir(admin, '#/carmencita/' + primero);
  await admin.click(`${enCaso} [data-valor="si"]`);
  await pregunta('Cargá los datos de la visita');
  await admin.click(`${enCaso} [data-accion="car-planilla"]`);
  const planilla = await admin.evaluate(() => document.getElementById('printArea').innerText.replace(/\s+/g, ' '));
  ok('la planilla de visita sale con la ficha y los campos para completar', ['Planilla de visita', 'Pasaje Ficha 10', 'Persona de la ficha', '11 4000-0000', '11:00', 'm² cubiertos', 'Valor estimado'].every((t) => planilla.includes(t)));
  await responder(admin, 'Cargá los datos de la visita', () => admin.fill('#car_c_m2cubiertos', '80'));
  await pregunta('¿Está el informe?');
  await admin.click(`${enCaso} [data-valor="si"]`);
  await pregunta('¿Enviaste la tasación');
  await admin.click(`${enCaso} [data-valor="si"]`);
  await pregunta('¿Respondió el propietario?');
  for (let i = 1; i <= 2; i++) {
    await admin.click(`${enCaso} [data-valor="no"]`);
    await hasta((x) => tarea(x, 'respondio', primero)?.intento === i);
  }
  await admin.click(`${enCaso} [data-valor="no"]`);
  await aviso(admin, 'Caso terminado: Sin respuesta');
  todo = await hasta((x) => ficha(x).estado === 'inactivo');
  ok('tasación sin respuesta: la ficha queda inactiva', ficha(todo).estado === 'inactivo');

  await ir(emp, '#/carmencita?t=ventas&estado=inactivo');
  await emp.click('#carVentas tr:has-text("Pasaje Ficha 10")');
  await emp.waitForSelector('#carFichaCasos:has-text("Sin respuesta")');
  await emp.fill('#carNota', 'Volver a llamar en marzo');
  await emp.click('[data-accion="car-nota"]');
  await emp.waitForSelector('#carFichaNotas:has-text("Volver a llamar en marzo")');
  ok('la nota queda en la ficha y el campo se vacía', (await emp.inputValue('#carNota')) === '');
  todo = await base();
  ok('la copia de seguridad trae la ficha y la nota escrita desde la pantalla', !!ficha(todo) && todo.caruNotas.some((n) => n.leadId === ficha(todo).id && n.texto === 'Volver a llamar en marzo'));

  // la misma dirección escrita distinto: se avisa y se agrega a la ficha que ya está
  const segundo = await pedir({ direccion: '  pasaje   FICHA 10 ', nombre: 'Otra persona' });
  await emp.waitForSelector('#carYaEsta:has-text("Ya está en Ventas")');
  await emp.click('#carResponder');
  todo = await hasta((x) => ficha(x).casos.length === 2);
  ok('no se abre otra ficha de la misma dirección y el teléfono no se pierde',
    todo.caruLeads.filter((f) => /ficha 10/i.test(f.direccion)).length === 1 && ficha(todo).estado === 'activo' && ficha(todo).contacto.telefono === '11 4000-0000' && ficha(todo).contacto.nombre === 'Otra persona' && ficha(todo).casos.includes(segundo));
  ok('el caso se titula con la dirección de la ficha', caso(todo, segundo).titulo === 'Tasación – Pasaje Ficha 10');
  await emp.click('#toastUndo');
  await aviso(emp, 'Respuesta deshecha');
  todo = await hasta((x) => ficha(x).estado === 'inactivo');
  ok('"Deshacer" devuelve la ficha a como estaba', ficha(todo).estado === 'inactivo' && ficha(todo).contacto.nombre === 'Persona de la ficha' && ficha(todo).casos.join() === primero);
  ok('y el caso queda sin esa ficha, con el título de antes', !caso(todo, segundo).leadId && caso(todo, segundo).titulo === 'Tasación');

  await ir(emp, `#/carmencita?t=ventas&l=${ficha(todo).id}`);
  await emp.click('[data-accion="car-reactivar"]');
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#carPendientes .car-tarea:has-text("¿Quién pide la tasación")');
  todo = await hasta((x) => ficha(x).estado === 'activo');
  ok('"Reactivar" arranca una tasación nueva y deja la ficha activa', ficha(todo).casos.length === 2);
  await emp.click('#carPendientes [data-accion="car-abrir"]');
  await emp.waitForSelector('#car_c_telefono');
  ok('el Pedido sale con los datos de la ficha', (await emp.inputValue('#car_c_telefono')) === '11 4000-0000' && (await emp.inputValue('#car_c_direccion')) === 'Pasaje Ficha 10');
  await emp.click('#modalOverlay [data-cerrar]');
  await ir(emp, `#/carmencita?t=ventas&l=${ficha(todo).id}`);
  await emp.waitForSelector('#carFichaCasos [data-accion="car-planilla"]');
  ok('una ficha activa no se puede reactivar de nuevo, y desde ahí se imprime la planilla', (await emp.locator('[data-accion="car-reactivar"]').count()) === 0);
  await emp.screenshot({ path: SHOTS + '/carmencita-ficha.png', fullPage: true });

  await b.close();
  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
} finally {
  vite.kill();
}
