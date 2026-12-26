// "Reactivar contrato": el finalizado el mismo día en que se cargó, lo que lo frena (revisado contra el servidor al
// confirmar), Deshacer, uno vencido con la deuda cerrada, y lo que ve el empleado. Reloj fijo: 15/12/2026.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5247 });
try {
  const creado = { creadoPor: 'empleadaRed1', creadoEn: { __ts: '2026-12-15T12:00:00Z' } };
  const base = {
    ownerId: 'per01', moneda: 'ARS', alquilerActual: 300000, frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10, honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 },
    serviciosMes: 0, historial: [], ...creado,
  };
  const firma = { por: 'empleadaRed1', en: { __ts: '2026-12-15T13:00:00Z' } };
  // cargado y finalizado el mismo día, con fecha de fin futura; nunca se le tocó "Controlar deuda desde"
  await escribir('contratos/rea1', { ...base, numero: '501', propertyId: 'pro09', tenantId: 'per13', estado: 'Finalizado', inicio: '2026-10-01', fin: '2028-09-30', proxAct: '2026-12-01',
    finalizadoEl: '2026-12-15', finalizadoFirma: firma, entrega: { fecha: '2026-12-15', cargada: '2026-12-15', lecturas: { Gas: 10.5 }, servicios: [{ tipo: 'Gas' }], cerrados: {}, ...firma } });
  // vencido, con la deuda cerrada
  await escribir('propiedades/reaP', { direccion: 'Los Aromos 12', localidad: 'Pueblo Prueba', tipo: 'Casa', estado: 'Disponible', ownerId: 'per01' });
  await escribir('contratos/rea2', { ...base, numero: '502', propertyId: 'reaP', tenantId: 'per12', estado: 'Finalizado', inicio: '2024-11-01', fin: '2026-10-31', proxAct: '2027-02-01', finalizadoEl: '2026-12-01',
    deudaDesde: '2026-10', deudaCerrada: { hasta: '2026-12', motivo: 'Incobrable', detalle: '', por: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', en: { __ts: '2026-12-02T13:00:00Z' } } });

  const emp = await app.nueva('empleado');
  const admin = await app.nueva('admin');
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '');
  const esperar = (pg, sel, cond) => cuandoSeVea(() => texto(pg, sel), cond);
  const contrato = (id) => admin.evaluate(async (x) => {
    const { actualizadoPor, actualizadoEn, ...c } = (await (await import('/src/services/datos.js')).leerDelServidor('contratos', x));
    return JSON.stringify(Object.fromEntries(Object.entries(c).sort(([a], [b]) => a.localeCompare(b))));
  }, id);
  const abrir = async (id, listo = '#reOk, #reMotivos') => { await cerrarVentana(admin); await admin.click(`[data-accion="reactivar-contrato"][data-id="${id}"]`); await admin.waitForSelector(listo); };
  const ficha = '#/propiedades/pro09?tab=contrato&c=rea1';

  // ---------- el empleado ----------
  await ir(emp, '#/propiedades/pro09?tab=contrato');
  let t = await esperar(emp, '#view tr:has-text("501")', (x) => x.includes('Finalizado el'));
  ok('la lista separa el período del contrato y cuándo se finalizó: ' + t, /1\/10\/2026 – 30\/9\/2028 Finalizado el 15\/12\/2026/.test(t));
  await ir(emp, ficha);
  ok('el empleado no ve el botón', (await emp.locator('[data-accion="editar-contrato"]').count()) === 1 && (await emp.locator('[data-accion="reactivar-contrato"]').count()) === 0);
  await emp.click('[data-accion="editar-contrato"]');
  t = await texto(emp, '#ctEstado');
  ok('Editar muestra el estado y avisa que no lo reactiva: ' + t, t.includes('Finalizado') && t.includes('Contrato finalizado el 15/12/2026. Guardar no lo reactiva'));
  await cerrarVentana(emp);

  // ---------- lo que lo frena ----------
  const original = await contrato('rea1');
  const deuda = { contractId: 'rea1', concepto: 'Luz', periodoDesde: '2026-11', periodoHasta: null, monto: 1000, moneda: 'ARS', detalle: '', ...creado };
  await escribir('boletasFinalizados/reaB', deuda);
  const servicio = { propertyId: 'pro09', contractId: 'rea1', contratoNuevoId: null, tipo: 'Gas', desde: '2026-11-20', hasta: '2026-12-20', vencimiento: null, total: 100, deudaAnterior: 0, incluida: false, quien: 'propietario', ...creado };
  await escribir('boletasServicios/reaS', servicio);
  await ir(admin, ficha);
  await abrir('rea1');
  t = await texto(admin, '#reMotivos');
  ok('con deudas y boletas de servicios no se puede, y dice cuáles: ' + t, t.includes('Luz · Noviembre 2026') && t.includes('Gas del 20/11/2026 al 20/12/2026') && (await admin.locator('#reOk').count()) === 0);
  await escribir('boletasFinalizados/reaB', { ...deuda, pagada: { fecha: '2026-12-15', nota: '', ...firma } });
  await escribir('boletasServicios/reaS', { ...servicio, anulado: firma });

  // ---------- la ventana ----------
  await abrir('rea1');
  t = await texto(admin, '#modalOverlay .modal-box');
  ok('muestra el contrato: ' + t, ['501', 'Hugo Falso', 'Las Camelias 72', '30/09/2028', '15/12/2026'].every((x) => t.includes(x)));
  ok('propone el mes actual y no ofrece antes del inicio', (await admin.inputValue('#reDesde')) === '2026-12' && (await admin.locator('#reDesde option').evaluateAll((l) => l.map((x) => x.value).join())) === '2026-12,2026-11,2026-10');
  t = await texto(admin, '#reDetalle');
  ok('dice qué va a aparecer en Deudores: ' + t, t.includes('Diciembre 2026: $ 300.000') && !t.includes('Noviembre') && (await texto(admin, '#reTotal')) === '$ 300.000');
  await admin.selectOption('#reDesde', '2026-11');
  t = await texto(admin, '#reDetalle');
  ok('al cambiar el mes, cambia el detalle: ' + t, t.includes('Noviembre 2026: $ 300.000') && (await texto(admin, '#reTotal')) === '$ 600.000');

  // con la ventana abierta le cargan otro contrato a la propiedad
  const otro = { ...base, numero: '503', propertyId: 'pro09', tenantId: 'per12', estado: 'Activo', inicio: '2026-12-15', fin: '2028-12-14', proxAct: '2027-03-15' };
  await escribir('contratos/rea3', otro);
  await admin.click('#reOk');
  t = await esperar(admin, '#reMotivos', (x) => x.includes('503'));
  ok('al confirmar vuelve a mirar el servidor: ' + t, t.includes('otro contrato activo, el N° 503') && (await contrato('rea1')) === original);
  await escribir('contratos/rea3', { ...otro, estado: 'Finalizado', inicio: '2026-12-20', finalizadoEl: '2026-12-15' });

  // ---------- reactivar ----------
  await abrir('rea1');
  await admin.selectOption('#reDesde', '2026-11');
  await admin.click('#reOk');
  await cuandoSeVea(() => contrato('rea1').then(JSON.parse), (x) => x.estado === 'Activo' && !!x.reactivado?.en);
  const c = JSON.parse(await contrato('rea1'));
  ok('queda activo, con el mes elegido y sin la fecha ni la entrega', c.deudaDesde === '2026-11' && !('finalizadoEl' in c) && !('entrega' in c) && !('finalizadoFirma' in c));
  ok('queda registrado quién y qué fecha tenía: ' + JSON.stringify(c.reactivado), c.reactivado.por === 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2' && !!c.reactivado.en && c.reactivado.antes.finalizadoEl === '2026-12-15');
  await admin.click('#toastUndo');
  const vuelto = await cuandoSeVea(() => contrato('rea1'), (x) => x === original);
  ok('Deshacer deja todo exactamente como estaba', vuelto === original);

  await cuandoSeVea(() => admin.locator('[data-accion="reactivar-contrato"][data-id="rea1"]').count(), (n) => n === 1);
  await abrir('rea1');
  await admin.selectOption('#reDesde', '2026-11');
  await admin.click('#reOk');
  t = await esperar(admin, '#view', (x) => x.includes('Había estado finalizado'));
  ok('la ficha lo cuenta', t.includes('Había estado finalizado el 15/12/2026') && t.includes('Finalizar contrato'));
  await ir(emp, '#/propiedades');
  ok('la propiedad vuelve a estar alquilada', (await esperar(emp, '#view tr:has-text("Las Camelias 72")', (x) => x.includes('Alquilada'))).includes('Alquilada'));
  await ir(emp, '#/cobranzas');
  ok('vuelve a Cobranzas', (await esperar(emp, '#view tr:has-text("Las Camelias 72")', (x) => x.includes('300.000'))).includes('300.000'));
  await ir(emp, '#/aumentos');
  ok('vuelve a Aumentos', (await esperar(emp, '#view', (x) => x.includes('Las Camelias 72'))).includes('Las Camelias 72'));
  await ir(emp, '#/deudores');
  t = await esperar(emp, '#view tr:has-text("Las Camelias 72")', (x) => x.includes('600.000'));
  ok('en Deudores está lo mismo que se mostró: ' + t, t.includes('600.000'));

  // ---------- vencido y con la deuda cerrada ----------
  await ir(admin, '#/propiedades/reaP?tab=contrato&c=rea2');
  await abrir('rea2', '#reOk');
  t = await texto(admin, '#reCuerpo');
  ok('avisa que está vencido y que tenía la deuda cerrada: ' + t, t.includes('La fecha de fin ya pasó (31/10/2026)') && t.includes('Tenía la deuda cerrada hasta diciembre 2026') && t.includes('Incobrable'));
  await admin.setViewportSize({ width: 375, height: 740 });
  const sobra = await admin.evaluate(() => { const m = document.querySelector('.modal-box'); return m.scrollWidth - m.clientWidth; });
  ok(`la ventana entra en el celular: ${sobra}`, sobra <= 1);
  await admin.setViewportSize({ width: 1366, height: 768 });
  const cerrado = await contrato('rea2');
  await admin.click('#reOk');
  t = await esperar(admin, '#view', (x) => x.includes('Contrato vencido el'));
  ok('queda activo y vencido', t.includes('Contrato vencido el 31/10/2026') && !('deudaCerrada' in JSON.parse(await contrato('rea2'))));
  await admin.click('#toastUndo');
  ok('Deshacer también devuelve el cierre de la deuda', (await cuandoSeVea(() => contrato('rea2'), (x) => x === cerrado)) === cerrado);
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
