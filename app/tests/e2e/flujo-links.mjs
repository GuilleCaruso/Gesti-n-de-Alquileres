// Links y buscador: cada cosa lleva a donde tiene que llevar, con su mes o filtro puesto; el empleado no llega a nada
// que no puede ver, y ningún link queda muerto. En computadora como administrador y en 390 px como empleado.
import { arrancar, cuandoSeVea, escribir, ir, ok, quieta } from './semilla.mjs';

const app = await arrancar({ puerto: 5248 });
const hash = (pg) => pg.evaluate(() => location.hash);
const por = { creadoPor: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', creadoEn: { __ts: '2026-11-20T15:00:00Z' } };
const mov = (cuentaId, tipo, monto, fecha, titular, origen, extra = {}) => ({ cuentaId, moneda: 'ARS', soloAdmin: cuentaId === 'cta2', tipo, monto, fecha, reparto: [{ titular, monto }], origen, ...por, ...extra });

async function sembrar() {
  await escribir('familiares/per12', { tipo: 'corriente', activo: true, grupos: [], fijos: [] });
  await escribir('familiares/per21', { tipo: 'dueno', activo: true, grupos: [], fijos: [] });
  await escribir('familiaRenglones/ren1', { personaId: 'per12', tipo: 'alquiler', fecha: '2026-12-05', concepto: 'Los Nogales 501 – octubre 2026', monto: 90000, moneda: 'ARS', reservado: false, contractId: 'con03', periodo: '2026-10', ...por });
  await escribir('familiaRenglones/ren2', { personaId: 'per12', tipo: 'suBancoNuestro', fecha: '2026-12-06', concepto: 'Agua – Los Nogales 501', monto: 18500, moneda: 'ARS', reservado: false, gastoId: 'gas02', ...por });
  await escribir('familiaRenglones/ren3', { personaId: 'per12', tipo: 'pagamos', fecha: '2026-12-12', concepto: 'Tarjeta', monto: 5000, moneda: 'ARS', reservado: false, cuentaId: 'cta1', movimientoId: 'mov13', ...por });
  await escribir('liquidaciones/liq1', { numero: 7, ownerId: 'per01', periodo: '2026-11', estado: 'emitida', moneda: 'ARS', renglones: [], movimientos: [], total: 1000, fecha: '2026-12-10', ...por });
  await escribir('movimientos/mov10', mov('cta1', 'egreso', 1000, '2026-12-10', 'prop:per01', { tipo: 'liquidacion', id: 'liq1', detalle: 'Liquidación 0007' }));
  await escribir('movimientos/mov11', mov('cta1', 'egreso', 25000, '2026-12-07', 'prop:per02', { tipo: 'arreglo', id: 'arr05', detalle: 'Persiana' }, { propertyId: 'pro02' }));
  await escribir('arreglos/arr05', { propertyId: 'pro02', ownerId: 'per02', contractId: null, descripcion: 'Persiana', especialista: 'Especialista de Prueba', urgente: false, etapa: 'Arreglado', costo: 25000, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: '2026-11-20', fechaArreglado: '2026-11-28', fechaPago: '2026-12-07', movimientoId: 'mov11', cuentaId: 'cta1', obs: '', historial: [], ...por });
  await escribir('movimientos/mov12', mov('cta1', 'egreso', 3000, '2026-12-11', 'sinAsignar', { tipo: 'transferencia', id: 'tra1', detalle: 'A la caja reservada' }, { transferenciaId: 'tra1' }));
  await escribir('movimientos/mov12b', mov('cta2', 'ingreso', 3000, '2026-12-11', 'sinAsignar', { tipo: 'transferencia', id: 'tra1', detalle: 'Desde Caja chica' }, { transferenciaId: 'tra1' }));
  await escribir('movimientos/mov13', mov('cta1', 'egreso', 5000, '2026-12-12', 'cc:per12', { tipo: 'familia', id: 'ren3', detalle: 'Tarjeta' }));
}

const PROHIBIDO = ['#/usuarios', '#/configuracion', '#/caja/cta2'];

async function recorrido(quien, ancho) {
  const admin = quien === 'administrador';
  const t = (n) => `${quien} ${ancho}: ${n}`;
  const pg = await app.nueva(admin ? 'admin' : 'laura');
  pg.setDefaultTimeout(8000);
  await pg.setViewportSize({ width: ancho, height: 800 });
  // toca el link que tiene ese texto y dice a dónde llevó
  const lleva = async (desde, donde, texto) => {
    await ir(pg, desde);
    const link = pg.locator(`${donde} a.enlace-ficha`, { hasText: texto }).first();
    if (!(await link.count())) return 'sin link';
    await link.click();
    await cuandoSeVea(() => hash(pg), (h) => h !== desde);
    await quieta(pg);
    return hash(pg);
  };
  const va = async (n, desde, donde, texto, destino) => { const h = await lleva(desde, donde, texto); ok(t(`${n} → ${h}`), h === destino); };

  // ---- caja
  await va('el titular lleva a la ficha del propietario', '#/caja/cta1', '#cajaTitulares', 'Ana Ejemplo', '#/propietarios/per01');
  await va('el titular con cuenta corriente lleva a su cuenta', '#/caja/cta1', '#cajaTitulares', 'Hipótesis', '#/familia/per12');
  await va('un cobro lleva a Cobranzas con su mes', '#/caja/cta1', '#view', 'Alquiler – Las Lilas', '#/cobranzas?p=2026-12&q=101');
  await va('un gasto lleva a Gastos con su mes y propiedad', '#/caja/cta3', '#view', 'Luz – Las Lilas', '#/gastos?p=2026-12&pr=pro01');
  await va('una liquidación lleva a la del propietario', '#/caja/cta1', '#view', 'Liquidación 0007', '#/propietarios/per01');
  ok(t('con esa liquidación abierta'), (await pg.locator('#modalOverlay.show').innerText()).includes('0007'));
  await pg.keyboard.press('Escape');
  await va('un arreglo lleva a Arreglos en su pestaña', '#/caja/cta1', '#view', 'Persiana', '#/arreglos?t=arreglados&p=2026-11&pr=pro02');
  await va('un pago de la familia lleva a su cuenta y mes', '#/caja/cta1', '#view', 'Tarjeta', '#/familia/per12?p=2026-12');
  await va(admin ? 'una transferencia lleva a la otra cuenta' : 'el empleado no llega a la caja reservada por una transferencia', '#/caja/cta1', '#view', 'Transferencia a', admin ? '#/caja/cta2?p=2026-12' : 'sin link');

  // ---- familia
  await va('el alquiler sin cobrar lleva a la propiedad', '#/familia/per12', '#familiaAlquileres', 'Los Nogales 501', '#/propiedades/pro03');
  await va('y al contrato', '#/familia/per12', '#familiaAlquileres', 'N° 103', '#/propiedades/pro03?tab=contrato&c=con03');
  await va('un gasto de una propiedad lleva a la propiedad', '#/familia/per12?p=2026-12', '#view', 'Agua – Los Nogales', '#/propiedades/pro03');

  // ---- datos de una persona
  await ir(pg, '#/personas');
  const datosDe = async (id) => { await pg.click(`#view [data-accion="ver-persona"][data-id="${id}"]`); await pg.waitForSelector('#modalOverlay.show #peNombre'); };
  await datosDe('per01');
  await pg.click('#peFichas .task-row:has-text("Ficha de propietario") button'); await quieta(pg);
  ok(t('desde los datos de una persona se abre su ficha de propietario'), (await hash(pg)) === '#/propietarios/per01' && !(await pg.locator('#modalOverlay.show').count()));
  await ir(pg, '#/personas'); await datosDe('per12');
  ok(t('quien no es propietario no tiene ese acceso'), !(await pg.locator('#peFichas:has-text("Ficha de propietario")').count()));
  await pg.fill('#peNombre', 'A medias');
  await pg.click('#peFichas .task-row:has-text("Cuenta de la familia") button');
  await pg.waitForSelector('#capaDescartar');
  ok(t('con datos escritos pregunta antes de irse'), (await hash(pg)) === '#/personas' && (await pg.inputValue('#peNombre')) === 'A medias');
  await pg.click('#capaSalir'); await quieta(pg);
  ok(t('y al descartar abre la cuenta de la familia'), (await hash(pg)) === '#/familia/per12');

  // ---- contrato de alguien con cuenta corriente
  await va('el contrato lleva a la cuenta corriente', '#/propiedades/pro03?tab=contrato', '#view', 'Cuenta de', '#/familia/per12');

  // ---- buscador
  await ir(pg, '#/inicio');
  const buscar = async (q) => { if (await pg.locator('#lupaBtn').isVisible() && !(await pg.locator('#buscadorGlobal').isVisible())) await pg.click('#lupaBtn'); await pg.fill('#buscadorGlobal', q); await pg.waitForSelector('#resultados.show'); };
  const elegido = () => pg.evaluate(() => { const a = document.getElementById(document.getElementById('buscadorGlobal').getAttribute('aria-activedescendant')); return a && a.getAttribute('aria-selected') === 'true' ? a.querySelector('.search-result-title').textContent : null; });
  const titulos = () => pg.locator('#resultados .search-result-title').allInnerTexts();
  await buscar('ejemplo');
  let lista = await titulos();
  ok(t('el nombre de una persona va primero, antes que sus propiedades: ' + lista[0]), lista[0] === 'Ana Ejemplo' && lista.includes('Las Lilas 640, PB A'));
  await pg.keyboard.press('ArrowDown'); const uno = await elegido();
  await pg.keyboard.press('ArrowDown'); const dos = await elegido();
  await pg.keyboard.press('ArrowUp');
  ok(t(`las flechas eligen: ${uno}, ${dos}`), uno === lista[0] && dos === lista[1] && (await elegido()) === uno && await pg.evaluate(() => document.activeElement.id === 'buscadorGlobal'));
  await pg.keyboard.press('ArrowUp');
  ok(t('desde el primero, para arriba va al último'), (await elegido()) === lista.at(-1));
  await pg.keyboard.press('Escape');
  ok(t('Escape cierra los resultados'), !(await pg.locator('#resultados.show').count()));
  await buscar('ejemplo'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); await quieta(pg);
  ok(t('Enter abre al propietario en su ficha'), (await hash(pg)) === '#/propietarios/per01' && !(await pg.locator('#resultados.show').count()));
  await buscar('maqueta'); await pg.keyboard.press('Enter'); await pg.waitForSelector('#modalOverlay.show #peNombre');
  ok(t('el resto abre sus datos'), (await pg.inputValue('#peApellido')) === 'Maqueta');
  await pg.keyboard.press('Escape'); await pg.waitForFunction(() => !document.querySelector('#modalOverlay.show') && !history.state?.capa);
  await buscar('lilas'); lista = await titulos();
  ok(t('una dirección sigue mostrando primero la propiedad'), lista[0] === 'Las Lilas 640, PB A');
  await pg.locator('#resultados .search-result').first().click(); await quieta(pg);
  ok(t('y con el mouse se abre'), (await hash(pg)) === '#/propiedades/pro01');

  // ---- ningún link muerto ni prohibido, en ninguna pantalla
  const pantallas = ['#/inicio', '#/propiedades', '#/propiedades/pro01', '#/propiedades/pro03?tab=contrato', '#/personas', '#/propietarios', '#/propietarios/per01', '#/contratos', '#/cobranzas', '#/deudores', '#/aumentos', '#/gastos', '#/servicios',
    '#/arreglos', '#/arreglos?t=apagar', '#/arreglos?t=arreglados', '#/liquidaciones', '#/caja', '#/caja/cta1', '#/caja/cta3', '#/familia', '#/familia/per12', '#/familia/per21', '#/cierre', '#/entrada', '#/adelantos', '#/carmencita'];
  const destinos = new Map();
  const mal = [];
  for (const p of pantallas) {
    await ir(pg, p);
    const r = await pg.evaluate(() => ({
      navs: [...document.querySelectorAll('#view [data-nav]')].map((x) => x.dataset.nav),
      // un link sin teclado o sin texto no sirve
      sinTexto: [...document.querySelectorAll('#view a')].filter((x) => !x.textContent.trim() || x.tabIndex < 0).length,
      filas: [...document.querySelectorAll('#view tr.clickable')].filter((x) => x.tabIndex < 0).length,
    }));
    if (r.sinTexto || r.filas) mal.push(`${p}: ${r.sinTexto} links sin texto o sin teclado, ${r.filas} filas sin teclado`);
    r.navs.forEach((n) => destinos.set('#' + n, p));
  }
  ok(t('todas las filas y links se alcanzan con el teclado ' + mal.join(' · ')), !mal.length);
  if (!admin) ok(t('ningún link del empleado va a algo que no puede ver'), ![...destinos.keys()].some((h) => PROHIBIDO.some((x) => h.startsWith(x))));
  // uno de cada tipo alcanza: misma pantalla y mismos parámetros
  const tipos = new Map([...destinos].map(([h, desde]) => [h.replace(/\/(pro|per|cta|con)\w+/, '/$1').replace(/=[^&]*/g, '='), [h, desde]]));
  const muertos = [];
  for (const [h, desde] of tipos.values()) {
    await ir(pg, h);
    const queda = await pg.evaluate(() => ({ hash: location.hash, texto: document.getElementById('view').innerText }));
    if (/No se encontr|no existe/i.test(queda.texto) || queda.hash.split('?')[0] !== h.split('?')[0]) muertos.push(`${h} (desde ${desde}) quedó en ${queda.hash}`);
  }
  ok(t(`los ${tipos.size} tipos de link llevan a una pantalla que existe ${muertos.join(' · ')}`), !muertos.length);
  // lo impreso no lleva links
  ok(t('en lo impreso no hay links'), !(await pg.evaluate(() => document.querySelectorAll('#printArea a, #printArea [data-nav], #printArea [data-accion]').length)));
  await pg.context().close();
}

try {
  await sembrar();
  await Promise.all([recorrido('administrador', 1280), recorrido('empleado', 390)]);
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
