// Deshacer un cobro: siempre se puede, y todo vuelve a como estaba. Datos ficticios de la semilla; reloj fijo: 15/12/2026.
// Ejemplo A: contrato 107 (400.000, 5%, propietario per03). Ejemplo B: contrato 105 (495.000, sin expensas, propietario per02).
// Los dos deben noviembre y diciembre.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5251 });
const VENTANA = '#modalOverlay.show #ventanaDeshacer';
try {
  const admin = await app.nueva('admin');
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '');
  const documento = (coleccion, id) => admin.evaluate(async ([c, i]) => (await import('/src/services/datos.js')).leerDelServidor(c, i), [coleccion, id]);
  const mes = async (id) => { const p = await documento('pagos', id); return p && [p.estado, p.importe, p.expensas, p.servicios, p.pagado, ...p.cobros.map((x) => x.monto)].join(' '); };
  // lo vigente de cada titular y de cada cuenta
  const caja = () => admin.evaluate(async () => {
    const t = {};
    const sumar = (k, n) => { t[k] = Math.round(((t[k] || 0) + n) * 100) / 100; };
    (await (await import('/src/services/datos.js')).leerTodo()).movimientos.filter((x) => !x.anulado).forEach((x) => {
      const s = x.tipo === 'egreso' ? -1 : 1;
      sumar(x.cuentaId, s * x.monto);
      x.reparto.forEach((r) => sumar(r.titular, s * r.monto));
    });
    return t;
  });
  const cambio = (antes, ahora, ...claves) => claves.map((k) => Math.round(((ahora[k] || 0) - (antes[k] || 0)) * 100) / 100).join(' ');
  // cuánto debe un contrato según Deudores
  const deuda = (id) => admin.evaluate(async (c) => {
    const d = (await import('/src/services/datos.js')).datos();
    const x = (await import('/src/domain/consultas.js')).deudas(d.contratos, d.pagos, '2026-12-15', d.cargos).find((y) => y.contrato.id === c);
    return x ? x.items.map((i) => `${i.periodo}:${i.saldo}`).join(' ') : '';
  }, id);
  const fila = (pg, numero) => pg.locator(`#view tr:has(td.c-num:has-text("${numero}"))`);
  const cobrar = async (pg, numero, periodo, { alquiler, expensas, servicios, monto, cuenta = 'cta1', recordar = true } = {}) => {
    await ir(pg, `#/cobranzas?p=${periodo}`);
    await fila(pg, numero).locator('[data-accion="cobrar"]').click();
    await pg.waitForSelector('#coOk');
    if (alquiler !== undefined) await pg.fill('#coAlq', String(alquiler));
    if (expensas !== undefined) await pg.fill('#coExp', String(expensas));
    if (servicios !== undefined) await pg.fill('#coServ', String(servicios));
    if (monto !== undefined) await pg.fill('#coMonto', String(monto));
    if (!recordar) await pg.uncheck('#coRecordar');
    await pg.selectOption('#coCuenta', cuenta);
    await pg.click('#coOk');
    await pg.waitForSelector('.receipt-print');
    await cerrarVentana(pg);
  };
  // desde Deudores se toca el mes y se llega a su cobro
  const desdeDeudores = async (pg, numero, mesCorto) => {
    await ir(pg, '#/deudores');
    await fila(pg, numero).locator(`.badge-boton:has-text("${mesCorto}")`).click();
    await fila(pg, numero).locator('[data-accion="deshacer-cobro"]').click({ timeout: 5000 });
    await pg.waitForSelector('#modalOverlay.show #ventanaDeshacer', { timeout: 5000 });
  };
  const confirmar = async (pg) => { await pg.click('#confirmarBtn'); await pg.waitForFunction(() => !document.querySelector('#modalOverlay.show #ventanaDeshacer')); };

  // ---------- ejemplo B: importe y expensas cargados por error ----------
  const alInicio = await caja();
  ok('B: debe noviembre y diciembre, 990.000', (await deuda('con05')) === '2026-11:495000 2026-12:495000');
  await cobrar(admin, '105', '2026-11', { alquiler: 4500000, expensas: 77000 });
  await ir(admin, '#/cobranzas?p=2026-11');
  await fila(admin, '105').locator('[data-accion="deshacer-cobro"]').click();
  await admin.waitForSelector(VENTANA);
  let t = await texto(admin, VENTANA);
  ok('la ventana dice inquilino, mes, importe, fecha, cuenta, quién lo cargó y cómo queda: ' + t, ['Javier Maqueta', 'Las Tipas 31', 'Noviembre 2026', '$ 4.577.000', '15/12/2026', 'Caja chica', 'cargó guillermo', 'debe $ 495.000', 'sin expensas ni servicios'].every((x) => t.includes(x)));
  await confirmar(admin);
  await cuandoSeVea(() => documento('pagos', 'con05_2026-11'), (p) => p.estado === 'Pendiente');
  const debeB = await cuandoSeVea(() => deuda('con05'), (x) => x === '2026-11:495000 2026-12:495000');
  ok('B: deshecho desde la fila, vuelve a deber 990.000: ' + debeB, debeB === '2026-11:495000 2026-12:495000');
  const conB = await documento('contratos', 'con05');
  ok('B: el contrato queda sin expensas: ' + JSON.stringify(conB.expensas), conB.expensas.aplica === false && conB.expensas.monto === 0);
  ok('B: la caja vuelve a como estaba', cambio(alInicio, await caja(), 'cta1', 'prop:per02', 'honorarios') === '0 0 0');

  // ---------- ejemplo A: dos pagos parciales, entrando desde Deudores ----------
  await cobrar(admin, '107', '2026-11', { monto: 150000 });
  const conUno = await caja();
  await cobrar(admin, '107', '2026-11', { monto: 100000 });
  const conDos = await caja();
  ok('A: el segundo pago sumó 100.000 (95.000 y 5.000)', cambio(conUno, conDos, 'cta1', 'prop:per03', 'honorarios') === '100000 95000 5000');
  await desdeDeudores(admin, '107', 'Nov 26');
  await confirmar(admin);
  await cuandoSeVea(() => mes('con07_2026-11'), (x) => x === 'Parcial 400000 0 0 150000 150000');
  ok('A: deshecho solo el último, queda Parcial con 150.000: ' + await mes('con07_2026-11'), (await mes('con07_2026-11')) === 'Parcial 400000 0 0 150000 150000');
  ok('A: debe 250.000 de noviembre y diciembre no cambia: ' + await deuda('con07'), (await cuandoSeVea(() => deuda('con07'), (x) => x.includes(':250000'))) === '2026-11:250000 2026-12:400000');
  const trasUno = await caja();
  ok('A: la caja baja 100.000; propietario 95.000 y honorarios 5.000: ' + cambio(conDos, trasUno, 'cta1', 'prop:per03', 'honorarios'), cambio(conDos, trasUno, 'cta1', 'prop:per03', 'honorarios') === '-100000 -95000 -5000');
  await desdeDeudores(admin, '107', 'Nov 26');
  await confirmar(admin);
  await cuandoSeVea(() => mes('con07_2026-11'), (x) => x.startsWith('Pendiente'));
  ok('A: deshecho también el otro, debe 400.000 y diciembre igual: ' + await deuda('con07'), (await cuandoSeVea(() => deuda('con07'), (x) => x.startsWith('2026-11:400000'))) === '2026-11:400000 2026-12:400000');
  ok('A: la caja vuelve a como estaba', cambio(alInicio, await caja(), 'cta1', 'prop:per03', 'honorarios') === '0 0 0');

  // ---------- desde la fila de Cobranzas ----------
  const abrir = async (pg, numero, periodo) => {
    await ir(pg, `#/cobranzas?p=${periodo}`);
    await fila(pg, numero).locator('[data-accion="deshacer-cobro"]').click();
    await pg.waitForSelector(VENTANA);
    return texto(pg, VENTANA);
  };
  const queda = async (nombre, id, esperado) => { const m = await cuandoSeVea(() => mes(id), (x) => x === esperado); ok(`${nombre}: ${m}`, m === esperado); };

  // ---------- varios pagos: todos ----------
  let antes = await caja();
  for (const monto of [100000, 50000, 25000]) await cobrar(admin, '105', '2026-11', { monto });
  t = await abrir(admin, '105', '2026-11');
  ok('con varios pagos los lista, con "Solo el último" marcado: ' + t, ['$ 100.000', '$ 50.000', '$ 25.000'].every((x) => t.includes(x)) && await admin.isChecked('#dcUltimo') && (await texto(admin, '#dcDebe')) === '$ 345.000');
  await admin.check('#dcTodos');
  ok('con "Todos", el mes queda debiendo entero', (await texto(admin, '#dcDebe')) === '$ 495.000');
  await confirmar(admin);
  await queda('todos deshechos', 'con05_2026-11', 'Pendiente 495000 0 0 0');
  ok('y la caja como estaba', cambio(antes, await caja(), 'cta1', 'prop:per02', 'honorarios') === '0 0 0');
  await admin.click('#toastUndo');
  await queda('el Deshacer del aviso los devuelve', 'con05_2026-11', 'Parcial 495000 0 0 175000 100000 50000 25000');

  // ---------- doble clic, y dos personas a la vez ----------
  await ir(admin, '#/cobranzas?p=2026-11');
  await fila(admin, '105').locator('[data-accion="deshacer-cobro"]').dblclick();
  await admin.waitForSelector(VENTANA);
  await admin.dblclick('#confirmarBtn');
  await queda('con doble clic se deshace uno solo', 'con05_2026-11', 'Parcial 495000 0 0 150000 100000 50000');
  const otro = await app.nueva('admin');
  await abrir(admin, '105', '2026-11');
  await cobrar(otro, '105', '2026-11', { monto: 10000 });
  await admin.click('#confirmarBtn');
  await admin.waitForSelector('#toast:has-text("Cambió el cobro")');
  await queda('si otra persona cobró mientras tanto, no se deshace nada', 'con05_2026-11', 'Parcial 495000 0 0 160000 100000 50000 10000');
  await otro.context().close();

  // ---------- el contrato cambió después: no se pisa ----------
  await cobrar(admin, '103', '2026-11', { alquiler: 95000, expensas: 7000, servicios: 500 });
  const con03 = await documento('contratos', 'con03');
  ok('al cobrar, las expensas y los servicios pasan al contrato', con03.expensas.monto === 7000 && con03.serviciosMes === 500);
  await admin.evaluate(async () => (await import('/src/services/datos.js')).actualizar('contratos', 'con03', { expensas: { aplica: true, monto: 8000 } }));
  t = await abrir(admin, '103', '2026-11');
  ok('avisa que el contrato cambió después: ' + t, t.includes('eso no se pisa'));
  await confirmar(admin);
  await queda('el mes vuelve a lo de antes', 'con03_2026-11', 'Pendiente 90000 0 0 0');
  const conCambio = await documento('contratos', 'con03');
  ok('y el contrato queda como lo dejó la otra persona', conCambio.expensas.monto === 8000 && conCambio.serviciosMes === 500);
  await admin.evaluate(async () => (await import('/src/services/datos.js')).actualizar('contratos', 'con03', { expensas: { aplica: false, monto: 0 }, serviciosMes: 0 }));

  // ---------- un cobro de antes, sin lo que había, y un mes que ya quedó mal ----------
  const pago = (contractId, periodo, extra) => escribir(`pagos/${contractId}_${periodo}`, { contractId, periodo, moneda: 'ARS', importe: 90000, expensas: 0, servicios: 0, vencimiento: `${periodo}-10`, pagado: 0, estado: 'Pendiente', fechaPago: null, medio: null, cobros: [], ...extra });
  const seVe = (pg, id, importe) => cuandoSeVea(() => pg.evaluate(async (i) => (await import('/src/services/datos.js')).datos().pagos.find((p) => p.id === i)?.importe, id), (x) => x === importe);
  const viejo = { importe: 4500000, expensas: 77000, pagado: 4577000, estado: 'Pagado', fechaPago: '2026-12-10', medio: 'Efectivo', cobros: [{ monto: 4577000, fecha: '2026-12-10', medio: 'Efectivo' }] };
  await pago('con05', '2026-12', viejo);
  await seVe(admin, 'con05_2026-12', 4500000);
  t = await abrir(admin, '105', '2026-12');
  ok('cobro viejo: muestra los dos importes, con el del contrato marcado: ' + t, await admin.isChecked('#dcContrato') && t.includes('$ 4.577.000') && (await texto(admin, '#dcDebe')) === '$ 495.000' && t.includes('no quedó anotado quién'));
  await admin.check('#dcGuardado');
  ok('el otro también se puede elegir', (await texto(admin, '#dcDebe')) === '$ 4.577.000');
  await admin.check('#dcContrato');
  await confirmar(admin);
  await queda('queda con el del contrato', 'con05_2026-12', 'Pendiente 495000 0 0 0');

  await pago('con03', '2026-10', { importe: 900000, expensas: 77000 });
  await seVe(admin, 'con03_2026-10', 900000);
  const emp = await app.nueva('empleado', new Date());
  await ir(emp, '#/deudores');
  t = await texto(emp, '#view tr:has(td.c-num:has-text("103")) .importe-distinto');
  ok('el empleado ve el aviso en Deudores, sin botón: ' + t, t.includes('$ 977.000') && t.includes('$ 90.000') && t.includes('administrador') && (await emp.locator('[data-accion="usar-importe-contrato"]').count()) === 0);
  await ir(admin, '#/deudores');
  await fila(admin, '103').locator('[data-accion="usar-importe-contrato"]').click();
  await admin.waitForSelector('#confirmarBtn');
  t = await texto(admin, '#modalOverlay.show');
  ok('pide confirmación con los dos importes: ' + t, ['$ 977.000', '$ 90.000', 'Mirta'].every((x) => t.includes(x)));
  await admin.click('#confirmarBtn');
  await queda('usar el importe del contrato, desde Deudores', 'con03_2026-10', 'Pendiente 90000 0 0 0');
  await admin.click('#toastUndo');
  await queda('y se puede volver atrás', 'con03_2026-10', 'Pendiente 900000 77000 0 0');
  await ir(admin, '#/cobranzas?p=2026-10');
  await fila(admin, '103').locator('[data-accion="usar-importe-contrato"]').click();
  await admin.click('#confirmarBtn');
  await queda('y desde Cobranzas', 'con03_2026-10', 'Pendiente 90000 0 0 0');

  // ---------- empleado, en el celular ----------
  await emp.setViewportSize({ width: 390, height: 800 });
  await cobrar(emp, '104', '2026-12', { monto: 100000 });
  await cobrar(emp, '104', '2026-12', { monto: 50000 });
  await ir(emp, '#/deudores');
  t = await texto(emp, '#view tr:has(td.c-num:has-text("104"))');
  ok('Deudores dice cuánto pagó: ' + t, t.includes('pagó $ 150.000'));
  await desdeDeudores(emp, '104', 'Dic 26');
  ok('la ventana entra en el celular', await emp.evaluate(() => { const b = document.querySelector('.modal-box'); return b.scrollWidth <= b.clientWidth + 1; }));
  await confirmar(emp);
  await queda('el empleado deshace lo suyo de hoy', 'con04_2026-12', 'Parcial 450000 0 0 100000 100000');
  await cobrar(emp, '103', '2026-11', { alquiler: 95000, expensas: 7000, servicios: 500 });
  await abrir(emp, '103', '2026-11');
  await confirmar(emp);
  await queda('también lo que cambió al cobrar', 'con03_2026-11', 'Pendiente 90000 0 0 0');
  const deEmp = await documento('contratos', 'con03');
  ok('y el contrato', !deEmp.expensas.aplica && deEmp.serviciosMes === 0);
  await cobrar(admin, '104', '2026-12', { monto: 30000 });
  await cuandoSeVea(() => emp.evaluate(async () => (await import('/src/services/datos.js')).datos().pagos.find((p) => p.id === 'con04_2026-12').cobros.length), (n) => n === 2);
  t = await abrir(emp, '104', '2026-12');
  ok('lo de otra persona no, y ve quién puede: ' + t, t.includes('Lo cargó guillermo') && t.includes('administrador') && (await emp.locator('#confirmarBtn').count()) === 0);
  await emp.click('#modalOverlay.show [data-cerrar]');
  const deOtroDia = { cuentaId: 'cta1', moneda: 'ARS', soloAdmin: false, tipo: 'ingreso', monto: 380000, fecha: '2026-11-10', reparto: [{ titular: 'prop:per02', monto: 361000 }, { titular: 'honorarios', monto: 19000 }], origen: { tipo: 'cobro', id: 'con08_2026-11', detalle: 'Alquiler' }, propertyId: 'pro08', contractId: 'con08', periodo: '2026-11', creadoPor: 'empleadaRed1', creadoEn: { __ts: '2026-11-10T15:00:00Z' } };
  await escribir('movimientos/movViejo', deOtroDia);
  await pago('con08', '2026-11', { importe: 380000, pagado: 380000, estado: 'Pagado', fechaPago: '2026-11-10', medio: 'Efectivo', cobros: [{ monto: 380000, fecha: '2026-11-10', medio: 'Efectivo', cuentaId: 'cta1', movimientoId: 'movViejo' }] });
  await seVe(emp, 'con08_2026-11', 380000);
  t = await abrir(emp, '108', '2026-11');
  ok('lo suyo de otro día tampoco: ' + t, t.includes('Es de otro día: lo anula el administrador') && (await emp.locator('#confirmarBtn').count()) === 0);
  await emp.click('#modalOverlay.show [data-cerrar]');

  // se quería sacar un pago que no es el último, y no se pueden sacar todos: no ofrece sacar otro
  await emp.evaluate(async () => {
    const d = (await import('/src/services/datos.js')).datos();
    const pago = d.pagos.find((p) => p.id === 'con04_2026-12');
    const opcion = (motivo) => ({ motivo, contrato: {}, antes: { pago, debe: 0 } });
    (await import('/src/ui/modulos/deshacer-modal.js')).deshacerModal(d, { pago, contrato: d.contratos.find((c) => c.id === 'con04'), pagos: pago.cobros, firma: 0, ultimo: opcion(null), todos: opcion('Es de otro día: lo anula el administrador.'), conTodos: true }, () => {});
  });
  ok('si no puede sacar todos los que hacen falta, no puede confirmar', (await texto(emp, '#dcMotivo')).includes('Es de otro día') && (await emp.locator('#confirmarBtn').count()) === 0);
  await emp.click('#modalOverlay.show [data-cerrar]');

  // ---------- dólares ----------
  antes = await caja();
  t = await abrir(admin, '106', '2026-12');
  ok('en dólares: ' + t, t.includes('US$ 1.200') && (await texto(admin, '#dcDebe')) === 'US$ 1.200');
  await confirmar(admin);
  await queda('dólares deshecho', 'con06_2026-12', 'Pendiente 1200 0 0 0');
  ok('baja la cuenta en dólares', cambio(antes, await caja(), 'cta5', 'prop:per01', 'honorarios') === '-1200 -1140 -60');

  // ---------- honorarios fijos y mes proporcional ----------
  const base = { ownerId: 'per01', tenantId: 'per11', estado: 'Activo', moneda: 'ARS', alquilerActual: 310000, alquilerInicial: 310000, inicio: '2026-12-17', fin: '2028-12-16', proxAct: '2027-06-01', frecuencia: 6, tipoAumento: 'ICL', diaVencimiento: 10, honorarios: { tipo: 'fijo', valor: 20000 }, expensas: { aplica: false, monto: 0 }, serviciosMes: 0, historial: [], deudaDesde: '2026-12' };
  await escribir('contratos/desh1', { ...base, numero: '901', propertyId: 'pro09' });
  await cuandoSeVea(() => admin.evaluate(async () => (await import('/src/services/datos.js')).datos().contratos.some((c) => c.id === 'desh1')), Boolean);
  antes = await caja();
  await cobrar(admin, '901', '2026-12', { monto: 15000 });
  await cobrar(admin, '901', '2026-12', { monto: 35000 });
  await abrir(admin, '901', '2026-12');
  ok('mes proporcional (15 de 31 días)', (await texto(admin, '#dcDebe')) === '$ 135.000');
  await confirmar(admin);
  await queda('honorarios fijos: queda el primero', 'desh1_2026-12', 'Parcial 150000 0 0 15000 15000');
  ok('los honorarios fijos bajan solo lo que tomó el último', cambio(antes, await caja(), 'cta1', 'prop:per01', 'honorarios') === '15000 0 15000');

  // ---------- contrato finalizado, desde la ficha ----------
  await escribir('contratos/desh2', { ...base, numero: '902', propertyId: 'pro09', estado: 'Finalizado', inicio: '2024-12-01', fin: '2026-11-30', finalizadoEl: '2026-11-30', honorarios: { tipo: 'porcentaje', valor: 5 }, deudaDesde: '2026-11' });
  await pago('desh2', '2026-11', { importe: 310000, pagado: 310000, estado: 'Pagado', fechaPago: '2026-11-05', medio: 'Efectivo', cobros: [{ monto: 310000, fecha: '2026-11-05', medio: 'Efectivo' }] });
  await seVe(admin, 'desh2_2026-11', 310000);
  await ir(admin, '#/cobranzas?p=2026-11');
  ok('un contrato finalizado también muestra Deshacer en Cobranzas', (await fila(admin, '902').locator('[data-accion="deshacer-cobro"]').count()) === 1);
  await ir(admin, '#/propiedades/pro01?tab=cobros');
  await admin.locator('#view [data-accion="deshacer-cobro"]').first().click();
  await admin.waitForSelector(VENTANA);
  ok('desde la ficha del contrato, con servicios y expensas propios', (await texto(admin, '#dcDebe')) === '$ 507.000');
  await confirmar(admin);
  await queda('deshecho desde la ficha', 'con01_2026-12', 'Pendiente 450000 45000 12000 0');
  await abrir(admin, '902', '2026-11');
  await confirmar(admin);
  await queda('finalizado: deshecho', 'desh2_2026-11', 'Pendiente 310000 0 0 0');

  ok('sin errores de JavaScript: ' + app.errores.join(' | '), app.errores.length === 0);
} catch (e) {
  console.log('FALLA ' + e.stack);
  process.exitCode = 1;
} finally {
  await app.cerrar();
}
process.exit(process.exitCode || 0);
