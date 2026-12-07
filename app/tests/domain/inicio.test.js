import { describe, expect, it } from 'vitest';
import { atencionInmediata, cajaElegida, cobradoPorMes, contratosPorTerminar, deudoresSinMontos, diasDeAtraso, honorariosDelMes, iniciales, porPagarAPropietarios, seleccionCajaValida, textoMillones } from '../../src/domain/inicio.js';
import { saldoCuenta, totalesPorMoneda } from '../../src/domain/caja.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';

const HOY = '2026-12-06';
const personas = [{ id: 'p1', nombre: 'Juan', apellido: 'Pérez' }, { id: 'p2', nombre: 'Laura', apellido: 'Gómez' }, { id: 'p3', nombre: 'Ramiro', apellido: 'Sosa' }];
const propiedades = [{ id: 'a', direccion: 'Belgrano 310' }, { id: 'b', direccion: 'Mitre 20' }, { id: 'c', direccion: 'Moreno 50' }];
const contrato = (id, tenantId, propertyId, extra = {}) => ({ id, numero: id.toUpperCase(), tenantId, propertyId, estado: 'Activo', diaVencimiento: 10, moneda: 'ARS', ...extra });
const deuda = (c, periodos, saldo = 100000) => ({ contrato: c, moneda: c.moneda, items: periodos.map((periodo) => ({ periodo, saldo })), saldo: saldo * periodos.length });

describe('atraso de una deuda', () => {
  it('cuenta desde el vencimiento del mes más viejo', () => {
    expect(diasDeAtraso(deuda(contrato('c1', 'p1', 'a'), ['2026-11']), HOY)).toBe(26);
    expect(diasDeAtraso(deuda(contrato('c1', 'p1', 'a', { diaVencimiento: 31 }), ['2026-11']), HOY)).toBe(6); // el 31 de noviembre es el 30
  });
  it('un vencimiento futuro no da días negativos', () => {
    expect(diasDeAtraso(deuda(contrato('c1', 'p1', 'a', { diaVencimiento: 20 }), ['2026-12']), HOY)).toBe(0);
  });
});

describe('atención inmediata', () => {
  const c1 = contrato('c1', 'p1', 'a'); const c2 = contrato('c2', 'p2', 'b'); const c3 = contrato('c3', 'p3', 'c');
  const deudas = [deuda(c1, ['2026-10', '2026-11'], 122900), deuda(c2, ['2026-12'], 120000), deuda(c3, ['2026-11'], 50000)];
  const arreglos = [{ id: 'r1', propertyId: 'a', descripcion: 'Olor a gas', etapa: 'Pendiente', urgente: true, fechaAviso: HOY }, { id: 'r2', propertyId: 'b', descripcion: 'Persiana', etapa: 'En curso', urgente: false, fechaAviso: '2026-11-01' }];
  const contratos = [contrato('k1', 'p1', 'a', { numero: '4587', fin: '2026-12-18' }), contrato('k2', 'p2', 'b', { numero: '3980', fin: '2026-11-30' }), contrato('k3', 'p3', 'c', { numero: '9', fin: '2028-01-01' })];
  const lista = (extra = {}) => atencionInmediata({ deudas, arreglos, contratos, personas, propiedades, hoy: HOY, conMontos: true, ...extra });

  it('rojos primero (más días arriba) y después ámbar, sin los arreglos no urgentes ni contratos lejanos (el sexto, que no entra, es el que todavía no venció)', () => {
    const l = lista();
    expect(l.map((x) => x.tipo + ':' + x.id)).toEqual(['deuda:c1', 'contrato:k2', 'arreglo:r1', 'contrato:k1', 'deuda:c3']);
    expect(l.map((x) => x.tono)).toEqual(['rojo', 'rojo', 'rojo', 'ambar', 'ambar']);
  });
  it('máximo 5 y con enlace a cada uno', () => {
    expect(lista({ max: 2 })).toHaveLength(2);
    expect(lista().every((x) => x.nav.startsWith('/'))).toBe(true);
    expect(lista().find((x) => x.tipo === 'arreglo').nav).toBe('/arreglos?t=pendientes&pr=a');
  });
  it('el texto de cada uno', () => {
    const l = lista();
    expect(l[0]).toMatchObject({ titulo: 'Juan Pérez', detalle: 'Debe 2 meses · $ 245.800', ini: 'JP' });
    expect(l[1]).toMatchObject({ titulo: 'Contrato N° 3980', chip: 'Vencido' });
    expect(l[2]).toMatchObject({ chip: 'Hoy', ini: '!' });
    expect(l[3].chip).toBe('En 12 días');
  });
  it('sin montos para el empleado', () => {
    const t = JSON.stringify(lista({ conMontos: false }));
    expect(t).not.toMatch(/\$/);
    expect(lista({ conMontos: false })[0].detalle).toBe('Debe 2 meses');
  });
  it('sin nada, lista vacía', () => {
    expect(atencionInmediata({ deudas: [], arreglos: [], contratos: [], personas, propiedades, hoy: HOY, conMontos: true })).toEqual([]);
  });
});

describe('listas del empleado', () => {
  it('inquilinos con deuda: meses, sin plata', () => {
    const c1 = contrato('c1', 'p1', 'a');
    const l = deudoresSinMontos({ deudas: [deuda(c1, ['2026-11'], 999999)], personas, propiedades, hoy: HOY });
    expect(l[0]).toMatchObject({ nombre: 'Juan Pérez', detalle: 'Debe 1 mes · Belgrano 310', chip: 'Hace 26 días' });
    expect(JSON.stringify(l)).not.toMatch(/999|\$/);
  });
  it('contratos por terminar: por fecha de fin, el más cercano primero', () => {
    const l = contratosPorTerminar({ contratos: [contrato('k1', 'p1', 'a', { numero: '1', fin: '2026-12-18' }), contrato('k2', 'p2', 'b', { numero: '2', fin: '2026-11-30' }), contrato('k3', 'p3', 'c', { fin: '2030-01-01' })], propiedades, hoy: HOY });
    expect(l.map((x) => [x.numero, x.chip, x.fin])).toEqual([['2', 'Vencido', '30/11/2026'], ['1', 'En 12 días', '18/12/2026']]);
  });
  it('iniciales', () => { expect(iniciales('juan pérez gómez')).toBe('JP'); expect(iniciales('')).toBe('?'); });
});

describe('cobrado por mes', () => {
  const pagos = [
    { moneda: 'ARS', cobros: [{ monto: 100000, fecha: '2026-12-02' }, { monto: 50000, fecha: '2026-11-30' }] },
    { moneda: 'ARS', cobros: [{ monto: 200000, fecha: '2026-11-05' }] },
    { moneda: 'USD', cobros: [{ monto: 300, fecha: '2026-11-05' }] },
    { moneda: 'ARS', pagado: 70000, fechaPago: '2026-07-10' }, // dato viejo sin lista de cobros
    { moneda: 'ARS', cobros: [{ monto: 1, fecha: '2025-01-01' }] }, // fuera de los 6 meses
  ];
  const r = cobradoPorMes(pagos, HOY);
  it('seis meses, el actual al final y marcado', () => {
    expect(r.meses.map((m) => m.periodo)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(r.meses.map((m) => m.actual)).toEqual([false, false, false, false, false, true]);
    expect(r.meses[0].etiqueta).toBe('Jul');
  });
  it('suma cada cobro en el mes de su fecha, en pesos', () => {
    expect(r.meses.map((m) => m.pesos)).toEqual([70000, 0, 0, 0, 250000, 100000]);
  });
  it('los dólares no se suman a los pesos pero se avisan', () => { expect(r.hayDolares).toBe(true); expect(cobradoPorMes([], HOY).hayDolares).toBe(false); });
  it('cruza el cambio de año', () => { expect(cobradoPorMes([], '2027-02-10').meses.map((m) => m.periodo)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']); });
  it('textos en millones', () => { expect(textoMillones(98500000)).toBe('98,5 M'); expect(textoMillones(41000000)).toBe('41 M'); expect(textoMillones(250000)).toBe('250 mil'); expect(textoMillones(0)).toBe('0'); });
});

describe('caja y bancos en Inicio', () => {
  const cuentas = [
    { id: 'ef', nombre: 'Caja chica', tipo: 'efectivo', efectivo: true, moneda: 'ARS', activa: true, orden: 1 },
    { id: 'bn', nombre: 'Banco Uno', tipo: 'banco', moneda: 'ARS', activa: true, orden: 2 },
    { id: 'bt', nombre: 'Billetera', tipo: 'billetera', moneda: 'ARS', activa: true, orden: 3 },
    { id: 'us', nombre: 'Banco Dólar', tipo: 'banco', moneda: 'USD', activa: true, orden: 4 },
  ];
  const mov = (cuentaId, tipo, monto, reparto, extra = {}) => ({ id: Math.random().toString(36), cuentaId, tipo, monto, fecha: '2026-12-02', moneda: cuentas.find((c) => c.id === cuentaId).moneda, reparto, origen: { tipo: 'cobro' }, ...extra });
  const movs = [
    mov('ef', 'ingreso', 100, [{ titular: 'prop:x', monto: 95 }, { titular: 'honorarios', monto: 5 }]),
    mov('bn', 'ingreso', 1000, [{ titular: 'prop:x', monto: 950 }, { titular: 'honorarios', monto: 50 }]),
    mov('bt', 'ingreso', 400, [{ titular: 'sinAsignar', monto: 400 }], { origen: { tipo: 'saldoInicial' } }),
    mov('us', 'ingreso', 200, [{ titular: 'prop:x', monto: 190 }, { titular: 'honorarios', monto: 10 }]),
    mov('bn', 'egreso', 300, [{ titular: 'prop:x', monto: 300 }], { origen: { tipo: 'liquidacion' } }),
    mov('bn', 'ingreso', 500, [{ titular: 'honorarios', monto: 500 }], { anulado: { por: 'u' } }),
    mov('bn', 'ingreso', 1000, [{ titular: 'honorarios', monto: 80 }, { titular: 'prop:y', monto: 920 }], { fecha: '2026-11-20' }),
  ];
  it('todas: el total es el de Caja y bancos, pesos y dólares por separado', () => {
    const r = cajaElegida(cuentas, movs, 'todas');
    expect(r.total).toEqual(totalesPorMoneda(cuentas, movs));
    expect(r.total).toEqual({ ARS: 2200, USD: 200 });
    expect(r.cuentas.map((c) => c.id)).toEqual(['ef', 'bn', 'bt', 'us']);
  });
  it('efectivo, bancos (con billeteras) y una cuenta', () => {
    expect(cajaElegida(cuentas, movs, 'efectivo').cuentas.map((c) => c.id)).toEqual(['ef']);
    expect(cajaElegida(cuentas, movs, 'bancos').cuentas.map((c) => c.id)).toEqual(['bn', 'bt', 'us']);
    expect(cajaElegida(cuentas, movs, 'bancos').total).toEqual({ ARS: 2100, USD: 200 });
    const una = cajaElegida(cuentas, movs, 'cuenta:bn');
    expect(una.cuentas).toHaveLength(1);
    expect(una.total.ARS).toBe(saldoCuenta(movs, 'bn'));
  });
  it('una selección que ya no existe vuelve a todas', () => {
    expect(seleccionCajaValida('cuenta:borrada', cuentas)).toBe('todas');
    expect(seleccionCajaValida('basura', cuentas)).toBe('todas');
    expect(seleccionCajaValida('efectivo', cuentas)).toBe('efectivo');
  });
  it('por pagar a propietarios: su parte en las cuentas, sin anulados', () => {
    expect(porPagarAPropietarios(movs)).toEqual({ ARS: 95 + 950 - 300 + 920, USD: 190 });
  });
  it('por pagar da lo mismo que la suma de Propietarios, con un pago de liquidación y una cuenta desactivada', () => {
    const todos = [...movs,
      mov('bt', 'ingreso', 700, [{ titular: 'prop:z', monto: 700 }]), // otro propietario, con su parte en una cuenta
      mov('us', 'egreso', 90, [{ titular: 'prop:x', monto: 90 }], { origen: { tipo: 'liquidacion' } })];
    const liquidaciones = [{ ownerId: 'x', estado: 'Pagada parcial', pagos: [{ moneda: 'ARS', monto: 300 }, { moneda: 'USD', monto: 90 }] }];
    const sinPagos = todos.filter((m) => m.origen?.tipo !== 'liquidacion');
    const suma = ['x', 'y', 'z'].reduce((t, id) => { const s = saldoPropietario(id, sinPagos, liquidaciones); return { ARS: t.ARS + s.ARS, USD: t.USD + s.USD }; }, { ARS: 0, USD: 0 });
    expect(porPagarAPropietarios(todos)).toEqual(suma);
  });
  it('honorarios del mes: solo cobros del mes, sin anulados', () => {
    expect(honorariosDelMes(movs, '2026-12')).toEqual({ ARS: 55, USD: 10 });
    expect(honorariosDelMes(movs, '2026-11')).toEqual({ ARS: 80, USD: 0 });
  });
});
