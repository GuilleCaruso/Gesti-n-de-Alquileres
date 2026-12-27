// Aspecto, transiciones y celular: líneas de las tablas, entrada de la pantalla, menos movimiento, respuesta de los
// botones, pantallas vacías, título de la pestaña y, en el celular, tarjetas, montos enteros y nada que se salga.
import { arrancar, cerrarVentana, cuandoSeVea, DIRECCION_LARGA, escribir, ir, ok, quieta } from './semilla.mjs';

const app = await arrancar({ puerto: 5251 });
const RUTAS = ['#/inicio', '#/cobranzas', '#/deudores', '#/deudores?tab=finalizados', '#/aumentos', '#/entrada', '#/entrada/nueva', '#/contratos', '#/contratos?filtro=finalizados', '#/propiedades', '#/propiedades/pro02', '#/propiedades/pro02?tab=contrato',
  '#/propiedades/pro01?tab=cobros', '#/personas', '#/propietarios', '#/propietarios/per02', '#/gastos', '#/servicios', '#/servicios?t=configurar', '#/arreglos', '#/arreglos?t=arreglados', '#/caja', '#/caja/cta1', '#/caja/cta3',
  '#/familia', '#/familia/per12', '#/carmencita', '#/carmencita?t=casos', '#/carmencita?t=nuevo', '#/configuracion'];
const SOLO_ADMIN = ['#/usuarios', '#/importar', '#/carmencita?t=flujos'];

// lo que está mal en la pantalla: se sale, un monto partido o suelto, una celda de botones que no es celda
const revisar = (pg) => pg.evaluate(() => {
  const mal = [];
  if (document.documentElement.scrollWidth > innerWidth) mal.push(`se sale ${document.documentElement.scrollWidth - innerWidth}px`);
  const raiz = document.getElementById('view');
  raiz.querySelectorAll('.monto').forEach((m) => { if (m.getClientRects().length > 1) mal.push('monto partido: ' + m.textContent); });
  const camino = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  while (camino.nextNode()) { const t = camino.currentNode; if (/\$ -?\d/.test(t.data) && !t.parentElement.closest('.monto, option')) mal.push('monto suelto: ' + t.data); }
  if (innerWidth > 600) raiz.querySelectorAll('td').forEach((td) => {
    if (td.offsetParent && (getComputedStyle(td).display !== 'table-cell' || Math.abs(td.getBoundingClientRect().height - td.parentElement.getBoundingClientRect().height) > 1)) mal.push('celda cortada: ' + td.className);
  });
  else raiz.querySelectorAll('.btn, .pill, .tab-btn, .back-link').forEach((b) => { if (b.offsetParent && b.getBoundingClientRect().height < 39.5) mal.push('chico para tocar: ' + b.textContent.trim()); });
  return [...new Set(mal)];
});
// anota cada vez que la pantalla entra y cada botón que muestra que está guardando
const anotar = (pg) => pg.evaluate(() => {
  window.entradas = 0; window.ocupados = []; window.titulosImpresos = [];
  document.addEventListener('animationstart', (e) => { if (e.target.id === 'view') window.entradas += 1; });
  new MutationObserver((c) => c.forEach((m) => { if (m.target.classList.contains('ocupado')) window.ocupados.push(`${m.target.textContent.trim()}|${m.target.getAttribute('aria-busy')}`); })).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
  window.print = () => { window.titulosImpresos.push(document.title); window.dispatchEvent(new Event('afterprint')); };
});

try {
  await escribir('arreglos/arr90', { propertyId: 'pro03', ownerId: 'per01', contractId: null, descripcion: 'Seña $ 1.000 y $ a confirmar', especialista: '', urgente: false, etapa: 'Pendiente', costo: 0, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: '2026-12-05', obs: '', historial: [] });
  await escribir('familiares/per12', { tipo: 'corriente', activo: true, grupos: [], fijos: [] });
  for (const [quien, ancho] of [['admin', 1280], ['laura', 390]]) {
    const t = (n) => `${quien} ${ancho}: ${n}`;
    const pg = await app.nueva(quien);
    await pg.setViewportSize({ width: ancho, height: 844 });
    await anotar(pg);

    // ---------- título de la pestaña ----------
    const titulo = async (ruta) => { await ir(pg, ruta); return pg.title(); };
    ok(t('el título dice la pantalla'), /Cobranzas.* · Caruso$/.test(await titulo('#/cobranzas')));
    ok(t('… la dirección de la propiedad'), (await titulo('#/propiedades/pro02')).includes(DIRECCION_LARGA));
    ok(t('… y el nombre de la persona'), (await titulo('#/propietarios/per01')).includes('Ana Ejemplo'));

    // ---------- un "$" suelto en un texto no traba la pantalla ----------
    // un texto que se cambia por otro igual volvería a avisar sin fin y congelaría la página
    const responde = (hacer) => Promise.race([(async () => { await hacer(); return pg.evaluate(() => true); })().catch(() => false), new Promise((r) => setTimeout(r, 8000, false))]);
    const pagina = await responde(async () => {
      if (ancho < 600) await pg.click('#lupaBtn');
      for (const texto of ['$ ', '$ hola', 'pagó $ 1.000 y $ a confirmar']) { await pg.fill('#buscadorGlobal', texto); await pg.waitForTimeout(150); }
      await pg.fill('#buscadorGlobal', ''); await pg.keyboard.press('Escape');
    });
    ok(t('escribir "$ " en el buscador no traba la app'), pagina);
    if (!pagina) throw new Error('La página quedó trabada');
    await ir(pg, '#/arreglos?t=pendientes');
    const sena = pg.locator('#view tr', { hasText: 'Seña' }).first();
    ok(t('un texto guardado con "$" con y sin número se lee entero'), (await sena.innerText()).includes('Seña $ 1.000 y $ a confirmar') && (await sena.locator('.monto', { hasText: '$ 1.000' }).count()) === 1);

    // ---------- entrada de la pantalla ----------
    const entradas = () => pg.evaluate(() => window.entradas);
    let antes = await entradas();
    await ir(pg, '#/personas');
    ok(t('al cambiar de pantalla, entra una vez'), await entradas() === antes + 1);
    antes = await entradas();
    await escribir('personas/per99', { nombre: 'Recién', apellido: `Llegada ${ancho}`, roles: ['Garante'], telefono: '' });
    await cuandoSeVea(() => pg.innerText('#view'), (x) => x.includes(`Llegada ${ancho}`));
    await pg.fill('#filtroPersonas', 'ana');
    await quieta(pg);
    ok(t('ni los datos que llegan ni un filtro la mueven'), await entradas() === antes);
    await ir(pg, '#/aumentos');
    antes = await entradas();
    await pg.click('[data-nav="/aumentos?ver=todos"], .pill:has-text("Todos los contratos")');
    await quieta(pg);
    ok(t('ni una pestaña que suma un paso al historial'), await entradas() === antes);
    const dura = await pg.evaluate(() => { const v = document.getElementById('view'); v.classList.add('entra'); const s = getComputedStyle(v).animationDuration; v.classList.remove('entra'); return parseFloat(s); });
    ok(t(`la entrada es corta (${dura} s)`), dura > 0 && dura <= 0.2);
    await pg.emulateMedia({ reducedMotion: 'reduce' });
    const quietos = await pg.evaluate(() => { const v = document.getElementById('view'); v.classList.add('entra'); const r = [v, document.getElementById('modalOverlay'), document.getElementById('toast'), document.getElementById('caruPanel')].map((e) => [getComputedStyle(e).animationDuration, getComputedStyle(e).transitionDuration].join()); v.classList.remove('entra'); return r; });
    ok(t('con "reducir movimiento" no se mueve nada'), quietos.every((q) => q.split(',').every((x) => parseFloat(x) === 0)));
    await pg.emulateMedia({ reducedMotion: 'no-preference' });

    // ---------- pantallas vacías: qué pasa y qué hacer ----------
    for (const ruta of ['#/personas', '#/propiedades', '#/contratos', '#/deudores', '#/propietarios', '#/entrada']) {
      await ir(pg, `${ruta}?q=zzzz`);
      const e = pg.locator('#view .empty-state');
      ok(t(`${ruta} vacía dice qué hacer`), await e.count() === 1 && await e.locator('svg').count() === 1 && await e.locator('.empty-state-title + div').count() === 1);
    }

    // ---------- respuesta: teclado y guardando ----------
    await ir(pg, '#/personas');
    await pg.focus('#filtroPersonas');
    await pg.keyboard.press('Tab');
    ok(t('la fila con el foco del teclado se nota'), await pg.evaluate(() => document.activeElement.tagName === 'TR' && getComputedStyle(document.activeElement).outlineStyle === 'solid'));
    await pg.click('[data-accion="nueva-persona"]');
    await pg.fill('#peNombre', 'Nueva'); await pg.fill('#peApellido', `Prueba ${ancho}`);
    await pg.locator('#modalOverlay input[type=checkbox]').first().check();
    await pg.click('#modalOverlay .btn-primary');
    await pg.waitForFunction(() => !document.getElementById('modalOverlay').classList.contains('show'));
    ok(t('mientras se guarda, el botón lo muestra'), (await pg.evaluate(() => window.ocupados)).some((x) => x.endsWith('|true')));

    // ---------- lo impreso lleva el título de siempre ----------
    await ir(pg, '#/cobranzas');
    const enPantalla = await pg.title();
    await pg.click('[data-accion="recibos-del-mes"]');
    await pg.click('#rcOk');
    await pg.waitForSelector('#printArea .doc-page', { state: 'attached' });
    ok(t('al imprimir, el título de siempre; después vuelve el de la pantalla'), (await pg.evaluate(() => window.titulosImpresos)).join() === 'Gestión de alquileres · Caruso' && await pg.title() === enPantalla);
    ok(t('en lo impreso no se toca ningún monto'), await pg.evaluate(() => document.getElementById('printArea').textContent.includes('$ ') && !document.querySelector('#printArea .monto, #printArea [data-titulo]')));

    // ---------- todas las pantallas ----------
    for (const ruta of quien === 'admin' ? [...RUTAS, ...SOLO_ADMIN] : RUTAS) {
      await ir(pg, ruta);
      const mal = await revisar(pg);
      ok(t(`${ruta} se ve bien${mal.length ? ': ' + mal.slice(0, 5).join(' / ') : ''}`), mal.length === 0);
    }
    ok(t('Mirta, con cuenta corriente, tiene su botón en Cobranzas'), (await ir(pg, '#/cobranzas?q=103'), await pg.locator('[data-accion="cargar-a-cuenta"]').isVisible()));

    // ---------- ventanas: nada se sale de costado ----------
    for (const [ruta, boton] of [['#/cobranzas', '[data-accion="cobrar"]'], ['#/cobranzas?q=102', '[data-accion="recibo"], [data-accion="ver-recibo"]'], ['#/personas', '[data-accion="nueva-persona"]'], ['#/contratos', '[data-accion="nuevo-contrato"]'], ['#/gastos', '[data-accion="nuevo-gasto"]'], ['#/caja', '[data-accion="transferir"]']]) {
      await ir(pg, ruta);
      await pg.locator(boton).first().click();
      await pg.waitForSelector('#modalOverlay.show');
      const sobra = await pg.evaluate(() => { const m = document.querySelector('#modalOverlay .modal-box'); return m.scrollWidth - m.clientWidth; });
      ok(t(`ventana ${boton.split('"')[1]}: entra entera${sobra > 0 ? `, sobran ${sobra}px` : ''}`), sobra <= 0);
      await cerrarVentana(pg);
    }

    // ---------- tarjetas en el celular ----------
    if (ancho < 600) {
      for (const [ruta, botones] of [['#/cobranzas', 1], ['#/deudores', 1], ['#/contratos', 0]]) {
        await ir(pg, ruta);
        const c = await pg.evaluate(() => [...document.querySelectorAll('.fichas > tbody > tr')].map((tr) => {
          const adentro = (el) => { const a = el?.getBoundingClientRect(); const b = tr.getBoundingClientRect(); return !!a && a.width > 0 && a.left >= b.left && a.right <= b.right + 0.5; };
          return { tarjeta: getComputedStyle(tr).display === 'grid', datos: ['.c-num', '.c-prop', '.c-monto'].every((q) => adentro(tr.querySelector(q))), botones: [...tr.querySelectorAll('.row-actions .btn')].filter(adentro).length };
        }));
        ok(t(`${ruta} en tarjetas, con lo importante y sus botones a la vista`), c.length > 4 && c.every((x) => x.tarjeta && x.datos && x.botones >= botones));
        ok(t(`${ruta} sin encabezado de tabla`), !await pg.locator('.fichas thead').isVisible());
      }
    }
    await pg.context().close();
  }
  ok('sin errores en la consola' + (app.errores.length ? ': ' + app.errores.join(' | ') : ''), app.errores.length === 0);
} finally { await app.cerrar(); }
