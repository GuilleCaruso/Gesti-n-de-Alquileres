import { describe, expect, test, vi } from 'vitest';
import { ACCIONES, armarTicket, CODIGO, leerCodigo, leerTicket, nuevoCodigo, ticketMinimo, TOPES, unirDeshechos } from '../../src/domain/tickets.js';
import { camposCambiados } from '../../src/domain/tickets-campos.js';

const admin = { uid: 'admin1', nombre: 'Guillermo Prueba', rol: 'admin', activo: true };
const laura = { uid: 'emp1', nombre: 'Laura Prueba', rol: 'empleado', activo: true };
const estado = () => ({
  personas: [{ id: 't1', nombre: 'Juan', apellido: 'Pérez', roles: ['Inquilino'] }, { id: 'o1', nombre: 'Ana', apellido: 'Gómez', roles: ['Propietario'] }, { id: 'du', nombre: 'Dueño', apellido: 'Prueba' }, { id: 'cc', nombre: 'Corriente', apellido: 'Prueba' }],
  propiedades: [{ id: 'p1', direccion: 'Calle Falsa 123', ownerId: 'o1' }],
  contratos: [{ id: 'c1', numero: '101', estado: 'Activo', propertyId: 'p1', ownerId: 'o1', tenantId: 't1', guarantorIds: [], moneda: 'ARS', alquilerActual: 400000, diaVencimiento: 10, honorarios: { tipo: 'porcentaje', valor: 5 } }],
  cuentas: [{ id: 'chica', nombre: 'Caja chica', moneda: 'ARS', soloAdmin: false }, { id: 'banco', nombre: 'Banco', moneda: 'ARS', soloAdmin: false }, { id: 'grande', nombre: 'Caja grande', moneda: 'ARS', soloAdmin: true }],
  familiares: [{ id: 'du', tipo: 'dueno' }, { id: 'cc', tipo: 'corriente' }], pagos: [], movimientos: [],
});
const armar = (accion, escrituras, { info, perfil = laura, e = estado(), codigoDe } = {}) => { const t = armarTicket({ accion, info, escrituras, estado: e, perfil, codigoDe }); return t && { ...t, ...JSON.parse(t.datos) }; };
const mov = (extra = {}) => ({ cuentaId: 'chica', moneda: 'ARS', tipo: 'ingreso', monto: 400000, fecha: '2026-11-05', contractId: 'c1', propertyId: 'p1', soloAdmin: false, ...extra });
const set = (ruta, data) => ({ op: 'set', ruta, data });
const update = (ruta, data) => ({ op: 'update', ruta, data });

describe('los ejemplos', () => {
  test('A. cobrar noviembre y deshacerlo', () => {
    const cobro = armar('cobro', [set('pagos/c1_2026-11', { importe: 400000 }), set('movimientos/m1', mov())], { info: { clave: ['pagos/c1_2026-11#1'], fecha: '2026-11-05' } });
    expect(cobro).toMatchObject({ por: 'emp1', nombre: 'Laura Prueba', trabajo: 'cobros', hizo: 'Cobró alquiler', soloAdmin: false, movioPlata: true, contratos: ['c1'], fecha: '2026-11-05', periodo: '2026-11',
      plata: [{ cuenta: 'Caja chica', moneda: 'ARS', sentido: 'entro', monto: 400000 }] });
    expect(cobro.sobre.map((x) => `${x.que}: ${x.nombre}`)).toEqual(['Contrato: N° 101', 'Propiedad: Calle Falsa 123', 'Inquilino: Juan Pérez', 'Propietario: Ana Gómez']);
    const codigos = new Map(cobro.docs.map((x) => [x, 'T-AAAAAA']));
    const deshecho = armar('cobro-deshacer', [set('pagos/c1_2026-11', {}), update('movimientos/m1', { anulado: { motivo: 'x' } })],
      { info: { anula: ['pagos/c1_2026-11#1'], movimientos: [{ id: 'm1', ...mov() }], motivo: 'Importe mal' }, codigoDe: (x) => codigos.get(x) });
    expect(deshecho).toMatchObject({ hizo: 'Deshizo un cobro', anula: ['T-AAAAAA'], motivo: 'Importe mal', deshace: true, plata: [{ monto: 400000, cuenta: 'Caja chica' }] });
  });
  test('B. editar un contrato: dos cambios y ningún otro', () => {
    const c = estado().contratos[0];
    const t = armar('contrato-editar', [set('contratos/c1', { ...c, id: undefined, alquilerActual: 450000, diaVencimiento: 5, tenantId2: '', expensas: { aplica: false, monto: 0 }, actualizadoPor: 'emp1' })]);
    expect(t.cambios).toEqual([{ campo: 'Alquiler actual', antes: '$ 400.000', ahora: '$ 450.000' }, { campo: 'Vence cada mes el día', antes: '10', ahora: '5' }]);
  });
  test('C. pasar de caja chica al banco: un ticket con las dos cuentas', () => {
    const t = armar('transferencia', [set('movimientos/a', mov({ tipo: 'egreso', monto: 100000 })), set('movimientos/b', mov({ cuentaId: 'banco', monto: 100000 }))], { perfil: admin });
    expect(t.plata.map((p) => [p.cuenta, p.sentido, p.monto])).toEqual([['Caja chica', 'salio', 100000], ['Banco', 'entro', 100000]]);
  });
  test('D. borrar una persona: queda su nombre y quién fue', () => {
    const t = armar('persona-borrar', [{ op: 'delete', ruta: 'personas/t1' }], { perfil: admin });
    expect(t).toMatchObject({ nombre: 'Guillermo Prueba', hizo: 'Borró una persona' });
    expect(t.sobre).toContainEqual({ que: 'Persona', id: 't1', nombre: 'Juan Pérez' });
  });
});

describe('qué cambió', () => {
  test('guardar sin cambiar nada no deja ticket; un dato que falta y uno vacío son lo mismo', () => {
    expect(armar('persona-editar', [set('personas/t1', { nombre: 'Juan ', apellido: 'Pérez', dni: '', roles: ['Inquilino'] })])).toBeNull();
    expect(armar('persona-editar', [set('personas/t1', { nombre: 'Juana', apellido: 'Pérez' })]).cambios).toEqual([{ campo: 'Nombre', antes: 'Juan', ahora: 'Juana' }]);
  });
  test('si no se sabe cómo estaba, hay ticket igual', () => {
    expect(armar('persona-editar', [set('personas/otra', { nombre: 'X' })])).not.toBeNull();
  });
  test('un cambio que se lee igual (otra persona con el mismo nombre) no se pierde', () => {
    const e = estado(); e.personas.push({ id: 't9', nombre: 'Juan', apellido: 'Pérez' });
    const [c] = armar('contrato-editar', [set('contratos/c1', { tenantId: 't9' })], { e }).cambios;
    expect(c).toMatchObject({ campo: 'Inquilino', antes: 'Juan Pérez' });
    expect(c.ahora).toContain('otro, aunque se lea igual');
  });
  test('un campo nuevo sin nombre se muestra igual (por ejemplo, un CBU)', () => {
    expect(camposCambiados('personas', { id: 'x', cbu: '1' }, { cbu: '2' })).toEqual([{ campo: 'cbu', antes: '1', ahora: '2' }]);
  });
  test('un campo que se saca figura como vacío', () => {
    expect(camposCambiados('arreglos', { fechaArreglado: '2026-12-01' }, { fechaArreglado: undefined })).toEqual([{ campo: 'Fecha en que se arregló', antes: '01/12/2026', ahora: '' }]);
  });
  test('los roles que la app completa sola no son un cambio de la persona', () => {
    const t = armar('contrato-editar', [set('contratos/c1', { alquilerActual: 1 }), { ...set('personas/t1', { roles: ['Inquilino', 'Garante'] }), auto: true }]);
    expect(t.cambios.map((c) => c.campo)).toEqual(['Alquiler actual']);
  });
});

// Ante la duda, reservado: de más se corrige mirando; de menos, el empleado ya lo leyó.
describe('solo del administrador', () => {
  const casos = [
    ['gasto', [set('movimientos/m', mov())], {}, false],
    ['gasto', [set('movimientos/m', mov({ cuentaId: 'grande', soloAdmin: true }))], {}, true],
    ['transferencia', [set('movimientos/a', mov()), set('movimientos/b', mov({ cuentaId: 'grande', soloAdmin: true }))], {}, true],
    ['liquidacion-pagar', [set('movimientos/a', mov({ monto: 0, cuentaId: 'grande', soloAdmin: true }))], {}, true],
    ['retiro', [set('movimientos/m', mov({ tipo: 'egreso' }))], {}, true],
    ['familia-cargar', [set('familiaRenglones/r', { personaId: 'du', tipo: 'dueno', concepto: 'x', monto: 1 })], {}, true],
    ['familia-pedir', [set('familiaRenglones/r', { personaId: 'du', tipo: 'dueno', concepto: 'x', monto: 1 })], { perfil: laura }, true],
    ['familia-cargar', [set('familiaRenglones/r', { personaId: 'cc', tipo: 'gasto', concepto: 'x', monto: 1 })], {}, false],
    ['familia-alta', [set('familiares/du', { tipo: 'dueno' })], {}, true],
    ['familia-editar', [update('familiares/du', { grupos: [{ nombre: 'g' }] })], {}, true],
    ['familia-editar', [update('familiares/cc', { grupos: [{ nombre: 'g' }] })], {}, false],
    ['usuario-nuevo', [set('usuarios/u', { nombre: 'x' })], {}, true],
    ['cuenta-editar', [set('cuentas/chica', { nombre: 'Otra' })], {}, true],
    ['caso-nuevo', [set('caruCasos/k', { titulo: 'x', soloAdmin: true }), set('caruTareas/t', { titulo: 'y', soloAdmin: true })], {}, true],
    ['caso-nuevo', [set('caruCasos/k', { titulo: 'x' })], {}, false],
    ['gasto-anular', [update('movimientos/nose', { anulado: {} })], { perfil: admin }, true],
    ['gasto-anular', [update('movimientos/nose', { anulado: {} })], { perfil: laura }, false],
    ['persona-editar', [set('personas/t1', { nombre: 'Z' })], { perfil: admin }, false],
  ];
  test.each(casos)('%s %#', (accion, escrituras, opciones, esperado) => {
    expect(armar(accion, escrituras, { perfil: admin, ...opciones }).soloAdmin).toBe(esperado);
  });
  test('el mínimo queda reservado', () => { expect(ticketMinimo({ accion: 'cobro', perfil: laura }).soloAdmin).toBe(true); });
  test('el mínimo dice de qué carpeta es', () => {
    const de = (...rutas) => ticketMinimo({ accion: 'cobro', perfil: laura, escrituras: rutas.map((ruta) => ({ ruta })) }).contratos;
    expect(de('pagos/c_1_2026-11', 'movimientos/m', 'contratos/c_1', 'pagos/c2_2026-12')).toEqual(['c_1', 'c2']);
    expect(de('personas/p')).toEqual([]);
  });
});

describe('nunca frena un guardado por tamaño', () => {
  test('acentos y emojis, cientos de contratos y textos larguísimos entran en el tope, medido en bytes', () => {
    const largo = '🏠áéí'.repeat(4000);
    const e = estado();
    e.contratos = Array.from({ length: 600 }, (_, i) => ({ id: `c${i}`, numero: String(i), propertyId: 'p1', obs: 'x' }));
    const t = armarTicket({ accion: 'aumento', estado: e, perfil: { uid: 'u', nombre: largo }, info: { detalle: largo, motivo: largo }, escrituras: e.contratos.map((c) => update(`contratos/${c.id}`, { obs: largo })) });
    expect(new TextEncoder().encode(t.datos).length).toBeLessThanOrEqual(TOPES.datos);
    expect([...t.nombre].length).toBeLessThanOrEqual(TOPES.nombre);
    expect(t.contratos.length).toBeLessThanOrEqual(TOPES.ids);
    expect(t.docs.length).toBeLessThanOrEqual(TOPES.docs);
    expect(t.datos).not.toMatch(/\\ud8|\\udc/i); // ningún emoji cortado al medio
    expect(leerTicket({ id: 'T-AAAAAA', ...t }).hizo).toBe('Aplicó un aumento');
  });
});

describe('el código', () => {
  test('corto, sin letras que se confunden, y se lee como lo escriba cualquiera', () => {
    for (let i = 0; i < 200; i++) expect(nuevoCodigo()).toMatch(CODIGO);
    expect(['t-7k4m2q', '7K4M2Q', ' T 7k4m2q '].map(leerCodigo)).toEqual(['T-7K4M2Q', 'T-7K4M2Q', 'T-7K4M2Q']);
    expect(['', '101', 'belgrano', 'T-7K4'].map(leerCodigo)).toEqual([null, null, null, null]);
  });
  test('no depende de cuántas personas guarden a la vez', () => {
    const muchos = new Set(Array.from({ length: 2000 }, () => nuevoCodigo()));
    expect(muchos.size).toBeGreaterThan(1990);
  });
});

describe('las tareas de Carmencita y los servicios de una entrega', () => {
  const e = { ...estado(), equipo: [{ uid: 'u2', nombre: 'Beto' }], grupos: { administracion: { nombre: 'Administración' } } };
  const tarea = { id: 't', titulo: 'Llamar', vence: '2026-12-15', hora: null, responsableUid: null, grupo: 'administracion' };
  const de = (accion, data) => JSON.parse(armarTicket({ accion, perfil: { uid: 'a', nombre: 'Ana', rol: 'admin', activo: true }, estado: e, info: { antes: { 'caruTareas/t': tarea } }, escrituras: [update('caruTareas/t', data)] }).datos).cambios;
  test('derivar dice de quién era y a quién pasó', () => {
    expect(de('tarea-derivar', { responsableUid: 'u2' })).toEqual([{ campo: 'Responsable', antes: 'Grupo Administración', ahora: 'Beto' }]);
  });
  test('reprogramar dice la fecha de antes y la nueva, y nada de lo que mueve la app', () => {
    expect(de('tarea-reprogramar', { vence: '2026-12-18', hora: '10:00', atrasada: false, reprogramaciones: 1, alerta: false }))
      .toEqual([{ campo: 'Vence', antes: '15/12/2026', ahora: '18/12/2026' }, { campo: 'Hora', antes: '', ahora: '10:00' }]);
  });
});

describe('lo deshecho', () => {
  const t = (id, seg, extra) => ({ id, en: { toMillis: () => seg }, docs: [], anulaDocs: [], ...extra });
  test('cada anulación es de lo último que seguía en pie', () => {
    const lista = [t('1', 1, { docs: ['pagos/x#1'] }), t('2', 2, { deshace: true, anulaDocs: ['pagos/x#1'] }), t('3', 3, { docs: ['pagos/x#1'] })];
    const { deshechos, originales } = unirDeshechos(lista.toReversed());
    expect(deshechos.get('1').id).toBe('2');
    expect(deshechos.has('3')).toBe(false);
    expect(originales.get('2').map((x) => x.id)).toEqual(['1']);
  });
  test('de algo anterior a los tickets no inventa el original', () => {
    expect(unirDeshechos([t('2', 2, { deshace: true, anulaDocs: ['movimientos/viejo'] })]).originales.get('2')).toEqual([]);
  });
  test('un aumento y su Deshacer se encuentran por el tema, no con otro cambio del contrato', () => {
    const aumento = armar('aumento', [update('contratos/c1', { alquilerActual: 1 })]);
    const atras = armar('aumento-deshacer', [update('contratos/c1', { alquilerActual: 2 })]);
    const final = armar('contrato-finalizar', [update('contratos/c1', { estado: 'Finalizado' })]);
    expect(atras.anulaDocs).toEqual(aumento.docs);
    expect(final.docs).not.toEqual(aumento.docs);
  });
});

test('cada acción que deshace tiene con qué encontrar su original', () => {
  Object.entries(ACCIONES).filter(([, [, , o]]) => o?.deshace && o.tema).forEach(([k, [, , o]]) =>
    expect(Object.values(ACCIONES).some(([, , x]) => x?.tema === o.tema && !x.deshace), k).toBe(true));
});
test('un ticket con el detalle roto se muestra igual', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(leerTicket({ id: 'x', accion: 'cobro', datos: '{roto' })).toMatchObject({ hizo: 'Cobró alquiler', plata: [], sobre: [] });
  expect(error).toHaveBeenCalled(); error.mockRestore();
});
