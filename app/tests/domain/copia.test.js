import { describe, expect, test } from 'vitest';
import { copiaCompleta, diasSinCopia, hojasCopia, limpiar } from '../../src/domain/copia.js';

const datos = {
  personas: [{ id: 'p1', nombre: 'Juan', apellido: 'Pérez', dni: '30', roles: ['Inquilino'] }, { id: 'p2', nombre: 'Ana', apellido: 'Gómez', roles: ['Propietario'] }],
  propiedades: [{ id: 'pr1', direccion: 'Belgrano 1', localidad: 'Paso del Rey', ownerId: 'p2' }],
  contratos: [{ id: 'c1', numero: '76', estado: 'Activo', propertyId: 'pr1', tenantId: 'p1', ownerId: 'p2', inicio: '2026-04-01', fin: '2028-03-31', alquilerActual: 630000, tipoAumento: 'Fijo', pctFijo: 8, frecuencia: 3, proxAct: '2027-01-01', honorarios: { tipo: 'porcentaje', valor: 5 }, creadoEn: { toDate: () => new Date('2026-11-09T00:00:00Z') } }],
  pagos: [{ id: 'c1_2026-11', contractId: 'c1', periodo: '2026-11', estado: 'Parcial', importe: 630000, pagado: 300000, fechaPago: '2026-11-10', medio: 'Efectivo', cobros: [{ fecha: '2026-11-10', monto: 300000, medio: 'Efectivo' }] }],
};

describe('copia de seguridad', () => {
  test('Excel: una hoja por tipo de dato, con nombres en vez de códigos', () => {
    const hojas = hojasCopia(datos);
    expect(hojas.map((h) => h.sheet)).toEqual(['Contratos', 'Cobros', 'Propiedades', 'Personas']);
    const contrato = hojas[0].data[1];
    expect(contrato.slice(0, 5)).toEqual(['76', 'Activo', 'Belgrano 1', 'Paso del Rey', 'Pérez, Juan']);
    expect(contrato).toContain('01/04/2026');
    expect(contrato).toContain('8% fijo');
    expect(hojas[1].data[1]).toContain('10/11/2026: 300000 (Efectivo)');
  });
  test('Excel: el estado y lo pagado de un cobro salen de los cobros', () => {
    const falso = { ...datos, pagos: [{ ...datos.pagos[0], estado: 'Pagado', pagado: 630000 }] };
    const fila = hojasCopia(falso)[1].data[1];
    expect([fila[4], fila[9]]).toEqual(['Parcial', 300000]);
    expect(JSON.parse(copiaCompleta(falso, '2026-11-11T12:00:00.000Z')).pagos[0].estado).toBe('Pagado');
  });
  test('archivo completo: conserva los ids y convierte las fechas internas', () => {
    const j = JSON.parse(copiaCompleta(datos, '2026-11-11T12:00:00.000Z'));
    expect(j.contratos[0].id).toBe('c1');
    expect(j.contratos[0].creadoEn).toBe('2026-11-09T00:00:00.000Z');
    expect(j.pagos[0].cobros[0].monto).toBe(300000);
    expect(limpiar({ a: [{ b: null }] })).toEqual({ a: [{ b: null }] });
  });
  test('caja: el Excel suma las hojas Cuentas y Movimientos, y el archivo completo las conserva', () => {
    const caja = {
      ...datos,
      cuentas: [{ id: 'k1', nombre: 'Cuenta de prueba', tipo: 'banco', moneda: 'ARS', efectivo: false, soloAdmin: true, activa: true }],
      movimientos: [
        { id: 'm1', cuentaId: 'k1', moneda: 'ARS', tipo: 'ingreso', monto: 1000, fecha: '2026-12-01', reparto: [{ titular: 'sinAsignar', monto: 1000 }], origen: { tipo: 'saldoInicial', id: 'k1', detalle: 'Saldo inicial' } },
        { id: 'm2', cuentaId: 'k1', moneda: 'ARS', tipo: 'egreso', monto: 50, fecha: '2026-12-02', reparto: [{ titular: 'prop:p2', monto: 50 }], origen: { tipo: 'gasto', id: 'g1' }, anulado: { por: 'a', motivo: 'error', en: { toDate: () => new Date('2026-12-03T00:00:00Z') } } },
      ],
      config: [{ id: 'caja', fechaArranque: '2026-12-01' }],
    };
    const hojas = hojasCopia(caja);
    expect(hojas.map((h) => h.sheet)).toEqual(['Contratos', 'Cobros', 'Propiedades', 'Personas', 'Cuentas', 'Movimientos']);
    expect(hojas[4].data[1]).toEqual(['Cuenta de prueba', 'banco', 'Pesos', 'Sí', 'Sí', 1000, '01/12/2026']);
    expect(hojas[5].data[1]).toEqual(['02/12/2026', 'Cuenta de prueba', 'Pesos', 'Egreso', 50, 'gasto', '', 'Gómez, Ana: 50', 'Anulado: error']);
    expect(hojas[5].data[2]).toContain('Sin asignar: 1000');
    const j = JSON.parse(copiaCompleta(caja, '2026-12-04T12:00:00.000Z'));
    expect(j.cuentas[0].id).toBe('k1');
    expect(j.movimientos[1].anulado.en).toBe('2026-12-03T00:00:00.000Z');
    expect(j.config.find((x) => x.id === 'caja').fechaArranque).toBe('2026-12-01');
  });
  test('transferencias: la hoja Movimientos suma la columna con el id que une las dos mitades', () => {
    const base = { moneda: 'ARS', monto: 100, fecha: '2026-12-04', reparto: [{ titular: 'prop:p2', monto: 100 }], origen: { tipo: 'transferencia', id: 't1', detalle: 'Transferencia' } };
    const cuentas = [{ id: 'k1', nombre: 'Cuenta A', tipo: 'banco', moneda: 'ARS' }, { id: 'k2', nombre: 'Cuenta B', tipo: 'efectivo', moneda: 'ARS' }];
    const saldo = { ...base, id: 'm0', cuentaId: 'k1', tipo: 'ingreso', fecha: '2026-12-01', origen: { tipo: 'saldoInicial', id: 'k1' } };
    const movimientos = [saldo, { ...base, id: 'm1', cuentaId: 'k1', tipo: 'egreso', transferenciaId: 't1' }, { ...base, id: 'm2', cuentaId: 'k2', tipo: 'ingreso', transferenciaId: 't1' }];
    const hoja = hojasCopia({ ...datos, cuentas, movimientos }).find((h) => h.sheet === 'Movimientos').data;
    expect(hoja[0].at(-1)).toBe('Transferencia (id)');
    expect(hoja.map((f) => f.length)).toEqual([10, 10, 10, 10]);
    expect(hoja.slice(1).map((f) => [f[1], f[3], f[5], f.at(-1)])).toEqual([['Cuenta A', 'Egreso', 'transferencia', 't1'], ['Cuenta B', 'Ingreso', 'transferencia', 't1'], ['Cuenta A', 'Ingreso', 'saldoInicial', '']]);
    const sin = hojasCopia({ ...datos, cuentas, movimientos: [saldo] }).find((h) => h.sheet === 'Movimientos').data;
    expect(sin.map((f) => f.length)).toEqual([9, 9]);
    expect(JSON.parse(copiaCompleta({ ...datos, cuentas, movimientos }, '2026-12-04T12:00:00.000Z')).movimientos[2].transferenciaId).toBe('t1');
  });
  test('gastos: el Excel suma la hoja Gastos, con nombres, y el archivo completo los conserva', () => {
    const base = { propertyId: 'pr1', ownerId: 'p2', contractId: 'c1', tipo: 'Luz', detalle: 'bimestre 6', monto: 1000, moneda: 'ARS', fecha: '2026-12-02', cuentaId: 'k1', movimientoId: 'm1', aCargo: 'propietario', obs: 'pagado online' };
    const serviciosPagados = [
      { ...base, id: 'g1' },
      { ...base, id: 'g2', fecha: '2026-12-03', ownerId: null, contractId: null, tipo: 'Agua', detalle: '', moneda: 'USD', monto: 5, obs: '', anulado: { por: 'a', motivo: 'error', en: { toDate: () => new Date('2026-12-04T00:00:00Z') } } },
    ];
    const cuentas = [{ id: 'k1', nombre: 'Cuenta A', tipo: 'banco', moneda: 'ARS' }];
    const hojas = hojasCopia({ ...datos, cuentas, movimientos: [], serviciosPagados });
    expect(hojas.map((h) => h.sheet)).toEqual(['Contratos', 'Cobros', 'Propiedades', 'Personas', 'Cuentas', 'Movimientos', 'Gastos']);
    const hoja = hojas.at(-1).data;
    expect(hoja[0]).toEqual(['Fecha', 'Dirección', 'Propietario', 'Tipo', 'Detalle', 'Moneda', 'Monto', 'Cuenta', 'A cargo de', 'N° contrato', 'Observaciones', 'Anulado']);
    expect(hoja[1]).toEqual(['03/12/2026', 'Belgrano 1', 'Sin asignar', 'Agua', '', 'Dólares', 5, 'Cuenta A', 'propietario', '', '', 'Anulado: error']);
    expect(hoja[2]).toEqual(['02/12/2026', 'Belgrano 1', 'Gómez, Ana', 'Luz', 'bimestre 6', 'Pesos', 1000, 'Cuenta A', 'propietario', '76', 'pagado online', '']);
    const j = JSON.parse(copiaCompleta({ ...datos, serviciosPagados }, '2026-12-05T12:00:00.000Z'));
    expect(j.serviciosPagados.map((g) => g.id)).toEqual(['g1', 'g2']);
    expect(j.serviciosPagados[1].anulado.en).toBe('2026-12-04T00:00:00.000Z');
    expect(hojasCopia({ ...datos, serviciosPagados: [] }).map((h) => h.sheet)).toEqual(['Contratos', 'Cobros', 'Propiedades', 'Personas']);
  });
  test('gastos a cargo del inquilino: la hoja Gastos suma el mes del cargo', () => {
    const serviciosPagados = [{ id: 'g1', propertyId: 'pr1', ownerId: 'p2', contractId: 'c1', tipo: 'Luz', monto: 10, moneda: 'ARS', fecha: '2026-12-02', cuentaId: 'k1', movimientoId: 'm1', aCargo: 'inquilino', periodoCargo: '2026-12' }];
    const hoja = hojasCopia({ ...datos, serviciosPagados }).find((h) => h.sheet === 'Gastos').data;
    expect(hoja[0].at(-1)).toBe('Mes del cargo');
    expect(hoja[1].at(-1)).toBe('2026-12');
    expect(hoja[1]).toContain('inquilino');
  });
  test('arreglos: el Excel suma la hoja Arreglos y el archivo completo los conserva', () => {
    const arreglos = [{ id: 'a1', propertyId: 'pr1', ownerId: 'p2', contractId: 'c1', descripcion: 'Pérdida', especialista: 'Plomero de prueba', urgente: true, etapa: 'Arreglado', costo: 300, moneda: 'ARS', pagaQuien: 'inquilino', periodoCargo: '2026-12',
      fechaAviso: '2026-12-01', fechaArreglado: '2026-12-03', cuentaId: 'k1', movimientoId: 'm1', obs: 'x', historial: [{ etapa: 'Pendiente', fecha: '2026-12-01' }, { etapa: 'Arreglado', fecha: '2026-12-03' }] },
    { id: 'a2', propertyId: 'pr1', ownerId: null, descripcion: 'Pintura', etapa: 'Pendiente', costo: null, moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: '2026-12-05', historial: [] }];
    const cuentas = [{ id: 'k1', nombre: 'Cuenta A', tipo: 'banco', moneda: 'ARS' }];
    const hojas = hojasCopia({ ...datos, cuentas, movimientos: [], arreglos });
    expect(hojas.at(-1).sheet).toBe('Arreglos');
    const hoja = hojas.at(-1).data;
    expect(hoja[0].slice(11, 13)).toEqual(['Fecha de arreglado', 'Fecha de pago']);
    expect(hojasCopia({ ...datos, cuentas, movimientos: [], arreglos: [{ ...arreglos[0], fechaPago: '2026-12-09' }] }).at(-1).data[1][12]).toBe('09/12/2026');
    expect(hojasCopia({ ...datos, cuentas, movimientos: [], arreglos: [{ ...arreglos[0], movimientoId: undefined }] }).at(-1).data[1][12]).toBe('');
    expect(hoja[1].slice(0, 8)).toEqual(['05/12/2026', 'Belgrano 1', 'Sin asignar', 'Pintura', '', 'No', 'Pendiente', null]);
    expect(hoja[2]).toEqual(['01/12/2026', 'Belgrano 1', 'Gómez, Ana', 'Pérdida', 'Plomero de prueba', 'Sí', 'Arreglado', 300, 'Pesos', 'inquilino', '2026-12', '03/12/2026', '03/12/2026', 'Cuenta A', '76', '01/12/2026: Pendiente | 03/12/2026: Arreglado', 'x', '']);
    expect(JSON.parse(copiaCompleta({ ...datos, arreglos }, '2026-12-05T12:00:00.000Z')).arreglos.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(hojasCopia({ ...datos, arreglos: [] }).map((h) => h.sheet)).not.toContain('Arreglos');
  });
  test('liquidaciones: el Excel suma la hoja Liquidaciones, una fila por moneda, y el archivo completo las conserva', () => {
    const t = (neto, extra = {}) => ({ cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0, saldoAnterior: 0, neto, ...extra });
    const liquidaciones = [
      { id: '1', ownerId: 'p2', numero: 1, fecha: '2026-12-02', estado: 'Emitida', movimientos: ['m1', 'm2'], totales: { ARS: t(950, { cobrado: 1000, honorarios: 50 }), USD: t(0) }, pagos: [{ moneda: 'ARS', monto: 100 }] },
      { id: '2', ownerId: 'p2', numero: 2, fecha: '2026-12-05', estado: 'Anulada', anulada: { motivo: 'error' }, movimientos: [], totales: { ARS: t(850, { saldoAnterior: 850 }), USD: t(10, { cobrado: 10 }) }, pagos: [] },
    ];
    const hoja = hojasCopia({ ...datos, liquidaciones }).find((h) => h.sheet === 'Liquidaciones').data;
    expect(hoja[0]).toEqual(['N°', 'Fecha', 'Propietario', 'Estado', 'Moneda', 'Cobrado', 'Honorarios', 'Gastos', 'Arreglos', 'Saldo anterior', 'Neto', 'Redondeo', 'A pagar', 'Pagado', 'Pendiente', 'Movimientos', 'Anulada']);
    expect(hoja.slice(1).map((f) => [f[0], f[4], f[10], f[11], f[12], f[13], f[14]])).toEqual([[2, 'Pesos', 850, 0, 850, 0, 850], [2, 'Dólares', 10, 0, 10, 0, 10], [1, 'Pesos', 950, 0, 950, 100, 850]]);
    expect(hoja.at(-1)).toEqual([1, '02/12/2026', 'Gómez, Ana', 'Emitida', 'Pesos', 1000, 50, 0, 0, 0, 950, 0, 950, 100, 850, 2, '']);
    expect(JSON.parse(copiaCompleta({ ...datos, liquidaciones }, '2026-12-05T12:00:00.000Z')).liquidaciones.map((l) => l.id)).toEqual(['1', '2']);
  });
  test('servicios: quién los paga y los "este mes no vino", solo si hay algo cargado', () => {
    const propiedades = [{ ...datos.propiedades[0], nroLuz: '123', servicios: [{ tipo: 'Luz', tiene: true, paga: 'inmobiliaria', dia: 10, desde: '2026-12-01' }, { tipo: 'Gas', tiene: false }] }];
    const hojas = hojasCopia({ ...datos, propiedades, serviciosNoVino: [{ id: 'v1', clave: 'pr1|Luz', periodo: '2026-12', nombre: 'Luz', propertyId: 'pr1' }] });
    expect(hojas.find((h) => h.sheet === 'Servicios').data.slice(1)).toEqual([['Belgrano 1', 'Luz', 'Sí', 'Inmobiliaria', 10, '01/12/2026', '123'], ['Belgrano 1', 'Gas', 'No', '', null, '', '']]);
    expect(hojas.find((h) => h.sheet === 'Servicios que no vinieron').data[1]).toEqual(['2026-12', 'Belgrano 1', 'Luz', 'No']);
  });
  test('entregas de llaves y boletas de servicios, solo si hay', () => {
    const contratos = [{ ...datos.contratos[0], entrega: { fecha: '2026-11-30', lecturas: { Gas: 12.5 }, servicios: [{ tipo: 'Gas' }], cerrados: { Gas: { motivo: 'Baja' } } } }];
    const c = contratos[0];
    const hojas = hojasCopia({ ...datos, contratos, boletasServicios: [{ propertyId: c.propertyId, contractId: c.id, tipo: 'Gas', desde: '2026-11-17', hasta: '2026-12-16', parte: 1, partes: 2, total: 100, quien: 'anterior' }] });
    expect(hojas.find((h) => h.sheet === 'Entregas de llaves').data[1].slice(3)).toEqual(['30/11/2026', 'Gas: 12.5', 'Gas', 'Gas: Baja']);
    expect(hojas.find((h) => h.sheet === 'Boletas de servicios').data[1].slice(1)).toEqual(['Gas', '17/11/2026', '16/12/2026', '1 de 2', '', 100, 0, 'No', 'Inquilino que se fue', c.numero, 'No']);
    expect(hojasCopia(datos).map((h) => h.sheet)).not.toContain('Entregas de llaves');
  });
  test('días desde la última copia', () => {
    expect(diasSinCopia(null, '2026-11-11')).toBe(null);
    expect(diasSinCopia('2026-11-01', '2026-11-11')).toBe(10);
  });
});
