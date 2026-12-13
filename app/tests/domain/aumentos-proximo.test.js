import { describe, expect, test } from 'vitest';
import { actualizarAumentos, armarFlujo, FLUJOS_V1 } from '../../src/domain/caru-flujos.js';
import {
  alquilerVigente, aumentosDelMesQueViene, cobroDelMes, datosAumento, deshacerUltimoAumento, DIA_APLICAR_PROXIMO, puedeAplicarProximo,
} from '../../src/domain/consultas.js';

const contrato = (id, extra = {}) => ({
  id, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: '2025-01-01', fin: '2028-12-31', proxAct: '2027-01-01', frecuencia: 3, tipoAumento: 'ICL', historial: [], ...extra,
});
const aplicado = (c, nuevo = 110000) => ({ ...c, ...datosAumento(c, nuevo, 'ICL 10%', '2026-12-26') });
const ids = (l) => l.map((x) => (x.contrato || x).id);

describe('qué aumenta el mes que viene', () => {
  test('entran los que tienen la próxima actualización en el mes siguiente (también de diciembre a enero)', () => {
    const lista = [
      contrato('enero'), contrato('mitad', { proxAct: '2027-01-15' }), contrato('febrero', { proxAct: '2027-02-01' }), contrato('pendiente', { proxAct: '2026-12-01' }),
      contrato('sin', { tipoAumento: 'SinAumento', proxAct: '' }), contrato('baja', { estado: 'Finalizado' }), contrato('termina', { fin: '2026-12-31' }),
    ];
    expect(ids(aumentosDelMesQueViene(lista, '2026-12-25').porAplicar)).toEqual(['enero', 'mitad']);
  });

  test('los ya aplicados quedan aparte, con la línea del historial que se puede deshacer', () => {
    const r = aumentosDelMesQueViene([aplicado(contrato('a'))], '2026-12-26');
    expect(r.porAplicar).toEqual([]);
    expect(r.aplicados.map((x) => [x.contrato.id, x.linea.fecha, x.linea.anterior, x.linea.nuevo])).toEqual([['a', '2027-01-01', 100000, 110000]]);
    // pasado el mes ya no figura
    expect(aumentosDelMesQueViene([aplicado(contrato('a'))], '2027-01-02').aplicados).toEqual([]);
  });

  test('se aplica recién desde el 25', () => {
    expect(DIA_APLICAR_PROXIMO).toBe(25);
    expect([puedeAplicarProximo('2026-12-24'), puedeAplicarProximo('2026-12-25'), puedeAplicarProximo('2026-12-31'), puedeAplicarProximo('2027-01-01')]).toEqual([false, true, true, false]);
  });
});

describe('aplicar antes de tiempo no cambia este mes', () => {
  const c = aplicado(contrato('a'));
  test('lo que se cobra en cada mes sale del historial', () => {
    expect([cobroDelMes(c, '2026-12', []).importe, cobroDelMes(c, '2027-01', []).importe]).toEqual([100000, 110000]);
  });
  test('las pantallas muestran el vigente y desde cuándo rige el nuevo', () => {
    expect(alquilerVigente(c, '2026-12-26')).toEqual({ monto: 100000, proximo: { fecha: '2027-01-01', monto: 110000 } });
    expect(alquilerVigente(c, '2027-01-01')).toEqual({ monto: 110000, proximo: null });
    expect(alquilerVigente(contrato('b'), '2026-12-26')).toEqual({ monto: 100000, proximo: null });
  });
  test('deshacer lo deja como estaba', () => {
    expect(deshacerUltimoAumento(c)).toEqual({ alquilerActual: 100000, proxAct: '2027-01-01', historial: [] });
  });
});

describe('Carmencita: actualizar el flujo de aumentos ya cargado', () => {
  const responsable = { tipo: 'usuario', valor: 'u1' };
  const viejo = {
    id: 'aumentos', nombre: 'Aumentos del mes', descripcion: '', arranque: 'recurrente', activo: true, soloAdmin: false, version: 3,
    recurrencia: { frecuencia: 'mensual', dia: 1, responsable },
    pasos: [{ id: 'lista', tipo: 'checklist', titulo: 'Aumentos', pregunta: '¿Hiciste los aumentos del mes?', items: ['Aplicar'], responsable, enlace: { modulo: 'aumentos', filtro: 'manuales' } }],
    actualizadoPor: 'x', actualizadoEn: 'y',
  };

  test('pasa al día 25 con los textos del mes siguiente y conserva quién se ocupa', () => {
    const nuevo = actualizarAumentos(viejo);
    const v1 = armarFlujo(FLUJOS_V1.find((f) => f.id === 'aumentos'), responsable).pasos[0];
    expect(nuevo.nombre).toBe('Aumentos del mes siguiente');
    expect(nuevo.recurrencia).toEqual({ frecuencia: 'mensual', dia: 25, responsable });
    expect(nuevo.pasos[0]).toEqual({ ...viejo.pasos[0], titulo: v1.titulo, pregunta: v1.pregunta, items: v1.items, enlace: v1.enlace });
    expect(nuevo.pasos[0].enlace).toEqual({ modulo: 'aumentos', filtro: 'proximo' });
    expect(['id', 'actualizadoPor', 'actualizadoEn'].some((k) => k in nuevo)).toBe(false);
  });

  test('no se ofrece si ya está al día 25, si es otro flujo o si el día se cambió a mano', () => {
    expect(actualizarAumentos(actualizarAumentos(viejo) && { ...viejo, nombre: 'Aumentos del mes siguiente', recurrencia: { frecuencia: 'mensual', dia: 25, responsable } })).toBe(null);
    expect(actualizarAumentos({ ...viejo, recurrencia: { frecuencia: 'mensual', dia: 3, responsable } })).toBe(null);
    expect(actualizarAumentos({ ...viejo, id: 'otro' })).toBe(null);
    expect(actualizarAumentos(undefined)).toBe(null);
  });
});
