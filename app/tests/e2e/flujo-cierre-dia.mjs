// Cierre del día: el resumen impreso y las hojas por carpeta. El ejemplo E del pedido, 1 y 60 carpetas, impresión
// cancelada, día sin tickets, sin conexión y año nuevo. El reloj es el real: el ticket lleva la hora del servidor.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5259 });
try {
  const ahora = new Date();
  const emp = await app.nueva('empleado', ahora);
  const admin = await app.nueva('admin', ahora);
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '');
  const papel = (pg) => pg.locator('#printArea .doc-page').evaluateAll((l) => l.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  const limpiar = (pg) => pg.evaluate(() => { document.getElementById('printArea').innerHTML = ''; });
  const cuantasHojas = async (pg) => ((await pg.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  const numeros = (hojas) => hojas.map((x) => x.match(/N° (\d+)/)?.[1]);
  const cobrar = async (pg, numero, monto, periodo = '2026-11') => {
    await ir(pg, `#/cobranzas?p=${periodo}`);
    await pg.locator(`#view tr:has(td.c-num:has-text("${numero}"))`).locator('[data-accion="cobrar"]').click();
    await pg.waitForSelector('#coOk');
    await pg.fill('#coMonto', String(monto));
    await pg.selectOption('#coCuenta', 'cta1');
    await pg.click('#coOk');
    await pg.waitForSelector('.receipt-print');
    await cerrarVentana(pg);
  };
  // imprime el resumen y deja a la vista la pregunta de las hojas
  const resumen = async (pg, desde = '#/tickets') => {
    await ir(pg, desde);
    await limpiar(pg);
    await pg.click('#view [data-accion="cierre-del-dia"]');
    await pg.waitForSelector('#ciImprimir:not([disabled])');
    await pg.click('#ciImprimir');
    await pg.waitForSelector('#cierreHojas');
    await pg.waitForSelector('#ciSinCambios, #ciHojas:not([disabled])');
    return papel(pg);
  };
  const lista = (pg) => pg.locator('.hc-lista label').evaluateAll((l) => l.map((x) => x.innerText.match(/N° (\d+)/)[1]).join());
  const hojas = async (pg) => { await limpiar(pg); await pg.click('#ciHojas'); await pg.waitForSelector('#cierreSalieron'); return papel(pg); };
  const salieron = async (pg, si) => { await pg.click(si ? '#ciSi' : '#ciNo'); await pg.waitForSelector('#modalOverlay.show', { state: 'detached' }); };

  // ---------- un día sin tickets ----------
  let r = await resumen(emp, '#/inicio');
  ok('día sin tickets: el resumen sale y lo dice', r.length === 1 && r[0].includes('Ese día no hay tickets') && r[0].includes('no se cargó ningún movimiento'));
  ok('y no hay hojas para imprimir', (await texto(emp, '#cierreHojas')).includes('Ninguna carpeta cambió'));
  await cerrarVentana(emp);

  // ---------- E. tres carpetas ----------
  await cobrar(emp, '107', 400000);
  await cobrar(emp, '103', 90000);
  await cobrar(emp, '105', 495000);
  r = (await resumen(emp)).join(' ');
  ok('el resumen dice quién lo imprimió, el total por cuenta y lo de cada carpeta, en orden: ' + r.slice(0, 700), r.includes('por Laura') && r.includes('$ 985.000') && r.includes('Cobró alquiler')
    && r.indexOf('Carpeta N° 103') < r.indexOf('Carpeta N° 105') && r.indexOf('Carpeta N° 105') < r.indexOf('Carpeta N° 107') && r.includes('Revisado por') && r.includes('Firma'));
  ok('el del empleado avisa que no incluye lo del administrador, y no muestra el efectivo', r.includes('No incluye movimientos del administrador') && !r.includes('Efectivo que tiene que haber'));
  ok('E: pregunta por las 3 carpetas: ' + await lista(emp), (await lista(emp)) === '103,105,107' && (await texto(emp, '#ciCarpetas')).startsWith('3 carpetas') && (await emp.locator('.hc-lista input:checked').count()) === 3);
  let h = await hojas(emp);
  ok('E: salen las 3 hojas, por número: ' + numeros(h), numeros(h).join() === '103,105,107');
  ok('la hoja dice cómo está, los meses y qué pasó', ['Cómo está hoy', 'Inquilino', 'Propietario', 'Próximo aumento', 'Fin del contrato', 'Debe', 'Depósito', 'Arreglos abiertos', 'Qué pasó en', 'Laura', 'Primera hoja'].every((x) => h[2].includes(x)));
  ok('en papel son las mismas hojas', (await cuantasHojas(emp)) === 3);
  // cancelada: siguen pendientes
  await salieron(emp, false);
  await resumen(emp);
  ok('con "No" siguen las 3 pendientes', (await lista(emp)) === '103,105,107');
  await hojas(emp);
  await emp.dblclick('#ciSi');
  await emp.waitForSelector('#modalOverlay.show', { state: 'detached' });
  await resumen(emp);
  ok('con "Sí" (y doble clic) no queda ninguna', (await texto(emp, '#cierreHojas')).includes('Ninguna carpeta cambió'));
  await cerrarVentana(emp);

  // ---------- E. después se cobra en una sola ----------
  await cobrar(emp, '107', 400000, '2026-12');
  await resumen(emp);
  ok('E: después, solo la que cambió: ' + await lista(emp), (await lista(emp)) === '107');
  h = await hojas(emp);
  ok('E: sale solo esa, con lo anterior y lo nuevo marcado: ' + h[0]?.slice(-420), h.length === 1 && h[0].includes('Reemplaza a la del') && (h[0].match(/NUEVO/g) || []).length === 1 && (h[0].match(/Cobró alquiler/g) || []).length === 2 && h[0].indexOf('NUEVO') < h[0].indexOf('Cobró alquiler'));
  await salieron(emp, true);

  // ---------- administrador: lo reservado y el efectivo ----------
  await admin.evaluate(async () => (await import('/src/services/datos.js')).actualizar('contratos', 'con03', { obs: 'Nota de prueba' }));
  await escribir('tickets/T-CCCCC2', { por: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', nombre: 'Guillermo', en: { __ts: new Date().toISOString() }, trabajo: 'cobros', accion: 'cobro', soloAdmin: true, movioPlata: true, contratos: ['con06'], propiedades: [], personas: [], docs: [], anulaDocs: [],
    datos: JSON.stringify({ hizo: 'Cobro reservado de prueba', plata: [{ cuentaId: 'cta2', cuenta: 'Caja grande', moneda: 'ARS', sentido: 'entro', monto: 77777 }], sobre: [], cambios: [] }) });
  r = (await resumen(emp)).join(' ');
  ok('el empleado no ve nada reservado, ni en el resumen ni en la lista', !r.includes('reservado de prueba') && !r.includes('77.777') && (await lista(emp)) === '103');
  await cerrarVentana(emp);
  r = (await resumen(admin, '#/inicio')).join(' ');
  ok('el administrador sí, y la carpeta que tocó también hay que imprimirla: ' + await lista(admin), r.includes('Cobro reservado de prueba') && r.includes('$ 77.777') && (await lista(admin)).split(',').includes('106'));
  const conReservado = (await hojas(admin)).join(' ');
  ok('pero la hoja de la carpeta no lo detalla, y lo aclara', !conReservado.includes('reservado de prueba') && conReservado.includes('No detalla los movimientos reservados'));
  await salieron(admin, false);
  ok('el del administrador trae el efectivo de las dos cajas juntas, con lugar para contar: ' + r.slice(r.indexOf('Efectivo'), r.indexOf('Efectivo') + 260), r.includes('Efectivo que tiene que haber') && r.includes('Contado') && r.includes('Diferencia') && r.includes('Caja grande') && r.includes(' + ') && !r.includes('No incluye movimientos'));

  // ---------- deshecho ----------
  await ir(emp, '#/cobranzas?p=2026-11');
  await emp.locator('#view tr:has(td.c-num:has-text("107"))').locator('[data-accion="deshacer-cobro"]').click();
  await emp.waitForSelector('#ventanaDeshacer');
  await emp.click('#confirmarBtn');
  await emp.waitForSelector('#modalOverlay.show', { state: 'detached' });
  await emp.waitForTimeout(600);
  await ir(emp, '#/propiedades/pro07?tab=contrato');
  await emp.click('[data-accion="imprimir-hoja"]');
  await emp.waitForSelector('#ciHojas:not([disabled])');
  h = await hojas(emp);
  ok('desde la ficha sale una sola, y el cobro figura deshecho, con fecha y quién', h.length === 1 && /DESHECHO Deshecho el [\d/]+ [\d:]+ por Laura/.test(h[0]) && h[0].includes('Deshizo un cobro'));
  await salieron(emp, true);
  r = (await resumen(emp)).join(' ');
  ok('en el resumen también, y se resta de lo que entró: ' + r.slice(r.indexOf('Entró y salió'), r.indexOf('Entró y salió') + 120), r.includes('DESHECHO') && r.includes('Lo deshizo Laura'));
  await cerrarVentana(emp);

  // ---------- sin conexión ----------
  await ir(emp, '#/tickets');
  await emp.context().setOffline(true);
  await emp.click('#view [data-accion="cierre-del-dia"]');
  await emp.waitForSelector('#ciReintentar', { timeout: 60000 });
  ok('sin conexión lo dice y no deja imprimir', await emp.locator('#ciImprimir').isDisabled());
  await emp.context().setOffline(false);
  await cuandoSeVea(async () => { if (await emp.locator('#ciReintentar').count()) await emp.click('#ciReintentar'); await emp.waitForTimeout(500); return emp.locator('#ciImprimir').isEnabled(); }, Boolean);
  ok('y al volver se puede', await emp.locator('#ciImprimir').isEnabled());
  await cerrarVentana(emp);

  // ---------- 60 carpetas, y una que no entra en una hoja ----------
  const base = await admin.evaluate(async () => { const { creadoEn, ...c } = (await import('/src/services/datos.js')).datos().contratos.find((x) => x.id === 'con08'); return JSON.parse(JSON.stringify(c)); });
  const ticket = (codigo, contrato, i, mas = {}) => escribir(`tickets/${codigo}`, { por: 'empleadaRed1', nombre: 'Laura', en: { __ts: new Date(Date.now() - 1000 * (600 - i)).toISOString() }, trabajo: 'contratos', accion: 'contrato-editar', soloAdmin: false, movioPlata: false,
    contratos: [contrato], propiedades: [], personas: [], docs: [], anulaDocs: [], datos: JSON.stringify({ hizo: 'Editó un contrato', plata: [], sobre: [], cambios: [{ campo: 'Observaciones', antes: '', ahora: `Cambio ${i}` }], ...mas }) });
  const L = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  for (let i = 0; i < 60; i++) {
    const { id, ...c } = base;
    await escribir(`propiedades/pz${i}`, { direccion: `Calle de Prueba ${i + 1}`, localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Alquilada', ownerId: 'per01' });
    await escribir(`contratos/cz${i}`, { ...c, numero: String(500 + i), propertyId: `pz${i}`, creadoEn: { __ts: '2026-11-20T15:00:00Z' } });
    await ticket(`T-AAAA${L[Math.floor(i / 30)]}${L[i % 30]}`, `cz${i}`, i);
  }
  const LARGOS = 70;
  for (let i = 0; i < LARGOS; i++) await ticket(`T-BBBB${L[Math.floor(i / 30)]}${L[i % 30]}`, 'cz0', i, { detalle: `Renglón largo ${i}. ${'Texto de prueba para ocupar lugar. '.repeat(1 + (i % 6))}` });
  await cuandoSeVea(() => admin.evaluate(async () => (await import('/src/services/datos.js')).datos().contratos.length), (n) => n >= 68);
  // el empleado ya imprimió todo lo demás; lo sembrado es de antes de su última marca, así que se mira con la del administrador
  await resumen(admin);
  const todas = (await lista(admin)).split(',');
  ok('están las 60, ordenadas por número: ' + todas.length, Array.from({ length: 60 }, (_, i) => String(500 + i)).every((x) => todas.includes(x)) && todas.join() === [...todas].sort((a, b) => a - b).join());
  h = await hojas(admin);
  const n = numeros(h);
  ok('una detrás de otra, por número, y cada una en su hoja', [...new Set(n)].join() === todas.join() && n.join() === [...n].sort((a, b) => a - b).join());
  const larga = h.filter((x) => x.includes('N° 500'));
  ok(`la que no entra sigue en otra, con su número y cuál es (${larga.length} hojas)`, larga.length > 2 && larga.every((x, i) => x.includes(`${i + 1} de ${larga.length}`)));
  ok('sin perder ni repetir ningún renglón', Array.from({ length: LARGOS }, (_, i) => larga.join(' ').split(`Renglón largo ${i}.`).length - 1).every((x) => x === 1));
  const enPapel = await cuantasHojas(admin);
  ok(`en papel salen las mismas hojas: ${h.length} y ${enPapel}`, enPapel === h.length);
  await salieron(admin, true);
  await resumen(admin);
  ok('las 60 quedan al día', (await texto(admin, '#cierreHojas')).includes('Ninguna carpeta cambió'));
  await cerrarVentana(admin);

  // ---------- celular ----------
  await emp.setViewportSize({ width: 390, height: 800 });
  await emp.evaluate(async () => { await (await import('/src/services/datos.js')).actualizar('contratos', 'con05', { obs: 'Otra nota' }); });
  await resumen(emp, '#/inicio');
  ok('en el celular la ventana entra', await emp.evaluate(() => { const v = document.querySelector('#cierreHojas'); return v.scrollWidth <= v.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth; }));
  h = await hojas(emp);
  ok('y las hojas salen igual que en la computadora', h.length >= 1 && (await cuantasHojas(emp)) === h.length);
  await salieron(emp, false);

  // ---------- año nuevo ----------
  const anio = Number(new Date(ahora - 3 * 3600000).toISOString().slice(0, 4));
  const enero = await app.nueva('empleado', new Date(`${anio + 1}-01-04T12:00:00-03:00`));
  await resumen(enero);
  ok('en la primera del año se ofrece la hoja final del anterior', (await texto(enero, '#ciFinal')).includes(`hoja final de ${anio}`) && await enero.locator('#ciConFinal').isChecked());
  h = await hojas(enero);
  const de105 = h.filter((x) => x.includes('N° 105'));
  ok('salen las dos: la final con todo lo del año, y la nueva', de105.length === 2 && de105[0].includes(`Hoja final de ${anio}`) && de105[0].includes('Cobró alquiler') && de105[0].includes('Reemplaza a la del') && de105[1].includes(`Primera hoja de ${anio + 1}`));
  await salieron(enero, false);

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.filter((e) => !/offline|ERR_INTERNET|unavailable|Failed to get|client is offline/i.test(e)).length === 0);
} finally {
  await app.cerrar();
}
