import { describe, expect, test } from 'vitest';
import { anularPago, anularPagoPermitido, armarArreglo, armarPago, arregladosDelMes, arreglosAPagar, arreglosPorEtapa, cambiarEtapa, CAMPOS_PAGO, diasDesde, estadoArreglo, liquidacionDelPago, faltaPagar, fechaDePago, marcarArreglado, motivoDeAnulacion, pagadosDelMes, resumenAbiertos, sePuedeAnular, sePuedeBorrar, textoHace } from '../../src/domain/arreglos.js';
import { cargosDelMes, conCargos } from '../../src/domain/cargos.js';
import { cobrosDelMes, deudas } from '../../src/domain/consultas.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';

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
const hecho = (extra = {}) => ({ arreglo: pendiente, fecha: '2026-12-15', costo: 0, especialista: '', moneda: 'ARS', usuario: empleado, hoy: HOY, ...extra });
const aPagar = { ...pendiente, ...marcarArreglado(hecho()) };
// el pago de uno arreglado el 15/12
const listo = (extra = {}) => ({
  arreglo: aPagar, movimientoId: 'm1', propiedad: casa, contratos: [], fecha: '2026-12-15', costo: 30000, especialista: ' Plomero de prueba ', moneda: 'ARS',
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
    expect(() => cambiarEtapa({ ...pendiente, etapa: 'Arreglado', movimientoId: 'm1' }, 'En curso', admin, HOY)).toThrow(/anular/);
    expect(() => armarArreglo(alta({ anterior: { ...pendiente, etapa: 'Arreglado', movimientoId: 'm1' } }))).toThrow(/anular/);
  });
});

describe('marcar arreglado: no mueve plata', () => {
  test('sin especialista ni costo, y sin nada del pago', () => {
    const cambios = marcarArreglado(hecho());
    expect(cambios).toEqual({ etapa: 'Arreglado', fechaArreglado: '2026-12-15', costo: null, moneda: 'ARS', especialista: '', historial: [...pendiente.historial, { etapa: 'Arreglado', fecha: HOY, por: 'e' }] });
    expect(marcarArreglado(hecho({ costo: 500, especialista: ' Plomero ' }))).toMatchObject({ costo: 500, especialista: 'Plomero' });
    expect(faltaPagar(aPagar)).toBe(true);
    expect(fechaDePago(aPagar)).toBe('');
  });
  test('la fecha: obligatoria, ni antes del aviso ni después de hoy', () => {
    expect(() => marcarArreglado(hecho({ fecha: '' }))).toThrow(/fecha/);
    expect(() => marcarArreglado(hecho({ fecha: '2026-12-09' }))).toThrow(/aviso/);
    expect(() => marcarArreglado(hecho({ fecha: '2026-12-21' }))).toThrow(/posterior a hoy/);
    expect(() => marcarArreglado(hecho({ costo: -1 }))).toThrow(/mayor que cero/);
    expect(() => marcarArreglado(hecho({ moneda: '' }))).toThrow(/moneda/);
    expect(() => marcarArreglado(hecho({ arreglo: aPagar }))).toThrow(/ya está/);
  });
  test('sin pagar se edita (sigue arreglado) y puede volver a En curso', () => {
    const editado = armarArreglo(alta({ anterior: aPagar, etapa: 'Arreglado', fechaArreglado: '2026-12-16', costo: 700 }));
    expect(editado).toMatchObject({ etapa: 'Arreglado', fechaArreglado: '2026-12-16', costo: 700, historial: aPagar.historial });
    expect(() => armarArreglo(alta({ anterior: aPagar, etapa: 'Arreglado', fechaArreglado: '2026-12-01' }))).toThrow(/aviso/);
    expect(() => armarArreglo(alta({ anterior: aPagar }))).toThrow(/cambió de etapa/);
    expect(cambiarEtapa(aPagar, 'En curso', admin, HOY).etapa).toBe('En curso');
  });
});

describe('registrar el pago al técnico', () => {
  test('guarda los datos del pago y arma el egreso con la parte del propietario', () => {
    const { cambios, movimiento } = armarPago(listo());
    expect(cambios).toMatchObject({ fechaPago: '2026-12-15', costo: 30000, moneda: 'ARS', especialista: 'Plomero de prueba', cuentaId: 'banco', movimientoId: 'm1', pagaQuien: 'propietario', ownerId: 'ana', contractId: null });
    expect('periodoCargo' in cambios || 'etapa' in cambios || 'fechaArreglado' in cambios).toBe(false);
    expect(cambios.historial.at(-1)).toEqual({ etapa: 'Pago al técnico', fecha: HOY, por: 'e' });
    expect(movimiento).toEqual({
      cuentaId: 'banco', moneda: 'ARS', tipo: 'egreso', monto: 30000, fecha: '2026-12-15', reparto: [{ titular: 'prop:ana', monto: 30000 }],
      origen: { tipo: 'arreglo', id: 'a1', detalle: 'Pérdida en el baño – Calle Uno 100' }, propertyId: 'pr1', contractId: null, periodo: '2026-12', soloAdmin: false, creadoPor: 'e',
    });
  });
  test('puede ser anterior al arreglo; el movimiento va con la fecha de pago', () => {
    const { cambios, movimiento } = armarPago(listo({ fecha: '2026-12-03', contratos: [contrato] }));
    expect([cambios.fechaPago, movimiento.fecha, movimiento.periodo, movimiento.contractId]).toEqual(['2026-12-03', '2026-12-03', '2026-12', 'c1']);
  });
  test('toma el dueño actual; sin dueño va a "Sin asignar"', () => {
    expect(armarPago(listo({ propiedad: { ...casa, ownerId: 'beto' } })).movimiento.reparto[0].titular).toBe('prop:beto');
    expect(armarPago(listo({ propiedad: { ...casa, ownerId: '' } })).movimiento.reparto[0].titular).toBe('sinAsignar');
  });
  test('a cargo del inquilino: contrato activo y mes', () => {
    const { cambios } = armarPago(listo({ contratos: [contrato], pagaQuien: 'inquilino', periodoCargo: '2026-12' }));
    expect([cambios.pagaQuien, cambios.contractId, cambios.periodoCargo]).toEqual(['inquilino', 'c1', '2026-12']);
    expect(() => armarPago(listo({ pagaQuien: 'inquilino', periodoCargo: '2026-12' }))).toThrow(/contrato activo/);
    expect(() => armarPago(listo({ contratos: [contrato], pagaQuien: 'inquilino' }))).toThrow(/mes/);
  });
  test('pide fecha, costo, especialista, quién paga y una cuenta que se pueda usar, y que esté arreglado y sin pagar', () => {
    expect(() => armarPago(listo({ fechaArranque: undefined }))).toThrow(/fecha de arranque/);
    expect(() => armarPago(listo({ fecha: '' }))).toThrow(/fecha/);
    expect(() => armarPago(listo({ fecha: '2026-11-30' }))).toThrow(/desde el/);
    expect(() => armarPago(listo({ fecha: '2026-12-21' }))).toThrow(/posterior a hoy/);
    expect(() => armarPago(listo({ costo: 0 }))).toThrow(/mayor que cero/);
    expect(() => armarPago(listo({ especialista: ' ' }))).toThrow(/especialista|quién/);
    expect(() => armarPago(listo({ pagaQuien: '' }))).toThrow(/paga/);
    expect(armarPago(listo({ cuenta: chica })).cambios.cuentaId).toBe('chica');
    expect(() => armarPago(listo({ cuenta: grande }))).toThrow(/cuenta/);
    expect(() => armarPago(listo({ cuenta: grande, usuario: admin }))).toThrow(/cuenta/);
    expect(() => armarPago(listo({ moneda: 'USD' }))).toThrow(/dólares/);
    expect(() => armarPago(listo({ arreglo: { ...aPagar, movimientoId: 'm0' } }))).toThrow(/ya está/);
    expect(() => armarPago(listo({ arreglo: pendiente }))).toThrow(/marcarlo como arreglado/);
    expect(armarPago(listo({ cuenta: chica, usuario: admin })).cambios.cuentaId).toBe('chica');
  });
});

describe('lo que se muestra se calcula', () => {
  const arreglado = { ...aPagar, ...armarPago(listo()).cambios };
  test('a cargo del propietario: cuando su movimiento está en una liquidación pagada', () => {
    expect(estadoArreglo(arreglado)).toBe('Pagado al técnico – se descuenta en la próxima liquidación');
    const con = (estado) => ({ liquidaciones: [{ numero: 12, estado, movimientos: ['m1'] }] });
    expect(estadoArreglo(arreglado, con('Emitida'))).toBe('En la liquidación N° 0012, pendiente de pago');
    expect(estadoArreglo(arreglado, con('Pagada parcial'))).toBe('En la liquidación N° 0012, pendiente de pago');
    expect(estadoArreglo(arreglado, con('Pagada'))).toBe('Liquidado en la N° 0012');
    expect(estadoArreglo(arreglado, con('Anulada'))).toBe('Pagado al técnico – se descuenta en la próxima liquidación');
    expect(liquidacionDelPago(arreglado, con('Emitida').liquidaciones).numero).toBe(12);
    expect(liquidacionDelPago(arreglado, con('Anulada').liquidaciones)).toBe(undefined);
    expect(liquidacionDelPago(aPagar, [{ estado: 'Emitida', movimientos: [undefined] }])).toBe(undefined);
  });
  const delInq = { ...aPagar, ...armarPago(listo({ contratos: [contrato], pagaQuien: 'inquilino', periodoCargo: '2026-12' })).cambios };
  const fuentes = { gastos: [], arreglos: [delInq] };
  const pago = (pagado) => ({ id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', importe: 100000, estado: 'Pagado', pagado });
  test('a cargo del inquilino: cuando ese mes no tiene saldo, contado por montos', () => {
    expect(estadoArreglo(delInq, { pagos: [], cargos: fuentes })).toBe('Pagado al técnico – se cobra con el alquiler de diciembre 2026');
    expect(estadoArreglo(delInq, { pagos: [pago(100000)], cargos: fuentes })).not.toBe('Cobrado al inquilino');
    expect(estadoArreglo(delInq, { pagos: [pago(130000)], cargos: fuentes })).toBe('Cobrado al inquilino');
    const liquidaciones = [{ numero: 12, estado: 'Emitida', movimientos: ['m1'] }];
    expect(estadoArreglo(delInq, { pagos: [pago(130000)], cargos: fuentes, liquidaciones })).toBe('Cobrado al inquilino · liquidación N° 0012');
    expect(estadoArreglo(delInq, { pagos: [], cargos: fuentes, liquidaciones })).toBe('Pagado al técnico – se cobra con el alquiler de diciembre 2026 · liquidación N° 0012');
  });
  test('antes de arreglar muestra la etapa; sin pagar, que falta; anulado, anulado', () => {
    expect(estadoArreglo(aPagar)).toBe('Falta pagarle al técnico');
    expect(estadoArreglo(pendiente)).toBe('Pendiente');
    expect(estadoArreglo({ ...arreglado, anulado: { motivo: 'x' } })).toBe('Anulado');
  });
});

describe('cargos por arreglos', () => {
  const delInq = { ...aPagar, ...armarPago(listo({ contratos: [contrato], pagaQuien: 'inquilino', periodoCargo: '2026-12' })).cambios };
  const fuentes = { gastos: [], arreglos: [delInq] };
  test('solo los pagados al técnico, no anulados y a cargo del inquilino', () => {
    const otros = [{ ...delInq, id: 'x', anulado: { motivo: 'x' } }, { ...delInq, id: 'y', etapa: 'En curso' }, { ...delInq, id: 'z', pagaQuien: 'propietario' },
      { ...delInq, id: 'w', movimientoId: undefined }, { ...aPagar, id: 'v', pagaQuien: 'inquilino', contractId: 'c1', costo: 9000 }];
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

describe('uno a pagar no mueve nada; anular el pago y volver a pagar', () => {
  const delInq = { ...aPagar, pagaQuien: 'inquilino', contractId: 'c1', costo: 30000 };
  const cargo = { contratos: [contrato], pagaQuien: 'inquilino', periodoCargo: '2026-12' };
  const sinPagar = { gastos: [], arreglos: [delInq] };
  test('a pagar: ni cargo al inquilino, ni deuda, ni movimiento que baje el saldo', () => {
    expect(cobrosDelMes([contrato], [], '2026-12', HOY, sinPagar)[0].cargos).toBeUndefined();
    expect(deudas([contrato], [], HOY, sinPagar)[0].saldo).toBe(100000);
    expect(saldoPropietario('ana', []).ARS).toBe(0);
    expect(saldoPropietario('ana', [armarPago(listo()).movimiento]).ARS).toBe(-30000);
  });
  test('anular saca lo del pago y anota quién; pagar de nuevo vuelve a contar', () => {
    const pagado = { ...delInq, ...armarPago(listo({ arreglo: delInq, ...cargo })).cambios };
    const queda = { ...pagado, ...anularPago(pagado, admin, HOY) };
    CAMPOS_PAGO.forEach((k) => delete queda[k]);
    expect(queda).toMatchObject({ etapa: 'Arreglado', descripcion: 'Pérdida en el baño', fechaArreglado: '2026-12-15', especialista: 'Plomero de prueba', costo: 30000 });
    expect(queda.historial.at(-1)).toEqual({ etapa: 'Pago anulado', fecha: HOY, por: 'a' });
    expect(faltaPagar(queda)).toBe(true);
    expect(cargosDelMes('c1', '2026-12', [], [queda])).toEqual([]);
    const otra = { ...queda, ...armarPago(listo({ arreglo: queda, movimientoId: 'm2', ...cargo })).cambios };
    expect(otra.movimientoId).toBe('m2');
    expect(cargosDelMes('c1', '2026-12', [], [otra])).toHaveLength(1);
    expect(() => anularPago(queda, admin, HOY)).toThrow(/no tiene un pago/);
    expect(() => anularPago({ ...pagado, anulado: {} }, admin, HOY)).toThrow(/no tiene un pago/);
  });
  test('el que tuvo un pago no se borra: se anula, sale de "A pagar", no suma deuda y no cambia más', () => {
    const pagado = { ...delInq, ...armarPago(listo({ arreglo: delInq, ...cargo })).cambios };
    const conMarca = { ...pagado, ...anularPago(pagado, admin, HOY) };
    CAMPOS_PAGO.forEach((k) => delete conMarca[k]);
    expect([delInq, pagado, conMarca].map(sePuedeBorrar)).toEqual([true, false, false]);
    expect([delInq, pagado, conMarca].map(sePuedeAnular)).toEqual([false, false, true]);
    // la marca sigue al editarlo, al volver a En curso y al pagarlo de nuevo
    expect(sePuedeBorrar({ ...conMarca, ...cambiarEtapa(conMarca, 'En curso', admin, HOY) })).toBe(false);
    expect('tuvoPago' in armarPago(listo({ arreglo: conMarca, movimientoId: 'm2', ...cargo })).cambios).toBe(false);
    const anulado = { ...conMarca, anulado: { por: 'a', en: new Date('2026-12-20T15:00:00Z'), motivo: motivoDeAnulacion(' Cargado por error ') } };
    expect(anulado.anulado.motivo).toBe('Cargado por error');
    expect(() => motivoDeAnulacion('  ')).toThrow(/motivo/);
    expect(estadoArreglo(anulado)).toBe('Anulado');
    expect(arreglosAPagar([anulado])).toEqual([]);
    expect(arregladosDelMes([anulado], '2026-12')).toEqual([anulado]);
    expect(deudas([contrato], [], HOY, { gastos: [], arreglos: [anulado] })[0].saldo).toBe(100000);
    expect([sePuedeBorrar(anulado), sePuedeAnular(anulado)]).toEqual([false, false]);
    expect(() => armarPago(listo({ arreglo: anulado }))).toThrow(/anulado/);
    expect(() => cambiarEtapa(anulado, 'En curso', admin, HOY)).toThrow(/anulado/);
    expect(() => marcarArreglado({ arreglo: { ...anulado, etapa: 'En curso' }, fecha: '2026-12-15', moneda: 'ARS', usuario: admin, hoy: HOY })).toThrow(/anulado/);
    // anulado estando En curso: en el historial va en el mes en que se anuló
    const { fechaArreglado, ...enCurso } = { ...anulado, etapa: 'En curso' };
    expect(arregladosDelMes([enCurso], '2026-12')).toEqual([enCurso]);
    expect(arregladosDelMes([enCurso], '2026-11')).toEqual([]);
    expect(arreglosPorEtapa([enCurso], 'En curso')).toEqual([]);
  });
  test('uno viejo, sin fechaPago, está pagado en su fecha de arreglado', () => {
    const viejo = { ...pendiente, etapa: 'Arreglado', fechaArreglado: '2026-11-30', movimientoId: 'm0', cuentaId: 'banco', costo: 100 };
    const nuevo = { ...aPagar, ...armarPago(listo({ fecha: '2026-12-16' })).cambios, id: 'n', fechaArreglado: '2026-11-29' };
    expect(faltaPagar(viejo)).toBe(false);
    expect(fechaDePago(viejo)).toBe('2026-11-30');
    expect(pagadosDelMes([viejo, nuevo, aPagar], '2026-11').map((a) => a.id)).toEqual(['a1']);
    expect(pagadosDelMes([viejo, nuevo, aPagar], '2026-12').map((a) => a.id)).toEqual(['n']);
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
  test('a pagar: de cualquier mes, el más viejo primero, sin pagados ni anulados', () => {
    const pagado = a('pagado', { etapa: 'Arreglado', fechaArreglado: '2026-10-01', movimientoId: 'm' });
    expect(ids(arreglosAPagar([...lista, pagado]))).toEqual(['nov', 'dic']);
    expect(ids(arreglosAPagar(lista, { propertyId: 'pr2' }))).toEqual([]);
  });
  test('quién anula', () => {
    const hoy = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    const x = (cuentaId, extra = {}) => ({ etapa: 'Arreglado', movimientoId: 'm', cuentaId, historial: [{ etapa: 'Arreglado', fecha: hoy, por: 'e' }], ...extra });
    const cuentas = [banco, chica, grande];
    expect(anularPagoPermitido(x('banco'), cuentas, empleado)).toBe(true);
    expect(anularPagoPermitido(x('chica'), cuentas, empleado)).toBe(true);
    expect(anularPagoPermitido(x('grande'), cuentas, empleado)).toBe(false);
    expect(anularPagoPermitido(x('chica'), cuentas, admin)).toBe(true);
    expect(anularPagoPermitido(x('banco', { anulado: {} }), cuentas, admin)).toBe(false);
    expect(anularPagoPermitido({ etapa: 'Pendiente' }, cuentas, admin)).toBe(false);
    expect(anularPagoPermitido(x('banco', { movimientoId: undefined }), cuentas, admin)).toBe(false);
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
