// Nada cortado a 1366x768: en cada pantalla del menú y en las ventanas principales, la última columna de cada tabla,
// los botones de fila, los campos y el botón principal de cada ventana tienen que verse SIN desplazar.
// Se mide con posiciones (no haciendo clic, porque el clic desplaza solo).
// Lo que hoy se corta está en CONOCIDAS, uno por uno. La prueba falla si aparece un corte nuevo y también si uno de
// la lista se arregla (hay que sacarlo de la lista).
import { arrancar, ir, quieta, cerrarVentana, DIRECCION_LARGA, escribir, ok } from './semilla.mjs';

// "pantalla · qué" → se corrige en el rediseño
const CONOCIDAS = [];

const cortes = new Set();
const anotar = (pantalla, lista) => lista.forEach((x) => cortes.add(`${pantalla} · ${x}`));
const miradas = [];

// Lo que se corta en la pantalla: se ejecuta dentro de la página.
function medirPantalla() {
  const M = 1; // margen de redondeo, en px
  const ancho = document.documentElement.clientWidth;
  const mal = [];
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  for (const e of [document.documentElement, document.body, document.querySelector('.content')]) {
    if (e && e.scrollWidth > e.clientWidth + M) mal.push('la página se desplaza de costado');
  }
  const view = document.getElementById('view');
  view.querySelectorAll('table').forEach((tabla, n) => {
    if (!visible(tabla)) return;
    const caja = (tabla.closest('.table-wrap') || view).getBoundingClientRect();
    const desde = Math.max(0, caja.left) - M;
    const hasta = Math.min(ancho, caja.right) + M;
    const dentro = (e) => { const r = e.getBoundingClientRect(); return r.left >= desde && r.right <= hasta; };
    const ultimas = [...tabla.querySelectorAll('tr')].map((tr) => tr.lastElementChild).filter((c) => c && visible(c));
    if (ultimas.some((c) => !dentro(c))) mal.push(`tabla ${n + 1}: última columna`);
    tabla.querySelectorAll('button, a.btn, input, select').forEach((b) => {
      if (visible(b) && !dentro(b)) mal.push(`tabla ${n + 1}: ${b.tagName === 'BUTTON' || b.tagName === 'A' ? 'botón ' + (b.textContent.trim() || b.getAttribute('aria-label')) : 'campo'}`);
    });
  });
  view.querySelectorAll('.page-head button, .page-head a.btn').forEach((b) => {
    const r = b.getBoundingClientRect();
    if (visible(b) && (r.left < -M || r.right > ancho + M)) mal.push(`cabecera: botón ${b.textContent.trim()}`);
  });
  view.querySelectorAll('.search-wrap').forEach((s) => { if (visible(s) && s.getBoundingClientRect().width < 200) mal.push('buscador aplastado'); });
  return [...new Set(mal)];
}

// Lo que se corta en la ventana abierta, sin desplazarla.
function medirVentana() {
  const M = 1;
  const caja = document.querySelector('#modalOverlay .modal-box');
  caja.scrollTop = 0;
  caja.scrollLeft = 0;
  const c = caja.getBoundingClientRect();
  const desde = Math.max(0, c.left) - M;
  const hasta = Math.min(document.documentElement.clientWidth, c.right) + M;
  const arriba = Math.max(0, c.top) - M;
  const abajo = Math.min(document.documentElement.clientHeight, c.bottom) + M;
  const mal = [];
  if (caja.scrollWidth > caja.clientWidth + M) mal.push('la ventana se desplaza de costado');
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'; };
  const nombre = (e) => e.id || e.textContent.trim() || e.getAttribute('aria-label') || e.tagName.toLowerCase();
  caja.querySelectorAll('input, select, textarea, button').forEach((e) => {
    const r = e.getBoundingClientRect();
    if (visible(e) && !e.classList.contains('fecha-oculta') && (r.left < desde || r.right > hasta)) mal.push(`${nombre(e)}: se sale por el costado`);
  });
  const principales = [...caja.querySelectorAll('.btn-primary')].filter(visible);
  const principal = principales[principales.length - 1];
  if (principal) {
    const r = principal.getBoundingClientRect();
    if (r.top < arriba || r.bottom > abajo) mal.push(`botón principal "${principal.textContent.trim()}": queda debajo del borde`);
  }
  return [...new Set(mal)];
}

const app = await arrancar({ puerto: 5231, tipografias: true });
try {
  const admin = await app.nueva('admin');
  const fuentes = await admin.evaluate(async () => { const l = await Promise.all(['400 16px Inter', '600 16px Fraunces'].map((f) => document.fonts.load(f))); await document.fonts.ready; return l.every((x) => x.length > 0); });
  ok('las tipografías de la app cargaron (las medidas dependen de ellas)', fuentes);

  const pantalla = async (pg, quien, ruta) => {
    await ir(pg, '#' + ruta);
    miradas.push(quien + ruta);
    anotar(quien + ruta, await pg.evaluate(medirPantalla));
  };
  // abre la ventana con `abrir`, la mide y la cierra
  const ventana = async (pg, quien, ruta, nombre, abrir) => {
    await ir(pg, '#' + ruta);
    await abrir(pg);
    await pg.waitForSelector('#modalOverlay.show');
    await pg.waitForTimeout(350);
    miradas.push(`${quien}ventana ${nombre}`);
    anotar(`${quien}ventana ${nombre}`, await pg.evaluate(medirVentana));
    await cerrarVentana(pg);
    await pg.waitForTimeout(250);
  };
  const boton = (selector) => (pg) => pg.locator(selector).first().click();
  const fila = (texto, selector) => (pg) => pg.locator(`#view tr:has-text("${texto}") ${selector}`).first().click();

  // Inicio ya no está en los grupos (se entra por el logo): se suma a mano
  const menu = ['/inicio', ...await admin.evaluate(() => [...document.querySelectorAll('#navList [data-nav]')].map((x) => x.dataset.nav))];
  ok(`el menú tiene ${menu.length} pantallas`, menu.length >= 13);
  const rutas = [...menu, '/aumentos?filtro=proximo', '/aumentos?filtro=manuales', '/aumentos?ver=todos', '/caja/cta1', '/arreglos?t=encurso', '/arreglos?t=arreglados', '/arreglos?t=apagar', '/propietarios/per01',
    '/propiedades/pro01', '/propiedades/pro01?tab=contrato', '/propiedades/pro01?tab=cobros', '/carmencita', '/carmencita?vista=mes', '/propietarios?t=liquidados', '/propietarios?t=aliquidar', '/propietarios?t=emitidas', '/propietarios?t=faltantes', '/propietarios?t=pagados'];
  for (const r of rutas) await pantalla(admin, '', r);

  await ventana(admin, '', '/cobranzas', 'registrar cobro', fila('Los Nogales 501', '[data-accion="cobrar"]'));
  await ventana(admin, '', '/cobranzas', 'registrar cobro por transferencia', async (pg) => { await fila('Los Nogales 501', '[data-accion="cobrar"]')(pg); await pg.selectOption('#coMedio', 'Transferencia'); });
  await ventana(admin, '', '/cobranzas', 'recibo', fila('Avenida del Ejemplo', '[data-accion="ver-recibo"]'));
  await ventana(admin, '', '/propiedades/pro02?tab=contrato', 'carátula', boton('[data-accion="ver-caratula"]'));
  await ventana(admin, '', '/cobranzas', 'recibos del mes', boton('[data-accion="recibos-del-mes"]'));
  await ventana(admin, '', '/personas', 'nueva persona', boton('[data-accion="nueva-persona"]'));
  await ventana(admin, '', '/propietarios/per01', 'ficha de persona', boton('#view [data-accion="ver-persona"]'));
  await ventana(admin, '', '/propiedades', 'nueva propiedad', boton('[data-accion="nueva-propiedad"]'));
  await ventana(admin, '', '/propiedades/pro01', 'editar propiedad', boton('[data-accion="editar-propiedad"]'));
  await ventana(admin, '', '/contratos', 'nuevo contrato', boton('[data-accion="nuevo-contrato"]'));
  await ventana(admin, '', '/propiedades/pro01?tab=contrato', 'editar contrato', boton('[data-accion="editar-contrato"]'));
  await ventana(admin, '', '/propiedades/pro01?tab=contrato', 'finalizar contrato', boton('[data-accion="finalizar-contrato"]'));
  await ventana(admin, '', '/aumentos', 'confirmar aumento', fila('Las Lilas', '[data-accion="aplicar-aumento"]'));
  await ventana(admin, '', '/gastos', 'nuevo gasto', boton('[data-accion="nuevo-gasto"]'));
  await ventana(admin, '', '/arreglos', 'nuevo arreglo', boton('[data-accion="nuevo-arreglo"]'));
  await ventana(admin, '', '/arreglos', 'editar arreglo', boton('#view tbody button:text-is("Editar")'));
  await ventana(admin, '', '/arreglos', 'arreglo terminado', boton('#view tbody button:text-is("Arreglado")'));
  await ventana(admin, '', '/arreglos?t=apagar', 'pagar arreglo', boton('#view tbody button:text-is("Registrar pago")'));
  await ventana(admin, '', '/arreglos?t=apagar', 'editar arreglo a pagar', boton('#view tbody button:text-is("Editar")'));
  await ventana(admin, '', '/arreglos?t=apagar', 'anular arreglo', boton('[data-accion="anular-arreglo"]'));
  await ventana(admin, '', '/caja', 'transferir', boton('[data-accion="transferir"]'));
  await ventana(admin, '', '/caja', 'retirar honorarios', boton('[data-accion="retirar-honorarios"]'));
  await ventana(admin, '', '/configuracion', 'nueva cuenta', boton('[data-accion="nueva-cuenta"]'));
  await ventana(admin, '', '/configuracion', 'editar cuenta', boton('[data-accion="editar-cuenta"]'));
  await ventana(admin, '', '/configuracion', 'saldo inicial', boton('[data-accion="saldo-inicial"]'));
  await ventana(admin, '', '/configuracion', 'fecha de arranque', boton('[data-accion="fecha-arranque"]'));
  await ventana(admin, '', '/propietarios/per01', 'emitir liquidación', boton('[data-accion="emitir-liquidacion"]'));
  // con una liquidación emitida: la lista, la vista previa y el pago
  await ir(admin, '#/propietarios/per01');
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista');
  await cerrarVentana(admin);
  await quieta(admin);
  miradas.push('/propietarios/per01 con liquidación');
  anotar('/propietarios/per01 con liquidación', await admin.evaluate(medirPantalla));
  await ventana(admin, '', '/propietarios/per01', 'ver liquidación', boton('[data-accion="ver-liquidacion"]'));
  await ventana(admin, '', '/propietarios/per01', 'pagar liquidación', boton('#view button:has-text("Registrar pago")'));

  // con la liquidación emitida: el aviso de Inicio, la pestaña del mes y la vista sin emitir
  await pantalla(admin, 'con una sin pagar ', '/inicio');
  await pantalla(admin, 'con una sin pagar ', '/propietarios?t=liquidados');
  await ventana(admin, '', '/propietarios/per01', 'ver sin emitir', boton('[data-accion="previsualizar-liquidacion"]'));

  // un contrato finalizado, con dirección y nombres largos: sus tres lugares con "Historial del alquiler" y la ventana
  await escribir('propiedades/proFin', { direccion: DIRECCION_LARGA, localidad: 'Villa de los Ejemplos del Oeste', tipo: 'Departamento', estado: 'Disponible', ownerId: 'per02' });
  await escribir('contratos/conFin', {
    numero: '109', propertyId: 'proFin', ownerId: 'per02', tenantId: 'per16', tenantId2: 'per18', guarantorId: 'per21', estado: 'Finalizado', finalizadoEl: '2026-11-30', moneda: 'ARS', alquilerActual: 1250000,
    inicio: '2024-12-01', fin: '2026-11-30', proxAct: '2026-12-01', frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10, honorarios: { tipo: 'porcentaje', valor: 5 }, historial: [], deudaDesde: '2026-10',
  });
  await admin.waitForFunction(async () => (await import('/src/services/datos.js')).datos().contratos.some((c) => c.id === 'conFin'));
  for (const r of ['/contratos?filtro=finalizados', '/propiedades/proFin?tab=contrato', '/propiedades/proFin?tab=contrato&c=conFin', '/deudores?tab=finalizados']) await pantalla(admin, '', r);
  await ventana(admin, '', '/contratos?filtro=finalizados', 'historial del alquiler', async (pg) => { await boton('#view [data-accion="historial-alquiler"]')(pg); await pg.waitForSelector('.histalq-tabla'); });

  const emp = await app.nueva('empleado');
  const menuEmp = ['/inicio', ...await emp.evaluate(() => [...document.querySelectorAll('#navList [data-nav]')].map((x) => x.dataset.nav))];
  for (const r of [...menuEmp, '/arreglos?t=apagar']) await pantalla(emp, 'empleado ', r);

  // un mes que quedó guardado con otro importe: el aviso no ensancha la tabla, con importes de 8 cifras
  await escribir('pagos/con03_2026-11', {
    contractId: 'con03', periodo: '2026-11', moneda: 'ARS', importe: 45000000, expensas: 12500000, servicios: 0, vencimiento: '2026-11-10', pagado: 0, estado: 'Pendiente', fechaPago: null, medio: null, cobros: [], creadoPor: 'x', actualizadoPor: 'x',
  });
  for (const [pg, quien] of [[admin, ''], [emp, 'empleado ']]) {
    for (const ruta of ['/cobranzas?p=2026-11', '/deudores']) {
      await ir(pg, '#' + ruta);
      const aviso = pg.locator('#view tr:has(td.c-num:has-text("103")) .importe-distinto');
      await aviso.waitFor();
      await quieta(pg);
      await pantalla(pg, `${quien}con aviso de importe `, ruta);
      const enRenglones = await aviso.evaluate((e) => e.getBoundingClientRect().height > 2 * parseFloat(getComputedStyle(e).lineHeight || 0) && e.getBoundingClientRect().width < 260);
      ok(`${quien}${ruta}: el aviso va en varios renglones`, enRenglones);
      const boton = aviso.locator('button');
      if (!quien) ok(`${ruta}: su botón va debajo del texto`, await boton.evaluate((b) => { const r = document.createRange(); r.setStart(b.parentElement, 0); r.setEndBefore(b); return b.getBoundingClientRect().top >= r.getBoundingClientRect().bottom - 1; }));
    }
    await ir(pg, '#/cobranzas?p=2026-11');
    ok(`${quien}con el aviso, "Cobrar" se ve sin correr la tabla`, await pg.locator('#view tr:has(td.c-num:has-text("103")) [data-accion="cobrar"]').evaluate((b) => {
      const r = b.getBoundingClientRect(); const caja = b.closest('.table-wrap').getBoundingClientRect();
      return r.width > 0 && r.right <= Math.min(caja.right, document.documentElement.clientWidth) + 1;
    }));
  }

  console.log(`${miradas.length} pantallas y ventanas miradas`);
  for (const c of CONOCIDAS) if (cortes.has(c)) console.log(`CONOCIDA ${c} — se corrige en el rediseño`);
  const nuevos = [...cortes].filter((c) => !CONOCIDAS.includes(c));
  const arreglados = CONOCIDAS.filter((c) => !cortes.has(c));
  ok('no hay cortes nuevos' + (nuevos.length ? ':\n  ' + nuevos.map((x) => `'${x.replace(/'/g, "\\'")}',`).join('\n  ') : ''), !nuevos.length);
  ok('las fallas conocidas siguen (si una se arregló, sacala de CONOCIDAS)' + (arreglados.length ? ':\n  ' + arreglados.join('\n  ') : ''), !arreglados.length);
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
