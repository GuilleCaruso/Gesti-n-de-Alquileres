// "Historial del alquiler": el resumen de un contrato finalizado.
import { describe, expect, it } from 'vitest';
import { historialAlquiler, mesesCumplidos, textoDuracion } from '../../src/domain/historial-alquiler.js';
import { deudas } from '../../src/domain/consultas.js';

const HOY = '2026-12-15';
const momento = (iso) => ({ toDate: () => new Date(`${iso}T15:00:00Z`) });
// del 01/01/2024 al 30/06/2026: tres años de calendario, dos aumentos y una renovación
const contrato = (extra = {}) => ({
  id: 'c1', numero: '7', propertyId: 'p1', estado: 'Finalizado', finalizadoEl: '2026-06-30', inicio: '2024-01-01', fin: '2026-06-30', moneda: 'ARS', diaVencimiento: 10,
  alquilerActual: 300000, creadoEn: momento('2024-01-05'), deudaDesde: '2024-01', deposito: 100000, obs: ' Se fue sin problemas ',
  historial: [
    { fecha: '2024-07-01', anterior: 100000, nuevo: 150000, indice: 'ICL' },
    { fecha: '2025-07-01', anterior: 200000, nuevo: 250000, indice: 'Renovación', renovacion: true },
    { fecha: '2025-01-01', anterior: 150000, nuevo: 200000, indice: 'ICL' },
    { fecha: '2026-01-01', anterior: 250000, nuevo: 300000, indice: 'ICL' },
  ], ...extra,
});
const meses = (desde, cuantos) => Array.from({ length: cuantos }, (_, i) => { const n = Number(desde.slice(0, 4)) * 12 + Number(desde.slice(5)) - 1 + i; return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`; });
const pago = (periodo, importe = 100000, cobros = [[`${periodo}-10`, importe]], extra = {}) => ({
  id: `c1_${periodo}`, contractId: 'c1', periodo, moneda: 'ARS', importe, expensas: 0, servicios: 0, vencimiento: `${periodo}-10`,
  estado: 'cualquiera', cobros: cobros.map(([fecha, monto]) => ({ fecha, monto })), ...extra,
});
const gasto = (id, extra) => ({ id, contractId: 'c1', propertyId: 'p1', tipo: 'Luz', fecha: '2026-02-10', monto: 1000, moneda: 'ARS', aCargo: 'propietario', ...extra });
const arreglo = (id, extra) => ({ id, contractId: 'c1', etapa: 'Arreglado', movimientoId: 'm' + id, fechaArreglado: '2025-12-30', fechaPago: '2026-01-05', costo: 5000, moneda: 'ARS', pagaQuien: 'propietario', ...extra });
const resumen = (c, datos = {}) => historialAlquiler(c, { pagos: [], gastos: [], arreglos: [], boletas: [], ...datos }, HOY);
const todoPago = meses('2024-01', 30).map((m) => pago(m));
const nada = { cantidad: 0, ARS: 0, USD: 0 };

describe('un contrato de varios años, con aumentos y una renovación', () => {
  const h = resumen(contrato(), { pagos: todoPago });
  it('período', () => {
    expect(h.periodo).toEqual({ inicio: '2024-01-01', finPactado: '2026-06-30', finalizado: '2026-06-30', meses: 30, antesDelFin: false, renovaciones: 1 });
    expect(h.faltaElComienzo).toBe(false);
  });
  it('alquiler: el primero, el último y los aumentos sin la renovación', () => {
    expect(h.alquiler).toMatchObject({ primero: 100000, primeroSeguro: true, ultimo: 300000, aumentos: 3 });
  });
  it('un aumento que iba a regir después de irse no cuenta', () => {
    const c = contrato({ finalizadoEl: '2025-12-20', fin: '2026-06-30' });
    expect(resumen(c).alquiler).toMatchObject({ ultimo: 250000, aumentos: 2 });
  });
  it('por año, el más nuevo primero', () => {
    expect(h.anios.map((a) => [a.anio, a.meses, a.cobrado.ARS])).toEqual([['2026', 6, 600000], ['2025', 12, 1200000], ['2024', 12, 1200000]]);
  });
  it('sin deuda, con el depósito y las observaciones', () => {
    expect(h.pagos).toMatchObject({ pagados: 30, aTermino: 30, sinPagar: 0, sinRegistro: 0 });
    expect(h.cierre).toMatchObject({ deuda: null, deudaSegura: true, corregida: null, deposito: 100000 });
    expect(h.obs).toBe('Se fue sin problemas');
  });
});

describe('duración', () => {
  it('cuenta los dos días, y no redondea para arriba', () => {
    expect([mesesCumplidos('2025-09-01', '2027-08-31'), mesesCumplidos('2025-09-01', '2027-08-30'), mesesCumplidos('2024-01-31', '2024-02-29')]).toEqual([24, 23, 1]);
    expect([mesesCumplidos('2025-09-01', null), mesesCumplidos(null, '2025-09-01'), mesesCumplidos('2025-09-02', '2025-09-01')]).toEqual([null, null, null]);
  });
  it('en palabras', () => expect([24, 13, 1, 26, 0, null].map(textoDuracion)).toEqual(['2 años', '1 año y 1 mes', '1 mes', '2 años y 2 meses', 'menos de un mes', 'sin dato']));
  it('salida anticipada, y sin fecha de finalización no se afirma nada', () => {
    expect(resumen(contrato({ finalizadoEl: '2025-03-15' })).periodo).toMatchObject({ antesDelFin: true, meses: 14 });
    const h = resumen(contrato({ finalizadoEl: undefined }), { pagos: todoPago.slice(0, 20) });
    expect(h.periodo).toMatchObject({ finalizado: null, meses: null, antesDelFin: null });
    expect([h.pagos.sinPagar, h.cierre.deudaSegura, h.pagos.sinRegistro]).toEqual([null, false, 10]);
  });
});

describe('pagos a término, con atraso, en partes y sin fecha', () => {
  const c = contrato({ inicio: '2026-01-01', finalizadoEl: '2026-06-30', deudaDesde: '2026-01', historial: [] });
  const h = resumen(c, { pagos: [
    pago('2026-01', 100000, [['2026-01-10', 100000]]), // el mismo día del vencimiento
    pago('2026-02', 100000, [['2026-02-20', 40000.5], ['2026-02-05', 59999.5]]), // en partes: la última, 10 días tarde
    pago('2026-03', 100000, [['2026-04-04', 100000]]), // 25 días tarde
    pago('2026-04', 100000, [[undefined, 50000], ['2026-04-05', 50000]]), // falta una fecha
    pago('2026-05', 100000, [['2026-05-05', 30000]]), // pagó una parte
  ] });
  it('cuenta cada uno donde va', () => {
    expect(h.pagos).toEqual({ pagados: 4, aTermino: 1, conAtraso: 2, promedioAtraso: 18, sinDato: 1, sinPagar: 2, aMedioPagar: 1, cerrados: 0, sinRegistro: 0 });
  });
  it('lo que pagó en parte suma plata pero no es un mes cobrado', () => {
    expect(h.anios).toHaveLength(1);
    expect(h.anios[0]).toMatchObject({ meses: 4, cobrado: { ARS: 430000, USD: 0 } });
  });
  it('sin vencimiento, o sin la lista de cobros ni la fecha, es sin dato; con la fecha vieja, vale', () => {
    const viejo = { contractId: 'c1', moneda: 'ARS', importe: 100, vencimiento: '2026-02-10', pagado: 100, estado: 'Pagado' };
    const r = resumen(c, { pagos: [pago('2026-01', 100, undefined, { vencimiento: undefined }), { ...viejo, periodo: '2026-02' }, { ...viejo, periodo: '2026-03', fechaPago: '2026-02-09' }] });
    expect(r.pagos).toMatchObject({ pagados: 3, aTermino: 1, conAtraso: 0, promedioAtraso: null, sinDato: 2 });
  });
  it('la deuda es la misma de Deudores', () => {
    const pagos = [pago('2026-01'), pago('2026-05', 100000, [['2026-05-05', 30000]])];
    const [d] = deudas([c], pagos, HOY, { gastos: [], arreglos: [] });
    expect(resumen(c, { pagos }).cierre.deuda).toEqual({ meses: d.items.length, saldo: d.saldo, moneda: 'ARS' });
  });
});

describe('contrato anterior a la app', () => {
  const c = contrato({ creadoEn: momento('2026-03-20'), deudaDesde: undefined, historial: [], alquilerActual: 300000 });
  it('los meses de antes no son impagos ni ponen años en cero', () => {
    const h = resumen(c, { pagos: meses('2026-03', 4).map((m) => pago(m, 300000)) });
    expect([h.primerDato, h.faltaElComienzo]).toEqual(['2026-03', true]);
    expect(h.pagos).toMatchObject({ pagados: 4, sinPagar: 0, sinRegistro: 0 });
    expect(h.anios.map((a) => a.anio)).toEqual(['2026']);
    expect(h.alquiler).toMatchObject({ primero: 300000, primeroSeguro: false, mesDeCarga: '2026-03' });
  });
  it('con un cobro suelto de antes, el hueco es "sin registro" y no impago', () => {
    const h = resumen(c, { pagos: [pago('2025-12'), ...meses('2026-03', 4).map((m) => pago(m, 300000))] });
    expect([h.primerDato, h.pagos.sinPagar, h.pagos.sinRegistro]).toEqual(['2025-12', 0, 2]);
  });
  it('cargado después de terminar y sin nada: no hay datos', () => {
    const h = resumen(contrato({ creadoEn: momento('2026-11-20'), deudaDesde: undefined, finalizadoEl: undefined }));
    expect([h.primerDato, h.faltaElComienzo, h.anios, h.pagos.sinPagar]).toEqual([null, false, [], null]);
  });
});

describe('gastos, arreglos y monedas', () => {
  it('nada anulado suma, los arreglos solo pagados al técnico, y lo de otro contrato o sin contrato queda afuera', () => {
    const h = resumen(contrato(), { pagos: todoPago,
      gastos: [gasto('g1'), gasto('g2', { monto: 0.1 }), gasto('g3', { monto: 0.2 }), gasto('g4', { anulado: { por: 'a' } }), gasto('g5', { contractId: null }), gasto('g6', { contractId: 'otro' })],
      arreglos: [arreglo('a1'), arreglo('a2', { anulado: { motivo: 'x' } }), arreglo('a3', { movimientoId: undefined }), arreglo('a4', { etapa: 'En curso', movimientoId: undefined }), arreglo('a5', { fechaPago: undefined })] });
    const de = (anio) => h.anios.find((a) => a.anio === anio);
    expect(de('2026').gastos).toEqual({ propietario: { cantidad: 3, ARS: 1000.3, USD: 0 }, inquilino: nada });
    expect(de('2026').arreglos.propietario).toEqual({ cantidad: 1, ARS: 5000, USD: 0 }); // por la fecha de pago, no la del arreglo
    expect(de('2025').arreglos.propietario).toEqual({ cantidad: 1, ARS: 5000, USD: 0 }); // uno viejo, sin fecha de pago
  });
  it('lo del inquilino se muestra aparte y no se suma otra vez a lo cobrado', () => {
    const cargos = { gastos: [gasto('g1', { aCargo: 'inquilino', periodoCargo: '2026-02' })], arreglos: [arreglo('a1', { pagaQuien: 'inquilino', periodoCargo: '2026-02' })] };
    const sin = todoPago.filter((p) => p.periodo !== '2026-02');
    const h = resumen(contrato(), { ...cargos, pagos: [...sin, pago('2026-02', 100000, [['2026-02-10', 106000]])] });
    expect(h.anios[0]).toMatchObject({ anio: '2026', meses: 6, cobrado: { ARS: 606000, USD: 0 }, gastos: { propietario: nada, inquilino: { cantidad: 1, ARS: 1000 } }, arreglos: { inquilino: { cantidad: 1, ARS: 5000 } } });
    // sin pagar el cargo, el mes queda a medio pagar
    const debe = resumen(contrato(), { ...cargos, pagos: todoPago });
    expect(debe.pagos).toMatchObject({ pagados: 29, sinPagar: 1, aMedioPagar: 1 });
    expect(debe.cierre.deuda.saldo).toBe(6000);
  });
  it('pesos y dólares por separado', () => {
    const h = resumen(contrato({ moneda: 'USD', alquilerActual: 500, historial: [] }), { pagos: [pago('2026-01', 500, undefined, { moneda: 'USD' })], gastos: [gasto('g1'), gasto('g2', { monto: 20, moneda: 'USD' })] });
    expect(h.moneda).toBe('USD');
    expect(h.anios[0]).toMatchObject({ cobrado: { ARS: 0, USD: 500 }, gastos: { propietario: { cantidad: 2, ARS: 1000, USD: 20 } } });
    expect(h.cierre.deuda.moneda).toBe('USD');
  });
});

describe('cierre', () => {
  it('la deuda corregida se saca de lo que debe y se cuenta aparte, sin darla por pagada', () => {
    const deudaCerrada = { hasta: '2026-05', motivo: 'Otro', detalle: 'Acuerdo', por: 'a', en: momento('2026-07-02') };
    const h = resumen(contrato({ deudaCerrada }), { pagos: todoPago.slice(0, 27) });
    expect(h.pagos).toMatchObject({ pagados: 27, sinPagar: 1, cerrados: 2, sinRegistro: 0 });
    expect(h.cierre.corregida).toEqual({ motivo: 'Otro: Acuerdo', fecha: '2026-07-02', hasta: '2026-05' });
    expect(h.cierre.deuda).toEqual({ meses: 1, saldo: 300000, moneda: 'ARS' });
  });
  it('boletas pendientes y pagadas, sin las anuladas', () => {
    const b = (id, monto, extra) => ({ id, contractId: 'c1', concepto: 'Luz', periodoDesde: '2026-05', monto, moneda: 'ARS', ...extra });
    const { cierre } = resumen(contrato(), { boletas: [b('1', 100), b('2', 50, { moneda: 'USD' }), b('3', 70, { pagada: { fecha: '2026-07-01' } }), b('4', 900, { anulada: { motivo: 'x' } }), b('5', 1, { contractId: 'otro' })] });
    expect(cierre.boletasPendientes).toEqual({ cantidad: 2, texto: '$ 100 + US$ 50' });
    expect(cierre.boletasPagadas).toEqual({ cantidad: 1, ARS: 70, USD: 0 });
  });
  it('sin ningún cobro: debe todo lo que la app controla', () => {
    const h = resumen(contrato());
    expect(h.pagos).toMatchObject({ pagados: 0, aTermino: 0, conAtraso: 0, promedioAtraso: null, sinDato: 0, sinPagar: 30 });
    expect(h.anios.map((a) => [a.anio, a.meses, a.cobrado.ARS])).toEqual([['2026', 0, 0], ['2025', 0, 0], ['2024', 0, 0]]);
  });
  it('no cambia nada de lo que recibe', () => {
    const c = contrato(); const antes = JSON.stringify([c, todoPago]);
    resumen(c, { pagos: todoPago });
    expect(JSON.stringify([c, todoPago])).toBe(antes);
  });
});
