// "Historial del alquiler" de un contrato finalizado: se abre desde los tres lugares, con el administrador y el empleado;
// si no se puede leer, avisa y se reintenta; y se ve entero en el celular, claro y oscuro.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5241 });
try {
  // un año en Las Camelias 72: diez meses pagados (uno tarde), julio a medias y agosto sin pagar
  const creado = { creadoPor: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', creadoEn: { __ts: '2025-09-01T15:00:00Z' } };
  await escribir('contratos/fin01', {
    numero: '99', propertyId: 'pro09', ownerId: 'per01', tenantId: 'per16', tenantId2: 'per18', guarantorId: 'per21', estado: 'Finalizado', finalizadoEl: '2026-08-31', moneda: 'ARS',
    alquilerActual: 120000, alquilerInicial: 100000, inicio: '2025-09-01', fin: '2027-08-31', proxAct: '2026-09-01', frecuencia: 6, tipoAumento: 'ICL', diaVencimiento: 10, deposito: 77000,
    honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 }, serviciosMes: 0, deudaDesde: '2025-09', obs: 'Dejó <b>las llaves</b> en la oficina', ...creado,
    historial: [{ fecha: '2026-03-01', registrado: '2026-03-01', anterior: 100000, nuevo: 120000, indice: 'ICL' }],
  });
  const meses = ['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07'];
  for (const periodo of meses) {
    const importe = periodo < '2026-03' ? 100000 : 120000;
    const monto = periodo === '2026-07' ? 50000 : importe;
    const fecha = periodo === '2026-01' ? '2026-01-17' : `${periodo}-05`;
    await escribir(`pagos/fin01_${periodo}`, { contractId: 'fin01', periodo, moneda: 'ARS', importe, expensas: 0, servicios: 0, vencimiento: `${periodo}-10`, estado: monto < importe ? 'Parcial' : 'Pagado', pagado: monto, fechaPago: fecha, medio: 'Efectivo', cobros: [{ monto, fecha, medio: 'Efectivo' }] });
  }
  const gasto = (id, extra) => escribir(`serviciosPagados/${id}`, { propertyId: 'pro09', ownerId: 'per01', contractId: 'fin01', tipo: 'Luz', detalle: '', monto: 15000, moneda: 'ARS', fecha: '2026-02-10', cuentaId: 'cta3', movimientoId: 'x', aCargo: 'propietario', obs: '', ...creado, ...extra });
  await gasto('gasFin1', {});
  await gasto('gasFin2', { monto: 999999, anulado: { por: 'x' } });
  await gasto('gasFin3', { monto: 888888, contractId: null });
  await escribir('arreglos/arrFin1', { propertyId: 'pro09', ownerId: 'per01', contractId: 'fin01', descripcion: 'Canilla', especialista: 'Plomero', urgente: false, etapa: 'Arreglado', costo: 23000, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: '2026-04-01', fechaArreglado: '2026-04-03', fechaPago: '2026-04-04', cuentaId: 'cta3', movimientoId: 'y', obs: '', historial: [], ...creado });
  await escribir('boletasFinalizados/bolFin1', { contractId: 'fin01', concepto: 'Agua', periodoDesde: '2026-07', monto: 4321, moneda: 'ARS', detalle: '', ...creado });

  const lugares = [
    ['la ficha del contrato', '#/propiedades/pro09?tab=contrato&c=fin01', '#view [data-accion="historial-alquiler"]'],
    ['Contratos → Finalizados', '#/contratos?filtro=finalizados', '#view tr:has-text("Las Camelias 72") [data-accion="historial-alquiler"]'],
    ['"Contratos finalizados" de la propiedad', '#/propiedades/pro09?tab=contrato', '#view .boletas-hist tr:has-text("99") [data-accion="historial-alquiler"]'],
  ];
  const cuerpo = (pg) => cuandoSeVea(async () => (await pg.locator('#historialAlquiler').innerText()).replace(/\s+/g, ' '), (t) => /por año/i.test(t));
  const abrir = async (pg, [, ruta, boton]) => { await ir(pg, ruta); await pg.locator(boton).click(); return cuerpo(pg); };

  const admin = await app.nueva('admin');
  const emp = await app.nueva('empleado');
  for (const lugar of lugares) {
    for (const [quien, pg] of [['administrador', admin], ['empleado', emp]]) {
      const t = await abrir(pg, lugar);
      ok(`${quien}: abre desde ${lugar[0]}, sin moverse de la pantalla`, t.includes('Las Camelias 72') && (await pg.evaluate(() => location.hash)) === lugar[1]);
      await cerrarVentana(pg);
    }
  }

  const t = await abrir(admin, lugares[0]);
  const dice = (texto, ...que) => que.every((x) => texto.includes(x));
  ok('encabezado: N°, inquilinos, garante y propietario', dice(t, 'N° 99', 'María de los Ángeles', 'Elena Muestra', 'Fabián Garante', 'Ana Ejemplo'));
  ok('período y alquiler', dice(t, 'Duración 1 año', 'Terminó antes del fin pactado Sí', 'Primer alquiler $ 100.000', 'Último alquiler $ 120.000', 'Aumentos (sin contar renovaciones) 1'));
  ok('pagos: ' + t.slice(t.search(/pagos/i), t.search(/cierre/i)), dice(t, 'Meses pagados 10', 'Pagados a término 9', 'Pagados con atraso 1 (7 días en promedio)', 'Meses sin pagar 2', '1 está pagado en parte'));
  ok('cierre, con la plata', dice(t, 'Debe hoy de alquiler 2 meses · $ 190.000', 'pendientes 1 · $ 4.321', '$ 77.000', 'La app no guarda si se devolvió'));
  const filas = (await admin.locator('.histalq-tabla tbody tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
  ok('por año, el más nuevo primero y sin lo anulado ni lo que no es de este contrato: ' + JSON.stringify(filas), filas.length === 2 && filas[0].startsWith('2026') && dice(filas[0], '6 meses', '$ 730.000', 'Gastos: 1 · $ 15.000', 'Arreglos: 1 · $ 23.000') && filas[1].startsWith('2025') && dice(filas[1], '4 meses', '$ 400.000') && !/999|888/.test(t));
  ok('las observaciones van como texto', t.includes('Dejó <b>las llaves</b> en la oficina'));
  ok('es de solo lectura y sin links', (await admin.locator('#historialAlquiler :is(a, input, select, textarea)').count()) === 0 && (await admin.locator('#historialAlquiler button').allInnerTexts()).join() === 'Cerrar');

  const e = await abrir(emp, lugares[0]);
  ok('el empleado ve cantidades, fechas y el alquiler', dice(e, 'Meses pagados 10', 'Debe hoy de alquiler 2 meses', 'pendientes 1', '6 meses', 'Gastos: 1', 'Último alquiler $ 120.000'));
  ok('y no los totales de plata (regla 14)', !['190.000', '4.321', '730.000', '15.000', '23.000', '400.000'].some((x) => e.includes(x)));
  await cerrarVentana(emp);

  // ---------- celular, claro y oscuro ----------
  await admin.setViewportSize({ width: 375, height: 740 });
  for (const tema of ['light', 'dark']) {
    await admin.evaluate((x) => { document.documentElement.dataset.theme = x; }, tema);
    const mal = await admin.evaluate(() => {
      const caja = document.querySelector('#modalOverlay .modal-box');
      const r = caja.getBoundingClientRect();
      return [caja, ...caja.querySelectorAll('.table-wrap')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.className + ' se desplaza de costado')
        .concat([...caja.querySelectorAll('.resliq-concepto, .histalq-tabla td')].filter((x) => x.getBoundingClientRect().right > r.right + 1).map((x) => x.textContent.trim()));
    });
    ok(`en el celular (${tema}) no se corta nada: ` + JSON.stringify(mal), !mal.length);
    if (process.env.SHOTS) await admin.locator('.histalq-tabla').screenshot({ path: `${process.env.SHOTS}/historial-celular-${tema}.png` });
  }
  await admin.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await admin.setViewportSize({ width: 1366, height: 768 });
  if (process.env.SHOTS) await admin.locator('.histalq-tabla').screenshot({ path: `${process.env.SHOTS}/historial.png` });
  await cerrarVentana(admin);

  // ---------- no se puede leer: avisa, no muestra nada a medias, y Reintentar lo trae ----------
  await ir(emp, lugares[0][1]);
  await emp.context().setOffline(true);
  await emp.locator(lugares[0][2]).click();
  ok('mientras lee dice "Cargando…"', (await emp.locator('#histalqCuerpo').innerText()).includes('Cargando…'));
  await emp.waitForSelector('#histalqError', { timeout: 60000 });
  const conError = await emp.locator('#historialAlquiler').innerText();
  ok('sin conexión avisa y no muestra un resumen a medias', conError.includes('No se pudo leer') && !/Meses pagados|Por año/i.test(conError));
  await emp.context().setOffline(false);
  // la conexión tarda un poco en volver: se reintenta como lo haría una persona
  await cuandoSeVea(async () => {
    const boton = emp.locator('#histalqError button');
    if (await boton.count()) await boton.click();
    await emp.waitForTimeout(500);
    return (await emp.locator('#historialAlquiler').innerText()).includes('Meses pagados');
  }, (x) => x);
  ok('Reintentar trae el resumen entero', dice(await cuerpo(emp), 'Meses pagados 10', 'Debe hoy de alquiler 2 meses'));

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
