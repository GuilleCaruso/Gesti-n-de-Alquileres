import { describe, expect, it } from 'vitest';
import { cobrosDelMes, deudas, estadoPropiedad } from '../../src/domain/consultas.js';
import { antesDeReactivar, contratoReactivado, deudaAlReactivar, mesesParaReactivar, motivosNoReactivar } from '../../src/domain/reactivar.js';

const HOY = '2026-12-26';
const pr = { id: 'p1', estado: 'Disponible' };
// cargado y finalizado el mismo día, con fecha de fin futura
const c = {
  id: 'c1', numero: '7', propertyId: 'p1', estado: 'Finalizado', inicio: '2025-03-01', fin: '2027-02-28', alquilerActual: 1000, diaVencimiento: 10, historial: [],
  creadoEn: { toDate: () => new Date('2026-12-26T12:00:00Z') }, finalizadoEl: HOY, entrega: { fecha: HOY, servicios: [] },
};
const nada = { pagos: [], gastos: [], arreglos: [] };
const pago = (periodo, pagado) => ({ id: `c1_${periodo}`, contractId: 'c1', periodo, importe: 1000, pagado, estado: pagado >= 1000 ? 'Pagado' : 'Parcial', cobros: [{ monto: pagado }], vencimiento: `${periodo}-10` });
const motivos = (mas = {}, contrato = c) => motivosNoReactivar(contrato, { propiedad: pr, contratos: [contrato], boletas: [], boletasServicios: [], ...mas });
const boleta = (mas = {}) => ({ id: 'b', propertyId: 'p1', contractId: 'c1', contratoNuevoId: null, tipo: 'Gas', desde: '2026-12-01', hasta: '2026-12-31', quien: 'propietario', ...mas });

describe('cuándo no se puede reactivar', () => {
  it('el caso común se puede, aunque la fecha de fin haya pasado', () => {
    expect(motivos()).toEqual([]);
    expect(motivos({}, { ...c, fin: '2026-06-30' })).toEqual([]);
  });
  it('si ya está activo, la propiedad está de baja o tiene otro contrato activo', () => {
    expect(motivos({}, { ...c, estado: 'Activo' })[0]).toContain('ya no está finalizado');
    expect(motivos({ propiedad: { ...pr, estado: 'Baja' } })[0]).toContain('baja');
    expect(motivos({ propiedad: null })[0]).toContain('baja');
    expect(motivos({ contratos: [c, { id: 'c2', propertyId: 'p1', estado: 'Activo', numero: '9' }] })[0]).toContain('N° 9');
    expect(motivos({ contratos: [c, { id: 'c2', propertyId: 'p1', estado: 'Finalizado' }] })).toEqual([]);
  });
  it('con deudas pendientes en "Ya se fueron"; pagadas o anuladas no molestan', () => {
    const b = { id: 'x', contractId: 'c1', concepto: 'Luz', periodoDesde: '2026-11' };
    expect(motivos({ boletas: [b] })[0]).toContain('Luz · Noviembre 2026');
    expect(motivos({ boletas: [{ ...b, pagada: {} }, { ...b, anulada: {} }] })).toEqual([]);
  });
  it('con boletas de servicios repartidas desde el cierre, sea a quien sea', () => {
    expect(motivos({ boletasServicios: [boleta()] })[0]).toContain('Gas del 01/12/2026 al 31/12/2026');
    expect(motivos({ boletasServicios: [boleta({ contractId: 'viejo' })] })).toHaveLength(1);
    expect(motivos({ boletasServicios: [boleta({ anulado: {} }), boleta({ contractId: 'viejo', hasta: '2026-11-30' }), boleta({ contractId: 'viejo', contratoNuevoId: 'c1' })] })).toEqual([]);
  });
  it('uno que no había empezado: solo cuentan las boletas que llegan a su inicio', () => {
    const futuro = { ...c, inicio: '2027-01-01', fin: '2028-12-31' };
    expect(motivos({ boletasServicios: [boleta({ contractId: 'viejo' })] }, futuro)).toEqual([]);
    expect(motivos({ boletasServicios: [boleta({ contractId: 'viejo', hasta: '2027-01-15' })] }, futuro)).toHaveLength(1);
  });
});

describe('desde qué mes se controla la deuda', () => {
  it('propone el mes actual y no ofrece meses anteriores al inicio', () => {
    const r = mesesParaReactivar({ ...c, inicio: '2026-10-15' }, HOY);
    expect(r).toEqual({ opciones: ['2026-12', '2026-11', '2026-10'], valor: '2026-12' });
    expect(mesesParaReactivar({ ...c, deudaDesde: '2025-06' }, HOY).opciones).toContain('2025-06');
  });
  it('si todavía no empezó, su mes de inicio', () => {
    expect(mesesParaReactivar({ ...c, inicio: '2027-01-01' }, HOY)).toEqual({ opciones: ['2027-01'], valor: '2027-01' });
  });
});

describe('la deuda que va a figurar', () => {
  it('es la misma que calcula Deudores, desde el mes elegido y sin lo cobrado', () => {
    const datos = { ...nada, pagos: [pago('2026-10', 1000), pago('2026-11', 400)] };
    const r = deudaAlReactivar(c, '2026-09', datos, HOY);
    expect(r.items.map((i) => [i.periodo, i.saldo])).toEqual([['2026-09', 1000], ['2026-11', 600], ['2026-12', 1000]]);
    expect(r.saldo).toBe(2600);
    expect(r.items).toEqual(deudas([contratoReactivado(c, '2026-09')], datos.pagos, HOY)[0].items);
  });
  it('el mes actual sin vencer se muestra aparte', () => {
    const r = deudaAlReactivar(c, '2026-12', nada, '2026-12-05');
    expect(r.items).toEqual([]);
    expect(r.porVencer).toEqual({ periodo: '2026-12', saldo: 1000, vencimiento: '2026-12-10' });
    expect(deudaAlReactivar(c, '2026-12', { ...nada, pagos: [pago('2026-12', 1000)] }, '2026-12-05').porVencer).toBe(null);
    expect(deudaAlReactivar({ ...c, inicio: '2027-01-01' }, '2027-01', nada, HOY)).toMatchObject({ items: [], porVencer: null });
  });
  it('avisa lo que hoy se debe y dejaría de figurar por el mes elegido', () => {
    const viejo = { ...c, deudaDesde: '2026-10' };
    expect(deudaAlReactivar(viejo, '2026-12', nada, HOY).dejan.map((i) => i.periodo)).toEqual(['2026-10', '2026-11']);
    expect(deudaAlReactivar(viejo, '2026-10', nada, HOY).dejan).toEqual([]);
  });
  it('con la deuda cerrada, lo que vuelve a contar está en el detalle, y el cierre no queda para la próxima vez', () => {
    const cerrado = { ...c, deudaDesde: '2026-10', deudaCerrada: { hasta: '2026-12', motivo: 'Incobrable' } };
    expect(deudas([cerrado], [], HOY)).toEqual([]);
    expect(deudaAlReactivar(cerrado, '2026-11', nada, HOY).items.map((i) => i.periodo)).toEqual(['2026-11', '2026-12']);
    expect(contratoReactivado(cerrado, '2026-11').deudaCerrada).toBeUndefined();
  });
  it('vencido: se sigue cobrando hasta el mes actual', () => {
    expect(deudaAlReactivar({ ...c, fin: '2026-06-30' }, '2026-12', nada, HOY).items.map((i) => i.periodo)).toEqual(['2026-12']);
  });
});

it('reactivado vuelve a Cobranzas y a la propiedad alquilada; lo que tenía queda guardado', () => {
  const nuevo = contratoReactivado(c, '2026-12');
  expect(nuevo).toMatchObject({ estado: 'Activo', deudaDesde: '2026-12', numero: '7' });
  expect(nuevo.finalizadoEl).toBeUndefined();
  expect(nuevo.entrega).toBeUndefined();
  expect(estadoPropiedad(pr, [nuevo])).toBe('Alquilada');
  expect(cobrosDelMes([nuevo], [], '2026-12', HOY)).toHaveLength(1);
  // sin `deudaDesde` cargado, no se inventa: al deshacer se borra
  expect(antesDeReactivar(c)).toEqual({ estado: 'Finalizado', finalizadoEl: HOY, entrega: c.entrega });
});
