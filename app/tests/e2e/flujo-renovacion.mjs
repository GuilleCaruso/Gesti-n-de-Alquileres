// Renovar un contrato vencido editando la fecha de fin y el alquiler (que es como se renueva hoy).
// El contrato N° 107 venció el 31/10/2026: septiembre quedó sin cobrar (dentro del contrato viejo), octubre cobrado,
// noviembre y diciembre sin cobrar. Hoy es 15/12/2026.
import { arrancar, ir, cerrarVentana, cuandoSeVea, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5234 });
try {
  // septiembre sin cobrar, dentro del contrato viejo
  const pg = await app.nueva('admin');
  await ir(pg, '#/usuarios');
  await pg.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    await m.actualizar('contratos', 'con07', { deudaDesde: '2026-09' });
  });

  const fila = async (periodo) => {
    await ir(pg, `#/cobranzas?p=${periodo}`);
    return (await pg.locator('#view tr:has-text("Los Jazmines 15")').innerText()).replace(/\s+/g, ' ');
  };
  const importe = (texto) => texto.match(/\$ [\d.]+/)?.[0];
  const antes = {};
  for (const p of ['2026-09', '2026-10', '2026-11', '2026-12']) antes[p] = importe(await fila(p));
  ok('antes de renovar, los cuatro meses son de $ 400.000: ' + JSON.stringify(antes), Object.values(antes).every((x) => x === '$ 400.000'));
  ok('antes de renovar, Cobranzas avisa que el contrato está vencido', (await fila('2026-12')).includes('contrato vencido'));
  await ir(pg, '#/propiedades/pro07?tab=contrato');
  ok('antes de renovar, la ficha dice "Contrato vencido"', (await pg.locator('#view').innerText()).includes('Contrato vencido el 31/10/2026'));

  // ---------- renovar ----------
  const renovar = async () => {
    await ir(pg, '#/propiedades/pro07?tab=contrato');
    await pg.click('[data-accion="editar-contrato"]');
    await pg.fill('#ctFin', '31/10/2028');
    await pg.fill('#ctAlquiler', '520000');
    const rige = await pg.locator('#ctRige').innerText();
    await pg.click('#ctGuardar');
    await pg.waitForSelector('#modalOverlay.show', { state: 'detached' });
    return rige;
  };
  const rige = await renovar();
  ok('el formulario dice desde qué mes rige: ' + rige, rige === 'El alquiler nuevo rige desde noviembre 2026. Los meses anteriores conservan su importe.');
  const ficha = await cuandoSeVea(() => pg.locator('#view').innerText(), (t) => !t.includes('Contrato vencido'));
  ok('la ficha deja de decir "Contrato vencido"', !ficha.includes('Contrato vencido') && ficha.includes('31/10/2028'));
  const linea = pg.locator('#view tr:has-text("Renovación")');
  ok('la renovación queda en el historial, sin nota y con Deshacer', (await linea.count()) === 1 && (await linea.locator('button').allInnerTexts()).join() === 'Deshacer');

  // ---------- el Deshacer del aviso vuelve todo como estaba ----------
  await pg.click('#toastUndo');
  const vuelta = await cuandoSeVea(() => pg.locator('#view').innerText(), (t) => t.includes('Contrato vencido'));
  ok('deshacer la renovación: el contrato vuelve a figurar vencido y sin la línea', vuelta.includes('Contrato vencido el 31/10/2026') && !vuelta.includes('Renovación\t'));
  const sinRenovar = importe(await fila('2026-11'));
  ok('y noviembre vuelve a $ 400.000: ' + sinRenovar, sinRenovar === '$ 400.000');
  await renovar();

  await ir(pg, '#/contratos');
  ok('en Contratos deja de figurar "Vencido"', !(await pg.locator('#view tr:has-text("Los Jazmines 15")').innerText()).includes('Vencido'));
  const diciembre = await fila('2026-12');
  ok('Cobranzas ya no avisa contrato vencido', !diciembre.includes('contrato vencido'));
  ok('el mes nuevo se cobra con el alquiler nuevo: ' + importe(diciembre), importe(diciembre) === '$ 520.000');
  await pg.locator('#view tr:has-text("Los Jazmines 15") [data-accion="cobrar"]').click();
  ok('la ventana de cobro propone $ 520.000', (await pg.inputValue('#coMonto')) === '520000');
  await cerrarVentana(pg);

  // ---------- los meses anteriores ----------
  const meses = {};
  for (const p of ['2026-09', '2026-10', '2026-11']) meses[p] = importe(await fila(p));
  ok('septiembre (contrato viejo, sin cobrar) conserva $ 400.000: ' + meses['2026-09'], meses['2026-09'] === '$ 400.000');
  ok('octubre (cobrado) no cambia: ' + meses['2026-10'], meses['2026-10'] === '$ 400.000');
  ok('noviembre, primer mes del período renovado, va a $ 520.000: ' + meses['2026-11'], meses['2026-11'] === '$ 520.000');

  // ---------- editar inicio y corregirlo no corre "Controlar deuda desde" ----------
  await pg.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    await m.actualizar('contratos', 'con07', { inicio: '2026-06-01', deudaDesde: '2026-06' });
  });
  await cuandoSeVea(() => pg.evaluate(async () => (await import('/src/services/datos.js')).datos().contratos.find((x) => x.id === 'con07')?.deudaDesde), (x) => x === '2026-06');
  await ir(pg, '#/propiedades/pro07?tab=contrato');
  await pg.click('[data-accion="editar-contrato"]');
  await pg.waitForSelector('#ctDeuda');
  const deudaAntes = await pg.inputValue('#ctDeuda');
  await pg.fill('#ctInicio', '01/12/2026');
  const deudaAdelantada = await pg.inputValue('#ctDeuda');
  await pg.fill('#ctInicio', '01/06/2026');
  const deudaCorregida = await pg.inputValue('#ctDeuda');
  await pg.click('#ctGuardar');
  await pg.waitForSelector('#modalOverlay.show', { state: 'detached' });
  const guardado = await pg.evaluate(async () => (await import('/src/services/datos.js')).leerDelServidor('contratos', 'con07'));
  ok(`cambiar inicio y corregirlo conserva deudaDesde (${deudaAntes} → ${deudaAdelantada} → ${deudaCorregida}, guardado ${guardado.deudaDesde})`,
    deudaAntes === '2026-06' && deudaAdelantada === '2026-12' && deudaCorregida === '2026-06' && guardado.deudaDesde === '2026-06' && guardado.inicio === '2026-06-01');

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
