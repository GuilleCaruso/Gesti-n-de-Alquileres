// Cobro de la firma de punta a punta: el ejemplo de Mariano (alquiler 400.000, 5%, 3 meses y medio) desde la entrada hasta la
// liquidación pagada, y los casos: dos cuentas, por partes, doble clic, dos personas a la vez, sin conexión, anular, contrato
// de antes, dólares y honorarios fijos. Administrador en computadora y empleado en celular.
// Con la fecha de hoy de verdad: la base deja que el empleado anule solo lo del día.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5251 });
const AHORA = new Date();
const texto = async (pg, sel) => (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const leer = (pg, fn, arg) => pg.evaluate(fn, arg);
const doc = (pg, col, id) => leer(pg, async ([c, i]) => (await import('/src/services/datos.js')).leerDelServidor(c, i), [col, id]);
const contrato = (extra) => ({
  propertyId: 'pro03', ownerId: 'per01', tenantId: 'per12', tenantId2: null, estado: 'Activo', moneda: 'ARS', alquilerActual: 400000, alquilerInicial: 400000, tipoAumento: 'SinAumento', proxAct: '',
  diaVencimiento: 28, honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 }, serviciosMes: 0, historial: [], deposito: 400000, honorariosFirma: 600000, ...extra,
});

try {
  const admin = await app.nueva('admin', AHORA);
  const hoy = await leer(admin, async () => (await import('/src/domain/hoy.js')).hoyArgentina());
  const mes = hoy.slice(0, 7);
  const [anio, m] = mes.split('-');
  const vigencia = { inicio: `${mes}-01`, fin: `${Number(anio) + 2}-${m}-01`, deudaDesde: mes, primerMesFirma: mes };
  const firmasDe = (pg, id) => leer(pg, async (c) => (await import('/src/services/datos.js')).datos().cobrosFirma.filter((f) => f.contractId === c), id);

  // ---------- la entrada: "Al firmar" ----------
  await ir(admin, '#/entrada');
  await admin.click('button:has-text("Nueva entrada")');
  await admin.fill('#entP1Dir', 'Calle Falsa 123');
  await admin.fill('#entP1Loc', 'Villa Ficticia');
  await admin.click('#entSiguienteBtn');
  await admin.fill('#p2Nombre', 'Olga'); await admin.fill('#p2Apellido', 'Dueña');
  await admin.click('#entSiguienteBtn');
  await admin.fill('#p3_0Nombre', 'Lucas'); await admin.fill('#p3_0Apellido', 'Rojas');
  await admin.click('#entAgregarInquilino');
  await admin.fill('#p3_1Nombre', 'Camila'); await admin.fill('#p3_1Apellido', 'Ibarra');
  await admin.click('#entSiguienteBtn');
  await admin.waitForSelector('#entAgregarGarante');
  await admin.click('#entSiguienteBtn');
  await admin.fill('#entP5Numero', '9001');
  await admin.fill('#entP5Inicio', `01/${m}/${anio}`);
  ok('propone 1 mes de depósito y 1,5 de honorarios', (await admin.inputValue('#entP5DepositoMeses')) === '1' && (await admin.inputValue('#entP5HonFirmaMeses')) === '1,5');
  await admin.fill('#entP5Alquiler', '400000');
  ok('los importes salen del alquiler', (await admin.inputValue('#entP5Deposito')) === '400000' && (await admin.inputValue('#entP5HonFirma')) === '600000');
  ok('muestra el total: ' + await texto(admin, '#entP5TotalFirma'), (await texto(admin, '#entP5TotalFirma')).includes('$ 1.400.000'));
  await admin.fill('#entP5HonFirma', '800000');
  ok('escribir el importe calcula los meses', (await admin.inputValue('#entP5HonFirmaMeses')) === '2');
  await admin.fill('#entP5HonFirmaMeses', '1,5');
  ok('y escribir los meses, el importe', (await admin.inputValue('#entP5HonFirma')) === '600000');
  await admin.click('#entSiguienteBtn');
  await admin.waitForSelector('#entConfirmarBtn');
  ok('la revisión muestra los honorarios de la firma', (await texto(admin, '#entWizard')).includes('$ 600.000'));
  await admin.click('#entConfirmarBtn');
  await admin.click('#entConfirmarDefBtn');
  await admin.waitForSelector('#ofrecerFirma');
  const oferta = await texto(admin, '#ofrecerFirma');
  ok('al confirmar ofrece cobrar o dejarlo para después', oferta.includes('Más tarde') && oferta.includes('Cobrar la firma') && oferta.includes('$ 600.000'));
  const nuevoId = await cuandoSeVea(() => leer(admin, async () => (await import('/src/services/datos.js')).datos().contratos.find((c) => c.numero === '9001')?.id), Boolean);

  // ---------- el cobro del ejemplo ----------
  await admin.click('#ofrecerCobrar');
  await admin.waitForSelector('#cobroFirma');
  ok('cada concepto con su importe', (await admin.inputValue('#fi_mes0')) === '400000' && (await admin.inputValue('#fi_deposito0')) === '400000' && (await admin.inputValue('#fi_honorarios0')) === '600000');
  const vista = await texto(admin, '#fiVista');
  ok('antes de guardar: ' + vista, vista.includes('Al propietario $ 780.000') && vista.includes('A honorarios $ 620.000'));
  ok('el total', (await admin.inputValue('#fiTotal')) === '$ 1.400.000');
  await admin.fill('#fi_deposito0', '400001');
  ok('no deja cobrar de más', (await texto(admin, '#fiError')).includes('$ 1 de más'));
  await admin.fill('#fi_deposito0', '400000');
  await admin.selectOption('#fiCuenta0', 'cta1');
  await leer(admin, () => { const b = document.getElementById('fiOk'); b.click(); b.click(); b.click(); });
  await admin.waitForSelector('.recibo-vista');
  const recibo = await texto(admin, '.recibo-vista');
  ok('un solo recibo, con cada concepto, el total y en letras', ['Depósito', 'Honorarios de la firma', 'Alquiler de', '$ 1.400.000', 'Un millón cuatrocientos mil pesos', 'Lucas Rojas y Camila Ibarra'].every((t) => recibo.includes(t)));
  ok('sin el descuento al propietario', !recibo.includes('380.000') && !recibo.includes('20.000'));
  await cerrarVentana(admin);
  const cobradas = await cuandoSeVea(() => firmasDe(admin, nuevoId), (l) => l.length > 0);
  ok('tres clics seguidos: un solo cobro', cobradas.length === 1);
  await ir(admin, '#/cobranzas');
  ok('el mes figura pagado', (await texto(admin, '#view tr:has-text("Calle Falsa 123")')).includes('Pagado'));
  ok('y no queda nada pendiente de la firma', (await admin.locator('#firmasPendientes').count()) === 0);
  await ir(admin, '#/deudores');
  ok('no aparece en Deudores', !(await texto(admin, '#view')).includes('Calle Falsa 123'));

  // ---------- hasta la liquidación pagada ----------
  const duena = (await doc(admin, 'contratos', nuevoId)).ownerId;
  await ir(admin, `#/propietarios/${duena}`);
  await admin.click('[data-accion="emitir-liquidacion"]');
  await admin.click('#lqEmitir');
  await admin.waitForSelector('#lqVista');
  const liq = await texto(admin, '#lqVista');
  ok('la liquidación: el depósito en su renglón y en el resumen total', liq.includes('Depósito – Lucas Rojas') && /Resumen total/i.test(liq) && liq.includes('Alquileres cobrados $ 400.000 Depósito $ 400.000 Honorarios $ -20.000 Neto a favor del propietario $ 780.000'));
  ok('sin los honorarios de la firma ni saldo anterior', !liq.includes('600.000') && !liq.includes('620.000') && !/Honorarios de la firma/i.test(liq));
  await cerrarVentana(admin);
  await admin.click('[data-accion="pagar-liquidacion"]');
  await admin.locator('#pgCuentas tr:has-text("Caja chica") [data-usar]').click();
  await admin.click('#pgOk');
  await admin.click('#pgConfirmar');
  const liquidaciones = () => leer(admin, async (o) => (await import('/src/services/datos.js')).liquidacionesCon((await import('/src/services/datos.js')).datos().cobrosFirma.filter((f) => f.ownerId === o).map((f) => `fir-${f.id}-0-d`)), duena);
  const pagada = await cuandoSeVea(liquidaciones, (l) => l[0]?.estado === 'Pagada');
  ok('se paga: 780.000', pagada[0]?.estado === 'Pagada' && pagada[0].totales.ARS.neto === 780000 && pagada[0].totales.ARS.depositos === 400000 && pagada[0].totales.ARS.saldoAnterior === 0);
  await cerrarVentana(admin);

  // ---------- en Caja, en la ficha y al finalizar ----------
  const casa = (await doc(admin, 'contratos', nuevoId)).propertyId;
  await ir(admin, '#/caja');
  await admin.locator('#view :text("Caja chica")').first().click();
  const caja = await cuandoSeVea(() => texto(admin, '#view'), (t) => t.includes('Honorarios de la firma – '));
  ok('la caja nombra el depósito y los honorarios de la firma', caja.includes('Depósito – Calle Falsa 123') && caja.includes('Honorarios de la firma – Calle Falsa 123'));
  await ir(admin, `#/propiedades/${casa}?tab=contrato`);
  const ficha = await texto(admin, '#fichaFirma');
  ok('la ficha dice qué se cobró, cuándo y en qué cuenta', ficha.includes('Caja chica') && ficha.includes('$ 1.400.000') && ficha.includes('depósito $ 400.000') && !ficha.includes('Cobrar la firma'));
  await admin.click('[data-accion="finalizar-contrato"]');
  const aviso = await cuandoSeVea(() => admin.locator('#finDeposito').innerText(), Boolean);
  ok('al finalizar recuerda quién tiene el depósito: ' + aviso, aviso === 'El depósito de $ 400.000 lo tiene el propietario.');
  await cerrarVentana(admin);
  await admin.click('[data-accion="borrar-contrato"]');
  await admin.waitForSelector('text=no se puede borrar');
  ok('un contrato con la firma cobrada no se borra', !!(await doc(admin, 'contratos', nuevoId)));

  // ---------- anular algo ya liquidado: lo explica y la diferencia va a la próxima ----------
  await admin.click('#fichaFirma [data-accion="anular-firma"]');
  await admin.waitForSelector('#modalOverlay.show:has-text("¿Anular el cobro")');
  const pregunta = await texto(admin, '#modalOverlay.show');
  ok('explica que ya entró en una liquidación: ' + pregunta, /Ya entró en la liquidación (N° )?\d+/.test(pregunta) && pregunta.includes('se descuenta en la próxima'));
  await admin.click('#confirmarBtn');
  await cuandoSeVea(() => texto(admin, '#fichaFirma'), (t) => t.includes('anulado'));
  const anulada = await doc(admin, 'cobrosFirma', `${nuevoId}_1`);
  const pagoAnulado = await doc(admin, 'pagos', `${nuevoId}_${mes}`);
  const movs = await Promise.all(['m', 'd', 'h'].map((k) => doc(admin, 'movimientos', `fir-${nuevoId}_1-0-${k}`)));
  ok('anular deshace todo junto y no borra nada', !!anulada.anulado && movs.every((x) => x.anulado) && pagoAnulado.estado === 'Pendiente' && pagoAnulado.cobros.length === 0);
  ok('la liquidación pagada no cambia', (await liquidaciones())[0].totales.ARS.neto === 780000);
  ok('y se puede volver a cobrar', (await admin.locator('#fichaFirma [data-accion="cobrar-firma"]').count()) === 1);

  // ---------- empleado, en el celular: dos cuentas, por partes, WhatsApp y anular lo suyo ----------
  await escribir('personas/per12', { nombre: 'Mirta', apellido: 'Hipótesis', roles: ['Inquilino'], telefono: '11 2233-4455' });
  await escribir('contratos/con03', { estado: 'Finalizado', finalizadoEl: '2026-10-01', propertyId: 'pro03', ownerId: 'per01', tenantId: 'per12', numero: '103', moneda: 'ARS', alquilerActual: 90000, inicio: '2025-03-01', fin: '2026-10-01', historial: [], honorarios: { tipo: 'porcentaje', valor: 5 } });
  await escribir('contratos/nue1', contrato({ ...vigencia, numero: '9002' }));
  const emp = await app.nueva('empleado', AHORA);
  await emp.setViewportSize({ width: 390, height: 844 });
  await ir(emp, '#/cobranzas');
  const pendiente = await cuandoSeVea(() => emp.locator('#firmasPendientes').innerText().catch((e) => { if (e.name !== 'TimeoutError') throw e; return ''; }), (t) => t.includes('9002'));
  ok('el empleado ve lo pendiente de la firma aparte', pendiente.includes('$ 400.000') && pendiente.includes('$ 600.000'));
  ok('sin salirse del ancho del celular', await leer(emp, () => document.documentElement.scrollWidth <= window.innerWidth));
  await emp.locator('#firmasPendientes tr:has-text("Los Nogales 501") [data-accion="cobrar-firma"]').click();
  await emp.waitForSelector('#cobroFirma');
  ok('el empleado no ve la caja grande entre las cuentas', !(await emp.locator('#fiCuenta0 option').allInnerTexts()).includes('Caja grande'));
  await emp.click('#fiRepartir');
  await emp.fill('#fi_mes1', '300000');
  await emp.fill('#fi_deposito1', '400000');
  await emp.fill('#fi_honorarios0', '100000.50');
  ok('lo de la segunda cuenta se descuenta de la primera', (await emp.inputValue('#fi_mes0')) === '100000' && (await emp.inputValue('#fi_deposito0')) === '');
  ok('la ventana entra en el celular', await leer(emp, () => { const c = document.querySelector('.modal-box'); return c.scrollWidth <= c.clientWidth; }));
  await emp.selectOption('#fiCuenta0', 'cta1');
  await emp.selectOption('#fiCuenta1', 'cta3');
  await emp.click('#fiOk');
  await emp.waitForSelector('text=Cargá el N° de operación');
  await emp.fill('#fiOperacion1', 'OPFIRMA01');
  await emp.click('#fiOk');
  await emp.waitForSelector('.recibo-vista');
  const reciboEmp = await texto(emp, '.recibo-vista');
  ok('recibo con centavos, operación y lo que quedó a cuenta', reciboEmp.includes('$ 900.000,50') && reciboEmp.includes('con 50/100 pesos') && reciboEmp.includes('Efectivo y Transferencia – Op. N° OPFIRMA01') && reciboEmp.includes('Honorarios de la firma (pago a cuenta)'));
  ok('se puede mandar por WhatsApp', await emp.locator('#rwBoton').isEnabled());
  await cerrarVentana(emp);
  await cuandoSeVea(() => firmasDe(emp, 'nue1'), (l) => l.length === 1);
  const mesPago = await doc(emp, 'pagos', `nue1_${mes}`);
  ok('el mes quedó pagado en dos cuentas', mesPago.estado === 'Pagado' && mesPago.cobros.length === 2 && mesPago.cobros.every((x) => x.firma === 'nue1_1'));
  await ir(emp, '#/cobranzas');
  ok('sigue pendiente lo que falta', (await texto(emp, '#firmasPendientes')).includes('$ 499.999,50'));

  // el mismo comprobante en otro cobro
  await emp.locator('#firmasPendientes tr:has-text("Los Nogales 501") [data-accion="cobrar-firma"]').click();
  await emp.waitForSelector('#cobroFirma');
  ok('el primer mes figura ya cobrado', (await texto(emp, '#fiMesCobrado')).includes('ya está cobrado') && (await emp.locator('#fi_mes0').count()) === 0);
  await emp.selectOption('#fiMedio0', 'Transferencia');
  await emp.selectOption('#fiCuenta0', 'cta3');
  await emp.fill('#fiOperacion0', 'opfirma01');
  await emp.click('#fiOk');
  await emp.waitForSelector('#fiDup:not([hidden])');
  ok('avisa el comprobante repetido', (await texto(emp, '#fiDupTexto')).includes('9002'));
  await emp.click('#fiDupOk');
  await emp.waitForSelector('.recibo-vista');
  await cerrarVentana(emp);
  const quedan = () => emp.locator('#firmasPendientes tr:has-text("Los Nogales 501")').count();
  ok('la segunda parte completa la firma', (await cuandoSeVea(quedan, (n) => n === 0)) === 0);

  // "Deshacer" del mes: es de la firma, se anula entera
  await emp.locator('#view tr:has-text("Los Nogales 501") [data-accion="deshacer-cobro"]').click();
  await emp.waitForSelector('#modalOverlay.show:has-text("¿Anular el cobro")');
  ok('Deshacer desde Cobranzas anula la firma entera, con confirmación', (await texto(emp, '#modalOverlay .modal-box')).includes('¿Anular el cobro de la firma'));
  await emp.click('#confirmarBtn');
  const trasAnular = await cuandoSeVea(() => doc(emp, 'pagos', `nue1_${mes}`), (p) => p.estado === 'Pendiente');
  ok('el empleado anuló lo suyo de hoy', trasAnular.estado === 'Pendiente' && !!(await doc(emp, 'cobrosFirma', 'nue1_1')).anulado && !(await doc(emp, 'cobrosFirma', 'nue1_2')).anulado);

  // ---------- un cobro común después de la firma se deshace solo, sin tocar la firma ----------
  await escribir('contratos/nue2', contrato({ ...vigencia, numero: '9003', propertyId: 'pro04', ownerId: 'per03', tenantId: 'per13', honorarios: { tipo: 'fijo', valor: 30000 } }));
  await escribir('contratos/con04', { estado: 'Finalizado', finalizadoEl: '2026-10-01', propertyId: 'pro04', ownerId: 'per03', tenantId: 'per13', numero: '104', moneda: 'ARS', alquilerActual: 1, inicio: '2025-03-01', fin: '2026-10-01', historial: [], honorarios: { tipo: 'porcentaje', valor: 5 } });
  await cuandoSeVea(() => leer(admin, async () => (await import('/src/services/datos.js')).datos().contratos.some((c) => c.id === 'nue2')), Boolean);
  await ir(admin, '#/propiedades/pro04?tab=contrato');
  await admin.click('#fichaFirma [data-accion="cobrar-firma"]');
  await admin.waitForSelector('#cobroFirma');
  await admin.fill('#fi_mes0', '100000');
  await admin.selectOption('#fiCuenta0', 'cta1');
  ok('honorarios fijos: 30.000 del mes más los de la firma', (await texto(admin, '#fiVista')).includes('A honorarios $ 630.000'));
  await admin.click('#fiOk');
  await admin.waitForSelector('.recibo-vista');
  await cerrarVentana(admin);
  await ir(admin, `#/cobranzas?p=${mes}`);
  await admin.locator('#view tr:has-text("Los Robles 78") [data-accion="cobrar"]').click();
  await admin.selectOption('#coCuenta', 'cta1');
  await admin.click('#coOk');
  await cuandoSeVea(() => doc(admin, 'pagos', `nue2_${mes}`), (p) => p.estado === 'Pagado');
  await admin.waitForSelector('.recibo-vista');
  await cerrarVentana(admin);
  const resto = (await doc(admin, 'pagos', `nue2_${mes}`)).cobros.at(-1).movimientoId;
  ok('los honorarios fijos no se descuentan dos veces', JSON.stringify((await doc(admin, 'movimientos', resto)).reparto) === JSON.stringify([{ monto: 300000, titular: 'prop:per03' }]) || (await doc(admin, 'movimientos', resto)).reparto.every((r) => r.titular !== 'honorarios'));
  await admin.locator('#view tr:has-text("Los Robles 78") [data-accion="deshacer-cobro"]').click();
  await admin.waitForSelector('#ventanaDeshacer:has-text("cobrados con la firma: eso queda")');
  await admin.click('#confirmarBtn');
  const conFirma = await cuandoSeVea(() => doc(admin, 'pagos', `nue2_${mes}`), (p) => p.estado === 'Parcial');
  ok('Deshacer quita solo lo cobrado después', conFirma.pagado === 100000 && conFirma.cobros.length === 1 && conFirma.cobros[0].firma === 'nue2_1' && !(await doc(admin, 'cobrosFirma', 'nue2_1')).anulado);

  // ---------- dos personas a la vez ----------
  await escribir('contratos/nue3', contrato({ ...vigencia, numero: '9004', propertyId: 'pro09', ownerId: 'per01', tenantId: 'per17', primerMesFirma: 'ninguno', deposito: null }));
  for (const pg of [admin, emp]) await cuandoSeVea(() => leer(pg, async () => (await import('/src/services/datos.js')).datos().contratos.some((c) => c.id === 'nue3')), Boolean);
  for (const pg of [admin, emp]) {
    await ir(pg, '#/propiedades/pro09?tab=contrato');
    await pg.click('#fichaFirma [data-accion="cobrar-firma"]');
    await pg.waitForSelector('#cobroFirma');
    await pg.selectOption('#fiCuenta0', 'cta1');
  }
  ok('sin primer mes ni depósito, se cobran solo los honorarios', (await admin.locator('#fi_mes0').count()) === 0 && (await admin.inputValue('#fiTotal')) === '$ 600.000');
  await Promise.all([admin.click('#fiOk'), emp.click('#fiOk')]);
  await cuandoSeVea(async () => (await admin.locator('.recibo-vista').count()) + (await emp.locator('.recibo-vista').count()), (n) => n > 0);
  await cuandoSeVea(async () => (await admin.locator('#fiOk[disabled]').count()) + (await emp.locator('#fiOk[disabled]').count()), (n) => n === 0);
  const deLosDos = await cuandoSeVea(() => firmasDe(admin, 'nue3'), (l) => l.length > 0);
  ok('dos personas a la vez: se cobra una sola vez', deLosDos.length === 1 && (await admin.locator('.recibo-vista').count()) + (await emp.locator('.recibo-vista').count()) === 1);
  for (const pg of [admin, emp]) await cerrarVentana(pg);

  // ---------- contrato de antes y sin conexión ----------
  const { honorariosFirma, ...deAntes } = contrato({ numero: '105', propertyId: 'pro05', ownerId: 'per02', tenantId: 'per14', inicio: '2025-03-01', fin: vigencia.fin, deudaDesde: mes, moneda: 'USD', alquilerActual: 500, deposito: 500 });
  await escribir('contratos/con05', deAntes);
  await cuandoSeVea(() => leer(emp, async () => (await import('/src/services/datos.js')).datos().contratos.find((c) => c.id === 'con05')?.moneda), (x) => x === 'USD');
  await ir(emp, '#/propiedades/pro05?tab=contrato');
  ok('en uno de antes el depósito es solo un dato', (await texto(emp, '#fichaFirma')).includes('es solo un dato'));
  await emp.click('#fichaFirma [data-accion="cobrar-firma"]');
  await emp.waitForSelector('#cobroFirma');
  await emp.fill('#fiPacHonorarios', '750');
  ok('lo acordado propone el importe, en dólares', (await emp.inputValue('#fi_honorarios0')) === '750' && (await emp.inputValue('#fiTotal')) === 'US$ 1.250');
  await emp.selectOption('#fiMedio0', 'Transferencia');
  await emp.fill('#fiOperacion0', 'DOLAR001');
  ok('la única cuenta en dólares ya está elegida', (await emp.inputValue('#fiCuenta0')) === 'cta5');
  await emp.context().setOffline(true);
  await emp.click('#fiOk');
  await emp.waitForSelector('text=Revisá la conexión e intentá de nuevo', { timeout: 60000 });
  await emp.context().setOffline(false);
  ok('sin conexión avisa y no guarda', (await firmasDe(admin, 'con05')).length === 0 && (await emp.locator('#cobroFirma').count()) === 1);
  await cuandoSeVea(async () => { if (await emp.locator('#fiOk:not([disabled])').count()) await emp.click('#fiOk'); await emp.waitForTimeout(1500); return emp.locator('.recibo-vista').count(); }, (n) => n > 0);
  const vieja = await cuandoSeVea(() => firmasDe(admin, 'con05'), (l) => l.length > 0);
  ok('al volver la conexión se cobra una sola vez, y guarda lo pactado', vieja.length === 1 && vieja[0].pactado.honorarios === 750 && vieja[0].moneda === 'USD');
  await cerrarVentana(emp);

  // ---------- el administrador corrige los honorarios de la firma en el contrato; el empleado no puede ----------
  await ir(emp, '#/propiedades/pro04?tab=contrato');
  await emp.click('[data-accion="editar-contrato"]');
  ok('el empleado no cambia los honorarios de la firma', await emp.locator('#ctHonFirma').isDisabled());
  await cerrarVentana(emp);
  await ir(admin, '#/propiedades/pro04?tab=contrato');
  await admin.click('[data-accion="editar-contrato"]');
  await admin.fill('#ctHonFirma', '650000');
  await admin.click('#ctGuardar');
  ok('si sube, la diferencia queda pendiente', (await cuandoSeVea(() => texto(admin, '#fichaFirma'), (t) => t.includes('$ 50.000'))).includes('$ 50.000'));

  // copia de seguridad
  ok('la copia de seguridad trae los cobros de la firma', (await leer(admin, async () => (await (await import('/src/services/datos.js')).leerTodo()).cobrosFirma.length)) >= 5);
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
