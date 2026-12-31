// Cierre de contrato: entrega de llaves (con lo cargado en Carmencita), seguimiento en "Ya se fueron", calculadora de
// boletas para los tres casos y servicios de la propiedad desocupada. Reloj fijo: 15/12/2026.
import { cancelarYDescartar, arrancar, cuandoSeVea, escribir, ir, ok, quieta } from './semilla.mjs';

const app = await arrancar({ puerto: 5244 });
try {
  const paga = (tipo) => ({ tipo, tiene: true, paga: 'inquilino' });
  await escribir('propiedades/pro01', { direccion: 'Las Lilas 640, PB A', localidad: 'Pueblo Prueba', tipo: 'Departamento', estado: 'Disponible', ownerId: 'per01', servicios: [paga('Gas'), paga('Luz'), { tipo: 'Agua', tiene: false }] });
  await escribir('caruCasos/k1', { flujoId: 'renovacion', flujoVersion: 1, pasos: [], titulo: 'Renovación', soloAdmin: false, estado: 'cerrado', contractId: 'con01', origen: { tipo: 'renovacion' }, creadoEn: { __ts: '2026-11-01T12:00:00Z' } });
  await escribir('caruCasos/k1/eventos/e1', { tareaId: 't1', pasoId: 'entrega', tipo: 'respuesta', valor: { fecha: '2026-11-30', hora: '10:00' }, por: 'empleadaRed1', en: { __ts: '2026-11-20T12:00:00Z' } });
  await escribir('caruCasos/k1/eventos/e2', { tareaId: 't2', pasoId: 'lecturas', tipo: 'respuesta', valor: { gas: '150' }, por: 'empleadaRed1', en: { __ts: '2026-11-30T15:00:00Z' } });

  const emp = await app.nueva('empleado');
  const admin = await app.nueva('admin');
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '');
  const esperar = (pg, sel, cond) => cuandoSeVea(() => texto(pg, sel), cond);
  const contrato = (id = 'con01') => emp.evaluate(async (x) => { const { datos } = await import('/src/services/datos.js'); return JSON.parse(JSON.stringify(datos().contratos.find((c) => c.id === x))); }, id);
  const saldos = () => admin.evaluate(async () => {
    const m = (await (await import('/src/services/datos.js')).leerTodo()).movimientos.filter((x) => !x.anulado);
    return JSON.stringify({ n: m.length, total: m.reduce((s, x) => s + (x.tipo === 'egreso' ? -x.monto : x.monto), 0) });
  });
  const alInicio = await saldos();

  // ---------- finalizar ----------
  await ir(emp, '#/propiedades/pro01?tab=contrato');
  const finalizar = async () => {
    await emp.click('[data-accion="finalizar-contrato"]');
    await cuandoSeVea(() => emp.inputValue('#enFecha'), (x) => x === '30/11/2026');
    await cuandoSeVea(() => emp.inputValue('#enLecturaGas'), (x) => x === '150');
  };
  await finalizar();
  ok('trae la fecha y las lecturas de Carmencita y lo dice: ' + await texto(emp, '#enCarmencita'), (await emp.inputValue('#enFecha')) === '30/11/2026' && (await emp.inputValue('#enLecturaGas')) === '150' && (await texto(emp, '#enCarmencita')).includes('la lectura de gas'));
  const tildes = await emp.locator('#enServicios label').evaluateAll((l) => l.map((x) => x.innerText.trim() + (x.querySelector('input').checked ? '*' : '')).join(' '));
  ok('propone marcados los que paga el inquilino y no ofrece el que no tiene: ' + tildes, tildes.includes('Gas*') && tildes.includes('Luz*') && !tildes.includes('Agua') && !tildes.includes('Municipal*'));
  await emp.click('#confirmarBtn');
  let c = await cuandoSeVea(() => contrato(), (x) => x.estado === 'Finalizado');
  ok('la fecha de llaves no cambia cuándo se finalizó', c.finalizadoEl === '2026-12-15' && c.entrega.fecha === '2026-11-30' && c.entrega.lecturas.Gas === 150);
  await emp.click('#toastUndo');
  c = await cuandoSeVea(() => contrato(), (x) => x.estado === 'Activo');
  ok('Deshacer reactiva y saca la entrega', c.estado === 'Activo' && !c.entrega);
  await finalizar();
  await emp.click('#confirmarBtn');
  await cuandoSeVea(() => contrato(), (x) => x.estado === 'Finalizado');

  // ---------- seguimiento y servicios de la desocupada ----------
  await ir(emp, '#/deudores?tab=finalizados');
  // las visibles: el historial plegado también la nombra
  const fila = '#view tr:has-text("Las Lilas"):visible';
  let t = await esperar(emp, fila, (x) => x.includes('gas'));
  ok('queda en "Ya se fueron" sin deber nada: ' + t, t.includes('Esperando boleta de gas') && t.includes('Esperando boleta de luz') && t.includes('Sin deuda') && !t.includes('Reclamar'));
  ok('esperar una boleta no es deuda', (await emp.locator('.stat-tile').first().innerText()).startsWith('0'));
  await ir(emp, '#/servicios');
  t = await esperar(emp, '#serviciosLista', (x) => x.includes('Gas'));
  ok('desocupada: los servicios del inquilino pasan al propietario, con día 10: ' + t, t.includes('Las Lilas') && t.includes('a cargo del propietario') && t.includes('Atrasado') && !t.includes('noviembre'));
  ok('la luz de este mes ya estaba pagada: no se pide de nuevo', !t.includes('Luz'));

  // ---------- la calculadora: al que se fue ----------
  const cargar = async (pg, o) => { for (const [k, v] of Object.entries(o)) await (k === 'cbParte' || k === 'cbServicio' || k === 'cbIncluida' ? pg.selectOption('#' + k, v) : pg.fill('#' + k, v)); };
  const boletaGas = { cbDesde: '17/11/2026', cbHasta: '16/12/2026', cbVence: '28/12/2026', cbTotal: '37474.91', cbDeuda: '9630.46' };
  await ir(emp, '#/deudores?tab=finalizados');
  await emp.click(`${fila} [data-seguido="Gas"] [data-accion="calcular-boleta"]`);
  await cargar(emp, boletaGas);
  t = await esperar(emp, '#cbResultado', (x) => x.includes('29 días'));
  ok('el caso de la oficina: ' + t, ['29 días', '13 días · $ 12.481,99', '16 días · $ 15.362,46', '0 días', '9.630,46 de deuda anterior incluida'].every((x) => t.includes(x)));
  ok('sugiere al de más días y avisa la deuda anterior', (await emp.inputValue('[name="cbQuien"]:checked')) === 'propietario' && (await texto(emp, '#cbDeudaAjena')).includes('puede ser del inquilino anterior'));
  await emp.click('#cbMedidor summary');
  ok('trae la lectura del día de la entrega', (await emp.inputValue('#cbLecEntrega')) === '150');
  await cargar(emp, { cbLecDesde: '100', cbLecHasta: '200' });
  ok('con lecturas, también por consumo', (await esperar(emp, '#cbResultado', (x) => x.includes('Por consumo'))).includes('Por consumo: $ 13.922,23'));
  await emp.check('[data-quien="anterior"] input');
  await emp.click('#cbGuardar');
  t = await esperar(emp, fila, (x) => x.includes('Falta que pague'));
  ok('va entera al que se fue, como boleta impaga: ' + t, t.includes('Falta que pague la boleta de gas') && t.includes('37.474,91') && t.includes('Reclamar'));
  ok('no mueve la caja', (await saldos()) === alInicio);

  await emp.click(`${fila} [data-seguido="Gas"] [data-accion="calcular-boleta"]`);
  await cargar(emp, boletaGas);
  await emp.click('#cbGuardar');
  ok('la misma boleta no se carga dos veces', (await esperar(emp, '#cbAviso', (x) => x.includes('Ya está'))).includes('Ya está cargada'));
  await cancelarYDescartar(emp);
  await emp.click(`${fila} [data-accion="pagar-boleta"]`);
  await emp.click('#boPagarOk');
  t = await esperar(emp, fila, (x) => !x.includes('gas'));
  ok('al pagarla se cierra el gas y sigue la luz: ' + t, !t.includes('gas') && t.includes('Esperando boleta de luz'));

  // ---------- al propietario, en dos partes ----------
  await ir(emp, '#/propiedades/pro01');
  t = await esperar(emp, '#fichaBoletasServicios', (x) => x.includes('Desocupada'));
  ok('la ficha dice que está a cargo del propietario', t.includes('Gas, Luz') || t.includes('Luz'));
  await emp.click('#fichaBoletasServicios [data-accion="calcular-boleta"]');
  await cargar(emp, { cbServicio: 'Luz', cbParte: '1', cbDesde: '20/11/2026', cbHasta: '20/12/2026', cbTotal: '8000' });
  await esperar(emp, '#cbResultado', (x) => x.includes('30 días'));
  await emp.check('[data-quien="anterior"] input');
  await emp.click('#cbGuardar');
  ok('cargársela al que se fue también avisa si ya se pagó como gasto', (await esperar(emp, '#cbAviso', (x) => x.includes('gasto'))).includes('puede ser esta misma boleta'));
  await emp.check('[data-quien="propietario"] input');
  await emp.click('#cbGuardar');
  ok('avisa que ya hay un gasto de luz de ese mes, sin impedirlo', (await esperar(emp, '#cbAviso', (x) => x.includes('gasto'))).includes('Ya hay un gasto de Luz de diciembre 2026 ($ 18.500)'));
  await emp.click('#cbGuardar');
  await emp.waitForSelector('#gaMonto');
  ok('abre Nuevo gasto completado', (await emp.inputValue('#gaMonto')) === '8000' && (await emp.inputValue('#gaTipo')) === 'Luz' && (await emp.inputValue('#gaObs')).includes('(1 de 2)') && (await emp.inputValue('#gaQuien')) === 'propietario');
  await emp.selectOption('#gaCuenta', 'cta3');
  await emp.click('#gaGuardar');
  await cuandoSeVea(saldos, (x) => x !== alInicio);
  await ir(admin, '#/deudores?tab=finalizados');
  ok('con la 1 de 2 sigue esperando la otra', (await esperar(admin, fila, (x) => x.includes('parte 2'))).includes('Esperando la parte 2 de 2 de luz'));
  await ir(admin, '#/gastos');
  await admin.locator('#gastosLista tr:has-text("8.000") [data-accion="anular-gasto"]').click();
  await admin.click('#confirmarBtn');
  await cuandoSeVea(saldos, (x) => x === alInicio);
  await ir(admin, '#/deudores?tab=finalizados');
  ok('al anular el gasto se anula su boleta y vuelve a esperarla', (await esperar(admin, fila, (x) => x.includes('Esperando boleta'))).includes('Esperando boleta de luz') && (await saldos()) === alInicio);

  // ---------- cerrar a mano ----------
  await admin.click(`${fila} [data-accion="cerrar-seguimiento"]`);
  await admin.click('#enCerrar');
  ok('cerrar a mano pide el motivo', (await esperar(admin, '#toast', (x) => x.includes('motivo'))).includes('motivo'));
  await admin.fill('#enMotivo', 'Dio de baja el servicio');
  await admin.click('#enCerrar');
  await cuandoSeVea(() => admin.locator(fila).count(), (n) => n === 0);
  ok('sin nada pendiente sale de la lista', (await admin.locator(fila).count()) === 0);
  await ir(admin, '#/propiedades/pro01?tab=contrato&c=con01');
  t = await esperar(admin, '#fichaEntrega', (x) => x.includes('Dio de baja'));
  ok('la ficha lo cuenta: ' + t, t.includes('Entregó las llaves el 30/11/2026') && t.includes('Gas: 150') && t.includes('Cerrado: boletas pagas') && t.includes('Cerrado: Dio de baja el servicio'));
  await admin.click('[data-accion="reabrir-seguimiento"]');
  ok('y se puede reabrir', (await esperar(admin, '#fichaEntrega', (x) => x.includes('Esperando'))).includes('Esperando boleta de luz'));
  const deSeguimiento = await admin.evaluate(async () => (await (await import('/src/services/datos.js')).leerTodo()).tickets.filter((x) => x.accion.startsWith('seguimiento-')).map((x) => `${x.accion}: ${JSON.parse(x.datos).detalle}`).sort().join(' | '));
  ok('los tickets dicen de qué servicio: ' + deSeguimiento, deSeguimiento === 'seguimiento-cerrar: Luz – Dio de baja el servicio | seguimiento-reabrir: Luz');
  await admin.click('[data-accion="editar-entrega"]');
  await admin.fill('#enFecha', '02/12/2026');
  await admin.click('#enGuardar');
  ok('la fecha se corrige después', (await esperar(admin, '#fichaEntrega', (x) => x.includes('/12/2026'))).includes('2/12/2026'));
  await admin.click('#toastUndo');
  await esperar(admin, '#fichaEntrega', (x) => x.includes('30/11/2026'));

  // ---------- contrato nuevo: vuelven al inquilino y tercer tramo ----------
  await escribir('contratos/con90', { numero: '190', propertyId: 'pro01', ownerId: 'per01', tenantId: 'per13', estado: 'Activo', moneda: 'ARS', alquilerActual: 500000, inicio: '2026-12-10', fin: '2028-12-09', proxAct: '2027-03-01', frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10, honorarios: { tipo: 'porcentaje', valor: 5 }, historial: [], deudaDesde: '2026-12' });
  await ir(emp, '#/servicios');
  ok('con contrato nuevo los servicios vuelven solos al inquilino', !(await esperar(emp, '#serviciosLista', (x) => !x.includes('Lilas'))).includes('Lilas'));
  await ir(emp, '#/propiedades/pro01');
  await emp.click('#fichaBoletasServicios [data-accion="calcular-boleta"]');
  await cargar(emp, { cbServicio: 'Luz', cbDesde: '25/11/2026', cbHasta: '25/12/2026', cbTotal: '30000' });
  t = await esperar(emp, '#cbResultado', (x) => x.includes('30 días'));
  ok('tres tramos: ' + t, t.includes('5 días · $ 5.000') && t.includes('9 días · $ 9.000') && t.includes('16 días · $ 16.000') && (await emp.inputValue('[name="cbQuien"]:checked')) === 'nuevo');
  await emp.click('#cbGuardar');
  ok('al nuevo inquilino también le avisa del gasto', (await esperar(emp, '#cbAviso', (x) => x.includes('gasto'))).includes('puede ser esta misma boleta'));
  await emp.click('#cbGuardar');
  await emp.waitForSelector('#cbWhatsApp');
  ok('ofrece el WhatsApp al nuevo inquilino', await emp.isVisible('#cbWhatsApp'));
  await emp.click('#cbListo');
  await emp.click('#fichaBoletasServicios details summary');
  t = await esperar(emp, '#fichaBoletasServicios details', (x) => x.includes('30.000'));
  ok('queda anotado quién la paga: ' + t, t.includes('Nuevo inquilino, Hugo Falso') && t.includes('la cargó Laura'));
  ok('sin mover caja ni sumar deuda', (await saldos()) === alInicio);
  await ir(emp, '#/deudores?tab=finalizados');
  ok('y cierra el seguimiento del anterior', !(await esperar(emp, '#view', (x) => !x.includes('Las Lilas'))).includes('Las Lilas'));

  // ---------- celular ----------
  await emp.setViewportSize({ width: 375, height: 740 });
  for (const ruta of ['#/deudores?tab=finalizados', '#/propiedades/pro01', '#/propiedades/pro01?tab=contrato&c=con01']) {
    await ir(emp, ruta);
    await quieta(emp);
    const ancho = await emp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(`en el celular no se desplaza de costado (${ruta}): ${ancho}`, ancho <= 1);
  }
  await ir(emp, '#/propiedades/pro01');
  await emp.click('#fichaBoletasServicios [data-accion="calcular-boleta"]');
  await cargar(emp, boletaGas);
  await esperar(emp, '#cbResultado', (x) => x.includes('29 días'));
  const sobra = await emp.evaluate(() => { const m = document.querySelector('.modal-box'); return m.scrollWidth - m.clientWidth; });
  ok(`la calculadora entra en el celular: ${sobra}`, sobra <= 1);
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
