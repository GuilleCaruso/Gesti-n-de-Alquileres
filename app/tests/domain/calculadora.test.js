import { describe, expect, it } from 'vitest';
import {
  armarBoletaServicio, avisoDeudaAnterior, boletaParaAnterior, boletaRepetida, calcular, contratosDeBoleta, idBoletaServicio, mensajeNuevoInquilino, repartirCentavos,
} from '../../src/domain/calculadora.js';

const caso = { desde: '2026-11-17', hasta: '2026-12-16', total: 37474.91, deudaAnterior: 9630.46, incluida: true, entrega: '2026-11-30' };
const porQuien = (tramos) => Object.fromEntries(tramos.map((t) => [t.quien, [t.dias, t.monto]]));
const suma = (tramos) => Math.round(tramos.reduce((s, t) => s + t.monto * 100, 0));

describe('calculadora de boletas', () => {
  it('el caso de la oficina', () => {
    const r = calcular(caso);
    expect(r.dias).toBe(29);
    expect(porQuien(r.tramos)).toEqual({ anterior: [13, 12481.99], propietario: [16, 15362.46], nuevo: [0, 0] });
    expect(r.sugerido).toBe('propietario');
  });
  it('tres tramos en una boleta, y la suma da exacta', () => {
    const r = calcular({ ...caso, inicioNuevo: '2026-12-10' });
    expect(porQuien(r.tramos).nuevo[0]).toBe(7);
    expect(porQuien(r.tramos).propietario[0]).toBe(9);
    expect(suma(r.tramos)).toBe(2784445);
  });
  it('la deuda aparte no se resta del total', () => {
    expect(calcular({ ...caso, incluida: false }).periodo).toBe(37474.91);
  });
  it('la suma da exacta en centavos con cualquier reparto', () => {
    for (let total = 1; total < 200; total++) {
      expect(repartirCentavos(total, [7, 11, 13]).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
  it('entrega fuera del período: todo de uno', () => {
    expect(calcular({ ...caso, entrega: '2027-01-10' }).sugerido).toBe('anterior');
    expect(porQuien(calcular({ ...caso, entrega: '2026-10-10' }).tramos).anterior).toEqual([0, 0]);
  });
  it('si el nuevo empieza antes de la entrega, los días no se cuentan dos veces', () => {
    const r = calcular({ ...caso, inicioNuevo: '2026-11-25' });
    expect(r.tramos.reduce((s, t) => s + t.dias, 0)).toBe(29);
    expect(porQuien(r.tramos).anterior[0]).toBe(13);
  });
  it('con lecturas muestra también el reparto por consumo, exacto', () => {
    const r = calcular({ ...caso, lecturas: { desde: 100, entrega: 175, hasta: 200 } });
    expect(porQuien(r.consumo).anterior[1]).toBe(20883.34);
    expect(suma(r.consumo)).toBe(2784445);
    expect(calcular(caso).consumo).toBe(null);
    expect(() => calcular({ ...caso, lecturas: { desde: 100, entrega: 90, hasta: 200 } })).toThrow('menor a mayor');
  });
  it('datos mal cargados', () => {
    expect(() => calcular({ ...caso, hasta: '2026-11-17' })).toThrow('posterior');
    expect(() => calcular({ ...caso, total: 0 })).toThrow('total');
    expect(() => calcular({ ...caso, deudaAnterior: 40000 })).toThrow('menor que el total');
  });
});

describe('a quién va', () => {
  const viejo = { id: 'c1', propertyId: 'p1', estado: 'Finalizado', inicio: '2025-01-01', finalizadoEl: '2026-11-30' };
  const activo = { id: 'c2', propertyId: 'p1', estado: 'Activo', inicio: '2026-12-10' };
  it('encuentra al que se fue y al nuevo', () => {
    expect(contratosDeBoleta([viejo, activo], 'p1', '2026-12-16')).toEqual({ anterior: viejo, nuevo: activo });
    expect(contratosDeBoleta([viejo, activo], 'p1', '2026-12-05').nuevo).toBe(null);
    expect(contratosDeBoleta([viejo], 'p1', '2026-12-16')).toEqual({ anterior: viejo, nuevo: null });
  });
  const base = { propiedad: { id: 'p1', ownerId: 'o1' }, servicio: { tipo: 'Gas' }, desde: caso.desde, hasta: caso.hasta, vencimiento: '2026-12-28', total: 37474.91, deudaAnterior: 9630.46, incluida: true, anterior: viejo };
  it('va entera al que se fue, como una boleta impaga suya', () => {
    const b = armarBoletaServicio({ ...base, quien: 'anterior', parte: 1 });
    expect(boletaParaAnterior(b)).toEqual({ contractId: 'c1', concepto: 'Gas', periodoDesde: '2026-11', periodoHasta: '2026-12', monto: 37474.91, moneda: 'ARS', detalle: 'del 17/11/2026 al 16/12/2026 (1 de 2), vence 28/12/2026' });
    expect(boletaParaAnterior({ ...b, tipo: 'Inmobiliario' })).toMatchObject({ concepto: 'Otro' });
  });
  it('avisa la deuda anterior si va a otro', () => {
    expect(avisoDeudaAnterior(armarBoletaServicio({ ...base, quien: 'propietario' }))).toContain('9.630,46');
    expect(avisoDeudaAnterior(armarBoletaServicio({ ...base, quien: 'anterior' }))).toBe('');
  });
  it('no deja elegir a quien no existe', () => {
    expect(() => armarBoletaServicio({ ...base, quien: 'nuevo' })).toThrow('contrato nuevo');
    expect(() => armarBoletaServicio({ ...base, anterior: null, quien: 'anterior' })).toThrow('finalizado');
    expect(() => armarBoletaServicio({ ...base, propiedad: { id: 'p1' }, quien: 'propietario' })).toThrow('propietario');
  });
  it('detecta la repetida por servicio, propiedad, período y parte', () => {
    const b = { id: 'b1', ...armarBoletaServicio({ ...base, quien: 'propietario' }) };
    expect(boletaRepetida(b, [b])?.id).toBe('b1');
    // la completa choca con cualquiera de sus partes; la 1 y la 2 van juntas
    expect(boletaRepetida({ ...b, parte: 1 }, [b])?.id).toBe('b1');
    expect(boletaRepetida(b, [{ ...b, parte: 1 }])?.id).toBe('b1');
    expect(boletaRepetida({ ...b, parte: 2 }, [{ ...b, parte: 1 }])).toBe(null);
    expect(boletaRepetida(b, [{ ...b, anulado: {} }])).toBe(null);
    // mismo id para la misma boleta; después de anularla, otro
    expect(idBoletaServicio(b, [])).toBe('p1%7CGas_2026-11-17_2026-12-16_0_0');
    expect(idBoletaServicio(b, [{ ...b, anulado: {} }])).not.toBe(idBoletaServicio(b, []));
  });
  it('uno que se dio de baja antes de empezar no es ni el que se fue ni el nuevo', () => {
    const c1 = { id: 'c1', propertyId: 'p1', estado: 'Finalizado', inicio: '2025-01-01', finalizadoEl: '2026-11-30' };
    const caido = { id: 'c2', propertyId: 'p1', estado: 'Finalizado', inicio: '2026-12-10', finalizadoEl: '2026-12-05' };
    expect(contratosDeBoleta([c1, caido], 'p1', '2026-12-16')).toEqual({ anterior: c1, nuevo: null });
  });
  it('el WhatsApp del nuevo inquilino dice qué pagar', () => {
    expect(mensajeNuevoInquilino({ nombre: 'Ana', direccion: 'Calle 1', b: armarBoletaServicio({ ...base, quien: 'nuevo', nuevo: activo }) })).toContain('boleta de gas de Calle 1, del 17/11/2026 al 16/12/2026');
  });
});
