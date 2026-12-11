// Correcciones de la tanda 2 (decisiones de Guillermo del 10/12/2026).
import { describe, expect, test } from 'vitest';
import { pendienteActualizacion } from '../../src/domain/negocio.js';
import { cobrosDeFicha, cobrosDelMes, deshacerUltimoAumento, deudas, periodoDesdeNecesario } from '../../src/domain/consultas.js';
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
    expect(meses(c, [], '2026-12-20')).toEqual(['2026-10:100000', '2026-11:100000', '2026-12:100000']);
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
