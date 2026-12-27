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
    guardarIndices: vi.fn(),
    aviso: vi.fn(),
    confirmar: vi.fn(),
    cerrarModal: vi.fn(),
    imprimir: vi.fn(),
    intentar: vi.fn(),
    abrirWhatsApp: vi.fn(),
    perfil: { uid: 'admin', rol: 'admin', activo: true },
  };
});

vi.mock('../../src/services/datos.js', () => ({
  actualizar: mocks.actualizar,
  actualizarLote: mocks.actualizarLote,
  borrar: vi.fn(),
  guardar: mocks.guardar,
  guardarIndices: mocks.guardarIndices,
  tieneCobros: vi.fn(),
  tieneGastos: vi.fn(),
  contratoConArreglos: vi.fn(),
  contratoConHistoria: vi.fn(),
  propiedadConArreglos: vi.fn(),
  personaConHistoria: vi.fn(),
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
  marcarConDatos: vi.fn(),
  siSeCancela: vi.fn(),
  confirmar: mocks.confirmar,
  docFoot: () => '',
  docHead: () => '',
  hoyIso: () => '2026-12-16',
  imprimir: mocks.imprimir,
  intentar: mocks.intentar,
  lupa: '',
  numero: (id) => { const v = parseFloat(String(mocks.valores[id] ?? '').replace(',', '.')); return Number.isFinite(v) ? v : 0; },
  ordenElegido: () => 'numero',
  selectorOrden: () => '',
  perfilEnUso: () => mocks.perfil,
  tildado: (id) => !!mocks.tildes[id],
  abrirWhatsApp: mocks.abrirWhatsApp,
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

import { acciones as accionesAumentos, vista as vistaAumentos } from '../../src/ui/modulos/aumentos.js';
import { contratoModal } from '../../src/ui/modulos/contratos.js';
import { propiedadModal } from '../../src/ui/modulos/propiedades.js';
import { personaModal } from '../../src/ui/modulos/personas.js';

function crearElemento(extra = {}) {
  const listeners = {};
  return {
    value: '',
    disabled: false,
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

function crearSelect(valorInicial = '') {
  const listeners = {};
  let html = '';
  let val = valorInicial;
  return {
    get innerHTML() { return html; },
    set innerHTML(s) {
      html = s;
      const sel = s.match(/<option value="([^"]+)"[^>]*selected/);
      const first = s.match(/<option value="([^"]+)"/);
      val = sel ? sel[1] : first ? first[1] : '';
    },
    get value() { return val; },
    set value(v) { val = v; },
    disabled: false,
    addEventListener: vi.fn((ev, fn) => { (listeners[ev] ||= []).push(fn); }),
    disparar: (ev) => (listeners[ev] || []).forEach((fn) => fn()),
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
  globalThis.document = { getElementById: () => null };
  globalThis.location = { hash: '' };
  mocks.actualizar.mockResolvedValue(undefined);
  mocks.actualizarLote.mockResolvedValue(undefined);
  mocks.guardar.mockResolvedValue('nuevo-id');
});

describe('C1 · Aumentos: Actualizar todos y su Deshacer en un solo lote', () => {
  test('guarda todos los contratos con actualizarLote y su Deshacer también usa actualizarLote', async () => {
    const contratos = [
      { id: 'c1', numero: '1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2026-12-01', historial: [] },
      { id: 'c2', numero: '2', estado: 'Activo', moneda: 'ARS', alquilerActual: 200000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2026-12-01', historial: [] },
    ];
    const d = { contratos, indices: { ICL: 10, IPC: 5 }, indicesListos: true };
    let confirmarFn = null;
    let deshacerFn = null;
    let intento = null;
    mocks.confirmar.mockImplementation((_msg, fn) => { confirmarFn = fn; });
    mocks.intentar.mockImplementation((fn, _msgOk, undo) => {
      intento = Promise.resolve(fn()).then(() => {
        if (undo) deshacerFn = undo;
        return true;
      });
      return intento;
    });

    accionesAumentos['actualizar-pendientes']({ d, ds: {} });
    expect(confirmarFn).toBeTypeOf('function');
    confirmarFn();
    await intento;

    expect(mocks.actualizar).not.toHaveBeenCalled();
    expect(mocks.actualizarLote).toHaveBeenCalledTimes(1);
    const itemsAplicar = mocks.actualizarLote.mock.calls[0][0];
    expect(itemsAplicar).toHaveLength(2);
    expect(itemsAplicar.map((x) => [x.coleccion, x.id, x.cambios.alquilerActual])).toEqual([
      ['contratos', 'c1', 110000],
      ['contratos', 'c2', 220000],
    ]);

    expect(deshacerFn).toBeTypeOf('function');
    deshacerFn();
    await intento;

    expect(mocks.actualizar).not.toHaveBeenCalled();
    expect(mocks.actualizarLote).toHaveBeenCalledTimes(2);
    const itemsDeshacer = mocks.actualizarLote.mock.calls[1][0];
    expect(itemsDeshacer).toHaveLength(2);
    expect(itemsDeshacer.map((x) => [x.coleccion, x.id, x.cambios.alquilerActual])).toEqual([
      ['contratos', 'c1', 100000],
      ['contratos', 'c2', 200000],
    ]);
  });

  test('sin índices leídos o con error, Aumentos muestra carga/aviso y bloquea todas las acciones', () => {
    const contratos = [
      { id: 'c1', numero: '1', estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2026-12-01', propertyId: 'p1', tenantId: 't1', historial: [] },
    ];
    const base = { personas: [{ id: 't1', nombre: 'Juan', apellido: 'P', telefono: '11 5555-0000' }], propiedades: [{ id: 'p1', direccion: 'Auto 3', localidad: 'Moreno' }], contratos, indices: { ICL: 0, IPC: 0 } };
    const params = new URLSearchParams('filtro=manuales');

    for (const [estado, textoEsperado] of [
      [{ indicesListos: false, errorIndices: false }, 'Cargando…'],
      [{ indicesListos: false, errorIndices: true }, 'No se pudieron leer los índices'],
      [{ indicesListos: true, errorIndices: true }, 'No se pudieron leer los índices'],
    ]) {
      vi.clearAllMocks();
      const d = { ...base, ...estado };
      const html = vistaAumentos({ d, params });
      expect(html).toContain(textoEsperado);
      expect(html).not.toContain('idxIcl');
      expect(html).not.toContain('Auto 3');
      expect(html).not.toContain('Requieren actualización manual');
      expect(html).not.toContain('actualización vencida');

      accionesAumentos['guardar-indices']({ d });
      accionesAumentos['aplicar-aumento']({ d, ds: { id: 'c1' } });
      accionesAumentos['actualizar-pendientes']({ d, ds: {} });
      accionesAumentos['nota-aumento']({ d, ds: { id: 'c1' } });
      accionesAumentos['notas-pendientes']({ d, ds: {} });
      accionesAumentos['whatsapp-aumento']({ d, ds: { id: 'c1' } });

      expect(mocks.aviso).toHaveBeenCalledTimes(6);
      expect(mocks.guardarIndices).not.toHaveBeenCalled();
      expect(mocks.confirmar).not.toHaveBeenCalled();
      expect(mocks.actualizar).not.toHaveBeenCalled();
      expect(mocks.actualizarLote).not.toHaveBeenCalled();
      expect(mocks.imprimir).not.toHaveBeenCalled();
      expect(mocks.abrirWhatsApp).not.toHaveBeenCalled();
    }
  });
});

describe('C2 · Botones de guardar se deshabilitan mientras guardan y vuelven a habilitarse', () => {
  test('Persona: deshabilita #peGuardar mientras guarda, re-habilita si falla y queda habilitado si falta un dato', async () => {
    mocks.box = crearBox(['peGuardar'], { '.peRol:checked': [{ value: 'Inquilino' }] });
    const d = { personas: [], propiedades: [], contratos: [] };
    personaModal(d, null);
    const btn = mocks.box.querySelector('#peGuardar');

    // falta un dato: sigue habilitado
    await btn.onclick();
    expect(btn.disabled).toBe(false);
    expect(mocks.intentar).not.toHaveBeenCalled();

    // guardando: se deshabilita mientras corre y vuelve a habilitarse si falla
    mocks.valores.peNombre = 'Juan';
    mocks.valores.peApellido = 'Prueba';
    let resolver;
    mocks.intentar.mockImplementation(() => new Promise((r) => { resolver = r; }));
    const promesa = btn.onclick();
    expect(btn.disabled).toBe(true);
    // doble clic mientras guarda no dispara otro intento
    await btn.onclick();
    expect(mocks.intentar).toHaveBeenCalledTimes(1);
    resolver(false);
    await promesa;
    expect(btn.disabled).toBe(false);
  });

  test('Propiedad: deshabilita #prGuardar mientras guarda, re-habilita si falla y queda habilitado si falta un dato', async () => {
    mocks.box = crearBox(['prGuardar']);
    const d = { personas: [{ id: 'o1', nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] }], propiedades: [], contratos: [] };
    propiedadModal(d, null);
    const btn = mocks.box.querySelector('#prGuardar');

    // falta dirección/localidad: sigue habilitado
    await btn.onclick();
    expect(btn.disabled).toBe(false);
    expect(mocks.intentar).not.toHaveBeenCalled();

    // guardando: se deshabilita y vuelve a habilitarse si falla
    mocks.valores.prTipo = 'Casa';
    mocks.valores.prDir = 'Belgrano 100';
    mocks.valores.prLoc = 'Paso del Rey';
    mocks.valores.prOwner = 'o1';
    let resolver;
    mocks.intentar.mockImplementation(() => new Promise((r) => { resolver = r; }));
    const promesa = btn.onclick();
    expect(btn.disabled).toBe(true);
    await btn.onclick();
    expect(mocks.intentar).toHaveBeenCalledTimes(1);
    resolver(false);
    await promesa;
    expect(btn.disabled).toBe(false);
  });

  test('Contrato: deshabilita #ctGuardar mientras guarda, re-habilita si falla y queda habilitado si falta un dato', async () => {
    mocks.box = crearBox(['ctGuardar']);
    const d = {
      personas: [
        { id: 'o1', nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] },
        { id: 't1', nombre: 'Juan', apellido: 'Prueba', roles: ['Inquilino'] },
      ],
      propiedades: [{ id: 'pr1', direccion: 'Belgrano 100', localidad: 'Paso del Rey', ownerId: 'o1', estado: 'Disponible' }],
      contratos: [],
    };
    contratoModal(d, null, 'pr1');
    const btn = mocks.box.querySelector('#ctGuardar');

    // falta inquilino: sigue habilitado
    mocks.valores.ctProp = 'pr1';
    await btn.onclick();
    expect(btn.disabled).toBe(false);
    expect(mocks.intentar).not.toHaveBeenCalled();

    // guardando: se deshabilita y vuelve a habilitarse si falla
    mocks.valores.ctTenant = 't1';
    mocks.valores.ctAlquiler = '300000';
    mocks.valores.ctTipo = 'ICL';
    mocks.valores.ctFrec = '3';
    mocks.valores.ctHonTipo = 'porcentaje';
    mocks.valores.ctHonValor = '5';
    mocks.valores.ctMoneda = 'ARS';
    mocks.fechas.ctInicio = '2026-12-01';
    mocks.fechas.ctFin = '2028-11-30';
    mocks.fechas.ctProx = '2027-03-01';
    let resolver;
    mocks.intentar.mockImplementation(() => new Promise((r) => { resolver = r; }));
    const promesa = btn.onclick();
    expect(btn.disabled).toBe(true);
    await btn.onclick();
    expect(mocks.intentar).toHaveBeenCalledTimes(1);
    resolver(false);
    await promesa;
    expect(btn.disabled).toBe(false);
  });
});

describe('B · pintarDeuda en editar contrato: no pierde la preferencia al cambiar y corregir inicio', () => {
  const datosContrato = () => ({
    personas: [
      { id: 'o1', nombre: 'Ana', apellido: 'Ejemplo', roles: ['Propietario'] },
      { id: 't1', nombre: 'Juan', apellido: 'Prueba', roles: ['Inquilino'] },
    ],
    propiedades: [{ id: 'pr1', direccion: 'Belgrano 100', localidad: 'Paso del Rey', ownerId: 'o1', estado: 'Alquilada' }],
    contratos: [{
      id: 'c1', numero: '10', propertyId: 'pr1', ownerId: 'o1', tenantId: 't1', estado: 'Activo', moneda: 'ARS',
      inicio: '2026-06-01', fin: '2028-05-31', alquilerActual: 300000, tipoAumento: 'ICL', frecuencia: 3, proxAct: '2026-09-01',
      diaVencimiento: 10, deudaDesde: '2026-06', honorarios: { tipo: 'porcentaje', valor: 5 }, expensas: { aplica: false, monto: 0 }, historial: [],
    }],
  });

  const cargarCamposEdicion = () => {
    mocks.valores.ctProp = 'pr1';
    mocks.valores.ctNumero = '10';
    mocks.valores.ctTenant = 't1';
    mocks.valores.ctAlquiler = '300000';
    mocks.valores.ctTipo = 'ICL';
    mocks.valores.ctFrec = '3';
    mocks.valores.ctHonTipo = 'porcentaje';
    mocks.valores.ctHonValor = '5';
    mocks.valores.ctMoneda = 'ARS';
    mocks.fechas.ctInicio = '2026-06-01';
    mocks.fechas.ctFin = '2028-05-31';
    mocks.fechas.ctProx = '2026-09-01';
  };

  test('ejemplo: inicio y deuda en 2026-06, se cambia a 01/12/2026 y se vuelve a 01/06/2026 -> vuelve a 2026-06 y no guarda deudaDesde', async () => {
    const selDeuda = crearSelect('2026-06');
    mocks.box = crearBox(['ctGuardar', 'ctInicio'], { '#ctDeuda': selDeuda });
    cargarCamposEdicion();
    mocks.intentar.mockImplementation(async (fn) => { await fn(); return true; });

    contratoModal(datosContrato(), 'c1');
    const inicioEl = mocks.box.querySelector('#ctInicio');

    mocks.fechas.ctInicio = '2026-12-01';
    inicioEl.disparar('change');
    expect(selDeuda.value).toBe('2026-12');

    mocks.fechas.ctInicio = '2026-06-01';
    inicioEl.disparar('change');
    expect(selDeuda.value).toBe('2026-06');

    await mocks.box.querySelector('#ctGuardar').onclick();
    expect(mocks.guardar).toHaveBeenCalledTimes(1);
    const [, idGuardado, datosGuardados] = mocks.guardar.mock.calls[0];
    expect(idGuardado).toBe('c1');
    expect('deudaDesde' in datosGuardados).toBe(false);
  });

  test('elección manual y borrador al volver de "Nueva" persona: conserva lo elegido a mano', () => {
    const selDeuda = crearSelect('2026-06');
    mocks.box = crearBox(['ctGuardar', 'ctInicio'], { '#ctDeuda': selDeuda });
    cargarCamposEdicion();

    contratoModal(datosContrato(), 'c1');
    selDeuda.value = '2026-09';
    selDeuda.disparar('change');

    // cambia inicio a futuro y vuelve
    const inicioEl = mocks.box.querySelector('#ctInicio');
    mocks.fechas.ctInicio = '2027-02-01';
    inicioEl.disparar('change');
    expect(selDeuda.value).toBe('2027-02');
    mocks.fechas.ctInicio = '2026-06-01';
    inicioEl.disparar('change');
    expect(selDeuda.value).toBe('2026-09');

    // reabrir con borrador (simulando vuelta de "Nueva" persona)
    const selDeuda2 = crearSelect('');
    mocks.box = crearBox(['ctGuardar', 'ctInicio'], { '#ctDeuda': selDeuda2 });
    contratoModal(datosContrato(), 'c1', null, { inicio: '2026-06-01', deudaDesde: '2026-09' });
    mocks.fechas.ctInicio = '2026-12-01';
    mocks.box.querySelector('#ctInicio').disparar('change');
    expect(selDeuda2.value).toBe('2026-12');
    mocks.fechas.ctInicio = '2026-06-01';
    mocks.box.querySelector('#ctInicio').disparar('change');
    expect(selDeuda2.value).toBe('2026-09');
  });
});
