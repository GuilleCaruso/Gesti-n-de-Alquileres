import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const valores = {};
  const tildes = {};
  const fechas = {};
  return {
    valores,
    tildes,
    fechas,
    box: null,
    actualizar: vi.fn(),
    actualizarLote: vi.fn(),
    guardar: vi.fn(),
    guardarLote: vi.fn(),
    historiasContratosDelServidor: vi.fn(),
    aviso: vi.fn(),
    confirmar: vi.fn(),
    cerrarModal: vi.fn(),
    intentar: vi.fn(),
    modalAbierto: true,
    perfil: { uid: 'admin', rol: 'admin', activo: true },
  };
});

vi.mock('../../src/services/datos.js', () => ({
  actualizar: mocks.actualizar,
  actualizarLote: mocks.actualizarLote,
  borrar: vi.fn(),
  guardar: mocks.guardar,
  guardarLote: mocks.guardarLote,
  nuevoId: vi.fn(() => 'id-nuevo'),
  tieneCobros: vi.fn(),
  contratoConArreglos: vi.fn(),
  contratoConHistoria: vi.fn(),
  historiasContratosDelServidor: mocks.historiasContratosDelServidor,
  datos: () => ({}),
}));

vi.mock('../../src/ui/base.js', () => ({
  abrirModal: vi.fn(() => mocks.box),
  aviso: mocks.aviso,
  botonesModal: () => '',
  campo: (id) => {
    if (id === 'ctDeuda' && mocks.box?.els.has('#ctDeuda')) return String(mocks.box.els.get('#ctDeuda').value ?? '').trim();
    return String(mocks.valores[id] ?? '').trim();
  },
  cerrarModal: mocks.cerrarModal,
  confirmar: mocks.confirmar,
  docFoot: () => '',
  docHead: () => '',
  hoyIso: () => '2026-12-16',
  imprimir: vi.fn(),
  intentar: mocks.intentar,
  lupa: '',
  modalAbierto: () => mocks.modalAbierto,
  numero: (id) => { const v = parseFloat(String(mocks.valores[id] ?? '').replace(',', '.')); return Number.isFinite(v) ? v : 0; },
  ordenElegido: () => 'numero',
  selectorOrden: () => '',
  perfilEnUso: () => mocks.perfil,
  tildado: (id) => !!mocks.tildes[id],
  abrirWhatsApp: vi.fn(),
}));

vi.mock('../../src/ui/campos.js', () => ({
  comboPersona: () => '',
  elegirPersona: vi.fn(),
  fecha: (id) => (id in mocks.fechas ? mocks.fechas[id] : ''),
  inputFecha: () => '',
  ponerFecha: vi.fn(),
}));

vi.mock('../../src/ui/modulos/adelantos.js', () => ({
  adelantosDe: () => [],
  lineasObservacion: () => '',
}));

vi.mock('../../src/ui/modulos/cobranzas.js', () => ({
  cobrosContratoHtml: () => '',
}));

import { cobroDelMes, cobrosDelMes, deudas, motivoNoCambiarMoneda } from '../../src/domain/consultas.js';
import { adivinarMapeo, armarActualizacion, CAMPOS_ACT } from '../../src/domain/importar.js';
import { contratoModal } from '../../src/ui/modulos/contratos.js';
import { acciones as accionesImportar, montar as montarImportar, vista as vistaImportar } from '../../src/ui/modulos/importar.js';

function crearElemento(extra = {}) {
  const listeners = {};
  return {
    value: '',
    disabled: false,
    isConnected: true,
    hidden: false,
    textContent: '',
    innerHTML: '',
    style: {},
    dataset: {},
    addEventListener: vi.fn((ev, fn) => { (listeners[ev] ||= []).push(fn); }),
    disparar: (ev) => (listeners[ev] || []).forEach((fn) => fn()),
    ...extra,
  };
}

function crearBox(botones = [], extra = {}) {
  const els = new Map();
  botones.forEach((id) => els.set('#' + id, crearElemento()));
  Object.entries(extra).forEach(([k, v]) => els.set(k, v));
  return {
    els,
    querySelector: (sel) => {
      if (!els.has(sel)) els.set(sel, crearElemento());
      return els.get(sel);
    },
    querySelectorAll: (sel) => (els.has(sel) ? els.get(sel) : []),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(mocks.valores)) delete mocks.valores[k];
  for (const k of Object.keys(mocks.tildes)) delete mocks.tildes[k];
  for (const k of Object.keys(mocks.fechas)) delete mocks.fechas[k];
  mocks.perfil = { uid: 'admin', rol: 'admin', activo: true };
  mocks.modalAbierto = true;
  globalThis.document = { getElementById: () => null, querySelectorAll: () => [] };
  globalThis.location = { hash: '#/importar' };
  globalThis.window = { dispatchEvent: vi.fn() };
  globalThis.HashChangeEvent = class HashChangeEvent { constructor(t) { this.type = t; } };
  mocks.actualizar.mockResolvedValue(undefined);
  mocks.actualizarLote.mockResolvedValue(undefined);
  mocks.guardar.mockResolvedValue('c1');
  mocks.intentar.mockImplementation(async (fn) => { await fn(); return true; });
  mocks.historiasContratosDelServidor.mockResolvedValue({ contratos: [], pagos: [], gastos: [], arreglos: [], adelantos: [] });
});

describe('A · motivoNoCambiarMoneda (función pura)', () => {
  const base = (extra = {}) => ({
    id: 'c1', numero: '10', moneda: 'ARS', estado: 'Activo', inicio: '2025-01-01', fin: '2027-01-01',
    deudaDesde: '2025-01', alquilerActual: 300000, historial: [], ...extra,
  });

  test('sin cambio de moneda nunca bloquea, aunque tenga historia', () => {
    const c = base({ historial: [{ fecha: '2026-01-01', anterior: 200000, nuevo: 300000, indice: 'ICL 50%' }] });
    const h = { pagos: [{ contractId: 'c1', pagado: 300000, cobros: [{ monto: 300000 }] }], gastos: [{ contractId: 'c1' }] };
    expect(motivoNoCambiarMoneda(c, 'ARS', h)).toBe(null);
    expect(motivoNoCambiarMoneda({ ...c, moneda: undefined }, 'ARS', h)).toBe(null);
    expect(motivoNoCambiarMoneda({ ...c, moneda: 'USD' }, 'USD', h)).toBe(null);
  });

  test('sin historia vigente (aunque haya deuda calculada) permite cambiar la moneda', () => {
    expect(motivoNoCambiarMoneda(base(), 'USD', {})).toBe(null);
  });

  test('lo anulado o deshecho no bloquea, ni datos de otros contratos', () => {
    const h = {
      pagos: [
        { contractId: 'c1', pagado: 0, cobros: [] },
        { contractId: 'c2', pagado: 500000, cobros: [{ monto: 500000 }] },
      ],
      gastos: [
        { contractId: 'c1', anulado: { por: 'u1' } },
        { contractId: 'c2' },
      ],
      arreglos: [
        { contractId: 'c1', anulado: { por: 'u1' } },
        { contractId: 'c2' },
      ],
      adelantos: [
        { contractId: 'c1', origen: { tipo: 'adelanto' }, anulado: { por: 'u1' } },
        { contractId: 'c2', origen: { tipo: 'adelanto' } },
      ],
    };
    expect(motivoNoCambiarMoneda(base(), 'USD', h)).toBe(null);
  });

  test('bloquea con cobros vigentes (pagado > 0 o lista cobros con algo)', () => {
    const m1 = motivoNoCambiarMoneda(base(), 'USD', { pagos: [{ contractId: 'c1', pagado: 100, cobros: [] }] });
    const m2 = motivoNoCambiarMoneda(base(), 'USD', { pagos: [{ contractId: 'c1', pagado: 0, cobros: [{ monto: 0 }] }] });
    for (const m of [m1, m2]) {
      expect(m).toMatch(/cobros/i);
      expect(m).toMatch(/deshac/i);
      expect(m).toMatch(/finaliza/i);
    }
  });

  test('bloquea con gastos, arreglos o adelantos no anulados', () => {
    expect(motivoNoCambiarMoneda(base(), 'USD', { gastos: [{ contractId: 'c1' }] })).toMatch(/gastos/i);
    expect(motivoNoCambiarMoneda(base(), 'USD', { arreglos: [{ contractId: 'c1', etapa: 'Pendiente' }] })).toMatch(/arreglos/i);
    expect(motivoNoCambiarMoneda(base(), 'USD', { adelantos: [{ contractId: 'c1', origen: { tipo: 'adelanto' } }] })).toMatch(/adelantos/i);
  });

  test('bloquea con aumentos o renovaciones en el historial', () => {
    const aum = { fecha: '2026-04-01', anterior: 200000, nuevo: 300000, indice: 'ICL 50%' };
    const ren = { fecha: '2026-11-01', anterior: 300000, nuevo: 400000, indice: 'Renovación', renovacion: true };
    expect(motivoNoCambiarMoneda(base({ historial: [aum] }), 'USD', {})).toMatch(/aumentos/i);
    expect(motivoNoCambiarMoneda(base({ historial: [ren] }), 'USD', {})).toMatch(/renovaciones/i);
    const ambos = motivoNoCambiarMoneda(base({ historial: [aum, ren] }), 'USD', {});
    expect(ambos).toMatch(/aumentos/i);
    expect(ambos).toMatch(/renovaciones/i);
  });
});

describe('A · Importar (domain/importar.js): filas bloqueadas y las demás siguen', () => {
  const encabezados = ['N° carpeta', 'Monto actual', 'Moneda'];
  const mapeo = adivinarMapeo(encabezados, CAMPOS_ACT);
  const contratos = [
    { id: 'c1', numero: '1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2027-01-01', historial: [] },
    { id: 'c2', numero: '2', estado: 'Activo', moneda: 'ARS', alquilerActual: 200000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2027-01-01', historial: [] },
    { id: 'c3', numero: '3', estado: 'Activo', moneda: 'ARS', alquilerActual: 300000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2027-01-01', historial: [{ fecha: '2026-06-01', anterior: 250000, nuevo: 300000, indice: 'ICL' }] },
  ];

  test('una fila con historia va a errores con el motivo y no se aplica; las demás siguen', () => {
    const filas = [
      ['1', '500', 'Dólares'],     // tiene cobro -> error
      ['2', '600', 'Dólares'],     // sin historia -> aplica
      ['3', '350.000', 'Pesos'],   // tiene historial pero NO cambia moneda -> aplica
    ];
    const historia = { pagos: [{ contractId: 'c1', pagado: 100000, cobros: [{ monto: 100000 }] }], gastos: [], arreglos: [], adelantos: [] };
    const r = armarActualizacion({ filas, mapeo, contratos, hoy: '2026-12-16', historia });
    expect(r.errores).toHaveLength(1);
    expect(r.errores[0].fila).toBe(2);
    expect(r.errores[0].msg).toMatch(/N° 1.*cobros/i);
    expect(r.cambios.map((x) => x.id)).toEqual(['c2', 'c3']);
    expect(r.cambios[0].nuevo).toEqual({ alquilerActual: 600, moneda: 'USD' });
    expect(r.cambios[1].nuevo).toEqual({ alquilerActual: 350000 });
  });

  test('bloquea también por historial aunque no se pase historia externa', () => {
    const r = armarActualizacion({ filas: [['3', '500', 'Dólares']], mapeo, contratos, hoy: '2026-12-16' });
    expect(r.cambios).toEqual([]);
    expect(r.errores).toHaveLength(1);
    expect(r.errores[0].msg).toMatch(/aumentos/i);
  });
});

describe('A · Formulario de Contrato (ui/modulos/contratos.js)', () => {
  const datosBase = (extraContrato = {}) => ({
    personas: [
      { id: 'o1', nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] },
      { id: 't1', nombre: 'Juan', apellido: 'Prueba', roles: ['Inquilino'] },
    ],
    propiedades: [{ id: 'pr1', direccion: 'Belgrano 100', localidad: 'Paso del Rey', ownerId: 'o1', estado: 'Alquilada' }],
    contratos: [{
      id: 'c1', numero: '10', propertyId: 'pr1', ownerId: 'o1', tenantId: 't1', estado: 'Activo', moneda: 'ARS',
      inicio: '2026-06-01', fin: '2028-05-31', alquilerActual: 300000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2027-03-01',
      diaVencimiento: 10, honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 }, historial: [],
      ...extraContrato,
    }],
  });

  const cargarCampos = (moneda = 'ARS') => {
    mocks.valores.ctProp = 'pr1';
    mocks.valores.ctNumero = '10';
    mocks.valores.ctTenant = 't1';
    mocks.valores.ctAlquiler = '300000';
    mocks.valores.ctTipo = 'ICL';
    mocks.valores.ctFrec = '3';
    mocks.valores.ctHonTipo = 'porcentaje';
    mocks.valores.ctHonValor = '5';
    mocks.valores.ctMoneda = moneda;
    mocks.fechas.ctInicio = '2026-06-01';
    mocks.fechas.ctFin = '2028-05-31';
    mocks.fechas.ctProx = '2027-03-01';
  };

  test('si la moneda no cambió, no consulta nada al servidor y guarda sin pisar moneda', async () => {
    mocks.box = crearBox(['ctGuardar']);
    cargarCampos('ARS');
    contratoModal(datosBase(), 'c1');
    await mocks.box.querySelector('#ctGuardar').onclick();
    expect(mocks.historiasContratosDelServidor).not.toHaveBeenCalled();
    expect(mocks.guardar).toHaveBeenCalledTimes(1);
    expect('moneda' in mocks.guardar.mock.calls[0][2]).toBe(false);
  });

  test('si se cierra la ventana mientras revisa el servidor, no guarda al resolver', async () => {
    mocks.box = crearBox(['ctGuardar']);
    cargarCampos('USD');
    let resolver;
    mocks.historiasContratosDelServidor.mockImplementation(() => new Promise((r) => { resolver = r; }));
    contratoModal(datosBase(), 'c1');
    const promesa = mocks.box.querySelector('#ctGuardar').onclick();
    mocks.modalAbierto = false;
    resolver({ contratos: datosBase().contratos, pagos: [], gastos: [], arreglos: [], adelantos: [] });
    await promesa;
    expect(mocks.guardar).not.toHaveBeenCalled();
  });

  test('si cambió la moneda y tiene historia en el servidor, no guarda y avisa', async () => {
    mocks.box = crearBox(['ctGuardar']);
    cargarCampos('USD');
    const d = datosBase();
    mocks.historiasContratosDelServidor.mockResolvedValue({
      contratos: d.contratos,
      pagos: [{ contractId: 'c1', pagado: 300000, cobros: [{ monto: 300000 }] }],
      gastos: [], arreglos: [], adelantos: [],
    });
    contratoModal(d, 'c1');
    const btn = mocks.box.querySelector('#ctGuardar');
    await btn.onclick();
    expect(mocks.historiasContratosDelServidor).toHaveBeenCalledWith(['c1']);
    expect(mocks.guardar).not.toHaveBeenCalled();
    expect(mocks.aviso).toHaveBeenCalledWith(expect.stringMatching(/cobros/i));
    expect(btn.disabled).toBe(false);
  });

  test('si falla la consulta al servidor, no guarda y avisa', async () => {
    mocks.box = crearBox(['ctGuardar']);
    cargarCampos('USD');
    mocks.historiasContratosDelServidor.mockRejectedValue(new Error('offline'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    contratoModal(datosBase(), 'c1');
    const btn = mocks.box.querySelector('#ctGuardar');
    await btn.onclick();
    errSpy.mockRestore();
    expect(mocks.guardar).not.toHaveBeenCalled();
    expect(mocks.aviso).toHaveBeenCalledWith(expect.stringMatching(/revisar/i));
    expect(btn.disabled).toBe(false);
  });

  test('empleado puede corregir la moneda si lo cargado fue deshecho/anulado', async () => {
    mocks.perfil = { uid: 'emp1', rol: 'empleado', activo: true };
    mocks.box = crearBox(['ctGuardar']);
    cargarCampos('USD');
    const d = datosBase();
    mocks.historiasContratosDelServidor.mockResolvedValue({
      contratos: d.contratos,
      pagos: [{ contractId: 'c1', pagado: 0, cobros: [] }],
      gastos: [{ contractId: 'c1', anulado: { por: 'emp1' } }],
      arreglos: [], adelantos: [],
    });
    contratoModal(d, 'c1');
    await mocks.box.querySelector('#ctGuardar').onclick();
    expect(mocks.historiasContratosDelServidor).toHaveBeenCalledWith(['c1']);
    expect(mocks.guardar).toHaveBeenCalledTimes(1);
    expect(mocks.guardar.mock.calls[0][2].moneda).toBe('USD');
  });
});

describe('A · Importar pantalla (ui/modulos/importar.js): consulta al servidor y aplicar', () => {
  const dBase = () => ({
    contratos: [
      { id: 'c1', numero: '1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2027-01-01', historial: [] },
      { id: 'c2', numero: '2', estado: 'Activo', moneda: 'ARS', alquilerActual: 200000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2027-01-01', historial: [] },
    ],
    propiedades: [],
    personas: [],
  });

  const cargarCSV = async (d, csv, sinFecha = 'no') => {
    accionesImportar['importar-cancelar']();
    accionesImportar['importar-modo']({ ds: { modo: 'actualizar' } });
    const fileInput = crearElemento({
      files: [{ name: 'act.csv', text: async () => csv }],
    });
    const sinFechaSel = crearElemento({ value: sinFecha });
    globalThis.document = {
      getElementById: (id) => (id === 'actArchivo' ? fileInput : id === 'actSinFecha' ? sinFechaSel : null),
      querySelectorAll: () => [],
    };
    montarImportar({ d });
    await fileInput.onchange();
    montarImportar({ d });
    sinFechaSel.onchange();
  };

  test('si no cambia moneda en ninguna fila, no consulta al servidor', async () => {
    const d = dBase();
    await cargarCSV(d, 'N° carpeta;Monto actual;Moneda\n1;150000;Pesos\n');
    expect(mocks.historiasContratosDelServidor).not.toHaveBeenCalled();
    let confirmarFn = null;
    mocks.confirmar.mockImplementation((_m, fn) => { confirmarFn = fn; });
    accionesImportar['importar-aplicar']({ d });
    await confirmarFn();
    expect(mocks.historiasContratosDelServidor).not.toHaveBeenCalled();
    expect(mocks.actualizarLote).toHaveBeenCalledTimes(1);
  });

  test('si cambia moneda y falla el servidor al aplicar, no llama actualizarLote y avisa', async () => {
    const d = dBase();
    mocks.historiasContratosDelServidor
      .mockResolvedValueOnce({ contratos: [d.contratos[0]], pagos: [], gastos: [], arreglos: [], adelantos: [] })
      .mockRejectedValueOnce(new Error('offline'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await cargarCSV(d, 'N° carpeta;Monto actual;Moneda\n1;500;Dólares\n');
    await Promise.resolve();
    await Promise.resolve();
    const html = vistaImportar({ d });
    expect(html).toContain('Aplicar 1 cambios');
    let confirmarFn = null;
    mocks.confirmar.mockImplementation((_m, fn) => { confirmarFn = fn; });
    accionesImportar['importar-aplicar']({ d });
    await confirmarFn();
    errSpy.mockRestore();
    expect(mocks.actualizarLote).not.toHaveBeenCalled();
    expect(mocks.aviso).toHaveBeenCalledWith(expect.stringMatching(/revisar/i));
  });
});

describe('A · Mes deshecho de otra moneda no traba Cobranzas ni Deudores tras corregir el contrato', () => {
  const contratoUsd = {
    id: 'c1', numero: '10', estado: 'Activo', moneda: 'USD', alquilerActual: 300,
    inicio: '2026-01-01', fin: '2027-12-31', diaVencimiento: 10, deudaDesde: '2026-12', historial: [],
  };
  const pagoDeshechoArs = {
    id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', moneda: 'ARS', importe: 300000,
    expensas: 0, servicios: 0, estado: 'Pendiente', pagado: 0, cobros: [], vencimiento: '2026-12-10',
  };

  test('cobroDelMes, cobrosDelMes y deudas reconstruyen el mes en la moneda e importe nuevos del contrato', () => {
    const mes = cobroDelMes(contratoUsd, '2026-12', [pagoDeshechoArs]);
    expect(mes).toMatchObject({ moneda: 'USD', importe: 300, estado: 'Pendiente', nuevo: true });

    const lista = cobrosDelMes([contratoUsd], [pagoDeshechoArs], '2026-12', '2026-12-16');
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ moneda: 'USD', importe: 300 });

    const d = deudas([contratoUsd], [pagoDeshechoArs], '2026-12-16');
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ moneda: 'USD', saldo: 300 });
  });

  test('un mes deshecho de la MISMA moneda conserva su comportamiento habitual', () => {
    const contratoArs = { ...contratoUsd, moneda: 'ARS', alquilerActual: 350000 };
    const mes = cobroDelMes(contratoArs, '2026-12', [pagoDeshechoArs]);
    expect(mes).toBe(pagoDeshechoArs);
  });

  test('un contrato finalizado con doc vacío de otra moneda no reaparece en la moneda vieja', () => {
    const fin = { ...contratoUsd, estado: 'Finalizado' };
    const lista = cobrosDelMes([fin], [pagoDeshechoArs], '2026-12', '2026-12-16');
    expect(lista).toEqual([]);
  });
});
