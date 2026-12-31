// Cierre del día: qué dice el resumen, qué carpetas hay que volver a imprimir y qué dice cada hoja.
import { describe, expect, test } from 'vitest';
import { carpetasPendientes, datosHoja, faltaLaFinal, hastaDe, pisoDeLectura, textoDelTicket, ultimoMomento } from '../../src/domain/hoja-carpeta.js';
import { efectivo, porCarpeta, totalesDelDia } from '../../src/domain/resumen-dia.js';
import { repartir } from '../../src/domain/paginas.js';
import { unirDeshechos } from '../../src/domain/tickets.js';

const en = (texto) => { const d = new Date(texto); return { toMillis: () => d.getTime(), toDate: () => d }; };
let n = 0;
const t = (extra = {}) => ({ id: `T-${++n}`, accion: 'cobro', trabajo: 'cobros', nombre: 'Laura', hizo: 'Cobró alquiler', en: en('2026-12-15T10:00:00-03:00'), soloAdmin: false, contratos: ['c1'], docs: [], anulaDocs: [], plata: [], sobre: [], cambios: [], detalle: '', ...extra });
const plata = (monto, sentido = 'entro', extra = {}) => ({ cuentaId: 'chica', cuenta: 'Caja chica', moneda: 'ARS', sentido, monto, ...extra });
const contratos = ['c1', 'c2', 'c10'].map((id) => ({ id, numero: id.slice(1), propertyId: 'p1', ownerId: 'o1', tenantId: 'i1', estado: 'Activo', moneda: 'ARS', alquilerActual: 400000, inicio: '2026-10-01', fin: '2028-09-30', proxAct: '2027-01-01', frecuencia: 3, tipoAumento: 'ICL', deudaDesde: '2026-10', diaVencimiento: 10, deposito: 400000 }));

describe('lo que entró y salió', () => {
  test('un cobro deshecho el mismo día no entró; el de otro día queda en menos', () => {
    expect(totalesDelDia([t({ plata: [plata(400000)] }), t({ deshace: true, plata: [plata(400000)] }), t({ plata: [plata(0.1)] }), t({ plata: [plata(0.2)] })])).toEqual([{ cuentaId: 'chica', cuenta: 'Caja chica', moneda: 'ARS', entro: 0.3, salio: 0, diferencia: 0.3 }]);
    expect(totalesDelDia([t({ deshace: true, plata: [plata(500)] })])[0]).toMatchObject({ entro: -500, diferencia: -500 });
  });
  test('una transferencia va en las dos cuentas; un saldo inicial y una cuenta corriente, en ninguna', () => {
    const r = totalesDelDia([t({ plata: [plata(100, 'salio'), plata(100, 'entro', { cuentaId: 'b', cuenta: 'Banco' })] }), t({ accion: 'saldo', plata: [plata(9)] }), t({ plata: [plata(7, 'salio', { sinCaja: true })] })]);
    expect(r.map((x) => [x.cuenta, x.entro, x.salio])).toEqual([['Banco', 100, 0], ['Caja chica', 0, 100]]);
  });
  test('el efectivo junta la caja chica y la grande, y no mezcla dólares ni bancos', () => {
    const cuentas = [{ id: 'chica', nombre: 'Caja chica', efectivo: true, moneda: 'ARS', orden: 1 }, { id: 'grande', nombre: 'Caja grande', efectivo: true, moneda: 'ARS', orden: 2, soloAdmin: true }, { id: 'usd', nombre: 'Caja dólares', efectivo: true, moneda: 'USD' }, { id: 'b', nombre: 'Banco', efectivo: false, moneda: 'ARS' }];
    const mov = (cuentaId, tipo, monto, extra) => ({ cuentaId, tipo, monto, ...extra });
    const r = efectivo(cuentas, [mov('chica', 'ingreso', 1000), mov('grande', 'ingreso', 5000), mov('grande', 'egreso', 500), mov('chica', 'ingreso', 77, { anulado: {} }), mov('usd', 'ingreso', 10), mov('b', 'ingreso', 9999)]);
    expect(r.map((x) => [x.moneda, x.total])).toEqual([['ARS', 5500], ['USD', 10]]);
  });
});

test('los tickets del día van por N° de carpeta, por hora, y lo que no es de una carpeta al final', () => {
  const g = porCarpeta([t({ contratos: [] }), t({ contratos: ['c10'] }), t({ contratos: ['c1', 'c2'] }), t({ contratos: ['c2'], id: 'tarde', en: en('2026-12-15T18:00:00-03:00') }), t({ contratos: ['c2'], id: 'temprano' }),
    t({ contratos: ['borrado'], sobre: [{ que: 'Contrato', nombre: 'N° 5' }, { que: 'Propiedad', nombre: 'Calle Falsa 1' }] })], contratos);
  expect(g.map((x) => x.titulo)).toEqual(['Carpeta N° 2', 'Carpeta N° 5 · Calle Falsa 1', 'Carpeta N° 10', 'De varias carpetas a la vez', 'Sin carpeta']);
  expect(g[0].tickets.map((x) => x.id)).toEqual(['temprano', 'tarde']);
});

describe('qué carpetas hay que imprimir (ejemplo E)', () => {
  const ayer = ['c10', 'c2', 'c1'].map((c, i) => t({ contratos: [c], en: en(`2026-12-15T1${i}:00:00-03:00`) }));
  const hoy = t({ contratos: ['c2'], en: en('2026-12-16T09:00:00-03:00') });
  test('tres con cambios, en orden; al otro día, solo la que cambió', () => {
    expect(carpetasPendientes(ayer, new Map(), contratos).map((x) => x.contrato.id)).toEqual(['c1', 'c2', 'c10']);
    const marcas = new Map(ayer.map((x) => [x.contratos[0], { hasta: x.en, en: x.en }]));
    expect(carpetasPendientes([...ayer, hoy], marcas, contratos).map((x) => [x.contrato.id, x.tickets.length])).toEqual([['c2', 1]]);
  });
  test('si no se imprimió, sigue pendiente; un recibo o un WhatsApp no obligan; lo del administrador sí', () => {
    const marcas = new Map([['c1', { hasta: ayer[2].en }]]);
    expect(carpetasPendientes([...ayer, hoy], marcas, contratos).map((x) => [x.contrato.id, x.tickets.length])).toEqual([['c2', 2], ['c10', 1]]);
    expect(carpetasPendientes([t({ trabajo: 'recibos' })], new Map(), contratos)).toEqual([]);
    expect(carpetasPendientes([t({ soloAdmin: true })], new Map(), contratos)).toHaveLength(1);
  });
  test('una hoja impresa sin ningún ticket: lo que viene después cuenta', () => {
    expect(carpetasPendientes([hoy], new Map([['c2', { hasta: null, en: ayer[0].en }]]), contratos)).toHaveLength(1);
  });
  test('desde dónde leer la próxima vez: lo más viejo sin imprimir, o lo último leído', () => {
    const todos = [...ayer, hoy];
    expect(pisoDeLectura(todos, carpetasPendientes(todos, new Map([['c10', { hasta: ayer[0].en }]]), contratos))).toBe(ayer[1].en);
    expect(pisoDeLectura(todos, [])).toBe(hoy.en);
    expect(pisoDeLectura([], [])).toBe(null);
    expect(ultimoMomento(todos)).toBe(hoy.en);
  });
  test('la marca nunca vuelve atrás', () => {
    const [viejo, medio, nuevo] = ['2026-12-20', '2026-12-30', '2027-01-02'].map((d) => en(`${d}T10:00:00-03:00`));
    // el administrador imprime en enero por uno reservado de diciembre, y no hay tickets de este año
    expect(hastaDe([], [t({ en: medio, soloAdmin: true })], { hasta: viejo })).toBe(medio);
    // la empleada imprime después que el administrador y no ve su último ticket
    expect(hastaDe([t({ en: viejo })], null, { hasta: medio })).toBe(medio);
    expect(hastaDe([t({ en: nuevo })], [], { hasta: medio })).toBe(nuevo);
    expect(hastaDe([], null, undefined)).toBe(null);
  });
  test('la hoja final del año anterior se ofrece en la primera impresión del año', () => {
    expect(faltaLaFinal({ en: en('2026-12-31T22:30:00-03:00') }, [], '2027-01-04')).toBe(true);
    expect(faltaLaFinal({ en: en('2027-01-02T10:00:00-03:00') }, [], '2027-01-04')).toBe(false);
    expect(faltaLaFinal(undefined, ayer, '2027-01-04')).toBe(true);
    expect(faltaLaFinal(undefined, [], '2027-01-04')).toBe(false);
  });
});

describe('la hoja', () => {
  const base = { personas: [{ id: 'i1', nombre: 'Juan', apellido: 'Pérez' }, { id: 'o1', nombre: 'Ana', apellido: 'Gómez' }], propiedades: [{ id: 'p1', direccion: 'Calle Falsa 123', localidad: 'Pueblo Prueba' }],
    cargos: { gastos: [], arreglos: [] }, cobrosFirma: [], arreglosAbiertos: [{ propertyId: 'p1', descripcion: 'Canilla', etapa: 'En curso' }, { propertyId: 'otra', descripcion: 'No va', etapa: 'Pendiente' }],
    pagos: [{ id: 'c1_2026-10', contractId: 'c1', periodo: '2026-10', importe: 400000, expensas: 0, servicios: 0, estado: 'Pagado', pagado: 400000, moneda: 'ARS', cobros: [{ monto: 400000, fecha: '2026-10-05' }] },
      { id: 'c1_2026-11', contractId: 'c1', periodo: '2026-11', importe: 400000, expensas: 0, servicios: 0, estado: 'Parcial', pagado: 150000, moneda: 'ARS', cobros: [{ monto: 100000, fecha: '2026-11-05' }, { monto: 50000, fecha: '2026-11-20' }] }],
    hoy: '2026-12-05', anio: 2026 };
  const viejo = t({ id: 'viejo', docs: ['x'] });
  const deshizo = t({ id: 'deshizo', deshace: true, hizo: 'Deshizo un cobro', anulaDocs: ['x'], en: en('2026-12-16T10:00:00-03:00') });
  const armar = (extra) => { const tickets = extra?.tickets || [viejo, deshizo]; return datosHoja(contratos[0], { ...base, tickets, deshechos: unirDeshechos(tickets).deshechos, marca: { hasta: viejo.en, en: viejo.en }, ...extra }); };
  const de = (x, k) => x.hoy.find(([q]) => q === k)[1];
  test('cómo está hoy, y los meses con lo de antes de los tickets', () => {
    const x = armar();
    expect([de(x, 'Inquilino'), de(x, 'Propietario'), de(x, 'Alquiler'), de(x, 'Debe'), de(x, 'Arreglos abiertos')]).toEqual(['Juan Pérez', 'Ana Gómez', '$ 400.000', '$ 250.000 (noviembre 2026)', 'Canilla (en curso)']);
    expect(de(x, 'Próximo aumento')).toMatch(/por ICL/);
    expect(x.meses).toEqual([
      { mes: 'Octubre 2026', total: '$ 400.000', recibido: '$ 400.000', fecha: '05/10/2026', falta: 'Nada' },
      { mes: 'Noviembre 2026', total: '$ 400.000', recibido: '$ 150.000', fecha: '05/11/2026, 20/11/2026', falta: '$ 250.000' },
      { mes: 'Diciembre 2026', total: '$ 400.000', recibido: '—', fecha: '—', falta: '$ 400.000' },
    ]);
  });
  test('de un contrato finalizado, también las boletas que quedaron debiendo', () => {
    const boleta = (extra) => ({ contractId: 'c1', concepto: 'Agua', monto: 12000, moneda: 'ARS', periodoDesde: '2026-10', ...extra });
    const finalizado = { ...contratos[0], estado: 'Finalizado', finalizadoEl: '2026-10-31' };
    const debe = (boletas, pagos = base.pagos.slice(0, 1)) => de(datosHoja(finalizado, { ...base, pagos, boletas, tickets: [], deshechos: new Map(), marca: undefined }), 'Debe');
    expect(debe([])).toBe('Nada vencido');
    expect(debe([boleta(), boleta({ pagada: {} }), boleta({ anulada: {} }), boleta({ concepto: 'Otro', monto: 50, moneda: 'USD' })])).toBe('Boletas y otras deudas: $ 12.000 + US$ 50 (Agua Octubre 2026, Otro Octubre 2026)');
    expect(debe([boleta()], [])).toBe('$ 400.000 (octubre 2026) · Boletas y otras deudas: $ 12.000 (Agua Octubre 2026)');
  });
  test('qué pasó: del más nuevo al más viejo, lo nuevo marcado y lo deshecho con quién y cuándo', () => {
    expect(armar().hechos.map((h) => [h.ticket.id, h.nuevo, h.deshecho])).toEqual([['deshizo', true, ''], ['viejo', false, 'Deshecho el 16/12/2026 10:00 por Laura']]);
    expect(armar({ marca: undefined }).hechos.some((h) => h.nuevo)).toBe(false);
  });
  test('nada reservado, y solo lo del año', () => {
    expect(armar({ tickets: [t({ soloAdmin: true }), t({ en: en('2025-12-31T23:30:00-03:00') })] }).hechos).toEqual([]);
  });
  test('un ticket larguísimo se corta y dice dónde sigue', () => {
    const x = textoDelTicket(t({ id: 'T-LARGO', detalle: 'a'.repeat(5000) }));
    expect(x.length).toBeLessThan(700);
    expect(x).toContain('sigue en el ticket T-LARGO');
  });
});

describe('repartir en hojas', () => {
  const filas = (cantidad, alto = 10) => Array(cantidad).fill(alto);
  test('corta entre filas, sin perder ni repetir ninguna, y ninguna hoja se pasa', () => {
    const bloques = [{ fijo: 50 }, { fijo: 20, filas: filas(25) }, { fijo: 20, filas: filas(3) }, { fijo: 30 }];
    const hojas = repartir(bloques, 100);
    const vistas = hojas.flat().filter((p) => p.bloque === 1).flatMap((p) => Array.from({ length: p.hasta - p.desde }, (_, i) => p.desde + i));
    expect(vistas).toEqual(Array.from({ length: 25 }, (_, i) => i));
    hojas.forEach((h) => expect(h.reduce((s, p) => s + bloques[p.bloque].fijo + (p.hasta - p.desde) * 10, 0)).toBeLessThanOrEqual(100));
  });
  test('un título no queda solo al pie, y una fila más alta que la hoja no traba', () => {
    expect(repartir([{ fijo: 75 }, { fijo: 20, filas: [10] }], 100)).toHaveLength(2);
    expect(repartir([{ fijo: 10, filas: [500, 10] }], 100)).toHaveLength(2);
    expect(repartir([{ fijo: 10 }], 100)).toEqual([[{ bloque: 0, desde: 0, hasta: 0 }]]);
  });
});
