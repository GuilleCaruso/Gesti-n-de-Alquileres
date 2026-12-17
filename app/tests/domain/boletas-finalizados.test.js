import { describe, expect, test } from 'vitest';
import {
  armarBoleta, boletasDeContrato, boletasDuplicadas, CONCEPTOS_BOLETA,
  esFinalizado, estadoBoleta, etiquetaPeriodoBoleta, mensajeReclamoFinalizado,
  resumenFinalizados, separarDeudores, totalesBoletas,
  validarAnulacionBoleta, validarPagoBoleta,
} from '../../src/domain/boletas-finalizados.js';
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
    expect(CONCEPTOS_BOLETA).toEqual(['Luz', 'Gas', 'Agua', 'Municipal', 'Expensas', 'Daños', 'Otro']);
    const b = armarBoleta({ contrato: FIN, concepto: 'Luz', periodoDesde: '2026-10', periodoHasta: '2026-10', monto: 12345.5, moneda: 'ARS', detalle: ' medidor 4 ' });
    expect(b).toEqual({ contractId: 'cf1', concepto: 'Luz', periodoDesde: '2026-10', periodoHasta: null, monto: 12345.5, moneda: 'ARS', detalle: 'medidor 4' });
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
