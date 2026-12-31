// services/tickets.js con una base de mentira: el ticket va en el mismo lote, y nunca frena ni disfraza un guardado.
import { beforeEach, expect, test, vi } from 'vitest';

const base = vi.hoisted(() => ({ lotes: [], fallas: [], existe: async () => false }));
vi.mock('../../src/services/firebase.js', () => ({ db: {}, auth: { currentUser: { uid: 'emp1' } } }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  const lote = () => {
    const pasos = [];
    const anotar = (op) => (ref, ...args) => { pasos.push([op, ref.path, ...args]); };
    return { set: anotar('set'), update: anotar('update'), delete: anotar('delete'), commit: async () => { base.lotes.push(pasos); const f = base.fallas.shift(); if (f) throw f; } };
  };
  return { ...real, writeBatch: lote, collection: (_db, ...p) => ({ path: p.join('/') }), doc: (de, ...p) => ({ path: p.length ? p.join('/') : `${de.path}/nuevo` }), getDocFromServer: async (ref) => ({ exists: () => base.existe(ref.path) }) };
});
const { conectarTickets, dejarTicket, escribir } = await import('../../src/services/tickets.js');
const { deleteField, arrayUnion, serverTimestamp } = await import('firebase/firestore');

const error = vi.spyOn(console, 'error').mockImplementation(() => {});
const negado = () => Object.assign(new Error('no'), { code: 'permission-denied' });
const tickets = (l) => l.filter(([, ruta]) => ruta.startsWith('tickets/'));
const ref = (path) => ({ path });
beforeEach(() => {
  base.lotes = []; base.fallas = []; base.existe = () => false; error.mockClear();
  conectarTickets({ uid: 'emp1', nombre: 'Laura', rol: 'empleado', activo: true }, { personas: [{ id: 'p', nombre: 'A', apellido: 'B' }], contratos: [], cuentas: [] });
});

test('el cambio y el ticket van en el mismo lote', async () => {
  await escribir('persona-editar', null, (l) => l.set(ref('personas/p'), { nombre: 'Z', actualizadoEn: serverTimestamp() }, { merge: true }));
  expect(base.lotes).toHaveLength(1);
  expect(base.lotes[0][0]).toEqual(['set', 'personas/p', { nombre: 'Z', actualizadoEn: expect.anything() }, { merge: true }]);
  const [[, ruta, t]] = tickets(base.lotes[0]);
  expect(ruta).toMatch(/^tickets\/T-/);
  expect(t).toMatchObject({ por: 'emp1', accion: 'persona-editar' });
  expect(JSON.parse(t.datos).cambios).toEqual([{ campo: 'Nombre', antes: 'A', ahora: 'Z' }]);
});
test('sin cambios se guarda como siempre, sin ticket', async () => {
  await escribir('persona-editar', null, (l) => l.set(ref('personas/p'), { nombre: 'A' }));
  expect(base.lotes[0]).toHaveLength(1);
});
test('uno por documento cuando la acción es de varios', async () => {
  await escribir('aumento', [{ ruta: 'contratos/a' }, { ruta: 'contratos/b' }], (l) => { l.update(ref('contratos/a'), { x: 1 }); l.update(ref('contratos/b'), { x: 1 }); });
  expect(tickets(base.lotes[0]).map(([, , t]) => t.contratos)).toEqual([['a'], ['b']]);
});
test('si el texto no se puede armar, va el mínimo y el cobro se guarda', async () => {
  await escribir('cobro', { movimientos: { find: () => { throw new Error('dato roto'); } } }, (l) => l.set(ref('movimientos/m'), { monto: 1 }));
  const [[, , t]] = tickets(base.lotes[0]);
  expect(t).toMatchObject({ por: 'emp1', accion: 'cobro', docs: ['movimientos/m'], soloAdmin: true });
  expect(JSON.parse(t.datos)).toMatchObject({ minimo: true, hizo: 'Cobró alquiler' });
});
test('si el guardado falla, sale el error original y no se intenta otra vez', async () => {
  const e = negado(); base.fallas = [e];
  await expect(escribir('cobro', null, (l) => l.set(ref('movimientos/m'), {}))).rejects.toBe(e);
  expect(base.lotes).toHaveLength(1);
  const red = Object.assign(new Error('sin red'), { code: 'unavailable' }); base.fallas = [red];
  await expect(escribir('cobro', null, (l) => l.set(ref('movimientos/m'), {}))).rejects.toBe(red);
});
test('con el código repetido prueba una vez con otro y repite lo mismo, sin volver a armar el cambio', async () => {
  base.existe = () => { throw negado(); }; // existe, pero es del administrador
  base.fallas = [negado()];
  const llenar = vi.fn((l) => l.set(ref('movimientos/m'), { monto: 1 }));
  await escribir('cobro', null, llenar);
  expect(llenar).toHaveBeenCalledTimes(1);
  expect(base.lotes[1][0]).toEqual(base.lotes[0][0]);
  expect(tickets(base.lotes[1])[0][1]).not.toBe(tickets(base.lotes[0])[0][1]);
});
test('entiende campos que se sacan, sumas a listas y campos sueltos', async () => {
  await escribir('persona-editar', null, (l) => {
    l.update(ref('personas/p'), { apellido: deleteField(), casos: arrayUnion('x') });
    l.update(ref('personas/p'), 'a.b', 1, 'c', 2);
  });
  expect(base.lotes[0][1]).toEqual(['update', 'personas/p', 'a.b', 1, 'c', 2]);
  expect(JSON.parse(tickets(base.lotes[0])[0][2].datos).cambios).toEqual([{ campo: 'Apellido', antes: 'B', ahora: '' }]);
});
test('un Deshacer nombra al original solo si aquel se guardó', async () => {
  await escribir('gasto', null, (l) => l.set(ref('serviciosPagados/g'), { tipo: 'Luz' }));
  const original = tickets(base.lotes[0])[0][1].slice(8);
  await escribir('gasto-anular', null, (l) => l.update(ref('serviciosPagados/g'), { anulado: {} }));
  expect(JSON.parse(tickets(base.lotes[1])[0][2].datos).anula).toEqual([original]);
  base.fallas = [new Error('x')];
  await escribir('gasto', null, (l) => l.set(ref('serviciosPagados/h'), {})).catch(() => {});
  await escribir('gasto-anular', null, (l) => l.update(ref('serviciosPagados/h'), { anulado: {} }));
  expect(JSON.parse(tickets(base.lotes[3])[0][2].datos).anula).toEqual([]);
});
test('si falla el ticket de un WhatsApp, lo demás sigue: no tira error', async () => {
  base.fallas = [new Error('sin red')];
  expect(dejarTicket('whatsapp-reclamo', { contratos: ['c'] })).toBeUndefined();
  await vi.waitFor(() => expect(error).toHaveBeenCalled());
});
test('reprogramar una tarea, a mano o al responder, dice la fecha nueva', async () => {
  const { guardarCambioTarea, guardarRespuesta } = await import('../../src/services/caru.js');
  const tarea = { id: 't', casoId: 'k', pasoId: 'p', titulo: 'Llamar', vence: '2026-12-15', hora: null, responsableUid: 'emp1' };
  const cambiosTarea = { vence: '2026-12-18', hora: null, reprogramaciones: 1 };
  await guardarCambioTarea({ tarea, cambiosTarea, evento: { tipo: 'reprogramacion', valor: { vence: '2026-12-18' } } });
  await guardarRespuesta({ tarea, caso: { id: 'k', titulo: 'Caso' }, r: { cambiosTarea, evento: { tipo: 'reprogramacion', valor: { respuesta: 'Todavía no', vence: '2026-12-18' } }, siguiente: null, cierre: null } });
  const datos = base.lotes.map((l) => ({ accion: tickets(l)[0][2].accion, ...JSON.parse(tickets(l)[0][2].datos) }));
  datos.forEach((t) => expect(t).toMatchObject({ accion: 'tarea-reprogramar', cambios: [{ campo: 'Vence', antes: '15/12/2026', ahora: '18/12/2026' }] }));
  expect(datos.map((t) => t.detalle)).toEqual(['Llamar', 'Llamar – Todavía no']);
});
