// Referencia de impresión: lo que va a la impresora, con datos y fecha fijos. Falla si cambia.
// Por cada documento se guardan en referencias/impresion/ el HTML impreso y una captura de cada hoja.
// Las capturas de referencia son las de Linux (las que genera GitHub Actions).
//   SIN_CAPTURAS=1          compara solo el HTML (para Windows y Mac, donde las tipografías se dibujan distinto)
//   ACTUALIZAR_REFERENCIAS=1  vuelve a escribir las referencias (no se puede en GitHub Actions)
// Cuando algo no coincide, lo generado queda en $SHOTS/impresion/ (en Actions se baja como "capturas-de-impresion").
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arrancar, escribir, ir, cerrarVentana, cuandoSeVea, ok } from './semilla.mjs';

const REFERENCIAS = join(dirname(fileURLToPath(import.meta.url)), 'referencias/impresion');
const GENERADO = join(process.env.SHOTS || tmpdir(), 'impresion');
const SIN_CAPTURAS = process.env.SIN_CAPTURAS === '1';
const ACTUALIZAR = process.env.ACTUALIZAR_REFERENCIAS === '1';
if (ACTUALIZAR && process.env.CI) throw new Error('ACTUALIZAR_REFERENCIAS no se puede usar en GitHub Actions');
mkdirSync(REFERENCIAS, { recursive: true });
mkdirSync(GENERADO, { recursive: true });

const vistos = new Set();
function comparar(archivo, contenido) {
  vistos.add(archivo);
  const ruta = join(REFERENCIAS, archivo);
  writeFileSync(join(GENERADO, archivo), contenido);
  if (ACTUALIZAR) { writeFileSync(ruta, contenido); console.log('ESCRITA ' + archivo); return; }
  if (!existsSync(ruta)) { ok(`${archivo}: falta la referencia`, false); return; }
  const referencia = readFileSync(ruta);
  // en Windows git puede haber cambiado los fines de línea del HTML
  const igual = typeof contenido === 'string' ? referencia.toString('utf8').replace(/\r\n/g, '\n') === contenido : referencia.equals(contenido);
  ok(`${archivo}: igual a la referencia`, igual);
}

// Guarda lo que está en el área de impresión. `partes`: reparte las hojas en varios documentos (nombre, desde, hasta).
async function documento(pg, partes) {
  await pg.emulateMedia({ media: 'print' });
  await pg.setViewportSize({ width: 794, height: 1123 });
  await pg.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('#printArea img')].map((i) => i.decode()));
  });
  const hojas = pg.locator('#printArea .doc-page');
  const total = await hojas.count();
  for (const [nombre, desde = 0, hasta = total] of partes) {
    const html = [];
    for (let i = desde; i < hasta; i++) {
      html.push(await hojas.nth(i).evaluate((e) => e.innerHTML));
      if (!SIN_CAPTURAS) comparar(`${nombre}-${i - desde + 1}.png`, await hojas.nth(i).screenshot());
    }
    ok(`${nombre}: tiene contenido`, html.join('').length > 200);
    comparar(`${nombre}.html`, html.join('\n<!-- hoja -->\n') + '\n');
  }
  await pg.emulateMedia({ media: 'screen' });
  await pg.setViewportSize({ width: 1366, height: 768 });
}
// vacía el área antes de cada documento: así no se puede capturar el anterior
const limpiar = (pg) => pg.evaluate(() => { document.getElementById('printArea').innerHTML = ''; });
const hayImpresion = (pg) => pg.waitForSelector('#printArea .doc-page', { state: 'attached' });

const app = await arrancar({ puerto: 5232 });
try {
  const pg = await app.nueva('admin');

  // recibo, con dirección larga y N° de operación de 40 caracteres
  await ir(pg, '#/cobranzas');
  await pg.locator('#view tr:has-text("Avenida del Ejemplo") [data-accion="ver-recibo"]').click();
  await pg.click('#imprimirRecibo');
  await hayImpresion(pg);
  await documento(pg, [['recibo']]);
  await cerrarVentana(pg);

  // recibos del mes: la primera hoja es la planilla de control
  await limpiar(pg);
  await pg.click('[data-accion="recibos-del-mes"]');
  await pg.click('#rcOk');
  await hayImpresion(pg);
  await documento(pg, [['planilla-de-control', 0, 1], ['recibos-del-mes', 1]]);

  await ir(pg, '#/propietarios/per01');
  await pg.click('[data-accion="emitir-liquidacion"]');
  await pg.click('#lqEmitir');
  await pg.waitForSelector('#lqVista');
  await limpiar(pg);
  await pg.click('#lqImprimir');
  await hayImpresion(pg);
  await documento(pg, [['liquidacion']]);
  await cerrarVentana(pg);

  await ir(pg, '#/aumentos');
  await limpiar(pg);
  await pg.locator('#view tr:has-text("Avenida del Ejemplo") [data-accion="nota-aumento"]').click();
  await hayImpresion(pg);
  await documento(pg, [['nota-de-aumento']]);

  await ir(pg, '#/caja');
  await limpiar(pg);
  await pg.click('[data-accion="resumen-imprimir"]');
  await hayImpresion(pg);
  await documento(pg, [['resumen-de-caja']]);

  // planilla de visita: sale de un caso de tasación de Carmencita
  const casoId = await pg.evaluate(async (hoy) => {
    const c = await import('/src/services/caru.js');
    const { iniciarCaso } = await import('/src/domain/caru.js');
    const { FLUJOS_V1, armarFlujo } = await import('/src/domain/caru-flujos.js');
    const { listarUsuarios } = await import('/src/services/usuarios.js');
    const { auth } = await import('/src/services/firebase.js');
    await c.guardarFlujos([armarFlujo(FLUJOS_V1.find((f) => f.id === 'tasacion'))]);
    const usuarios = await listarUsuarios();
    const usuario = usuarios.find((u) => u.uid === auth.currentUser.uid);
    const flujo = (await c.flujosDelServidor()).find((f) => f.id === 'tasacion');
    const nuevo = iniciarCaso({ flujo, titulo: 'Tasación – Avenida del Ejemplo de Nombre Muy Largo 2350, Torre 2, Piso 11, Departamento C', origen: { tipo: 'manual' }, usuario, usuarios, hoy });
    const r = await c.crearCaso(nuevo);
    return r.casoId;
  }, '2026-12-15');
  await ir(pg, `#/carmencita/${casoId}`);
  await limpiar(pg);
  await pg.locator('#view [data-accion="car-planilla"]').first().click();
  await hayImpresion(pg);
  await documento(pg, [['planilla-de-visita']]);

  // un propietario con dos alquileres en pesos: su liquidación termina con el "Resumen total". Va al final: emitir
  // anota su ajuste de honorarios y cambiaría el resumen de caja
  await ir(pg, '#/propietarios/per02');
  await pg.click('[data-accion="emitir-liquidacion"]');
  await pg.click('#lqEmitir');
  await pg.waitForSelector('#lqVista');
  await limpiar(pg);
  await pg.click('#lqImprimir');
  await hayImpresion(pg);
  const papel = await pg.evaluate(() => document.getElementById('printArea').textContent);
  const donde = papel.indexOf('Resumen total');
  ok('con dos alquileres en pesos, el resumen total va entre el desglose y la firma', donde > papel.lastIndexOf('Concepto') && donde < papel.indexOf('Firma del propietario'));
  await documento(pg, [['liquidacion-dos-alquileres']]);
  await cerrarVentana(pg);

  // carátula del contrato (papel oficio): dos inquilinos, garante sin tipo de garantía, nombres y dirección largos
  await ir(pg, '#/propiedades/pro02?tab=contrato');
  await limpiar(pg);
  await pg.click('[data-accion="ver-caratula"]');
  await pg.click('#imprimirCaratula');
  await hayImpresion(pg);
  await documento(pg, [['caratula']]);
  await cerrarVentana(pg);

  // recibo de la firma y liquidación con depósito. Van al final: el contrato nuevo cambiaría las planillas de arriba
  await escribir('personas/per04', { nombre: 'Olga', apellido: 'Dueña', roles: ['Propietario'], telefono: '11 0000-0000' });
  await escribir('propiedades/pro10', { direccion: 'Calle Falsa 123', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Alquilada', ownerId: 'per04' });
  await escribir('contratos/con09', {
    numero: '109', propertyId: 'pro10', ownerId: 'per04', tenantId: 'per11', tenantId2: 'per18', estado: 'Activo', moneda: 'ARS', alquilerActual: 400000, alquilerInicial: 400000,
    inicio: '2026-12-01', fin: '2028-11-30', proxAct: '2027-03-01', frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10, honorarios: { tipo: 'porcentaje', valor: 5 },
    expensas: { aplica: false, monto: 0 }, serviciosMes: 0, historial: [], deudaDesde: '2026-12', primerMesFirma: '2026-12', deposito: 400000, honorariosFirma: 600000,
  });
  await cuandoSeVea(() => pg.evaluate(async () => (await import('/src/services/datos.js')).datos().contratos.some((c) => c.id === 'con09')), Boolean);
  await ir(pg, '#/propiedades/pro10?tab=contrato');
  await pg.click('#fichaFirma [data-accion="cobrar-firma"]');
  await pg.waitForSelector('#cobroFirma');
  await pg.click('#fiRepartir');
  await pg.fill('#fi_honorarios1', '350000.5');
  await pg.selectOption('#fiCuenta0', 'cta1');
  await pg.selectOption('#fiCuenta1', 'cta3');
  await pg.fill('#fiOperacion1', '0000987654');
  await pg.click('#fiOk');
  await pg.waitForSelector('.recibo-vista');
  await limpiar(pg);
  await pg.click('#imprimirRecibo');
  await hayImpresion(pg);
  await documento(pg, [['recibo-de-firma']]);
  await cerrarVentana(pg);
  await ir(pg, '#/propietarios/per04');
  await pg.click('[data-accion="emitir-liquidacion"]');
  await pg.click('#lqEmitir');
  await pg.waitForSelector('#lqVista');
  await limpiar(pg);
  await pg.click('#lqImprimir');
  await hayImpresion(pg);
  await documento(pg, [['liquidacion-con-deposito']]);
  await cerrarVentana(pg);

  // cierre del día: el resumen y la hoja de una carpeta, con tickets sembrados el 14/12 (los de este recorrido llevan la hora real)
  const ticket = (codigo, hora, contrato, trabajo, accion, datos, mas = {}) => escribir(`tickets/${codigo}`, { por: 'empleadaRed1', nombre: 'Laura', en: { __ts: `2026-12-14T${hora}:00-03:00` }, trabajo, accion, soloAdmin: false, movioPlata: !!datos.plata,
    contratos: contrato ? [contrato] : [], propiedades: [], personas: [], docs: [], anulaDocs: [], datos: JSON.stringify({ plata: [], cambios: [], sobre: contrato ? [{ que: 'Propiedad', id: 'x', nombre: 'Dirección de prueba' }] : [], ...datos }), ...mas });
  // un contrato que ningún otro paso tocó: los demás tienen el ticket de "recibos del mes", con la hora real
  await escribir('propiedades/pro11', { direccion: 'Calle de la Hoja 456', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Alquilada', ownerId: 'per04' });
  await escribir('contratos/con10', { numero: '110', propertyId: 'pro11', ownerId: 'per04', tenantId: 'per11', estado: 'Activo', moneda: 'ARS', alquilerActual: 495000, alquilerInicial: 495000, inicio: '2026-09-01', fin: '2028-08-31', proxAct: '2027-03-01',
    frecuencia: 6, tipoAumento: 'ICL', diaVencimiento: 5, honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 }, serviciosMes: 12000, historial: [], deudaDesde: '2026-10', deposito: 495000 });
  await escribir('pagos/con10_2026-10', { contractId: 'con10', propertyId: 'pro11', ownerId: 'per04', tenantId: 'per11', periodo: '2026-10', importe: 495000, expensas: 0, servicios: 12000, moneda: 'ARS', vencimiento: '2026-10-05', estado: 'Pagado', pagado: 507000, cobros: [{ monto: 300000, fecha: '2026-10-05', medio: 'Efectivo' }, { monto: 207000, fecha: '2026-10-12', medio: 'Efectivo' }] });
  await cuandoSeVea(() => pg.evaluate(async () => { const d = (await import('/src/services/datos.js')).datos(); return d.contratos.some((c) => c.id === 'con10') && d.propiedades.some((c) => c.id === 'pro11') && d.pagos.some((c) => c.id === 'con10_2026-10'); }), Boolean);
  const entro = (monto) => [{ cuentaId: 'cta1', cuenta: 'Caja chica', moneda: 'ARS', sentido: 'entro', monto }];
  await ticket('T-DDDDD2', '09:15', 'con10', 'cobros', 'cobro', { hizo: 'Cobró alquiler', periodo: '2026-11', plata: entro(495000) }, { docs: ['pagos/con10_2026-11#1'] });
  await ticket('T-DDDDD3', '11:40', 'con10', 'cobros', 'cobro-deshacer', { hizo: 'Deshizo un cobro', periodo: '2026-11', plata: entro(495000), deshace: true, anula: ['T-DDDDD2'], motivo: 'Importe mal' }, { anulaDocs: ['pagos/con10_2026-11#1'] });
  await ticket('T-DDDDD4', '12:05', 'con04', 'cobros', 'cobro', { hizo: 'Cobró alquiler', periodo: '2026-12', plata: entro(450000.5) });
  await ticket('T-DDDDD5', '16:30', 'con10', 'contratos', 'contrato-editar', { hizo: 'Editó un contrato', cambios: [{ campo: 'Vence cada mes el día', antes: '10', ahora: '5' }, { campo: 'Alquiler actual', antes: '$ 490.000', ahora: '$ 495.000' }] });
  await ticket('T-DDDDD6', '17:00', null, 'personas', 'persona-nueva', { hizo: 'Cargó una persona', sobre: [{ que: 'Persona', id: 'x', nombre: 'Persona de Prueba' }] });
  await escribir('hojasImpresas/con10', { hasta: { __ts: '2026-12-14T12:00:00-03:00' }, en: { __ts: '2026-12-14T12:01:00-03:00' }, por: 'empleadaRed1' });
  await ir(pg, '#/tickets');
  await pg.click('#view [data-accion="cierre-del-dia"]');
  await pg.fill('#ciDia', '14/12/2026');
  await pg.press('#ciDia', 'Tab');
  await cuandoSeVea(() => pg.evaluate(() => document.querySelector('#ciCuantos')?.textContent || ''), (x) => x.startsWith('5 tickets'));
  await limpiar(pg);
  await pg.click('#ciImprimir');
  await hayImpresion(pg);
  await documento(pg, [['resumen-del-dia']]);
  await cerrarVentana(pg);
  await ir(pg, '#/propiedades/pro11?tab=contrato');
  await pg.click('[data-accion="imprimir-hoja"]');
  await pg.waitForSelector('#ciHojas:not([disabled])');
  await limpiar(pg);
  await pg.click('#ciHojas');
  await hayImpresion(pg);
  await documento(pg, [['hoja-por-carpeta']]);
  await cerrarVentana(pg);

  // una hoja que deja de imprimirse también es un cambio
  const sobran = readdirSync(REFERENCIAS).filter((a) => !vistos.has(a) && !(SIN_CAPTURAS && a.endsWith('.png')));
  ok('no quedó ninguna referencia sin imprimir: ' + sobran.join(', '), !sobran.length);
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
