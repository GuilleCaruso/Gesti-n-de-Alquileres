// La planilla de una cuenta corriente: plantilla, vista previa con saldo esperado, importar una sola vez, deshacer, y un
// alquiler que ya estaba en la planilla. Reloj fijo: 15/12/2026.
import escribirExcel from 'write-excel-file/node';
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5246 });
try {
  await escribir('familiares/per12', { tipo: 'corriente', activo: true, grupos: [{ id: 'g1', nombre: 'Personal' }], fijos: [], creadoPor: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2' });
  const admin = await app.nueva('admin');
  const emp = await app.nueva('empleado');
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '');
  const esperar = (pg, sel, cond) => cuandoSeVea(() => texto(pg, sel), cond);
  const todo = () => admin.evaluate(async () => { const d = await (await import('/src/services/datos.js')).leerTodo(); return JSON.stringify([d.movimientos, d.pagos, d.contratos, d.liquidaciones].map((l) => l.filter((x) => !x.anulado).length)) + JSON.stringify(d.movimientos); });

  const COLUMNAS = ['Fecha', 'Grupo', 'Concepto', 'Tipo', 'Monto', 'N° de contrato', 'Mes'];
  const libro = async (nombre, filas) => ({ name: nombre, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await escribirExcel([{ sheet: 'Hoja', data: [COLUMNAS, ...filas] }]).toBuffer() });
  const filas = [
    ['01/11/2026', 'Personal', 'Saldo anterior', 'Saldo inicial en contra', 10000, '', ''], ['05/11/2026', 'Negocio', 'Mercadería', 'Gasto', 2500.5, '', ''], ['10/11/2026', 'Personal', 'Nos pasó', 'Transferencia', 3000, '', ''],
    ['', 'Personal', 'Sin día', 'Gasto', 500, '', ''], ['', 'Personal', 'Alquiler', 'Gasto', 85000, '103', '10/2026'], ['12/11/2026', 'Negocio', 'Para saber', 'Informativo', 999, '', ''],
  ];

  await ir(emp, '#/familia/per12');
  ok('el empleado no importa', (await emp.locator('[data-accion="familia-importar"]').count()) === 0);
  await ir(admin, '#/familia/per12');
  const abrir = async () => { await admin.click('[data-accion="familia-importar"]'); await admin.waitForSelector('#imArchivo'); };
  await abrir();
  const [bajada] = await Promise.all([admin.waitForEvent('download'), admin.click('#imPlantilla')]);
  ok('baja la plantilla', bajada.suggestedFilename() === 'plantilla-cuenta-corriente.xlsx');

  await admin.setInputFiles('#imArchivo', await libro('mal.xlsx', [['01/11/2026', 'Personal', 'x', 'Cualquiera', 5, '', '']]));
  ok('con un error no deja importar: ' + await esperar(admin, '#imErrores', (x) => x.includes('Fila 2')), (await texto(admin, '#imErrores')).includes('Fila 2') && await admin.locator('#imOk').isDisabled());

  const antes = await todo();
  await admin.setInputFiles('#imArchivo', await libro('planilla.xlsx', filas));
  await admin.waitForSelector('#imMesFila:not([hidden])');
  ok('pide el mes de lo que no tiene fecha', (await texto(admin, '#imErrores')).includes('elegí el mes'));
  await admin.fill('#imMes', '2026-11');
  let t = await esperar(admin, '#imSaldo', (x) => x.includes('95.000,50'));
  ok('vista previa con el saldo y los grupos: ' + t + ' / ' + await texto(admin, '#imGrupos'), t.includes('Nos debe') && t.includes('95.000,50') && (await texto(admin, '#imGrupos')).includes('2.500,50') && (await texto(admin, '#imGrupos')).includes('999'));
  await admin.fill('#imEsperado', '95000');
  ok('avisa si no es el saldo esperado: ' + await esperar(admin, '#imEsperadoAviso', (x) => x.includes('No coincide')), (await texto(admin, '#imEsperadoAviso')).includes('No coincide'));
  await admin.fill('#imEsperado', '95000.50');
  ok('y si coincide', (await esperar(admin, '#imEsperadoAviso', (x) => x.includes('Coincide'))).startsWith('Coincide'));
  ok('hasta confirmar no se guardó nada', (await admin.evaluate(async () => (await (await import('/src/services/datos.js')).leerTodo()).familiaImportaciones.length)) === 0);
  await admin.click('#imOk');
  t = await esperar(emp, '#familiaSaldoARS', (x) => x.includes('95.000,50'));
  ok('importada, la ve también el empleado: ' + t, t.includes('Nos debe') && t.includes('95.000,50'));
  ok('no mueve la caja, los cobros, los contratos ni las liquidaciones', (await todo()) === antes);

  // ---------- la misma, otra vez ----------
  await abrir();
  await admin.setInputFiles('#imArchivo', await libro('otra-vez.xlsx', filas));
  await admin.waitForSelector('#imMesFila:not([hidden])');
  await admin.fill('#imMes', '2026-11');
  await esperar(admin, '#imSaldo', (x) => x.includes('95.000,50'));
  await admin.click('#imOk');
  ok('no se importa dos veces lo mismo: ' + await esperar(admin, '#toast', (x) => x.includes('ya está importada')), (await texto(admin, '#toast')).includes('ya está importada'));
  await cerrarVentana(admin);

  // ---------- el alquiler que ya estaba en la planilla ----------
  await ir(emp, '#/cobranzas?p=2026-10');
  await emp.click('[data-accion="cargar-a-cuenta"]');
  t = await esperar(emp, '#ccYaEsta', (x) => x.includes('85.000'));
  ok('avisa que ya está y que no se suma: ' + t, t.includes('la deuda no se suma de nuevo'));
  await emp.click('#ccOk');
  await emp.waitForSelector('.receipt-print');
  await cerrarVentana(emp);
  await ir(emp, '#/familia/per12?p=2026-12');
  t = await esperar(emp, '#familiaDetalle', (x) => x.includes('Alquiler octubre'));
  ok('el mes quedó cobrado y el saldo no cambió: ' + t, t.includes('no suma de nuevo') && (await texto(emp, '#familiaSaldoARS')).includes('95.000,50'));

  // ---------- deshacer la importación ----------
  await ir(admin, '#/familia/per12');
  await admin.click('[data-accion="familia-deshacer-importacion"]');
  await admin.click('#confirmarBtn');
  t = await esperar(emp, '#familiaSaldoARS', (x) => x.includes('90.000') && !x.includes('95'));
  ok('se deshace entera y el alquiler cargado pasa a sumar: ' + t, t.includes('90.000'));
  await abrir();
  await admin.setInputFiles('#imArchivo', await libro('de-nuevo.xlsx', filas));
  await admin.waitForSelector('#imMesFila:not([hidden])');
  await admin.fill('#imMes', '2026-11');
  await esperar(admin, '#imSaldo', (x) => x.includes('95.000,50'));
  ok('avisa que ese alquiler ya estaba cargado', (await texto(admin, '#imAvisos')).includes('ya está cargado a su cuenta'));
  await admin.click('#imOk');
  t = await esperar(emp, '#familiaSaldoARS', (x) => x.includes('95.000,50'));
  ok('deshecha, se puede importar otra vez: ' + t, t.includes('95.000,50'));

  ok('sin errores de JavaScript: ' + app.errores.join(' | '), app.errores.length === 0);
} catch (e) {
  console.log('FALLA ' + e.stack);
  process.exitCode = 1;
} finally {
  await app.cerrar();
}
process.exit(process.exitCode || 0);
