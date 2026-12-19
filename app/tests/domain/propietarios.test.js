import { describe, expect, test } from 'vitest';
import { armarRetiroHonorarios, armarTransferencia, porTitular } from '../../src/domain/caja.js';
import { inconsistencias, ordenarPropietarios, propietarios, saldoPorCuentas, saldoPropietario } from '../../src/domain/propietarios.js';
import { clasificarLiquidados, liquidadosDelMes } from '../../src/domain/propietarios-pestanas.js';

const admin = { uid: 'a', rol: 'admin', activo: true };
const empleado = { uid: 'e', rol: 'empleado', activo: true };
const cta = (id, nombre, extra = {}) => ({ id, nombre, tipo: 'banco', efectivo: false, moneda: 'ARS', soloAdmin: false, activa: true, ...extra });
const cuentas = [
  cta('banco', 'Banco 1', { orden: 1 }), cta('chica', 'Caja chica', { efectivo: true, tipo: 'efectivo', orden: 2 }), cta('billetera', 'Billetera', { tipo: 'billetera', orden: 3 }),
  cta('grande', 'Caja grande', { efectivo: true, tipo: 'efectivo', soloAdmin: true, orden: 4 }), cta('usd', 'Dólares', { moneda: 'USD', orden: 5 }),
];
let n = 0;
const mov = (cuentaId, tipo, reparto, origen, extra = {}) => ({
  id: 'm' + ++n, cuentaId, moneda: cuentaId === 'usd' ? 'USD' : 'ARS', tipo, monto: reparto.reduce((s, [, m]) => s + m, 0), fecha: '2026-12-02',
  reparto: reparto.map(([titular, monto]) => ({ titular, monto })), origen: { tipo: origen, id: 'x' }, soloAdmin: cuentaId === 'grande', ...extra,
});
// el ejemplo del diseño (sección 4)
const ejemploAna = () => [
  mov('banco', 'ingreso', [['prop:ana', 513000], ['honorarios', 27000]], 'cobro'),
  mov('chica', 'ingreso', [['prop:ana', 285000], ['honorarios', 15000]], 'cobro'),
  mov('billetera', 'egreso', [['prop:ana', 12000]], 'gasto'),
  mov('banco', 'egreso', [['prop:ana', 30000]], 'arreglo'),
];

describe('saldo del propietario', () => {
  test('el ejemplo de Ana: 756.000', () => {
    expect(saldoPropietario('ana', ejemploAna())).toEqual({ ARS: 756000, USD: 0 });
  });
  test('los dólares van aparte y lo anulado no cuenta', () => {
    const movs = [...ejemploAna(), mov('usd', 'ingreso', [['prop:ana', 100.5]], 'cobro'), mov('banco', 'ingreso', [['prop:ana', 999]], 'cobro', { anulado: { motivo: 'x' } })];
    expect(saldoPropietario('ana', movs)).toEqual({ ARS: 756000, USD: 100.5 });
    expect(saldoPropietario('beto', movs)).toEqual({ ARS: 0, USD: 0 });
  });
  test('resta lo pagado en sus liquidaciones no anuladas', () => {
    const liq = (ownerId, estado, monto, moneda = 'ARS') => ({ ownerId, estado, pagos: [{ moneda, monto }] });
    const liquidaciones = [liq('ana', 'Pagada parcial', 56000), liq('ana', 'Anulada', 1), { ...liq('ana', 'Emitida', 1), anulada: { motivo: 'x' } }, liq('beto', 'Pagada', 5)];
    expect(saldoPropietario('ana', ejemploAna(), liquidaciones)).toEqual({ ARS: 700000, USD: 0 });
  });

  // PRUEBA OBLIGATORIA (Etapa 7): el saldo es igual a la suma de lo del propietario en todas las cuentas.
  const todo = () => {
    const movs = ejemploAna();
    const pasar = (origen, destino, modo, extra = {}) => movs.push(...armarTransferencia({
      origen: cuentas.find((c) => c.id === origen), destino: cuentas.find((c) => c.id === destino), modo, movimientos: movs, usuario: admin, fecha: '2026-12-03', transferenciaId: 't' + movs.length, ...extra,
    }).movimientos.map((m) => ({ ...m, id: 'm' + ++n })));
    pasar('banco', 'grande', 'titular', { titular: 'prop:ana' });
    pasar('chica', 'grande', 'monto', { titular: 'prop:ana', monto: 1000.25 });
    movs.push({ ...armarRetiroHonorarios({ cuenta: cuentas[0], monto: 7000, movimientos: movs, usuario: admin, fecha: '2026-12-03', id: 'r' }), id: 'retiro' });
    movs.push(mov('banco', 'ingreso', [['prop:ana', 50]], 'cobro', { anulado: { motivo: 'x' } }));
    // un pago de liquidación desde la caja grande: movimiento y pago guardado
    movs.push(mov('grande', 'egreso', [['prop:ana', 100000]], 'liquidacion'));
    return { movs, liquidaciones: [{ ownerId: 'ana', estado: 'Pagada parcial', pagos: [{ moneda: 'ARS', monto: 100000, cuentaId: 'grande' }] }] };
  };
  const sumaCuentas = (movs) => cuentas.reduce((s, c) => s + Math.round((porTitular(movs, c.id).find((f) => f.titular === 'prop:ana')?.monto || 0) * 100), 0) / 100;

  test('para el administrador es la suma de lo que tiene en todas las cuentas', () => {
    const { movs, liquidaciones } = todo();
    const saldo = saldoPropietario('ana', movs, liquidaciones);
    expect(saldo).toEqual({ ARS: 656000, USD: 0 });
    expect(sumaCuentas(movs)).toBe(saldo.ARS);
    const filas = saldoPorCuentas('ana', movs, cuentas, admin, saldo);
    expect(filas.map((f) => [f.nombre, f.monto])).toEqual([['Caja chica', 283999.75], ['Billetera', -12000], ['Caja grande', 384000.25]]);
    expect(filas.reduce((s, f) => s + f.monto, 0)).toBe(656000);
  });
  test('el empleado, sin los movimientos de la caja grande, llega al mismo saldo y ve la diferencia en "Otras cuentas"', () => {
    const { movs, liquidaciones } = todo();
    const visibles = movs.filter((m) => !m.soloAdmin);
    const saldo = saldoPropietario('ana', visibles, liquidaciones);
    expect(saldo).toEqual({ ARS: 656000, USD: 0 });
    const filas = saldoPorCuentas('ana', visibles, cuentas.filter((c) => !c.soloAdmin), empleado, saldo);
    expect(filas.map((f) => f.nombre)).toEqual(['Caja chica', 'Billetera', 'Otras cuentas']);
    expect(filas.at(-1)).toMatchObject({ monto: 384000.25, moneda: 'ARS' });
    // aunque le llegara la cuenta reservada, no se la nombra
    expect(saldoPorCuentas('ana', movs, cuentas, empleado, saldo).map((f) => f.nombre)).not.toContain('Caja grande');
  });
});

const contrato = (id, propertyId, ownerId, estado = 'Activo') => ({ id, numero: id, propertyId, ownerId, estado });
const personas = [
  { id: 'ana', nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] }, { id: 'beto', nombre: 'Beto', apellido: 'Ábaco', roles: ['Contacto'] },
  { id: 'carla', nombre: 'Carla', apellido: 'Zeta', roles: [] }, { id: 'dora', nombre: 'Dora', apellido: 'Movida', roles: [] },
  { id: 'juan', nombre: 'Juan', apellido: 'Prueba', roles: ['Inquilino'] },
];
const propiedades = [{ id: 'p1', ownerId: 'ana', direccion: 'Uno' }, { id: 'p2', ownerId: 'ana', direccion: 'Dos' }, { id: 'p3', ownerId: 'beto', direccion: 'Tres' }, { id: 'p4', direccion: 'Cuatro' }];
const contratos = [contrato('c1', 'p1', 'ana'), contrato('c2', 'p3', 'carla'), contrato('c3', 'p2', 'beto', 'Finalizado')];

describe('lista de propietarios', () => {
  const movs = [mov('banco', 'ingreso', [['prop:dora', 10]], 'cobro'), mov('banco', 'ingreso', [['sinAsignar', 99]], 'cobro')];
  const lista = propietarios(personas, propiedades, contratos, movs, []);
  test('los que tienen el rol o una propiedad, y además quien cobra un contrato o tiene saldo', () => {
    expect(lista.map((x) => x.persona.id).sort()).toEqual(['ana', 'beto', 'carla', 'dora']);
  });
  test('propiedades alquiladas y vacías, y saldo', () => {
    expect(lista.find((x) => x.persona.id === 'ana')).toMatchObject({ total: 2, alquiladas: 1, vacias: 1, saldo: { ARS: 0, USD: 0 } });
    expect(lista.find((x) => x.persona.id === 'dora')).toMatchObject({ total: 0, saldo: { ARS: 10, USD: 0 } });
  });
  test('se ordena por nombre, saldo o cantidad de propiedades', () => {
    const ids = (o) => ordenarPropietarios(lista, o).map((x) => x.persona.id);
    expect(ids('nombre')).toEqual(['beto', 'ana', 'dora', 'carla']);
    expect(ids('saldo')[0]).toBe('dora');
    expect(ids('propiedades').slice(0, 2)).toEqual(['ana', 'beto']);
  });
});

describe('contrato y propiedad con distinto propietario', () => {
  test('se avisa en las dos fichas, solo con contratos activos', () => {
    expect(inconsistencias('carla', contratos, propiedades).map((x) => x.contrato.id)).toEqual(['c2']);
    expect(inconsistencias('beto', contratos, propiedades).map((x) => x.contrato.id)).toEqual(['c2']);
    expect(inconsistencias('ana', contratos, propiedades)).toEqual([]);
    expect(inconsistencias('beto', contratos, propiedades)[0].propiedad.id).toBe('p3');
  });
  test('un contrato sin propietario en una propiedad con dueño también', () => {
    expect(inconsistencias('ana', [contrato('c4', 'p1', null)], propiedades)).toHaveLength(1);
  });
});

describe('pestañas de liquidados: emitida sin pagar, pagados con faltantes y pagado', () => {
  const contrato = (i) => ({ id: 'c' + i, ownerId: 'ana', tenantId: 't', propertyId: 'p' + i, estado: 'Activo', moneda: 'ARS', alquilerActual: 1000, inicio: '2026-01-01', fin: '2027-12-31', diaVencimiento: 10, deudaDesde: '2027-01' });
  const movimiento = (i, tipo = 'cobro') => ({ id: 'mv' + i, contractId: 'c' + i, propertyId: 'p' + i, periodo: '2026-12', fecha: '2026-12-02', moneda: 'ARS', reparto: [{ titular: 'prop:ana', monto: 1000 }], origen: { tipo } });
  const liq = (extra = {}) => ({ id: '1', numero: 1, ownerId: 'ana', fecha: '2026-12-05', estado: 'Pagada', movimientos: ['mv1'], pagos: [{ moneda: 'ARS', monto: 1000 }], totales: { ARS: { neto: 1000 }, USD: { neto: 0 } }, ...extra });
  const sinPagos = { estado: 'Emitida', pagos: [] };
  const datos = (l, { contratos = 1, movimientos = [movimiento(1)], ...extra } = {}) => ({
    movimientos, liquidaciones: [l], pagos: [], cargos: { gastos: [], arreglos: [] }, adelantos: [], personas: [], propiedades: [],
    contratos: Array.from({ length: contratos }, (_, i) => contrato(i + 1)),
    listo: true, pagosListos: true, cargosListos: true, adelantosListos: true, movimientosDe: 'caja', ...extra,
  });
  const clasificar = (l, opciones, liquidaciones) => {
    const d = datos(l, opciones);
    if (liquidaciones) d.liquidaciones = liquidaciones;
    return clasificarLiquidados(liquidadosDelMes('2026-12', d.liquidaciones), d, { hoy: '2026-12-15', listaDeudas: [] })[0];
  };
  const cinco = { contratos: 5, movimientos: [1, 2, 3].map((i) => movimiento(i)) };
  const tresMovimientos = { movimientos: ['mv1', 'mv2', 'mv3'] };

  test('sin pagos: Emitida sin pagar', () => {
    expect(clasificar(liq(sinPagos)).grupo).toBe('emitidas');
  });
  test('pagada parcial: Emitida sin pagar, aunque le falten alquileres', () => {
    expect(clasificar(liq({ ...tresMovimientos, estado: 'Pagada parcial', pagos: [{ moneda: 'ARS', monto: 400 }] }), cinco).grupo).toBe('emitidas');
  });
  test('3 de 5 y pagada: Pagados con faltantes', () => {
    const f = clasificar(liq(tresMovimientos), cinco);
    expect([f.grupo, f.resumen.pagados, f.resumen.total]).toEqual(['faltantes', 3, 5]);
  });
  test('pagada con todos sus alquileres: Pagado', () => {
    expect(clasificar(liq()).grupo).toBe('pagados');
  });
  test('sin importe a pagar: Pagado', () => {
    const l = liq({ ...sinPagos, totales: { ARS: { neto: 400, aPagar: 0, redondeo: -400 }, USD: { neto: 0 } } });
    expect(clasificar(l, { contratos: 2 }).grupo).toBe('pagados');
  });
  test('un alquiler adelantado cuenta como incluido', () => {
    const f = clasificar(liq({ movimientos: ['mv1', 'mv2'] }), { contratos: 2, movimientos: [movimiento(1), movimiento(2, 'adelanto')] });
    expect([f.grupo, f.resumen.pagados]).toEqual(['pagados', 2]);
  });
  test('resumen cargando o con error: no se clasifica; lo que falta pagar sí', () => {
    for (const extra of [{ adelantosListos: false }, { errorCargos: true }, { movimientos: [] }]) {
      expect(clasificar(liq(), extra).grupo).toBeNull();
      expect(clasificar(liq(sinPagos), extra).grupo).toBe('emitidas');
    }
  });
  test('incluida en una posterior: se mira si esa todavía se debe', () => {
    const vieja = liq(sinPagos);
    const despues = (extra) => liq({ id: '2', numero: 2, fecha: '2027-01-05', movimientos: [], ...extra });
    expect(clasificar(vieja, {}, [vieja, despues(sinPagos)]).grupo).toBe('emitidas');
    expect(clasificar(vieja, {}, [vieja, despues()]).grupo).toBe('pagados');
  });
  test('cada liquidado cae en una sola: las tres suman Liquidados', () => {
    const liquidaciones = [
      liq(), liq({ id: '2', numero: 2, ownerId: 'beto', ...sinPagos }), liq({ id: '3', numero: 3, ownerId: 'caro', movimientos: [] }),
    ];
    const d = datos(liquidaciones[0]);
    d.liquidaciones = liquidaciones;
    d.contratos.push({ ...contrato(9), ownerId: 'caro' });
    const filas = clasificarLiquidados(liquidadosDelMes('2026-12', liquidaciones), d, { hoy: '2026-12-15', listaDeudas: [] });
    const del = (g) => filas.filter((f) => f.grupo === g).map((f) => f.ownerId);
    expect([del('emitidas'), del('faltantes'), del('pagados')]).toEqual([['beto'], ['caro'], ['ana']]);
    expect(del('emitidas').length + del('faltantes').length + del('pagados').length).toBe(filas.length);
  });
});
