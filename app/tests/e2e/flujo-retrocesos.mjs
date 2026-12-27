// Retrocesos y ventanas: Atrás cierra la ventana y no la pantalla de fondo, lo escrito no se pierde sin preguntar,
// el foco queda en la ventana, y "Volver a…" lleva a donde se estaba (con filtros, mes y posición).
// En computadora como administrador y en 390 px como empleado.
import { arrancar, ir, quieta, escribir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5249 });
const hash = (pg) => pg.evaluate(() => location.hash);
const abierta = (pg) => pg.evaluate(() => document.getElementById('modalOverlay').classList.contains('show'));
const largo = (pg) => pg.evaluate(() => history.length);
const atras = async (pg) => { await pg.evaluate(() => history.back()); await pg.waitForTimeout(350); };
const adelante = async (pg) => { await pg.evaluate(() => history.forward()); await pg.waitForTimeout(350); };
const pregunta = (pg) => pg.locator('#capaDescartar').count();
const espera = (pg) => pg.waitForTimeout(350);
const lugar = (pg) => pg.evaluate(() => history.state?.n);

async function recorrido(quien, ancho) {
  const t = (n) => `${quien} ${ancho}: ${n}`;
  const pg = await app.nueva(quien === 'administrador' ? 'admin' : 'laura');
  await pg.setViewportSize({ width: ancho, height: 800 });
  pg.setDefaultTimeout(8000);

  // ---- 1. Atrás cierra solo la ventana
  await ir(pg, '#/cobranzas?p=2026-11');
  await ir(pg, '#/personas');
  const n = await lugar(pg);
  await pg.click('[data-accion="nueva-persona"]');
  await espera(pg);
  await atras(pg);
  ok(t('Atrás cierra la ventana'), !(await abierta(pg)));
  ok(t('y se queda en la misma pantalla'), (await hash(pg)) === '#/personas');
  await adelante(pg);
  ok(t('Adelante no reabre nada ni deja una entrada de más'), !(await abierta(pg)) && (await hash(pg)) === '#/personas' && (await lugar(pg)) === n);
  await pg.click('[data-accion="nueva-persona"]'); await espera(pg);
  await pg.click('#modalOverlay [data-cerrar]'); await espera(pg);
  ok(t('al cerrar con Cancelar no queda una entrada fantasma'), (await lugar(pg)) === n);
  await atras(pg);
  ok(t('un Atrás más cambia de pantalla, con su mes'), (await hash(pg)) === '#/cobranzas?p=2026-11');

  // la flecha de la barra: igual
  await ir(pg, '#/personas');
  await pg.click('[data-accion="nueva-persona"]'); await espera(pg);
  await pg.evaluate(() => document.getElementById('volverBtn').click()); await espera(pg);
  ok(t('la flecha de la barra cierra solo la ventana'), !(await abierta(pg)) && (await hash(pg)) === '#/personas');

  // guardar: se cierra y no queda nada en el historial
  const n2 = await lugar(pg);
  await pg.click('[data-accion="nueva-persona"]'); await espera(pg);
  await pg.fill('#peNombre', 'Guardada'); await pg.fill('#peApellido', `De ${quien}`); await pg.locator('.peRol').first().check();
  await pg.locator('#modalOverlay .btn-primary').last().click();
  await pg.waitForFunction(() => !document.getElementById('modalOverlay').classList.contains('show')); await espera(pg);
  ok(t('al guardar no queda una entrada fantasma'), (await lugar(pg)) === n2);

  // una ventana que reemplaza a otra: una sola entrada
  await pg.evaluate(async () => { const b = await import('/src/ui/base.js'); b.confirmar('¿Una?', () => b.confirmar('¿Dos?', () => {})); }); await espera(pg);
  await pg.click('#confirmarBtn'); await espera(pg);
  ok(t('la segunda ventana usa la entrada de la primera'), (await abierta(pg)) && (await lugar(pg)) === n2 + 1);
  await atras(pg);
  ok(t('y Atrás la cierra'), !(await abierta(pg)) && (await lugar(pg)) === n2);

  // termina de guardar mientras se pregunta: se cierran la pregunta y la ventana, y no queda nada colgado
  await pg.click('[data-accion="nueva-persona"]'); await espera(pg);
  await pg.fill('#peNombre', 'Tarda en guardar');
  await atras(pg);
  const preguntaba = await pregunta(pg);
  await pg.evaluate(async () => (await import('/src/ui/base.js')).cerrarModal()); await espera(pg);
  ok(t('si termina de guardar mientras se pregunta, se cierra todo'), preguntaba === 1 && !(await abierta(pg)) && (await pregunta(pg)) === 0 && (await lugar(pg)) === n2 && (await hash(pg)) === '#/personas');

  // desde una ventana se pasa a otra pantalla: la ventana no queda en el medio
  await pg.evaluate(async () => { const b = await import('/src/ui/base.js'); b.abrirModal('<div class="section-title">Prueba</div><button data-cerrar data-nav="/gastos" id="irme">Ir</button>'); }); await espera(pg);
  await pg.click('#irme'); await quieta(pg);
  ok(t('desde una ventana se va a otra pantalla'), (await hash(pg)) === '#/gastos' && !(await abierta(pg)));
  await atras(pg);
  ok(t('y Atrás vuelve a la de antes, sin paradas de más'), (await hash(pg)) === '#/personas' && !(await abierta(pg)));

  // recargar con una ventana abierta
  await pg.click('[data-accion="nueva-persona"]'); await espera(pg);
  await pg.reload(); await pg.waitForSelector('.page-title'); await quieta(pg);
  ok(t('al recargar con una ventana abierta no sobra una entrada'), (await lugar(pg)) === n2);

  // ---- 2. con datos escritos se pregunta
  const escribirAlgo = async () => { await pg.click('[data-accion="nueva-persona"]'); await espera(pg); await pg.fill('#peNombre', 'A medias'); };
  const sigue = async () => (await abierta(pg)) && (await pg.inputValue('#peNombre')) === 'A medias' && (await hash(pg)) === '#/personas';
  const formas = {
    Escape: () => pg.keyboard.press('Escape'),
    'clic afuera': () => pg.mouse.click(3, 795),
    Cancelar: () => pg.locator('#modalOverlay [data-cerrar]').last().click(),
    Atrás: () => atras(pg),
  };
  for (const [nombre, cerrar] of Object.entries(formas)) {
    await escribirAlgo();
    await cerrar(); await espera(pg);
    ok(t(`con datos escritos, ${nombre} pregunta y no pierde nada`), (await pregunta(pg)) === 1 && await sigue());
    if (!(await pregunta(pg))) { await pg.evaluate(() => document.getElementById('modalOverlay').classList.remove('show')); continue; }
    ok(t(`${nombre}: el foco queda en "Seguir editando"`), await pg.evaluate(() => document.activeElement.textContent === 'Seguir editando'));
    await pg.click('#capaSeguir'); await espera(pg);
    ok(t(`${nombre}: "Seguir editando" deja la ventana con lo escrito`), (await pregunta(pg)) === 0 && await sigue());
    await cerrar(); await espera(pg);
    await pg.click('#capaSalir'); await espera(pg);
    ok(t(`${nombre}: "Descartar" cierra y se queda en la pantalla`), !(await abierta(pg)) && (await hash(pg)) === '#/personas' && (await lugar(pg)) === n2);
  }
  // Atrás dos veces seguidas con datos: no se pierde nada
  await escribirAlgo();
  await atras(pg); await atras(pg);
  ok(t('dos Atrás seguidos con datos no los tiran'), await sigue());
  if (!(await pregunta(pg))) await pg.keyboard.press('Escape');
  await pg.click('#capaSalir'); await espera(pg);
  ok(t('y al descartar se sigue en una pantalla de la app, sin la ventana'), !(await abierta(pg)) && !(await pregunta(pg)));
  await ir(pg, '#/personas');
  // una dirección escrita a mano, con datos en la ventana
  await escribirAlgo();
  await pg.evaluate(() => { location.hash = '#/gastos'; }); await espera(pg);
  ok(t('una dirección escrita a mano también pregunta'), (await pregunta(pg)) === 1 && await sigue());
  await pg.click('#capaSalir'); await quieta(pg);
  ok(t('y al descartar va'), (await hash(pg)) === '#/gastos' && !(await abierta(pg)));
  await ir(pg, '#/personas');
  // o justo después de cerrar una ventana, cuando su entrada todavía se está sacando
  await pg.click('[data-accion="nueva-persona"]'); await espera(pg);
  await pg.evaluate(async () => { (await import('/src/ui/base.js')).cerrarModal(); await new Promise((r) => setTimeout(r, 1)); location.hash = '#/gastos'; });
  await pg.waitForTimeout(600); await quieta(pg);
  ok(t('una dirección escrita mientras se cierra una ventana no se pierde'), (await hash(pg)) === '#/gastos' && (await pg.innerText('.page-title')).includes('Gastos'));
  await atras(pg);
  ok(t('y Atrás vuelve a la pantalla de antes'), (await hash(pg)) === '#/personas' && !(await abierta(pg)));

  // ---- 3. foco
  await pg.focus('[data-accion="nueva-persona"]');
  await pg.keyboard.press('Enter'); await espera(pg);
  const dialogo = await pg.evaluate(() => { const b = document.querySelector('#modalOverlay .modal-box'); return [b.getAttribute('role'), b.getAttribute('aria-modal'), b.getAttribute('aria-label')]; });
  ok(t('la ventana es un diálogo con su nombre: ' + dialogo), dialogo[0] === 'dialog' && dialogo[1] === 'true' && !!dialogo[2]);
  let adentro = true;
  for (let i = 0; i < 40; i++) { await pg.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab'); adentro = adentro && await pg.evaluate(() => document.querySelector('#modalOverlay').contains(document.activeElement)); }
  ok(t('Tab no sale de la ventana'), adentro);
  await pg.keyboard.press('Escape'); await espera(pg);
  ok(t('al cerrarla el foco vuelve al botón'), await pg.evaluate(() => document.activeElement.dataset.accion === 'nueva-persona'));
  ok(t('una ventana cerrada no se alcanza con el teclado'), await pg.evaluate(() => getComputedStyle(document.getElementById('modalOverlay')).visibility === 'hidden'
    && getComputedStyle(document.getElementById('caruFondo')).visibility === 'hidden'));

  // ---- cobrar: la ventana del cobro y la del recibo usan una sola entrada, y al cerrar no queda ninguna
  const contrato = quien === 'administrador' ? 'con04' : 'con05';
  await ir(pg, '#/cobranzas');
  const nCobro = await lugar(pg);
  await pg.click(`#view [data-accion="cobrar"][data-id^="${contrato}"]`); await espera(pg);
  await pg.selectOption('#coMedio', 'Efectivo'); await pg.click('#coOk');
  await pg.waitForSelector('#modalOverlay.show:not(:has(#coOk)) [data-cerrar]'); await espera(pg);
  ok(t('el recibo que se abre al cobrar usa la misma entrada'), (await lugar(pg)) === nCobro + 1);
  await atras(pg);
  ok(t('y Atrás lo cierra y se queda en Cobranzas'), !(await abierta(pg)) && (await hash(pg)) === '#/cobranzas' && (await lugar(pg)) === nCobro);

  // ---- 4. volver a donde se estaba
  await ir(pg, '#/cobranzas?p=2026-11&q=nogales');
  await pg.locator('#view a[data-nav^="/propiedades/pro03"]').first().click(); await quieta(pg);
  const volver = pg.locator('#view .back-link').first();
  ok(t('el botón dice a dónde vuelve: ' + await volver.innerText()), (await volver.innerText()).trim() === 'Volver a Cobranzas y recibos');
  await pg.locator('#view .tab-btn', { hasText: 'Contrato' }).first().click().catch(() => {}); await quieta(pg);
  await volver.click(); await quieta(pg);
  ok(t('vuelve con su mes y su filtro'), (await hash(pg)) === '#/cobranzas?p=2026-11&q=nogales');
  // con posición
  await ir(pg, '#/propiedades');
  await pg.setViewportSize({ width: ancho, height: 400 });
  await pg.evaluate(() => window.scrollTo(0, 260)); await espera(pg);
  const y = await pg.evaluate(() => window.scrollY);
  await pg.evaluate(() => document.querySelector('#view [data-nav^="/propiedades/pro0"]').click()); await quieta(pg);
  await volver.click(); await quieta(pg);
  ok(t(`vuelve a la misma altura (${y})`), y > 0 && Math.abs((await pg.evaluate(() => window.scrollY)) - y) < 5);
  await pg.setViewportSize({ width: ancho, height: 800 });
  pg.setDefaultTimeout(8000);
  // directo por un link: a la lista
  const p2 = await pg.context().newPage();
  await p2.goto(pg.url().split('#')[0] + '#/propiedades/pro01'); await p2.waitForSelector('#view .back-link'); await quieta(p2);
  ok(t('entrando directo dice "Volver a Propiedades"'), (await p2.innerText('#view .back-link')).trim() === 'Volver a Propiedades');
  await p2.click('#view .back-link'); await quieta(p2);
  ok(t('y va a la lista'), (await hash(p2)) === '#/propiedades');
  await p2.close();
  // de una ficha a otra ficha
  await ir(pg, '#/propiedades/pro01'); await pg.locator('#view a[data-nav="/propietarios/per01"]').first().click(); await quieta(pg);
  ok(t('en la ficha del propietario dice la dirección de la que se vino'), (await volver.innerText()).trim() === 'Volver a Las Lilas 640, PB A');

  // ---- 5. las pestañas no suman pasos
  await ir(pg, '#/propiedades/pro01');
  const l = await largo(pg);
  const tabs = pg.locator('#view [data-param="tab"]');
  for (let i = 0; i < await tabs.count(); i++) { await tabs.nth(i).click(); await espera(pg); }
  ok(t('las pestañas no suman pasos al historial'), (await tabs.count()) > 1 && (await largo(pg)) === l);

  // ---- 12. filas con el teclado
  await ir(pg, '#/propiedades');
  const fila = pg.locator('#view tr.clickable[data-nav="/propiedades/pro01"]').first();
  await fila.focus(); await pg.keyboard.press('Enter'); await quieta(pg);
  ok(t('una fila se abre con Enter'), (await hash(pg)) === '#/propiedades/pro01');

  // ---- el asistente de Entrada: una sola pregunta, y "Quedarse" no mueve nada
  await ir(pg, '#/gastos'); await ir(pg, '#/entrada/nueva');
  await pg.fill('#entP1Dir', 'Calle de Prueba 1'); await espera(pg);
  const nEnt = await lugar(pg);
  await atras(pg);
  ok(t('Entrada con cambios: Atrás pregunta una vez y no se va'), (await pg.locator('#capaSalidaEntrada').count()) === 1 && (await hash(pg)).startsWith('#/entrada/nueva') && (await lugar(pg)) === nEnt);
  await pg.click('#entSalirQuedar'); await espera(pg);
  await pg.evaluate(async () => (await import('/src/ui/base.js')).confirmar('¿Seguro?', () => {})); await espera(pg);
  await atras(pg);
  ok(t('Entrada con una ventana abierta: Atrás cierra la ventana y no pregunta por la entrada'), !(await abierta(pg)) && (await pg.locator('#capaSalidaEntrada').count()) === 0 && (await pg.inputValue('#entP1Dir')) === 'Calle de Prueba 1' && (await lugar(pg)) === nEnt);
  ok(t('Entrada: "Quedarse" deja todo igual'), (await pg.locator('#entWizard').count()) === 1 && (await lugar(pg)) === nEnt);
  const enEntrada = async () => (await pg.locator('#entWizard').count()) === 1 && (await pg.inputValue('#entP1Dir')) === 'Calle de Prueba 1' && (await hash(pg)).startsWith('#/entrada/nueva');
  // un dato que llega en vivo mientras se vuelve de Atrás: no dibuja la otra pantalla ni borra lo escrito
  await pg.evaluate(async () => {
    const g = history.go.bind(history);
    history.go = (n) => setTimeout(() => { history.go = g; g(n); }, 500);
    g(-1);
  });
  await pg.waitForTimeout(200);
  await escribir('config/indices', { ICL: 7.5, IPC: 6, prueba: quien });
  await pg.waitForTimeout(700);
  ok(t('Entrada: un dato en vivo mientras se vuelve de Atrás no borra lo escrito'), await enEntrada() && (await pg.locator('#capaSalidaEntrada').count()) === 1);
  await pg.click('#entSalirQuedar'); await espera(pg);
  // una navegación que llega tarde (después de esperar al servidor) también pregunta
  await pg.evaluate(async () => (await import('/src/ui/historial.js')).navegar('/personas')); await espera(pg);
  ok(t('Entrada: una navegación de la app también pregunta'), await enEntrada() && (await pg.locator('#capaSalidaEntrada').count()) === 1);
  await pg.click('#entSalirQuedar'); await espera(pg);
  await atras(pg); await pg.click('#entSalirDescartar'); await quieta(pg);
  ok(t('Entrada: descartar va a la pantalla anterior'), (await hash(pg)) === '#/gastos' && (await pg.locator('#capaSalidaEntrada').count()) === 0);

  // entrando directo por un link, "Volver a Entrada" pregunta una vez
  const p3 = await pg.context().newPage();
  p3.setDefaultTimeout(8000);
  await p3.goto(pg.url().split('#')[0] + '#/entrada/nueva'); await p3.waitForSelector('#entP1Dir'); await quieta(p3);
  await p3.fill('#entP1Dir', 'Calle de Prueba 2'); await espera(p3);
  await p3.click('#view .back-link'); await espera(p3);
  ok(t('Entrada directa: "Volver a Entrada" pregunta'), (await p3.locator('#capaSalidaEntrada').count()) === 1);
  await p3.click('#entSalirQuedar'); await espera(p3);
  ok(t('Entrada directa: "Quedarse" conserva lo escrito'), (await p3.inputValue('#entP1Dir')) === 'Calle de Prueba 2');
  await p3.click('#view .back-link'); await p3.click('#entSalirDescartar'); await quieta(p3);
  ok(t('Entrada directa: descartar va a la lista, sin preguntar de nuevo'), (await hash(p3)) === '#/entrada' && (await p3.locator('#capaSalidaEntrada').count()) === 0);
  await p3.click('[data-accion="nueva-entrada"], [data-nav="/entrada/nueva"]'); await p3.waitForSelector('#entP1Dir');
  await p3.close();
  // una ventana con datos y una navegación de la app
  await ir(pg, '#/personas'); await escribirAlgo();
  await pg.evaluate(async () => (await import('/src/ui/historial.js')).navegar('/gastos')); await espera(pg);
  ok(t('una navegación de la app no se lleva una ventana con datos sin preguntar'), (await pregunta(pg)) === 1 && await sigue());
  await pg.click('#capaSalir'); await quieta(pg);
  ok(t('y al descartar va, preguntando una sola vez'), (await hash(pg)) === '#/gastos' && !(await abierta(pg)) && !(await pregunta(pg)));

  // ---- panel de Carmencita: Atrás lo cierra
  await pg.click('#caruBtn'); await espera(pg);
  await atras(pg);
  ok(t('Atrás cierra el panel de Carmencita y se queda'), (await hash(pg)) === '#/gastos' && !(await pg.evaluate(() => document.getElementById('caruFondo').classList.contains('show'))));
  await pg.context().close();
}

try {
  await escribir('familiares/per12', { tipo: 'corriente', activo: true, grupos: [], fijos: [] });
  await Promise.all([recorrido('administrador', 1280), recorrido('empleado', 390)]);
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
