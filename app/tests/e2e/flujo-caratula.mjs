// Carátula del contrato: vista previa e impresión en oficio, sin que cambie el A4 de lo demás; nada se corta con datos
// largos; tipo de garantía y servicios a cargo desde Editar contrato; contratos finalizados, empleado y celular.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok, DIRECCION_LARGA } from './semilla.mjs';

// Tamaño de cada hoja del PDF que saldría por la impresora, en puntos (oficio = 612 x 1008; A4 = 595 x 842).
const hojasDelPdf = async (pg) => {
  const pdf = (await pg.pdf({ preferCSSPageSize: true })).toString('latin1');
  return [...pdf.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => `${Math.round(m[1])}x${Math.round(m[2])}`);
};
const app = await arrancar({ puerto: 5242 });
try {
  const largo = 'Maximiliano Sebastián de los Santos Evangelistas';
  await escribir('personas/perL', { nombre: largo, apellido: 'Apellidolarguísimosinespaciosparacortar de la Prueba', roles: ['Inquilino'], telefono: '11 0000-0000 / 11 0000-0001 (dejar mensaje)' });
  for (const n of [1, 2, 3, 4]) await escribir('personas/garL' + n, { nombre: largo, apellido: 'Garante Número ' + n, roles: ['Garante'], telefono: '' });
  const creado = { creadoPor: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', creadoEn: { __ts: '2023-01-01T15:00:00Z' } };
  // finalizado, de 36 meses, con aumentos trimestrales: lo más cargado que puede salir
  const historial = Array.from({ length: 11 }, (_, i) => { const m = 3 + i * 3; return { fecha: `${2023 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`, anterior: 100000 + i * 10000, nuevo: 110000 + i * 10000, indice: 'IPC' }; });
  await escribir('propiedades/proL', { direccion: DIRECCION_LARGA, localidad: 'Villa de los Ejemplos del Oeste', tipo: 'Casa', estado: 'Disponible', ownerId: 'per02', nroLuz: '1234567890123456', nroGas: '9876543210', nroAgua: '555', nroMunicipal: '777/2' });
  await escribir('contratos/finL', {
    numero: '1234/B', propertyId: 'proL', ownerId: 'per02', tenantId: 'perL', tenantId2: 'per16', guarantorId: 'garL1', guarantorIds: ['garL1', 'garL2', 'garL3', 'garL4'],
    garantias: [{ personaId: 'garL1', tipo: 'Escritura', detalle: '' }, { personaId: 'garL2', tipo: 'Otro', detalle: 'Aval de una empresa de nombre muy largo que ocupa más de un renglón de la hoja' }],
    estado: 'Finalizado', finalizadoEl: '2025-12-31', moneda: 'ARS', alquilerActual: 210000, inicio: '2023-01-01', fin: '2025-12-31', proxAct: '2026-01-01', frecuencia: 3, tipoAumento: 'IPC', diaVencimiento: 10,
    honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: true, monto: 185000 }, serviciosMes: 0, serviciosACargo: 'Luz, gas, agua, tasas municipales, internet, cable y el mantenimiento del ascensor y de los espacios comunes', historial, ...creado,
  });

  const admin = await app.nueva('admin');
  const emp = await app.nueva('empleado');
  const abrir = async (pg, ruta) => { await ir(pg, ruta); await pg.click('#view [data-accion="ver-caratula"]'); await pg.waitForSelector('#caratulaVista'); return (await pg.locator('#caratulaVista').innerText()).replace(/\s+/g, ' '); };
  const imprimir = async (pg) => { await pg.click('#imprimirCaratula'); return hojasDelPdf(pg); };

  // ---------- contrato finalizado con todo largo ----------
  for (const [quien, pg] of [['administrador', admin], ['empleado', emp]]) {
    const t = await abrir(pg, '#/propiedades/proL?tab=contrato&c=finL');
    ok(`${quien}: la vista previa dice todo`, ['1234/B', 'ALQUILER', DIRECCION_LARGA, '1/1/2023 al 31/12/2025', 'INQUILINOS', 'Escritura', 'Aval de una empresa', 'Duración: 36 meses', 'AUMENTO C/3 MESES POR IPC', '1-3: $ 100.000', '34-36: $ 210.000', 'APARTE:', 'mantenimiento del ascensor', 'Expensas $ 185.000', 'Luz N°: 1234567890123456', 'Municipal N°: 777/2', 'Locador: Maximiliano Sebastián', 'ALQUILER + SERVICIOS', 'RECIBIDO', 'FIRMA'].every((x) => t.includes(x)));
    ok(`${quien}: no dice undefined`, !/undefined|null|NaN/.test(t));
    const hojas = await imprimir(pg);
    ok(`${quien}: tapa y dos hojas de meses, en oficio: ${hojas}`, hojas.join() === '612x1008,612x1008,612x1008');
    ok(`${quien}: los 36 meses, con el encabezado repetido`, (await pg.locator('#printArea .car-tabla tbody tr').count()) === 36 && (await pg.locator('#printArea .car-tabla thead').count()) === 2 && (await pg.locator('#printArea .car-cabeza').count()) === 2);
  }
  // nada se encima ni se corta: ningún elemento con texto sale de su caja ni pisa al siguiente
  await admin.emulateMedia({ media: 'print' });
  await admin.setViewportSize({ width: 740, height: 1268 });
  const mal = await admin.evaluate(() => {
    const res = [];
    for (const e of document.querySelectorAll('#printArea .car-hoja *')) {
      const hoja = e.closest('.car-hoja').getBoundingClientRect(); const r = e.getBoundingClientRect();
      if (r.right > hoja.right + 1 || r.left < hoja.left - 1 || r.bottom > hoja.bottom + 1 || e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline') res.push(e.className || e.tagName);
      const sig = e.nextElementSibling?.getBoundingClientRect();
      if (sig && getComputedStyle(e).display === 'block' && sig.top < r.bottom - 1 && sig.left < r.right - 1 && r.left < sig.right - 1) res.push('encima: ' + (e.className || e.tagName));
    }
    return res;
  });
  ok('nada se encima ni se sale de la hoja: ' + mal, !mal.length);
  await admin.emulateMedia({ media: null });
  await admin.setViewportSize({ width: 1366, height: 768 });
  await cerrarVentana(admin);
  await cerrarVentana(emp);

  // ---------- lo demás sigue en A4 ----------
  await ir(admin, '#/cobranzas');
  await admin.locator('#view tr:has-text("Avenida del Ejemplo") [data-accion="ver-recibo"]').click();
  await admin.click('#imprimirRecibo');
  const recibo = await hojasDelPdf(admin);
  ok('después de la carátula, el recibo vuelve a salir en A4: ' + recibo, recibo.length === 1 && /^59[45]x84[12]$/.test(recibo[0]));
  await cerrarVentana(admin);

  // ---------- Editar contrato: garantía y servicios a cargo (el empleado también) ----------
  await ir(emp, '#/propiedades/pro02?tab=contrato');
  await emp.click('[data-accion="editar-contrato"]');
  await emp.fill('#ctServCargo', 'Luz y gas');
  await emp.selectOption('#ctGarantiaTipo', 'Recibo de sueldo');
  await emp.click('#ctAgregarGarante');
  ok('agregar otro garante no pierde el tipo del primero', (await emp.inputValue('#ctGarantiaTipo')) === 'Recibo de sueldo');
  await emp.fill('#ctGaranteExtra0Buscar', 'Garante Número 1');
  await emp.keyboard.press('Enter');
  await emp.selectOption('#ctGarantiaExtra0Tipo', 'Otro');
  await emp.fill('#ctGarantiaExtra0Detalle', 'Aval del hermano');
  await emp.click('#ctGuardar');
  const ficha = await cuandoSeVea(async () => (await admin.evaluate(async () => { const { datos } = await import('/src/services/datos.js'); const c = datos().contratos.find((x) => x.id === 'con02'); return JSON.stringify([c.serviciosACargo, c.garantias]); })), (x) => x.includes('Aval'));
  ok('quedó guardado: ' + ficha, ficha === JSON.stringify(['Luz y gas', [{ personaId: 'per21', tipo: 'Recibo de sueldo', detalle: '' }, { personaId: 'garL1', tipo: 'Otro', detalle: 'Aval del hermano' }]]));
  const t2 = await abrir(admin, '#/propiedades/pro02?tab=contrato');
  ok('y sale en la carátula', ['Garantía: Recibo de sueldo', 'Garantía: Aval del hermano', 'Luz y gas'].every((x) => t2.includes(x)));
  await cerrarVentana(admin);

  // un contrato con lo mínimo: renglones para completar, sin "undefined"
  const t3 = await abrir(admin, '#/propiedades/pro03?tab=contrato');
  ok('con datos faltantes deja renglones', !/undefined|null|NaN/.test(t3) && (await admin.locator('#caratulaVista .car-linea').count()) > 3);
  await cerrarVentana(admin);

  // ---------- celular ----------
  await emp.setViewportSize({ width: 375, height: 740 });
  await abrir(emp, '#/propiedades/proL?tab=contrato&c=finL');
  const ancho = await emp.evaluate(() => { const v = document.querySelector('#caratulaVista'); const b = document.querySelector('.modal-box'); return [v.scrollWidth - v.clientWidth, b.scrollWidth - b.clientWidth]; });
  ok('en el celular no se desplaza de costado: ' + ancho, ancho.every((x) => x <= 1));
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
