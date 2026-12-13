import { describe, expect, it } from 'vitest';
import {
  alquilerDelPeriodo, alquilerVigente, aumentosDelMesQueViene, avisoRenovacion, datosAumento, deshacerUltimoAumento, historialAlEditar, lineaRenovacion,
} from '../../src/domain/consultas.js';

const HOY = '2026-12-15';
const contrato = (extra = {}) => ({ id: 'c', estado: 'Activo', inicio: '2024-11-01', fin: '2026-10-31', alquilerActual: 400000, historial: [], proxAct: '2027-02-01', frecuencia: 6, tipoAumento: 'ICL', ...extra });
const renovar = (c, fin = '2028-10-31', alquilerActual = 520000, hoy = HOY) => ({ ...c, fin, alquilerActual, historial: historialAlEditar(c, { fin, alquilerActual }, hoy) || c.historial });
const meses = (c, ...p) => p.map((x) => alquilerDelPeriodo(c, x));

describe('renovación', () => {
  it('el alquiler nuevo rige desde el primer mes del período renovado', () => {
    const r = renovar(contrato());
    expect(r.historial).toEqual([{ fecha: '2026-11-01', registrado: HOY, anterior: 400000, nuevo: 520000, indice: 'Renovación', renovacion: true }]);
    expect(meses(r, '2026-09', '2026-10', '2026-11', '2026-12')).toEqual([400000, 400000, 520000, 520000]);
  });
  it('es renovación hasta 60 días antes del fin guardado; más lejos es corregir la fecha', () => {
    const c = (fin) => contrato({ fin });
    expect(lineaRenovacion(c('2027-02-13'), { fin: '2029-02-13', alquilerActual: 1 }, HOY)).not.toBe(null); // 60 días
    expect(lineaRenovacion(c('2027-02-14'), { fin: '2029-02-14', alquilerActual: 1 }, HOY)).toBe(null); // 61 días
  });
  it('no es renovación si el fin no se corre hacia adelante o el contrato no está activo', () => {
    expect(lineaRenovacion(contrato(), { fin: '2026-10-31', alquilerActual: 1 }, HOY)).toBe(null);
    expect(lineaRenovacion(contrato(), { fin: '2026-09-30', alquilerActual: 1 }, HOY)).toBe(null);
    expect(lineaRenovacion(contrato(), { fin: null, alquilerActual: 1 }, HOY)).toBe(null);
    expect(lineaRenovacion(contrato({ estado: 'Finalizado' }), { fin: '2028-10-31', alquilerActual: 1 }, HOY)).toBe(null);
  });
  it('antes de tiempo: el mes actual no cambia y se anuncia desde cuándo', () => {
    const r = renovar(contrato({ fin: '2026-12-31' }), '2028-12-31');
    expect(meses(r, '2026-12', '2027-01')).toEqual([400000, 520000]);
    expect(alquilerVigente(r, HOY)).toEqual({ monto: 400000, proximo: { fecha: '2027-01-01', monto: 520000 } });
  });
  it('sin cambiar el monto queda anotada, no anuncia nada, y una corrección posterior no toca los meses viejos', () => {
    const r = renovar(contrato({ fin: '2026-12-31' }), '2028-12-31', 400000);
    expect(r.historial).toHaveLength(1);
    expect(alquilerVigente(r, HOY).proximo).toBe(null);
    const corregido = renovar(r, r.fin, 520000);
    expect(corregido.historial).toHaveLength(1);
    expect(corregido.historial[0]).toMatchObject({ fecha: '2027-01-01', anterior: 400000, nuevo: 520000 });
    expect(meses(corregido, '2026-12', '2027-01')).toEqual([400000, 520000]);
  });
  it('dos renovaciones: cada tramo conserva su importe', () => {
    const r2 = renovar(renovar(contrato()), '2030-10-31', 700000, '2028-10-01');
    expect(meses(r2, '2026-10', '2026-11', '2028-10', '2028-11')).toEqual([400000, 520000, 520000, 700000]);
  });
  it('fin a mitad de mes: ese mes entero toma el alquiler nuevo', () => {
    expect(meses(renovar(contrato({ fin: '2026-11-15' })), '2026-10', '2026-11')).toEqual([400000, 520000]);
  });
  it('no se deshace como un aumento, ni figura como aumento aplicado', () => {
    const conAumento = contrato({ fin: '2027-01-31', proxAct: '2027-01-01' });
    const aplicado = { ...conAumento, ...datosAumento(conAumento, 450000, 'ICL', HOY) };
    expect(aumentosDelMesQueViene([aplicado], HOY).aplicados).toHaveLength(1);
    const r = renovar(aplicado, '2029-01-31');
    expect(deshacerUltimoAumento(r)).toBe(null);
    expect(aumentosDelMesQueViene([r], HOY).aplicados).toEqual([]);
  });
  // límite conocido (docs/pendientes.md): un aumento cargado con fecha posterior, antes de renovar, sigue mandando
  it('con un aumento posterior ya cargado, el mes de la renovación queda con el importe viejo', () => {
    const c = contrato({ historial: [{ fecha: '2026-12-01', anterior: 400000, nuevo: 440000, indice: 'ICL' }], alquilerActual: 440000 });
    expect(meses(renovar(c), '2026-10', '2026-11', '2026-12')).toEqual([400000, 400000, 520000]);
    expect(avisoRenovacion(c, { fin: '2028-10-31', alquilerActual: 520000 }, HOY)).toEqual({ desde: '2026-11', aumentoDesde: '2026-12' });
  });
});

describe('aviso bajo el alquiler', () => {
  const aviso = (c, fin, alquilerActual) => avisoRenovacion(c, { fin, alquilerActual }, HOY);
  it('al renovar cambiando el alquiler, o al corregirlo después', () => {
    expect(aviso(contrato(), '2028-10-31', 520000)).toEqual({ desde: '2026-11', aumentoDesde: null });
    expect(aviso(renovar(contrato()), '2028-10-31', 530000)).toEqual({ desde: '2026-11', aumentoDesde: null });
  });
  it('nada si el alquiler no cambia o el contrato no se renovó', () => {
    expect(aviso(contrato(), '2028-10-31', 400000)).toBe(null);
    expect(aviso(contrato(), '2026-10-31', 520000)).toBe(null);
  });
});
