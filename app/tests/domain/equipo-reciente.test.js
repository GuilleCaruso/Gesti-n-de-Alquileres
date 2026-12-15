import { describe, expect, it } from 'vitest';
import { leerRecientes, mismoMail, quitar, recordar } from '../../src/domain/equipo-reciente.js';

const u = (n) => ({ nombre: 'Persona ' + n, email: `p${n}@test.com` });

describe('usuarios de esta computadora', () => {
  it('el que entra queda primero y no se repite, sin importar mayúsculas', () => {
    const lista = recordar([u(1), u(2)], { nombre: 'Otra vez', email: 'P2@test.com' });
    expect(lista.map((x) => x.email)).toEqual(['P2@test.com', 'p1@test.com']);
    expect(lista[0].nombre).toBe('Otra vez');
  });
  it('se guardan hasta 5', () => {
    const lista = [1, 2, 3, 4, 5, 6].reduce((l, n) => recordar(l, u(n)), []);
    expect(lista.map((x) => x.email)).toEqual(['p6@test.com', 'p5@test.com', 'p4@test.com', 'p3@test.com', 'p2@test.com']);
  });
  it('solo quedan nombre y mail, venga lo que venga', () => {
    const lista = recordar([], { ...u(1), clave: 'secreta', token: 'abc', uid: 'x', rol: 'admin' });
    expect(lista).toEqual([u(1)]);
    expect(leerRecientes(JSON.stringify([{ ...u(2), clave: 'secreta' }]))).toEqual([u(2)]);
  });
  it('sin nombre queda el mail; sin mail no se guarda', () => {
    expect(recordar([], { email: ' p1@test.com ' })).toEqual([{ nombre: '', email: 'p1@test.com' }]);
    expect(recordar([u(1)], { nombre: 'Sin mail' })).toEqual([u(1)]);
  });
  it('lo guardado roto o raro no rompe la pantalla de ingreso', () => {
    for (const texto of [null, '', 'no es json', '{}', '"hola"', '[null, 3, "x", {"nombre":"a"}]']) expect(leerRecientes(texto)).toEqual([]);
  });
  it('quitar uno deja los demás', () => {
    expect(quitar([u(1), u(2), u(3)], 'P2@TEST.COM')).toEqual([u(1), u(3)]);
    expect(mismoMail('a@b.com', ' A@B.COM ')).toBe(true);
    expect(mismoMail(undefined, 'a@b.com')).toBe(false);
  });
});
