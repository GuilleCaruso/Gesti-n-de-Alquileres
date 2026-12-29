// Cuentas de la familia: que la plata cierre en cada caso. Personas, montos y direcciones inventados.
import { describe, expect, test } from 'vitest';
import { armarAdelantos, candidatos, pendienteDeRecuperar } from '../../src/domain/adelantos.js';
import { armarMovimientoCobro, honorariosRetirables, motivoSinRestaurar, porTitular, saldoCuenta, tandasRevertir } from '../../src/domain/caja.js';
import { todoParaPagar } from '../../src/domain/cierre.js';
import { deudas } from '../../src/domain/consultas.js';
import { hojasCopia } from '../../src/domain/copia.js';
import {
  alquileresPorCargar, armarAprobacion, armarCarga, armarRenglonAlquiler, conFijo, conGrupo, conversionDe, cuentaDeSuBanco, cuentasParaCorriente, cuentasParaDueno, desdeSuCuenta, espejoReservadas, familiarDelContrato, gastadoEnElMes,
  gastoDesdeSuBanco, idMarca, importadoDelMes, marcaDelFijo, puedeAnularRenglon, puedeCancelar, renglonesDe, saldosDe, sinFijo, sinGrupo, textoSaldo, totalesPorGrupo, totalPendiente,
} from '../../src/domain/familia.js';
import { armarGasto } from '../../src/domain/gastos.js';
import { honorariosDelMes, porPagarAPropietarios } from '../../src/domain/inicio.js';
import { armarLiquidacion } from '../../src/domain/liquidaciones.js';
import { saldoPropietario } from '../../src/domain/propietarios.js';
import { hojasResumen, resumenCuentas } from '../../src/domain/resumen.js';

const HOY = '2026-12-15';
const ADMIN = { uid: 'admin', rol: 'admin', activo: true };
const EMP = { uid: 'emp', rol: 'empleado', activo: true };
const cuenta = (id, extra = {}) => ({ id, nombre: id, moneda: 'ARS', efectivo: false, soloAdmin: false, activa: true, orden: 1, ...extra });
const cuentas = [cuenta('caja', { efectivo: true, orden: 0 }), cuenta('banco'), cuenta('grande', { soloAdmin: true, orden: 2 }), cuenta('dolares', { moneda: 'USD', orden: 3 })];
const C = (id) => cuentas.find((c) => c.id === id);
const personas = [{ id: 'ana', nombre: 'Ana', apellido: 'Ejemplo' }, { id: 'due', nombre: 'Dora', apellido: 'Dueña' }, { id: 'cor', nombre: 'Carlos', apellido: 'Corriente' }];
const P = (id) => personas.find((p) => p.id === id);
const dueno = { id: 'due', tipo: 'dueno', activo: true, grupos: [], fijos: [] };
const corriente = { id: 'cor', tipo: 'corriente', activo: true, grupos: [{ id: 'g1', nombre: 'Personal' }, { id: 'g2', nombre: 'Negocio' }], fijos: [] };
const propiedad = { id: 'p1', direccion: 'Calle 1', ownerId: 'ana' };
const contrato = (extra = {}) => ({ id: 'c1', numero: '7', ownerId: 'ana', tenantId: 'otro', tenantId2: 'cor', propertyId: 'p1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: '2026-01-01', fin: '2027-12-31', diaVencimiento: 10, deudaDesde: '2026-12', honorarios: { tipo: 'porcentaje', valor: 5 }, ...extra });

// Un punto de partida con plata de un propietario y honorarios en cada cuenta.
const inicial = () => ['caja', 'banco', 'grande', 'dolares'].map((id) => ({
  id: 'ini-' + id, cuentaId: id, moneda: C(id).moneda, tipo: 'ingreso', monto: 100000, fecha: '2026-12-01', reparto: [{ titular: 'prop:ana', monto: 70000 }, { titular: 'honorarios', monto: 30000 }],
  origen: { tipo: 'cobro', id: 'x' + id, detalle: 'x' }, soloAdmin: C(id).soloAdmin,
}));
const mundo = () => ({ movimientos: inicial(), renglones: [], importaciones: [] });
let n = 0;
function cargar(m, familiar, extra, usuario = ADMIN) {
  const id = 'r' + ++n;
  const { cuenta: c, ...resto } = extra;
  const { renglon, movimiento } = armarCarga({ id, familiar, persona: P(familiar.id), concepto: 'Algo', monto: 1000, cuenta: C(c), cuentas, fecha: HOY, usuario, fechaArranque: '2026-10-01', hoy: HOY, ...resto });
  return { ...m, id, renglones: [...m.renglones, { id, creadoPor: usuario.uid, ...renglon }], movimientos: movimiento ? [...m.movimientos, { id, ...movimiento }] : m.movimientos };
}
const anular = (m, id) => { const q = (l) => l.map((x) => (x.id === id ? { ...x, anulado: { por: 'admin' } } : x)); return { ...m, movimientos: q(m.movimientos), renglones: q(m.renglones) }; };
const saldo = (m) => saldosDe(renglonesDe('cor', m.renglones, m.importaciones)).ARS;
const de = (m, cuentaId, titular) => porTitular(m.movimientos, cuentaId).find((f) => f.titular === titular)?.monto || 0;
const deAna = (m) => saldoPropietario('ana', m.movimientos, []);
// lo que nunca puede fallar: los titulares de cada cuenta suman su saldo
const cierra = (m) => cuentas.forEach((c) => {
  const suma = porTitular(m.movimientos, c.id).reduce((s, f) => s + Math.round(f.monto * 100), 0);
  expect([c.id, suma]).toEqual([c.id, Math.round(saldoCuenta(m.movimientos, c.id) * 100)]);
});

describe('dueños', () => {
  test('se descuenta de honorarios desde cualquier cuenta, sin tocar a ningún propietario', () => {
    for (const c of ['caja', 'banco', 'grande', 'dolares']) {
      const antes = mundo();
      const m = cargar(antes, dueno, { tipo: 'dueno', cuenta: c, monto: 1234.56 });
      cierra(m);
      expect(saldoCuenta(m.movimientos, c)).toBe(98765.44);
      expect(de(m, c, 'honorarios')).toBe(28765.44);
      expect(deAna(m)).toEqual(deAna(antes));
      expect(porPagarAPropietarios(m.movimientos)).toEqual(porPagarAPropietarios(antes.movimientos));
      expect(honorariosDelMes(m.movimientos, '2026-12')).toEqual(honorariosDelMes(antes.movimientos, '2026-12'));
      expect(m.movimientos.at(-1).origen.detalle).toBe('Dora Dueña – Algo');
      expect(saldoCuenta(anular(m, m.id).movimientos, c)).toBe(100000);
    }
  });
  test('el empleado, desde una cuenta reservada, deja un pedido que no mueve plata; al aprobar sale con la fecha del pago', () => {
    const antes = mundo();
    const m = cargar(antes, dueno, { tipo: 'dueno', cuenta: 'grande', fecha: '2026-12-10' }, EMP);
    const [r] = m.renglones;
    expect(m.movimientos).toEqual(antes.movimientos);
    expect(r).toMatchObject({ estado: 'pendiente', reservado: false, cuentaId: 'grande' });
    expect(totalPendiente(m.renglones)).toEqual({ ARS: 1000, USD: 0 });
    for (const estado of ['rechazado', 'cancelado']) {
      const cerrado = [{ ...r, estado }];
      expect(totalPendiente(cerrado)).toEqual({ ARS: 0, USD: 0 });
      expect(gastadoEnElMes('due', cerrado, '2026-12')).toEqual({ ARS: 0, USD: 0 });
      expect(() => armarAprobacion({ renglon: cerrado[0], cuenta: C('grande'), persona: P('due'), fecha: HOY, usuario: ADMIN, hoy: HOY })).toThrow('ya no está pendiente');
    }
    const aprobar = (extra = {}) => armarAprobacion({ renglon: r, cuenta: C('grande'), persona: P('due'), fecha: '2026-12-12', usuario: ADMIN, fechaArranque: '2026-10-01', hoy: HOY, ...extra });
    expect(() => aprobar({ usuario: EMP })).toThrow('solo el administrador');
    expect(() => aprobar({ cuenta: { ...C('grande'), activa: false } })).toThrow('ya no está activa');
    expect(() => aprobar({ fecha: '2026-12-16' })).toThrow();
    const { cambios, movimiento } = aprobar();
    expect(cambios).toEqual({ estado: 'aprobado', fecha: '2026-12-12', fechaPedido: '2026-12-10' });
    expect(movimiento).toMatchObject({ fecha: '2026-12-12', cuentaId: 'grande', soloAdmin: true, monto: 1000, origen: { tipo: 'familia', id: r.id } });
    cierra({ movimientos: [...m.movimientos, { id: r.id, ...movimiento }] });
    expect(puedeCancelar(r, EMP)).toBe(true);
    expect(puedeCancelar(r, { ...EMP, uid: 'otro' })).toBe(false);
  });
  test('de una cuenta reservada el empleado ve solo nombre y moneda, y avisa que la aprueba el administrador', () => {
    const espejo = espejoReservadas([...cuentas.map((c) => ({ ...c, saldoInicial: 5 })), cuenta('vieja', { soloAdmin: true, activa: false })]);
    expect(espejo).toEqual({ grande: { nombre: 'grande', moneda: 'ARS', activa: true }, vieja: { nombre: 'vieja', moneda: 'ARS', activa: false } });
    const lista = cuentasParaDueno(cuentas.filter((c) => !c.soloAdmin), espejo, EMP);
    expect(lista.map((c) => [c.id, c.pideAprobar])).toEqual([['caja', false], ['banco', false], ['dolares', false], ['grande', true]]);
    expect(cuentasParaDueno(cuentas, espejo, ADMIN).every((c) => !c.pideAprobar)).toBe(true);
  });
});

describe('cuenta corriente', () => {
  test('cada carga mueve la deuda y la caja como corresponde', () => {
    const casos = [
      // tipo, cuenta, cambio de la deuda, cambio de la cuenta, cambio de honorarios
      ['pagamos', 'banco', 1000, -1000, 0], ['transferencia', 'banco', -1000, 1000, 0], ['suBancoNuestro', null, -1000, 0, -1000], ['suyo', null, 0, 0, 0], ['informativo', null, 0, 0, 0],
    ];
    casos.forEach(([tipo, c, deuda, enCuenta, honorarios]) => {
      const antes = mundo();
      const m = cargar(antes, corriente, { tipo, cuenta: c });
      cierra(m);
      expect([tipo, saldo(m), saldoCuenta(m.movimientos, 'banco') - 100000, de(m, 'banco', 'honorarios') - 30000]).toEqual([tipo, deuda, enCuenta, honorarios]);
      expect(deAna(m)).toEqual(deAna(antes));
      const anulado = anular(m, m.id);
      cierra(anulado);
      expect([saldo(anulado), saldoCuenta(anulado.movimientos, 'banco'), de(anulado, 'banco', 'honorarios')]).toEqual([0, 100000, 30000]);
    });
  });
  test('el administrador usa cuentas solo suyas, en pesos y en dólares: el ejemplo de la caja grande, y anular lo deja como estaba', () => {
    for (const moneda of ['ARS', 'USD']) {
      const grande = cuenta('grande', { soloAdmin: true, efectivo: true, moneda });
      const inicio = { ...mundo(), movimientos: [{ id: 'ini', cuentaId: 'grande', moneda, tipo: 'ingreso', monto: 500000, reparto: [{ titular: 'honorarios', monto: 500000 }], origen: { tipo: 'saldoInicial', id: 'grande' }, soloAdmin: true }],
        renglones: [{ id: 'deuda', personaId: 'cor', tipo: 'deuda', fecha: '2026-12-01', concepto: 'Deuda', monto: 100000, moneda, reservado: false }] };
      const estado = (m) => [saldoCuenta(m.movimientos, 'grande'), saldosDe(renglonesDe('cor', m.renglones, []))[moneda], honorariosRetirables(m.movimientos, grande)];
      const cargarEn = (m, extra) => {
        const id = 'r' + ++n;
        const { renglon, movimiento } = armarCarga({ id, familiar: corriente, persona: P('cor'), concepto: 'Algo', cuenta: grande, cuentas, fecha: HOY, usuario: ADMIN, fechaArranque: '2026-10-01', hoy: HOY, ...extra });
        // el renglón lo ven todos; el movimiento, solo el administrador
        expect([renglon.reservado, renglon.moneda, movimiento.soloAdmin, movimiento.moneda]).toEqual([false, moneda, true, moneda]);
        return { ...m, id, renglones: [...m.renglones, { id, ...renglon }], movimientos: [...m.movimientos, { id, ...movimiento }] };
      };
      expect(estado(inicio)).toEqual([500000, 100000, 500000]);
      const gasto = cargarEn(inicio, { tipo: 'pagamos', monto: 80000 });
      expect(estado(gasto)).toEqual([420000, 180000, 420000]);
      const entrega = cargarEn(gasto, { tipo: 'transferencia', monto: 50000 });
      expect(estado(entrega)).toEqual([470000, 130000, 470000]);
      expect(porTitular(entrega.movimientos, 'grande')).toEqual(expect.arrayContaining([{ titular: 'honorarios', monto: 500000 }, { titular: 'cc:cor', monto: -30000 }]));
      expect(resumenCuentas([grande], entrega.movimientos, '2026-12').filas[0].final).toBe(470000);
      expect(estado(anular(anular(entrega, gasto.id), entrega.id))).toEqual([500000, 100000, 500000]);
    }
  });
  test('el empleado no usa una cuenta solo del administrador, nadie una desactivada, y cada tipo de persona tiene sus cargas', () => {
    for (const tipo of ['pagamos', 'transferencia']) {
      expect(() => cargar(mundo(), corriente, { tipo, cuenta: 'grande' }, EMP)).toThrow('solo del administrador');
      expect(() => armarCarga({ id: 'x', familiar: corriente, persona: P('cor'), tipo, concepto: 'Algo', monto: 1, cuenta: { ...C('grande'), activa: false }, fecha: HOY, usuario: ADMIN, fechaArranque: '2026-10-01', hoy: HOY })).toThrow('activa');
    }
    expect(cuentasParaCorriente(cuentas, EMP).map((c) => c.id)).toEqual(['caja', 'banco', 'dolares']);
    expect(cuentasParaCorriente([...cuentas, cuenta('vieja', { soloAdmin: true, activa: false })], ADMIN).map((c) => c.id)).toEqual(['caja', 'banco', 'dolares', 'grande']);
    expect(() => cargar(mundo(), corriente, { tipo: 'dueno', cuenta: 'banco' })).toThrow('Elegí qué fue');
    expect(() => cargar(mundo(), dueno, { tipo: 'pagamos', cuenta: 'banco' })).toThrow('Elegí qué fue');
    expect(() => cargar(mundo(), { ...corriente, activo: false }, { tipo: 'pagamos', cuenta: 'banco' })).toThrow('activa');
    expect(() => cargar(mundo(), corriente, { tipo: 'pagamos', cuenta: 'banco', fecha: '2026-09-30' })).toThrow();
    expect(() => cargar(mundo(), corriente, { tipo: 'suyo', fecha: '2026-12-16' })).toThrow('posterior');
    expect(() => cuentaDeSuBanco([C('caja'), C('grande')], 'ARS')).toThrow('banco o billetera');
  });
  test('un gasto de una propiedad pagado desde su banco baja la deuda y entra igual en la liquidación', () => {
    const antes = mundo();
    const armado = armarGasto({ gastoId: 'g', movimientoId: 'mg', propiedad, contratos: [contrato()], tipo: 'Agua', monto: 500, fecha: HOY, cuenta: cuentaDeSuBanco(cuentas, 'ARS'), usuario: ADMIN, fechaArranque: '2026-10-01', hoy: HOY });
    const { gasto, movimiento, renglon } = gastoDesdeSuBanco({ armado, gastoId: 'g', familiar: corriente, grupo: 'g1' });
    expect(gasto.pagadoPor).toBe('cor');
    const m = { ...antes, movimientos: [...antes.movimientos, { id: 'mg', ...movimiento }], renglones: [{ id: 'mg', ...renglon }] };
    cierra(m);
    expect(saldo(m)).toBe(-500);
    expect(saldoCuenta(m.movimientos, 'banco')).toBe(100000);
    expect(deAna(m).ARS).toBe(deAna(antes).ARS - 500);
    const { liquidacion } = armarLiquidacion({ ownerId: 'ana', movimientos: m.movimientos, contratos: [contrato()], liquidaciones: [], cuentas, usuario: ADMIN, fecha: HOY });
    expect(liquidacion.movimientos).toContain('mg');
    expect(liquidacion.totales.ARS.gastos).toBe(500);
    expect(() => gastoDesdeSuBanco({ armado, gastoId: 'g', familiar: dueno })).toThrow('cuenta corriente activa');
  });
  test('grupos: totales, informativo aparte; "solo informativo" pasa a deuda y vuelve', () => {
    let m = cargar(mundo(), corriente, { tipo: 'pagamos', cuenta: 'banco', grupo: 'g1', monto: 300 });
    m = cargar(m, corriente, { tipo: 'informativo', grupo: 'g2', monto: 200 });
    m = cargar(m, corriente, { tipo: 'transferencia', cuenta: 'dolares', monto: 10 });
    const lista = renglonesDe('cor', m.renglones, []);
    expect(totalesPorGrupo(corriente, lista)).toEqual([
      { nombre: 'Negocio', ARS: 0, USD: 0, informativo: { ARS: 200, USD: 0 } }, { nombre: 'Personal', ARS: 300, USD: 0, informativo: { ARS: 0, USD: 0 } }, { nombre: 'Sin grupo', ARS: 0, USD: -10, informativo: { ARS: 0, USD: 0 } },
    ]);
    const info = m.renglones[1];
    expect([conversionDe(info, ADMIN), conversionDe(info, EMP), conversionDe(m.renglones[0], ADMIN)]).toEqual(['deuda', null, null]);
    expect(saldosDe([{ ...info, tipo: 'deuda' }]).ARS).toBe(200);
    expect(conversionDe({ ...info, tipo: 'deuda' }, ADMIN)).toBe('informativo');
    expect([textoSaldo(5, 'ARS').startsWith('Nos debe'), textoSaldo(-5, 'ARS').startsWith('A favor'), textoSaldo(0, 'ARS')]).toEqual([true, true, 'Al día']);
  });
  test('grupos y gastos fijos: sin repetidos, y uno con renglones no se saca', () => {
    expect(() => conGrupo(corriente.grupos, { id: 'x', nombre: ' personal ' })).toThrow('Ya hay un grupo');
    expect(conGrupo(corriente.grupos, { id: 'g1', nombre: 'Casa' })[0]).toEqual({ id: 'g1', nombre: 'Casa' });
    expect(() => sinGrupo(corriente, 'g1', [{ grupo: 'g1' }])).toThrow('renglones');
    expect(sinGrupo(corriente, 'g1', []).map((g) => g.id)).toEqual(['g2']);
    expect(() => conFijo([], { id: 'f', concepto: 'Seguro', dia: 29 }, HOY)).toThrow('1 al 28');
  });
  test('quién anula: el empleado lo suyo de hoy; lo aprobado por el administrador y lo importado, no', () => {
    const ahora = new Date('2026-12-15T15:00:00Z');
    const r = { tipo: 'pagamos', creadoPor: 'emp', creadoEn: { toDate: () => ahora } };
    expect(puedeAnularRenglon(r, EMP, ahora)).toBe(true);
    expect(puedeAnularRenglon({ ...r, creadoPor: 'admin' }, EMP, ahora)).toBe(false);
    expect(puedeAnularRenglon({ ...r, estado: 'aprobado', resuelto: { por: 'admin' } }, EMP, ahora)).toBe(false);
    expect(puedeAnularRenglon({ ...r, estado: 'pendiente' }, ADMIN, ahora)).toBe(false);
    expect(puedeAnularRenglon({ ...r, importado: true }, ADMIN, ahora)).toBe(false);
  });
});

// Un alquiler a la cuenta corriente, como lo arma services/cobros.js.
function alquiler(m, c, monto, { previo = [], cargos = [], aCargos = 0, adelantos = [], ownerId = 'ana', id = 'alq' + ++n } = {}) {
  const pago = { id: 'c1_2026-12', periodo: '2026-12', cobros: previo };
  const porRecuperar = pendienteDeRecuperar('c1', '2026-12', adelantos, [{ contractId: 'c1', periodo: '2026-12', cobros: previo }]);
  const cobro = armarMovimientoCobro({ contrato: { ...c, ownerId }, pago, previos: m.movimientos.filter((x) => previo.some((y) => y.movimientoId === x.id)), monto, fecha: HOY, cuenta: C('banco'), propiedad, propietario: P(ownerId), uid: 'admin', aCargos, cargos, porRecuperar });
  const renglon = armarRenglonAlquiler({ familiar: corriente, contrato: c, periodo: '2026-12', monto, moneda: cobro.moneda, fecha: HOY, direccion: 'Calle 1' });
  return { ...m, id, movimientos: [...m.movimientos, { id, ...desdeSuCuenta(cobro, 'cor') }], renglones: [...m.renglones, { id, ...renglon }] };
}

describe('alquiler a la cuenta corriente', () => {
  test('propietario y honorarios reciben su parte, sube la deuda y no entra plata; al deshacer queda todo igual', () => {
    for (const honorarios of [{ tipo: 'porcentaje', valor: 5 }, { tipo: 'fijo', valor: 5000 }]) {
      const antes = mundo();
      const m = alquiler(antes, contrato({ honorarios }), 100000);
      cierra(m);
      expect(saldo(m)).toBe(100000);
      cuentas.forEach((c) => expect(saldoCuenta(m.movimientos, c.id)).toBe(saldoCuenta(antes.movimientos, c.id)));
      expect(deAna(m).ARS).toBe(deAna(antes).ARS + 95000);
      expect(de(m, 'banco', 'honorarios')).toBe(35000);
      expect(honorariosDelMes(m.movimientos, '2026-12').ARS).toBe(honorariosDelMes(antes.movimientos, '2026-12').ARS + 5000);
      const vuelta = anular(m, m.id);
      cierra(vuelta);
      expect(saldo(vuelta)).toBe(0);
      expect(deAna(vuelta)).toEqual(deAna(antes));
      cuentas.forEach((c) => expect(porTitular(vuelta.movimientos, c.id)).toEqual(porTitular(antes.movimientos, c.id)));
    }
  });
  test('entra en la liquidación como un cobro normal, también con expensas y un cargo', () => {
    const c = contrato();
    const m = alquiler({ ...mundo(), movimientos: [] }, c, 110000, { aCargos: 10000, cargos: [{ ownerId: 'ana', monto: 10000 }] });
    const pagos = (id) => [{ id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', importe: 80000, expensas: 20000, cobros: [{ movimientoId: id, monto: 110000, cargos: 10000 }] }];
    const enCC = armarLiquidacion({ ownerId: 'ana', movimientos: m.movimientos, contratos: [c], liquidaciones: [], pagos: pagos(m.id), usuario: ADMIN, fecha: HOY }).liquidacion;
    const normal = m.movimientos.map(({ valor, ...x }) => ({ ...x, monto: valor, reparto: x.reparto.filter((r) => r.titular !== 'cc:cor') }));
    const enCaja = armarLiquidacion({ ownerId: 'ana', movimientos: normal, contratos: [c], liquidaciones: [], pagos: pagos(m.id), usuario: ADMIN, fecha: HOY }).liquidacion;
    expect(enCC.totales).toEqual(enCaja.totales);
    expect(enCC.totales.ARS.cobrado).toBe(110000);
  });
  test('lo que falta de un mes con honorarios fijos descontados antes', () => {
    const c = contrato({ honorarios: { tipo: 'fijo', valor: 5000 } });
    const primero = { id: 'm1', ...armarMovimientoCobro({ contrato: c, pago: { id: 'c1_2026-12', periodo: '2026-12', cobros: [] }, monto: 40000, fecha: HOY, cuenta: C('banco'), propiedad, propietario: P('ana'), uid: 'admin' }) };
    const m = alquiler({ ...mundo(), movimientos: [primero] }, c, 60000, { previo: [{ monto: 40000, movimientoId: 'm1' }] });
    cierra(m);
    expect([de(m, 'banco', 'honorarios'), deAna(m).ARS, saldo(m), saldoCuenta(m.movimientos, 'banco')]).toEqual([5000, 95000, 60000, 40000]);
  });
  test('un mes adelantado se recupera, y al deshacer queda otra vez por recuperar', () => {
    const c = contrato();
    const [mes] = candidatos({ ownerId: 'ana', contratos: [c], personas, propiedades: [propiedad], pagos: [], cargos: { gastos: [], arreglos: [] }, movimientos: [], adelantos: [], liquidaciones: [], cuentas, hoy: HOY });
    const adelantos = armarAdelantos({ elegidos: [mes], liquidacionId: '1', ownerId: 'ana', cuentas, usuario: ADMIN, fecha: HOY }).map((x) => ({ id: x.id, ...x.data }));
    const antes = { ...mundo(), movimientos: adelantos };
    const m = alquiler(antes, c, 100000, { adelantos });
    cierra(m);
    expect(de(m, 'banco', 'adelantos')).toBe(0);
    expect(deAna(m)).toEqual(deAna(antes));
    expect(saldo(m)).toBe(100000);
    expect(de(anular(m, m.id), 'banco', 'adelantos')).toBe(de(antes, 'banco', 'adelantos'));
  });
  test('una propiedad sin propietario va a "Sin asignar"', () => {
    const m = alquiler(mundo(), contrato(), 100000, { ownerId: null });
    cierra(m);
    expect(de(m, 'banco', 'sinAsignar')).toBeGreaterThan(0);
  });
  test('se ofrece lo que falta cobrar y, cobrado, no figura en Deudores', () => {
    const c = contrato({ deudaDesde: '2026-11' });
    const d = { contratos: [c, contrato({ id: 'c2', tenantId2: null })], pagos: [], cargos: { gastos: [], arreglos: [] } };
    expect(alquileresPorCargar('cor', d, HOY).map((x) => [x.contrato.id, x.cobro.periodo])).toEqual([['c1', '2026-11'], ['c1', '2026-12']]);
    const pagado = (p) => ({ id: 'c1_' + p, contractId: 'c1', periodo: p, moneda: 'ARS', importe: 100000, vencimiento: p + '-10', estado: 'Pagado', pagado: 100000, cobros: [{ monto: 100000, fecha: HOY, movimientoId: 'm', cuentaCorriente: 'cor' }] });
    const pagos = [pagado('2026-11'), pagado('2026-12')];
    expect(alquileresPorCargar('cor', { ...d, pagos }, HOY)).toEqual([]);
    expect(deudas([c], pagos, HOY, d.cargos)).toEqual([]);
    expect(familiarDelContrato([dueno, corriente], c)).toBe(corriente);
    expect(familiarDelContrato([{ ...corriente, activo: false }], c)).toBeNull();
  });
  test('se revierte de a 3 y no se restaura solo', () => {
    const cobros = Array.from({ length: 7 }, (_, i) => ({ monto: 1, movimientoId: 'm' + i, cuentaCorriente: 'cor' }));
    expect(tandasRevertir(cobros, { estado: 'Pendiente' }).map((t) => t.quitados.length)).toEqual([3, 3, 1]);
    expect(motivoSinRestaurar(cobros, [], cuentas)).toContain('cuenta corriente');
  });
});

describe('un alquiler que ya estaba en la planilla', () => {
  const importacion = (extra = {}, fila = {}) => ({ id: 'i1', personaId: 'cor', moneda: 'ARS', cambios: {}, filas: [{ fecha: null, mes: '2026-12', grupo: 'g1', concepto: 'Alquiler', tipo: 'gasto', monto: 90000, contractId: 'c1', periodo: '2026-12', ...fila }], ...extra });
  test('no suma la deuda de nuevo, aunque el importe sea otro, y se acomoda al deshacer en cualquier orden', () => {
    const antes = { ...mundo(), importaciones: [importacion()] };
    expect(saldo(antes)).toBe(90000);
    expect(importadoDelMes('cor', { contractId: 'c1', periodo: '2026-12', moneda: 'ARS' }, antes.importaciones)).toEqual({ monto: 90000 });
    const m = alquiler(antes, contrato(), 100000);
    cierra(m);
    expect(saldo(m)).toBe(90000);
    expect(renglonesDe('cor', m.renglones, m.importaciones).find((r) => r.tipo === 'alquiler').yaImportado).toBe(true);
    // se deshace la importación: vale el alquiler cargado
    const sin = { ...m, importaciones: [importacion({ anulado: { por: 'admin' } })] };
    expect(saldo(sin)).toBe(100000);
    // y al revés, se deshace el cobro: vale la planilla
    expect(saldo(anular(m, m.id))).toBe(90000);
    expect(saldo(anular(sin, m.id))).toBe(0);
  });
  test('en dos cobros tampoco suma ninguno', () => {
    const m = alquiler(alquiler({ ...mundo(), importaciones: [importacion()] }, contrato(), 40000), contrato(), 60000);
    expect(saldo(m)).toBe(90000);
  });
  test('informativo, de otro mes o de otra moneda sí suma', () => {
    for (const imp of [importacion({}, { tipo: 'informativo' }), importacion({}, { periodo: '2026-11' }), importacion({ moneda: 'USD' })]) {
      const base = { ...mundo(), importaciones: [imp] };
      expect(saldo(alquiler(base, contrato(), 100000)) - saldo(base)).toBe(100000);
    }
    // si el administrador pasa ese informativo a deuda, ya no se suma dos veces
    const pasada = importacion({ cambios: { 1: { fila: 0, a: 'gasto' } } }, { tipo: 'informativo' });
    expect(saldo(alquiler({ ...mundo(), importaciones: [pasada] }, contrato(), 100000))).toBe(90000);
  });
  test('lo importado no toca la caja', () => {
    const m = { ...mundo(), importaciones: [importacion()] };
    expect(m.movimientos).toEqual(inicial());
  });
});

describe('caja, resumen y copia', () => {
  test('honorarios retirables: no más que lo que queda en total, ni lo que nos deben', () => {
    const base = mundo();
    expect(honorariosRetirables(base.movimientos, C('banco'))).toBe(30000);
    // un dueño gasta de más en otras dos cuentas
    let m = cargar(base, dueno, { tipo: 'dueno', cuenta: 'caja', monto: 50000 });
    m = cargar(m, dueno, { tipo: 'dueno', cuenta: 'grande', monto: 60000 });
    expect(honorariosRetirables(m.movimientos, C('banco'))).toBe(0);
    // lo que nos debe la cuenta corriente lo puso la inmobiliaria; en otra moneda no cuenta
    m = cargar(base, corriente, { tipo: 'pagamos', cuenta: 'caja', monto: 75000 });
    expect(honorariosRetirables(m.movimientos, C('banco'))).toBe(15000);
    expect(honorariosRetirables(m.movimientos, C('dolares'))).toBe(30000);
    // con plata a favor no se retira de más
    m = cargar(base, corriente, { tipo: 'transferencia', cuenta: 'banco', monto: 5000 });
    expect(honorariosRetirables(m.movimientos, C('banco'))).toBe(30000);
  });
  test('el resumen del mes cierra y el Excel dice "Cuenta corriente"', () => {
    let m = cargar(mundo(), corriente, { tipo: 'pagamos', cuenta: 'banco' });
    m = alquiler(m, contrato(), 100000);
    // el alquiler a cuenta corriente no cuenta como plata que entró
    const { filas } = resumenCuentas(cuentas, m.movimientos, '2026-12');
    expect(filas.find((f) => f.cuentaId === 'banco')).toMatchObject({ entradas: 100000, salidas: 1000, final: 99000 });
    const texto = JSON.stringify(hojasResumen({ cuentas, movimientos: m.movimientos, personas, usuarios: {}, periodo: '2026-12', operaciones: {} }));
    expect(texto).toContain('Cuenta corriente – ');
    expect(texto).toContain('Cuentas de la familia');
  });
  test('la copia trae quién tiene cuenta, su saldo y sus renglones; sin nadie, no hay hojas nuevas', () => {
    const m = alquiler(mundo(), contrato(), 100000);
    const d = { personas, propiedades: [propiedad], contratos: [contrato()], pagos: [], cuentas, movimientos: m.movimientos };
    const hojas = hojasCopia({ ...d, familiares: [dueno, corriente], familiaRenglones: m.renglones, familiaImportaciones: [] });
    const hoja = (nombre) => hojas.find((h) => h.sheet === nombre)?.data;
    expect(hoja('Cuentas de la familia').find((f) => f[1] === 'Cuenta corriente')[3]).toBe(100000);
    expect(hoja('Renglones de la familia')[1]).toEqual(expect.arrayContaining([100000, '7', '2026-12']));
    expect(JSON.stringify(hojas)).toContain('Cuenta corriente – ');
    expect(hojasCopia(d).some((h) => h.sheet.includes('familia'))).toBe(false);
  });
});

describe('gastos fijos', () => {
  const fijos = conFijo([], { id: 'f1', concepto: 'Seguro', dia: 10, grupo: 'g1' }, '2026-12-01');
  const pendientes = (familiares, noVino = []) => todoParaPagar({ propiedades: [], contratos: [], gastos: [], noVino, boletasServicios: [], familiares }, HOY);
  test('avisa desde su día y lo resuelve el pago; anulado, vuelve a avisar', () => {
    const f = { ...corriente, fijos };
    const [x] = pendientes([f]);
    expect(x).toMatchObject({ personaId: 'cor', fijoId: 'f1', nombre: 'Seguro', periodo: '2026-12' });
    const { renglon } = armarCarga({ id: 'r', familiar: f, persona: P('cor'), tipo: 'pagamos', concepto: 'Seguro', monto: 10, cuenta: C('banco'), cuentas, fecha: HOY, usuario: EMP, fechaArranque: '2026-10-01', hoy: HOY, fijo: { fijoId: 'f1', periodoFijo: '2026-12' } });
    const marca = { id: idMarca('r'), ...marcaDelFijo(renglon) };
    expect(pendientes([f], [marca])).toEqual([]);
    expect(pendientes([f], [{ ...marca, anulado: { por: 'admin' } }]).length).toBe(1);
  });
  test('sacado o con la cuenta inactiva, no avisa', () => {
    expect(pendientes([{ ...corriente, fijos: sinFijo(fijos, 'f1') }])).toEqual([]);
    expect(pendientes([{ ...corriente, activo: false, fijos }])).toEqual([]);
  });
});
