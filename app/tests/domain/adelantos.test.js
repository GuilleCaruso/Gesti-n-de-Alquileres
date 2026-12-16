import { describe, expect, test } from 'vitest';
import { armarAdelantos, avisoParaElAdmin, candidatos, detalleAdelantos, evaluarCandidatos, pendienteDeRecuperar, recuperacionIniciada, textoOmitidosAdelanto } from '../../src/domain/adelantos.js';
import { armarMovimientoCobro, armarRetiroHonorarios, filasTitulares, honorariosRetirables, motivoSinRestaurar } from '../../src/domain/caja.js';
import { armarAnulacion, armarLiquidacion, armarPago, detalleLiquidacion, diferenciaPendiente, movimientosSinLiquidar, siguienteNumero } from '../../src/domain/liquidaciones.js';
import { puedeResponder, responder, rutaDelEnlace } from '../../src/domain/caru.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';

const HOY = '2026-12-15';
const ADMIN = { uid: 'admin', rol: 'admin', activo: true };
const personas = [{ id: 'ana', nombre: 'Ana', apellido: 'Ejemplo' }, { id: 'juan', nombre: 'Juan', apellido: 'Prueba' }];
const contrato = (extra = {}) => ({ id: 'c1', numero: '7', ownerId: 'ana', tenantId: 'juan', propertyId: 'p1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: '2026-01-01', fin: '2027-12-31', diaVencimiento: 10, deudaDesde: '2026-11', honorarios: { tipo: 'porcentaje', valor: 5 }, ...extra });
const cuentas = [
  { id: 'caja', nombre: 'Caja chica', moneda: 'ARS', efectivo: true, soloAdmin: false, activa: true, orden: 0 },
  { id: 'banco', nombre: 'Banco', moneda: 'ARS', efectivo: false, soloAdmin: false, activa: true, orden: 1 },
];
const pago = (periodo, cobros, extra = {}) => ({ id: 'c1_' + periodo, contractId: 'c1', periodo, moneda: 'ARS', importe: 100000, vencimiento: periodo + '-10', pagado: cobros.reduce((s, x) => s + x.monto, 0), estado: 'Parcial', cobros, ...extra });

const datos = (extra = {}) => ({ personas, contratos: [contrato()], propiedades: [{ id: 'p1', direccion: 'Calle 1' }], pagos: [], cargos: { gastos: [], arreglos: [] }, movimientos: [], adelantos: [], liquidaciones: [], cuentas, ...extra });
const ofrecidos = (d) => candidatos({ ownerId: 'ana', ...d, hoy: HOY });

// emite una liquidación con esos meses adelantados y devuelve los datos como quedan
function emitir(d, elegidos) {
  const id = String(siguienteNumero(d.liquidaciones));
  const nuevos = armarAdelantos({ elegidos, liquidacionId: id, ownerId: 'ana', cuentas: d.cuentas, usuario: ADMIN, fecha: HOY });
  const movs = nuevos.map((m) => ({ id: m.id, ...m.data }));
  const movimientos = [...d.movimientos, ...movs];
  const armado = armarLiquidacion({ ownerId: 'ana', movimientos, contratos: d.contratos, liquidaciones: d.liquidaciones, usuario: ADMIN, fecha: HOY });
  return { ...d, movimientos, adelantos: [...d.adelantos, ...movs], liquidaciones: [...d.liquidaciones, { id: armado.id, ...armado.liquidacion }] };
}

// el inquilino paga `monto` de ese mes
function cobrar(d, periodo, monto, id) {
  const previo = d.pagos.find((p) => p.periodo === periodo) || pago(periodo, []);
  const m = armarMovimientoCobro({
    contrato: d.contratos[0], pago: previo, previos: d.movimientos.filter((x) => x.origen.tipo === 'cobro'), monto, fecha: HOY, cuenta: cuentas[1],
    propiedad: d.propiedades[0], propietario: personas[0], uid: 'admin', porRecuperar: pendienteDeRecuperar('c1', periodo, d.adelantos, d.pagos),
  });
  const recuperado = m.reparto.filter((r) => r.titular === 'adelantos').reduce((s, r) => s + r.monto, 0);
  const cobros = [...previo.cobros, { monto, fecha: HOY, movimientoId: id, ...(recuperado ? { adelanto: recuperado } : {}) }];
  return { ...d, pagos: [...d.pagos.filter((p) => p.periodo !== periodo), pago(periodo, cobros)], movimientos: [...d.movimientos, { id, ...m }] };
}
const reparto = (d, id) => d.movimientos.find((m) => m.id === id).reparto;
const saldo = (d) => saldoPropietario('ana', d.movimientos, d.liquidaciones).ARS;

describe('qué se puede adelantar', () => {
  test('los meses de Deudores de sus contratos, con lo que recibiría: el alquiler menos honorarios', () => {
    expect(ofrecidos(datos()).map((c) => [c.periodo, c.saldo, c.recibe])).toEqual([['2026-11', 100000, 95000], ['2026-12', 100000, 95000]]);
  });
  test('honorarios fijos: descuenta lo que falta descontar de ese mes', () => {
    const d = datos({ contratos: [contrato({ honorarios: { tipo: 'fijo', valor: 8000 } })] });
    expect(ofrecidos(d)[0].recibe).toBe(92000);
  });
  test('de un mes pagado en parte, solo lo que falta', () => {
    const d = datos({ pagos: [pago('2026-11', [{ monto: 40000, fecha: '2026-11-05' }])] });
    expect(ofrecidos(d)[0]).toMatchObject({ periodo: '2026-11', saldo: 60000, recibe: 57000 });
  });
  test('un mes ya adelantado no se ofrece de nuevo; anulada la liquidación, sí', () => {
    const d = emitir(datos(), [ofrecidos(datos())[0]]);
    expect(ofrecidos(d).map((c) => c.periodo)).toEqual(['2026-12']);
    const anulado = { ...d, adelantos: d.adelantos.map((m) => ({ ...m, anulado: { por: 'admin' } })) };
    expect(ofrecidos(anulado).map((c) => c.periodo)).toEqual(['2026-11', '2026-12']);
  });
  test('deudaDesde anterior al inicio: no rompe ni ofrece meses previos al contrato', () => {
    const d = datos({ contratos: [contrato({ inicio: '2026-11-01', deudaDesde: '2026-06' })] });
    expect(ofrecidos(d).map((c) => c.periodo)).toEqual(['2026-11', '2026-12']);
  });
  test('honorarios fijos con pago parcial en cuenta solo del administrador y empleado emitiendo: omite ese contrato sin cortar los demás', () => {
    const cFijo = contrato({ id: 'c1', numero: '7', honorarios: { tipo: 'fijo', valor: 8000 } });
    const cOtro = contrato({ id: 'c2', numero: '8', propertyId: 'p2', honorarios: { tipo: 'porcentaje', valor: 5 } });
    const parcialReservado = pago('2026-11', [{ monto: 40000, fecha: '2026-11-05', cuentaId: 'grande', movimientoId: 'm_solo_admin' }]);
    const d = datos({ contratos: [cFijo, cOtro], pagos: [parcialReservado], movimientos: [] });
    expect(ofrecidos(d).map((c) => [c.contrato.id, c.periodo])).toEqual([['c2', '2026-11'], ['c2', '2026-12']]);
    const res = evaluarCandidatos({ ownerId: 'ana', ...d, hoy: HOY });
    expect(res.disponibles.map((c) => c.contrato.id)).toEqual(['c2', 'c2']);
    expect(res.omitidos).toHaveLength(1);
    expect(res.omitidos[0]).toMatchObject({ contrato: cFijo, motivo: 'Falta un movimiento anterior para calcular los honorarios' });
    const aviso = textoOmitidosAdelanto(res.omitidos, d.propiedades);
    expect(aviso).toContain('N° 7');
    expect(aviso).toContain('Calle 1');
  });
});

describe('la liquidación con adelantos', () => {
  const d0 = datos();
  const d = emitir(d0, [ofrecidos(d0)[0]]);
  const l = d.liquidaciones[0];
  test('suma lo que habría recibido, sin contarlo como cobrado ni como honorarios', () => {
    expect(l.totales.ARS).toMatchObject({ cobrado: 0, honorarios: 0, adelantos: 95000, saldoAnterior: 0, neto: 95000 });
    expect(saldo(d)).toBe(95000);
  });
  test('el movimiento no mueve plata y cada peso tiene dueño', () => {
    expect(d.adelantos[0]).toMatchObject({ monto: 0, cuentaId: 'banco', contractId: 'c1', periodo: '2026-11', soloAdmin: false });
    expect(d.adelantos[0].reparto).toEqual([{ titular: 'prop:ana', monto: 95000 }, { titular: 'adelantos', monto: -95000 }]);
    expect(d.adelantos[0].origen).toMatchObject({ tipo: 'adelanto', id: '1' });
  });
  test('en el papel, un renglón propio', () => {
    const [grupo] = detalleLiquidacion(l, d)[0].propiedades;
    expect(grupo.adelantos.map((a) => [a.concepto, a.monto])).toEqual([['Adelanto – Juan Prueba – Noviembre 2026 (no cobrado) · honorarios ya descontados', 95000]]);
  });
  test('sin adelantos no aparece el campo', () => {
    const sin = armarLiquidacion({ ownerId: 'ana', movimientos: [{ id: 'm', moneda: 'ARS', tipo: 'ingreso', fecha: HOY, contractId: 'c1', reparto: [{ titular: 'prop:ana', monto: 10000 }], origen: { tipo: 'cobro' } }], contratos: [contrato()], liquidaciones: [], usuario: ADMIN, fecha: HOY });
    expect('adelantos' in sin.liquidacion.totales.ARS).toBe(false);
  });
});

describe('cuando el inquilino paga el mes adelantado', () => {
  const base = () => { const d0 = datos(); return emitir(d0, [ofrecidos(d0)[0]]); };

  test('pago completo: no va otra vez al propietario y queda recuperado', () => {
    const d = cobrar(base(), '2026-11', 100000, 'co1');
    expect(reparto(d, 'co1')).toEqual([{ titular: 'adelantos', monto: 95000 }, { titular: 'honorarios', monto: 5000 }]);
    expect(saldo(d)).toBe(95000);
    expect(detalleAdelantos(d)[0]).toMatchObject({ ownerId: 'ana', tenantId: 'juan', periodo: '2026-11', monto: 95000, recuperado: 95000, estado: 'Recuperado', liquidacion: '1', fecha: HOY });
    // ese cobro no vuelve a aparecer en la liquidación siguiente, ni sus honorarios
    expect(movimientosSinLiquidar('ana', d.movimientos, d.contratos, d.liquidaciones)).toEqual([]);
  });

  test('pago parcial: se recupera esa parte, y después el resto', () => {
    let d = cobrar(base(), '2026-11', 40000, 'co1');
    expect(reparto(d, 'co1')).toEqual([{ titular: 'adelantos', monto: 38000 }, { titular: 'honorarios', monto: 2000 }]);
    expect(detalleAdelantos(d)[0]).toMatchObject({ recuperado: 38000, estado: 'Recuperado en parte' });
    d = cobrar(d, '2026-11', 60000, 'co2');
    expect(reparto(d, 'co2')).toEqual([{ titular: 'adelantos', monto: 57000 }, { titular: 'honorarios', monto: 3000 }]);
    expect(detalleAdelantos(d)[0]).toMatchObject({ estado: 'Recuperado' });
    expect(saldo(d)).toBe(95000);
  });

  test('pagó una parte antes del adelanto: eso es suyo, y de lo que sigue se recupera', () => {
    let d = cobrar(datos(), '2026-11', 40000, 'antes');
    d = emitir(d, [ofrecidos(d)[0]]);
    expect(d.liquidaciones[0].totales.ARS).toMatchObject({ cobrado: 40000, honorarios: 2000, adelantos: 57000, neto: 95000 });
    d = cobrar(d, '2026-11', 60000, 'despues');
    expect(reparto(d, 'despues')).toEqual([{ titular: 'adelantos', monto: 57000 }, { titular: 'honorarios', monto: 3000 }]);
    expect(saldo(d)).toBe(95000);
  });

  test('si no paga nunca, queda pendiente; otro mes se reparte como siempre', () => {
    const d = cobrar(base(), '2026-12', 100000, 'dic');
    expect(reparto(d, 'dic')).toEqual([{ titular: 'prop:ana', monto: 95000 }, { titular: 'honorarios', monto: 5000 }]);
    expect(detalleAdelantos(d)[0]).toMatchObject({ recuperado: 0, estado: 'Pendiente' });
  });

  test('con algo recuperado no se puede anular la liquidación; sin recuperar, sí', () => {
    const sin = base();
    expect(recuperacionIniciada(sin.liquidaciones[0], sin)).toBe(false);
    expect(() => armarAnulacion(sin.liquidaciones[0], sin.liquidaciones, ADMIN)).not.toThrow();
    const con = cobrar(base(), '2026-11', 1000, 'co1');
    expect(recuperacionIniciada(con.liquidaciones[0], con)).toBe(true);
  });
});

describe('pagar desde otra cuenta una liquidación con adelantos', () => {
  test('compensa como siempre y no aparece "no coincide"', () => {
    const mp = { id: 'mp', nombre: 'Billetera', moneda: 'ARS', efectivo: false, soloAdmin: false, activa: true, orden: 2 };
    const d0 = datos({ cuentas: [...cuentas, mp] });
    const d = emitir(d0, [ofrecidos(d0)[0]]);
    const pago1 = armarPago({ liquidacion: d.liquidaciones[0], liquidaciones: d.liquidaciones, lineas: [{ cuentaId: 'mp', monto: 95000, movimientoId: 'p1' }], cuentas: d.cuentas, nombre: 'Ana', usuario: ADMIN, fecha: HOY, fechaArranque: '2026-12-01', hoy: HOY, movimientos: d.movimientos });
    expect(pago1.compensaciones.map((m) => [m.data.cuentaId, m.data.reparto[0].monto]).sort()).toEqual([['banco', -95000], ['mp', 95000]]);
    const movimientos = [...d.movimientos, ...[...pago1.movimientos, ...pago1.compensaciones].map((m) => ({ id: m.id, ...m.data }))];
    const l = { ...d.liquidaciones[0], ...pago1.cambios };
    expect(diferenciaPendiente(l, [l], movimientos)).toBe(null);
  });
});

describe('restaurar un cobro que devolvió un adelanto', () => {
  test('no se restaura: se carga de nuevo', () => {
    expect(motivoSinRestaurar([{ monto: 100, adelanto: 95 }], [], null)).toBe('Ese cobro devolvió un alquiler adelantado: cargalo de nuevo');
    expect(motivoSinRestaurar([{ monto: 100 }], [], null)).toBe(null);
  });
});

describe('el empleado', () => {
  test('no ve "Gastos absorbidos" en una cuenta, como los honorarios', () => {
    const movs = [{ cuentaId: 'banco', tipo: 'ingreso', reparto: [{ titular: 'prop:ana', monto: 10 }, { titular: 'adelantos', monto: -10 }] }];
    expect(filasTitulares(movs, 'banco', false).map((f) => f.titular)).toEqual(['prop:ana']);
    expect(filasTitulares(movs, 'banco', true).map((f) => f.titular).sort()).toEqual(['adelantos', 'prop:ana']);
  });
});

describe('retirar honorarios', () => {
  const mov = (cuentaId, reparto) => ({ cuentaId, moneda: 'ARS', tipo: 'ingreso', reparto, origen: { tipo: 'cobro' } });
  const honorarios = [mov('banco', [{ titular: 'honorarios', monto: 10000 }]), mov('mp', [{ titular: 'honorarios', monto: 8000 }])];
  const adelanto = (cuentaId, monto) => mov(cuentaId, [{ titular: 'prop:ana', monto }, { titular: 'adelantos', monto: -monto }]);
  const vuelve = (cuentaId, monto) => mov(cuentaId, [{ titular: 'adelantos', monto }]);
  const de = (movs, id) => honorariosRetirables(movs, { id, moneda: 'ARS' });
  test('lo adelantado sin recuperar no se puede retirar desde ninguna cuenta', () => {
    const movs = [...honorarios, adelanto('banco', 9000)];
    expect([de(movs, 'banco'), de(movs, 'mp')]).toEqual([1000, 0]);
  });
  test('recuperado, aunque haya entrado en otra cuenta, no bloquea nada', () => {
    const movs = [...honorarios, adelanto('banco', 9000), vuelve('mp', 9000)];
    expect([de(movs, 'banco'), de(movs, 'mp')]).toEqual([10000, 8000]);
  });
  test('en dólares no cuenta lo adelantado en pesos', () => {
    const movs = [...honorarios, adelanto('banco', 9000), { ...mov('usd', [{ titular: 'honorarios', monto: 50 }]), moneda: 'USD' }];
    expect(honorariosRetirables(movs, { id: 'usd', moneda: 'USD' })).toBe(50);
    expect(() => armarRetiroHonorarios({ cuenta: cuentas[1], monto: 2000, movimientos: movs, usuario: ADMIN, fecha: HOY, id: 'r' })).toThrow(/supera/);
  });
});

describe('cuando adelanta un empleado, el administrador se entera', () => {
  const EMPLEADO = { uid: 'emp', rol: 'empleado', activo: true, nombre: 'Laura' };
  const usuarios = [EMPLEADO, { ...ADMIN, nombre: 'Guillermo' }];
  const movs = (claves) => {
    const d = datos();
    return armarAdelantos({ elegidos: ofrecidos(d).filter((c) => claves.includes(c.periodo)), liquidacionId: '4', ownerId: 'ana', cuentas, usuario: EMPLEADO, fecha: HOY });
  };
  const aviso = (claves, usuario = EMPLEADO) => avisoParaElAdmin({ adelantos: movs(claves), liquidacionId: '4', ownerId: 'ana', usuario, usuarios, personas, contratos: [contrato()], hoy: HOY });

  test('una tarea por liquidación, con id fijo, para el administrador', () => {
    const { casoId, caso, tarea } = aviso(['2026-11']);
    expect(casoId).toBe('adel_4');
    expect(tarea).toMatchObject({ casoId: 'adel_4', pregunta: 'Laura adelantó $ 95.000 a Ana Ejemplo (Juan Prueba, Noviembre 2026)', responsableUid: 'admin', soloAdmin: false, estado: 'pendiente', vence: HOY });
    expect(caso).toMatchObject({ flujoId: 'adelanto', estado: 'abierto', soloAdmin: false, origen: { tipo: 'adelanto', id: '4' } });
    expect(caso.pasos[0]).toMatchObject({ tipo: 'opciones', enlace: { modulo: 'propietarios', id: 'ana', liquidacion: '4' } });
    expect(caso.pasos[0].opciones.map((o) => o.valor)).toEqual(['Visto']);
  });
  test('varios meses van en la misma, con el total', () => {
    expect(aviso(['2026-11', '2026-12']).tarea.pregunta).toBe('Laura adelantó $ 190.000 a Ana Ejemplo (Juan Prueba, Noviembre 2026; Juan Prueba, Diciembre 2026)');
  });
  test('si adelanta el administrador, o no hay adelantos, no hay tarea', () => {
    expect(aviso(['2026-11'], ADMIN)).toBe(null);
    expect(aviso([])).toBe(null);
  });
  test('el enlace abre esa liquidación en la ficha del propietario', () => {
    expect(rutaDelEnlace(aviso(['2026-11']).caso.pasos[0].enlace, {})).toBe('#/propietarios/ana?liq=4');
  });
  test('sin un administrador activo no se puede adelantar', () => {
    expect(() => avisoParaElAdmin({ adelantos: movs(['2026-11']), liquidacionId: '4', ownerId: 'ana', usuario: EMPLEADO, usuarios: [EMPLEADO], personas, contratos: [contrato()], hoy: HOY }))
      .toThrow('No hay ningún administrador activo');
  });
  test('hasta 24 meses por liquidación', () => {
    const uno = ofrecidos(datos())[0];
    const elegidos = Array.from({ length: 25 }, () => uno);
    expect(() => armarAdelantos({ elegidos, liquidacionId: '4', ownerId: 'ana', cuentas, usuario: EMPLEADO, fecha: HOY })).toThrow('hasta 24 meses');
  });
  test('solo el administrador la responde, y "Visto" la termina', () => {
    const { caso, tarea } = aviso(['2026-11']);
    const t = { id: 'adel_4', ...tarea };
    expect(puedeResponder(t, EMPLEADO, {})).toBe(false);
    const r = responder({ caso: { id: 'adel_4', ...caso }, tarea: t, valor: 'Visto', usuario: ADMIN, usuarios, grupos: {}, hoy: HOY });
    expect(r.cambiosTarea.estado).toBe('hecha');
    expect(r.cierre).toEqual({ resultado: 'Visto' });
  });
});
