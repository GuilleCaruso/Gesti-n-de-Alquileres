// Renovar un contrato vencido editando la fecha de fin y el alquiler (que es como se renueva hoy).
// El contrato N° 107 venció el 31/10/2026: septiembre quedó sin cobrar (dentro del contrato viejo), octubre cobrado,
// noviembre y diciembre sin cobrar. Hoy es 15/12/2026.
import { arrancar, ir, cuandoSeVea, ok, conocida } from './semilla.mjs';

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
  await pg.click('[data-accion="editar-contrato"]');
  await pg.fill('#ctFin', '31/10/2028');
  await pg.fill('#ctAlquiler', '520000');
  await pg.click('#ctGuardar');
  await pg.waitForSelector('#modalOverlay.show', { state: 'detached' });
  const ficha = await cuandoSeVea(() => pg.locator('#view').innerText(), (t) => !t.includes('Contrato vencido'));
  ok('la ficha deja de decir "Contrato vencido"', !ficha.includes('Contrato vencido') && ficha.includes('31/10/2028'));
  await ir(pg, '#/contratos');
  ok('en Contratos deja de figurar "Vencido"', !(await pg.locator('#view tr:has-text("Los Jazmines 15")').innerText()).includes('Vencido'));
  const diciembre = await fila('2026-12');
  ok('Cobranzas ya no avisa contrato vencido', !diciembre.includes('contrato vencido'));
  ok('el mes nuevo se cobra con el alquiler nuevo: ' + importe(diciembre), importe(diciembre) === '$ 520.000');
  await pg.locator('#view tr:has-text("Los Jazmines 15") [data-accion="cobrar"]').click();
  ok('la ventana de cobro propone $ 520.000', (await pg.inputValue('#coMonto')) === '520000');
  await pg.keyboard.press('Escape');

  // ---------- los meses anteriores ----------
  const octubre = importe(await fila('2026-10'));
  ok('el mes anterior cobrado (octubre) conserva su importe: ' + octubre, octubre === '$ 400.000');
  const septiembre = importe(await fila('2026-09'));
  conocida(`un mes anterior sin cobrar (septiembre) conserva su importe: hoy muestra ${septiembre}`, septiembre === '$ 400.000', 'espera a Guillermo (docs/pendientes.md)');
  const noviembre = importe(await fila('2026-11'));
  conocida(`el mes sin cobrar entre el fin viejo y hoy (noviembre) conserva su importe: hoy muestra ${noviembre}`, noviembre === '$ 400.000', 'espera a Guillermo (docs/pendientes.md)');
  ok('septiembre y noviembre pasan a mostrarse con el alquiler nuevo', septiembre === '$ 520.000' && noviembre === '$ 520.000');

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
