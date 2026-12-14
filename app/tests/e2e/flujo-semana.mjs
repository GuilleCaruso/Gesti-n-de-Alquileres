// Una semana simulada de Carmencita (docs/caru.md, etapa 6), contra los emuladores: npm run test:e2e.
// El reloj del servidor no se puede mover: las fechas se arman alrededor de hoy.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readSheet } from 'read-excel-file/node';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { planDelMotor } from '../../src/domain/caru-motor.js';
import { armarFlujo, FLUJOS_V1 } from '../../src/domain/caru-flujos.js';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const SHOTS = process.env.SHOTS || tmpdir();
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5199/';
const ADMIN = 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId, email, password }) });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}
// Carga documentos sin pasar por las reglas (datos de mentira).
const valor = (v) => (v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) }
  : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(valor) } } : { mapValue: { fields: campos(v) } });
const campos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, valor(v)]));
async function sembrar(ruta, data) {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-caruso/databases/(default)/documents/${ruta}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: campos(data) }) });
  if (!r.ok) throw new Error('No se pudo sembrar ' + ruta + ': ' + await r.text());
}

const dia = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const escrito = (iso) => iso.split('-').reverse().join('/');
const diaDeSemana = (iso) => ((new Date(iso + 'T12:00:00').getDay() + 6) % 7) + 1; // 1 = lunes
const lunes = dia(1 - diaDeSemana(dia())); // el último lunes (hoy, si es lunes)

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5199', '--strictPort', '--host', '127.0.0.1'], { env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore' });
try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await crearUsuario('guillermo@test.com', 'clave-admin-1', ADMIN);
  await crearUsuario('laura@test.com', 'clave-emp-1', 'empleadaSem1');
  await sembrar('usuarios/' + ADMIN, { nombre: 'Guillermo', email: 'guillermo@test.com', rol: 'admin', activo: true });
  await sembrar('usuarios/empleadaSem1', { nombre: 'Laura', email: 'laura@test.com', rol: 'empleado', activo: true });
  await sembrar('config/grupos', { grupos: { administracion: { nombre: 'Administración', miembros: ['empleadaSem1'] } } });
  const propiedad = { direccion: 'Calle Semana 100', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: 'dueno1' };
  const contrato = { numero: '1', propertyId: 'p1', ownerId: 'dueno1', tenantId: 'inquilino1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
    inicio: dia(-700), fin: dia(60), proxAct: dia(400), frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 } };
  await sembrar('propiedades/p1', propiedad);
  await sembrar('contratos/c1', contrato);
  await sembrar('arreglos/ar1', { propertyId: 'p1', ownerId: 'dueno1', contractId: 'c1', descripcion: 'Canilla que pierde', etapa: 'Pendiente', urgente: false, fechaAviso: dia(), moneda: 'ARS', pagaQuien: 'propietario', historial: [] });
  await sembrar('cuentas/banco', { nombre: 'Banco de prueba', tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, orden: 1 });

  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const nueva = async (email, clave) => {
    const ctx = await b.newContext({ timezoneId: ZONA, viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    await ctx.addInitScript(() => { window.print = () => {}; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email); await pg.fill('#loginClave', clave); await pg.click('#loginBtn');
    await pg.waitForSelector('.page-title:has-text("Hola")');
    return pg;
  };
  const ir = async (pg, ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(400); };
  const aviso = (pg, t) => pg.waitForSelector(`#toast.show:has-text("${t}")`);
  const admin = await nueva('guillermo@test.com', 'clave-admin-1');
  const base = () => admin.evaluate(async () => JSON.parse(JSON.stringify(await (await import('/src/services/datos.js')).leerTodo())));
  const hasta = (listo) => cuandoSeVea(base, listo);
  const tarea = (x, casoId, pasoId) => x.caruTareas.find((t) => t.casoId === casoId && t.pasoId === pasoId && t.estado === 'pendiente');
  const caso = (x, id) => x.caruCasos.find((c) => c.id === id);
  const enCaso = '#carPendientes .car-tarea';
  const pregunta = (pg, t) => pg.waitForSelector(`${enCaso}:has-text("${t}")`);
  const responder = async (pg, t, llenar) => {
    await pg.locator(`${enCaso}:has-text("${t}") [data-accion="car-abrir"]`).click();
    await llenar();
    await pg.click('#carResponder');
  };
  const boton = (pg, t, v) => pg.click(`${enCaso}:has-text("${t}") [data-valor="${v}"]`);

  // ---------- el lunes: flujos y fecha de arranque ----------
  await ir(admin, '#/carmencita?t=flujos');
  await admin.click('[data-accion="car-flujos"]');
  await admin.click('#carFlujosOk');
  await aviso(admin, 'Flujos cargados');
  // lo que tiene que crear el motor desde ese lunes, calculado con el motor mismo (depende del día en que se corra)
  const usuarios = [{ uid: ADMIN, nombre: 'Guillermo', rol: 'admin', activo: true }];
  const esperados = planDelMotor({ config: { fechaArranque: lunes }, flujos: FLUJOS_V1.map((f) => ({ id: f.id, ...armarFlujo(f) })), contratos: [{ id: 'c1', ...contrato }],
    propiedades: [{ id: 'p1', ...propiedad }], casosAbiertos: [], usuario: usuarios[0], usuarios, hoy: dia() }).casos.map((c) => c.casoId).sort();
  await sembrar('config/caru', { fechaArranque: lunes });
  let todo = await hasta((x) => x.config.find((c) => c.id === 'caru')?.ultimaCorrida === dia());
  const ids = (x) => x.caruCasos.map((c) => c.id).sort();
  ok('el motor crea lo del lunes y la renovación que llega a 60 días: ' + ids(todo).join(', '), ids(todo).join() === esperados.join() && ids(todo).includes(`renov_c1_${dia(60)}`) && ids(todo).some((i) => i.startsWith('rec_avisos_')) === (diaDeSemana(dia()) !== 7));

  // ---------- algo de esta semana que todavía no se creó: se pone al día, sin duplicar ----------
  // del lunes, para que ya haya pasado corra el día que corra (si hoy es lunes, es para hoy). Un domingo, la del
  // sábado: la de los lunes no se crea, porque mañana nace la nueva.
  const diaSembrado = diaDeSemana(dia()) === 7 ? 6 : 1;
  const fechaSembrada = dia(diaSembrado - diaDeSemana(dia()));
  await sembrar('caruFlujos/ayer', { nombre: 'Tarea del lunes', descripcion: '', activo: true, version: 1, soloAdmin: false, arranque: 'recurrente',
    recurrencia: { frecuencia: 'semanal', dia: diaSembrado, responsable: { tipo: 'admin' } },
    pasos: [{ id: 'a', tipo: 'tilde', titulo: 'Lunes', pregunta: '¿Hiciste lo del lunes?', responsable: { tipo: 'admin' }, plazo: { dias: 0, desde: 'pasoAnterior' }, luego: { accion: 'terminar', resultado: 'Hecho' } }] });
  await sembrar('config/caru', { fechaArranque: lunes, ultimaCorrida: dia(-2) });
  const cuantos = ids(todo).length;
  await admin.reload();
  todo = await hasta((x) => x.caruCasos.length === cuantos + 1 && x.config.find((c) => c.id === 'caru')?.ultimaCorrida === dia());
  const deAyer = todo.caruCasos.find((c) => c.flujoId === 'ayer');
  ok('se pone al día: crea la tarea de esta semana, y nada se duplica', !!deAyer && ids(todo).filter((i) => i !== deAyer.id).join() === esperados.join());
  const suTarea = todo.caruTareas.find((t) => t.casoId === deAyer.id);
  ok('queda para hoy (o el lunes), atrasada si su día ya pasó', suTarea.atrasada === (fechaSembrada !== dia()) && suTarea.vence >= dia());
  await admin.reload();
  await admin.waitForSelector('.page-title');
  await admin.waitForTimeout(800);
  ok('abrir de nuevo no crea nada', (await base()).caruCasos.length === cuantos + 1);

  // ---------- una reparación completa (la empleada) ----------
  const emp = await nueva('laura@test.com', 'clave-emp-1');
  await ir(emp, '#/carmencita?t=nuevo');
  await emp.waitForSelector('#carArreglo');
  await emp.selectOption('#carArreglo', 'ar1');
  await emp.click('[data-accion="car-reparacion"]');
  await emp.click('#confirmarBtn');
  await pregunta(emp, '¿Cuál es la causa?');
  await responder(emp, '¿Cuál es la causa?', () => emp.fill('#carValor', 'Cuerito gastado'));
  await pregunta(emp, '¿Qué técnico va');
  await responder(emp, '¿Qué técnico va', async () => { await emp.fill('#car_c_tecnico', 'Plomero de prueba'); await emp.fill('#car_c_fecha', escrito(dia())); });
  await pregunta(emp, '¿De cuánto es el presupuesto?');
  await responder(emp, '¿De cuánto es el presupuesto?', () => emp.fill('#carValor', '8000'));
  await pregunta(emp, '¿El propietario aprobó?');
  await boton(emp, '¿El propietario aprobó?', 'Sí');
  await pregunta(emp, '¿El trabajo está terminado?');
  await boton(emp, '¿El trabajo está terminado?', 'si');
  await pregunta(emp, 'Pasá el arreglo');
  await boton(emp, 'Pasá el arreglo', 'tilde');
  todo = await hasta((x) => caso(x, 'rep_ar1').estado === 'cerrado');
  ok('la reparación termina "Resuelto"', caso(todo, 'rep_ar1').resultado === 'Resuelto');

  // ---------- una tasación que se reprograma 3 veces y termina sin respuesta ----------
  await ir(emp, '#/carmencita?t=nuevo');
  await emp.click('.car-nuevo:has-text("Tasación") [data-accion="car-empezar"]');
  await emp.click('#confirmarBtn');
  await pregunta(emp, '¿Quién pide la tasación');
  const tas = (await emp.evaluate(() => location.hash)).split('/').pop();
  await responder(emp, '¿Quién pide la tasación', async () => { await emp.fill('#car_c_direccion', 'Avenida Semana 5'); await emp.fill('#car_c_nombre', 'Persona de prueba'); });
  await hasta((x) => tarea(x, tas, 'visita'));
  await ir(admin, '#/carmencita/' + tas);
  await pregunta(admin, '¿Cuándo es la visita?');
  await responder(admin, '¿Cuándo es la visita?', async () => { await admin.fill('#carValor', escrito(dia())); await admin.fill('#carHora', '10:00'); });
  await pregunta(admin, '¿Se hizo la visita?');
  for (let i = 1; i <= 3; i++) {
    await boton(admin, '¿Se hizo la visita?', 'no');
    await admin.fill('#carNueva', escrito(dia(1)));
    await admin.click('#carReprogramar');
    await hasta((x) => tarea(x, tas, 'hecha')?.reprogramaciones === i);
  }
  await ir(admin, '#/carmencita');
  await admin.waitForSelector('#carAlertas:has-text("Avenida Semana 5")');
  ok('reprogramada 3 veces: aparece en Alertas', true);
  await ir(admin, '#/carmencita/' + tas);
  await boton(admin, '¿Se hizo la visita?', 'si');
  await pregunta(admin, 'Cargá los datos de la visita');
  await responder(admin, 'Cargá los datos de la visita', () => admin.fill('#car_c_m2cubiertos', '60'));
  await pregunta(admin, '¿Está el informe?');
  await boton(admin, '¿Está el informe?', 'si');
  await pregunta(admin, '¿Enviaste la tasación');
  await boton(admin, '¿Enviaste la tasación', 'si');
  await pregunta(admin, '¿Respondió el propietario?');
  await admin.locator(`${enCaso} [data-accion="car-ayuda"]`).click();
  await admin.fill('#carAyuda', 'No atiende el teléfono');
  await admin.click('#carAnotar');
  await aviso(admin, 'Anotado');
  for (let i = 1; i <= 2; i++) {
    await boton(admin, '¿Respondió el propietario?', 'no');
    await hasta((x) => tarea(x, tas, 'respondio')?.intento === i);
  }
  await boton(admin, '¿Respondió el propietario?', 'no');
  await aviso(admin, 'Caso terminado: Sin respuesta');
  todo = await hasta((x) => x.caruLeads.some((l) => l.estado === 'inactivo'));
  ok('la tasación sin respuesta deja la ficha inactiva', todo.caruLeads.find((l) => l.direccion === 'Avenida Semana 5').estado === 'inactivo');

  // ---------- la hoja "Uso de Carmencita" del Resumen del mes ----------
  await ir(admin, '#/caja');
  await admin.waitForSelector('#cajaResumen');
  const [bajada] = await Promise.all([admin.waitForEvent('download'), admin.click('[data-accion="resumen-excel"]')]);
  const camino = await bajada.path();
  const hoja = await readSheet(camino, 'Uso de Carmencita');
  const fila = (paso) => hoja.find((r) => r[1] === paso);
  ok('la hoja tiene la visita reprogramada 3 veces y sus 3 "No"', fila('Visita')?.[4] === 3 && fila('Visita')?.[5] === 3);
  ok('cuenta los "No" del propietario y el pedido de ayuda con su texto', fila('Respuesta del propietario')?.[5] === 3 && fila('Respuesta del propietario')?.[6] === 1 && fila('Respuesta del propietario')?.[7] === 'No atiende el teléfono');
  ok('y las respuestas de la reparación, con su mediana', fila('Causa')?.[0] === 'Reparación' && fila('Causa')?.[2] === 1 && typeof fila('Causa')?.[3] === 'number');
  ok('las otras hojas del resumen siguen', (await readSheet(camino, 'Resumen')).length > 1);
  await admin.screenshot({ path: SHOTS + '/carmencita-semana.png', fullPage: true });

  await b.close();
  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
} finally {
  vite.kill();
}
