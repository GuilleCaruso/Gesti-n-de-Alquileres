import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  estado: null,
  leer: vi.fn(),
  guardarCobro: vi.fn(),
  actualizar: vi.fn(),
  guardar: vi.fn(),
  nuevoId: vi.fn(() => 'nuevo-id'),
  liquidacionesCon: vi.fn(async () => []),
}));

vi.mock('../../src/services/datos.js', () => ({
  datos: () => mocks.estado,
  leer: mocks.leer,
  guardarCobro: mocks.guardarCobro,
  actualizar: mocks.actualizar,
  guardar: mocks.guardar,
  nuevoId: mocks.nuevoId,
  liquidacionesCon: mocks.liquidacionesCon,
}));

import { importesDelContrato, importesDistintos } from '../../src/domain/consultas.js';
import { alDeshacer, contratoAlDeshacer, loDeAntes } from '../../src/domain/deshacer-cobro.js';
import { crearCobros } from '../../src/services/cobros.js';

const ADMIN = { uid: 'admin', rol: 'admin', activo: true };
const CONTRATO = { id: 'c1', numero: '10', tenantId: 't1', ownerId: 'o1', moneda: 'ARS', inicio: '2026-01-01', fin: '2027-12-31', alquilerActual: 300000, historial: [], expensas: { aplica: false, monto: 0 }, serviciosMes: 0 };
const EMPLEADO = { uid: 'emp', rol: 'empleado', activo: true };

function crearEstado(extra = {}) {
  return {
    personas: [{ id: 't1', nombre: 'Juan', apellido: 'Prueba' }, { id: 'o1', nombre: 'Ana', apellido: 'Ejemplo' }],
    contratos: [CONTRATO],
    cuentas: [{ id: 'banco', nombre: 'Banco A', moneda: 'ARS', soloAdmin: false }],
    cuentasListas: true,
    caja: { fechaArranque: '2026-12-01' },
    cajaLista: true,
    errorCaja: false,
    cargosListos: true,
    cargos: { gastos: [], arreglos: [] },
    ...extra,
  };
}

function crearEntorno() {
  const avisos = [];
  const ventanas = [];
  const aviso = vi.fn((msg) => avisos.push(msg));
  const ventana = vi.fn((d, vista, alConfirmar) => ventanas.push({ vista, si: (eleccion) => alConfirmar({ opcion: 'ultimo', segun: 'antes', ...eleccion }) }));
  const intentar = vi.fn(async (fn, msgOk) => {
    await fn();
    if (msgOk) aviso(msgOk);
    return true;
  });
  const { deshacer } = crearCobros({ aviso, intentar, ventana });
  return { avisos, ventanas, aviso, ventana, intentar, deshacer };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.estado = crearEstado();
  mocks.guardarCobro.mockResolvedValue(undefined);
});

describe('deshacer cobros sin cuenta de caja', () => {
  const sinCuenta = {
    id: 'c1_2026-11', contractId: 'c1', periodo: '2026-11', moneda: 'ARS', importe: 300000, pagado: 300000, estado: 'Pagado',
    cobros: [{ fecha: '2026-11-25', monto: 300000, medio: 'Efectivo' }],
  };
  const mixto = {
    id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', moneda: 'ARS', importe: 300000, pagado: 300000, estado: 'Pagado',
    cobros: [
      { fecha: '2026-11-28', monto: 100000, medio: 'Efectivo' },
      { fecha: '2026-12-05', monto: 200000, medio: 'Transferencia', cuentaId: 'banco', movimientoId: 'm1' },
    ],
  };
  const conCuenta = {
    id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', moneda: 'ARS', importe: 300000, pagado: 300000, estado: 'Pagado',
    cobros: [{ fecha: '2026-12-05', monto: 300000, medio: 'Transferencia', cuentaId: 'banco', movimientoId: 'm1' }],
  };

  // la base: el mes, el contrato, los movimientos (con su autor) y los usuarios
  const base = (pago, { autor = EMPLEADO.uid, contrato = CONTRATO, creadoEn = new Date() } = {}) => mocks.leer.mockImplementation(async (col, id) => ({
    pagos: pago, contratos: contrato, movimientos: { id, creadoPor: autor, creadoEn, moneda: 'ARS', reparto: [{ titular: 'prop:o1', monto: 190000 }, { titular: 'honorarios', monto: 10000 }] }, usuarios: { nombre: 'Otra Persona' },
  })[col]);

  test('con caja configurada, el empleado no puede deshacer un cobro sin movimiento: la ventana dice quién puede', async () => {
    for (const pago of [sinCuenta, mixto]) {
      const { deshacer, ventanas } = crearEntorno();
      base(pago);
      await deshacer(mocks.estado, EMPLEADO, pago);
      const v = ventanas[0].vista;
      expect((v.todos || v.ultimo).motivo).toMatch(/administrador/);
      expect(mocks.guardarCobro).not.toHaveBeenCalled();
    }
  });

  test('el empleado no deshace lo que cargó otro ni lo de otro día, y ve por qué; aunque confirme, no escribe', async () => {
    const casos = [[{ autor: 'otro' }, /Lo cargó Otra Persona.*administrador/], [{ creadoEn: new Date('2026-01-01T12:00:00Z') }, /otro día.*administrador/]];
    for (const [extra, texto] of casos) {
      const { deshacer, ventanas, avisos } = crearEntorno();
      base(conCuenta, extra);
      await deshacer(mocks.estado, EMPLEADO, conCuenta);
      expect(ventanas[0].vista.ultimo.motivo).toMatch(texto);
      await ventanas[0].si();
      expect(mocks.guardarCobro).not.toHaveBeenCalled();
      expect(avisos.some((m) => /administrador/.test(m))).toBe(true);
    }
  });

  test('lo que entró en una cuenta reservada no se lee ni lo deshace el empleado', async () => {
    mocks.estado = crearEstado({ cuentas: [] });
    const { deshacer, ventanas } = crearEntorno();
    base(conCuenta);
    await deshacer(mocks.estado, EMPLEADO, conCuenta);
    expect(ventanas[0].vista.ultimo.motivo).toMatch(/administrador/);
    expect(mocks.leer).not.toHaveBeenCalledWith('movimientos', 'm1');
  });

  test('siempre pregunta antes, también con todo en cuentas o sin la caja configurada', async () => {
    for (const [caja, pago] of [[{ fechaArranque: '2026-12-01' }, conCuenta], [null, sinCuenta]]) {
      vi.clearAllMocks();
      mocks.estado = crearEstado({ caja });
      const { deshacer, ventanas } = crearEntorno();
      base(pago);
      await deshacer(mocks.estado, EMPLEADO, pago);
      expect(mocks.guardarCobro).not.toHaveBeenCalled();
      expect(ventanas[0].vista.ultimo.motivo).toBe(null);
      await ventanas[0].si();
      expect(mocks.guardarCobro).toHaveBeenCalledTimes(1);
    }
  });

  test('en un mes con dos pagos se quita solo el último o todos', async () => {
    for (const [opcion, queda] of [['ultimo', 1], ['todos', 0]]) {
      vi.clearAllMocks();
      const { deshacer, ventanas } = crearEntorno();
      base(mixto);
      await deshacer(mocks.estado, ADMIN, mixto);
      expect(ventanas[0].vista.pagos).toHaveLength(2);
      await ventanas[0].si({ opcion });
      expect(mocks.guardarCobro).toHaveBeenCalledTimes(1);
      expect(mocks.guardarCobro.mock.calls[0][0]).toMatchObject({ pagoId: mixto.id, anular: ['m1'], pago: { estado: queda ? 'Parcial' : 'Pendiente', pagado: queda ? 100000 : 0, cobros: mixto.cobros.slice(0, queda) } });
    }
  });

  test('si todavía no se leyó la configuración de caja (o falló), no deshace y avisa', async () => {
    for (const extra of [{ cajaLista: false, caja: null }, { cajaLista: true, errorCaja: true, caja: null }]) {
      mocks.estado = crearEstado(extra);
      for (const usuario of [ADMIN, EMPLEADO]) {
        vi.clearAllMocks();
        const { deshacer, avisos, ventana } = crearEntorno();
        base(sinCuenta);
        await deshacer(mocks.estado, usuario, sinCuenta);
        expect(mocks.guardarCobro).not.toHaveBeenCalled();
        expect(ventana).not.toHaveBeenCalled();
        expect(avisos.some((m) => /configuración de caja/i.test(m))).toBe(true);
      }
    }
  });

  test('si el cobro o el contrato cambiaron con la ventana abierta, no revierte y avisa', async () => {
    const cambiado = { ...sinCuenta, pagado: 400000, cobros: [...sinCuenta.cobros, { fecha: '2026-11-26', monto: 100000, medio: 'Efectivo' }] };
    const nuevo = { ...sinCuenta, cobros: [{ ...sinCuenta.cobros[0], importeAntes: 300000, expensasAntes: 0, serviciosAntes: 0, contratoAntes: { expensas: { aplica: false, monto: 0 }, serviciosMes: 0 }, contratoDespues: { expensas: { aplica: true, monto: 77 }, serviciosMes: 0 } }] };
    const con77 = { ...CONTRATO, expensas: { aplica: true, monto: 77 } };
    for (const [antes, despues] of [[[sinCuenta], [cambiado]], [[nuevo, { contrato: con77 }], [nuevo, { contrato: { ...CONTRATO, expensas: { aplica: true, monto: 88 } } }]]]) {
      const { deshacer, ventanas, avisos } = crearEntorno();
      base(...antes);
      await deshacer(mocks.estado, ADMIN, antes[0]);
      base(...despues);
      await ventanas[0].si();
      expect(mocks.guardarCobro).not.toHaveBeenCalled();
      expect(avisos.some((m) => /cambió el cobro/i.test(m))).toBe(true);
    }
  });

  test('si el cobro ya no existe en la base, avisa y no escribe nada', async () => {
    const { deshacer, avisos } = crearEntorno();
    base(null);
    await deshacer(mocks.estado, EMPLEADO, conCuenta);
    expect(mocks.guardarCobro).not.toHaveBeenCalled();
    expect(avisos.some((m) => /ya no está registrado/i.test(m))).toBe(true);
  });
});

describe('todo vuelve a como estaba', () => {
  const HOY = '2026-12-15';
  const nada = { expensas: { aplica: false, monto: 0 }, serviciosMes: 0 };
  const con = (monto, serviciosMes = 0) => ({ expensas: { aplica: monto > 0, monto }, serviciosMes });
  const contrato = { ...CONTRATO, alquilerActual: 495000 };
  const mes = (extra) => ({ id: 'c1_2026-11', contractId: 'c1', periodo: '2026-11', moneda: 'ARS', importe: 495000, expensas: 0, servicios: 0, ...extra });
  const cobro = (monto, extra) => ({ fecha: HOY, monto, movimientoId: 'm' + monto, cuentaId: 'banco', ...extra });
  const antes = (importeAntes, expensasAntes = 0, serviciosAntes = 0) => ({ importeAntes, expensasAntes, serviciosAntes });
  const cargos = { gastos: [], arreglos: [] };

  test('lo que anota un cobro nuevo', () => {
    expect(loDeAntes({ importe: 495000, expensas: 0, servicios: 0 }, contrato, con(77000))).toEqual({ ...antes(495000), contratoAntes: nada, contratoDespues: con(77000) });
    expect(loDeAntes({ importe: 495000, expensas: 0, servicios: 0 }, contrato, null)).toEqual(antes(495000));
  });

  test('ejemplo B: alquiler y expensas por error, vuelven los del mes y los del contrato', () => {
    const pago = mes({ importe: 4500000, expensas: 77000, pagado: 4577000, estado: 'Pagado', cobros: [cobro(4577000, { ...antes(495000), contratoAntes: nada, contratoDespues: con(77000) })] });
    const r = alDeshacer({ pago, contrato: { ...contrato, ...con(77000) }, cargos, queda: 0, hoy: HOY });
    expect(r.antes).toMatchObject({ debe: 495000, pago: { estado: 'Pendiente', importe: 495000, expensas: 0, servicios: 0, cobros: [] } });
    expect(r.contrato).toEqual({ cambios: nada, conflicto: false });
    expect(r.elegir).toBe(false);
  });

  test('deshacer solo el último devuelve lo que cambió ese pago, no lo del anterior', () => {
    const uno = cobro(100000, { ...antes(495000), contratoAntes: nada, contratoDespues: con(5000) });
    const dos = cobro(200000, { ...antes(500000, 5000), contratoAntes: con(5000), contratoDespues: con(9000, 1000) });
    const pago = mes({ importe: 600000, expensas: 9000, servicios: 1000, pagado: 300000, estado: 'Parcial', cobros: [uno, dos] });
    const actual = { ...contrato, ...con(9000, 1000) };
    const ultimo = alDeshacer({ pago, contrato: actual, cargos, queda: 1, hoy: HOY });
    expect(ultimo.antes).toMatchObject({ debe: 405000, pago: { estado: 'Parcial', pagado: 100000, importe: 500000, expensas: 5000, servicios: 0, cobros: [uno] } });
    expect(ultimo.contrato.cambios).toEqual(con(5000));
    const todos = alDeshacer({ pago, contrato: actual, cargos, queda: 0, hoy: HOY });
    expect(todos.antes).toMatchObject({ debe: 495000, pago: { importe: 495000, expensas: 0 } });
    expect(todos.contrato.cambios).toEqual(nada);
  });

  test('si alguien cambió el contrato después, no se pisa', () => {
    const quitados = [cobro(1, { contratoAntes: nada, contratoDespues: con(77000) })];
    expect(contratoAlDeshacer(quitados, { ...contrato, ...con(80000) })).toEqual({ cambios: null, conflicto: true });
    // si ya lo dejaron como estaba, no hay nada que avisar
    expect(contratoAlDeshacer(quitados, contrato)).toEqual({ cambios: null, conflicto: false });
  });

  test('un cobro de antes, sin ese dato: si el contrato dice otra cosa, se elige', () => {
    const pago = mes({ importe: 4500000, expensas: 77000, pagado: 4577000, estado: 'Pagado', cobros: [cobro(4577000)] });
    const r = alDeshacer({ pago, contrato, cargos, queda: 0, hoy: HOY });
    expect([r.elegir, r.antes.debe, r.delContrato.debe]).toEqual([true, 4577000, 495000]);
    const bien = mes({ pagado: 495000, estado: 'Pagado', cobros: [cobro(495000)] });
    expect(alDeshacer({ pago: bien, contrato, cargos, queda: 0, hoy: HOY }).elegir).toBe(false);
  });

  test('un mes proporcional se compara con sus días, no con el mes entero', () => {
    const nuevo = { ...contrato, inicio: '2026-12-17' };
    const pago = mes({ periodo: '2026-12', importe: 239500, pagado: 239500, estado: 'Pagado', cobros: [cobro(239500)] });
    expect(importesDelContrato(nuevo, pago, HOY).importe).toBe(239500);
    expect(alDeshacer({ pago, contrato: nuevo, cargos, queda: 0, hoy: HOY }).elegir).toBe(false);
  });

  // 8 pagos: el último cambió el alquiler y pasó expensas al contrato; se quitan de a 6
  test('si se corta a mitad de camino, cada tanda ya devolvió lo suyo, también en el contrato', async () => {
    const cobros = Array.from({ length: 8 }, (_, i) => cobro(1000 + i, { ...antes(495000), ...(i === 7 ? { contratoAntes: nada, contratoDespues: con(77000) } : {}) }));
    let guardado = mes({ importe: 4500000, expensas: 77000, pagado: cobros.reduce((s, x) => s + x.monto, 0), estado: 'Parcial', cobros });
    let suContrato = { ...contrato, ...con(77000) };
    const anulados = [];
    mocks.leer.mockImplementation(async (col, id) => ({ pagos: guardado, contratos: suContrato, usuarios: { nombre: 'X' }, movimientos: { id, reparto: [], creadoPor: ADMIN.uid, creadoEn: new Date(), ...(anulados.includes(id) ? { anulado: {} } : {}) } })[col]);
    let escrituras = 0;
    const cortarEn = { n: 2 };
    mocks.guardarCobro.mockImplementation(async ({ pago, anular = [], contrato: c }) => {
      escrituras += 1;
      if (escrituras === cortarEn.n) throw new Error('sin conexión');
      guardado = { ...guardado, ...pago }; anulados.push(...anular);
      if (c) suContrato = { ...suContrato, ...c.cambios };
    });
    const avisos = [];
    const vistas = [];
    const { deshacer } = crearCobros({
      aviso: (msg, volver) => avisos.push({ msg, volver }), ventana: (d, vista, si) => vistas.push(si),
      intentar: async (fn, msg, volver) => { try { await fn(); } catch { return false; } avisos.push({ msg, volver }); return true; },
    });
    await deshacer(mocks.estado, ADMIN, guardado);
    await vistas[0]({ opcion: 'todos', segun: 'antes' });
    expect(guardado).toMatchObject({ importe: 495000, expensas: 0, estado: 'Parcial', cobros: cobros.slice(0, 2) });
    expect(suContrato.expensas).toEqual(nada.expensas);
    expect(avisos.at(-1).msg).toMatch(/quedan 2 cobros/);
    const cortado = [guardado, suContrato, [...anulados]];

    // se vuelve atrás: el mes y el contrato, como antes de empezar
    await avisos.at(-1).volver();
    expect(guardado).toMatchObject({ importe: 4500000, expensas: 77000 });
    expect(guardado.cobros).toHaveLength(8);
    expect(suContrato.expensas).toEqual(con(77000).expensas);

    // o se sigue: queda todo deshecho
    [guardado, suContrato] = cortado; anulados.splice(0, anulados.length, ...cortado[2]);
    await deshacer(mocks.estado, ADMIN, guardado);
    await vistas[1]({ opcion: 'todos', segun: 'antes' });
    expect(guardado).toMatchObject({ importe: 495000, expensas: 0, estado: 'Pendiente', pagado: 0, cobros: [] });
    expect(suContrato.expensas).toEqual(nada.expensas);
  });

  test('importesDistintos: solo meses sin ningún pago que no coinciden con el contrato', () => {
    const mal = mes({ importe: 4500000, expensas: 77000, pagado: 0, estado: 'Pendiente', cobros: [] });
    expect(importesDistintos(contrato, mal, HOY)).toEqual({ importe: 495000, expensas: 0, servicios: 0 });
    expect(importesDistintos(contrato, mes({ pagado: 0, estado: 'Pendiente', cobros: [] }), HOY)).toBe(null);
    expect(importesDistintos(contrato, { ...mal, pagado: 1, estado: 'Parcial', cobros: [cobro(1)] }, HOY)).toBe(null);
  });
});
