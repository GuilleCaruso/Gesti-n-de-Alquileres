import { describe, expect, test } from 'vitest';
import { anularArregloPermitido, armarArreglado, armarArreglo, arregladosDelMes, arreglosPorEtapa, cambiarEtapa, diasDesde, estadoArreglo, resumenAbiertos, textoHace } from '../../src/domain/arreglos.js';
import { cargosDelMes, conCargos } from '../../src/domain/cargos.js';
import { cobrosDelMes, deudas } from '../../src/domain/consultas.js';

const HOY = '2026-12-20';
const admin = { uid: 'a', rol: 'admin', activo: true };
const empleado = { uid: 'e', rol: 'empleado', activo: true };
const cta = (id, tipo, extra = {}) => ({ id, nombre: id, tipo, efectivo: tipo === 'efectivo', moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
const banco = cta('banco', 'banco');
const chica = cta('chica', 'efectivo');
const grande = cta('grande', 'efectivo', { soloAdmin: true });
const casa = { id: 'pr1', direccion: 'Calle Uno 100', ownerId: 'ana' };
const contrato = { id: 'c1', propertyId: 'pr1', ownerId: 'ana', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: '2026-10-01', fin: '2027-09-30', deudaDesde: '2026-12', diaVencimiento: 10 };

const alta = (extra = {}) => ({
  propiedad: casa, contratos: [], descripcion: ' Pérdida en el baño ', especialista: '', urgente: false, fechaAviso: '2026-12-10', costo: 0, moneda: 'ARS',
  pagaQuien: 'propietario', etapa: 'Pendiente', obs: '', usuario: empleado, hoy: HOY, ...extra,
});
const pendiente = { id: 'a1', ...armarArreglo(alta()) };
const listo = (extra = {}) => ({
  arreglo: pendiente, movimientoId: 'm1', propiedad: casa, contratos: [], fecha: '2026-12-15', costo: 30000, especialista: ' Plomero de prueba ', moneda: 'ARS',
  cuenta: banco, pagaQuien: 'propietario', usuario: empleado, fechaArranque: '2026-12-01', hoy: HOY, ...extra,
});

describe('alta y cambios antes de arreglar', () => {
  test('se carga con o sin inquilino, con el dueño de la propiedad y su historial', () => {
    expect(armarArreglo(alta())).toEqual({
      propertyId: 'pr1', ownerId: 'ana', contractId: null, descripcion: 'Pérdida en el baño', especialista: '', urgente: false, etapa: 'Pendiente', costo: null, moneda: 'ARS',
      pagaQuien: 'propietario', fechaAviso: '2026-12-10', obs: '', historial: [{ etapa: 'Pendiente', fecha: HOY, por: 'e' }],
    });
    expect(armarArreglo(alta({ contratos: [contrato] })).contractId).toBe('c1');
  });
  test('valida los datos', () => {
    expect(() => armarArreglo(alta({ propiedad: undefined }))).toThrow(/propiedad/);
    expect(() => armarArreglo(alta({ descripcion: '  ' }))).toThrow(/qué hay que arreglar/);
    expect(() => armarArreglo(alta({ fechaAviso: '' }))).toThrow(/fecha/);
    expect(() => armarArreglo(alta({ fechaAviso: '2026-12-21' }))).toThrow(/posterior a hoy/);
    expect(() => armarArreglo(alta({ costo: -1 }))).toThrow(/mayor que cero/);
    expect(() => armarArreglo(alta({ pagaQuien: 'inquilino' }))).toThrow(/contrato activo/);
    expect(() => armarArreglo(alta({ etapa: 'Arreglado' }))).toThrow(/etapa/);
  });
  test('de Pendiente a En curso queda anotado; editar sin cambiar de etapa no agrega historial', () => {
    const c = cambiarEtapa(pendiente, 'En curso', admin, HOY);
    expect([c.etapa, c.historial.length, c.historial.at(-1).por]).toEqual(['En curso', 2, 'a']);
    expect(armarArreglo(alta({ anterior: pendiente, costo: 500 })).historial).toEqual(pendiente.historial);
    expect(armarArreglo(alta({ anterior: pendiente, etapa: 'En curso' })).historial).toHaveLength(2);
    expect(() => cambiarEtapa({ ...pendiente, etapa: 'Arreglado' }, 'En curso', admin, HOY)).toThrow(/anular/);
    expect(() => armarArreglo(alta({ anterior: { ...pendiente, etapa: 'Arreglado' } }))).toThrow(/anular/);
  });
});

describe('pasar a Arreglado', () => {
  test('guarda los datos y arma el egreso con la parte del propietario', () => {
    const { cambios, movimiento } = armarArreglado(listo());
    expect(cambios).toMatchObject({ etapa: 'Arreglado', fechaArreglado: '2026-12-15', costo: 30000, moneda: 'ARS', especialista: 'Plomero de prueba', cuentaId: 'banco', movimientoId: 'm1', pagaQuien: 'propietario', ownerId: 'ana', contractId: null });
    expect('periodoCargo' in cambios).toBe(false);
    expect(cambios.historial.at(-1)).toEqual({ etapa: 'Arreglado', fecha: HOY, por: 'e' });
    expect(movimiento).toEqual({
      cuentaId: 'banco', moneda: 'ARS', tipo: 'egreso', monto: 30000, fecha: '2026-12-15', reparto: [{ titular: 'prop:ana', monto: 30000 }],
      origen: { tipo: 'arreglo', id: 'a1', detalle: 'Pérdida en el baño – Calle Uno 100' }, propertyId: 'pr1', contractId: null, periodo: '2026-12', soloAdmin: false, creadoPor: 'e',
    });
  });
  test('toma el dueño actual; sin dueño va a "Sin asignar"', () => {
    expect(armarArreglado(listo({ propiedad: { ...casa, ownerId: 'beto' } })).movimiento.reparto[0].titular).toBe('prop:beto');
    expect(armarArreglado(listo({ propiedad: { ...casa, ownerId: '' } })).movimiento.reparto[0].titular).toBe('sinAsignar');
  });
  test('a cargo del inquilino: contrato activo y mes', () => {
    const { cambios } = armarArreglado(listo({ contratos: [contrato], pagaQuien: 'inquilino', periodoCargo: '2026-12' }));
    expect([cambios.pagaQuien, cambios.contractId, cambios.periodoCargo]).toEqual(['inquilino', 'c1', '2026-12']);
    expect(() => armarArreglado(listo({ pagaQuien: 'inquilino', periodoCargo: '2026-12' }))).toThrow(/contrato activo/);
    expect(() => armarArreglado(listo({ contratos: [contrato], pagaQuien: 'inquilino' }))).toThrow(/mes/);
  });
  test('pide fecha, costo, especialista, quién paga y una cuenta que se pueda usar', () => {
    expect(() => armarArreglado(listo({ fechaArranque: undefined }))).toThrow(/fecha de arranque/);
    expect(() => armarArreglado(listo({ fecha: '' }))).toThrow(/fecha/);
    expect(() => armarArreglado(listo({ fecha: '2026-11-30' }))).toThrow(/desde el/);
    expect(() => armarArreglado(listo({ fecha: '2026-12-21' }))).toThrow(/posterior a hoy/);
    expect(() => armarArreglado(listo({ fecha: '2026-12-09' }))).toThrow(/aviso/);
    expect(() => armarArreglado(listo({ costo: 0 }))).toThrow(/mayor que cero/);
    expect(() => armarArreglado(listo({ especialista: ' ' }))).toThrow(/especialista|quién/);
    expect(() => armarArreglado(listo({ pagaQuien: '' }))).toThrow(/paga/);
    expect(armarArreglado(listo({ cuenta: chica })).cambios.cuentaId).toBe('chica');
    expect(() => armarArreglado(listo({ cuenta: grande }))).toThrow(/cuenta/);
    expect(() => armarArreglado(listo({ cuenta: grande, usuario: admin }))).toThrow(/cuenta/);
    expect(() => armarArreglado(listo({ moneda: 'USD' }))).toThrow(/dólares/);
    expect(() => armarArreglado(listo({ arreglo: { ...pendiente, etapa: 'Arreglado' } }))).toThrow(/ya está/);
    expect(armarArreglado(listo({ cuenta: chica, usuario: admin })).cambios.cuentaId).toBe('chica');
  });
});

describe('Pagado se calcula', () => {
  const arreglado = { ...pendiente, ...armarArreglado(listo()).cambios };
  test('a cargo del propietario: cuando su movimiento está en una liquidación pagada', () => {
    expect(estadoArreglo(arreglado)).toBe('Arreglado – se descuenta en la próxima liquidación');
    expect(estadoArreglo(arreglado, { liquidaciones: [{ estado: 'Pagada parcial', movimientos: ['m1'] }] })).not.toBe('Pagado');
    expect(estadoArreglo(arreglado, { liquidaciones: [{ estado: 'Pagada', movimientos: ['m1'] }] })).toBe('Pagado');
  });
  const delInq = { ...pendiente, ...armarArreglado(listo({ contratos: [contrato], pagaQuien: 'inquilino', periodoCargo: '2026-12' })).cambios };
  const fuentes = { gastos: [], arreglos: [delInq] };
  const pago = (pagado) => ({ id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', importe: 100000, estado: 'Pagado', pagado });
  test('a cargo del inquilino: cuando ese mes no tiene saldo, contado por montos', () => {
    expect(estadoArreglo(delInq, { pagos: [], cargos: fuentes })).toBe('Arreglado – se cobra con el alquiler de diciembre 2026');
    expect(estadoArreglo(delInq, { pagos: [pago(100000)], cargos: fuentes })).not.toBe('Pagado');
    expect(estadoArreglo(delInq, { pagos: [pago(130000)], cargos: fuentes })).toBe('Pagado');
  });
  test('antes de arreglar muestra la etapa; anulado, anulado', () => {
    expect(estadoArreglo(pendiente)).toBe('Pendiente');
    expect(estadoArreglo({ ...arreglado, anulado: { motivo: 'x' } })).toBe('Anulado');
  });
});

describe('cargos por arreglos', () => {
  const delInq = { id: 'a1', ...pendiente, ...armarArreglado(listo({ contratos: [contrato], pagaQuien: 'inquilino', periodoCargo: '2026-12' })).cambios };
  const fuentes = { gastos: [], arreglos: [delInq] };
  test('solo los arreglados, no anulados y a cargo del inquilino', () => {
    const otros = [{ ...delInq, id: 'x', anulado: { motivo: 'x' } }, { ...delInq, id: 'y', etapa: 'En curso' }, { ...delInq, id: 'z', pagaQuien: 'propietario' }];
    expect(cargosDelMes('c1', '2026-12', [], [delInq, ...otros])).toEqual([{ id: 'a1', origen: 'arreglo', concepto: 'Arreglo – Pérdida en el baño', monto: 30000, ownerId: 'ana' }]);
  });
  test('suman al total del mes y a la deuda', () => {
    const [p] = cobrosDelMes([contrato], [], '2026-12', HOY, fuentes);
    expect(conCargos(p, fuentes).cargos).toHaveLength(1);
    expect(deudas([contrato], [], HOY, fuentes)[0].saldo).toBe(130000);
  });
  test('un mes sin cobro guardado que solo tiene un arreglo no desaparece', () => {
    const fin = { ...contrato, estado: 'Finalizado' };
    expect(cobrosDelMes([fin], [], '2026-12', HOY, fuentes)).toHaveLength(1);
    expect(deudas([fin], [], HOY, fuentes)[0].saldo).toBe(30000);
  });
});

describe('listas', () => {
  const a = (id, extra) => ({ id, propertyId: 'pr1', ownerId: 'ana', etapa: 'Pendiente', fechaAviso: '2026-12-05', ...extra });
  const lista = [a('viejo', { fechaAviso: '2026-12-01' }), a('urg', { urgente: true }), a('curso', { etapa: 'En curso', propertyId: 'pr2', ownerId: null }),
    a('dic', { etapa: 'Arreglado', fechaArreglado: '2026-12-02' }), a('dic2', { etapa: 'Arreglado', fechaArreglado: '2026-12-09', anulado: { motivo: 'x' } }), a('nov', { etapa: 'Arreglado', fechaArreglado: '2026-11-30' })];
  const ids = (x) => x.map((y) => y.id);
  test('por etapa: urgentes primero y después el aviso más viejo', () => {
    expect(ids(arreglosPorEtapa(lista, 'Pendiente'))).toEqual(['urg', 'viejo']);
    expect(ids(arreglosPorEtapa(lista, 'En curso', { ownerId: 'sinAsignar' }))).toEqual(['curso']);
    expect(ids(arreglosPorEtapa(lista, 'En curso', { propertyId: 'pr1' }))).toEqual([]);
  });
  test('arreglados por mes, el más nuevo primero, con los anulados', () => {
    expect(ids(arregladosDelMes(lista, '2026-12'))).toEqual(['dic2', 'dic']);
    expect(ids(arregladosDelMes(lista, '2026-11', { ownerId: 'ana' }))).toEqual(['nov']);
  });
  test('quién anula', () => {
    const hoy = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    const x = (cuentaId, extra = {}) => ({ etapa: 'Arreglado', cuentaId, historial: [{ etapa: 'Arreglado', fecha: hoy, por: 'e' }], ...extra });
    const cuentas = [banco, chica, grande];
    expect(anularArregloPermitido(x('banco'), cuentas, empleado)).toBe(true);
    expect(anularArregloPermitido(x('chica'), cuentas, empleado)).toBe(true);
    expect(anularArregloPermitido(x('grande'), cuentas, empleado)).toBe(false);
    expect(anularArregloPermitido(x('chica'), cuentas, admin)).toBe(true);
    expect(anularArregloPermitido(x('banco', { anulado: {} }), cuentas, admin)).toBe(false);
    expect(anularArregloPermitido({ etapa: 'Pendiente' }, cuentas, admin)).toBe(false);
  });
});

describe('tarjeta de Arreglos en Inicio', () => {
  const ab = (id, extra = {}) => ({ id, propertyId: 'pr1', descripcion: 'Algo', etapa: 'Pendiente', urgente: false, fechaAviso: '2026-12-10', ...extra });

  test('diasDesde cuenta días de calendario y nunca es negativo', () => {
    expect(diasDesde('2026-12-10', '2026-12-20')).toBe(10);
    expect(diasDesde('2026-12-20', '2026-12-20')).toBe(0);
    expect(diasDesde('2026-11-30', '2026-12-01')).toBe(1);
    expect(diasDesde('2025-12-20', '2026-12-20')).toBe(365);
    expect(diasDesde('2026-12-25', '2026-12-20')).toBe(0);
    expect(diasDesde('', '2026-12-20')).toBe(0);
  });

  test('textoHace', () => {
    expect(textoHace(0)).toBe('hoy');
    expect(textoHace(1)).toBe('hace 1 día');
    expect(textoHace(12)).toBe('hace 12 días');
  });

  test('cuenta pendientes y en curso, sin anulados ni arreglados', () => {
    const r = resumenAbiertos([ab('1'), ab('2', { etapa: 'En curso' }), ab('3', { anulado: { por: 'a' } }), ab('4', { etapa: 'Arreglado' }), ab('5', { urgente: true })], HOY);
    expect(r.pendientes).toBe(2);
    expect(r.enCurso).toBe(1);
    expect(r.urgentes).toBe(1);
    expect(r.destacados.map((a) => a.id)).toEqual(['5', '1', '2']);
  });

  test('primero los urgentes y después el aviso más viejo; tope de 5', () => {
    const lista = [ab('v', { fechaAviso: '2026-11-01' }), ab('u2', { urgente: true, fechaAviso: '2026-12-05' }), ab('u1', { urgente: true, fechaAviso: '2026-12-01', etapa: 'En curso' }),
      ab('n', { fechaAviso: '2026-12-15' }), ab('m', { fechaAviso: '2026-12-02' }), ab('z', { fechaAviso: '2026-12-18' })];
    const r = resumenAbiertos(lista, HOY);
    expect(r.destacados.map((a) => a.id)).toEqual(['u1', 'u2', 'v', 'm', 'n']);
    expect(r.pendientes + r.enCurso).toBe(6);
    expect(r.destacados[0]).toMatchObject({ propertyId: 'pr1', descripcion: 'Algo', etapa: 'En curso', urgente: true, dias: 19 });
  });

  test('empates por fecha: orden estable por id; sin arreglos abiertos todo en cero', () => {
    expect(resumenAbiertos([ab('b'), ab('a')], HOY).destacados.map((a) => a.id)).toEqual(['a', 'b']);
    expect(resumenAbiertos([], HOY)).toEqual({ pendientes: 0, enCurso: 0, urgentes: 0, destacados: [] });
  });
});
