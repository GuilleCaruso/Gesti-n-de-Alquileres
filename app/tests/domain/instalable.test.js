// La app instalable en Chrome y Edge: manifiestos, íconos, versión de pruebas y nada guardado para usar sin conexión.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { estadoInstalacion } from '../../src/domain/instalar.js';
import { htmlPara } from '../../vite-instalable.js';

const app = (...p) => resolve(__dirname, '../..', ...p);
const manifest = (nombre) => JSON.parse(readFileSync(app('public', nombre), 'utf8'));
const medidasPng = (ruta) => {
  const b = readFileSync(app('public', ruta));
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
};

describe.each([
  ['manifest.webmanifest', 'Caruso Propiedades', 'Caruso'],
  ['manifest-pruebas.webmanifest', 'Caruso PRUEBAS', 'Caruso PRUEBAS'],
])('%s', (archivo, nombre, corto) => {
  test('se abre como programa, desde la app y con el color de la marca', () => {
    expect(manifest(archivo)).toMatchObject({ name: nombre, short_name: corto, display: 'standalone', start_url: '/', scope: '/', id: '/', lang: 'es', theme_color: '#004E3F' });
  });
  test('tiene íconos de 192 y 512, comunes y recortables, del tamaño que dice', () => {
    const iconos = manifest(archivo).icons;
    expect(iconos.map((i) => `${i.sizes} ${i.purpose}`).sort()).toEqual(['192x192 any', '192x192 maskable', '512x512 any', '512x512 maskable']);
    for (const i of iconos) expect(medidasPng(i.src.slice(1))).toBe(i.sizes);
  });
});

test('el de pruebas no comparte ningún ícono con el real', () => {
  const de = (a) => manifest(a).icons.map((i) => readFileSync(app('public', i.src.slice(1))).toString('base64'));
  const reales = de('manifest.webmanifest');
  for (const icono of de('manifest-pruebas.webmanifest')) expect(reales).not.toContain(icono);
});

describe('la página', () => {
  const html = readFileSync(app('index.html'), 'utf8');
  test('enlaza el manifiesto y el color', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest">');
    expect(html).toContain('<meta name="theme-color" content="#004E3F">');
  });
  test('en pruebas usa el manifiesto de pruebas; en la real, no se toca', () => {
    expect(htmlPara(html, 'pruebas')).toContain('href="/manifest-pruebas.webmanifest"');
    expect(htmlPara(html, 'pruebas')).not.toContain('"/manifest.webmanifest"');
    expect(htmlPara(html, undefined)).toBe(html);
  });
});

describe('sin copia guardada', () => {
  const archivos = (dir) => readdirSync(dir).flatMap((f) => (statSync(resolve(dir, f)).isDirectory() ? archivos(resolve(dir, f)) : [resolve(dir, f)]));
  test('no hay service worker', () => {
    for (const f of [...archivos(app('src')), app('index.html')]) expect(readFileSync(f, 'utf8')).not.toMatch(/serviceWorker|caches\.open/);
    expect(existsSync(app('public/sw.js'))).toBe(false);
  });
  test('el servidor obliga a preguntar siempre si hay una versión nueva', () => {
    const { hosting } = JSON.parse(readFileSync(app('../firebase.json'), 'utf8'));
    const cache = hosting.headers.flatMap((h) => h.headers.filter((x) => x.key.toLowerCase() === 'cache-control').map((x) => [h.source, x.value]));
    expect(cache).toEqual([['**', 'no-cache']]);
  });
});

describe('qué muestra Configuración', () => {
  test('el botón solo si el navegador lo ofrece y no está instalada', () => {
    expect(estadoInstalacion({ hayAviso: true, instalada: false })).toBe('boton');
    expect(estadoInstalacion({ hayAviso: false, instalada: false })).toBe('explicar');
    expect(estadoInstalacion({ hayAviso: true, instalada: true })).toBe('instalada');
    expect(estadoInstalacion({ hayAviso: false, instalada: true })).toBe('instalada');
  });
});
