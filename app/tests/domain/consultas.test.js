import { describe, expect, test } from 'vitest';
import { mesDelContrato, textoMesContrato, compararNumero, deudas, deudaDesde, mesesDeudaPosibles, selectorDeuda, contratosPorVencer, contratoVencido, diasParaVencer, addMonths, alquilerDelPeriodo, deshacerUltimoAumento, finPorDefecto, buscar, cobrosDelMes, contratoVigente, datosAumento, estadoCobro, estadoPropiedad, saldoCobro } from '../../src/domain/consultas.js';

const personas = [
  { id: 'p1', nombre: 'Carlos', apellido: 'Pérez', dni: '18.334.221', roles: ['Propietario'] },
  { id: 'p2', nombre: 'Sofía', apellido: 'Molina', dni: '36.774.221', roles: ['Inquilino'] },
];
const propiedades = [
  { id: 'pr1', tipo: 'Duplex', direccion: 'Sarmiento 340', localidad: 'Paso del Rey', ownerId: 'p1', estado: 'Disponible' },
  { id: 'pr2', tipo: 'Casa', direccion: 'Belgrano 1234', localidad: 'Moreno', ownerId: 'p1', estado: 'Disponible' },
];
const contratos = [
  { id: 'c1', numero: '0149', propertyId: 'pr1', ownerId: 'p1', tenantId: 'p2', estado: 'Activo', inicio: '2025-01-15', fin: '2027-01-14', alquilerActual: 560000, expensas: { aplica: true, monto: 20000 }, frecuencia: 3, proxAct: '2026-10-15', historial: [] },
  { id: 'c0', numero: '0100', propertyId: 'pr2', ownerId: 'p1', tenantId: 'p2', estado: 'Finalizado', inicio: '2023-01-01', fin: '2025-12-31', alquilerActual: 300000, frecuencia: 6, proxAct: '2025-07-01' },
];

describe('deshacer aumento', () => {
  test('vuelve al monto y la fecha anteriores y saca la línea del historial', () => {
    const c = { alquilerActual: 500000, proxAct: '2026-12-01', historial: [
      { fecha: '2026-06-01', anterior: 400000, nuevo: 450000 }, { fecha: '2026-09-01', anterior: 450000, nuevo: 500000 }] };
    expect(deshacerUltimoAumento(c)).toEqual({ alquilerActual: 450000, proxAct: '2026-09-01', historial: [c.historial[0]] });
    expect(deshacerUltimoAumento({ alquilerActual: 1, historial: [] })).toBe(null);
  });
});

describe('fechas', () => {
  test('fin de contrato por defecto: 2 años menos un día', () => {
    expect(finPorDefecto('2025-09-01')).toBe('2027-08-31');
    expect(finPorDefecto('2025-03-15')).toBe('2027-03-14');
    expect(finPorDefecto('2026-01-01')).toBe('2027-12-31');
  });
  test('sumar meses no desborda fin de mes', () => {
    expect(addMonths('2025-01-31', 1)).toBe('2025-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-10-15', 3)).toBe('2027-01-15');
  });
});

describe('propiedades y contratos', () => {
  test('el contrato vigente es el activo', () => {
    expect(contratoVigente(contratos, 'pr1').id).toBe('c1');
    expect(contratoVigente(contratos, 'pr2')).toBe(null);
  });
  test('el estado de la propiedad sale del contrato', () => {
    expect(estadoPropiedad(propiedades[0], contratos)).toBe('Alquilada');
    expect(estadoPropiedad(propiedades[1], contratos)).toBe('Disponible');
  });
});

describe('cobros del mes', () => {
  test('sin nada registrado, arma el cobro desde el contrato con sus expensas', () => {
    const [c] = cobrosDelMes(contratos, [], '2026-11');
    expect(c).toMatchObject({ contractId: 'c1', importe: 560000, expensas: 20000, estado: 'Pendiente', vencimiento: '2026-11-10', nuevo: true });
    expect(saldoCobro(c)).toBe(580000);
  });
  test('un contrato finalizado no genera cobro nuevo', () => {
    expect(cobrosDelMes(contratos, [], '2026-11')).toHaveLength(1);
  });
  test('usa el cobro registrado si existe', () => {
    const pagos = [{ id: 'c1_2026-11', contractId: 'c1', periodo: '2026-11', importe: 560000, estado: 'Parcial', pagado: 300000 }];
    const [c] = cobrosDelMes(contratos, pagos, '2026-11');
    expect(c.estado).toBe('Parcial');
    expect(saldoCobro(c)).toBe(260000);
  });
  test('pendiente pasado el vencimiento se muestra vencido', () => {
    expect(estadoCobro({ estado: 'Pendiente', vencimiento: '2026-11-10' }, '2026-11-12')).toBe('Vencido');
    expect(estadoCobro({ estado: 'Pendiente', vencimiento: '2026-11-10' }, '2026-11-05')).toBe('Pendiente');
    expect(estadoCobro({ estado: 'Pagado', vencimiento: '2026-11-10' }, '2026-11-12')).toBe('Pagado');
  });
});

describe('aumentos', () => {
  test('guarda el historial y corre la próxima fecha según la frecuencia', () => {
    const d = datosAumento(contratos[0], 600000, 'ICL 7,1%', '2026-11-07');
    expect(d.alquilerActual).toBe(600000);
    expect(d.proxAct).toBe('2027-01-15');
    expect(d.historial).toEqual([{ fecha: '2026-10-15', registrado: '2026-11-07', anterior: 560000, nuevo: 600000, indice: 'ICL 7,1%' }]);
  });
  test('cada mes cobra el alquiler vigente en ese mes', () => {
    const c = { alquilerActual: 600000, historial: [{ fecha: '2026-11-01', anterior: 560000, nuevo: 600000 }] };
    expect(alquilerDelPeriodo(c, '2026-10')).toBe(560000);
    expect(alquilerDelPeriodo(c, '2026-11')).toBe(600000);
    expect(alquilerDelPeriodo(c, '2026-12')).toBe(600000);
  });
});

describe('buscador global', () => {
  const datos = { personas, propiedades, contratos };
  test('por dirección y localidad juntas', () => {
    expect(buscar('sarmiento paso', datos).propiedades.map((p) => p.id)).toEqual(['pr1']);
  });
  test('por inquilino actual y por N° de contrato', () => {
    expect(buscar('molina', datos).propiedades.map((p) => p.id)).toEqual(['pr1']);
    expect(buscar('0149', datos).propiedades.map((p) => p.id)).toEqual(['pr1']);
  });
  test('personas por apellido o DNI', () => {
    expect(buscar('pérez', datos).personas.map((p) => p.id)).toEqual(['p1']);
    expect(buscar('36.774', datos).personas.map((p) => p.id)).toEqual(['p2']);
  });
});

describe('contratos vencidos y por vencer', () => {
  const hoy = '2026-11-11';
  const contratos = [
    { id: 'v', estado: 'Activo', inicio: '2024-10-01', fin: '2026-09-30', alquilerActual: 100, historial: [] },
    { id: 'p', estado: 'Activo', inicio: '2025-01-01', fin: '2026-12-31', alquilerActual: 200, historial: [] },
    { id: 'l', estado: 'Activo', inicio: '2026-01-01', fin: '2027-12-31', alquilerActual: 300, historial: [] },
    { id: 'f', estado: 'Finalizado', inicio: '2023-01-01', fin: '2024-12-31', alquilerActual: 50, historial: [] },
  ];
  test('lista los vencidos y los que vencen en 60 días, el más urgente primero', () => {
    expect(contratosPorVencer(contratos, hoy).map((c) => c.id)).toEqual(['v', 'p']);
    expect(contratoVencido(contratos[0], hoy)).toBe(true);
    expect(contratoVencido(contratos[1], hoy)).toBe(false);
    expect(diasParaVencer(contratos[1], hoy)).toBe(50);
  });
  test('un contrato vencido sin finalizar se sigue cobrando, marcado', () => {
    const cobros = cobrosDelMes(contratos, [], '2026-11', hoy);
    expect(cobros.map((p) => p.contractId).sort()).toEqual(['l', 'p', 'v']);
    expect(cobros.find((p) => p.contractId === 'v').contratoVencido).toBe(true);
    expect(cobros.find((p) => p.contractId === 'p').contratoVencido).toBeUndefined();
  });
  test('no inventa cobros en meses futuros: ni del vencido ni del que todavía no venció', () => {
    expect(cobrosDelMes(contratos, [], '2026-12', hoy).map((p) => p.contractId).sort()).toEqual(['l', 'p']);
    expect(cobrosDelMes(contratos, [], '2027-01', hoy).map((p) => p.contractId)).toEqual(['l']);
  });
  test('los meses entre el vencimiento y hoy también se pueden cobrar', () => {
    expect(cobrosDelMes(contratos, [], '2026-10', hoy).some((p) => p.contractId === 'v' && p.contratoVencido)).toBe(true);
  });
});

describe('deudores', () => {
  const hoy = '2026-11-11';
  const base = { estado: 'Activo', inicio: '2025-03-01', fin: '2027-02-28', alquilerActual: 100000, diaVencimiento: 10, historial: [] };
  test('por defecto controla desde el mes en que se cargó el contrato (no inventa deuda vieja)', () => {
    const cargadoEnNov = { ...base, id: 'a', creadoEn: { toDate: () => new Date(2026, 10, 9) } };
    expect(deudaDesde(cargadoEnNov, hoy)).toBe('2026-11');
    expect(deudaDesde({ ...base, id: 'b', inicio: '2026-12-01' }, hoy)).toBe('2026-12');
    expect(deudaDesde({ ...base, deudaDesde: '2026-09' }, hoy)).toBe('2026-09');
  });
  test('meses anteriores impagos + el mes actual si ya venció', () => {
    const c = { ...base, id: 'a', deudaDesde: '2026-09' };
    const pagos = [{ id: 'a_2026-10', contractId: 'a', periodo: '2026-10', estado: 'Pagado', importe: 100000, pagado: 100000 }];
    const [x] = deudas([c], pagos, hoy);
    expect(x.items.map((i) => i.periodo)).toEqual(['2026-09', '2026-11']);
    expect(x.saldo).toBe(200000);
  });
  test('el mes actual no cuenta antes del día de vencimiento', () => {
    expect(deudas([{ ...base, id: 'a', deudaDesde: '2026-11' }], [], '2026-11-08')).toEqual([]);
  });
  test('pago parcial: debe solo el saldo', () => {
    const c = { ...base, id: 'a', deudaDesde: '2026-10' };
    const pagos = [{ id: 'a_2026-10', contractId: 'a', periodo: '2026-10', estado: 'Parcial', importe: 100000, pagado: 40000 }];
    const [x] = deudas([c], pagos, '2026-11-05');
    expect(x.items).toEqual([{ id: 'a_2026-10', periodo: '2026-10', total: 100000, pagado: 40000, saldo: 60000, parcial: true }]);
  });
  test('usa el alquiler que regía en cada mes (antes del aumento)', () => {
    const c = { ...base, id: 'a', deudaDesde: '2026-10', alquilerActual: 120000, historial: [{ fecha: '2026-11-01', anterior: 100000, nuevo: 120000 }] };
    expect(deudas([c], [], hoy)[0].items.map((i) => i.saldo)).toEqual([100000, 120000]);
  });
  test('contrato vencido sin renovar sigue generando deuda; el finalizado solo lo que quedó a medio pagar', () => {
    const vencido = { ...base, id: 'v', fin: '2026-09-30', deudaDesde: '2026-09' };
    expect(deudas([vencido], [], hoy)[0].items.map((i) => i.periodo)).toEqual(['2026-09', '2026-10', '2026-11']);
    const fin = { ...base, id: 'f', estado: 'Finalizado', deudaDesde: '2026-09' };
    expect(deudas([fin], [], hoy)).toEqual([]);
    expect(deudas([fin], [{ id: 'f_2026-09', contractId: 'f', periodo: '2026-09', estado: 'Parcial', importe: 100000, pagado: 10000 }], hoy)[0].saldo).toBe(90000);
  });
  test('ordena primero al que debe más meses', () => {
    const r = deudas([{ ...base, id: 'uno', deudaDesde: '2026-10' }, { ...base, id: 'tres', deudaDesde: '2026-08' }], [], '2026-11-05');
    expect(r.map((x) => x.contrato.id)).toEqual(['tres', 'uno']);
  });
  test('la deuda nunca empieza antes del mes de inicio aunque el contrato tenga guardado un mes anterior', () => {
    const c = { ...base, id: 'a', inicio: '2026-10-15', deudaDesde: '2026-06' };
    expect(deudaDesde(c, hoy)).toBe('2026-10');
    expect(deudas([c], [], hoy)[0].items.map((i) => i.periodo)).toEqual(['2026-10', '2026-11']);
  });
  test('mesesDeudaPosibles nunca ofrece meses anteriores al inicio del contrato', () => {
    expect(mesesDeudaPosibles('2026-10-15', '2026-10', '2026-12-16')).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(mesesDeudaPosibles('2026-10-15', '2026-06', '2026-12-16')).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(mesesDeudaPosibles('2027-02-01', '2027-02', '2026-12-16')).toEqual(['2027-02']);
    const viejo = mesesDeudaPosibles('2024-01-01', '2025-05', '2026-12-16');
    expect(viejo).toHaveLength(14);
    expect(viejo.at(-1)).toBe('2025-05');
  });
  test('selectorDeuda: inicio adelantado y corregido, mes futuro y corregido, y elección manual con cambio de inicio', () => {
    // inicio adelantado y corregido (ejemplo 2026-06 -> 2026-12 -> 2026-06)
    const preferida = '2026-06';
    expect(selectorDeuda('2026-06-01', preferida, '2026-12-16').valor).toBe('2026-06');
    expect(selectorDeuda('2026-12-01', preferida, '2026-12-16')).toEqual({ opciones: ['2026-12'], valor: '2026-12' });
    expect(selectorDeuda('2026-06-01', preferida, '2026-12-16').valor).toBe('2026-06');
    // inicio en un mes futuro y corregido
    expect(selectorDeuda('2027-03-01', preferida, '2026-12-16')).toEqual({ opciones: ['2027-03'], valor: '2027-03' });
    expect(selectorDeuda('2026-06-01', preferida, '2026-12-16').valor).toBe('2026-06');
    // elección manual y después cambio de inicio (se acota al inicio nuevo y vuelve a la elegida si vuelve a ser válida)
    const manual = '2026-09';
    expect(selectorDeuda('2026-11-01', manual, '2026-12-16')).toEqual({ opciones: ['2026-12', '2026-11'], valor: '2026-11' });
    expect(selectorDeuda('2026-08-01', manual, '2026-12-16').valor).toBe('2026-09');
  });
});

describe('el estado sale de los montos, no del guardado', () => {
  const c = { id: 'a', estado: 'Activo', inicio: '2026-01-01', fin: '2027-12-31', alquilerActual: 100000, historial: [], deudaDesde: '2026-10', diaVencimiento: 10 };
  const guardado = (estado, montos, extra = {}) => ({ id: 'a_2026-10', contractId: 'a', periodo: '2026-10', importe: 100000, moneda: 'ARS', estado, pagado: montos.reduce((s, x) => s + x, 0), cobros: montos.map((monto) => ({ monto })), ...extra });
  const delMes = (p) => cobrosDelMes([c], [p], '2026-10', '2026-11-11')[0];

  test('marcado pagado sin cobros: está pendiente y se debe entero', () => {
    const falso = guardado('Pagado', [], { pagado: 100000 });
    expect([delMes(falso).estado, delMes(falso).pagado]).toEqual(['Pendiente', 0]);
    expect(deudas([c], [falso], '2026-11-05')[0].items[0]).toMatchObject({ periodo: '2026-10', saldo: 100000 });
  });
  test('lo pagado es la suma de los cobros, diga lo que diga el documento', () => {
    expect([delMes(guardado('Pendiente', [60000, 40000])).estado, delMes(guardado('Pagado', [30000])).estado]).toEqual(['Pagado', 'Parcial']);
    expect(delMes(guardado('Pagado', [30000], { pagado: 100000 })).pagado).toBe(30000);
    expect(delMes(guardado('Parcial', [0.1, 0.2], { importe: 0.3 })).estado).toBe('Pagado');
  });
  test('contrato finalizado: lo que quedó a medio pagar se ve por los montos', () => {
    const fin = { ...c, estado: 'Finalizado' };
    expect(deudas([fin], [guardado('Pagado', [10000])], '2026-11-05')[0].saldo).toBe(90000);
    expect(deudas([fin], [guardado('Parcial', [100000])], '2026-11-05')).toEqual([]);
    expect(deudas([fin], [guardado('Parcial', [], { pagado: 5000 })], '2026-11-05')).toEqual([]);
  });
});

describe('expensas y servicios fijos del contrato', () => {
  test('el cobro del mes arranca con las expensas y los servicios que tiene el contrato', () => {
    const c = { id: 'a', estado: 'Activo', inicio: '2026-01-01', fin: '2027-12-31', alquilerActual: 100, historial: [], expensas: { aplica: true, monto: 30 }, serviciosMes: 20 };
    const [p] = cobrosDelMes([c], [], '2026-12', '2026-11-11');
    expect([p.importe, p.expensas, p.servicios]).toEqual([100, 30, 20]);
  });
  test('un cobro ya guardado no cambia aunque cambie el contrato', () => {
    const c = { id: 'a', estado: 'Activo', inicio: '2026-01-01', fin: '2027-12-31', alquilerActual: 100, historial: [], serviciosMes: 20 };
    const [p] = cobrosDelMes([c], [{ id: 'a_2026-11', contractId: 'a', periodo: '2026-11', estado: 'Pagado', pagado: 105, importe: 100, servicios: 5, moneda: 'ARS' }], '2026-11', '2026-11-11');
    expect(p.servicios).toBe(5);
  });
});

describe('mes del contrato', () => {
  const c = { inicio: '2025-08-01', fin: '2027-07-31' };
  test('el mes de inicio es el 1 y el contrato de 2 años tiene 24', () => {
    expect(mesDelContrato(c, '2025-08')).toEqual({ mes: 1, total: 24 });
    expect(mesDelContrato(c, '2026-11')).toEqual({ mes: 16, total: 24 });
    expect(mesDelContrato(c, '2027-07')).toEqual({ mes: 24, total: 24 });
    expect(textoMesContrato(mesDelContrato(c, '2026-11'))).toBe('mes 16 de 24');
  });
  test('contrato que empieza a mitad de mes', () => {
    expect(mesDelContrato({ inicio: '2025-08-15', fin: '2027-08-14' }, '2025-08')).toEqual({ mes: 1, total: 24 });
    expect(mesDelContrato({ inicio: '2026-03-01', fin: '2028-02-28' }, '2026-03').total).toBe(24);
  });
  test('vencido y sin renovar: sigue contando (mes 26 de 24)', () => {
    expect(textoMesContrato(mesDelContrato(c, '2027-09'))).toBe('mes 26 de 24');
  });
  test('antes de empezar no muestra nada', () => {
    expect(textoMesContrato(mesDelContrato(c, '2025-07'))).toBe('');
  });
});

describe('orden por N° de carpeta', () => {
  test('2 va antes que 10 y que 100', () => {
    expect(['100', '10', '2', '0154', '76'].sort(compararNumero)).toEqual(['2', '10', '76', '100', '0154']);
  });
});
