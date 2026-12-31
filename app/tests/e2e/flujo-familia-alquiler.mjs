// Corregir el alquiler del mes al cargarlo a una cuenta corriente: un mes que quedó guardado con un importe equivocado,
// uno sin registrar, uno con un cobro parcial, y Deshacer (desde el aviso, desde su cuenta y desde Cobranzas).
// Contrato 103: 5% de honorarios, propietaria per01, inquilina per12. Reloj fijo: 15/12/2026.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5248 });
try {
  await escribir('familiares/per12', { tipo: 'corriente', activo: true, grupos: [], fijos: [] });
  const admin = await app.nueva('admin');
  const texto = async (sel) => ((await admin.locator(sel).count()) ? (await admin.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '');
  const esperar = (sel, cond) => cuandoSeVea(() => texto(sel), cond);
  const pago = (periodo) => admin.evaluate(async (id) => {
    const p = await (await import('/src/services/datos.js')).leerDelServidor('pagos', id);
    return p && { estado: p.estado, importe: p.importe, pagado: p.pagado, cobros: p.cobros.map((x) => x.monto) };
  }, 'con03_' + periodo);
  const tiene = (p, esperado) => JSON.stringify(p) === JSON.stringify(esperado);
  // lo vigente de cada titular (todas las cuentas) y lo que entró en cuentas nuestras
  const caja = () => admin.evaluate(async () => {
    const t = { cuentas: 0 };
    (await (await import('/src/services/datos.js')).leerTodo()).movimientos.filter((x) => !x.anulado).forEach((x) => {
      const s = x.tipo === 'egreso' ? -1 : 1;
      t.cuentas += s * x.monto;
      x.reparto.forEach((r) => { t[r.titular] = (t[r.titular] || 0) + s * r.monto; });
    });
    return Object.fromEntries(Object.entries(t).filter(([, v]) => v).sort());
  });
  // cuánto cambió cada uno: propietaria, honorarios, cuenta corriente y cuentas nuestras
  const cambio = (antes, ahora) => ['prop:per01', 'honorarios', 'cc:per12', 'cuentas'].map((k) => (ahora[k] || 0) - (antes[k] || 0)).join(' ');
  const abrir = async (periodo) => {
    await ir(admin, '#/cobranzas?p=' + periodo);
    await admin.click('[data-accion="cargar-a-cuenta"]');
    await admin.waitForSelector('#ccOk');
  };
  const confirmarCarga = async () => {
    await admin.click('#ccOk');
    await admin.waitForSelector('.receipt-print');
    const recibo = await texto('.receipt-print');
    await cerrarVentana(admin);
    return recibo;
  };
  const anularDesdeSuCuenta = async (que) => {
    await ir(admin, '#/familia/per12');
    await admin.locator(`#familiaDetalle tr:has-text("${que}") [data-accion="familia-anular"]`).click();
    await admin.click('#confirmarBtn');
    await esperar('#familiaDetalle', (x) => !x.includes(que) || x.toLowerCase().includes('anulad'));
  };
  const alInicio = await caja();

  // ---------- se cargó con el importe equivocado, se anula y se corrige el contrato ----------
  await abrir('2026-10');
  await confirmarCarga();
  await anularDesdeSuCuenta('Alquiler octubre');
  await cuandoSeVea(() => pago('2026-10'), (p) => p.estado === 'Pendiente');
  ok('anulado, el mes queda pendiente y conserva el importe viejo', tiene(await pago('2026-10'), { estado: 'Pendiente', importe: 90000, pagado: 0, cobros: [] }));
  await ir(admin, '#/propiedades/pro03?tab=contrato');
  await admin.click('[data-accion="editar-contrato"]');
  await admin.fill('#ctAlquiler', '80000');
  await admin.click('#ctGuardar');
  await cuandoSeVea(() => admin.evaluate(async () => (await import('/src/services/datos.js')).datos().contratos.find((c) => c.id === 'con03').alquilerActual), (x) => x === 80000);

  await abrir('2026-10');
  let t = await texto('#ccGuardado');
  ok('avisa con qué importe estaba guardado y qué dice el contrato: ' + t, t.includes('Este mes estaba guardado con $ 90.000. El contrato dice $ 80.000'));
  ok('propone el del contrato', (await admin.inputValue('#ccAlq')) === '80000' && (await texto('#ccMonto')).includes('80.000') && (await texto('#ccDeuda')).includes('80.000'));
  ok('abrir la ventana no cambia lo guardado', (await pago('2026-10')).importe === 90000);
  await admin.fill('#ccAlq', '0');
  await admin.click('#ccOk');
  ok('sin alquiler no se carga', (await esperar('#toast', (x) => x.includes('Revisá el alquiler'))).includes('Revisá el alquiler del mes') && (await pago('2026-10')).estado === 'Pendiente');
  await admin.fill('#ccAlq', '70000');
  ok('a mano, se ve antes de confirmar', (await texto('#ccMonto')).includes('70.000') && (await texto('#ccDeuda')).includes('70.000') && (await texto('#ccAlqNota')).includes('Solo para este mes (el contrato dice $ 80.000)'));
  await admin.fill('#ccAlq', '80000');
  t = await confirmarCarga();
  ok('el recibo sale con el importe corregido', t.includes('80.000') && !t.includes('90.000') && t.includes('Medio de pago Cuenta corriente'));
  ok('el mes queda cobrado por el corregido', tiene(await pago('2026-10'), { estado: 'Pagado', importe: 80000, pagado: 80000, cobros: [80000] }));
  ok('propietaria 95%, honorarios 5%, la deuda sube lo mismo y no entra plata: ' + cambio(alInicio, await caja()), cambio(alInicio, await caja()) === '76000 4000 -80000 0');
  await admin.click('#toastUndo');
  await cuandoSeVea(() => pago('2026-10'), (p) => p.estado === 'Pendiente');
  ok('Deshacer del aviso: todo como antes, también el importe', tiene(await pago('2026-10'), { estado: 'Pendiente', importe: 90000, pagado: 0, cobros: [] }) && cambio(alInicio, await caja()) === '0 0 0 0');

  await abrir('2026-10');
  await confirmarCarga();
  await ir(admin, '#/familia/per12');
  t = await esperar('#familiaSaldoARS', (x) => x.includes('80.000'));
  ok('en su cuenta debe lo corregido: ' + t, t.includes('Nos debe') && t.includes('80.000') && (await texto('#familiaDetalle tr:has-text("Alquiler octubre 2026"):not(:has-text("nulado"))')).includes('80.000'));
  await admin.locator('#familiaDetalle [data-accion="familia-anular"]').first().click();
  await admin.click('#confirmarBtn');
  await cuandoSeVea(() => pago('2026-10'), (p) => p.estado === 'Pendiente');
  ok('anulado desde su cuenta: todo como antes, también el importe', tiene(await pago('2026-10'), { estado: 'Pendiente', importe: 90000, pagado: 0, cobros: [] }) && cambio(alInicio, await caja()) === '0 0 0 0');

  // ---------- un mes sin registrar, con el alquiler cambiado a mano ----------
  await abrir('2026-11');
  ok('sin nada guardado no hay aviso', (await admin.locator('#ccGuardado').count()) === 0 && (await admin.inputValue('#ccAlq')) === '80000');
  await admin.fill('#ccAlq', '70000.50');
  t = await confirmarCarga();
  // el recibo imprime pesos enteros, como cualquier cobro
  ok('vale lo escrito, con centavos', t.includes('70.001') && tiene(await pago('2026-11'), { estado: 'Pagado', importe: 70000.5, pagado: 70000.5, cobros: [70000.5] }));
  await ir(admin, '#/cobranzas?p=2026-11');
  await admin.locator('tr:has-text("Nogales") [data-accion="deshacer-cobro"]').click();
  await admin.click('#confirmarBtn');
  await cuandoSeVea(() => pago('2026-11'), (p) => p.estado === 'Pendiente');
  ok('Deshacer desde Cobranzas: vuelve el importe que tenía el mes', tiene(await pago('2026-11'), { estado: 'Pendiente', importe: 80000, pagado: 0, cobros: [] }) && cambio(alInicio, await caja()) === '0 0 0 0');

  // con centavos en el alquiler y en las expensas (1,1 + 2,2 no da 3,3 justo), sigue siendo un mes cobrado entero
  await escribir('pagos/con03_2026-11', { contractId: 'con03', periodo: '2026-11', moneda: 'ARS', importe: 80000, expensas: 2.2, servicios: 0, vencimiento: '2026-11-10', pagado: 0, estado: 'Pendiente', fechaPago: null, medio: null, cobros: [] });
  await cuandoSeVea(() => admin.evaluate(async () => (await import('/src/services/datos.js')).datos().pagos.find((p) => p.id === 'con03_2026-11')?.expensas), (x) => x === 2.2);
  await abrir('2026-11');
  await admin.fill('#ccAlq', '1.1');
  const entero = (x) => x.includes('RECIBO') && !x.includes('a cuenta') && !x.includes('cancela') && !x.includes('Pagó ahora');
  ok('con centavos, el recibo no sale como pago parcial', entero(await confirmarCarga()));
  await ir(admin, '#/cobranzas?p=2026-11');
  await admin.locator('tr:has-text("Nogales") [data-accion="ver-recibo"]').click();
  await admin.waitForSelector('.receipt-print');
  ok('tampoco al reimprimirlo desde Cobranzas', entero(await texto('.receipt-print')) && tiene(await pago('2026-11'), { estado: 'Pagado', importe: 1.1, pagado: 3.3, cobros: [3.3] }));
  await cerrarVentana(admin);
  await admin.locator('tr:has-text("Nogales") [data-accion="deshacer-cobro"]').click();
  await admin.click('#confirmarBtn');
  await cuandoSeVea(() => pago('2026-11'), (p) => p.estado === 'Pendiente');
  ok('y se deshace igual', (await pago('2026-11')).importe === 80000 && cambio(alInicio, await caja()).split(' ').every((x) => Math.abs(x) < 0.005));

  // ---------- con un cobro parcial: el importe no se toca ----------
  await escribir('movimientos/movParcial', { cuentaId: 'cta1', moneda: 'ARS', soloAdmin: false, tipo: 'ingreso', monto: 30000, fecha: '2026-12-05', reparto: [{ titular: 'prop:per01', monto: 28500 }, { titular: 'honorarios', monto: 1500 }], origen: { tipo: 'cobro', id: 'con03_2026-12', detalle: 'Alquiler' }, propertyId: 'pro03', contractId: 'con03', periodo: '2026-12', creadoPor: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', creadoEn: { __ts: '2026-12-05T15:00:00Z' } });
  await escribir('pagos/con03_2026-12', { contractId: 'con03', periodo: '2026-12', moneda: 'ARS', importe: 90000, expensas: 5000, servicios: 1000, vencimiento: '2026-12-10', pagado: 30000, estado: 'Parcial', fechaPago: '2026-12-05', medio: 'Efectivo', cobros: [{ monto: 30000, fecha: '2026-12-05', medio: 'Efectivo', cuentaId: 'cta1', movimientoId: 'movParcial' }] });
  await cuandoSeVea(() => admin.evaluate(async () => (await import('/src/services/datos.js')).datos().pagos.find((p) => p.id === 'con03_2026-12')?.pagado), (x) => x === 30000);
  const conParcial = await caja();
  await abrir('2026-12');
  ok('no deja cambiar el importe ni propone el del contrato', (await admin.locator('#ccAlq').count()) === 0 && (await admin.locator('#ccGuardado').count()) === 0);
  t = [await texto('#ccMonto'), await texto('#ccDeuda')].join(' / ');
  ok('muestra el total cobrado y lo que sube la deuda: ' + t, (await texto('#ccMonto')).includes('96.000') && (await texto('#ccDeuda')).includes('66.000'));
  await confirmarCarga();
  ok('carga solo lo que falta', tiene(await pago('2026-12'), { estado: 'Pagado', importe: 90000, pagado: 96000, cobros: [30000, 66000] }) && cambio(conParcial, await caja()) === '62700 3300 -66000 0');
  await admin.click('#toastUndo');
  await cuandoSeVea(() => pago('2026-12'), (p) => p.estado === 'Parcial');
  ok('Deshacer deja el parcial como estaba', tiene(await pago('2026-12'), { estado: 'Parcial', importe: 90000, pagado: 30000, cobros: [30000] }) && cambio(conParcial, await caja()) === '0 0 0 0');

  ok('sin errores de JavaScript: ' + app.errores.join(' | '), app.errores.length === 0);
} catch (e) {
  console.log('FALLA ' + e.stack);
  process.exitCode = 1;
} finally {
  await app.cerrar();
}
process.exit(process.exitCode || 0);
