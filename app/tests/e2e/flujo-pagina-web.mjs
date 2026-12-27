// "Página web" en el menú de usuario: el sitio de la inmobiliaria se abre encima de la pantalla, se carga recién ahí,
// va aislado y Atrás lo cierra. Acá responde un sitio inventado: la prueba no sale a internet.
import { arrancar, ir, ok } from './semilla.mjs';
import { abrirMenuUsuario } from './menu.mjs';

const app = await arrancar({ puerto: 5250 });
const SITIO = 'https://www.carusopropiedades.com/';
const pedidos = [];
const responder = (pg) => pg.context().route(/carusopropiedades\.com/, (r) => {
  pedidos.push({ url: r.request().url(), ref: r.request().headers().referer || '' });
  return r.fulfill({ contentType: 'text/html', body: '<title>Sitio</title><h1>Sitio de prueba</h1><a href="/ventas">Ventas</a>' });
});
const abierta = (pg) => pg.locator('#webFondo.show iframe').count();
const espera = (pg) => pg.waitForTimeout(400);
const lugar = (pg) => pg.evaluate(() => history.state?.n);
const sitio = (pg) => pg.frames().find((f) => f.url().startsWith(SITIO));

try {
  for (const [quien, ancho] of [['admin', 1280], ['laura', 390]]) {
    const t = (n) => `${quien} ${ancho}: ${n}`;
    const pg = await app.nueva(quien);
    await pg.setViewportSize({ width: ancho, height: 800 });
    await responder(pg);
    pedidos.length = 0;
    await ir(pg, '#/cobranzas?p=2026-11');
    await ir(pg, '#/personas');
    const n = await lugar(pg);
    const abrir = async () => { await abrirMenuUsuario(pg); await pg.click('#webBtn'); await pg.frameLocator('#webFondo iframe').locator('h1').waitFor(); await espera(pg); };

    ok(t('no se carga nada hasta abrirla'), pedidos.length === 0);
    await abrir();
    const caja = await pg.locator('.web-caja').boundingBox();
    ok(t(`se abre casi a pantalla completa (${Math.round(caja.width)} x ${Math.round(caja.height)})`), caja.width >= ancho * 0.95 && caja.height >= 760);
    ok(t('sin mandar de dónde se vino'), pedidos.length === 1 && pedidos[0].url === SITIO && pedidos[0].ref === '');
    ok(t('es un diálogo con su nombre y el foco queda adentro'), await pg.evaluate(() => document.activeElement.id === 'webCerrar' && document.querySelector('.web-caja').getAttribute('aria-label') === 'Página web'));
    const externo = pg.locator('.web-cab a');
    ok(t('"Abrir en otra pestaña" va al mismo sitio, aislado'), (await externo.getAttribute('href')) === SITIO.slice(0, -1) && (await externo.getAttribute('target')) === '_blank' && (await externo.getAttribute('rel')).includes('noopener'));
    // el sitio no lee nada de la app ni la cambia de página
    const intento = await sitio(pg).evaluate(() => {
      const prueba = (f) => { try { f(); return 'pudo'; } catch { return 'no'; } };
      return [prueba(() => parent.document.body.innerText), prueba(() => parent.localStorage.length), prueba(() => { top.location.href = 'https://otro.example/'; })];
    });
    await espera(pg);
    ok(t('el sitio no puede leer la app ni cambiarla de página: ' + intento), intento.every((x) => x === 'no') && (await pg.evaluate(() => location.hash)) === '#/personas');

    await pg.goBack(); await espera(pg);
    ok(t('Atrás la cierra y deja la pantalla donde estaba'), !(await abierta(pg)) && (await pg.evaluate(() => location.hash)) === '#/personas' && (await lugar(pg)) === n);
    ok(t('al cerrarla no queda cargada'), (await pg.locator('iframe').count()) === 0);
    await abrir();
    await pg.keyboard.press('Escape'); await espera(pg);
    ok(t('Escape la cierra y el foco vuelve al menú'), !(await abierta(pg)) && (await lugar(pg)) === n && (await pg.evaluate(() => document.activeElement.id)) === 'usuarioBtn');

    // navegar adentro del sitio no deja pasos de más en la app
    await abrir();
    await pg.frameLocator('#webFondo iframe').locator('a').click();
    await espera(pg);
    ok(t('se puede navegar adentro'), !!pg.frames().find((f) => f.url() === SITIO + 'ventas'));
    await pg.click('#webCerrar'); await espera(pg);
    ok(t('Cerrar, después de navegar adentro, vuelve a la misma pantalla'), !(await abierta(pg)) && (await lugar(pg)) === n);
    await pg.goBack(); await espera(pg);
    ok(t('y un solo Atrás va a la pantalla anterior'), (await pg.evaluate(() => location.hash)) === '#/cobranzas?p=2026-11');

    // no toca lo que se estaba cargando en la pantalla
    await ir(pg, '#/entrada/nueva');
    await pg.fill('#entP1Dir', 'Calle de Prueba 9'); await espera(pg);
    await abrir();
    await pg.click('#webCerrar'); await espera(pg);
    ok(t('no se pierde lo que se estaba cargando'), (await pg.inputValue('#entP1Dir')) === 'Calle de Prueba 9');
  }
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.filter((e) => !/carusopropiedades|Unsafe attempt|sandbox/i.test(e)).length === 0);
} finally {
  await app.cerrar();
}
