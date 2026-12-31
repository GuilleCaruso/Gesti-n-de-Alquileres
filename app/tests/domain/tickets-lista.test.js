import { describe, expect, test } from 'vitest';
import { copiaCompleta, hojasCopia } from '../../src/domain/copia.js';
import { leerTicket } from '../../src/domain/tickets.js';
import { coincideTicket, esMiDia, diasDelMes, filtrosDe, hojaTickets, importesDe, quienHaceQue, textoFechas, textoSobre } from '../../src/domain/tickets-lista.js';

const HOY = '2026-12-31';
const admin = { uid: 'a', rol: 'admin', activo: true };
const laura = { uid: 'e', rol: 'empleado', activo: true };
const f = (qs, perfil = laura) => filtrosDe(new URLSearchParams(qs), perfil, HOY);
const plata = (sentido, monto, moneda = 'ARS') => ({ sentido, monto, moneda, cuenta: 'Caja chica' });
const ticket = (datos = {}, extra = {}) => leerTicket({ id: 'T-7K4M2Q', nombre: 'Laura', accion: 'cobro', trabajo: 'cobros', contratos: ['c1'], docs: [], anulaDocs: [], en: { toDate: () => new Date('2027-01-01T01:30:00Z') },
  datos: JSON.stringify({ hizo: 'Cobró alquiler', fecha: '2026-12-30', periodo: '2026-12', plata: [plata('entro', 400000)], cambios: [], detalle: '',
    sobre: [{ que: 'Contrato', id: 'c1', nombre: 'N° 101' }, { que: 'Propiedad', id: 'p', nombre: 'Calle Falsa 123' }, { que: 'Inquilino', id: 'i', nombre: 'Juan Pérez' }], ...datos }), ...extra });

describe('qué se pide', () => {
  test('el empleado abre en su día; el administrador, todo', () => {
    expect(f('')).toMatchObject({ por: 'e', desde: HOY, hasta: HOY });
    expect(esMiDia(f(''), laura, HOY)).toBe(true);
    expect(f('', admin)).toMatchObject({ por: '', desde: '', hasta: '' });
    expect(f('por=todos&desde=todo')).toMatchObject({ por: '', desde: '', hasta: '' });
  });
  test('al buscar: los últimos 30 días, de todos, y lo dice', () => {
    expect(f('q=101')).toMatchObject({ q: '101', por: '', desde: '2026-12-01', hasta: '' });
    expect(textoFechas(f('q=101'), HOY)).toBe('desde el 01/12/2026');
    expect(f('q=101&por=e&desde=2026-11-01&hasta=2026-11-30')).toMatchObject({ por: 'e', desde: '2026-11-01', hasta: '2026-11-30' });
    expect(f('q=101&desde=todo').desde).toBe('');
  });
  test('una fecha mal escrita en la dirección no rompe', () => { expect(f('desde=ayer&hasta=x')).toMatchObject({ desde: '', hasta: '' }); });
  test('las fechas en palabras', () => {
    expect(textoFechas({ desde: HOY, hasta: HOY }, HOY)).toBe('hoy');
    expect(textoFechas({ desde: '', hasta: '' }, HOY)).toBe('en todas las fechas');
    expect(textoFechas({ desde: '2026-12-01', hasta: '2026-12-05' }, HOY)).toBe('del 01/12/2026 al 05/12/2026');
  });
});

describe('cómo se lee', () => {
  test('el importe: una transferencia no se cuenta dos veces y las monedas no se suman', () => {
    expect(importesDe(ticket())).toBe('$ 400.000');
    expect(importesDe(ticket({ plata: [plata('salio', 100000), plata('entro', 100000)] }))).toBe('$ 100.000');
    expect(importesDe(ticket({ plata: [plata('entro', 100.1), plata('entro', 200.2), plata('entro', 5, 'USD')] }))).toBe('$ 300,30 + US$ 5');
    expect(importesDe(ticket({ plata: [] }))).toBe('');
  });
  test('sobre qué fue', () => {
    expect(textoSobre(ticket())).toBe('N° 101 · Calle Falsa 123 · Juan Pérez');
    expect(textoSobre(ticket({}, { contratos: ['1', '2', '3', '4'] }))).toBe('4 contratos');
  });
  test('se busca por código, contrato, nombre o dirección, sin acentos', () => {
    for (const q of ['T-7K4M2Q', '101', 'perez', 'calle falsa', 'cobro']) expect(coincideTicket(q, ticket()), q).toBe(true);
    expect(coincideTicket('belgrano', ticket())).toBe(false);
  });
});

test('la copia de seguridad los lleva en el Excel y en el archivo completo; sin tickets no hay hoja', () => {
  const datos = { personas: [], propiedades: [], contratos: [], pagos: [] };
  expect(hojasCopia(datos).map((h) => h.sheet)).not.toContain('Tickets');
  const t = { ...ticket({ cambios: [{ campo: 'Alquiler actual', antes: '$ 1', ahora: '$ 2' }] }), datos: undefined };
  const crudo = { id: t.id, nombre: 'Laura', trabajo: 'cobros', accion: 'cobro', contratos: [], soloAdmin: false, en: t.en, datos: JSON.stringify({ hizo: 'Cobró alquiler', plata: t.plata, sobre: t.sobre, cambios: t.cambios }) };
  const [titulos, fila] = hojasCopia({ ...datos, tickets: [crudo] }).at(-1).data;
  expect(fila).toHaveLength(titulos.length);
  expect(fila.slice(0, 5)).toEqual(['T-7K4M2Q', '31/12/2026 22:30', 'Laura', 'Cobros', 'Cobró alquiler']);
  expect(fila).toContain('Alquiler actual: $ 1 → $ 2');
  expect(JSON.parse(copiaCompleta({ ...datos, tickets: [crudo] }, 'x')).tickets[0].id).toBe('T-7K4M2Q');
});

describe('desde una ficha y por persona', () => {
  const emp = { uid: 'e', rol: 'empleado', activo: true };
  test('desde una ficha se ve todo lo suyo, también el empleado y al buscar', () => {
    expect(filtrosDe(new URLSearchParams('ct=c1'), emp, '2026-12-15')).toMatchObject({ contrato: 'c1', por: '', desde: '', hasta: '' });
    expect(filtrosDe(new URLSearchParams('pe=x&q=gas'), emp, '2026-12-15')).toMatchObject({ persona: 'x', q: 'gas', desde: '' });
    expect(filtrosDe(new URLSearchParams(''), emp, '2026-12-15')).not.toHaveProperty('contrato');
  });
  test('el Excel dice quién deshizo cada uno, aunque ese ticket no entre en el filtro', () => {
    const { data } = hojaTickets([ticket()], new Map([['T-7K4M2Q', ticket({}, { id: 'T-OTRO22', nombre: 'Guillermo' })]]));
    expect(data[0].at(-1)).toBe('Deshecho por');
    expect(data[1].at(-1)).toBe('T-OTRO22 · Guillermo · 31/12/2026 22:30');
    expect(data[1]).toHaveLength(data[0].length);
    expect(hojaTickets([ticket()], new Map()).data[1].at(-1)).toBe('');
  });
  test('quién hace qué: cantidades por tipo, las personas por nombre y sin tipos vacíos', () => {
    const t = (por, nombre, trabajo) => ({ por, nombre, trabajo });
    expect(quienHaceQue([t('l', 'Laura', 'gastos'), t('b', 'Beto', 'cobros'), t('l', 'Laura (antes)', 'cobros'), t('l', 'Laura', 'cobros')])).toEqual({
      personas: [{ uid: 'b', nombre: 'Beto' }, { uid: 'l', nombre: 'Laura' }],
      filas: [{ trabajo: 'cobros', nombre: 'Cobros', cantidades: [1, 2] }, { trabajo: 'gastos', nombre: 'Gastos', cantidades: [0, 1] }],
    });
    expect(diasDelMes('2026-12')).toEqual(['2026-12-01', '2026-12-31']);
    expect(diasDelMes('2028-02')).toEqual(['2028-02-01', '2028-02-29']);
  });
});
