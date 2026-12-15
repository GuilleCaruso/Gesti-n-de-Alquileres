// Ficha del propietario, columna "Pago del mes": una propiedad de cada caso, el selector de mes y que entre a 1366x768.
import { tmpdir } from 'node:os';
import { arrancar, ir, escribir, cuandoSeVea, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5241 });
try {
  // del propietario per01 ya hay: pro01 (cobrado), pro03 (sin cobrar), pro06 (en dólares) y pro09 (sin contrato)
  await escribir('propiedades/pro10', { direccion: 'Los Sauces 9', localidad: 'Pueblo Prueba', tipo: 'Departamento', estado: 'Reservada', ownerId: 'per01' });
  await escribir('propiedades/pro11', { direccion: 'Los Tilos 22', localidad: 'Pueblo Prueba', tipo: 'Departamento', estado: 'Disponible', ownerId: 'per01' });
  await escribir('contratos/con11', { numero: '111', propertyId: 'pro11', ownerId: 'per01', tenantId: 'per13', estado: 'Activo', moneda: 'ARS', alquilerActual: 300000, inicio: '2025-03-01', fin: '2027-02-28', proxAct: '2027-03-01', frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10, deudaDesde: '2026-12' });
  await escribir('pagos/con11_2026-12', { contractId: 'con11', periodo: '2026-12', moneda: 'ARS', importe: 300000, expensas: 0, servicios: 0, vencimiento: '2026-12-10', pagado: 120000, estado: 'Parcial', cobros: [{ monto: 120000, fecha: '2026-12-05', medio: 'Efectivo' }] });
  // noviembre del contrato en dólares, cobrado en parte; diciembre de pro03, adelantado
  await escribir('pagos/con06_2026-11', { contractId: 'con06', periodo: '2026-11', moneda: 'USD', importe: 1200, expensas: 0, servicios: 0, vencimiento: '2026-11-10', pagado: 500, estado: 'Parcial', cobros: [{ monto: 500, fecha: '2026-11-05', medio: 'Efectivo' }] });
  await escribir('movimientos/adel-1-con03_2026-12', { cuentaId: 'cta3', moneda: 'ARS', soloAdmin: false, tipo: 'ingreso', monto: 0, fecha: '2026-12-12', reparto: [{ titular: 'prop:per01', monto: 85500 }, { titular: 'adelantos', monto: -85500 }], origen: { tipo: 'adelanto', id: '1', detalle: 'Adelanto de prueba' }, propertyId: 'pro03', contractId: 'con03', periodo: '2026-12' });

  for (const quien of ['admin', 'empleado']) {
    const pg = await app.nueva(quien);
    // dirección → texto de la celda, con los renglones separados por " / "
    const columna = () => pg.$$eval('#fichaPropiedades tbody tr', (filas) => Object.fromEntries(filas.map((f) => [f.querySelector('.cell-title').textContent, f.cells[3].innerText.trim().replace(/\n+/g, ' / ')])));
    await ir(pg, '#/propietarios/per01');
    const dic = await cuandoSeVea(columna, (c) => c['Los Nogales 501']?.includes('adelantado'));
    ok(`${quien}: la columna va a la derecha de Estado y dice el mes`, (await pg.$$eval('#fichaPropiedades th', (t) => t.map((x) => x.innerText.replace(/\s+/g, ' ').toLowerCase()).join('|'))) === 'propiedad|contrato e inquilino|estado|pago del mes diciembre 2026');
    ok(`${quien}: cobrado completo, con expensas y servicios`, dic['Las Lilas 640, PB A'] === 'Cobrado');
    ok(`${quien}: en dólares, cobrado`, dic['Los Ceibos 455, 2° B'] === 'Cobrado');
    ok(`${quien}: pagó una parte`, dic['Los Tilos 22'] === 'No cobrado / falta $ 180.000');
    ok(`${quien}: sin pagar y adelantado`, dic['Los Nogales 501'] === 'No cobrado / adelantado');
    ok(`${quien}: sin contrato, disponible o reservada`, dic['Las Camelias 72'] === '—' && dic['Los Sauces 9'] === '—');
    ok(`${quien}: etiquetas verde y roja`, (await pg.locator('#fichaPropiedades .badge-ok:has-text("Cobrado")').count()) === 2 && (await pg.locator('#fichaPropiedades .badge-danger:has-text("No cobrado")').count()) === 2);

    for (const tema of ['light', 'dark']) {
      await pg.evaluate((t) => { if (t === 'dark') document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme'); }, tema);
      const sobra = await pg.$eval('#fichaPropiedades', (e) => e.scrollWidth - e.clientWidth);
      ok(`${quien}, ${tema}: la tabla entra a 1366x768 (sobran ${sobra} px)`, sobra <= 0);
      await pg.locator('#fichaPropiedades').screenshot({ path: `${process.env.SHOTS || tmpdir()}/pago-del-mes-${tema}.png` });
    }

    await pg.click('[data-param="p"][aria-label="Mes anterior"]');
    const nov = await cuandoSeVea(columna, (c) => c['Los Ceibos 455, 2° B']?.includes('falta'));
    ok(`${quien}: sigue al selector de mes, con "falta US$"`, nov['Los Ceibos 455, 2° B'] === 'No cobrado / falta US$ 700' && (await pg.locator('#fichaPropiedades th').nth(3).innerText()).toLowerCase().includes('noviembre'));
    ok(`${quien}: antes de controlar la deuda y sin nada registrado no afirma nada`, nov['Los Tilos 22'] === '—');
  }
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
