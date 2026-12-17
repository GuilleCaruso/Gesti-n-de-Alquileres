import { describe, expect, test } from 'vitest';
import {
  alquilerSuperpuesto, armarBoleta, armarCierreDeuda, avisosCierreDeuda,
  boletasDeContrato, boletasDuplicadas, CONCEPTOS_BOLETA,
  esFinalizado, estadoBoleta, etiquetaPeriodoBoleta, huellaCierreDeuda,
  mensajeReclamoFinalizado, resumenFinalizados, separarDeudores, totalesBoletas,
  validarAnulacionBoleta, validarPagoBoleta,
} from '../../src/domain/boletas-finalizados.js';
import { cobrosDelMes, deudas, periodoCerrado } from '../../src/domain/consultas.js';
import { cantidadPorCobrar, resumenCobros } from '../../src/domain/cobranzas.js';
import { hojasCopia } from '../../src/domain/copia.js';

const FIN = { id: 'cf1', numero: '101', estado: 'Finalizado', moneda: 'ARS', finalizadoEl: '2026-10-15' };
const FIN2 = { id: 'cf2', numero: '102', estado: 'Finalizado', moneda: 'USD', finalizadoEl: '2026-11-20' };
const ACTIVO = { id: 'ca1', numero: '201', estado: 'Activo', moneda: 'ARS', fin: '2027-06-30' };
const VENCIDO_ACTIVO = { id: 'ca2', numero: '202', estado: 'Activo', moneda: 'ARS', fin: '2026-08-31' };

const boleta = (extra = {}) => ({
  id: 'b1', contractId: 'cf1', concepto: 'Luz', periodoDesde: '2026-10', periodoHasta: null,
  monto: 18500, moneda: 'ARS', detalle: '', ...extra,
});

describe('validación y armado de boletas', () => {
  test('acepta conceptos válidos y normaliza periodoHasta igual a periodoDesde', () => {
    expect(CONCEPTOS_BOLETA).toEqual(['Alquiler', 'Luz', 'Gas', 'Agua', 'Municipal', 'Expensas', 'Daños', 'Otro']);
    const b = armarBoleta({ contrato: FIN, concepto: 'Luz', periodoDesde: '2026-10', periodoHasta: '2026-10', monto: 12345.5, moneda: 'ARS', detalle: ' medidor 4 ' });
    expect(b).toEqual({ contractId: 'cf1', concepto: 'Luz', periodoDesde: '2026-10', periodoHasta: null, monto: 12345.5, moneda: 'ARS', detalle: 'medidor 4' });
    const alq = armarBoleta({ contrato: FIN, concepto: 'Alquiler', periodoDesde: '2026-08', monto: 90000, moneda: 'ARS', detalle: 'saldo viejo' });
    expect(alq.concepto).toBe('Alquiler');
  });

  test('acepta rango de períodos y etiqueta correctamente', () => {
    const b = armarBoleta({ contrato: FIN, concepto: 'Gas', periodoDesde: '2026-09', periodoHasta: '2026-10', monto: 20000, moneda: 'ARS', detalle: '' });
    expect(b.periodoHasta).toBe('2026-10');
    expect(etiquetaPeriodoBoleta(b)).toBe('Septiembre 2026 a Octubre 2026');
    expect(etiquetaPeriodoBoleta({ periodoDesde: '2026-10', periodoHasta: null })).toBe('Octubre 2026');
  });

  test('rechaza contrato activo, Otro sin detalle, período invertido o monto inválido', () => {
    expect(() => armarBoleta({ contrato: ACTIVO, concepto: 'Luz', periodoDesde: '2026-10', monto: 100, moneda: 'ARS' })).toThrow(/finalizado/i);
    expect(() => armarBoleta({ contrato: FIN, concepto: 'Otro', periodoDesde: '2026-10', monto: 100, moneda: 'ARS', detalle: '   ' })).toThrow(/detalle/i);
    expect(() => armarBoleta({ contrato: FIN, concepto: 'Luz', periodoDesde: '2026-11', periodoHasta: '2026-10', monto: 100, moneda: 'ARS' })).toThrow(/anterior/i);
    expect(() => armarBoleta({ contrato: FIN, concepto: 'Luz', periodoDesde: '2026-10', monto: 0, moneda: 'ARS' })).toThrow(/mayor a cero/i);
    expect(() => armarBoleta({ contrato: FIN, concepto: 'Luz', periodoDesde: '2026-10', monto: 0.001, moneda: 'ARS' })).toThrow(/mayor a cero/i);
    expect(() => armarBoleta({ contrato: FIN, concepto: 'Luz', periodoDesde: '2026-10', monto: 100, moneda: 'EUR' })).toThrow(/moneda/i);
    expect(() => armarBoleta({ contrato: FIN, concepto: 'Internet', periodoDesde: '2026-10', monto: 100, moneda: 'ARS' })).toThrow(/concepto/i);
  });

  test('detecta duplicadas solo entre pendientes del mismo contrato, concepto y período', () => {
    const lista = [
      boleta({ id: 'b1' }),
      boleta({ id: 'b2', pagada: { fecha: '2026-11-01', nota: '' } }),
      boleta({ id: 'b3', anulada: { motivo: 'error' } }),
      boleta({ id: 'b4', periodoDesde: '2026-11' }),
    ];
    expect(boletasDuplicadas(lista, { contractId: 'cf1', concepto: 'Luz', periodoDesde: '2026-10', periodoHasta: null }).map((x) => x.id)).toEqual(['b1']);
    expect(boletasDuplicadas(lista, { contractId: 'cf1', concepto: 'Gas', periodoDesde: '2026-10', periodoHasta: null })).toEqual([]);
  });

  test('valida pago (no futuro) y motivo de anulación', () => {
    const ahora = new Date('2026-12-16T15:00:00Z');
    expect(validarPagoBoleta({ fecha: '2026-12-16', nota: ' comprobante WA ', ahora })).toEqual({ fecha: '2026-12-16', nota: 'comprobante WA' });
    expect(() => validarPagoBoleta({ fecha: '2026-12-17', nota: '', ahora })).toThrow(/posterior a hoy/i);
    expect(() => validarPagoBoleta({ fecha: 'mal', nota: '', ahora })).toThrow(/fecha/i);
    expect(validarAnulacionBoleta(' cargada dos veces ')).toBe('cargada dos veces');
    expect(() => validarAnulacionBoleta('   ')).toThrow(/motivo/i);
  });
});

describe('separación en pestañas y totales por moneda', () => {
  const deudaDe = (contrato, meses, saldo, moneda = contrato.moneda) => ({
    contrato, moneda, saldo,
    items: meses.map((periodo) => ({ periodo, saldo: saldo / meses.length, parcial: false })),
  });

  test('separa vigentes (incluidos vencidos sin finalizar) y ya se fueron (alquiler, boletas o ambos)', () => {
    expect(esFinalizado(VENCIDO_ACTIVO)).toBe(false);
    expect(esFinalizado(FIN)).toBe(true);
    const deudasAlquiler = [
      deudaDe(ACTIVO, ['2026-11'], 100000),
      deudaDe(VENCIDO_ACTIVO, ['2026-11', '2026-12'], 200000),
      deudaDe(FIN, ['2026-10'], 150000),
    ];
    const boletas = [
      boleta({ id: 'b1', contractId: 'cf1', monto: 20000 }), // cf1 tiene alquiler y boleta
      boleta({ id: 'b2', contractId: 'cf2', concepto: 'Gas', monto: 50, moneda: 'USD' }), // cf2 solo boleta
      boleta({ id: 'b3', contractId: 'cf3', pagada: { fecha: '2026-11-01', nota: '' } }), // pagada: no entra
      boleta({ id: 'b4', contractId: 'cf4', anulada: { motivo: 'error' } }), // anulada: no entra
    ];
    const cf3 = { id: 'cf3', numero: '103', estado: 'Finalizado', moneda: 'ARS' };
    const cf4 = { id: 'cf4', numero: '104', estado: 'Finalizado', moneda: 'ARS' };
    const { vigentes, finalizados } = separarDeudores({ deudasAlquiler, contratos: [ACTIVO, VENCIDO_ACTIVO, FIN, FIN2, cf3, cf4], boletas });

    expect(vigentes.map((x) => x.contrato.id)).toEqual(['ca1', 'ca2']);
    expect(finalizados.map((x) => x.contrato.id)).toEqual(['cf1', 'cf2']);
    expect(finalizados[0].alquiler.saldo).toBe(150000);
    expect(finalizados[0].boletas).toHaveLength(1);
    expect(finalizados[1].alquiler).toBeNull();
    expect(finalizados[1].boletas).toHaveLength(1);
  });

  test('totales por moneda nunca mezclan ARS y USD ni suman boletas al alquiler', () => {
    const boletas = [
      boleta({ id: 'b1', monto: 12500.5, moneda: 'ARS' }),
      boleta({ id: 'b2', monto: 2499.5, moneda: 'ARS' }),
      boleta({ id: 'b3', monto: 50, moneda: 'USD' }),
      boleta({ id: 'b4', monto: 9999, moneda: 'ARS', pagada: { fecha: '2026-12-01' } }),
      boleta({ id: 'b5', monto: 8888, moneda: 'ARS', anulada: { motivo: 'x' } }),
    ];
    expect(totalesBoletas(boletas)).toEqual({ ARS: 15000, USD: 50, texto: '$ 15.000 + US$ 50' });
    expect(totalesBoletas([])).toEqual({ ARS: 0, USD: 0, texto: '$ 0' });

    const { finalizados } = separarDeudores({
      deudasAlquiler: [deudaDe(FIN, ['2026-10'], 150000, 'ARS')],
      contratos: [FIN, FIN2],
      boletas: [
        boleta({ id: 'b1', contractId: 'cf1', monto: 15000, moneda: 'ARS' }),
        boleta({ id: 'b2', contractId: 'cf2', monto: 50, moneda: 'USD' }),
      ],
    });
    const r = resumenFinalizados(finalizados);
    expect(r).toEqual({
      cantidad: 2,
      mesesAlquiler: 1,
      totalAlquiler: '$ 150.000',
      cantidadBoletas: 2,
      totalBoletas: '$ 15.000 + US$ 50',
    });
  });

  test('boletasDeContrato separa pendientes e historial', () => {
    const lista = [
      boleta({ id: 'p1', periodoDesde: '2026-11' }),
      boleta({ id: 'p2', periodoDesde: '2026-10' }),
      boleta({ id: 'h1', pagada: { fecha: '2026-12-01', en: 100 } }),
      boleta({ id: 'h2', anulada: { motivo: 'error', en: 200 } }),
    ];
    const r = boletasDeContrato(lista, 'cf1');
    expect(r.pendientes.map((x) => x.id)).toEqual(['p2', 'p1']);
    expect(r.historial.map((x) => [x.id, estadoBoleta(x)])).toEqual([['h2', 'anulada'], ['h1', 'pagada']]);
  });
});

describe('mensaje de WhatsApp para contratos finalizados', () => {
  const alquiler = {
    moneda: 'ARS', saldo: 300000,
    items: [{ periodo: '2026-09', saldo: 150000, parcial: false }, { periodo: '2026-10', saldo: 150000, parcial: false }],
  };
  const bLuz = boleta({ id: 'b1', concepto: 'Luz', periodoDesde: '2026-10', monto: 18000, moneda: 'ARS' });
  const bGas = boleta({ id: 'b2', concepto: 'Otro', detalle: 'llaves', periodoDesde: '2026-10', periodoHasta: '2026-11', monto: 50, moneda: 'USD' });

  test('solo alquiler: mantiene el mensaje de alquileres', () => {
    const m = mensajeReclamoFinalizado({ nombre: 'Juan', direccion: 'Calle Uno 100', alquiler, boletas: [] });
    expect(m).toContain('del alquiler de Calle Uno 100');
    expect(m).toContain('Septiembre 2026: $ 150.000');
    expect(m).toContain('Total: $ 300.000');
    expect(m).not.toMatch(/boleta/i);
  });

  test('solo boletas: no habla de alquileres y pide abonar y mandar comprobante', () => {
    const m = mensajeReclamoFinalizado({ nombre: 'Juan', direccion: 'Calle Uno 100', alquiler: null, boletas: [bLuz, bGas] });
    expect(m).not.toMatch(/alquiler/i);
    expect(m).toContain('Luz · Octubre 2026: $ 18.000');
    expect(m).toContain('Otro (llaves) · Octubre 2026 a Noviembre 2026: US$ 50');
    expect(m).toContain('Total de boletas: $ 18.000 + US$ 50');
    expect(m).toMatch(/abonalas y envianos el comprobante/i);
  });

  test('alquileres y boletas: un solo mensaje con cada grupo, su detalle y su total', () => {
    const m = mensajeReclamoFinalizado({ nombre: 'Juan', direccion: 'Calle Uno 100', alquiler, boletas: [bLuz] });
    expect(m).toContain('Alquileres:');
    expect(m).toContain('Total de alquileres: $ 300.000');
    expect(m).toContain('Boletas:');
    expect(m).toContain('Luz · Octubre 2026: $ 18.000');
    expect(m).toContain('Total de boletas: $ 18.000');
    expect(m).toMatch(/abonala y envianos el comprobante/i);
  });

  test('con concepto Alquiler nunca llama "boleta" y usa "otras deudas"', () => {
    const bAlq = boleta({ id: 'ba1', concepto: 'Alquiler', periodoDesde: '2026-07', monto: 80000, moneda: 'ARS' });
    const soloManual = mensajeReclamoFinalizado({ nombre: 'Juan', direccion: 'Calle Uno 100', alquiler: null, boletas: [bAlq, bLuz] });
    expect(soloManual).not.toMatch(/boleta/i);
    expect(soloManual).toContain('otras deudas pendientes');
    expect(soloManual).toContain('Total de otras deudas: $ 98.000');
    expect(soloManual).toContain('Alquiler · Julio 2026: $ 80.000');

    const mixto = mensajeReclamoFinalizado({ nombre: 'Juan', direccion: 'Calle Uno 100', alquiler, boletas: [bAlq] });
    expect(mixto).not.toMatch(/boleta/i);
    expect(mixto).toContain('- Alquileres:');
    expect(mixto).toContain('- Otras deudas:');
    expect(mixto).toContain('Total de otras deudas: $ 80.000');
  });
});

describe('cierre de deuda en contratos finalizados (deudaCerrada)', () => {
  const hoy = '2026-12-17';
  const baseFin = {
    id: 'cf10', numero: '301', estado: 'Finalizado', moneda: 'ARS',
    inicio: '2025-01-01', fin: '2027-12-31', finalizadoEl: '2026-12-15',
    alquilerActual: 100000, diaVencimiento: 10, deudaDesde: '2026-09', historial: [],
  };
  const cierre = { hasta: '2026-10', motivo: 'Pagó antes de usar la app', detalle: '', por: 'admin1', en: 1000 };
  const pagoParcialOct = {
    id: 'cf10_2026-10', contractId: 'cf10', periodo: '2026-10', moneda: 'ARS',
    importe: 100000, expensas: 0, servicios: 0, estado: 'Parcial', pagado: 40000,
    cobros: [{ monto: 40000, fecha: '2026-10-05', medio: 'Efectivo' }],
    vencimiento: '2026-10-10',
  };
  const cargos = {
    gastos: [
      { id: 'g1', contractId: 'cf10', aCargo: 'inquilino', periodoCargo: '2026-09', tipo: 'Agua', detalle: '', monto: 12000 },
      { id: 'g2', contractId: 'cf10', aCargo: 'inquilino', periodoCargo: '2026-11', tipo: 'Luz', detalle: '', monto: 15000 },
    ],
    arreglos: [],
  };

  test('ignora meses, saldos parciales y cargos <= hasta, y deja visible un período posterior', () => {
    const cerrado = { ...baseFin, deudaCerrada: cierre };
    expect(periodoCerrado(cerrado, '2026-09')).toBe(true);
    expect(periodoCerrado(cerrado, '2026-10')).toBe(true);
    expect(periodoCerrado(cerrado, '2026-11')).toBe(false);

    const d = deudas([cerrado], [pagoParcialOct], hoy, cargos);
    expect(d).toHaveLength(1);
    expect(d[0].items.map((x) => x.periodo)).toEqual(['2026-11', '2026-12']);
    // 2026-11 incluye el cargo de 15000 (100000 + 15000), 2026-12 solo alquiler (100000)
    expect(d[0].items[0].saldo).toBe(115000);
    expect(d[0].items[1].saldo).toBe(100000);
  });

  test('en un contrato Activo deudaCerrada no tiene efecto', () => {
    const activoConCampo = { ...baseFin, estado: 'Activo', finalizadoEl: null, deudaCerrada: { ...cierre, hasta: '2026-12' } };
    expect(periodoCerrado(activoConCampo, '2026-09')).toBe(false);
    const d = deudas([activoConCampo], [pagoParcialOct], hoy, cargos);
    expect(d[0].items.map((x) => x.periodo)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
  });

  test('deshacer (quitar deudaCerrada) devuelve la deuda calculada original', () => {
    const cerrado = { ...baseFin, deudaCerrada: { ...cierre, hasta: '2026-12' } };
    expect(deudas([cerrado], [pagoParcialOct], hoy, cargos)).toEqual([]);
    const sinCierre = { ...baseFin };
    const d = deudas([sinCierre], [pagoParcialOct], hoy, cargos);
    expect(d[0].items.map((x) => x.periodo)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
  });

  test('Deudores y Cobranzas coinciden: meses cerrados sin cobro no aparecen, parcial cerrado queda con recibo y falta = 0', () => {
    const cerrado = { ...baseFin, deudaCerrada: cierre };
    // 2026-09 cerrado y sin cobros (tenía alquiler y cargo): no aparece en Cobranzas
    expect(cobrosDelMes([cerrado], [pagoParcialOct], '2026-09', hoy, cargos)).toEqual([]);
    // 2026-10 cerrado pero con cobro parcial registrado: sigue visible con deudaCerrada=true, y resumenCobros no cuenta falta
    const oct = cobrosDelMes([cerrado], [pagoParcialOct], '2026-10', hoy, cargos);
    expect(oct).toHaveLength(1);
    expect(oct[0].deudaCerrada).toBe(true);
    expect(oct[0].pagado).toBe(40000);
    const resOct = resumenCobros(oct, hoy);
    expect(resOct.cobrado).toBe('$ 40.000');
    expect(resOct.falta).toBe('$ 0');
    expect(resOct.vencidos).toBe(0);
    expect(cantidadPorCobrar(oct)).toBe(0);
    // Un parcial cerrado del mes actual (2026-12) tampoco cuenta como "por cobrar" (Inicio y Cobranzas)
    const cerradoDic = { ...baseFin, deudaCerrada: { ...cierre, hasta: '2026-12' } };
    const pagoParcialDic = { ...pagoParcialOct, id: 'cf10_2026-12', periodo: '2026-12', vencimiento: '2026-12-10' };
    const dic = cobrosDelMes([cerradoDic], [pagoParcialDic], '2026-12', hoy, cargos);
    expect(dic).toHaveLength(1);
    expect(dic[0].deudaCerrada).toBe(true);
    expect(cantidadPorCobrar(dic)).toBe(0);
    // 2026-11 posterior al cierre: aparece normalmente en Cobranzas y en Deudores
    const nov = cobrosDelMes([cerrado], [pagoParcialOct], '2026-11', hoy, cargos);
    expect(nov).toHaveLength(1);
    expect(nov[0].deudaCerrada).toBeUndefined();
    expect(cantidadPorCobrar(nov)).toBe(1);
    expect(resumenCobros(nov, hoy).falta).toBe('$ 115.000');
  });

  test('huellaCierreDeuda cambia si cambian meses/saldos o boletas pendientes', () => {
    const alq1 = { items: [{ periodo: '2026-10', saldo: 100000 }] };
    const alq2 = { items: [{ periodo: '2026-10', saldo: 60000 }] };
    const b1 = [boleta({ id: 'b1', monto: 10000 })];
    const b2 = [boleta({ id: 'b1', monto: 10000 }), boleta({ id: 'b2', monto: 5000 })];
    expect(huellaCierreDeuda(alq1, b1)).toBe(huellaCierreDeuda(alq1, [...b1, boleta({ id: 'b3', anulada: { motivo: 'x' } })]));
    expect(huellaCierreDeuda(alq1, b1)).not.toBe(huellaCierreDeuda(alq2, b1));
    expect(huellaCierreDeuda(alq1, b1)).not.toBe(huellaCierreDeuda(alq1, b2));
  });

  test('armarCierreDeuda, alquilerSuperpuesto y avisosCierreDeuda', () => {
    expect(armarCierreDeuda({ contrato: baseFin, hasta: '2026-12', motivo: 'Incobrable', detalle: ' ' }))
      .toEqual({ hasta: '2026-12', motivo: 'Incobrable', detalle: '' });
    expect(() => armarCierreDeuda({ contrato: ACTIVO, hasta: '2026-12', motivo: 'Incobrable', detalle: '' })).toThrow(/finalizado/i);
    expect(() => armarCierreDeuda({ contrato: baseFin, hasta: '2026-12', motivo: 'Otro', detalle: '  ' })).toThrow(/detalle/i);

    const deudaCalc = deudas([baseFin], [pagoParcialOct], hoy, cargos)[0];
    expect(alquilerSuperpuesto(deudaCalc, { concepto: 'Alquiler', periodoDesde: '2026-09', periodoHasta: '2026-10' }).map((x) => x.periodo)).toEqual(['2026-09', '2026-10']);
    expect(alquilerSuperpuesto(deudaCalc, { concepto: 'Luz', periodoDesde: '2026-09', periodoHasta: null })).toEqual([]);

    const adelantos = [{
      id: 'adel-1-cf10_2026-09', contractId: 'cf10', periodo: '2026-09', moneda: 'ARS',
      reparto: [{ titular: 'prop:o1', monto: 95000 }, { titular: 'adelantos', monto: -95000 }],
    }];
    const avisos = avisosCierreDeuda({ contrato: baseFin, alquiler: deudaCalc, hasta: '2026-12', pagos: [pagoParcialOct], cargos, adelantos });
    expect(avisos.adelantos).toEqual([{ periodo: '2026-09', monto: 95000, moneda: 'ARS' }]);
    expect(avisos.cargos.map((x) => x.periodo)).toEqual(['2026-09', '2026-11']);
  });
});

describe('copia de seguridad incluye boletasFinalizados', () => {
  test('agrega la hoja "Boletas finalizados" solo cuando hay boletas', () => {
    const base = {
      personas: [{ id: 't1', nombre: 'Juan', apellido: 'Prueba', roles: ['Inquilino'] }],
      propiedades: [{ id: 'p1', direccion: 'Calle Uno 100', localidad: 'Moreno' }],
      contratos: [{ ...FIN, propertyId: 'p1', tenantId: 't1' }],
      pagos: [],
    };
    expect(hojasCopia(base).some((h) => h.sheet === 'Boletas finalizados')).toBe(false);
    const con = hojasCopia({ ...base, boletasFinalizados: [boleta({ detalle: 'N° 99', pagada: { fecha: '2026-12-10', nota: 'PDF' } })] });
    const hoja = con.find((h) => h.sheet === 'Boletas finalizados');
    expect(hoja).toBeDefined();
    expect(hoja.data[1]).toContain('Luz');
    expect(hoja.data[1]).toContain('Pagada');
    expect(hoja.data[1]).toContain('10/12/2026');
    expect(hoja.data[1]).toContain('PDF');
  });
});
