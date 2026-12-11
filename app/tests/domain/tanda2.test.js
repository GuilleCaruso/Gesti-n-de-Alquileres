// Correcciones de la tanda 2 (decisiones de Guillermo del 10/12/2026).
import { describe, expect, test } from 'vitest';
import { computeNuevo, conPorcentaje, etiquetaAumento, motivoManual, pendienteActualizacion } from '../../src/domain/negocio.js';
import { cobroDelMes, cobrosDeFicha, cobrosDelMes, deshacerUltimoAumento, deudas, diasProporcionales, periodoDesdeNecesario, tramoProporcional } from '../../src/domain/consultas.js';
import { adivinarMapeo, armarActualizacion, armarImportacion, CAMPOS_ACT, normalizarTipoAumento, parseCSV, planillaContratos } from '../../src/domain/importar.js';
import { hojasCopia } from '../../src/domain/copia.js';

const HOY = '2026-12-10';

describe('punto 2: "Sin aumento"', () => {
  const sin = { id: 'u', numero: '7', estado: 'Activo', inicio: '2025-09-01', fin: '2027-08-31', moneda: 'USD', alquilerActual: 500, tipoAumento: 'SinAumento', frecuencia: 3, proxAct: '', diaVencimiento: 10 };
  const icl = { ...sin, id: 'i', numero: '8', tipoAumento: 'ICL', proxAct: '2027-01-01', revisarAumento: true };

  test('nunca figura pendiente', () => {
    expect(pendienteActualizacion(sin, HOY)).toBe(false);
    expect(pendienteActualizacion({ ...sin, proxAct: '2026-01-01' }, HOY)).toBe(false);
  });
  test('los otros tipos sin fecha cargada siguen avisando, como antes', () => {
    expect(pendienteActualizacion({ ...icl, proxAct: '' }, HOY)).toBe(true);
  });
  test('deshacer un aumento viejo devuelve el monto sin volver a poner fecha', () => {
    const c = { ...sin, historial: [{ fecha: '2026-06-01', anterior: 450, nuevo: 500 }] };
    expect(deshacerUltimoAumento(c)).toEqual({ alquilerActual: 450, proxAct: '', historial: [] });
  });
  test.each(['Sin aumento', 'SIN AJUSTE', 'no aumenta'])('la planilla acepta "%s"', (t) => {
    expect(normalizarTipoAumento(t)).toEqual({ tipoAumento: 'SinAumento' });
  });
  test('los otros textos se leen como antes', () => {
    expect(['ICL', '8%', 'Personalizado'].map((t) => normalizarTipoAumento(t).tipoAumento)).toEqual(['ICL', 'Fijo', 'Personalizado']);
  });

  const mapeo = adivinarMapeo(['N° carpeta', 'Última actualización', 'Tipo de aumento'], CAMPOS_ACT);
  const actualizar = (filas, contratos, sinFecha = 'inicio') => armarActualizacion({ filas, mapeo, contratos, hoy: HOY, sinFecha });

  test('pasar a "Sin aumento" saca la próxima actualización, aunque la fila traiga una fecha', () => {
    const r = actualizar([['8', '01/09/2026', 'Sin aumento']], [icl]);
    expect(r.cambios[0].nuevo).toEqual({ tipoAumento: 'SinAumento', proxAct: '', revisarAumento: false });
    expect(r.cambios[0].antes).toEqual({ tipoAumento: 'ICL', proxAct: '2027-01-01', revisarAumento: true });
    expect(r.avisos).toHaveLength(1);
  });
  test('uno que ya es "Sin aumento" no recibe fecha por subir la planilla', () => {
    expect(actualizar([['7', '', '']], [sin]).cambios).toEqual([]);
  });
  test('salir de "Sin aumento" calcula la próxima actualización', () => {
    const r = actualizar([['7', '', 'ICL']], [sin], 'no');
    expect(r.cambios[0].nuevo).toEqual({ tipoAumento: 'ICL', proxAct: '2027-03-01' });
  });
  test('un contrato nuevo "Sin aumento" entra sin fecha y sin "Revisar aumento"', () => {
    const r = armarImportacion({
      filas: [['9', 'Calle 1', 'Ana Paz', 'Juan Gil', '01/09/2025', '31/08/2027', 'US$ 500', 'Sin aumento']],
      mapeo: { numero: 0, direccion: 1, propNombre: 2, inqNombre: 3, inicio: 4, fin: 5, alquiler: 6, tipoAumento: 7 },
      formatoNombre: 'nombre-apellido', existentes: { personas: [], propiedades: [], contratos: [] }, generarId: (c) => c, hoy: HOY,
    });
    expect(r.contratos[0].data).toMatchObject({ tipoAumento: 'SinAumento', proxAct: '', revisarAumento: false });
  });
  test('la planilla y la exportación dicen "Sin aumento", y subirla sin tocar no cambia nada', () => {
    const csv = planillaContratos([sin], [], []);
    expect(csv).toContain(';Sin aumento;');
    const { encabezados, filas } = parseCSV(csv);
    expect(armarActualizacion({ filas, mapeo: adivinarMapeo(encabezados, CAMPOS_ACT), contratos: [sin], hoy: HOY, sinFecha: 'inicio' }).cambios).toEqual([]);
    expect(hojasCopia({ personas: [], propiedades: [], contratos: [sin], pagos: [] })[0].data[1]).toContain('Sin aumento');
  });
});

describe('punto 3: deudas de contratos finalizados', () => {
  const base = { id: 'f', numero: '9', estado: 'Finalizado', inicio: '2025-09-01', fin: '2027-08-31', finalizadoEl: '2026-12-05', deudaDesde: '2026-10', moneda: 'ARS', alquilerActual: 100000, diaVencimiento: 10 };
  const pago = (periodo, estado, pagado) => ({ id: `f_${periodo}`, contractId: 'f', periodo, importe: 100000, estado, pagado, moneda: 'ARS', vencimiento: `${periodo}-10` });
  const meses = (c, pagos = [], hoy = HOY) => deudas([c], pagos, hoy).flatMap((x) => x.items.map((i) => `${i.periodo}:${i.saldo}`));

  test('salida anticipada: debe lo vencido al día en que se finalizó, y no más', () => {
    expect(meses(base)).toEqual(['2026-10:100000', '2026-11:100000']);
    expect(meses(base, [], '2027-03-20')).toEqual(['2026-10:100000', '2026-11:100000']);
  });
  test('un mes que vence el mismo día en que se finaliza todavía no se debe', () => {
    expect(meses({ ...base, finalizadoEl: '2026-12-10' }, [], '2026-12-20')).toEqual(['2026-10:100000', '2026-11:100000']);
  });
  test('lo cobrado no se debe; lo parcial se debe siempre', () => {
    expect(meses(base, [pago('2026-10', 'Pagado', 100000), pago('2026-11', 'Parcial', 30000), pago('2026-12', 'Parcial', 90000)])).toEqual(['2026-11:70000', '2026-12:10000']);
  });
  test('si el contrato terminó solo, se debe hasta el mes de fin', () => {
    const c = { ...base, fin: '2026-12-05', finalizadoEl: '2026-12-06' };
    expect(meses(c, [], '2026-12-08')).toEqual(['2026-10:100000', '2026-11:100000']);
    expect(meses(c, [], '2026-12-20')).toEqual(['2026-10:100000', '2026-11:100000', '2026-12:16100']); // diciembre, 5 de 31 días
  });
  test('vencido sin renovar: debe los meses vencidos al finalizarlo', () => {
    expect(meses({ ...base, fin: '2026-10-31' })).toEqual(['2026-10:100000', '2026-11:100000']);
  });
  test('un finalizado sin fecha de finalización (importado vencido) no genera deuda', () => {
    const c = { ...base, fin: '2026-11-30', finalizadoEl: undefined };
    expect(meses(c)).toEqual([]);
    expect(cobrosDelMes([c], [], '2026-11', HOY)).toEqual([]);
  });
  test('en Cobranzas aparece en su mes, para cobrarlo por el camino de siempre', () => {
    expect(cobrosDelMes([base], [], '2026-11', HOY).map((p) => [p.id, p.importe, p.nuevo])).toEqual([['f_2026-11', 100000, true]]);
    expect(cobrosDelMes([base], [], '2026-12', HOY)).toEqual([]);
    expect(cobrosDelMes([base], [], '2026-09', HOY)).toEqual([]);
  });
  test('terminado solo, el mes de fin aparece en Cobranzas aunque todavía no venza', () => {
    const c = { ...base, fin: '2026-12-05', finalizadoEl: '2026-12-06' };
    expect(cobrosDelMes([c], [], '2026-12', '2026-12-08').map((p) => p.id)).toEqual(['f_2026-12']);
    expect(cobrosDelMes([c], [], '2027-01', '2026-12-08')).toEqual([]);
  });
  test('un mes ya registrado no se repite', () => {
    expect(cobrosDelMes([base], [pago('2026-11', 'Pagado', 100000)], '2026-11', HOY)).toHaveLength(1);
    expect(cobrosDeFicha(base, [pago('2026-11', 'Pagado', 100000)], HOY).map((p) => p.periodo)).toEqual(['2026-11', '2026-10']);
  });
  test('para los recibos del mes se pueden dejar afuera', () => {
    expect(cobrosDelMes([base], [], '2026-11', HOY, undefined, { deudaFinalizados: false })).toEqual([]);
    expect(cobrosDelMes([base], [pago('2026-11', 'Parcial', 1)], '2026-11', HOY, undefined, { deudaFinalizados: false })).toHaveLength(1);
  });
  test('la lectura de cobros llega hasta su mes más viejo, solo si puede deber algo', () => {
    expect(periodoDesdeNecesario([{ ...base, deudaDesde: '2025-09' }], '2025-12', HOY)).toBe('2025-09');
    expect(periodoDesdeNecesario([{ ...base, deudaDesde: '2025-09', finalizadoEl: '2025-09-05' }], '2025-12', HOY)).toBe('2025-12');
    expect(periodoDesdeNecesario([{ ...base, deudaDesde: '2025-09', finalizadoEl: undefined }], '2025-12', HOY)).toBe('2025-12');
  });
});

describe('punto 4: aumentos que se actualizan a mano', () => {
  const indices = { ICL: 7.5, IPC: 0 };
  const c = { tipoAumento: 'ICL', frecuencia: 3, moneda: 'ARS', alquilerActual: 100000 };

  test('se calcula solo: cada 3 meses con el índice cargado', () => {
    expect(motivoManual(c, indices)).toBe('');
    expect(motivoManual({ ...c, tipoAumento: 'Fijo', pctFijo: 8 }, indices)).toBe('');
    expect(motivoManual({ ...c, frecuencia: undefined }, indices)).toBe('');
  });
  test.each([
    [{ frecuencia: 6 }, 'Aumenta cada 6 meses'],
    [{ frecuencia: 12, tipoAumento: 'Fijo', pctFijo: 20 }, 'Aumenta cada 12 meses'],
    [{ frecuencia: 4, tipoAumento: 'IPC' }, 'Aumenta cada 4 meses'],
    [{ tipoAumento: 'IPC' }, 'Falta el IPC del mes'],
    [{ tipoAumento: 'Personalizado', frecuencia: 6 }, 'Personalizado: acuerdo entre partes'],
  ])('a mano %o: %s', (cambio, motivo) => {
    expect(motivoManual({ ...c, ...cambio }, indices)).toBe(motivo);
  });
  test('el porcentaje escrito a mano se redondea como los aumentos', () => {
    expect(conPorcentaje(c, 12.4)).toBe(112000);
    expect(conPorcentaje({ ...c, moneda: 'USD', alquilerActual: 530 }, 10)).toBe(580);
  });
  test('historial de un trimestral: igual que antes', () => {
    expect(etiquetaAumento(c, indices, computeNuevo(c, indices))).toBe('ICL 7.5%');
    expect(etiquetaAumento(c, indices, 120000)).toBe('Ajuste manual');
    expect(etiquetaAumento({ ...c, tipoAumento: 'Fijo', pctFijo: 8 }, indices, 108000)).toBe('Porcentaje fijo 8%');
  });
  test('historial de uno a mano: dice el porcentaje que se cargó', () => {
    const seis = { ...c, frecuencia: 6 };
    expect(etiquetaAumento(seis, indices, 112000, 12)).toBe('ICL 12%');
    expect(etiquetaAumento(seis, indices, 115000, 12)).toBe('Ajuste manual');
    expect(etiquetaAumento({ ...seis, tipoAumento: 'Fijo', pctFijo: 5 }, indices, 105000, 5)).toBe('Porcentaje fijo 5%');
    expect(etiquetaAumento({ ...c, tipoAumento: 'Personalizado' }, indices, 112000, 12)).toBe('Acuerdo entre partes');
    // sin porcentaje escrito, el índice del mes (trimestral) no se le atribuye
    expect(etiquetaAumento(seis, indices, computeNuevo(seis, indices))).toBe('Ajuste manual');
  });
});

describe('punto 5: mes proporcional', () => {
  const c = { id: 'p', numero: '5', estado: 'Activo', inicio: '2026-12-17', fin: '2028-12-16', moneda: 'ARS', alquilerActual: 310000, diaVencimiento: 10, expensas: { aplica: true, monto: 20000 }, serviciosMes: 5000 };
  const importe = (contrato, periodo) => cobroDelMes(contrato, periodo, []).importe;

  test('empieza a mitad de mes: se cobran los días desde el inicio', () => {
    expect(diasProporcionales(c, '2026-12')).toEqual({ desde: 17, hasta: 31, dias: 15, total: 31 });
    expect(importe(c, '2026-12')).toBe(150000);
    expect(importe(c, '2027-01')).toBe(310000);
  });
  test('termina a mitad de mes: se cobran los días hasta el fin', () => {
    expect(diasProporcionales(c, '2028-12')).toEqual({ desde: 1, hasta: 16, dias: 16, total: 31 });
    expect(importe(c, '2028-12')).toBe(160000);
  });
  test('empieza y termina en el mismo mes', () => {
    expect(diasProporcionales({ ...c, inicio: '2027-01-11', fin: '2027-01-20' }, '2027-01')).toEqual({ desde: 11, hasta: 20, dias: 10, total: 31 });
  });
  test('empezar el 1 y terminar el último día es el mes entero', () => {
    const entero = { ...c, inicio: '2027-01-01', fin: '2027-02-28' };
    expect([diasProporcionales(entero, '2027-01'), diasProporcionales(entero, '2027-02')]).toEqual([null, null]);
    expect(importe(entero, '2027-02')).toBe(310000);
  });
  test('febrero cuenta sus 28 días', () => {
    expect(diasProporcionales({ ...c, inicio: '2027-02-15' }, '2027-02')).toEqual({ desde: 15, hasta: 28, dias: 14, total: 28 });
    expect(importe({ ...c, inicio: '2027-02-15' }, '2027-02')).toBe(155000);
  });
  test('antes de diciembre de 2026 no se prorratea', () => {
    const viejo = { ...c, inicio: '2026-11-17', fin: '2026-11-30' };
    expect(diasProporcionales(viejo, '2026-11')).toBe(null);
    expect(importe(viejo, '2026-11')).toBe(310000);
  });
  test('redondea a $100 y a US$ 1', () => {
    expect(importe({ ...c, alquilerActual: 100000 }, '2026-12')).toBe(48400);
    expect(importe({ ...c, moneda: 'USD', alquilerActual: 500 }, '2026-12')).toBe(242);
  });
  test('las expensas y los servicios van enteros', () => {
    const p = cobroDelMes(c, '2026-12', []);
    expect([p.expensas, p.servicios]).toEqual([20000, 5000]);
  });
  test('un mes ya registrado conserva su importe', () => {
    const pago = { id: 'p_2026-12', contractId: 'p', periodo: '2026-12', importe: 310000 };
    expect(cobroDelMes(c, '2026-12', [pago]).importe).toBe(310000);
  });
  test('vencido sin renovar: el mes de fin es proporcional y los siguientes enteros', () => {
    const v = { ...c, inicio: '2025-01-01', fin: '2026-12-15' };
    const meses = (per) => cobrosDelMes([v], [], per, '2027-02-20').map((p) => p.importe);
    expect([meses('2026-12'), meses('2027-01')]).toEqual([[150000], [310000]]);
  });
  test('parte del alquiler de ese mes, no del actual', () => {
    const conAumento = { ...c, alquilerActual: 620000, historial: [{ fecha: '2027-03-01', anterior: 310000, nuevo: 620000 }] };
    expect(importe(conAumento, '2026-12')).toBe(150000);
  });
  test('un finalizado que terminó solo debe proporcional el mes de fin', () => {
    const f = { ...c, estado: 'Finalizado', inicio: '2025-01-01', fin: '2026-12-15', finalizadoEl: '2026-12-16', deudaDesde: '2026-12' };
    expect(deudas([f], [], '2026-12-20').map((x) => x.saldo)).toEqual([175000]);
  });
  test('el recibo muestra los días solo si se cobró el proporcional', () => {
    expect(tramoProporcional(c, { periodo: '2026-12', importe: 150000 })).toEqual({ desde: 17, hasta: 31, dias: 15, total: 31 });
    expect(tramoProporcional(c, { periodo: '2026-12', importe: 310000 })).toBe(null);
    expect(tramoProporcional(c, { periodo: '2027-01', importe: 310000 })).toBe(null);
  });
});
