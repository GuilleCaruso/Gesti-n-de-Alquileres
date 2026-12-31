// La barra de arriba: los grupos (con nombre, o juntos en ☰ cuando no entran), la campana, el menú de usuario, el teclado, lo que ve cada rol y 320 px.
import { tmpdir } from 'node:os';
import { arrancar, ok, quieta } from './semilla.mjs';
import { abrirMenuUsuario, cambiarTema, irPorMenu } from './menu.mjs';

const SHOTS = process.env.SHOTS || tmpdir();
const GRUPOS = {
  Cobranza: ['/cobranzas', '/deudores', '/aumentos'],
  'Administración': ['/entrada', '/contratos', '/propiedades', '/personas', '/tickets'],
  Propietarios: ['/propietarios', '/gastos', '/servicios', '/arreglos', '/caja', '/familia'],
  Sistema: ['/importar', '/usuarios', '/configuracion'],
};
const CON_NOMBRE = ['Cobranza', 'Administración', 'Propietarios'];

const app = await arrancar({ puerto: 5241 });
// en angosto las secciones están todas en el ☰
async function irPorAncho(pg, ruta) {
  await pg.click('#navList [data-menu="menu-todo"]');
  await pg.click(`#menu-todo [data-nav="${ruta}"]`);
}
try {
  const admin = await app.nueva('admin');
  const MENUS = { Cobranza: 'cobranza', 'Administración': 'administracion', Propietarios: 'propietarios', Sistema: 'sistema', 'Menú': 'todo' };
  const boton = (nombre) => `#navList [data-menu="menu-${MENUS[nombre]}"]`;
  const hash = (pg) => pg.evaluate(() => location.hash);
  const abiertos = (pg) => pg.locator('.topbar .menu-lista:not([hidden])').count();
  const marcados = (pg) => pg.locator('#navList [data-grupo].active').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
  const foco = (pg) => pg.evaluate(() => { const e = document.activeElement; return e.dataset.nav || e.getAttribute('aria-label') || (e.dataset.menu && e.textContent.trim()) || e.id; });

  // ---------- la barra ----------
  ok('no hay barra lateral', (await admin.locator('.sidebar, #hamburgerBtn').count()) === 0);
  const alto = (await admin.locator('.topbar').boundingBox()).height;
  ok(`la barra no suma alto (${alto} px, antes 69)`, alto <= 69);
  const contenido = await admin.locator('.content-inner').boundingBox();
  ok(`el contenido usa el ancho de la pantalla (${contenido.width} px)`, contenido.width >= 1366 - 56 - 20);
  const enBarra = await admin.locator('#navList [data-grupo]').evaluateAll((l) => l.map((b) => [b.textContent.trim(), b.getAttribute('aria-label'), b.title, b.querySelectorAll('svg').length]));
  ok('tres grupos con nombre y flechita, en orden, y Sistema con ícono y nombre al pasar el mouse: ' + JSON.stringify(enBarra),
    JSON.stringify(enBarra) === JSON.stringify([...CON_NOMBRE.map((n) => [n, null, '', 1]), ['', 'Sistema', 'Sistema', 1]]));
  // una sola línea, y el buscador con lugar para escribir, también con el aviso de pruebas puesto
  const ponerAviso = (pg) => pg.evaluate(() => { if (!document.getElementById('avisoPruebas')) document.querySelector('.barra-marca').insertAdjacentHTML('beforeend', '<span class="aviso-pruebas" id="avisoPruebas">PRUEBAS<span class="aviso-largo"> · datos de mentira</span></span>'); });
  await ponerAviso(admin);
  for (const ancho of [901, 1024, 1366]) {
    await admin.setViewportSize({ width: ancho, height: 768 });
    const m = await admin.evaluate(() => {
      const centros = [...document.querySelectorAll('.topbar button, .topbar input')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => r.top + r.height / 2);
      return { busca: document.getElementById('buscadorGlobal').getBoundingClientRect().width, desnivel: Math.max(...centros) - Math.min(...centros), sobra: document.documentElement.scrollWidth - document.documentElement.clientWidth, alto: document.querySelector('.topbar').getBoundingClientRect().height };
    });
    ok(`${ancho} px: tres nombres a la vista, una sola línea y buscador de ${Math.round(m.busca)} px`,
      (await admin.locator('#navList .barra-nombre:visible').count()) === 3 && m.desnivel < 2 && m.sobra <= 0 && m.alto <= 69 && m.busca >= 220);
  }
  await admin.evaluate(() => document.getElementById('avisoPruebas').remove());
  ok('Carmencita es una campana (el número y su panel: flujo-carmencita-panel)', (await admin.locator('#caruBtn > svg').count()) === 1);

  // ---------- abrir cada grupo y entrar a cada sección ----------
  for (const [nombre, rutas] of Object.entries(GRUPOS)) {
    await admin.click(boton(nombre));
    const items = await admin.locator(`${boton(nombre)} + .menu-lista [data-nav]`).evaluateAll((l) => l.map((b) => b.dataset.nav));
    ok(`${nombre}: se abre con sus secciones, cada una con ícono y nombre`, JSON.stringify(items) === JSON.stringify(rutas)
      && (await admin.locator(`${boton(nombre)} + .menu-lista [data-nav] svg`).count()) === rutas.length && (await abiertos(admin)) === 1);
    await admin.keyboard.press('Escape');
    for (const r of rutas) {
      await irPorMenu(admin, r);
      await quieta(admin);
      ok(`${r}: entra, cierra el desplegable y marca ${nombre}`, (await hash(admin)) === '#' + r && (await abiertos(admin)) === 0 && JSON.stringify(await marcados(admin)) === JSON.stringify([nombre]));
    }
  }
  await admin.click('.barra-logo');
  await quieta(admin);
  ok('el logo lleva a Inicio y no queda ningún grupo marcado', (await hash(admin)) === '#/inicio' && (await marcados(admin)).length === 0);

  // ---------- el buscador global sigue igual ----------
  await admin.fill('#buscadorGlobal', 'nogales');
  await admin.waitForSelector('#resultados.show .search-result');
  ok('el buscador global encuentra la propiedad', (await admin.locator('#resultados').innerText()).includes('Los Nogales 501'));
  await admin.fill('#buscadorGlobal', '');

  // ---------- campana ----------
  await admin.click(boton('Propietarios'));
  await admin.click('#caruBtn');
  await admin.waitForSelector('#caruPanel.show .caru-tabs');
  ok('la campana abre el panel de Carmencita y cierra el desplegable', (await abiertos(admin)) === 0 && (await admin.locator('#caruPanel').innerText()).includes('Carmencita'));
  await admin.keyboard.press('Escape');
  ok('Esc cierra el panel y el foco vuelve a la campana', (await admin.locator('#caruPanel.show').count()) === 0 && (await admin.evaluate(() => document.activeElement.id)) === 'caruBtn');

  // ---------- menú de usuario ----------
  ok('el tema y Salir ya no están sueltos en la barra', !(await admin.locator('#temaBtn').isVisible()) && !(await admin.locator('#salirBtn').isVisible()));
  await abrirMenuUsuario(admin);
  const usuario = await admin.locator('#menu-usuario').innerText();
  ok('muestra nombre, rol, tema y Salir', usuario.includes('guillermo') && usuario.includes('Administrador') && usuario.includes('Oscuro') && usuario.includes('Salir'));
  ok('el círculo tiene la inicial', (await admin.textContent('#usuarioBtn')).trim() === 'G');
  await admin.click('#temaBtn');
  ok('cambia el tema y el menú queda abierto', (await admin.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark' && (await abiertos(admin)) === 1);
  await admin.mouse.click(600, 500);
  ok('un clic afuera lo cierra', (await abiertos(admin)) === 0);

  // ---------- teclado ----------
  await admin.focus('#buscadorGlobal');
  const recorrido = [];
  for (let i = 0; i < 6; i++) { await admin.keyboard.press('Tab'); recorrido.push(await foco(admin)); }
  ok('Tab llega a cada grupo, a la campana y al usuario: ' + recorrido.join(', '), JSON.stringify(recorrido) === JSON.stringify([...Object.keys(GRUPOS), 'Carmencita', 'Usuario: guillermo']));
  await admin.focus(boton('Cobranza'));
  await admin.keyboard.press('Enter');
  ok('Enter abre y el foco entra al primero', (await abiertos(admin)) === 1 && (await foco(admin)) === '/cobranzas');
  const flechas = [];
  for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'End']) { await admin.keyboard.press(k); flechas.push(await foco(admin)); }
  ok('las flechas recorren el desplegable: ' + flechas.join(', '), JSON.stringify(flechas) === JSON.stringify(['/deudores', '/aumentos', '/cobranzas', '/aumentos', '/cobranzas', '/aumentos']));
  await admin.keyboard.press('Escape');
  ok('Esc cierra y el foco vuelve al ícono', (await abiertos(admin)) === 0 && (await foco(admin)) === 'Cobranza');
  await admin.keyboard.press('ArrowDown');
  await admin.keyboard.press('Tab');
  ok('Tab cierra y sigue en el grupo de al lado', (await abiertos(admin)) === 0 && (await foco(admin)) === 'Administración');
  await admin.keyboard.press('Enter');
  await admin.keyboard.press('Shift+Tab');
  ok('Mayúscula + Tab cierra y vuelve al botón', (await abiertos(admin)) === 0 && (await foco(admin)) === 'Administración');
  await admin.keyboard.press('Enter');
  await admin.keyboard.press('Enter');
  await quieta(admin);
  ok('Enter sobre una sección entra y el foco vuelve al ícono', (await hash(admin)) === '#/entrada' && (await abiertos(admin)) === 0 && (await foco(admin)) === 'Administración');

  // ---------- captura para revisar ----------
  await irPorMenu(admin, '/propietarios');
  await quieta(admin);
  await admin.screenshot({ path: SHOTS + '/barra-propietarios-oscuro-1366.png' });
  await admin.click(boton('Propietarios'));
  await admin.screenshot({ path: SHOTS + '/barra-desplegable-oscuro-1366.png' });
  await admin.keyboard.press('Escape');
  await cambiarTema(admin);
  await admin.screenshot({ path: SHOTS + '/barra-propietarios-claro-1366.png' });

  // ---------- al angostar, los tres nombres pasan al ☰ ----------
  await admin.click(boton('Cobranza'));
  await admin.setViewportSize({ width: 800, height: 700 });
  await admin.waitForSelector(boton('Menú'));
  ok('al angostar se cierra lo abierto y queda el ☰ con Sistema', (await abiertos(admin)) === 0 && (await admin.locator('#navList .barra-nombre').count()) === 0 && (await admin.locator('#navList [data-menu]').count()) === 2);
  ok('el ☰ queda marcado en una sección de sus grupos', JSON.stringify(await marcados(admin)) === JSON.stringify(['Menú']));
  await admin.focus(boton('Menú'));
  await admin.keyboard.press('Enter');
  await admin.keyboard.press('End');
  ok('con teclado: Enter abre el ☰ y Fin va al último', (await foco(admin)) === '/familia');
  await admin.keyboard.press('Escape');
  ok('Esc cierra y vuelve al ☰', (await abiertos(admin)) === 0 && (await foco(admin)) === 'Menú');
  // el ☰ con los tres títulos y las secciones de cada grupo
  const enMenu = async (pg) => {
    await pg.click(boton('Menú'));
    const lista = await pg.locator('#menu-todo [role="group"]').evaluateAll((l) => l.map((g) => [g.querySelector('.menu-titulo').textContent, [...g.querySelectorAll('[data-nav]')].map((b) => b.dataset.nav)]));
    await pg.keyboard.press('Escape');
    return JSON.stringify(lista);
  };
  const esperado = JSON.stringify(CON_NOMBRE.map((n) => [n, GRUPOS[n]]));
  ok('administrador: el ☰ tiene los tres grupos con sus secciones', (await enMenu(admin)) === esperado);
  await irPorAncho(admin, '/gastos');
  await quieta(admin);
  ok('desde el ☰ se entra a una sección', (await hash(admin)) === '#/gastos' && (await abiertos(admin)) === 0);
  await admin.setViewportSize({ width: 1366, height: 768 });
  await admin.waitForSelector(boton('Cobranza'));
  ok('al ensanchar vuelven los nombres, con el grupo marcado', JSON.stringify(await marcados(admin)) === JSON.stringify(['Propietarios']));

  // ---------- 320 px ----------
  const emp = await app.nueva('empleado');
  await emp.setViewportSize({ width: 320, height: 640 });
  await quieta(emp);
  // el aviso de pruebas solo sale compilando contra caruso-pruebas: se pone a mano para medir que entre
  await ponerAviso(emp);
  await emp.waitForSelector(boton('Menú'));
  ok('empleado en el celular: el ☰ tiene los tres grupos con sus secciones', (await enMenu(emp)) === esperado);
  const cortes = () => emp.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    const mal = [...document.querySelectorAll('.topbar button, .topbar input, .topbar .aviso-pruebas, .menu-lista:not([hidden])')]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -0.5 || r.right > ancho + 0.5); }).map((e) => e.id || e.getAttribute('aria-label') || e.className);
    if (document.documentElement.scrollWidth > ancho) mal.push('la página se desplaza de costado');
    return mal;
  });
  for (const tema of ['claro', 'oscuro']) {
    if (tema === 'oscuro') await cambiarTema(emp);
    let mal = await cortes();
    ok(`320 px ${tema}: la barra entra sin cortes ${mal}`, !mal.length);
    ok(`320 px ${tema}: el buscador es una lupa y el aviso de pruebas se ve`, (await emp.locator('#lupaBtn').isVisible()) && !(await emp.locator('#buscadorGlobal').isVisible()) && (await emp.locator('#avisoPruebas').isVisible()));
    await emp.screenshot({ path: SHOTS + `/barra-320-${tema}.png` });
    for (const nombre of ['Menú', 'Sistema']) {
      await emp.click(boton(nombre));
      mal = await cortes();
      ok(`320 px ${tema}: el desplegable de ${nombre} entra ${mal}`, !mal.length);
      await emp.keyboard.press('Escape');
    }
    await abrirMenuUsuario(emp);
    mal = await cortes();
    ok(`320 px ${tema}: el menú de usuario entra ${mal}`, !mal.length);
    await emp.keyboard.press('Escape');
    await emp.click('#lupaBtn');
    await emp.fill('#buscadorGlobal', 'nogales');
    await emp.waitForSelector('#resultados.show .search-result');
    mal = await cortes();
    ok(`320 px ${tema}: la lupa despliega el buscador y encuentra ${mal}`, !mal.length && (await emp.locator('#resultados').innerText()).includes('Los Nogales 501'));
    await emp.screenshot({ path: SHOTS + `/barra-320-buscando-${tema}.png` });
    await emp.keyboard.press('Escape');
    ok(`320 px ${tema}: Esc vuelve a la lupa`, !(await emp.locator('#buscadorGlobal').isVisible()));
  }

  // ---------- el empleado ----------
  await emp.setViewportSize({ width: 1366, height: 768 });
  await emp.waitForSelector(boton('Cobranza'));
  const rutas = await emp.locator('#navList [data-nav]').evaluateAll((l) => l.map((b) => b.dataset.nav));
  ok('el empleado no ve Importar datos ni Usuarios, y sí lo demás', JSON.stringify(rutas) === JSON.stringify(Object.values(GRUPOS).flat().filter((r) => r !== '/importar' && r !== '/usuarios')));
  await abrirMenuUsuario(emp);
  ok('su menú de usuario dice su nombre y rol', (await emp.locator('#menu-usuario').innerText()).includes('Laura') && (await emp.locator('#menu-usuario').innerText()).includes('Empleado'));
  await emp.click('#salirBtn');
  await emp.waitForSelector('#loginEmail');
  ok('Salir cierra la sesión', true);
  // ya sin la barra, cambiar el ancho no tiene que romper nada (el control de errores, abajo)
  await emp.setViewportSize({ width: 800, height: 700 });
  await emp.waitForTimeout(300);

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
