// Lo que hoy se calcula en las pantallas, con los números que hoy muestran: totales de Cobranzas, total, saldo y
// validaciones al registrar un cobro, saldo del recibo y totales de Deudores. Si al mover ese código cambia un
// número o un mensaje, esta prueba lo dice. Los datos están en semilla.mjs; hoy es 15/12/2026.
import { cancelarYDescartar, arrancar, ir, quieta, ok, cuandoSeVea } from './semilla.mjs';

const app = await arrancar({ puerto: 5235 });
try {
  const pg = await app.nueva('admin');
  const plano = (t) => t.replace(/\s+/g, ' ').trim();
  const texto = async (sel) => plano(await pg.locator(sel).first().innerText());
  const tarjetas = async (p) => Object.fromEntries((await p.locator('#view .stat-tile').evaluateAll((l) => l.map((x) => [x.querySelector('.stat-label').textContent, x.querySelector('.stat-value').textContent]))).map(([k, v]) => [k, plano(v)]));
  const igual = (n, real, esperado) => ok(`${n}: ${JSON.stringify(real)}`, JSON.stringify(real) === JSON.stringify(esperado));

  await ir(pg, '#/inicio');
  const inicio = (await pg.locator('#view').innerText()).toLowerCase().replace(/\s+/g, ' ');
  ok('Inicio: falta cobrar este mes $ 1.615.000', inicio.includes('falta cobrar este mes $ 1.615.000') || inicio.includes('$ 1.615.000 falta cobrar este mes'));

  await ir(pg, '#/cobranzas');
  igual('Cobranzas, totales del mes', await tarjetas(pg), { 'Total del mes': '$ 3.757.000 + US$ 1.200', 'Cobrado de este mes de alquiler': '$ 2.142.000 + US$ 1.200', 'Falta cobrar': '$ 1.615.000' });

  const emp = await app.nueva('empleado');
  await ir(emp, '#/cobranzas');
  igual('Cobranzas del empleado, cantidades', await tarjetas(emp), { 'Alquileres cobrados': '3 / 8', 'Falta cobrar': '5', Vencidos: '4' });

  // ---------- Deudores ----------
  await ir(pg, '#/deudores');
  igual('Deudores, totales por contrato', await pg.locator('#view tbody tr').evaluateAll((l) => l.map((tr) => [tr.firstElementChild.textContent.trim().slice(0, 3), tr.lastElementChild.previousElementSibling.textContent.replace(/\s+/g, ' ').trim()])),
    [['103', '$ 270.0003 meses'], ['105', '$ 990.0002 meses'], ['107', '$ 800.0002 meses'], ['104', '$ 450.0001 mes'], ['108', '$ 180.0001 mes']]);
  igual('Deudores, totales generales', await tarjetas(pg), { 'Inquilinos con deuda': '5', 'Meses adeudados': '9', 'Deuda total': '$ 2.690.000' });

  // ---------- registrar un cobro sin nada pagado ----------
  const abrir = async (direccion) => {
    await ir(pg, '#/cobranzas');
    await pg.locator(`#view tr:has-text("${direccion}") [data-accion="cobrar"]`).click();
    await pg.waitForSelector('#coOk');
  };
  // textContent: la etiqueta se ve en mayúsculas por estilo, y el estilo no es lo que se prueba acá
  const ventana = async () => ({ total: await pg.inputValue('#coTotal'), saldo: plano(await pg.locator('#coMontoLabel').textContent()), monto: await pg.inputValue('#coMonto') });
  const avisa = async (cambios, mensaje) => {
    await pg.evaluate(() => { document.getElementById('toast').textContent = ''; });
    for (const [id, v] of Object.entries(cambios)) await pg.fill('#' + id, v);
    await pg.click('#coOk');
    const t = plano(await cuandoSeVea(() => pg.locator('#toast').innerText(), (x) => !!x.trim()));
    ok(`al confirmar con ${JSON.stringify(cambios)} avisa: ${t}`, t.startsWith(mensaje));
    ok('y la ventana sigue abierta', await pg.locator('#coOk').isVisible());
  };

  await abrir('Los Nogales 501');
  igual('ventana de cobro de un mes sin pagar', await ventana(), { total: '$ 90.000', saldo: 'Cobrado ahora (falta $ 90.000)', monto: '90000' });
  await pg.fill('#coExp', '10000');
  igual('al sumar expensas cambian el total, el saldo y lo propuesto', await ventana(), { total: '$ 100.000', saldo: 'Cobrado ahora (falta $ 100.000)', monto: '100000' });
  await avisa({ coMonto: '0' }, 'Ingresá el monto cobrado');
  await avisa({ coMonto: '-5' }, 'Ingresá el monto cobrado');
  await avisa({ coAlq: '0', coExp: '0', coMonto: '10' }, 'Revisá el alquiler del mes');
  await avisa({ coAlq: '90000', coMonto: '90001' }, 'Estás cobrando $ 1 más que lo que debe');
  await avisa({ coMonto: '90000', coFecha: '16/12/2026' }, 'La fecha de pago no puede ser posterior a hoy');
  await avisa({ coFecha: '31/02/2026' }, 'La fecha de pago está mal escrita');
  await cancelarYDescartar(pg);

  // ---------- un mes pagado a medias ----------
  await abrir('Las Magnolias 87');
  igual('ventana de un mes pagado a medias', await ventana(), { total: '$ 380.000', saldo: 'Cobrado ahora (falta $ 180.000, ya pagó $ 200.000)', monto: '180000' });
  await avisa({ coMonto: '180001' }, 'Estás cobrando $ 1 más que lo que debe');
  await pg.fill('#coMonto', '100000');
  await pg.click('#coOk');
  await pg.waitForSelector('#imprimirRecibo');
  const desglose = plano(await pg.locator('#modalOverlay .receipt-breakdown').innerText()).toUpperCase();
  ok('recibo de un pago parcial: total, lo pagado antes y ahora, y el saldo: ' + desglose,
    ['TOTAL DEL MES', '$ 380.000', 'PAGÓ AHORA', '$ 100.000', 'ANTES YA HABÍA PAGADO $ 200.000', 'SALDO PENDIENTE', '$ 80.000'].every((x) => desglose.includes(x)));
  await pg.keyboard.press('Escape');
  await quieta(pg);
  await abrir('Las Magnolias 87');
  igual('el saldo que queda', await ventana(), { total: '$ 380.000', saldo: 'Cobrado ahora (falta $ 80.000, ya pagó $ 300.000)', monto: '80000' });
  await pg.click('#coOk');
  await pg.waitForSelector('#imprimirRecibo');
  const cancelado = plano(await pg.locator('#modalOverlay .receipt-breakdown').innerText()).toUpperCase();
  ok('recibo que cancela el saldo: ' + cancelado, cancelado.includes('SALDO') && cancelado.includes('CANCELADO') && !cancelado.includes('SALDO PENDIENTE'));
  await pg.keyboard.press('Escape');
  await ir(pg, '#/cobranzas');
  igual('Cobranzas después de cobrar', await tarjetas(pg), { 'Total del mes': '$ 3.757.000 + US$ 1.200', 'Cobrado de este mes de alquiler': '$ 2.322.000 + US$ 1.200', 'Falta cobrar': '$ 1.435.000' });

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
