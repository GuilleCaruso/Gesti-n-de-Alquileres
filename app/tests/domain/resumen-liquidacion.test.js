import { describe, expect, it } from 'vitest';
import { armarLiquidacion } from '../../src/domain/liquidaciones.js';
import { resumenLiquidacion } from '../../src/domain/resumen-liquidacion.js';

const HOY = '2026-12-15';
const ADMIN = { uid: 'u-admin', nombre: 'Admin', rol: 'admin' };
const OWNER = 'p-dueno';
const OTRO_OWNER = 'p-otro';

const persona = (id, nombre, apellido) => ({ id, nombre, apellido, roles: ['Inquilino'] });
const prop = (id, direccion, ownerId = OWNER) => ({ id, direccion, localidad: 'Test', tipo: 'Depto', estado: 'Alquilada', ownerId });
const contrato = (id, propertyId, tenantId, extra = {}) => ({
  id, numero: id, propertyId, ownerId: OWNER, tenantId, estado: 'Activo', moneda: 'ARS',
  alquilerActual: 200000, inicio: '2025-01-01', fin: '2027-12-31', diaVencimiento: 10,
  deudaDesde: '2026-11', honorarios: { tipo: 'porcentaje', valor: 5 }, ...extra,
});
const cuenta = (id = 'cta-ars', moneda = 'ARS') => ({ id, nombre: id, tipo: 'banco', efectivo: false, moneda, soloAdmin: false, activa: true });

function movCobro({ id, contractId, propertyId, periodo = '2026-12', monto = 200000, moneda = 'ARS', ownerId = OWNER, hon = 10000, fecha = '2026-12-05', anulado = null }) {
  const reparto = [{ titular: 'prop:' + ownerId, monto: monto - hon }];
  if (hon) reparto.push({ titular: 'honorarios', monto: hon });
  return {
    id, cuentaId: moneda === 'USD' ? 'cta-usd' : 'cta-ars', moneda, tipo: 'ingreso', monto, fecha,
    reparto, origen: { tipo: 'cobro', id: `${contractId}_${periodo}`, detalle: 'Cobro' },
    propertyId, contractId, periodo, soloAdmin: false, creadoPor: ADMIN.uid, ...(anulado ? { anulado } : {}),
  };
}

function movAdelanto({ id, contractId, propertyId, periodo = '2026-12', recibe = 190000, moneda = 'ARS', ownerId = OWNER, liquidacionId = '1', fecha = '2026-12-10', anulado = null }) {
  return {
    id, cuentaId: moneda === 'USD' ? 'cta-usd' : 'cta-ars', moneda, tipo: 'ingreso', monto: 0, fecha,
    reparto: [{ titular: 'prop:' + ownerId, monto: recibe }, { titular: 'adelantos', monto: -recibe }],
    origen: { tipo: 'adelanto', id: String(liquidacionId), detalle: `Adelanto – ${periodo}` },
    propertyId, contractId, periodo, soloAdmin: false, creadoPor: ADMIN.uid, ...(anulado ? { anulado } : {}),
  };
}

function pagoCompleto(contractId, periodo, movimientoId, monto = 200000, moneda = 'ARS', extraCobro = {}) {
  return {
    id: `${contractId}_${periodo}`, contractId, periodo, moneda, importe: monto, expensas: 0, servicios: 0,
    pagado: monto, estado: 'Pagado', vencimiento: `${periodo}-10`,
    cobros: [{ monto, fecha: `${periodo}-05`, medio: 'Transferencia', cuentaId: moneda === 'USD' ? 'cta-usd' : 'cta-ars', ...(movimientoId ? { movimientoId } : {}), ...extraCobro }],
  };
}

function emitir(datos, fecha = '2026-12-10') {
  const armado = armarLiquidacion({
    ownerId: OWNER, movimientos: datos.movimientos, contratos: datos.contratos,
    liquidaciones: datos.liquidaciones, cuentas: [cuenta('cta-ars', 'ARS'), cuenta('cta-usd', 'USD')],
    pagos: datos.pagos, usuario: ADMIN, fecha, nombre: 'Dueño Test',
  });
  const l = { id: armado.id, ...armado.liquidacion };
  if (armado.ajuste) datos.movimientos.push({ id: armado.ajuste.id, ...armado.ajuste.data });
  datos.liquidaciones.push(l);
  return l;
}

const baseDatos = (extra = {}) => ({
  personas: [
    persona(OWNER, 'Dueño', 'Test'),
    persona('t1', 'Inquilino', 'Uno'),
    persona('t2', 'Inquilino', 'Dos'),
    persona('t3', 'Inquilino', 'Tres'),
    persona('t4', 'Inquilino', 'Cuatro'),
  ],
  propiedades: [prop('pr1', 'Calle 1'), prop('pr2', 'Calle 2'), prop('pr3', 'Calle 3'), prop('pr4', 'Calle 4')],
  contratos: [],
  pagos: [],
  cargos: { gastos: [], arreglos: [] },
  adelantos: [],
  movimientos: [],
  liquidaciones: [],
  listo: true, pagosListos: true, cargosListos: true, adelantosListos: true, movimientosDe: 'caja',
  ...extra,
});

describe('resumenLiquidacion', () => {
  it('todos cobrados: 1 alquiler y varios alquileres', () => {
    const d1 = baseDatos({
      contratos: [contrato('c1', 'pr1', 't1', { deudaDesde: '2026-12' })],
      movimientos: [movCobro({ id: 'm1', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12' })],
      pagos: [pagoCompleto('c1', '2026-12', 'm1')],
    });
    const l1 = emitir(d1);
    const r1 = resumenLiquidacion(l1, d1, { hoy: HOY });
    expect(r1.estado).toBe('listo');
    expect(r1.textoCorto).toBe('Se le paga el alquiler, ya cobrado');
    expect(r1.alquileres).toHaveLength(1);
    expect(r1.alquileres[0].motivo).toBe('pagado por el inquilino');
    expect(r1.alquileres[0].importes).toEqual([{ moneda: 'ARS', monto: 200000 }]);
    expect(r1.hayAfuera).toBe(false);

    const d4 = baseDatos({
      contratos: [1, 2, 3, 4].map((i) => contrato(`c${i}`, `pr${i}`, `t${i}`, { deudaDesde: '2026-12' })),
      movimientos: [1, 2, 3, 4].map((i) => movCobro({ id: `m${i}`, contractId: `c${i}`, propertyId: `pr${i}`, periodo: '2026-12' })),
      pagos: [1, 2, 3, 4].map((i) => pagoCompleto(`c${i}`, '2026-12', `m${i}`)),
    });
    const l4 = emitir(d4);
    const r4 = resumenLiquidacion(l4, d4, { hoy: HOY });
    expect(r4.textoCorto).toBe('Se le pagan los 4 alquileres, todos cobrados');
    expect(r4.alquileres).toHaveLength(4);
    expect(r4.alquileres.every((a) => !a.necesitaExplicacion)).toBe(true);
  });

  it('3 de 4 con deuda, adelantado y cobro parcial; ordena primero los que necesitan explicación', () => {
    const d = baseDatos({
      contratos: [1, 2, 3, 4].map((i) => contrato(`c${i}`, `pr${i}`, `t${i}`, { deudaDesde: '2026-11' })),
    });
    // c1: cobrado normal (nov y dic pagos)
    d.movimientos.push(movCobro({ id: 'm1', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12' }));
    d.pagos.push(pagoCompleto('c1', '2026-11', 'm1-nov'), pagoCompleto('c1', '2026-12', 'm1'));
    // c2: adelantado (dic sin pagar; nov pagado)
    const adel2 = movAdelanto({ id: 'adel-1-c2_2026-12', contractId: 'c2', propertyId: 'pr2', periodo: '2026-12', recibe: 190000 });
    d.movimientos.push(adel2);
    d.adelantos.push(adel2);
    d.pagos.push(pagoCompleto('c2', '2026-11', 'm2-nov'));
    // c3: cobro parcial de dic (pagó 120.000 de 200.000, falta $ 80.000) y además debe noviembre
    d.movimientos.push(movCobro({ id: 'm3', contractId: 'c3', propertyId: 'pr3', periodo: '2026-12', monto: 120000, hon: 6000 }));
    d.pagos.push({
      id: 'c3_2026-12', contractId: 'c3', periodo: '2026-12', moneda: 'ARS', importe: 200000, expensas: 0, servicios: 0,
      pagado: 120000, estado: 'Parcial', vencimiento: '2026-12-10',
      cobros: [{ monto: 120000, fecha: '2026-12-05', medio: 'Efectivo', cuentaId: 'cta-ars', movimientoId: 'm3' }],
    });
    // c4: afuera, debe noviembre y diciembre
    const l = emitir(d);
    const r = resumenLiquidacion(l, d, { hoy: HOY });

    expect(r.textoCorto).toBe('Se le pagan 3 de 4 alquileres · 1 no lo pagó el inquilino (adelantado) · 1 pagado en parte · 1 quedó afuera');
    expect(r.hayAfuera).toBe(true);
    // c1 es el único normal y va último
    expect(r.alquileres.at(-1).contractId).toBe('c1');
    expect(r.alquileres.at(-1).necesitaExplicacion).toBe(false);

    const f2 = r.alquileres.find((a) => a.contractId === 'c2');
    expect(f2.motivo).toBe('no lo pagó el inquilino: lo adelantó la inmobiliaria');
    expect(f2.importes).toEqual([{ moneda: 'ARS', monto: 190000 }]);

    const f3 = r.alquileres.find((a) => a.contractId === 'c3');
    expect(f3.motivo).toContain('pagó una parte, falta $ 80.000');
    expect(f3.motivo).toContain('también debe noviembre');

    const f4 = r.alquileres.find((a) => a.contractId === 'c4');
    expect(f4.enLiquidacion).toBe(false);
    expect(f4.motivo).toBe('el inquilino debe noviembre y diciembre');
  });

  it('adelantado recuperado y recuperado en parte', () => {
    const d = baseDatos({
      contratos: [
        contrato('c1', 'pr1', 't1', { deudaDesde: '2026-12' }),
        contrato('c2', 'pr2', 't2', { deudaDesde: '2026-12' }),
      ],
    });
    const a1 = movAdelanto({ id: 'adel-1-c1_2026-12', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12', recibe: 190000 });
    const a2 = movAdelanto({ id: 'adel-1-c2_2026-12', contractId: 'c2', propertyId: 'pr2', periodo: '2026-12', recibe: 190000 });
    d.movimientos.push(a1, a2);
    d.adelantos.push(a1, a2);
    // c1 se recuperó entero; c2 en parte
    d.pagos.push(
      pagoCompleto('c1', '2026-12', 'm-rec-1', 200000, 'ARS', { adelanto: 190000 }),
      {
        id: 'c2_2026-12', contractId: 'c2', periodo: '2026-12', moneda: 'ARS', importe: 200000, expensas: 0, servicios: 0,
        pagado: 100000, estado: 'Parcial', vencimiento: '2026-12-10',
        cobros: [{ monto: 100000, fecha: '2026-12-12', medio: 'Efectivo', cuentaId: 'cta-ars', movimientoId: 'm-rec-2', adelanto: 95000 }],
      },
    );
    const l = emitir(d);
    const r = resumenLiquidacion(l, d, { hoy: HOY });
    expect(r.alquileres.find((a) => a.contractId === 'c1').motivo).toBe('no lo pagó el inquilino: lo adelantó la inmobiliaria; después lo pagó');
    expect(r.alquileres.find((a) => a.contractId === 'c2').motivo).toBe('no lo pagó el inquilino: lo adelantó la inmobiliaria; después pagó una parte');
  });

  it('varios meses de un mismo contrato cuentan 1 y suman sus importes', () => {
    const d = baseDatos({
      contratos: [contrato('c1', 'pr1', 't1', { deudaDesde: '2026-11' })],
      movimientos: [
        movCobro({ id: 'm1', contractId: 'c1', propertyId: 'pr1', periodo: '2026-11', monto: 200000, hon: 10000 }),
        movCobro({ id: 'm2', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12', monto: 220000, hon: 11000 }),
      ],
      pagos: [pagoCompleto('c1', '2026-11', 'm1', 200000), pagoCompleto('c1', '2026-12', 'm2', 220000)],
    });
    const l = emitir(d);
    const r = resumenLiquidacion(l, d, { hoy: HOY });
    expect(r.pagados).toBe(1);
    expect(r.total).toBe(1);
    expect(r.textoCorto).toBe('Se le paga el alquiler, ya cobrado');
    expect(r.alquileres).toHaveLength(1);
    expect(r.alquileres[0].importes).toEqual([{ moneda: 'ARS', monto: 420000 }]);
    expect(r.alquileres[0].mesesTexto).toBe('Noviembre 2026, Diciembre 2026');
  });

  it('afuera: cobro posterior a la emisión, ya en otra liquidación, ya adelantado en otra, cobro sin caja y sin cobro', () => {
    const d = baseDatos({
      personas: [
        persona(OWNER, 'Dueño', 'Test'),
        ...[1, 2, 3, 4, 5, 6].map((i) => persona(`t${i}`, 'Inq', String(i))),
      ],
      propiedades: [1, 2, 3, 4, 5, 6].map((i) => prop(`pr${i}`, `Calle ${i}`)),
      contratos: [
        contrato('c1', 'pr1', 't1', { deudaDesde: '2026-12' }), // en liquidación
        contrato('c2', 'pr2', 't2', { deudaDesde: '2026-12' }), // cobro posterior (sin liquidar)
        contrato('c3', 'pr3', 't3', { deudaDesde: '2026-12' }), // ya adelantado en N° 0010
        contrato('c4', 'pr4', 't4', { deudaDesde: '2026-12' }), // ya cobrado en N° 0010
        contrato('c5', 'pr5', 't5', { deudaDesde: '2026-12' }), // pagado sin caja
        contrato('c6', 'pr6', 't6', { deudaDesde: '2026-12', diaVencimiento: 20 }), // no vencido aún, sin cobro
      ],
    });
    // Liquidación previa N° 0010 con c3 adelantado y c4 cobrado
    const a3 = movAdelanto({ id: 'adel-10-c3_2026-12', contractId: 'c3', propertyId: 'pr3', periodo: '2026-12', liquidacionId: '10' });
    const m4 = movCobro({ id: 'm4', contractId: 'c4', propertyId: 'pr4', periodo: '2026-12' });
    d.movimientos.push(a3, m4);
    d.adelantos.push(a3);
    d.pagos.push(pagoCompleto('c4', '2026-12', 'm4'));
    d.liquidaciones.push({
      id: '10', ownerId: OWNER, numero: 10, fecha: '2026-12-06', estado: 'Pagada',
      movimientos: [a3.id, m4.id], pagos: [], totales: { ARS: { neto: 380000 }, USD: { neto: 0 } },
    });

    // Liquidación actual (N° 0011) solo con c1
    d.movimientos.push(movCobro({ id: 'm1', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12' }));
    d.pagos.push(pagoCompleto('c1', '2026-12', 'm1'));
    // c5 pagado sin movimiento de caja
    d.pagos.push(pagoCompleto('c5', '2026-12', null));
    const l = emitir(d, '2026-12-10');

    // Después de emitir llega un cobro de c2
    d.movimientos.push(movCobro({ id: 'm2-post', contractId: 'c2', propertyId: 'pr2', periodo: '2026-12', fecha: '2026-12-12' }));
    d.pagos.push(pagoCompleto('c2', '2026-12', 'm2-post'));

    const r = resumenLiquidacion(l, d, { hoy: HOY });
    expect(r.textoCorto).toBe('Se le paga 1 de 6 alquileres · 5 quedaron afuera');
    expect(r.alquileres.find((a) => a.contractId === 'c2').motivo).toBe('se cobró y entra en la próxima liquidación');
    expect(r.alquileres.find((a) => a.contractId === 'c3').motivo).toBe('ya se le adelantó en la N° 0010');
    expect(r.alquileres.find((a) => a.contractId === 'c4').motivo).toBe('ya está en la N° 0010');
    expect(r.alquileres.find((a) => a.contractId === 'c5').motivo).toBe('se cobró sin registrar la cuenta: no entra en liquidaciones');
    expect(r.alquileres.find((a) => a.contractId === 'c6').motivo).toBe('todavía no hay un cobro de diciembre registrado');
  });

  it('reintegro de un alquiler ajeno no cuenta como alquiler del propietario', () => {
    const d = baseDatos({
      personas: [persona(OWNER, 'Dueño', 'Test'), persona(OTRO_OWNER, 'Otro', 'Dueño'), persona('t1', 'Inq', 'Uno')],
      propiedades: [prop('pr1', 'Calle Ajena', OTRO_OWNER)],
      contratos: [contrato('c-ajeno', 'pr1', 't1', { ownerId: OTRO_OWNER, deudaDesde: '2026-12' })],
      movimientos: [{
        id: 'm-reint', cuentaId: 'cta-ars', moneda: 'ARS', tipo: 'ingreso', monto: 250000, fecha: '2026-12-05',
        reparto: [{ titular: 'prop:' + OTRO_OWNER, monto: 190000 }, { titular: 'honorarios', monto: 10000 }, { titular: 'prop:' + OWNER, monto: 50000 }],
        origen: { tipo: 'cobro', id: 'c-ajeno_2026-12', detalle: 'Cobro con cargo' },
        propertyId: 'pr1', contractId: 'c-ajeno', periodo: '2026-12', soloAdmin: false, creadoPor: ADMIN.uid,
      }],
    });
    const l = emitir(d);
    const r = resumenLiquidacion(l, d, { hoy: HOY });
    expect(r.pagados).toBe(0);
    expect(r.alquileres).toHaveLength(0);
    expect(r.textoCorto).toBe('Sin alquileres');
  });

  it('contrato finalizado con cobro cuenta en pagados y total; contrato que empieza después de la liquidación no', () => {
    const d = baseDatos({
      contratos: [
        contrato('c-fin', 'pr1', 't1', { estado: 'Finalizado', fin: '2026-11-30', finalizadoEl: '2026-11-30', deudaDesde: '2026-11' }),
        contrato('c-fut', 'pr2', 't2', { estado: 'Activo', inicio: '2026-12-20', deudaDesde: '2026-12' }),
      ],
      movimientos: [movCobro({ id: 'm1', contractId: 'c-fin', propertyId: 'pr1', periodo: '2026-11' })],
      pagos: [pagoCompleto('c-fin', '2026-11', 'm1')],
    });
    const l = emitir(d, '2026-12-10');
    const r = resumenLiquidacion(l, d, { hoy: HOY });
    expect(r.pagados).toBe(1);
    expect(r.total).toBe(1);
    expect(r.textoCorto).toBe('Se le paga el alquiler, ya cobrado');
    expect(r.alquileres[0].contractId).toBe('c-fin');
  });

  it('pesos y dólares nunca se suman', () => {
    const d = baseDatos({
      contratos: [
        contrato('c1', 'pr1', 't1', { moneda: 'ARS', alquilerActual: 200000, deudaDesde: '2026-12' }),
        contrato('c2', 'pr2', 't2', { moneda: 'USD', alquilerActual: 500, deudaDesde: '2026-12' }),
      ],
      movimientos: [
        movCobro({ id: 'm1', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12', monto: 200000, hon: 10000, moneda: 'ARS' }),
        movCobro({ id: 'm2', contractId: 'c2', propertyId: 'pr2', periodo: '2026-12', monto: 500, hon: 25, moneda: 'USD' }),
      ],
      pagos: [
        pagoCompleto('c1', '2026-12', 'm1', 200000, 'ARS'),
        pagoCompleto('c2', '2026-12', 'm2', 500, 'USD'),
      ],
    });
    const l = emitir(d);
    const r = resumenLiquidacion(l, d, { hoy: HOY });
    expect(r.textoCorto).toBe('Se le pagan los 2 alquileres, todos cobrados');
    expect(r.alquileres.find((a) => a.contractId === 'c1').importes).toEqual([{ moneda: 'ARS', monto: 200000 }]);
    expect(r.alquileres.find((a) => a.contractId === 'c2').importes).toEqual([{ moneda: 'USD', monto: 500 }]);
    expect(r.conceptos).toEqual([
      { etiqueta: 'Honorarios', monto: -10000, moneda: 'ARS' },
      { etiqueta: 'Honorarios', monto: -25, moneda: 'USD' },
    ]);
  });

  it('liquidación solo con saldo anterior (y con gastos)', () => {
    const d = baseDatos();
    const lSaldo = {
      id: '1', ownerId: OWNER, numero: 1, fecha: '2026-12-10', estado: 'Emitida',
      movimientos: [], pagos: [],
      totales: {
        ARS: { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0, saldoAnterior: 50000, neto: 50000 },
        USD: { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0, saldoAnterior: 0, neto: 0 },
      },
    };
    const rSaldo = resumenLiquidacion(lSaldo, d, { hoy: HOY });
    expect(rSaldo.textoCorto).toBe('Sin alquileres: solo saldo anterior');
    expect(rSaldo.conceptos).toEqual([{ etiqueta: 'Saldo anterior', monto: 50000, moneda: 'ARS' }]);

    const lMix = {
      ...lSaldo,
      totales: {
        ARS: { cobrado: 0, honorarios: 0, gastos: 15000, arreglos: 5000, saldoAnterior: 50000, neto: 30000 },
        USD: { cobrado: 0, honorarios: 0, gastos: 0, arreglos: 0, saldoAnterior: 0, neto: 0 },
      },
    };
    const rMix = resumenLiquidacion(lMix, d, { hoy: HOY });
    expect(rMix.textoCorto).toBe('Sin alquileres: solo saldo anterior, gastos y arreglos');
  });

  it('cobro anulado después de emitir avisa para revisar', () => {
    const d = baseDatos({
      contratos: [contrato('c1', 'pr1', 't1', { deudaDesde: '2026-12' })],
      movimientos: [movCobro({ id: 'm1', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12' })],
      pagos: [pagoCompleto('c1', '2026-12', 'm1')],
    });
    const l = emitir(d);
    d.movimientos[0].anulado = { por: ADMIN.uid, motivo: 'Error' };
    const r = resumenLiquidacion(l, d, { hoy: HOY });
    expect(r.textoCorto).toBe('Se le paga 1 alquiler · 1 cobro anulado después');
    expect(r.alquileres[0].motivo).toContain('ese cobro se anuló después: revisar');
    expect(r.alquileres[0].necesitaExplicacion).toBe(true);
    expect(r.alquileres[0].tono).toBe('danger');
  });

  it('datos sin cargar o faltanMovimientos devuelve cargando; error devuelve error', () => {
    const d = baseDatos({
      contratos: [contrato('c1', 'pr1', 't1', { deudaDesde: '2026-12' })],
      movimientos: [movCobro({ id: 'm1', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12' })],
      pagos: [pagoCompleto('c1', '2026-12', 'm1')],
    });
    const l = emitir(d);

    expect(resumenLiquidacion(l, { ...d, adelantosListos: false }, { hoy: HOY }).textoCorto).toBe('Cargando resumen…');
    expect(resumenLiquidacion(l, { ...d, cargosListos: false }, { hoy: HOY }).textoCorto).toBe('Cargando resumen…');
    expect(resumenLiquidacion(l, { ...d, movimientosDe: 'saldosIniciales' }, { hoy: HOY }).textoCorto).toBe('Cargando resumen…');
    expect(resumenLiquidacion(l, { ...d, movimientos: [] }, { hoy: HOY }).textoCorto).toBe('Cargando resumen…');
    expect(resumenLiquidacion(l, { ...d, errorAdelantos: true }, { hoy: HOY }).textoCorto).toBe('No se pudo armar el resumen');
    expect(resumenLiquidacion(l, { ...d, errorMovimientos: true }, { hoy: HOY }).textoCorto).toBe('No se pudo armar el resumen');
  });

  it('contrato no vencido este mes con cobro del mes anterior (en otra liquidación o sin caja) dice que todavía no hay cobro', () => {
    const d = baseDatos({
      contratos: [
        contrato('c1', 'pr1', 't1', { deudaDesde: '2026-11' }),
        contrato('c2', 'pr2', 't2', { deudaDesde: '2026-11', diaVencimiento: 20 }), // nov en N° 0009, dic no vencido
        contrato('c3', 'pr3', 't3', { deudaDesde: '2026-11', diaVencimiento: 20 }), // nov sin caja, dic no vencido
      ],
    });
    const m2Nov = movCobro({ id: 'm2-nov', contractId: 'c2', propertyId: 'pr2', periodo: '2026-11', fecha: '2026-11-05' });
    d.movimientos.push(m2Nov);
    d.pagos.push(
      pagoCompleto('c1', '2026-11', 'm1-nov'),
      pagoCompleto('c2', '2026-11', 'm2-nov'),
      pagoCompleto('c3', '2026-11', null), // sin caja el mes pasado
    );
    d.liquidaciones.push({
      id: '9', ownerId: OWNER, numero: 9, fecha: '2026-11-10', estado: 'Pagada',
      movimientos: [m2Nov.id], pagos: [], totales: { ARS: { neto: 190000 }, USD: { neto: 0 } },
    });
    // Liquidación de diciembre solo con c1
    d.movimientos.push(movCobro({ id: 'm1-dic', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12', fecha: '2026-12-05' }));
    d.pagos.push(pagoCompleto('c1', '2026-12', 'm1-dic'));
    const l = emitir(d, '2026-12-10');

    const r = resumenLiquidacion(l, d, { hoy: HOY });
    expect(r.alquileres.find((a) => a.contractId === 'c2').motivo).toBe('todavía no hay un cobro de diciembre registrado');
    expect(r.alquileres.find((a) => a.contractId === 'c3').motivo).toBe('todavía no hay un cobro de diciembre registrado');
  });

  it('caso A: mes adelantado en otra liquidación vigente y ya pagado (o pagado en parte) por el inquilino', () => {
    const d = baseDatos({
      contratos: [
        contrato('c1', 'pr1', 't1', { deudaDesde: '2026-12' }),
        contrato('c2', 'pr2', 't2', { deudaDesde: '2026-12' }), // adelantado en N° 0001 y luego pagado entero
        contrato('c3', 'pr3', 't3', { deudaDesde: '2026-12' }), // adelantado en N° 0001 y luego pagado en parte
      ],
    });
    const a2 = movAdelanto({ id: 'adel-1-c2_2026-12', contractId: 'c2', propertyId: 'pr2', periodo: '2026-12', recibe: 190000, liquidacionId: '1' });
    const a3 = movAdelanto({ id: 'adel-1-c3_2026-12', contractId: 'c3', propertyId: 'pr3', periodo: '2026-12', recibe: 190000, liquidacionId: '1' });
    d.movimientos.push(a2, a3);
    d.adelantos.push(a2, a3);
    d.liquidaciones.push({
      id: '1', ownerId: OWNER, numero: 1, fecha: '2026-12-05', estado: 'Pagada',
      movimientos: [a2.id, a3.id], pagos: [], totales: { ARS: { neto: 380000 }, USD: { neto: 0 } },
    });
    // El inquilino de c2 pagó después todo (el cobro devolvió el adelanto, ya no hay deuda ni cobro sin liquidar para el dueño)
    d.movimientos.push({
      id: 'm2-dev', cuentaId: 'cta-ars', moneda: 'ARS', tipo: 'ingreso', monto: 200000, fecha: '2026-12-08',
      reparto: [{ titular: 'adelantos', monto: 190000 }, { titular: 'honorarios', monto: 10000 }],
      origen: { tipo: 'cobro', id: 'c2_2026-12', detalle: 'Cobro' },
      propertyId: 'pr2', contractId: 'c2', periodo: '2026-12', soloAdmin: false, creadoPor: ADMIN.uid,
    });
    d.pagos.push(
      pagoCompleto('c2', '2026-12', 'm2-dev', 200000, 'ARS', { adelanto: 190000 }),
      {
        id: 'c3_2026-12', contractId: 'c3', periodo: '2026-12', moneda: 'ARS', importe: 200000, expensas: 0, servicios: 0,
        pagado: 100000, estado: 'Parcial', vencimiento: '2026-12-10',
        cobros: [{ monto: 100000, fecha: '2026-12-09', medio: 'Efectivo', cuentaId: 'cta-ars', movimientoId: 'm3-dev', adelanto: 95000 }],
      },
    );
    // Liquidación N° 0002 solo con c1
    d.movimientos.push(movCobro({ id: 'm1', contractId: 'c1', propertyId: 'pr1', periodo: '2026-12' }));
    d.pagos.push(pagoCompleto('c1', '2026-12', 'm1'));
    const l2 = emitir(d, '2026-12-10');

    const r = resumenLiquidacion(l2, d, { hoy: HOY });
    expect(r.alquileres.find((a) => a.contractId === 'c2').motivo).toBe('ya se le adelantó en la N° 0001; después el inquilino lo pagó');
    expect(r.alquileres.find((a) => a.contractId === 'c3').motivo).toBe('ya se le adelantó en la N° 0001; después pagó una parte');
  });

  it('caso B: liquidación con pago anticipado de enero no deja a otro contrato de diciembre como sin cobro', () => {
    const d = baseDatos({
      contratos: [
        contrato('c1', 'pr1', 't1', { deudaDesde: '2026-12' }), // pagó enero por anticipado en esta liquidación
        contrato('c2', 'pr2', 't2', { deudaDesde: '2026-12' }), // diciembre ya liquidado en N° 0001
      ],
    });
    const m2Dic = movCobro({ id: 'm2-dic', contractId: 'c2', propertyId: 'pr2', periodo: '2026-12', fecha: '2026-12-04' });
    d.movimientos.push(m2Dic);
    d.pagos.push(pagoCompleto('c2', '2026-12', 'm2-dic'));
    d.liquidaciones.push({
      id: '1', ownerId: OWNER, numero: 1, fecha: '2026-12-05', estado: 'Pagada',
      movimientos: [m2Dic.id], pagos: [], totales: { ARS: { neto: 190000 }, USD: { neto: 0 } },
    });
    // Liquidación N° 0002 emitida en diciembre, con cobro anticipado de enero de c1
    d.movimientos.push(movCobro({ id: 'm1-ene', contractId: 'c1', propertyId: 'pr1', periodo: '2027-01', fecha: '2026-12-10' }));
    d.pagos.push(pagoCompleto('c1', '2027-01', 'm1-ene'));
    const l2 = emitir(d, '2026-12-10');

    const r = resumenLiquidacion(l2, d, { hoy: HOY });
    expect(r.alquileres.find((a) => a.contractId === 'c2').motivo).toBe('ya está en la N° 0001');
  });
});
