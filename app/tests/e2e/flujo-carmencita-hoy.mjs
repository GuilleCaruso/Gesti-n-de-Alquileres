// Carmencita → Hoy el domingo del arranque (13/12/2026): se pone al día con lo pendiente y anuncia lo del lunes.
// Corre contra los emuladores (auth + firestore): npm run test:e2e
import { arrancar, cuandoSeVea, escribir, ir, ok } from './semilla.mjs';
import { armarFlujo, FLUJOS_V1 } from '../../src/domain/caru-flujos.js';

// 22:33 de Argentina: en UTC ya es lunes 14
const DOMINGO = new Date('2026-12-13T22:33:00-03:00');

const app = await arrancar({ puerto: 5236 });
try {
  await escribir('config/grupos', { grupos: { administracion: { nombre: 'Administración', miembros: ['empleadaRed1'] } } });
  for (const f of FLUJOS_V1) await escribir(`caruFlujos/${f.id}`, armarFlujo(f));
  // uno del grupo para el martes, para ver qué se anuncia en "Mías" de cada uno
  await escribir('caruFlujos/martes', armarFlujo({ id: 'martes', nombre: 'Tarea del martes', arranque: 'recurrente', recurrencia: { frecuencia: 'semanal', dia: 2 },
    responsablePorDefecto: { tipo: 'grupo', valor: 'administracion' },
    pasos: [{ id: 'a', tipo: 'tilde', titulo: 'Martes', pregunta: '¿Hiciste lo del martes?', plazo: { dias: 0, desde: 'pasoAnterior' }, luego: { accion: 'terminar', resultado: 'Hecho' } }] }));
  // vence en 40 días; el N° 107 de la semilla está vencido sin renovar
  await escribir('contratos/con09', { numero: '109', propertyId: 'pro09', ownerId: 'per01', tenantId: 'per11', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000,
    inicio: '2024-02-01', fin: '2027-01-22', proxAct: '2027-03-01', frecuencia: 3, tipoAumento: 'ICL', diaVencimiento: 10 });
  // la corrida de hoy ya está anotada: igual tiene que ponerse al día
  await escribir('config/caru', { fechaArranque: '2026-12-13', ultimaCorrida: '2026-12-13' });

  const admin = await app.nueva('admin', DOMINGO);
  const base = () => admin.evaluate(async () => (await (await import('/src/services/datos.js')).leerTodo()).caruCasos.map((c) => c.id).sort().join());
  const ESPERADOS = 'rec_deudores_2026-12,rec_martes_2026-W50,renov_con09_2027-01-22';
  const creados = await cuandoSeVea(base, (x) => x === ESPERADOS);
  ok('crea deudores de diciembre, la del martes 8 y la renovación a 40 días; ni los avisos del 7 (mañana nacen los del 14), ni aumentos, ni ARCA, ni el vencido: ' + creados, creados === ESPERADOS);

  await ir(admin, '#/carmencita');
  // lo del lunes 14 cae en la semana siguiente del calendario
  const semanaQueViene = async (pg) => { await pg.click('[aria-label="Semana siguiente"]'); await pg.waitForSelector('.car-dia[data-dia="2026-12-14"]'); };
  await admin.waitForSelector('#carDeHoy[data-dia="2026-12-13"]');
  await semanaQueViene(admin);
  await admin.waitForSelector('.car-anticipada');
  const sinAtrasadas = async () => (await admin.locator('#carAtrasadas .car-carta').count()) === 0 && (await admin.locator('#view .badge-danger:has-text("Atrasada")').count()) === 0;
  ok('a las 22:33 del domingo nada de lo que vence el lunes figura atrasado', await sinAtrasadas());
  const anunciada = admin.locator('.car-anticipada:has-text("Mejorar avisos publicados – 14/12/2026")');
  ok('anuncia los avisos del lunes', (await anunciada.innerText()).includes('Se crea el lunes 14/12'));
  ok('sin botones (ni Tomar)', (await admin.locator('.car-anticipada button').count()) === 0);
  ok('en "Mías" no está la del grupo que no integra', (await admin.locator('.car-anticipada:has-text("Tarea del martes")').count()) === 0);
  ok('y no dice que no hay nada', (await admin.locator('#view .empty-state-title').count()) === 0);

  await admin.selectOption('#carVer', 'todas');
  await admin.waitForSelector('.car-anticipada:has-text("Tarea del martes")');
  const delLunes = '.car-dia[data-dia="2026-12-14"] .car-carta:not(.car-anticipada)';
  ok('en "Todas", deudores y la renovación están en el calendario, el lunes 14', await sinAtrasadas()
    && (await admin.locator(`${delLunes}[data-flujo="deudores"], ${delLunes}[data-flujo="renovacion"]`).count()) === 2);

  await admin.click('#caruBtn');
  await admin.waitForSelector('#caruPanel.show .car-anticipada:has-text("Se crea el lunes 14/12")');
  ok('el panel también la anuncia', true);
  await admin.click('#caruCerrar');
  // cerrar el panel saca su paso del historial: recargar en ese instante cancelaría la recarga
  await admin.waitForFunction(() => !history.state?.capa);

  await admin.reload();
  await admin.waitForSelector('.page-title');
  await admin.waitForTimeout(1500);
  ok('abrir de nuevo no duplica', (await base()) === ESPERADOS);

  const emp = await app.nueva('empleado', DOMINGO);
  await ir(emp, '#/carmencita');
  await emp.waitForSelector('#carDeHoy');
  await semanaQueViene(emp);
  await emp.waitForSelector('.car-anticipada:has-text("Tarea del martes")');
  ok('la empleada ve anunciada la de su grupo y no la del administrador', (await emp.locator('.car-anticipada').count()) === 1
    && (await emp.locator('.car-anticipada:has-text("Se crea el martes 15/12")').count()) === 1
    && (await emp.locator('.car-anticipada [data-accion="car-tomar"]').count()) === 0);

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
