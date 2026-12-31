// Inicio con mucho y con poco para atender, como administrador y empleado, en computadora y celular: el orden, que nada se
// repita, a dónde lleva cada cosa, "Ver las N", que los datos que llegan no muevan nada, y cada estado (tranquilo, cargando,
// sin conexión, con errores). Todo inventado.
import { arrancar, cerrarVentana, cuandoSeVea, DIRECCION_LARGA, escribir, ir, ok, quieta } from './semilla.mjs';
import { cambiarTema } from './menu.mjs';
import { tmpdir } from 'node:os';

const SHOTS = process.env.SHOTS || tmpdir();
const app = await arrancar({ puerto: 5253, tipografias: !!process.env.TIPOGRAFIAS });
const dos = (n) => String(n).padStart(2, '0');
const varios = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i + 1, dos(i + 1))));
const NOMBRES = ['Néstor', 'Santiago', 'Lucas', 'Graciela', 'Omar', 'Carla', 'Ramón', 'Inés', 'Tomás', 'Beatriz'];
const texto = async (pg, sel) => (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const hash = (pg) => pg.evaluate(() => location.hash);
const orden = (pg) => pg.evaluate(() => [...document.querySelectorAll('.ini-avisos, .ini-tiles, .ini-card, .srv-tarjeta')].map((x) => x.id || x.classList[x.classList.length - 1]).join(' '));
const sinSalirse = (pg) => pg.evaluate(() => {
  const mal = document.documentElement.scrollWidth > innerWidth ? ['la página'] : [];
  document.querySelectorAll('.ini *').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width > 1 && (r.right > innerWidth + 1 || r.left < -1)) mal.push(e.className || e.tagName); });
  // lo de adentro no se sale de su tarjeta ni de su fila
  document.querySelectorAll('.ini-card, .ini-tile, .ini-aviso, .ini-fila, .srv-tarjeta').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) mal.push(`${e.id || e.className}: ${e.textContent.trim().slice(0, 30)}`); });
  return mal;
});
const foto = async (pg, nombre) => { await pg.evaluate(() => { window.scrollTo(0, 0); document.activeElement?.blur(); }); await pg.screenshot({ path: `${SHOTS}/inicio-caso-${nombre}.png`, fullPage: true, animations: 'disabled' }); };
// La pantalla dibujada con otros datos, sin tocar la base (`estados` la suelta al terminar)
const dibujar = (pg, rol, caso) => pg.evaluate(async ([r, c]) => {
  const { vistaInicio } = await import('/src/ui/inicio.js');
  const { datos } = await import('/src/services/datos.js');
  const d = datos();
  const tranquilo = { contratos: d.contratos.filter((x) => x.id === 'con01' || x.id === 'con06'), arreglosAbiertos: [], liquidaciones: [], pedidosFamilia: [], entradas: [], propiedades: d.propiedades.map((p) => ({ ...p, servicios: [] })) };
  const errores = { errorArreglosAbiertos: true, errorServicios: true, errorFamilia: true, errorLiquidaciones: true, errorEntradas: true, errorMovimientos: true, errorCaja: true, errorCargos: true };
  const casos = {
    tranquilo, cargando: { listo: false }, sinConexion: { listo: false }, sinCobros: { errorPagos: true }, errores,
    abajo: { arreglosAbiertos: null }, sinArreglos: { ...tranquilo, errorArreglosAbiertos: true }, urgente: { ...tranquilo, arreglosAbiertos: d.arreglosAbiertos },
    nada: { ...tranquilo, contratos: [], pagos: [], cuentas: [], movimientos: [], caja: {} },
  };
  if (c === 'sinConexion') Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
  if (c === 'tranquilo' || c === 'urgente') localStorage.setItem('caruso.ultimaCopia', '2026-12-14T10:00:00Z');
  const html = vistaInicio({ rol: r, activo: true, nombre: 'Prueba', uid: r === 'admin' ? 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2' : 'empleadaRed1' }, { ...d, ...casos[c] });
  delete navigator.onLine;
  localStorage.removeItem('caruso.ultimaCopia');
  // un dato que llegue de la base no la vuelve a dibujar mientras se la mira
  const view = document.getElementById('view');
  delete view.innerHTML;
  view.innerHTML = html;
  Object.defineProperty(view, 'innerHTML', { configurable: true, get: () => html, set() {} });
  return html;
}, [rol, caso]);

try {
  // ---------- un día cargado ----------
  await varios(30, (i, n) => escribir(`personas/due${n}`, { nombre: NOMBRES[i % 10], apellido: i === 2 ? 'Muestra de Apellido Larguísimo Imaginario' : `Muestra ${n}`, roles: ['Propietario'], telefono: '' }));
  await varios(30, (i, n) => escribir(`liquidaciones/${dos(i)}`, { numero: i, ownerId: `due${n}`, estado: i === 3 ? 'Pagada parcial' : 'Emitida', fecha: `2026-${i <= 2 ? '11' : '12'}-${dos(i <= 2 ? 10 : 5 + Math.floor(i / 4))}`, movimientos: [],
    pagos: i === 3 ? [{ moneda: 'ARS', monto: 40000, fecha: '2026-12-09' }] : [], totales: { ARS: { neto: 100000 + i * 1000, saldoAnterior: 100000 + i * 1000 }, ...(i === 3 ? { USD: { neto: 250, saldoAnterior: 250 } } : {}) } }));
  await varios(20, async (i, n) => {
    await escribir(`personas/inq${n}`, { nombre: NOMBRES[i % 10], apellido: i === 1 ? 'Ensayo Supuesto Imaginario de los Ejemplos' : `Inquilino ${n}`, roles: ['Inquilino'], telefono: '' });
    await escribir(`propiedades/deu${n}`, { direccion: `Los Aromos ${100 + i}`, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: 'per03', servicios: i <= 7 ? [{ tipo: 'Luz', tiene: true, paga: 'inmobiliaria', dia: 5, nro: '123456', desde: '2026-12-01' }] : [] });
    await escribir(`contratos/deu${n}`, { numero: String(500 + i), propertyId: `deu${n}`, ownerId: 'per03', tenantId: `inq${n}`, estado: 'Activo', moneda: i === 2 ? 'USD' : 'ARS', alquilerActual: i === 2 ? 900 : 300000 + i * 1000, inicio: '2025-03-01', fin: i <= 3 ? '2027-01-20' : '2027-12-31',
      proxAct: '2027-06-01', frecuencia: 6, tipoAumento: 'Fijo', pctFijo: 5, diaVencimiento: i <= 10 ? 5 : 12, honorarios: { tipo: 'porcentaje', valor: 5 }, historial: [], deudaDesde: i <= 2 ? '2026-09' : i <= 6 ? '2026-11' : '2026-12' });
  });
  await varios(10, (i, n) => escribir(`arreglos/car${n}`, { propertyId: i === 1 ? 'pro02' : `deu${n}`, ownerId: 'per03', contractId: null, descripcion: `Trabajo ${n}`, especialista: '', urgente: i <= 5, etapa: i % 2 ? 'Pendiente' : 'En curso', costo: 0, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: `2026-11-${dos(i + 5)}`, obs: '', historial: [] }));
  await escribir('familiares/per21', { tipo: 'dueno', activo: true, grupos: [], fijos: [] });
  await varios(6, (i, n) => escribir(`familiaRenglones/ped${n}`, { personaId: 'per21', tipo: 'gasto', concepto: `Pedido ${n}`, monto: 1000 * i, moneda: 'ARS', fecha: `2026-12-${n}`, cuentaId: 'cta2', reservado: false, estado: 'pendiente', creadoPor: 'empleadaRed1' }));
  await varios(5, (i, n) => escribir(`entradas/ent${n}`, { estado: 'para_confirmar', version: 1, propiedad: { modo: 'nueva', datos: { direccion: `Los Sauces ${i}` } }, propietario: { modo: 'nueva', datos: {} }, inquilinos: [{ modo: 'nueva', datos: { nombre: 'Lía', apellido: `Nueva ${n}` } }], garantes: [], condiciones: {}, creadoNombre: 'Laura', enviadoNombre: 'Laura', actualizadoEn: { __ts: `2026-12-1${i}T12:00:00Z` } }));

  // ---------- administrador ----------
  const admin = await app.nueva('admin');
  await admin.waitForSelector('#inicioCajaTotal');
  await quieta(admin);
  const ORDEN = 'ini-avisos ini-tiles inicioAtencion inicioArreglos inicioServicios inicioConfirmar inicioCaja inicioGrafico';
  const alturas = () => admin.evaluate(() => ['.ini-tiles', '#inicioAtencion .ini-fila', '#inicioArreglos .ini-fila'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom)));
  ok('administrador: los bloques, en orden: ' + await orden(admin), (await orden(admin)).replace('ini-caja', 'inicioCaja') === ORDEN);
  ok('a 1366x768 se ven las tarjetas y la primera fila de los dos bloques primordiales: ' + await alturas(), (await alturas()).every((y) => y < 768));
  ok('nada se sale: ' + (await sinSalirse(admin)).slice(0, 5).join(' / '), !(await sinSalirse(admin)).length);
  const avisoC = await texto(admin, '#avisoContratos');
  ok('primero los vencidos, resaltados: ' + avisoC, avisoC.startsWith('1 contrato vencido sin renovar ni finalizar, y 3 más terminan en los próximos 60 días') && await admin.locator('.ini-avisos > :first-child#avisoContratos.ini-aviso-peligro').count() === 1);
  ok('y al lado la copia de seguridad', (await texto(admin, '#avisoCopia')).includes('todavía no hiciste ninguna'));
  const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const deudores = await admin.locator('#inicioAtencion .ini-fila').allInnerTexts();
  const dias = deudores.map((x) => Number(x.match(/(\d+) días?$/)[1]));
  ok('Atención inmediata: 5 deudores, del más al menos atrasado: ' + dias, deudores.length === 5 && iguales(dias, [...dias].sort((a, b) => b - a)) && deudores.every((x) => /Debe \d+ mes(es)?, (US)?\$ /.test(x)));
  ok('con pesos y dólares', deudores.some((x) => x.includes('US$ 3.600')));
  const arr = await admin.locator('#inicioArreglos .ini-fila').allInnerTexts();
  ok('Arreglos: 4, los urgentes primero, y el conteo de todos: ' + await texto(admin, '#inicioArreglos .cell-sub'), arr.length === 4 && arr.every((x) => x.includes('Urgente') && /(Pendiente|En curso) hace \d+ días/.test(x)) && (await texto(admin, '#inicioArreglos .cell-sub')) === '6 pendientes, 6 en curso, 6 urgentes');
  const repetidos = await admin.evaluate(() => {
    const cuenta = {};
    document.querySelectorAll('.ini-card .ini-fila, .srv-tarjeta .srv-fila').forEach((f) => { const k = f.dataset.liquidacion || f.dataset.servicio || f.querySelector('[data-pedido]')?.dataset.pedido || f.dataset.nav || f.textContent; const q = k + (f.dataset.nav ? f.querySelector('.ini-que')?.textContent || '' : ''); cuenta[q] = (cuenta[q] || 0) + 1; });
    return Object.entries(cuenta).filter(([, n]) => n > 1).map(([k]) => k);
  });
  ok('nada se repite: ' + repetidos.join(), !repetidos.length && !/Trabajo|Contrato/.test(await texto(admin, '#inicioAtencion')));

  // ---------- para confirmar ----------
  const filas = () => admin.locator('#avisoSinPagar [data-liquidacion]').evaluateAll((l) => l.map((x) => x.dataset.liquidacion));
  ok('4 liquidaciones, de la más vieja a la más nueva', iguales(await filas(), ['01', '02', '03', '04']));
  const primera = await texto(admin, '#avisoSinPagar [data-liquidacion="01"]');
  ok('dice de quién, cuándo y hace cuánto: ' + primera, primera.includes('Santiago Muestra 01 Emitida el 10/11.') && primera.includes('Hace 35 días'));
  ok('la pagada en parte dice cuánto falta', (await texto(admin, '#avisoSinPagar [data-liquidacion="03"]')).includes('Falta pagarle $ 63.000 + US$ 250.'));
  ok('el color, según la demora', await admin.locator('[data-liquidacion="01"] .badge-danger').count() === 1 && await admin.locator('[data-liquidacion="04"] .badge-warn').count() === 1);
  ok('pedidos y entradas, con su subtítulo y hasta 4', (await texto(admin, '#inicioPedidos h3')) === 'Pagos para aprobar (6)' && await admin.locator('#inicioPedidos [data-pedido]').count() === 4 && (await texto(admin, '#avisoEntradas h3')) === '5 entradas para confirmar' && await admin.locator('#avisoEntradas .ini-confirma').count() === 4);
  await foto(admin, 'admin-cargado');
  await admin.click('#ver-liquidaciones');
  ok('"Ver las 30" las despliega ahí mismo', (await filas()).length === 30 && (await texto(admin, '#ver-liquidaciones')) === 'Ver menos' && await admin.getAttribute('#ver-liquidaciones', 'aria-expanded') === 'true');
  ok('y el foco queda en el botón', await admin.evaluate(() => document.activeElement.id) === 'ver-liquidaciones');

  // ---------- llega un dato: nada se mueve, se cierra ni pierde el foco ----------
  await admin.locator('[data-liquidacion="20"] [data-accion="todavia-no"]').focus();
  await admin.evaluate(() => { window.scrollTo(0, 1500); window.__viejo = document.querySelector('.ini'); });
  const lugar = () => admin.evaluate(() => [Math.round(document.querySelector('[data-liquidacion="20"]').getBoundingClientRect().top), document.activeElement.dataset.accion, document.activeElement.dataset.id]);
  const antes = await lugar();
  await escribir('personas/per99', { nombre: 'Recién', apellido: 'Llegada', roles: ['Garante'], telefono: '' });
  await admin.waitForFunction(() => !window.__viejo.isConnected);
  ok('con un dato nuevo todo sigue en su lugar: ' + antes, iguales(await lugar(), antes) && (await filas()).length === 30);
  await admin.click('[data-liquidacion="20"] [data-accion="resumen-liquidacion"]');
  await admin.waitForSelector('#lqResumenModal');
  await cerrarVentana(admin);
  ok('al cerrar una ventana, igual', (await filas()).length === 30);

  // ---------- ir y volver ----------
  // la altura se anota al hacer clic: antes, la prueba puede mover la pantalla para llegar al enlace
  await admin.evaluate(() => { window.scrollTo(0, 1500); window.addEventListener('click', () => { window.__alto = window.scrollY; }, { capture: true, once: true }); });
  await admin.locator('[data-liquidacion="15"] a').click();
  const y = await admin.evaluate(() => window.__alto);
  await quieta(admin);
  ok('el propietario lleva a su ficha', (await hash(admin)) === '#/propietarios/due15');
  await admin.goBack();
  await quieta(admin);
  ok('al volver, sigue desplegado y donde estaba', y > 0 && (await filas()).length === 30 && await cuandoSeVea(() => admin.evaluate(() => window.scrollY), (v) => Math.abs(v - y) < 3).then((v) => Math.abs(v - y) < 3));
  await admin.click('#ver-liquidaciones');
  ok('"Ver menos" las vuelve a plegar', (await filas()).length === 4);

  // ---------- registrar un pago desde "Ver las N" ----------
  await ir(admin, '#/propietarios/per01');
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista');
  await cerrarVentana(admin);
  await ir(admin, '#/inicio');
  await admin.click('#ver-liquidaciones');
  const nueva = admin.locator('#avisoSinPagar [data-liquidacion]', { hasText: 'Ana Ejemplo' });
  ok('la recién emitida queda última, en gris', (await nueva.innerText()).includes('Hoy') && await nueva.locator('.badge-neutral').count() === 1 && await admin.locator('#avisoSinPagar [data-liquidacion]').last().innerText() === await nueva.innerText());
  await nueva.locator('[data-accion="todavia-no"]').click();
  ok('"Todavía no" la deja', await nueva.count() === 1);
  await nueva.locator('[data-accion="pagar-liquidacion"]').click();
  await admin.waitForSelector('#pgCuentas');
  for (const b of await admin.locator('#pgCuentas [data-usar]').all()) if (await b.isVisible() && await b.isEnabled()) await b.click();
  await admin.click('#pgOk');
  await admin.click('#pgConfirmar');
  await cuandoSeVea(() => nueva.count(), (n) => n === 0);
  ok('al registrar el pago se va de Inicio y lo demás sigue desplegado', await nueva.count() === 0 && (await filas()).length === 30);

  // ---------- a dónde lleva cada cosa ----------
  for (const [sel, destino] of [
    ['.ini-tile:has-text("Alquileres cobrados")', '#/cobranzas'], ['.ini-tile:has-text("Inquilinos con deuda")', '#/deudores'], ['.ini-tile:has-text("Falta cobrar")', '#/cobranzas'], ['.ini-tile:has-text("Aumentos pendientes")', '#/aumentos'],
    ['#avisoCopia button', '#/configuracion'], ['#avisoContratos a', '#/contratos?filtro=porvencer'], ['#inicioAtencion .ini-link', '#/deudores'], ['#inicioArreglos .ini-link', '#/arreglos'], ['#inicioArreglos .ini-fila', '#/arreglos?t='],
    ['#inicioServicios .ini-link', '#/servicios'], ['#avisoEntradas .btn', '#/entrada/ent'], ['#inicioCaja .ini-link', '#/caja'],
  ]) {
    await ir(admin, '#/inicio');
    await admin.locator(sel).first().click();
    const h = await hash(admin);
    ok(`${sel} lleva a ${destino}`, destino.endsWith('=') || destino.endsWith('ent') ? h.startsWith(destino) : h === destino);
  }
  await ir(admin, '#/inicio');
  const quien = (await admin.locator('#inicioAtencion .ini-fila b').first().innerText());
  await admin.locator('#inicioAtencion .ini-fila').first().click();
  await quieta(admin);
  ok('un deudor lleva a ese deudor: ' + quien, (await hash(admin)).startsWith('#/deudores?q=') && await admin.locator('#view tbody tr').count() === 1 && (await texto(admin, '#view tbody')).includes(quien));
  await ir(admin, '#/inicio');
  ok('Caja: 4 cuentas y cuántas más hay', await admin.locator('#inicioCaja .ini-cuentas:not(.ini-resumen) .ini-linea').count() === 4 && (await texto(admin, '#inicioMasCuentas')) === 'Y 1 cuenta más');

  // ---------- oscuro, celular y los demás casos ----------
  const CASOS = ['tranquilo', 'urgente', 'sinArreglos', 'cargando', 'sinConexion', 'sinCobros', 'errores', 'abajo', 'nada'];
  const esperado = {
    tranquilo: (t) => t.includes('Nada urgente por hoy') && t.includes('Sin arreglos pendientes') && !t.includes('Para confirmar') && !t.includes('Copia de seguridad'),
    urgente: (t) => !t.includes('Nada urgente por hoy') && t.includes('Nadie tiene alquileres vencidos'),
    sinArreglos: (t) => t.includes('No se pudieron leer: los arreglos') && !t.includes('Nada urgente'),
    cargando: (t) => t.includes('Cargando…'),
    sinConexion: (t) => t.includes('Sin conexión'),
    sinCobros: (t) => t.includes('No se pudieron leer los cobros'),
    errores: (t, rol) => ['los arreglos', 'los servicios para pagar', 'las cuentas de la familia'].every((x) => t.includes(x)) && ['las liquidaciones', 'las entradas para confirmar', 'la caja', 'la configuración de la caja'].every((x) => t.includes(x) === (rol === 'admin'))
      && t.includes('Reintentar') && !t.includes('Sin arreglos') && !t.includes('Nada urgente'),
    abajo: (t) => t.includes('Los más atrasados') && !t.includes('Para confirmar') && !t.includes('Contratos por terminar'),
    nada: (t, rol) => t.includes('Todavía no hay contratos cargados') && t.includes('Sin alquileres este mes') && t.includes('Caja sin configurar') === (rol === 'admin'),
  };
  const estados = async (pg, rol, donde) => {
    for (const c of CASOS) {
      const html = await dibujar(pg, rol, c);
      const mal = await sinSalirse(pg);
      ok(`${rol} ${donde}, ${c}: dice lo que corresponde y nada se sale ${mal.slice(0, 3).join(' / ')}`, esperado[c]((await texto(pg, '#view')), rol) && !mal.length);
      if (rol !== 'admin') ok(`${rol} ${donde}, ${c}: sin plata ni bloques del administrador en el HTML`, !/\$|inicioCaja|inicioGrafico|inicioConfirmar|avisoSinPagar|avisoCopia|avisoCaja|[Hh]onorarios|Falta cobrar|iquidaci/.test(html));
      await foto(pg, `${rol}-${donde}-${c}`);
    }
    await pg.evaluate(() => { delete document.getElementById('view').innerHTML; });
  };
  await estados(admin, 'admin', 'pc');
  await ir(admin, '#/cobranzas'); await ir(admin, '#/inicio');
  await cambiarTema(admin);
  await foto(admin, 'admin-oscuro');
  await cambiarTema(admin);
  const chicos = (pg) => pg.evaluate(() => [...document.querySelectorAll('.ini button, .ini select')].filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 39.5).map((b) => b.textContent.trim().slice(0, 30)));
  const enCelular = async (pg, rol) => {
    await pg.setViewportSize({ width: 390, height: 844 });
    await ir(pg, '#/cobranzas'); await ir(pg, '#/inicio');
    const mal = await sinSalirse(pg);
    ok(`${rol} en el celular: nada se sale ${mal.slice(0, 5).join(' / ')}`, !mal.length);
    ok(`${rol} en el celular: botones fáciles de tocar ${(await chicos(pg)).slice(0, 5).join(' / ')}`, !(await chicos(pg)).length);
    const x = await pg.locator('.ini-tile').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().left)));
    ok(`${rol} en el celular: tarjetas de a dos y lo demás en una columna`, new Set(x).size === 2 && await pg.evaluate(() => new Set([...document.querySelectorAll('.ini-card')].map((e) => Math.round(e.getBoundingClientRect().left))).size === 1));
    await foto(pg, `${rol}-celular`);
    await cambiarTema(pg); await foto(pg, `${rol}-celular-oscuro`); await cambiarTema(pg);
    await estados(pg, rol, 'celular');
  };
  await enCelular(admin, 'admin');
  ok('en el celular, el mismo orden', (await ir(admin, '#/cobranzas'), await ir(admin, '#/inicio'), await orden(admin)).replace('ini-caja', 'inicioCaja') === ORDEN);

  // ---------- empleado ----------
  const emp = await app.nueva('empleado');
  await emp.waitForSelector('#inicioPorTerminar');
  await quieta(emp);
  ok('empleado: los bloques, en orden: ' + await orden(emp), await orden(emp) === 'ini-avisos ini-tiles inicioAtencion inicioArreglos inicioServicios inicioPorTerminar');
  const html = await emp.innerHTML('#view');
  ok('empleado: ni plata ni bloques del administrador en el HTML', !/\$|inicioCaja|inicioGrafico|inicioConfirmar|avisoSinPagar|inicioPedidos|avisoEntradas|avisoCopia|[Hh]onorarios|Falta cobrar|iquidaci/.test(html));
  ok('empleado: sus tarjetas', (await emp.locator('.ini-tile .stat-label').allInnerTexts()).join() === 'Alquileres cobrados,Inquilinos con deuda,Arreglos abiertos,Aumentos pendientes');
  ok('empleado: deudores con la dirección en lugar del monto', (await emp.locator('#inicioAtencion .ini-fila').allInnerTexts()).every((t) => /Debe \d+ mes(es)?, \D+ \d+/.test(t)));
  const terminan = await emp.locator('#inicioPorTerminar .ini-fila').allInnerTexts();
  ok('empleado: contratos por terminar, el vencido primero', terminan.length === 4 && terminan[0].includes('Venció el 31/10/2026') && terminan[1].includes('Termina el 20/01/2027'));
  await foto(emp, 'empleado-cargado');
  for (const [sel, destino] of [['.ini-tile:has-text("Arreglos abiertos")', '#/arreglos'], ['#inicioPorTerminar .ini-fila', '#/contratos?filtro=porvencer&q=107'], ['#inicioPorTerminar .ini-link', '#/contratos?filtro=porvencer'], ['#inicioAtencion .ini-link', '#/deudores']]) {
    await ir(emp, '#/inicio');
    await emp.locator(sel).first().click();
    ok(`empleado: ${sel} lleva a ${destino}`, (await hash(emp)).startsWith(destino));
  }
  await estados(emp, 'empleado', 'pc');
  await enCelular(emp, 'empleado');
  ok('las direcciones largas se leen enteras', (await ir(emp, '#/cobranzas'), await ir(emp, '#/inicio'), await emp.innerText('#inicioArreglos')).includes(DIRECCION_LARGA));

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
