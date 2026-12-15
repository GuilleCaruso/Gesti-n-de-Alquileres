import { describe, expect, test } from 'vitest';
import { ajusteAnterior, armarLiquidacion, detalleLiquidacion, estadoLiquidacion, incluidaEn, movimientosSinLiquidar, numeroTexto, pendiente } from '../../src/domain/liquidaciones.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';

const empleado = { uid: 'e', rol: 'empleado', activo: true };
const contratos = [
  { id: 'cA', propertyId: 'casaA', ownerId: 'ana', tenantId: 'juan' },
  { id: 'cB', propertyId: 'deptoB', ownerId: 'ana', tenantId: 'juan' },
  { id: 'cX', propertyId: 'localX', ownerId: 'beto', tenantId: 'juan' },
];
const propiedades = [{ id: 'casaA', direccion: 'Casa A' }, { id: 'deptoB', direccion: 'Depto B' }, { id: 'casaC', direccion: 'Casa C' }, { id: 'localX', direccion: 'Local X' }];
const personas = [{ id: 'juan', nombre: 'Juan', apellido: 'Prueba' }];
let n = 0;
const mov = (tipo, origen, propertyId, reparto, extra = {}) => {
  const detalle = (origen === 'cobro' ? 'Alquiler diciembre 2026' : origen === 'gasto' ? 'Luz' : 'Plomero') + ' – ' + propiedades.find((p) => p.id === propertyId).direccion;
  return {
    id: 'm' + ++n, moneda: 'ARS', tipo, fecha: '2026-12-02', monto: reparto.reduce((s, [, m]) => s + m, 0), reparto: reparto.map(([titular, monto]) => ({ titular, monto })),
    origen: { tipo: origen, id: 'x', detalle }, propertyId, contractId: contratos.find((c) => c.propertyId === propertyId)?.id || null, periodo: '2026-12', ...extra,
  };
};
// el ejemplo del diseño
const ana = () => [
  mov('ingreso', 'cobro', 'casaA', [['prop:ana', 513000], ['honorarios', 27000]]),
  mov('ingreso', 'cobro', 'deptoB', [['prop:ana', 285000], ['honorarios', 15000]]),
  mov('egreso', 'gasto', 'deptoB', [['prop:ana', 12000]]),
  mov('egreso', 'arreglo', 'casaC', [['prop:ana', 30000]]),
];
const cuentas = [{ id: 'banco', tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true }];
const emitir = (movimientos, liquidaciones = [], extra = {}) => armarLiquidacion({ ownerId: 'ana', movimientos, contratos, liquidaciones, cuentas, usuario: empleado, fecha: '2026-12-05', ...extra });
const guardada = (r) => ({ id: r.id, ...r.liquidacion });
const CERO = { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0, alquileres: 0, expensas: 0, reintegros: 0, saldoAnterior: 0, neto: 0 };

describe('emitir', () => {
  test('el ejemplo de Ana: 840.000 − 42.000 − 12.000 − 30.000 = 756.000', () => {
    const movs = ana();
    const { id, liquidacion } = emitir(movs);
    expect(id).toBe('1');
    expect(liquidacion).toEqual({
      ownerId: 'ana', numero: 1, fecha: '2026-12-05', creadaPor: 'e', movimientos: movs.map((m) => m.id), pagos: [], estado: 'Emitida',
      totales: { ARS: { cobrado: 840000, honorarios: 42000, gastos: 12000, arreglos: 30000, alquileres: 840000, expensas: 0, reintegros: 0, saldoAnterior: 0, neto: 756000, variosAlquileres: true }, USD: CERO },
    });
  });
  test('PRUEBA OBLIGATORIA: el neto de cada moneda es el saldo del propietario al emitir', () => {
    const movs = [...ana(), mov('ingreso', 'cobro', 'casaA', [['prop:ana', 950.55], ['honorarios', 50.03]], { moneda: 'USD' })];
    const primera = guardada(emitir(movs));
    expect(primera.totales.ARS.neto).toBe(saldoPropietario('ana', movs, []).ARS);
    expect(primera.totales.USD).toEqual({ ...CERO, cobrado: 1000.58, honorarios: 50.03, alquileres: 1000.58, neto: 950.55 });
    // con una liquidación pagada en parte y movimientos nuevos
    const pagada = { ...primera, pagos: [{ moneda: 'ARS', monto: 700000.1 }] };
    movs.push(mov('egreso', 'gasto', 'casaA', [['prop:ana', 1000.05]]));
    const segunda = guardada(emitir(movs, [pagada]));
    expect(segunda.numero).toBe(2);
    expect(segunda.movimientos).toEqual([movs.at(-1).id, 'red-2']);
    // quedaban 54.999,85: se pagan 54.000 y los 999,85 van a honorarios
    expect(segunda.totales.ARS).toEqual({ ...CERO, honorarios: 999.85, gastos: 1000.05, saldoAnterior: 55999.9, neto: 54000 });
    const conAjuste = [...movs, { id: 'red-2', moneda: 'ARS', tipo: 'ingreso', monto: 0, reparto: [{ titular: 'prop:ana', monto: -999.85 }, { titular: 'honorarios', monto: 999.85 }], origen: { tipo: 'ajusteHonorarios' } }];
    expect(segunda.totales.ARS.neto).toBe(saldoPropietario('ana', conAjuste, [pagada, segunda]).ARS);
    expect(segunda.totales.USD).toEqual({ ...CERO, saldoAnterior: 950.55, neto: 950.55 });
  });
  test('si después se anula algo ya liquidado, el saldo anterior lo corrige y se puede explicar', () => {
    const movs = ana();
    const primera = guardada(emitir(movs));
    movs[2] = { ...movs[2], anulado: { motivo: 'x' } };
    const segunda = guardada(emitir(movs, [primera]));
    expect(segunda.totales.ARS).toMatchObject({ saldoAnterior: 768000, neto: 768000 });
    expect(ajusteAnterior(segunda, [primera, segunda])).toEqual({ anterior: primera, ARS: 12000, USD: 0 });
    expect(ajusteAnterior(primera, [primera, segunda])).toBe(null);
  });
  test('una anulada libera sus movimientos y el número no se repite', () => {
    const movs = ana();
    const anulada = { ...guardada(emitir(movs)), estado: 'Anulada', anulada: { motivo: 'x' } };
    const otra = emitir(movs, [anulada]);
    expect([otra.id, otra.liquidacion.movimientos.length, otra.liquidacion.totales.ARS.neto]).toEqual(['2', 4, 756000]);
  });
  test('no se emite si no hay nada nuevo ni saldo', () => {
    expect(() => emitir([])).toThrow(/No hay nada para liquidar/);
    const movs = ana();
    const saldada = { ...guardada(emitir(movs)), estado: 'Pagada', pagos: [{ moneda: 'ARS', monto: 756000 }] };
    expect(() => emitir(movs, [saldada])).toThrow(/No hay nada para liquidar/);
    // sin movimientos nuevos pero con saldo pendiente sí
    expect(emitir(movs, [{ ...saldada, pagos: [] }]).liquidacion.movimientos).toEqual([]);
  });
});

describe('cargos de otro dueño y honorario fijo', () => {
  // cobro del contrato de Ana con un reintegro que adelantó Beto
  const conReintegro = mov('ingreso', 'cobro', 'casaA', [['prop:ana', 95000], ['honorarios', 5000], ['prop:beto', 2000]]);
  test('los honorarios son del dueño del alquiler; el reintegro va sin honorarios', () => {
    expect(emitir([conReintegro]).liquidacion.totales.ARS).toMatchObject({ cobrado: 100000, honorarios: 5000, neto: 95000 });
    expect(emitir([conReintegro], [], { ownerId: 'beto' }).liquidacion.totales.ARS).toMatchObject({ cobrado: 2000, honorarios: 0, neto: 2000 });
  });
  test('liquidarle a uno no le saca el movimiento al otro', () => {
    const deAna = guardada(emitir([conReintegro]));
    const deBeto = emitir([conReintegro], [deAna], { ownerId: 'beto' });
    expect(deBeto.liquidacion.movimientos).toEqual([conReintegro.id]);
    expect(deBeto.id).toBe('2');
    expect(incluidaEn(deAna, [deAna, guardada(deBeto)])).toBe(null);
  });
  test('un cobro que el honorario fijo se lleva entero entra en la del dueño del contrato', () => {
    const todoHonorario = mov('ingreso', 'cobro', 'localX', [['honorarios', 30000]]);
    expect(movimientosSinLiquidar('beto', [todoHonorario], contratos, [])).toHaveLength(1);
    expect(movimientosSinLiquidar('ana', [todoHonorario], contratos, [])).toHaveLength(0);
    expect(emitir([todoHonorario], [], { ownerId: 'beto' }).liquidacion.totales.ARS).toMatchObject({ cobrado: 30000, honorarios: 30000, neto: 0 });
  });
});

describe('detalle y estado', () => {
  test('el detalle por propiedad suma lo mismo que los totales', () => {
    const movs = ana();
    const l = guardada(emitir(movs));
    const [pesos, ...otras] = detalleLiquidacion(l, { movimientos: movs, contratos, propiedades, personas });
    expect(otras).toEqual([]);
    expect(pesos.propiedades.map((p) => p.direccion)).toEqual(['Casa A', 'Casa C', 'Depto B']);
    expect(pesos.propiedades[0].cobros).toEqual([{ mes: 'Diciembre 2026', inquilino: 'Juan Prueba', monto: 540000, fecha: '2026-12-02' }]);
    expect(pesos.propiedades[0].honorarios).toBe(27000);
    expect(pesos.propiedades[1].arreglos).toEqual([{ concepto: 'Plomero', monto: 30000, fecha: '2026-12-02' }]);
    expect(pesos.propiedades[2].gastos).toEqual([{ concepto: 'Luz', monto: 12000, fecha: '2026-12-02' }]);
    const suma = (f) => pesos.propiedades.reduce((s, p) => s + f(p), 0);
    const montos = (x) => x.reduce((s, i) => s + i.monto, 0);
    expect([suma((p) => montos(p.cobros)), suma((p) => p.honorarios), suma((p) => montos(p.gastos)), suma((p) => montos(p.arreglos))]).toEqual([840000, 42000, 12000, 30000]);
    // lo firmado no cambia aunque después se anule
    expect(detalleLiquidacion(l, { movimientos: movs.map((m) => ({ ...m, anulado: { motivo: 'x' } })), contratos, propiedades, personas })[0].propiedades).toHaveLength(3);
  });
  test('la anterior queda "Incluida en la N° X", salvo que ya esté pagada', () => {
    const l = (numero, extra = {}) => ({ id: String(numero), ownerId: 'ana', numero, estado: 'Emitida', pagos: [], ...extra });
    const lista = [l(1, { estado: 'Pagada' }), l(2), l(3, { estado: 'Anulada', anulada: {} }), l(4)];
    expect(lista.map((x) => estadoLiquidacion(x, lista))).toEqual(['Pagada', 'Incluida en la N° 0004', 'Anulada', 'Emitida']);
    expect(numeroTexto(12)).toBe('N° 0012');
  });
  test('pendiente: el neto menos los pagos', () => {
    expect(pendiente({ totales: { ARS: { neto: 100.3 }, USD: { neto: 5 } }, pagos: [{ moneda: 'ARS', monto: 0.1 }] })).toEqual({ ARS: 100.2, USD: 5 });
  });
});
