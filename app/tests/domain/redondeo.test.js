import { describe, expect, test } from 'vitest';
import {
  aPagar, ajusteAnterior, armarAnulacion, armarDeshacerPago, armarLiquidacion, armarPago, detalleLiquidacion, diferenciaPendiente, montoPropuesto, movimientoPagado,
  pendiente, puedePagar, redondeoDe, renglonesImporte, resumenTotal,
} from '../../src/domain/liquidaciones.js';
import { armarRetiroHonorarios, honorariosRetirables, porTitular } from '../../src/domain/caja.js';
import { honorariosDelMes } from '../../src/domain/inicio.js';
import { filasMovimientos } from '../../src/domain/resumen.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';

const admin = { uid: 'a', rol: 'admin', activo: true };
const empleado = { uid: 'e', rol: 'empleado', activo: true };
const cta = (id, orden, extra = {}) => ({ id, nombre: id, orden, tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
const cuentas = [cta('grande', 0, { soloAdmin: true, tipo: 'efectivo', efectivo: true }), cta('banco', 1), cta('chica', 2), cta('usd', 3, { moneda: 'USD' })];
const contratos = [
  { id: 'cA', propertyId: 'casaA', ownerId: 'ana', tenantId: 'juan' },
  { id: 'cB', propertyId: 'casaB', ownerId: 'ana', tenantId: 'juan' },
  { id: 'cX', propertyId: 'casaX', ownerId: 'beto', tenantId: 'juan' },
];
const propiedades = [{ id: 'casaA', direccion: 'Casa A' }, { id: 'casaB', direccion: 'Casa B' }];
const personas = [{ id: 'juan', nombre: 'Juan', apellido: 'Prueba' }];

let n = 0;
// `neto` es lo del propietario; con `honorarios`, el cobro entero es neto + honorarios
const mov = (neto, { cuentaId = 'banco', tipo = 'ingreso', origen = 'cobro', moneda = 'ARS', honorarios = 0, contractId = 'cA', id } = {}) => {
  const nuevo = id || 'm' + ++n;
  return {
    id: nuevo, cuentaId, moneda, tipo, monto: neto + honorarios, fecha: '2026-12-02',
    reparto: [{ titular: 'prop:ana', monto: neto }, ...(honorarios ? [{ titular: 'honorarios', monto: honorarios }] : [])],
    origen: { tipo: origen, id: origen === 'cobro' ? contractId + '_2026-12' : 'x', detalle: 'x' },
    contractId, propertyId: contratos.find((c) => c.id === contractId)?.propertyId || null, periodo: '2026-12',
  };
};
const conDatos = (movs, extra = {}) => ({ ownerId: 'ana', movimientos: movs, contratos, liquidaciones: [], cuentas, pagos: [], usuario: admin, fecha: '2026-12-05', nombre: 'Ana Ejemplo', ...extra });
// emite y devuelve también los movimientos con el ajuste que se guarda en el mismo lote
const emitir = (movs, extra = {}) => {
  const r = armarLiquidacion(conDatos(movs, extra));
  return { l: { id: r.id, ...r.liquidacion }, ajuste: r.ajuste, movs: r.ajuste ? [...movs, { id: r.ajuste.id, ...r.ajuste.data }] : movs };
};
let p = 0;
const pagar = (movs, l, lineas, todas = [l]) => {
  const r = armarPago({
    liquidacion: l, liquidaciones: todas, lineas: lineas.map(([cuentaId, monto]) => ({ cuentaId, monto, movimientoId: 'p' + ++p })),
    cuentas, nombre: 'Ana Ejemplo', usuario: admin, fecha: '2026-12-06', fechaArranque: '2026-12-01', hoy: '2026-12-07', movimientos: movs,
  });
  return { movs: [...movs, ...[...r.movimientos, ...r.compensaciones].map((m) => ({ id: m.id, ...m.data }))], l: { ...l, ...r.cambios }, r };
};
const de = (movs, cuentaId, titular = 'prop:ana') => porTitular(movs, cuentaId).find((f) => f.titular === titular)?.monto || 0;
const saldo = (movs, liquidaciones) => saldoPropietario('ana', movs, liquidaciones).ARS;
const honorarios = (movs) => ['grande', 'banco', 'chica'].reduce((s, c) => s + Math.round(de(movs, c, 'honorarios') * 100), 0) / 100;

describe('el neto se redondea siempre para abajo y la diferencia va a honorarios', () => {
  test.each([
    [579225, 579000, 225], [579600, 579000, 600], [463150, 463000, 150], [579999.99, 579000, 999.99], [579000.01, 579000, 0.01],
    [700, 0, 700], [999.99, 0, 999.99], [500, 0, 500], [1000, 1000, 0], [1999, 1000, 999], [580000, 580000, 0],
  ])('%s → neto %s, honorarios %s', (total, neto, diferencia) => {
    const antes = mov(total, { honorarios: 30000 });
    const { l, ajuste, movs } = emitir([antes]);
    expect(l.totales.ARS.neto).toBe(neto);
    expect(l.totales.ARS.honorarios).toBe(Math.round((30000 + diferencia) * 100) / 100);
    expect(l.totales.ARS.cobrado).toBe(Math.round((total + 30000) * 100) / 100);
    expect([l.totales.ARS.redondeo, l.totales.ARS.aPagar]).toEqual([undefined, undefined]);
    expect(saldo(movs, [l])).toBe(neto);
    expect(honorarios(movs)).toBe(Math.round((30000 + diferencia) * 100) / 100);
    if (diferencia) expect(l.movimientos).toContain(ajuste.id); else expect(ajuste).toBe(null);
    expect(diferenciaPendiente(l, [l], movs)).toBe(null);
  });
  test('el ajuste es un movimiento de monto 0 entre el propietario y honorarios, del contrato con más honorarios', () => {
    const { ajuste } = emitir([mov(100000, { honorarios: 5000 }), mov(479225, { honorarios: 25000, contractId: 'cB' })]);
    expect(ajuste).toEqual({ id: 'red-1', data: {
      cuentaId: 'banco', moneda: 'ARS', tipo: 'ingreso', monto: 0, fecha: '2026-12-05',
      reparto: [{ titular: 'prop:ana', monto: -225 }, { titular: 'honorarios', monto: 225 }],
      origen: { tipo: 'ajusteHonorarios', id: '1', detalle: 'Liquidación N° 0001 – Ana Ejemplo' },
      propertyId: 'casaB', contractId: 'cB', soloAdmin: false, creadoPor: 'a',
    } });
  });
  test('se anota donde el propietario tiene más plata, nunca en una cuenta solo del administrador', () => {
    const movs = [mov(100000, { cuentaId: 'banco', honorarios: 9000 }), mov(479225, { cuentaId: 'chica' }), mov(900000, { cuentaId: 'grande' })];
    expect(emitir(movs).ajuste.data.cuentaId).toBe('chica');
    expect(emitir([mov(479600, { cuentaId: 'chica' }), mov(100000, { honorarios: 9000 })]).ajuste.data.cuentaId).toBe('chica');
  });
  test('sin ninguna cuenta donde anotarlo, no se emite', () => {
    expect(() => armarLiquidacion(conDatos([mov(579225)], { cuentas: [cuentas[0], cuentas[3]] }))).toThrow(/cuenta/);
  });
  test('en dólares no se redondea', () => {
    const { l, ajuste } = emitir([mov(580000), mov(1140.5, { cuentaId: 'usd', moneda: 'USD' })]);
    expect(l.totales.USD).toMatchObject({ neto: 1140.5, honorarios: 0 });
    expect(ajuste).toBe(null);
  });
  test('un total negativo no se redondea', () => {
    const { l, ajuste } = emitir([mov(12300, { tipo: 'egreso', origen: 'gasto' })]);
    expect([l.totales.ARS.neto, ajuste]).toEqual([-12300, null]);
    expect(puedePagar(l, [l], admin)).toBe(false);
  });
  test('con adelantos: se redondea el total que ya los incluye', () => {
    const adelanto = { ...mov(0, { origen: 'adelanto' }), reparto: [{ titular: 'prop:ana', monto: 475000 }, { titular: 'adelantos', monto: -475000 }], origen: { tipo: 'adelanto', id: '1', detalle: 'Adelanto' } };
    const { l, movs } = emitir([mov(104225, { honorarios: 5000 }), adelanto]);
    expect(l.totales.ARS).toMatchObject({ cobrado: 109225, adelantos: 475000, honorarios: 5225, neto: 579000 });
    expect(saldo(movs, [l])).toBe(579000);
  });
  test('en el Excel del mes se lee como ajuste de honorarios', () => {
    const { movs, ajuste } = emitir([mov(579225, { honorarios: 30000 })]);
    const [fila] = filasMovimientos({ cuentas, movimientos: movs.filter((m) => m.id === ajuste.id), personas: [], periodo: '2026-12' });
    expect([fila.tipo, fila.origen]).toEqual(['Ajuste', 'Ajuste de honorarios – Liquidación N° 0001 – Ana Ejemplo']);
  });
  test('cuenta en "Honorarios del mes"', () => {
    const { movs } = emitir([mov(579225, { honorarios: 30000 })]);
    expect(honorariosDelMes(movs, '2026-12').ARS).toBe(30225);
  });
});

describe('después de pagar, el saldo queda en cero', () => {
  test.each([579225, 579600])('%s', (total) => {
    let { l, movs } = emitir([mov(total, { honorarios: 30000 })]);
    ({ l, movs } = pagar(movs, l, [['banco', l.totales.ARS.neto]]));
    expect([l.estado, pendiente(l).ARS, saldo(movs, [l])]).toEqual(['Pagada', 0, 0]);
    expect(de(movs, 'banco')).toBe(0);
  });
  test('desde dos cuentas: todas quedan en cero, y "Deshacer pago" las devuelve', () => {
    let { l, movs } = emitir([mov(300000, { cuentaId: 'chica' }), mov(279600, { honorarios: 9000 })]);
    ({ l, movs } = pagar(movs, l, [['banco', 579000]]));
    expect([de(movs, 'banco'), de(movs, 'chica'), saldo(movs, [l])]).toEqual([0, 0, 0]);
    const d = armarDeshacerPago(l, [l], admin);
    const vuelta = movs.filter((m) => m.id !== d.movimientoId && !d.compensaciones.includes(m.id));
    const antes = { ...l, ...d.cambios };
    expect([saldo(vuelta, [antes]), antes.estado, pendiente(antes).ARS]).toEqual([579000, 'Emitida', 579000]);
  });
  test('los honorarios retirables incluyen la diferencia, también cuando no se le paga nada', () => {
    const { l, movs } = emitir([mov(700, { honorarios: 30000 })]);
    expect([l.totales.ARS.neto, saldo(movs, [l]), puedePagar(l, [l], admin)]).toEqual([0, 0, false]);
    expect(honorariosRetirables(movs, cuentas[1])).toBe(30700);
    expect(armarRetiroHonorarios({ cuenta: cuentas[1], monto: 30700, movimientos: movs, usuario: admin, fecha: '2026-12-06', id: 'r' }).monto).toBe(30700);
  });
  test('anulada: sin su ajuste vuelve todo como antes', () => {
    const movs0 = [mov(579225, { honorarios: 30000 })];
    const { l, movs } = emitir(movs0);
    expect(armarAnulacion(l, [l], admin)).toEqual({ estado: 'Anulada' });
    const anulada = { ...l, estado: 'Anulada', anulada: { motivo: 'x' } };
    const sinAjuste = movs.map((m) => (m.origen.tipo === 'ajusteHonorarios' ? { ...m, anulado: { motivo: 'x' } } : m));
    expect([saldo(sinAjuste, [anulada]), honorarios(sinAjuste)]).toEqual([579225, 30000]);
    expect(emitir(sinAjuste, { liquidaciones: [anulada] }).l.totales.ARS.neto).toBe(579000);
  });
  test('si no se le paga nada, lo suyo cuenta como pagado (arreglos incluidos)', () => {
    const movs = [mov(30700), mov(30000, { tipo: 'egreso', origen: 'arreglo' })];
    const { l } = emitir(movs);
    expect(movimientoPagado(movs[1].id, [l])).toBe(true);
  });
  test('una emitida y sin pagar no se ajusta dos veces', () => {
    const primera = emitir([mov(579225, { honorarios: 30000 })]);
    const segunda = emitir([...primera.movs, mov(100600)], { liquidaciones: [primera.l] });
    expect(segunda.l.totales.ARS).toMatchObject({ saldoAnterior: 579000, honorarios: 600, neto: 679000 });
    expect(saldo(segunda.movs, [primera.l, segunda.l])).toBe(679000);
  });
});

describe('dónde se ve la diferencia', () => {
  const detalle = (l, movs) => detalleLiquidacion(l, { movimientos: movs, contratos, propiedades, personas })[0]?.propiedades || [];
  test('en la línea de honorarios del contrato con más honorarios', () => {
    const { l, movs } = emitir([mov(100000, { honorarios: 5000 }), mov(479225, { honorarios: 25000, contractId: 'cB' })]);
    expect(detalle(l, movs).map((g) => [g.direccion, g.honorarios])).toEqual([['Casa A', 5000], ['Casa B', 25225]]);
  });
  test('sin líneas de honorarios queda solo en los totales, sin propiedad inventada', () => {
    const { l, movs } = emitir([mov(12300.5, { tipo: 'egreso', origen: 'gasto', contractId: 'cA' }), mov(20000, { contractId: 'cB' })]);
    expect(l.totales.ARS).toMatchObject({ honorarios: 699.5, neto: 7000 });
    expect(detalle(l, movs).map((g) => [g.direccion, g.honorarios])).toEqual([['Casa A', 0], ['Casa B', 0]]);
  });
});

// emitidas entre el PR #49 y este cambio: guardaron redondeo y aPagar, y la diferencia quedó en el saldo
const antigua = (total, extra = {}) => {
  const aPaga = Math.floor((total + 500) / 1000) * 1000;
  const movs = [mov(total, { honorarios: 30000 })];
  const cero = { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0, saldoAnterior: 0, neto: 0, redondeo: 0, aPagar: 0 };
  const l = {
    id: '1', ownerId: 'ana', numero: 1, fecha: '2026-12-05', estado: 'Emitida', pagos: [], movimientos: movs.map((m) => m.id),
    totales: { ARS: { ...cero, cobrado: total + 30000, honorarios: 30000, neto: total, redondeo: Math.round((aPaga - total) * 100) / 100, aPagar: aPaga }, USD: cero }, ...extra,
  };
  return { l, movs };
};
const NETO = 'Neto a favor del propietario';

describe('las ya emitidas no cambian', () => {
  test('las de antes del redondeo se pagan por su neto', () => {
    const vieja = { id: '1', totales: { ARS: { neto: 579225 }, USD: { neto: 0 } }, pagos: [] };
    expect([aPagar(vieja, 'ARS'), redondeoDe(vieja, 'ARS'), pendiente(vieja).ARS]).toEqual([579225, 0, 579225]);
    expect(renglonesImporte(vieja, 'ARS')).toEqual([[NETO, '$ 579.225']]);
    expect(resumenTotal(vieja, 'ARS')).toEqual([]);
  });
  test('las redondeadas siguen mostrando sus tres renglones, sin resumen, y se pagan por lo redondeado', () => {
    const { l, movs } = antigua(579600);
    expect(renglonesImporte(l, 'ARS')).toEqual([[NETO, '$ 579.600'], ['Redondeo', '+ $ 400'], ['A pagar', '$ 580.000']]);
    expect(resumenTotal(l, 'ARS')).toEqual([]);
    expect(montoPropuesto(l, 'ARS', 579600, 0)).toBe(580000);
    expect(diferenciaPendiente(l, [l], movs)).toBe(null);
    expect(() => pagar(movs, l, [['banco', 580000.01]])).toThrow(/más que lo pendiente/);
    expect(diferenciaPendiente({ ...l, totales: { ...l.totales, ARS: { ...l.totales.ARS, aPagar: 900000 } } }, [l], movs)).toEqual({ ARS: 579600, USD: 0 });
  });
  test('su saldito entra como saldo anterior en la siguiente, que ya redondea para abajo', () => {
    let { l, movs } = antigua(579600);
    ({ l, movs } = pagar(movs, l, [['banco', 580000]]));
    expect(saldo(movs, [l])).toBe(-400);
    expect(de(movs, 'banco')).toBe(-400);
    const segunda = emitir([...movs, mov(100225)], { liquidaciones: [l] });
    expect(segunda.l.totales.ARS).toMatchObject({ saldoAnterior: -400, honorarios: 825, neto: 99000 });
    expect(saldo(segunda.movs, [l, segunda.l])).toBe(99000);
    expect(ajusteAnterior(segunda.l, [l, segunda.l])).toBe(null);
  });
});

describe('Resumen total', () => {
  const pago = (contractId, importe, expensas, servicios, cobros) => ({ id: contractId + '_2026-12', contractId, periodo: '2026-12', importe, expensas, servicios, cobros });
  const emitirEmpleado = (movs, pagos) => emitir(movs, { pagos, usuario: empleado });
  test('separa alquileres, expensas y servicios, reintegros, honorarios ya ajustados y neto', () => {
    const a = mov(513000, { honorarios: 27000, id: 'mA' });
    const b = mov(318000, { honorarios: 15000, contractId: 'cB', id: 'mB' });
    const gasto = mov(12300, { tipo: 'egreso', origen: 'gasto' });
    const arreglo = mov(30000, { tipo: 'egreso', origen: 'arreglo' });
    const pagos = [
      pago('cA', 500000, 30000, 10000, [{ monto: 540000, movimientoId: 'mA' }]),
      pago('cB', 300000, 0, 0, [{ monto: 333000, movimientoId: 'mB', cargos: 33000 }]),
    ];
    const { l } = emitirEmpleado([a, b, gasto, arreglo], pagos);
    expect(l.totales.ARS).toMatchObject({ alquileres: 800000, expensas: 40000, reintegros: 33000, honorarios: 42700, neto: 788000, variosAlquileres: true });
    expect(resumenTotal(l, 'ARS')).toEqual([
      ['Alquileres cobrados', '$ 800.000'], ['Expensas y servicios', '$ 40.000'], ['Reintegros', '$ 33.000'], ['Honorarios', '$ -42.700'],
      ['Gastos', '$ -12.300'], ['Arreglos', '$ -30.000'], [NETO, '$ 788.000'],
    ]);
    const t = l.totales.ARS;
    expect(t.alquileres + t.expensas + t.reintegros - t.honorarios - t.gastos - t.arreglos + t.saldoAnterior).toBe(t.neto);
    expect(resumenTotal(l, 'USD')).toEqual([]);
  });
  test('un pago parcial reparte en proporción, en pesos enteros, y entre los dos cobros del mes', () => {
    const uno = mov(285000, { honorarios: 15000, id: 'm1' });
    const otro = mov(95000, { honorarios: 5000, id: 'm2' });
    const pagos = [pago('cA', 500000, 40000, 0, [{ monto: 300000, movimientoId: 'm1' }, { monto: 100000, movimientoId: 'm2' }])];
    expect(emitirEmpleado([uno, otro], pagos).l.totales.ARS).toMatchObject({ alquileres: 370370, expensas: 29630, reintegros: 0 });
  });
  test('un cobro que no está en los pagos leídos va entero a alquileres', () => {
    expect(emitirEmpleado([mov(95000, { honorarios: 5000 })], []).l.totales.ARS).toMatchObject({ alquileres: 100000, expensas: 0, reintegros: 0 });
  });
  const adelantoDe = (contractId, monto) => ({ ...mov(0, { origen: 'adelanto', contractId }), reparto: [{ titular: 'prop:ana', monto }, { titular: 'adelantos', monto: -monto }], origen: { tipo: 'adelanto', id: '2', detalle: 'Adelanto' } });
  test('solo aparece en la moneda que tiene más de un alquiler', () => {
    const { l } = emitir([mov(100000), mov(200000, { contractId: 'cB' }), mov(500, { cuentaId: 'usd', moneda: 'USD' })]);
    expect(resumenTotal(l, 'ARS')).toEqual([['Alquileres cobrados', '$ 300.000'], [NETO, '$ 300.000']]);
    expect([resumenTotal(l, 'USD'), l.totales.USD.variosAlquileres]).toEqual([[], undefined]);
  });
  test('dos meses de un mismo contrato son un solo alquiler', () => {
    const { l } = emitir([mov(100000), mov(100000)]);
    expect([resumenTotal(l, 'ARS'), l.totales.ARS.variosAlquileres]).toEqual([[], undefined]);
  });
  test('el reintegro que le toca de un alquiler ajeno no cuenta', () => {
    const ajeno = { ...mov(3000, { contractId: 'cX' }), monto: 103000 };
    ajeno.reparto = [{ titular: 'prop:beto', monto: 95000 }, { titular: 'prop:ana', monto: 3000 }, { titular: 'honorarios', monto: 5000 }];
    expect(resumenTotal(emitir([mov(100000), ajeno]).l, 'ARS')).toEqual([]);
  });
  test('solo los renglones que tienen algo, con adelantos (de dos contratos) y saldo anterior', () => {
    const primera = emitir([mov(579000)]);
    const segunda = emitir([...primera.movs, adelantoDe('cA', 1000), adelantoDe('cB', 1000)], { liquidaciones: [primera.l] });
    expect(resumenTotal(segunda.l, 'ARS')).toEqual([['Adelantos', '$ 2.000'], ['Saldo anterior', '$ 579.000'], [NETO, '$ 581.000']]);
  });
});
