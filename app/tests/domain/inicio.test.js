import { describe, expect, it } from 'vitest';
import { atencionInmediata, cajaElegida, cobradoPorMes, contratosPorTerminar, diasDeAtraso, honorariosDelMes, iniciales, porcentajeCobrado, porPagarAPropietarios, seleccionCajaValida, textoMillones, tonoPorDias } from '../../src/domain/inicio.js';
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
  const c = (n, extra) => contrato('c' + n, 'p' + n, 'abc'[n - 1], extra);
  const deudas = [deuda(c(2, { diaVencimiento: 1 }), ['2026-12'], 120000), deuda(c(3), ['2026-11'], 50000), deuda(c(1), ['2026-10', '2026-11'], 122900)];
  const lista = (extra = {}) => atencionInmediata({ deudas, personas, propiedades, hoy: HOY, conMontos: true, ...extra });

  it('del más al menos atrasado, con el color según cuánto se demora', () => {
    expect(lista().map((x) => [x.id, x.chip, x.tono])).toEqual([['c1', '57 días', 'rojo'], ['c3', '26 días', 'ambar'], ['c2', '5 días', 'gris']]);
  });
  it('dos meses o más es rojo aunque haya pocos días', () => {
    expect(lista({ deudas: [deuda(c(1, { diaVencimiento: 28 }), ['2026-11', '2026-12'])] })[0]).toMatchObject({ chip: '8 días', tono: 'rojo' });
  });
  it('a igualdad de días, primero el que debe más meses y después por id', () => {
    const iguales = [deuda(c(3), ['2026-11']), deuda(c(2), ['2026-11']), deuda(c(1), ['2026-11', '2026-12'])];
    expect(lista({ deudas: iguales }).map((x) => x.id)).toEqual(['c1', 'c2', 'c3']);
  });
  it('máximo 5, y no cambia la lista que recibe', () => {
    const muchas = Array.from({ length: 20 }, (_, i) => deuda(contrato('k' + i, 'p1', 'a'), ['2026-11']));
    expect(lista({ deudas: muchas })).toHaveLength(5);
    expect(muchas[0].contrato.id).toBe('k0');
    expect(lista({ max: 2 })).toHaveLength(2);
  });
  it('el texto, las iniciales y el enlace', () => {
    expect(lista()[0]).toMatchObject({ nombre: 'Juan Pérez', detalle: 'Debe 2 meses, $ 245.800', ini: 'JP', nav: '/deudores?q=C1&n=C1' });
    expect(lista({ deudas: [deuda(c(1, { moneda: 'USD' }), ['2026-11'], 300)] })[0].detalle).toBe('Debe 1 mes, US$ 300');
  });
  it('sin montos para el empleado: la dirección en su lugar', () => {
    const l = lista({ conMontos: false });
    expect(JSON.stringify(l)).not.toMatch(/\$|245|122/);
    expect(l[0].detalle).toBe('Debe 2 meses, Belgrano 310');
  });
  it('sin nada, lista vacía', () => { expect(lista({ deudas: [] })).toEqual([]); });
  it('colores por días', () => { expect([0, 6, 7, 29, 30].map(tonoPorDias)).toEqual(['gris', 'gris', 'ambar', 'ambar', 'rojo']); });
});

describe('porcentaje cobrado', () => {
  it('con un decimal', () => { expect(porcentajeCobrado(177, 185)).toBe(95.7); expect(porcentajeCobrado(199, 200)).toBe(99.5); });
  it('nunca 100 si falta alguno', () => { expect(porcentajeCobrado(1999, 2000)).toBe(99.9); expect(porcentajeCobrado(8, 8)).toBe(100); });
  it('sin alquileres o sin cobros, 0', () => { expect(porcentajeCobrado(0, 0)).toBe(0); expect(porcentajeCobrado(0, 8)).toBe(0); });
});

describe('listas del empleado', () => {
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
    expect(r.meses[0].nombre).toBe('Julio');
  });
  it('suma cada cobro en el mes de su fecha, en pesos', () => {
    expect(r.meses.map((m) => m.pesos)).toEqual([70000, 0, 0, 0, 250000, 100000]);
  });
  it('los dólares no se suman a los pesos pero se avisan', () => { expect(r.hayDolares).toBe(true); expect(cobradoPorMes([], HOY).hayDolares).toBe(false); });
  it('cruza el cambio de año', () => { expect(cobradoPorMes([{ cobros: [{ monto: 1, fecha: '2026-01-05' }] }], '2027-02-10').meses.map((m) => m.periodo)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']); });
  it('sin los meses anteriores al primer cobro en pesos; los de $ 0 del medio quedan', () => {
    const desde = (cobros) => cobradoPorMes([{ moneda: 'ARS', cobros }], HOY).meses.map((m) => [m.nombre, m.pesos]);
    expect(desde([{ monto: 10, fecha: '2026-10-05' }, { monto: 20, fecha: '2026-12-01' }])).toEqual([['Octubre', 10], ['Noviembre', 0], ['Diciembre', 20]]);
    expect(desde([])).toEqual([['Diciembre', 0]]);
    expect(cobradoPorMes([{ moneda: 'USD', cobros: [{ monto: 5, fecha: '2026-09-01' }] }], HOY)).toMatchObject({ meses: [{ nombre: 'Diciembre' }], hayDolares: true });
  });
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
