import { describe, expect, it } from 'vitest';
import {
  armarEntrega, entregaDeCaso, estadoSeguido, fijosDesocupada, lecturaValida, seguimientoAbierto, serviciosParaSeguir, todoParaPagar,
} from '../../src/domain/cierre.js';

const pr = { id: 'p1', servicios: [{ tipo: 'Gas', tiene: true, paga: 'inquilino' }, { tipo: 'Luz', tiene: true, paga: 'propietario' }, { tipo: 'Agua', tiene: false }, { tipo: 'Otro', nombre: 'Cable', tiene: true, paga: 'inquilino', dia: 15 }] };
const c = { id: 'c1', propertyId: 'p1', estado: 'Finalizado', inicio: '2025-01-01', finalizadoEl: '2026-11-30' };
const conEntrega = (mas = {}) => ({ ...c, entrega: { fecha: '2026-11-30', cargada: '2026-11-30', lecturas: {}, servicios: [{ tipo: 'Gas' }], cerrados: {}, ...mas } });
const gas = { tipo: 'Gas' };
const boleta = (mas = {}) => ({ id: 'b1', contractId: 'c1', propertyId: 'p1', tipo: 'Gas', desde: '2026-11-17', hasta: '2026-12-16', quien: 'anterior', ...mas });

describe('entrega de llaves', () => {
  it('propone marcados los que paga el inquilino y no ofrece los que la propiedad no tiene', () => {
    const r = serviciosParaSeguir(pr, c);
    expect(r.filter((s) => s.marcado).map((s) => s.etiqueta)).toEqual(['Gas', 'Cable']);
    expect(r.some((s) => s.tipo === 'Agua')).toBe(false);
  });
  it('no toca finalizadoEl, conserva lo que ya se seguía y cuándo se cargó', () => {
    const r = armarEntrega({ contrato: conEntrega({ cerrados: { Gas: { motivo: 'x' } } }), fecha: '2026-12-02', servicios: [{ tipo: 'Luz' }], lecturas: { Gas: '120,5' }, hoy: '2026-12-10' });
    expect(r).toEqual({ fecha: '2026-12-02', cargada: '2026-11-30', lecturas: { Gas: 120.5 }, servicios: [{ tipo: 'Gas' }, { tipo: 'Luz' }], cerrados: { Gas: { motivo: 'x' } } });
  });
  it('acepta fecha posterior a hoy y rechaza una anterior al inicio o mal escrita', () => {
    expect(armarEntrega({ contrato: c, fecha: '2027-01-05', servicios: [], hoy: '2026-12-10' }).fecha).toBe('2027-01-05');
    expect(() => armarEntrega({ contrato: c, fecha: '2024-12-31', servicios: [], hoy: '2026-12-10' })).toThrow('inicio');
    expect(() => armarEntrega({ contrato: c, fecha: '', servicios: [], hoy: '2026-12-10' })).toThrow('dd/mm/aaaa');
  });
  it('las lecturas aceptan coma y rechazan texto', () => {
    expect(lecturaValida('12,5')).toBe(12.5);
    expect(lecturaValida(' ')).toBe(null);
    expect(() => lecturaValida('doce')).toThrow('número');
  });
  it('trae lo cargado en Carmencita; lo deshecho no cuenta', () => {
    const e = (en, tareaId, pasoId, valor, tipo = 'respuesta') => ({ en, tareaId, pasoId, valor, tipo });
    const eventos = [e(1, 't1', 'entrega', { fecha: '2026-11-29', hora: '10:00' }), e(2, 't2', 'lecturas', { luz: '100', gas: '' })];
    expect(entregaDeCaso(eventos)).toEqual({ fecha: '2026-11-29', lecturas: { Luz: '100' } });
    expect(entregaDeCaso([...eventos, e(3, 't1', 'entrega', null, 'deshacer')]).fecha).toBe('');
  });
});

describe('seguimiento', () => {
  const estado = (datos) => estadoSeguido(conEntrega(), gas, datos).estado;
  const impaga = { id: 'bs_b1', contractId: 'c1', concepto: 'Gas', monto: 10 };
  it('espera hasta que se carga la que cubre el día de la entrega', () => {
    expect(estadoSeguido(conEntrega(), gas, {})).toMatchObject({ cerrado: false, texto: 'Esperando boleta de gas' });
    expect(estado({ boletasServicios: [boleta({ desde: '2026-10-17', hasta: '2026-11-17' })] })).toBe('esperando');
    expect(estado({ boletasServicios: [boleta({ desde: '2026-11-30', hasta: '2026-12-30' })] })).toBe('esperando');
    expect(estado({ boletasServicios: [boleta({ desde: '2026-10-30', hasta: '2026-11-30' })] })).toBe('cerrado');
  });
  it('se cierra recién cuando el inquilino pagó, y reabre si se deshace el pago o se anula', () => {
    const boletasServicios = [boleta()];
    expect(estado({ boletasServicios, boletas: [impaga] })).toBe('debe');
    expect(estado({ boletasServicios, boletas: [{ ...impaga, pagada: { fecha: '2026-12-20' } }] })).toBe('cerrado');
    expect(estado({ boletasServicios: [boleta({ anulado: {} })], boletas: [{ ...impaga, anulada: { motivo: 'x' } }] })).toBe('esperando');
    // la que se cargó a mano en "Agregar deuda" también cuenta
    expect(estado({ boletasServicios, boletas: [{ ...impaga, id: 'suelta' }] })).toBe('debe');
  });
  it('una "1 de 2" no cierra hasta tener las dos', () => {
    const una = boleta({ quien: 'propietario', parte: 1, partes: 2 });
    expect(estadoSeguido(conEntrega(), gas, { boletasServicios: [una] })).toMatchObject({ estado: 'parte', texto: 'Esperando la parte 2 de 2 de gas' });
    expect(estado({ boletasServicios: [una, { ...una, id: 'b2', parte: 2 }] })).toBe('cerrado');
  });
  it('si le tocó al propietario queda cerrado; si se anula, vuelve a esperar', () => {
    expect(estado({ boletasServicios: [boleta({ quien: 'propietario' })] })).toBe('cerrado');
    expect(estado({ boletasServicios: [boleta({ quien: 'propietario', anulado: {} })] })).toBe('esperando');
  });
  it('se puede cerrar a mano, y un contrato activo o sin entrega no se sigue', () => {
    expect(estadoSeguido(conEntrega({ cerrados: { Gas: { motivo: 'Dio de baja' } } }), gas, {})).toMatchObject({ cerrado: true, texto: 'Cerrado: Dio de baja' });
    expect(seguimientoAbierto(conEntrega(), {})).toHaveLength(1);
    expect(seguimientoAbierto({ ...conEntrega(), estado: 'Activo' }, {})).toEqual([]);
    expect(seguimientoAbierto(c, {})).toEqual([]);
  });
});

describe('servicios mientras está desocupada', () => {
  it('pasan al propietario desde el día siguiente a la entrega, con día 10 si no hay uno', () => {
    const r = fijosDesocupada([pr], [conEntrega()]);
    expect(r.map((x) => [x.nombre, x.dia, x.desde, x.hasta])).toEqual([['Gas', 10, '2026-12-01', undefined], ['Cable', 15, '2026-12-01', undefined]]);
  });
  it('vuelven solos al inquilino cuando empieza otro contrato, aunque el anterior siga debiendo', () => {
    const r = fijosDesocupada([pr], [conEntrega(), { id: 'c2', propertyId: 'p1', estado: 'Activo', inicio: '2027-01-01' }]);
    expect(r[0].hasta).toBe('2026-12-31');
    expect(fijosDesocupada([pr], [conEntrega(), { id: 'c2', propertyId: 'p1', estado: 'Activo', inicio: '2026-12-01' }])).toEqual([]);
  });
  it('un finalizado viejo sin entrega, uno reactivado o una propiedad en Baja no generan nada', () => {
    expect(fijosDesocupada([pr], [c])).toEqual([]);
    expect(fijosDesocupada([pr], [{ ...conEntrega(), estado: 'Activo' }])).toEqual([]);
    expect(fijosDesocupada([{ ...pr, estado: 'Baja' }], [conEntrega()])).toEqual([]);
    // un contrato que se cayó antes de empezar no corta los avisos: sigue vacía
    const caido = { id: 'c2', propertyId: 'p1', estado: 'Finalizado', inicio: '2026-12-10', finalizadoEl: '2026-12-05' };
    expect(fijosDesocupada([pr], [conEntrega(), caido])[0].hasta).toBe(undefined);
  });
  it('se suman a "Servicios para pagar", y una boleta que le tocó a un inquilino resuelve su mes', () => {
    const datos = { propiedades: [pr], contratos: [conEntrega()], gastos: [], noVino: [], boletasServicios: [] };
    expect(todoParaPagar(datos, '2026-12-15').map((x) => `${x.nombre} ${x.periodo}`)).toEqual(['Gas 2026-12', 'Cable 2026-12']);
    expect(todoParaPagar({ ...datos, boletasServicios: [boleta()] }, '2026-12-15').map((x) => x.nombre)).toEqual(['Cable']);
    expect(todoParaPagar({ ...datos, gastos: [{ propertyId: 'p1', tipo: 'Otro', detalle: 'cable', fecha: '2026-12-14' }] }, '2026-12-15').map((x) => x.nombre)).toEqual(['Gas']);
  });
  it('cargar tarde la entrega de un contrato viejo no inventa meses atrasados', () => {
    expect(fijosDesocupada([pr], [conEntrega({ fecha: '2026-05-10', cargada: '2026-12-26' })])[0].desde).toBe('2026-12-01');
  });
});
