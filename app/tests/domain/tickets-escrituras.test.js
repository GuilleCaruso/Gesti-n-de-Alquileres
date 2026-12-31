// Vigilante de la regla 33: una escritura nueva deja su ticket o está en la lista de exceptuadas, con el motivo.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { ACCIONES, TOPES, TRABAJOS, TRABAJOS_DEL_ADMIN } from '../../src/domain/tickets.js';

const SRC = resolve(__dirname, '../../src');
const archivos = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? archivos(join(dir, x.name)) : x.name.endsWith('.js') ? [join(dir, x.name)] : []));
const sinComentarios = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const codigo = Object.fromEntries(archivos(SRC).map((f) => [relative(SRC, f).replaceAll('\\', '/'), sinComentarios(readFileSync(f, 'utf8'))]));

// Todo lo que escribe en la base sin pasar por escribir(): cuántas veces, y por qué no deja ticket.
const EXCEPTUADAS = {
  'services/tickets.js: writeBatch': [1, 'es el que agrega el ticket'],
  'services/tickets.js: runTransaction': [1, 'es el que agrega el ticket'],
  'services/hojas.js: writeBatch': [1, 'la marca de que una hoja quedó impresa: no cambia ningún dato, y un ticket en esa carpeta obligaría a imprimirla otra vez'],
  'services/caru.js: runTransaction': [1, 'el motor diario arranca casos solo: nadie lo hizo'],
  'services/caru.js: updateDoc': [1, 'la marca de que el motor ya corrió hoy'],
  'services/datos.js: deleteDoc': [1, 'un aviso de aumento que se reemplaza por otro: el ticket es el del nuevo'],
  'services/sesion.js: setDoc': [1, 'la ficha del administrador inicial, que se crea sola la primera vez que entra'],
};

test('ninguna escritura directa fuera de la lista de exceptuadas', () => {
  const hay = {};
  Object.entries(codigo).forEach(([archivo, texto]) => {
    [...texto.matchAll(/\b(writeBatch|runTransaction|setDoc|addDoc|updateDoc|deleteDoc)\(/g)].forEach(([, fn]) => { hay[`${archivo}: ${fn}`] = (hay[`${archivo}: ${fn}`] || 0) + 1; });
    // con otro nombre no se vería
    expect(texto, archivo).not.toMatch(/\b(writeBatch|runTransaction|setDoc|addDoc|updateDoc|deleteDoc) as\b/);
  });
  expect(hay).toEqual(Object.fromEntries(Object.entries(EXCEPTUADAS).map(([k, [n]]) => [k, n])));
});

test('lo que el motor crea sin ticket sale solo de la corrida diaria', () => {
  const usos = codigo['services/caru.js'].match(/delMotor/g).length;
  expect(usos).toBe(2); // su definición y la llamada de correrMotor
  expect(codigo['services/caru.js']).toMatch(/for \(const caso of plan\.casos\) await crearCaso\(caso, delMotor\)/);
});

test('cada acción que se usa está en la lista única, y cada una de la lista se usa', () => {
  const todo = Object.entries(codigo).filter(([a]) => a !== 'domain/tickets.js').map(([, t]) => t).join('\n');
  const usadas = [...todo.matchAll(/(?:escribir|escribirEnTransaccion|dejarTicket)\('([\w-]+)'/g)].map((m) => m[1]);
  expect(usadas.length).toBeGreaterThan(40);
  usadas.forEach((x) => expect(ACCIONES[x], x).toBeTruthy());
  Object.keys(ACCIONES).forEach((k) => expect(todo.includes(`'${k}'`), k).toBe(true));
});

describe('la lista de la app y la de la base son la misma', () => {
  const reglas = readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8');
  const bloque = reglas.slice(reglas.indexOf('match /tickets/{codigo}'));
  test('tipos de trabajo y los que son del administrador', () => {
    const lista = (antes) => bloque.match(new RegExp(`${antes} in \\[([^\\]]*)\\]`))[1].split(',').map((x) => x.trim().replaceAll("'", ''));
    expect(lista('t\\.trabajo')).toEqual(TRABAJOS.map(([k]) => k));
    expect(lista('!\\(t\\.trabajo')).toEqual(TRABAJOS_DEL_ADMIN);
    Object.entries(ACCIONES).forEach(([k, [trabajo]]) => expect(TRABAJOS.map(([t]) => t), k).toContain(trabajo));
  });
  test('topes', () => {
    ['contratos', 'propiedades', 'personas', 'anulaDocs'].forEach((c) => expect(bloque).toContain(`t.${c}.size() <= ${TOPES.ids}`));
    expect(bloque).toContain(`t.docs.size() <= ${TOPES.docs}`);
    expect(bloque).toContain(`t.datos.size() <= ${TOPES.datos}`);
  });
});

// Cada filtro de la pantalla va con su índice: sin él la base rechaza la consulta, y el emulador no lo exige.
test('los índices cubren todos los filtros', () => {
  const indices = JSON.parse(readFileSync(resolve(__dirname, '../../../firestore.indexes.json'), 'utf8')).indexes.filter((x) => x.collectionGroup === 'tickets')
    .map((x) => x.fields.map((f) => f.fieldPath + (f.order === 'DESCENDING' ? ' desc' : f.arrayConfig ? ' []' : '')).join(', '));
  const servicio = codigo['services/tickets.js'];
  const iguales = [...servicio.matchAll(/where\('(\w+)', '=='/g)].map((m) => m[1]);
  const listas = [...servicio.matchAll(/where\('(\w+)', 'array-contains'/g)].map((m) => m[1]);
  // Firestore junta un índice por filtro cuando todos terminan en el mismo orden
  [...new Set(iguales)].forEach((c) => expect(indices, c).toContain(`${c}, en desc`));
  expect(listas).toEqual(['contratos', 'propiedades', 'personas']);
  listas.forEach((c) => expect(indices, c).toContain(`${c} [], en desc`));
  // la hoja de una carpeta y "Ver tickets", como empleado: sin depender de que la base combine índices
  listas.forEach((c) => expect(indices, c).toContain(`${c} [], soloAdmin, en desc`));
  ['docs', 'anulaDocs'].forEach((c) => expect(indices, c).toContain(`${c} [], soloAdmin`));
});
