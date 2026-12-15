// Cambiar de usuario en una computadora compartida: de empleado a empleado sin que quede nada del anterior,
// la lista "Usuarios de esta computadora" y la pregunta antes de perder lo escrito.
import { tmpdir } from 'node:os';
import { arrancar, ir, escribir, cuandoSeVea, ok, HOY } from './semilla.mjs';
import { abrirMenuUsuario } from './menu.mjs';

const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-caruso/accounts';
const PUERTO = 5239;
const LAURA = { nombre: 'Laura', email: 'laura@test.com', clave: 'clave-emp-1' };
const NICO = { nombre: 'Nicolás Ensayo', email: 'nico@test.com', clave: 'clave-emp-2' };
const SIN_NOMBRE = { nombre: '', email: 'sinnombre@test.com', clave: 'clave-emp-3' };

async function alta(u, uid) {
  const r = await fetch(AUTH, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId: uid, email: u.email, password: u.clave }) });
  if (!(await r.json()).localId) throw new Error('No se pudo crear ' + u.email);
  await escribir(`usuarios/${uid}`, { nombre: u.nombre, email: u.email, rol: 'empleado', activo: true });
}
const tarea = async (id, titulo) => {
  const comun = { soloAdmin: false, grupo: null };
  await escribir(`caruCasos/${id}`, { ...comun, titulo, flujoId: 'prueba', flujoVersion: 1, pasos: [{ id: 'p1', titulo, pregunta: '¿Listo?', tipo: 'sino' }], estado: 'abierto', origen: { tipo: 'manual' }, creadoEn: { __ts: '2026-12-14T12:00:00Z' } });
  await escribir(`caruTareas/${id}`, { ...comun, casoId: id, pasoId: 'p1', titulo, pregunta: '¿Listo?', responsableUid: 'empleadaRed1', vence: HOY, estado: 'pendiente', reprogramaciones: 0, alerta: false, intento: 0, creadaEn: { __ts: '2026-12-14T12:00:00Z' } });
};

const app = await arrancar({ puerto: PUERTO });
try {
  await alta(NICO, 'empleadoNico');
  await alta(SIN_NOMBRE, 'empleadoSinNombre');
  await tarea('t1', 'Tarea privada de Laura');

  const pg = await app.nueva('empleado');
  // avisos del navegador de mentira: lo que se cierra queda anotado aunque la página se recargue
  await pg.addInitScript(() => {
    window.Notification = class {
      static permission = 'granted';
      static requestPermission() { return Promise.resolve('granted'); }
      constructor(titulo, { body }) { sessionStorage.setItem('mostrados', (sessionStorage.getItem('mostrados') || '') + body + '|'); }
      close() { sessionStorage.setItem('cerrados', (sessionStorage.getItem('cerrados') || '') + 'x'); }
    };
  });
  await pg.reload();
  await pg.waitForSelector('.page-title:has-text("Hola, Laura")');
  const texto = (sel) => pg.locator(sel).innerText();
  const capa = () => pg.locator('#capaSalida').count();
  const entrar = async (u) => {
    await pg.fill('#loginEmail', u.email); await pg.fill('#loginClave', u.clave); await pg.click('#loginBtn');
    await pg.waitForSelector('.page-title:has-text("Hola")');
  };
  const cambiar = async () => { await abrirMenuUsuario(pg); await pg.click('#cambiarBtn'); };
  const lista = () => pg.$$eval('.reciente', (bs) => bs.map((b) => [...b.children].map((x) => x.textContent).join(' / ')));
  const tocarCirculo = async () => { const c = await pg.locator('#usuarioBtn').boundingBox(); await pg.mouse.click(c.x + c.width / 2, c.y + c.height / 2); };

  // ---------- Laura usa la app ----------
  await abrirMenuUsuario(pg);
  ok('el menú dice quién está: nombre y rol arriba de todo', (await texto('#menu-usuario .menu-quien')).replace(/\s+/g, ' ') === 'Laura Empleado' && (await pg.$eval('#menu-usuario', (m) => m.firstElementChild.className)) === 'menu-quien');
  await pg.keyboard.press('Escape');
  await cuandoSeVea(() => texto('#caruBtn'), (t) => t.trim() === '1');
  await pg.click('#caruBtn');
  await pg.waitForSelector('#caruPanel :text("Tarea privada de Laura")');
  await pg.click('#caruPanel [data-car-tab="casos"]');
  await pg.click('#caruCerrar');
  await tarea('t2', 'Segunda tarea de Laura');
  ok('a Laura le llega el aviso del navegador', (await cuandoSeVea(() => pg.evaluate(() => sessionStorage.getItem('mostrados') || ''), (t) => t.includes('Segunda'))).includes('Segunda'));
  await ir(pg, '#/contratos?orden=direccion&q=Lilas');
  const ordenDeLaura = await pg.evaluate(() => localStorage.getItem('caruso.orden.contratos'));
  await ir(pg, '#/personas?q=Juan');

  // ---------- ventana con datos escritos ----------
  await pg.click('[data-accion="nueva-persona"]');
  await pg.mouse.click(5, 300);
  ok('sin datos escritos, un clic afuera cierra la ventana como antes', (await pg.locator('#modalOverlay.show').count()) === 0);
  await pg.click('[data-accion="nueva-persona"]');
  await tocarCirculo();
  ok('sin datos escritos, tocar el círculo también solo cierra la ventana', (await capa()) === 0 && (await pg.locator('#modalOverlay.show').count()) === 0);
  await pg.click('[data-accion="nueva-persona"]');
  await pg.fill('#peNombre', 'Escrito por Laura');
  await tocarCirculo();
  await pg.waitForSelector('#capaSalida');
  ok('con datos escritos, tocar el círculo pregunta antes', (await texto('#capaSalida')).includes('Tenés datos sin guardar'));
  await pg.click('#capaSeguir');
  ok('"Seguir acá" deja la ventana con lo escrito', (await capa()) === 0 && (await pg.locator('#modalOverlay.show').count()) === 1 && (await pg.inputValue('#peNombre')) === 'Escrito por Laura'
    && (await pg.evaluate(() => !!document.activeElement.closest('#modalOverlay'))));
  await tocarCirculo();
  await pg.waitForSelector('#capaSalida');
  await pg.keyboard.press('Escape');
  ok('Esc cierra solo la pregunta', (await capa()) === 0 && (await pg.inputValue('#peNombre')) === 'Escrito por Laura' && (await pg.locator('#modalOverlay.show').count()) === 1);
  await tocarCirculo();
  await pg.click('#capaSalir');
  await pg.waitForSelector('#loginEmail');

  // ---------- pantalla de ingreso ----------
  const limpia = () => pg.evaluate(() => ({ hash: location.hash, html: document.body.innerHTML, impreso: document.getElementById('printArea').innerHTML }));
  const trasLaura = await limpia();
  ok('no queda nada de Laura en pantalla ni en la dirección', trasLaura.hash === '' && trasLaura.impreso === '' && !trasLaura.html.includes('Escrito por Laura') && !trasLaura.html.includes('Tarea privada'));
  ok('se cerraron sus avisos del navegador', (await pg.evaluate(() => sessionStorage.getItem('cerrados') || '')).length > 0);
  ok('la lista tiene a Laura con nombre y mail', JSON.stringify(await lista()) === JSON.stringify(['Laura / laura@test.com']) && (await texto('#recientes')).includes('Usuarios de esta computadora'));
  const atributos = await pg.$$eval('#loginForm input', (is) => is.map((i) => `${i.id} ${i.name} ${i.autocomplete} ${i.type}`));
  ok('el formulario es el que entiende el administrador de contraseñas', JSON.stringify(atributos) === JSON.stringify(['loginEmail username username email', 'loginClave password current-password password']));
  await pg.click('.reciente');
  ok('un clic completa el mail y pone el cursor en la contraseña', (await pg.inputValue('#loginEmail')) === LAURA.email && (await pg.evaluate(() => document.activeElement.id)) === 'loginClave');
  await pg.fill('#loginClave', 'algo de otro');
  await pg.click('#otraCuentaBtn');
  ok('"Usar otra cuenta" vacía los campos y va al mail', (await pg.inputValue('#loginEmail')) === '' && (await pg.inputValue('#loginClave')) === '' && (await pg.evaluate(() => document.activeElement.id)) === 'loginEmail');

  // ---------- entra Nicolás ----------
  await entrar(NICO);
  ok('entra el segundo empleado', (await texto('.page-title')).includes('Nicolás'));
  await pg.click('#caruBtn');
  await pg.waitForSelector('#caruPanel.show [data-car-tab="hoy"][aria-selected="true"]');
  await cuandoSeVea(() => texto('#caruPanel'), (t) => !t.includes('Cargando'));
  ok('no ve las tareas de Laura, y el panel arranca en Hoy', !(await texto('#caruPanel')).includes('de Laura') && (await texto('#caruBtn')).trim() === '');
  await pg.click('#caruCerrar');
  ok('no le queda el orden que había elegido Laura', ordenDeLaura === 'direccion' && (await pg.evaluate(() => localStorage.getItem('caruso.orden.contratos'))) === null);
  await ir(pg, '#/personas');
  ok('ni el filtro escrito', (await pg.$$eval('#view input[data-filtro]', (is) => is.every((i) => i.value === ''))));
  await cambiar();
  await pg.waitForSelector('#loginEmail');
  ok('sin nada escrito, cambia sin preguntar y va directo al ingreso', (await capa()) === 0);
  ok('la lista recuerda a los dos, el último primero', JSON.stringify(await lista()) === JSON.stringify(['Nicolás Ensayo / nico@test.com', 'Laura / laura@test.com']));

  // ---------- vuelve Laura: dos clics y la contraseña ----------
  await pg.click('.reciente >> nth=1');
  await pg.keyboard.type(LAURA.clave); await pg.keyboard.press('Enter');
  await pg.waitForSelector('.page-title:has-text("Hola, Laura")');
  ok('con el mail de la lista alcanza la contraseña', true);
  await abrirMenuUsuario(pg); await pg.click('#salirBtn'); await pg.waitForSelector('#loginEmail');
  await pg.click('[data-quitar="laura@test.com"]');
  ok('la X quita a uno', JSON.stringify(await lista()) === JSON.stringify(['Nicolás Ensayo / nico@test.com']));
  await pg.reload(); await pg.waitForSelector('.reciente');
  ok('y sigue quitado al recargar', (await lista()).length === 1);

  // ---------- sin nombre cargado ----------
  await entrar(SIN_NOMBRE);
  await abrirMenuUsuario(pg);
  ok('sin nombre cargado, el menú muestra el mail', (await texto('#menu-usuario .menu-quien b')) === SIN_NOMBRE.email);
  await pg.keyboard.press('Escape');

  // ---------- lo que queda guardado en la computadora ----------
  const guardado = await pg.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  const todo = JSON.stringify(guardado);
  ok('en localStorage solo hay claves de la app: ' + Object.keys(guardado).join(', '), Object.keys(guardado).every((k) => k.startsWith('caruso.')));
  ok('de cada usuario solo nombre y mail', JSON.parse(guardado['caruso.usuarios']).every((u) => Object.keys(u).sort().join() === 'email,nombre'));
  ok('sin contraseñas ni tokens', !todo.includes('clave-') && !todo.includes('eyJ') && !/token/i.test(todo));

  // ---------- cambios que no llegaron al servidor ----------
  await pg.context().route((u) => u.port === '8080', (r) => r.abort());
  await pg.evaluate(async () => { const m = await import('/src/services/datos.js'); m.guardar('personas', 'sinEnviar', { nombre: 'Sin', apellido: 'Enviar', roles: ['Inquilino'] }); });
  await cambiar();
  await pg.waitForSelector('#capaSalida', { timeout: 15000 });
  ok('sin conexión avisa que hay cambios sin enviar', (await texto('#capaSalida')).includes('no llegaron al servidor'));
  await pg.click('#capaSeguir');
  await pg.context().unrouteAll({ behavior: 'ignoreErrors' });

  // ---------- el cambio hecho en otra pestaña ----------
  const otra = await app.nueva('empleado');
  await otra.goto(`http://127.0.0.1:${PUERTO}/#/personas?q=Juan`);
  const segunda = await otra.context().newPage();
  await segunda.goto(`http://127.0.0.1:${PUERTO}/`);
  await segunda.waitForSelector('.page-title:has-text("Hola")');
  await abrirMenuUsuario(segunda); await segunda.click('#salirBtn');
  await otra.waitForSelector('#loginEmail');
  ok('si se sale en otra pestaña, esta también queda limpia', (await otra.evaluate(() => location.hash)) === '');

  // ---------- la lista llena a 1366x768, y en el celular ----------
  const llena = JSON.stringify([1, 2, 3, 4, 5].map((n) => ({ nombre: 'Persona de Prueba con Nombre Largo ' + n, email: `una.direccion.bastante.larga.numero${n}@prueba.invalid` })));
  await otra.evaluate((t) => localStorage.setItem('caruso.usuarios', t), llena);
  await otra.reload(); await otra.waitForSelector('.reciente');
  const caja = await otra.locator('#loginBtn').boundingBox();
  ok(`a 1366x768, con 5 usuarios "Entrar" se ve sin bajar (${Math.round(caja.y + caja.height)} px)`, caja.y + caja.height <= 768);
  await otra.waitForTimeout(500);
  await otra.screenshot({ path: (process.env.SHOTS || tmpdir()) + '/ingreso-pc.png' });
  await otra.setViewportSize({ width: 375, height: 667 });
  const ancho = () => otra.evaluate(() => document.documentElement.scrollWidth);
  ok('en el celular el ingreso no se sale del ancho', (await ancho()) <= 375);
  await otra.screenshot({ path: (process.env.SHOTS || tmpdir()) + '/ingreso-celular.png', fullPage: true });
  await otra.click('.reciente >> nth=0');
  await otra.fill('#loginEmail', LAURA.email); await otra.fill('#loginClave', LAURA.clave); await otra.click('#loginBtn');
  await otra.waitForSelector('.page-title:has-text("Hola")');
  await abrirMenuUsuario(otra);
  ok('en el celular el menú tiene "Cambiar de usuario" y entra en la pantalla', await otra.locator('#cambiarBtn').isVisible() && (await ancho()) <= 375);
  await otra.click('#cambiarBtn'); await otra.waitForSelector('#loginEmail');
  ok('y cambia de usuario', true);

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
