import { afterAll, describe, expect, test } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { diaArgentina, fechaHoraArgentina, hoyArgentina, mesArgentina } from '../../src/domain/hoy.js';
import { deudaDesde } from '../../src/domain/consultas.js';
import { diaDe } from '../../src/domain/caru.js';
import { fechaPosteriorAHoy } from '../../src/domain/permisos.js';

// El momento en que en Argentina (UTC-3) son las hh:mm de ese día.
const enArgentina = (y, m, d, hh, mm) => new Date(Date.UTC(y, m - 1, d, hh + 3, mm));
const ZONAS = ['America/Argentina/Buenos_Aires', 'Europe/Madrid', 'UTC'];
const zonaOriginal = process.env.TZ;
const conZona = (zona, fn) => {
  process.env.TZ = zona;
  expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe({ 'America/Argentina/Buenos_Aires': 180, 'Europe/Madrid': -60, UTC: 0 }[zona]); // la zona se aplicó
  fn();
};
afterAll(() => { if (zonaOriginal === undefined) delete process.env.TZ; else process.env.TZ = zonaOriginal; });

const CASOS = [
  ['20:59 del 15/12', enArgentina(2026, 12, 15, 20, 59), '2026-12-15'],
  ['21:00 del 15/12', enArgentina(2026, 12, 15, 21, 0), '2026-12-15'],
  ['23:59 del 15/12', enArgentina(2026, 12, 15, 23, 59), '2026-12-15'],
  ['00:00 del 16/12', enArgentina(2026, 12, 16, 0, 0), '2026-12-16'],
  ['fin de mes 22:30 (30/04)', enArgentina(2026, 4, 30, 22, 30), '2026-04-30'],
  ['primer día del mes 00:00 (01/05)', enArgentina(2026, 5, 1, 0, 0), '2026-05-01'],
  ['fin de año 23:59 (31/12)', enArgentina(2026, 12, 31, 23, 59), '2026-12-31'],
  ['año nuevo 00:00 (01/01)', enArgentina(2027, 1, 1, 0, 0), '2027-01-01'],
  ['29/02 bisiesto 22:00', enArgentina(2028, 2, 29, 22, 0), '2028-02-29'],
];

describe.each(ZONAS)('el día de Argentina con la computadora en %s', (zona) => {
  test.each(CASOS)('%s', (_, momento, dia) => conZona(zona, () => {
    expect(diaArgentina(momento)).toBe(dia);
    expect(hoyArgentina(momento)).toBe(dia);
    expect(mesArgentina(momento)).toBe(dia.slice(0, 7));
    expect(diaArgentina({ toDate: () => momento })).toBe(dia); // Timestamp de Firestore
    expect(diaDe({ toDate: () => momento })).toBe(dia);
    expect(fechaPosteriorAHoy(dia, momento)).toBe(false);
    expect(fechaPosteriorAHoy(dia.slice(0, 8) + '99', momento)).toBe(true);
  }));

  test('hoyArgentina sin argumento usa la hora de ahora', () => conZona(zona, () => {
    expect(hoyArgentina()).toBe(diaArgentina(new Date()));
  }));

  test('deudaDesde: un contrato creado el último día del mes a las 22:30 de Argentina arranca ese mes', () => conZona(zona, () => {
    const creado = enArgentina(2026, 12, 31, 22, 30); // ya es 01/01 en UTC y en Madrid
    const c = { inicio: '2026-01-01', creadoEn: { toDate: () => creado } };
    expect(deudaDesde(c, '2027-01-05')).toBe('2026-12');
    const c2 = { inicio: '2026-01-01', creadoEn: { toDate: () => enArgentina(2026, 4, 30, 23, 59) } };
    expect(deudaDesde(c2, '2027-01-05')).toBe('2026-04');
  }));

  test('fecha y hora que se muestran son de Argentina', () => conZona(zona, () => {
    expect(fechaHoraArgentina({ toDate: () => enArgentina(2026, 12, 31, 22, 30) })).toBe('31/12/2026 22:30');
    expect(fechaHoraArgentina({ toDate: () => enArgentina(2027, 1, 1, 0, 5) })).toBe('1/1/2027 00:05');
  }));
});

describe('casos sin hora todavía', () => {
  test('diaDe y fechaHoraArgentina', () => {
    expect(diaDe(null)).toBe(null);
    expect(diaDe({})).toBe(null); // la hora del servidor todavía no llegó
    expect(diaArgentina(undefined)).toBe(null);
    expect(diaArgentina(new Date('x'))).toBe(null);
    expect(fechaHoraArgentina(null)).toBe(null);
    expect(fechaHoraArgentina({})).toBe(null);
  });
  test('un Date sigue sirviendo en diaDe', () => {
    expect(diaDe(enArgentina(2026, 12, 31, 22, 30))).toBe('2026-12-31');
  });
});

// Una sola cuenta de "hoy": nadie más calcula el día con la hora local de la computadora.
describe('en app/src no hay otra cuenta de "hoy" con la hora local', () => {
  const archivos = (dir) => readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    return statSync(ruta).isDirectory() ? archivos(ruta) : /\.(js|mjs)$/.test(n) ? [ruta] : [];
  });
  test('sin getFullYear, getMonth, getDate, getDay, getHours ni getMinutes locales', () => {
    const locales = /\.get(FullYear|Month|Date|Day|Hours|Minutes)\s*\(/; // getUTCDate etc. no coinciden
    const malos = archivos('src').filter((f) => locales.test(readFileSync(f, 'utf8')));
    expect(malos).toEqual([]);
  });
});
