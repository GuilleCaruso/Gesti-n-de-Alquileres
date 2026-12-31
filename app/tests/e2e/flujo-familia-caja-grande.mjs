// Cuenta corriente con cuentas solo del administrador: la caja grande en pesos y una en dólares. Los números del pedido, lo que
// ve y lo que no ve el empleado, un gasto fijo y anular. Reloj fijo: 15/12/2026.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5257 });
try {
  const ADMIN = 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2';
  const creado = { creadoPor: ADMIN, creadoEn: { __ts: '2026-12-01T15:00:00Z' } };
  await escribir('cuentas/cta9', { nombre: 'Caja fuerte US$', tipo: 'efectivo', efectivo: true, moneda: 'USD', soloAdmin: true, activa: true, orden: 9 });
  await escribir('config/cuentasReservadas', { cuentas: { cta2: { nombre: 'Caja grande', moneda: 'ARS', activa: true }, cta9: { nombre: 'Caja fuerte US$', moneda: 'USD', activa: true } } });
  const fijos = [{ id: 'f1', concepto: 'Seguro del auto', dia: 10, desde: '2026-12-01', activo: true }];
  await escribir('familiares/per12', { tipo: 'corriente', activo: true, grupos: [], fijos });
  for (const [cuentaId, moneda] of [['cta2', 'ARS'], ['cta9', 'USD']]) {
    await escribir('movimientos/ini' + cuentaId, { cuentaId, moneda, soloAdmin: true, tipo: 'ingreso', monto: 500000, fecha: '2026-12-01', reparto: [{ titular: 'honorarios', monto: 500000 }], origen: { tipo: 'saldoInicial', id: cuentaId, detalle: 'Saldo inicial' }, ...creado });
    await escribir('familiaRenglones/deuda' + moneda, { personaId: 'per12', tipo: 'deuda', fecha: '2026-12-01', concepto: 'Deuda anterior', monto: 100000, moneda, reservado: false, ...creado });
  }
  const admin = await app.nueva('admin');
  const emp = await app.nueva('empleado');
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '');
  const esperar = (pg, sel, cond) => cuandoSeVea(() => texto(pg, sel), cond);
  const enCaja = (cuentaId) => admin.evaluate(async (id) => {
    const { saldoCuenta } = await import('/src/domain/caja.js');
    return saldoCuenta((await (await import('/src/services/datos.js')).leerTodo()).movimientos, id);
  }, cuentaId);
  const completar = async (campos) => {
    for (const [sel, v] of Object.entries(campos)) { if (await admin.locator(sel).evaluate((e) => e.tagName) === 'SELECT') await admin.selectOption(sel, v); else await admin.fill(sel, v); }
  };
  const abrir = async (pg) => { await ir(pg, '#/familia/per12'); await pg.click('.page-head [data-accion="familia-cargar"]'); };
  // la caja, y el mismo saldo de la cuenta corriente para los dos
  const quedan = async (que, cuentaId, moneda, caja, debe) => {
    const plata = await cuandoSeVea(() => enCaja(cuentaId), (x) => x === caja);
    const vistos = [];
    for (const pg of [admin, emp]) vistos.push(await esperar(pg, '#familiaSaldo' + moneda, (x) => x.includes(debe)));
    ok(`${que}: caja ${plata}, ${vistos.join(' / ')}`, plata === caja && vistos.every((x) => x.includes('Nos debe') && x.includes(debe)));
  };
  const anular = async (concepto) => {
    await admin.locator(`#familiaDetalle tr:has-text("${concepto}") [data-accion="familia-anular"]`).click();
    ok('pide confirmación y avisa que se anula en la caja', (await texto(admin, 'xpath=//*[@id="confirmarBtn"]/../..')).includes('También se anula en la caja'));
    await admin.click('#confirmarBtn');
    await esperar(admin, `#familiaDetalle tr:has-text("${concepto}")`, (x) => x.includes('anulado'));
  };

  // ---------- lo que se ofrece a cada uno ----------
  await abrir(emp);
  for (const tipo of ['pagamos', 'transferencia']) {
    await emp.selectOption('#faTipo', tipo);
    const t = await emp.locator('#faCuenta').innerText();
    ok('al empleado no se le ofrecen, en ' + tipo, t.includes('Caja chica') && !t.includes('grande') && !t.includes('fuerte'));
  }
  await cerrarVentana(emp);
  await abrir(admin);
  ok('"Nos transfirió" también dice efectivo', (await admin.locator('#faTipo').innerText()).includes('Nos transfirió plata o entregó efectivo'));
  await cerrarVentana(admin);

  // ---------- el ejemplo, en pesos y en dólares ----------
  for (const [cuentaId, moneda, nombre] of [['cta2', 'ARS', 'Caja grande'], ['cta9', 'USD', 'Caja fuerte US$']]) {
    await ir(emp, '#/familia/per12');
    await quedan('al empezar', cuentaId, moneda, 500000, '100.000');
    await abrir(admin);
    await completar({ '#faTipo': 'pagamos', '#faConcepto': 'Obra ' + moneda, '#faMonto': '80000', '#faCuenta': cuentaId });
    await admin.click('#faGuardar');
    await quedan('gasto de 80.000', cuentaId, moneda, 420000, '180.000');
    await abrir(admin);
    await completar({ '#faTipo': 'transferencia', '#faConcepto': 'Entrega ' + moneda, '#faMonto': '50000', '#faCuenta': cuentaId });
    await admin.click('#faGuardar');
    await quedan('entrega de 50.000', cuentaId, moneda, 470000, '130.000');

    const fila = `#familiaDetalle tr:has-text("Obra ${moneda}")`;
    const t = await esperar(emp, fila, (x) => x.includes(nombre));
    ok('el empleado ve fecha, concepto, importe y el nombre de la cuenta: ' + t, ['15/12/2026', 'Obra', '80.000', nombre].every((x) => t.includes(x)));
    ok('sin enlace a la cuenta ni Anular, y dice por qué', (await emp.locator(`${fila} a, ${fila} [data-nav], ${fila} [data-accion="familia-anular"]`).count()) === 0 && (await emp.locator(`${fila} .por-que-no`).count()) === 1);
    ok('el administrador sí tiene el enlace y Anular', (await admin.locator(`${fila} [data-accion="familia-anular"]`).count()) === 1 && (await admin.locator(`${fila} td:nth-child(4) a`).count()) === 1);
    await ir(emp, '#/caja/' + cuentaId);
    ok('el empleado no entra a esa cuenta', (await esperar(emp, '#view', (x) => x.includes('No se encontró la cuenta'))).includes('No se encontró la cuenta'));
    await ir(emp, '#/familia/per12');
    const lee = await emp.evaluate(async () => {
      const { datos, leerDelServidor } = await import('/src/services/datos.js');
      const r = datos().familiaRenglones.find((x) => x.concepto.startsWith('Obra'));
      try { await leerDelServidor('movimientos', r.id); return 'leyó'; } catch { return 'no'; }
    });
    ok('ni lee el movimiento por fuera de la pantalla', lee === 'no');

    await anular('Obra ' + moneda);
    await anular('Entrega ' + moneda);
    await quedan('anulados los dos', cuentaId, moneda, 500000, '100.000');
  }

  // ---------- un gasto fijo, desde "Servicios para pagar" ----------
  await ir(admin, '#/servicios');
  await admin.locator('.srv-fila:has-text("Seguro del auto") [data-accion="servicio-pagar"]').click();
  await completar({ '#faMonto': '1000', '#faCuenta': 'cta2' });
  await admin.click('#faGuardar');
  await cuandoSeVea(() => admin.locator('.srv-fila:has-text("Seguro del auto")').count(), (x) => x === 0);
  ok('pagado desde la caja grande, deja de avisar', (await admin.locator('.srv-fila:has-text("Seguro del auto")').count()) === 0);
  await ir(admin, '#/familia/per12');
  await quedan('gasto fijo de 1.000', 'cta2', 'ARS', 499000, '101.000');
  await anular('Seguro del auto');
  await quedan('anulado el gasto fijo', 'cta2', 'ARS', 500000, '100.000');
  await ir(admin, '#/servicios');
  ok('y vuelve a estar para pagar', (await esperar(admin, '#view', (x) => x.includes('Seguro del auto'))).includes('Seguro del auto'));

  ok('sin errores de JavaScript: ' + app.errores.join(' | '), app.errores.length === 0);
} catch (e) {
  console.log('FALLA ' + e.stack);
  process.exitCode = 1;
} finally {
  await app.cerrar();
}
process.exit(process.exitCode || 0);
