import { describe, expect, test } from 'vitest';
import {
  armarCuenta, armarMovimientoCobro, armarSaldoInicial, cambioBloqueado, controlDeshacerCobro, copiaDeMovimiento, cuentasDeCobro, cuentasEnLista, DESHACER_SIN_CUENTA_DEL_ADMIN, figuraEnMovimientos,
  COBRO_DEL_ADMIN, cobroSinCuentaSoloAdmin, filasTitulares, mensajeConfirmarDeshacerSinCuenta, mismosCobros, movimientosDelMes, movimientosParaHonorarios, pideCuenta, porTitular, restaurarCobros, saldoCuenta, motivoSinRestaurar, tandasRestaurar, tandasRevertir, saldoInicialVigente, totalesPorMoneda,
} from '../../src/domain/caja.js';

const mov = (id, cuentaId, tipo, monto, reparto, extra = {}) => ({
  id, cuentaId, moneda: 'ARS', tipo, monto, fecha: '2026-12-01',
  reparto: reparto.map(([titular, m]) => ({ titular, monto: m })), origen: { tipo: 'cobro', id }, ...extra,
});

// Ejemplo del diseño (sección 4): propietaria Ana, honorarios 5%
const ejemplo = [
  mov('m1', 'banco', 'ingreso', 540000, [['prop:ana', 513000], ['honorarios', 27000]]),
  mov('m2', 'chica', 'ingreso', 300000, [['prop:ana', 285000], ['honorarios', 15000]]),
  mov('m3', 'billetera', 'egreso', 12000, [['prop:ana', 12000]]),
  mov('m4', 'banco', 'egreso', 30000, [['prop:ana', 30000]]),
];

describe('saldos', () => {
  test('saldo de cada cuenta: ingresos menos egresos', () => {
    expect(saldoCuenta(ejemplo, 'banco')).toBe(510000);
    expect(saldoCuenta(ejemplo, 'chica')).toBe(300000);
    expect(saldoCuenta(ejemplo, 'billetera')).toBe(-12000);
    expect(saldoCuenta(ejemplo, 'otra')).toBe(0);
  });
  test('lo de cada titular en cada cuenta', () => {
    expect(porTitular(ejemplo, 'banco')).toEqual([{ titular: 'prop:ana', monto: 483000 }, { titular: 'honorarios', monto: 27000 }]);
    expect(porTitular(ejemplo, 'billetera')).toEqual([{ titular: 'prop:ana', monto: -12000 }]);
  });
  test('los anulados no cuentan', () => {
    const con = [...ejemplo, mov('x', 'banco', 'ingreso', 999, [['sinAsignar', 999]], { anulado: { por: 'a' } })];
    expect(saldoCuenta(con, 'banco')).toBe(510000);
    expect(porTitular(con, 'banco').map((f) => f.titular)).toEqual(['prop:ana', 'honorarios']);
  });
  test('un titular que quedó en cero no aparece', () => {
    const l = [mov('a', 'c', 'ingreso', 100, [['prop:ana', 100]]), mov('b', 'c', 'egreso', 100, [['prop:ana', 100]])];
    expect(porTitular(l, 'c')).toEqual([]);
  });
  test('los centavos no dejan restos de redondeo', () => {
    const l = [mov('a', 'c', 'ingreso', 0.1, [['prop:ana', 0.1]]), mov('b', 'c', 'ingreso', 0.2, [['prop:ana', 0.2]]), mov('d', 'c', 'egreso', 0.3, [['prop:ana', 0.3]])];
    expect(saldoCuenta(l, 'c')).toBe(0);
    expect(porTitular(l, 'c')).toEqual([]);
  });
  test('la fila Honorarios solo la ve el administrador', () => {
    expect(filasTitulares(ejemplo, 'banco', true).map((f) => f.titular)).toEqual(['prop:ana', 'honorarios']);
    expect(filasTitulares(ejemplo, 'banco', false).map((f) => f.titular)).toEqual(['prop:ana']);
  });
  test('totales por moneda, sin mezclar pesos y dólares', () => {
    const cuentas = [{ id: 'banco', moneda: 'ARS' }, { id: 'chica', moneda: 'ARS' }, { id: 'billetera', moneda: 'ARS' }, { id: 'usd', moneda: 'USD' }];
    const l = [...ejemplo, mov('u', 'usd', 'ingreso', 200, [['sinAsignar', 200]], { moneda: 'USD' })];
    expect(totalesPorMoneda(cuentas, l)).toEqual({ ARS: 798000, USD: 200 });
  });
});

describe('lista de cuentas', () => {
  const cuentas = [
    { id: 'b', nombre: 'B', orden: 2, activa: true },
    { id: 'a', nombre: 'A', orden: 1, activa: true },
    { id: 'vieja', nombre: 'Vieja', orden: 3, activa: false },
    { id: 'billetera', nombre: 'Con saldo', orden: 4, activa: false },
  ];
  test('activas en orden; una desactivada solo aparece si todavía tiene saldo', () => {
    expect(cuentasEnLista(cuentas, ejemplo).map((c) => c.id)).toEqual(['a', 'b', 'billetera']);
  });
});

describe('movimientos del mes', () => {
  const l = [
    mov('v', 'c', 'ingreso', 1, [['sinAsignar', 1]], { fecha: '2026-11-30' }),
    mov('a', 'c', 'ingreso', 1, [['sinAsignar', 1]], { fecha: '2026-12-01' }),
    mov('b', 'c', 'ingreso', 1, [['sinAsignar', 1]], { fecha: '2026-12-20', anulado: { por: 'x' } }),
    mov('o', 'otra', 'ingreso', 1, [['sinAsignar', 1]]),
  ];
  test('los de esa cuenta y ese mes, el más nuevo primero, incluidos los anulados', () => {
    expect(movimientosDelMes(l, 'c', '2026-12').map((m) => m.id)).toEqual(['b', 'a']);
  });
});

describe('cuentas', () => {
  test('efectivo se deduce del tipo', () => {
    const base = { nombre: ' Caja ', moneda: 'ARS', soloAdmin: false, activa: true };
    expect(armarCuenta({ ...base, tipo: 'efectivo' })).toEqual({ nombre: 'Caja', tipo: 'efectivo', efectivo: true, moneda: 'ARS', soloAdmin: false, activa: true });
    expect(armarCuenta({ ...base, tipo: 'banco' }).efectivo).toBe(false);
  });
  test('pide nombre, tipo y moneda válidos', () => {
    expect(() => armarCuenta({ nombre: ' ', tipo: 'banco', moneda: 'ARS' })).toThrow('nombre');
    expect(() => armarCuenta({ nombre: 'X', tipo: 'otro', moneda: 'ARS' })).toThrow('tipo');
    expect(() => armarCuenta({ nombre: 'X', tipo: 'banco', moneda: 'EUR' })).toThrow('moneda');
  });
  test('con movimientos no se cambia la moneda ni "solo administrador"', () => {
    const antes = { moneda: 'ARS', soloAdmin: false, nombre: 'A' };
    expect(cambioBloqueado(antes, { ...antes, nombre: 'B' }, true)).toBe(null);
    expect(cambioBloqueado(antes, { ...antes, moneda: 'USD' }, true)).toContain('moneda');
    expect(cambioBloqueado(antes, { ...antes, soloAdmin: true }, true)).toContain('administrador');
    expect(cambioBloqueado(antes, { ...antes, moneda: 'USD', soloAdmin: true }, false)).toBe(null);
  });
});

describe('saldo inicial', () => {
  const cuenta = { id: 'g', moneda: 'USD', soloAdmin: true };
  test('arma el ingreso a "sin asignar" con la moneda y el soloAdmin de la cuenta', () => {
    expect(armarSaldoInicial({ cuenta, monto: 1500.5, fecha: '2026-12-01', uid: 'a1' })).toEqual({
      cuentaId: 'g', moneda: 'USD', tipo: 'ingreso', monto: 1500.5, fecha: '2026-12-01',
      reparto: [{ titular: 'sinAsignar', monto: 1500.5 }], origen: { tipo: 'saldoInicial', id: 'g', detalle: 'Saldo inicial' },
      soloAdmin: true, creadoPor: 'a1',
    });
  });
  test('pide fecha de arranque y un monto positivo', () => {
    expect(() => armarSaldoInicial({ cuenta, monto: 100, fecha: '', uid: 'a1' })).toThrow('fecha de arranque');
    expect(() => armarSaldoInicial({ cuenta, monto: 0, fecha: '2026-12-01', uid: 'a1' })).toThrow('mayor que cero');
    expect(() => armarSaldoInicial({ cuenta, monto: -5, fecha: '2026-12-01', uid: 'a1' })).toThrow('mayor que cero');
  });
  test('el vigente de una cuenta es el que no está anulado', () => {
    const si = (id, extra) => mov(id, 'g', 'ingreso', 1, [['sinAsignar', 1]], { origen: { tipo: 'saldoInicial', id: 'g' }, ...extra });
    expect(saldoInicialVigente([si('viejo', { anulado: { por: 'a' } }), si('nuevo')], 'g').id).toBe('nuevo');
    expect(saldoInicialVigente([si('viejo', { anulado: { por: 'a' } })], 'g')).toBe(null);
    expect(saldoInicialVigente(ejemplo, 'banco')).toBe(null);
  });
});

// ---------- cobro con cuenta (Etapa 2) ----------
const banco = { id: 'banco', moneda: 'ARS', soloAdmin: false };
const contrato = { id: 'c1', propertyId: 'pr1', ownerId: 'ana', moneda: 'ARS', honorarios: { tipo: 'porcentaje', valor: 5 } };
const cobro = (extra = {}) => armarMovimientoCobro({
  contrato, pago: { id: 'c1_2026-11', periodo: '2026-11', cobros: [] }, monto: 540000, fecha: '2026-12-02', cuenta: banco,
  propiedad: { direccion: 'Calle Falsa 123' }, propietario: { nombre: 'Ana', apellido: 'Ejemplo' }, uid: 'u1', ...extra,
});
const partes = (m) => Object.fromEntries(m.reparto.map((r) => [r.titular, r.monto]));
const sumaCentavos = (m) => m.reparto.reduce((s, r) => s + Math.round(r.monto * 100), 0);

describe('movimiento de un cobro', () => {
  test('honorarios en porcentaje sobre lo cobrado, y el resto al propietario del contrato', () => {
    expect(cobro()).toEqual({
      cuentaId: 'banco', moneda: 'ARS', tipo: 'ingreso', monto: 540000, fecha: '2026-12-02', soloAdmin: false, creadoPor: 'u1',
      reparto: [{ titular: 'prop:ana', monto: 513000 }, { titular: 'honorarios', monto: 27000 }],
      origen: { tipo: 'cobro', id: 'c1_2026-11', detalle: 'Alquiler noviembre 2026 – Calle Falsa 123 – Ana Ejemplo' },
      propertyId: 'pr1', contractId: 'c1', periodo: '2026-11',
    });
  });
  test('sin esquema de honorarios cargado se usa el 5%', () => {
    expect(partes(cobro({ contrato: { ...contrato, honorarios: undefined }, monto: 1000 }))).toEqual({ 'prop:ana': 950, honorarios: 50 });
  });
  test('pago parcial: honorarios solo sobre lo cobrado, redondeados', () => {
    expect(partes(cobro({ monto: 100010 }))).toEqual({ 'prop:ana': 95009, honorarios: 5001 });
  });
  test('con centavos, la suma del reparto da exacto el monto', () => {
    [0.3, 1000.1, 333333.33, 99.99].forEach((monto) => {
      const m = cobro({ monto });
      expect(m.monto).toBe(monto);
      expect(sumaCentavos(m)).toBe(Math.round(monto * 100));
    });
  });
  test('en dólares: moneda del contrato', () => {
    const m = cobro({ contrato: { ...contrato, moneda: 'USD' }, cuenta: { id: 'usd', moneda: 'USD', soloAdmin: false }, monto: 1200 });
    expect(m).toMatchObject({ moneda: 'USD', soloAdmin: false, cuentaId: 'usd' });
    expect(partes(m)).toEqual({ 'prop:ana': 1140, honorarios: 60 });
  });
  test('rechaza una cuenta solo del administrador', () => {
    expect(() => cobro({ cuenta: { id: 'grande', moneda: 'ARS', soloAdmin: true } })).toThrow(/solo del administrador/);
  });
  test('rechaza una cuenta de otra moneda', () => {
    expect(() => cobro({ cuenta: { id: 'usd', moneda: 'USD', soloAdmin: false } })).toThrow('moneda');
  });
  // fijo 50.000: cada cobro del mes descuenta lo que falta para completarlo
  const fijo = { ...contrato, honorarios: { tipo: 'fijo', valor: 50000 } };
  const conCobros = (...ids) => ({ id: 'c1_2026-11', periodo: '2026-11', cobros: ids.map((movimientoId) => ({ monto: 1, movimientoId })) });
  const previo = (id, honorarios, extra = {}) => ({ id, reparto: [{ titular: 'prop:ana', monto: 1 }, { titular: 'honorarios', monto: honorarios }], ...extra });
  test('honorarios fijos: pagos de 30.000 y 40.000 descuentan 30.000 y 20.000', () => {
    const primero = cobro({ contrato: fijo, monto: 30000 });
    expect(primero.reparto).toEqual([{ titular: 'honorarios', monto: 30000 }]);
    const segundo = cobro({ contrato: fijo, monto: 40000, pago: conCobros('m1'), previos: [{ ...primero, id: 'm1' }] });
    expect(partes(segundo)).toEqual({ 'prop:ana': 20000, honorarios: 20000 });
  });
  test('con el fijo ya completo, el resto es todo del propietario', () => {
    const m = cobro({ contrato: fijo, monto: 10000, pago: conCobros('m1', 'm2'), previos: [previo('m1', 30000), previo('m2', 20000)] });
    expect(m.reparto).toEqual([{ titular: 'prop:ana', monto: 10000 }]);
  });
  test('un cobro anulado no cuenta: el siguiente vuelve a completar lo que falta', () => {
    const anulado = { anulado: { por: 'a' } };
    expect(partes(cobro({ contrato: fijo, monto: 40000, pago: conCobros('m1'), previos: [previo('m1', 30000, anulado)] }))).toEqual({ honorarios: 40000 });
    const enElMedio = cobro({ contrato: fijo, monto: 100000, pago: conCobros('m1', 'm2', 'm3'), previos: [previo('m1', 10000), previo('m2', 30000, anulado), previo('m3', 5000)] });
    expect(partes(enElMedio)).toEqual({ 'prop:ana': 65000, honorarios: 35000 });
  });
  test('un pago a cuenta anterior sin movimiento no descontó nada', () => {
    const m = cobro({ contrato: fijo, monto: 100000, pago: { id: 'c1_2026-11', periodo: '2026-11', cobros: [{ monto: 50000 }] } });
    expect(partes(m)).toEqual({ 'prop:ana': 50000, honorarios: 50000 });
  });
  test('si falta un movimiento anterior no calcula a ciegas', () => {
    expect(() => cobro({ contrato: fijo, monto: 40000, pago: conCobros('m1') })).toThrow('movimiento');
  });
  test('solo los honorarios fijos necesitan los movimientos anteriores', () => {
    const cobros = [{ monto: 1 }, { monto: 1, movimientoId: 'm1' }];
    expect(movimientosParaHonorarios(fijo, cobros)).toEqual(['m1']);
    expect(movimientosParaHonorarios(contrato, cobros)).toEqual([]);
    expect(movimientosParaHonorarios({ ...fijo, ownerId: '' }, cobros)).toEqual([]);
    expect(partes(cobro({ monto: 1000, pago: conCobros('m1') }))).toEqual({ 'prop:ana': 950, honorarios: 50 });
  });
  test('honorarios fijos nunca más que lo cobrado, sin fila del propietario en cero', () => {
    const m = cobro({ contrato: { ...contrato, honorarios: { tipo: 'fijo', valor: 40000 } }, monto: 30000 });
    expect(m.reparto).toEqual([{ titular: 'honorarios', monto: 30000 }]);
  });
  test('contrato sin propietario: todo a "sin asignar", sin honorarios', () => {
    const m = cobro({ contrato: { ...contrato, ownerId: '' }, propietario: undefined });
    expect(m.reparto).toEqual([{ titular: 'sinAsignar', monto: 540000 }]);
    expect(m.origen.detalle).toBe('Alquiler noviembre 2026 – Calle Falsa 123 – sin propietario');
  });
});

describe('cuándo y en qué cuenta se cobra', () => {
  test('pide cuenta solo con fecha de arranque y pago de ese día en adelante', () => {
    expect(pideCuenta(undefined, '2026-12-05')).toBe(false);
    expect(pideCuenta('2026-12-01', '2026-11-30')).toBe(false);
    expect(pideCuenta('2026-12-01', '2026-12-01')).toBe(true);
    expect(pideCuenta('2026-12-01', '2027-01-15')).toBe(true);
  });
  const c = (id, tipo, extra = {}) => ({ id, nombre: id, tipo, efectivo: tipo === 'efectivo', moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
  const cuentas = [c('banco', 'banco'), c('billetera', 'billetera'), c('chica', 'efectivo'), c('grande', 'efectivo', { soloAdmin: true }), c('vieja', 'banco', { activa: false }), c('usd', 'banco', { moneda: 'USD' })];
  const ids = (rol, medio, moneda) => cuentasDeCobro(cuentas, { rol, activo: true }, medio, moneda).map((x) => x.id).sort();
  test('efectivo: cajas activas que el usuario ve; transferencia: bancos y billeteras activas', () => {
    expect(ids('admin', 'Efectivo', 'ARS')).toEqual(['chica']);
    expect(ids('empleado', 'Efectivo', 'ARS')).toEqual(['chica']);
    expect(ids('empleado', 'Transferencia', 'ARS')).toEqual(['banco', 'billetera']);
  });
  test('solo de la moneda del contrato', () => {
    expect(ids('admin', 'Transferencia', 'USD')).toEqual(['usd']);
    expect(ids('admin', 'Efectivo', 'USD')).toEqual([]);
  });
});

describe('copia de un movimiento anulado (restaurar un cobro)', () => {
  test('mismos datos, sin id ni marcas, a nombre de quien restaura', () => {
    const original = { ...cobro(), id: 'm1', creadoEn: 'x', actualizadoPor: 'z', actualizadoEn: 'y', anulado: { por: 'z' } };
    expect(copiaDeMovimiento(original, 'u2')).toEqual({ ...cobro(), creadoPor: 'u2' });
  });
});

describe('persona en movimientos', () => {
  const movs = [{ reparto: [{ titular: 'prop:ana', monto: 1 }] }, { reparto: [{ titular: 'honorarios', monto: 1 }], anulado: { por: 'a' } }, { reparto: [{ titular: 'prop:beto', monto: 1 }], anulado: { por: 'a' } }, {}];
  test('figura quien tiene una parte en algún movimiento, anulado también', () => {
    expect(figuraEnMovimientos(movs, 'ana')).toBe(true);
    expect(figuraEnMovimientos(movs, 'beto')).toBe(true);
    expect(figuraEnMovimientos(movs, 'carla')).toBe(false);
  });
});

describe('cobros guardados', () => {
  const pago = { pagado: 300, cobros: [{ fecha: '2026-12-02', monto: 300, movimientoId: 'm1' }] };
  test('detecta que el cobro cambió desde que se abrió la ventana', () => {
    expect(mismosCobros(null, { nuevo: true })).toBe(true);
    expect(mismosCobros({ ...pago }, pago)).toBe(true);
    expect(mismosCobros(pago, { nuevo: true })).toBe(false);
    expect(mismosCobros({ pagado: 300, cobros: [{ ...pago.cobros[0], movimientoId: 'otro' }] }, pago)).toBe(false);
  });
  test('al restaurar, cada cobro anulado apunta a una copia nueva de su movimiento', () => {
    const cobros = [{ monto: 100 }, { monto: 200, movimientoId: 'm1', cuentaId: 'banco' }, { monto: 50, movimientoId: 'ya', cuentaId: 'banco' }];
    const r = restaurarCobros(cobros, [{ id: 'm1', monto: 200, anulado: { por: 'a' } }], 'u2', () => 'nuevo1');
    expect(r.cobros).toEqual([{ monto: 100 }, { monto: 200, movimientoId: 'nuevo1', cuentaId: 'banco' }, { monto: 50, movimientoId: 'ya', cuentaId: 'banco' }]);
    expect(r.nuevos).toEqual([{ id: 'nuevo1', data: { monto: 200, creadoPor: 'u2' } }]);
  });
  test('no restaura un cobro que había entrado en una cuenta solo del administrador', () => {
    const cobros = [{ monto: 200, movimientoId: 'm1', cuentaId: 'grande' }];
    expect(() => restaurarCobros(cobros, [{ id: 'm1', monto: 200, soloAdmin: true }], 'u2', () => 'n')).toThrow(/solo del administrador/);
  });
});

describe('cobros de un mes en tandas (las reglas admiten hasta 6 por escritura)', () => {
  const cobros = Array.from({ length: 12 }, (_, i) => ({ fecha: '2026-12-02', monto: 100.1, medio: 'Efectivo', movimientoId: 'm' + i }));
  const prev = { estado: 'Pagado', pagado: 1300, fechaPago: '2026-12-02', medio: 'Efectivo', cobros };
  const pendiente = { estado: 'Pendiente', pagado: 0, cobros: [] };
  test('revertir: una sola escritura hasta 6 cobros', () => {
    expect(tandasRevertir(cobros.slice(0, 6), pendiente)).toEqual([{ pago: pendiente, quitados: cobros.slice(0, 6), queda: 0 }]);
    expect(tandasRevertir([], pendiente)).toEqual([{ pago: pendiente, quitados: [], queda: 0 }]);
  });
  test('revertir 12: desde el final, y en el medio queda a medio pagar', () => {
    const t = tandasRevertir(cobros, pendiente);
    expect(t.map((x) => x.queda)).toEqual([6, 0]);
    expect(t[0].quitados).toEqual(cobros.slice(6));
    expect(t[0].pago).toEqual({ estado: 'Parcial', pagado: 600.6, fechaPago: '2026-12-02', medio: 'Efectivo', cobros: cobros.slice(0, 6) });
  });
  test('con un piso no se tocan los primeros (los de la firma)', () => {
    const quedan = { estado: 'Parcial', pagado: 200.2, cobros: cobros.slice(0, 2) };
    const t = tandasRevertir(cobros, quedan, 2);
    expect(t.map((x) => x.queda)).toEqual([6, 2]);
    expect(t[1]).toEqual({ pago: quedan, quitados: cobros.slice(2, 6), queda: 2 });
    expect(tandasRevertir(cobros.slice(0, 3), quedan, 2)).toEqual([{ pago: quedan, quitados: [cobros[2]], queda: 2 }]);
  });
  test('restaurar: desde el principio, y el estado original solo en la última', () => {
    const t = tandasRestaurar(prev, 0);
    expect(t.map((x) => x.pago.cobros.length)).toEqual([6, 12]);
    expect(t[0].pago.estado).toBe('Parcial');
    expect(t[1].pago).toEqual(prev);
    expect(t.map((x) => x.agregados.length)).toEqual([6, 6]);
    expect(tandasRestaurar(prev, 6)).toEqual([{ pago: prev, agregados: cobros.slice(6) }]);
    expect(tandasRestaurar({ ...prev, cobros: [] }, 0)).toEqual([{ pago: { ...prev, cobros: [] }, agregados: [] }]);
  });
  test('con caja configurada, un cobro sin cuenta solo lo carga el administrador', () => {
    const admin = { rol: 'admin', activo: true };
    const empleado = { rol: 'empleado', activo: true };
    expect(cobroSinCuentaSoloAdmin(null, empleado)).toBe(false);
    expect(cobroSinCuentaSoloAdmin({ fechaArranque: '2026-12-01' }, empleado)).toBe(true);
    expect(cobroSinCuentaSoloAdmin({}, empleado)).toBe(true);
    expect(cobroSinCuentaSoloAdmin({ fechaArranque: '2026-12-01' }, admin)).toBe(false);
    expect(motivoSinRestaurar([{ fecha: '2026-11-30' }], [], '2026-12-01', true)).toBe(COBRO_DEL_ADMIN);
    expect(motivoSinRestaurar([{ fecha: '2026-12-02' }], [], '2026-12-01', true)).toMatch(/anterior a la caja/);
    expect(motivoSinRestaurar([{ fecha: '2026-12-02', movimientoId: 'm1' }], [{ id: 'm1' }], '2026-12-01', true)).toBe(null);
  });
  test('no se restaura lo que la base va a rechazar', () => {
    const anulados = [{ id: 'm1' }];
    expect(motivoSinRestaurar([{ fecha: '2026-12-02', movimientoId: 'm1' }], anulados, '2026-12-01')).toBe(null);
    expect(motivoSinRestaurar([{ fecha: '2026-11-30' }], [], '2026-12-01')).toBe(null);
    expect(motivoSinRestaurar([{ fecha: '2026-12-02' }], [], undefined)).toBe(null);
    expect(motivoSinRestaurar([{ fecha: '2026-12-02' }], [], '2026-12-01')).toMatch(/anterior a la caja/);
    expect(motivoSinRestaurar([{ fecha: '2026-12-02', movimientoId: 'viejo' }], anulados, '2026-12-01')).toMatch(/ya estaba anulado/);
  });
  test('controlDeshacerCobro y mensaje de confirmación para cobros sin cuenta', () => {
    const admin = { rol: 'admin', activo: true };
    const emp = { rol: 'empleado', activo: true };
    const caja = { fechaArranque: '2026-12-01' };
    const sinMov = { periodo: '2026-11', moneda: 'ARS', cobros: [{ monto: 100000 }] };
    const mixto = { periodo: '2026-12', moneda: 'ARS', cobros: [{ monto: 50000 }, { monto: 50000, movimientoId: 'm1' }] };
    const conMov = { periodo: '2026-12', moneda: 'ARS', cobros: [{ monto: 100000, movimientoId: 'm1' }] };
    const viejoSinLista = { periodo: '2026-10', moneda: 'USD', pagado: 500.5 };

    expect(controlDeshacerCobro({ pago: sinMov, caja: null, cajaLista: false, errorCaja: false, usuario: admin }).accion).toBe('bloquear');
    expect(controlDeshacerCobro({ pago: conMov, caja, cajaLista: true, errorCaja: true, usuario: admin }).accion).toBe('bloquear');
    expect(controlDeshacerCobro({ pago: sinMov, caja: null, cajaLista: true, errorCaja: false, usuario: emp })).toEqual({ accion: 'seguir' });
    expect(controlDeshacerCobro({ pago: conMov, caja, cajaLista: true, errorCaja: false, usuario: emp })).toEqual({ accion: 'seguir' });
    expect(controlDeshacerCobro({ pago: sinMov, caja, cajaLista: true, errorCaja: false, usuario: emp })).toEqual({ accion: 'bloquear', aviso: DESHACER_SIN_CUENTA_DEL_ADMIN });
    expect(controlDeshacerCobro({ pago: mixto, caja, cajaLista: true, errorCaja: false, usuario: emp })).toEqual({ accion: 'bloquear', aviso: DESHACER_SIN_CUENTA_DEL_ADMIN });
    expect(controlDeshacerCobro({ pago: sinMov, caja, cajaLista: true, errorCaja: false, usuario: admin })).toEqual({ accion: 'confirmar' });
    expect(controlDeshacerCobro({ pago: mixto, caja, cajaLista: true, errorCaja: false, usuario: admin })).toEqual({ accion: 'confirmar' });
    expect(controlDeshacerCobro({ pago: viejoSinLista, caja, cajaLista: true, errorCaja: false, usuario: emp }).accion).toBe('bloquear');

    const msg = mensajeConfirmarDeshacerSinCuenta({ pago: viejoSinLista, inquilino: 'Juan Prueba', moneda: 'USD' });
    expect(msg).toContain('Juan Prueba');
    expect(msg).toContain('octubre 2026');
    expect(msg).toContain('US$ 500,50');
  });
});
