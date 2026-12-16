import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  estado: null,
  leer: vi.fn(),
  guardarCobro: vi.fn(),
  actualizar: vi.fn(),
  guardar: vi.fn(),
  nuevoId: vi.fn(() => 'nuevo-id'),
}));

vi.mock('../../src/services/datos.js', () => ({
  datos: () => mocks.estado,
  leer: mocks.leer,
  guardarCobro: mocks.guardarCobro,
  actualizar: mocks.actualizar,
  guardar: mocks.guardar,
  nuevoId: mocks.nuevoId,
}));

import { crearCobros } from '../../src/services/cobros.js';

const ADMIN = { uid: 'admin', rol: 'admin', activo: true };
const EMPLEADO = { uid: 'emp', rol: 'empleado', activo: true };

function crearEstado(extra = {}) {
  return {
    personas: [{ id: 't1', nombre: 'Juan', apellido: 'Prueba' }, { id: 'o1', nombre: 'Ana', apellido: 'Ejemplo' }],
    contratos: [{ id: 'c1', numero: '10', tenantId: 't1', ownerId: 'o1', moneda: 'ARS' }],
    cuentas: [{ id: 'banco', nombre: 'Banco A', moneda: 'ARS', soloAdmin: false }],
    cuentasListas: true,
    caja: { fechaArranque: '2026-12-01' },
    cajaLista: true,
    errorCaja: false,
    ...extra,
  };
}

function crearEntorno() {
  const avisos = [];
  const confirmaciones = [];
  const aviso = vi.fn((msg) => avisos.push(msg));
  const confirmar = vi.fn((msg, fn) => confirmaciones.push({ msg, fn }));
  const intentar = vi.fn(async (fn, msgOk) => {
    await fn();
    if (msgOk) aviso(msgOk);
    return true;
  });
  const { deshacer } = crearCobros({ aviso, intentar, confirmar });
  return { avisos, confirmaciones, aviso, confirmar, intentar, deshacer };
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

  test('con caja configurada, el empleado no puede deshacer un cobro sin movimiento y no escribe nada', async () => {
    const { deshacer, avisos, confirmar } = crearEntorno();
    mocks.leer.mockResolvedValue(sinCuenta);
    await deshacer(mocks.estado, EMPLEADO, sinCuenta);
    expect(mocks.guardarCobro).not.toHaveBeenCalled();
    expect(confirmar).not.toHaveBeenCalled();
    expect(avisos.some((m) => /administrador/i.test(m))).toBe(true);
  });

  test('con caja configurada, el empleado tampoco puede deshacer un mes mixto (con y sin movimiento)', async () => {
    const { deshacer, avisos, confirmar } = crearEntorno();
    mocks.leer.mockImplementation(async (col, id) => (col === 'pagos' ? mixto : { id, creadoPor: EMPLEADO.uid, creadoEn: new Date() }));
    await deshacer(mocks.estado, EMPLEADO, mixto);
    expect(mocks.guardarCobro).not.toHaveBeenCalled();
    expect(confirmar).not.toHaveBeenCalled();
    expect(avisos.some((m) => /administrador/i.test(m))).toBe(true);
  });

  test('con caja configurada, al administrador se le pide confirmación con inquilino, mes e importe', async () => {
    const { deshacer, confirmaciones } = crearEntorno();
    mocks.leer.mockResolvedValue(sinCuenta);
    await deshacer(mocks.estado, ADMIN, sinCuenta);
    expect(mocks.guardarCobro).not.toHaveBeenCalled();
    expect(confirmaciones).toHaveLength(1);
    const { msg, fn } = confirmaciones[0];
    expect(msg).toContain('Juan Prueba');
    expect(msg.toLowerCase()).toContain('noviembre 2026');
    expect(msg).toContain('$ 300.000');
    await fn();
    expect(mocks.guardarCobro).toHaveBeenCalledTimes(1);
  });

  test('con caja configurada, al administrador también se le pide confirmación en un mes mixto y al confirmar anula los movimientos', async () => {
    const { deshacer, confirmaciones } = crearEntorno();
    mocks.leer.mockImplementation(async (col, id) => (col === 'pagos' ? mixto : { id, creadoPor: ADMIN.uid, creadoEn: new Date() }));
    await deshacer(mocks.estado, ADMIN, mixto);
    expect(mocks.guardarCobro).not.toHaveBeenCalled();
    expect(confirmaciones).toHaveLength(1);
    expect(confirmaciones[0].msg).toContain('Juan Prueba');
    expect(confirmaciones[0].msg.toLowerCase()).toContain('diciembre 2026');
    expect(confirmaciones[0].msg).toContain('$ 300.000');
    await confirmaciones[0].fn();
    expect(mocks.guardarCobro).toHaveBeenCalledWith(expect.objectContaining({ pagoId: mixto.id, anular: ['m1'] }));
  });

  test('si todavía no se leyó la configuración de caja (o falló), no deshace y avisa', async () => {
    for (const extra of [{ cajaLista: false, caja: null }, { cajaLista: true, errorCaja: true, caja: null }]) {
      mocks.estado = crearEstado(extra);
      for (const usuario of [ADMIN, EMPLEADO]) {
        vi.clearAllMocks();
        const { deshacer, avisos, confirmar } = crearEntorno();
        mocks.leer.mockResolvedValue(sinCuenta);
        await deshacer(mocks.estado, usuario, sinCuenta);
        expect(mocks.guardarCobro).not.toHaveBeenCalled();
        expect(confirmar).not.toHaveBeenCalled();
        expect(avisos.some((m) => /configuración de caja/i.test(m))).toBe(true);
      }
    }
  });

  test('sin caja configurada, todo sigue igual (sin confirmación, también el empleado)', async () => {
    mocks.estado = crearEstado({ caja: null, cajaLista: true, errorCaja: false });
    const { deshacer, confirmar } = crearEntorno();
    mocks.leer.mockResolvedValue(sinCuenta);
    await deshacer(mocks.estado, EMPLEADO, sinCuenta);
    expect(confirmar).not.toHaveBeenCalled();
    expect(mocks.guardarCobro).toHaveBeenCalledTimes(1);
  });

  test('con caja configurada y todos los cobros con movimiento, sigue sin pedir confirmación', async () => {
    const { deshacer, confirmar } = crearEntorno();
    mocks.leer.mockImplementation(async (col, id) => (col === 'pagos' ? conCuenta : { id, creadoPor: EMPLEADO.uid, creadoEn: new Date() }));
    await deshacer(mocks.estado, EMPLEADO, conCuenta);
    expect(confirmar).not.toHaveBeenCalled();
    expect(mocks.guardarCobro).toHaveBeenCalledWith(expect.objectContaining({ pagoId: conCuenta.id, anular: ['m1'] }));
  });

  test('si el cobro cambió mientras estaba abierta la confirmación, no revierte y avisa', async () => {
    const { deshacer, confirmaciones, avisos } = crearEntorno();
    const cambiado = { ...sinCuenta, pagado: 400000, cobros: [...sinCuenta.cobros, { fecha: '2026-11-26', monto: 100000, medio: 'Efectivo' }] };
    mocks.leer.mockResolvedValue(cambiado);
    await deshacer(mocks.estado, ADMIN, sinCuenta);
    expect(confirmaciones).toHaveLength(1);
    await confirmaciones[0].fn();
    expect(mocks.guardarCobro).not.toHaveBeenCalled();
    expect(avisos.some((m) => /cambió el cobro/i.test(m))).toBe(true);
  });

  test('si el cobro ya no existe en la base, avisa y no escribe nada', async () => {
    const { deshacer, avisos } = crearEntorno();
    mocks.leer.mockResolvedValue(null);
    await deshacer(mocks.estado, EMPLEADO, conCuenta);
    expect(mocks.guardarCobro).not.toHaveBeenCalled();
    expect(avisos.some((m) => /ya no está registrado/i.test(m))).toBe(true);
  });
});
