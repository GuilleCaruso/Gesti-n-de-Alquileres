// Editor de flujos de Carmencita (docs/caru.md, secciones 6, 10 y 11): validar y preparar lo que se guarda.
import { describe, expect, test } from 'vitest';
import { cambiarTipo, moverPaso, nuevoFlujo, nuevoPaso, prepararFlujo, quitarPaso, validarFlujo } from '../../src/domain/caru-editor.js';
import { armarFlujo, cambiarResponsables, FLUJOS_V1 } from '../../src/domain/caru-flujos.js';

const usuarios = [{ uid: 'a1', nombre: 'Admin', rol: 'admin', activo: true }, { uid: 'e1', nombre: 'Emp', rol: 'empleado', activo: true },
  { uid: 'e9', nombre: 'Ex', rol: 'empleado', activo: false }];
const ADMIN = { tipo: 'admin' };
const fin = { accion: 'terminar', resultado: 'Hecho' };
const ir = (paso) => ({ accion: 'ir', paso });
const paso = (id, tipo = 'texto', extra = {}) => ({ id, titulo: 'Paso ' + id, pregunta: `¿${id}?`, tipo, responsable: ADMIN, plazo: { dias: 0, desde: 'pasoAnterior' },
  ...(tipo === 'sino' ? { si: fin, no: fin } : tipo === 'opciones' ? { opciones: [{ valor: 'A', destino: fin }, { valor: 'B', destino: fin }] } : { luego: fin }), ...extra });
const flujo = (pasos = [paso('a')], extra = {}) => ({ id: 'f1', nombre: 'Prueba', descripcion: '', activo: true, soloAdmin: false, arranque: 'manual', version: 1, pasos, ...extra });
const errores = (f) => validarFlujo(f, { usuarios }).errores.join(' | ');
const v1 = (id) => { const d = FLUJOS_V1.find((x) => x.id === id); return { id, ...armarFlujo(d) }; };

describe('validar un flujo', () => {
  test('los 8 flujos de la versión 1 pasan sin errores ni avisos', () => {
    for (const d of FLUJOS_V1) expect([d.id, validarFlujo(v1(d.id), { usuarios })]).toEqual([d.id, { errores: [], avisos: [] }]);
  });

  test('nombre, cantidad de pasos, título y pregunta', () => {
    expect(errores(flujo([paso('a')], { nombre: ' ' }))).toMatch('nombre');
    expect(errores(flujo([]))).toMatch('al menos un paso');
    expect(errores(flujo(Array.from({ length: 41 }, (_, i) => paso('p' + i))))).toMatch('40');
    expect(errores(flujo([paso('a', 'texto', { titulo: '' })]))).toMatch('título');
    expect(errores(flujo([paso('a', 'texto', { pregunta: '  ' })]))).toMatch('pregunta');
    expect(errores(flujo([paso('a'), paso('a')]))).toMatch('repetido');
  });

  test('cada tipo con sus datos', () => {
    expect(errores(flujo([paso('a', 'cualquiera')]))).toMatch('tipo');
    expect(errores(flujo([paso('a', 'checklist', { items: [] })]))).toMatch('punto');
    expect(errores(flujo([paso('a', 'checklist', { items: ['x', 'x'] })]))).toMatch('repetido');
    expect(errores(flujo([paso('a', 'formulario', { campos: [] })]))).toMatch('campo');
    expect(errores(flujo([paso('a', 'formulario', { campos: [{ id: 'c1', etiqueta: '', tipo: 'texto' }] })]))).toMatch('nombre del campo');
    expect(errores(flujo([paso('a', 'opciones', { opciones: [{ valor: 'A', destino: fin }] })]))).toMatch('dos opciones');
    expect(errores(flujo([paso('a', 'opciones', { opciones: [{ valor: 'A', destino: fin }, { valor: ' A ', destino: fin }] })]))).toMatch('repetida');
    expect(errores(flujo([paso('a', 'formulario', { crearLead: true, campos: [{ id: 'direccion', etiqueta: 'Dirección', tipo: 'texto', obligatorio: false }] })]))).toMatch('Dirección');
  });

  test('todo destino completo y cada "ir a" a un paso que existe', () => {
    expect(errores(flujo([paso('a', 'sino', { no: undefined })]))).toMatch('"No"');
    expect(errores(flujo([paso('a', 'texto', { luego: undefined })]))).toMatch('falta qué hacer');
    expect(errores(flujo([paso('a', 'texto', { luego: ir('zzz') })]))).toMatch('no existe');
    expect(errores(flujo([paso('a', 'sino', { si: { accion: 'terminar', resultado: ' ' } })]))).toMatch('resultado');
    expect(errores(flujo([paso('a', 'sino', { no: { accion: 'recordatorio', dias: 0 } })]))).toMatch('cuántos días');
    expect(errores(flujo([paso('a', 'texto', { luego: { accion: 'recordatorio', dias: 2 } })]))).toMatch('solo en');
    expect(errores(flujo([paso('a', 'monto', { luego: { accion: 'reprogramar' } })]))).toMatch('solo en');
    expect(errores(flujo([paso('a', 'sino', { si: { accion: 'terminar', resultado: 'x', lead: 'otro' } })]))).toMatch('lead');
  });

  test('reintentos: solo sí/no, con máximo, días y qué hacer al agotarlos', () => {
    const r = (x) => flujo([paso('a', 'sino', { no: undefined, reintentos: { max: 3, cadaDias: 3, alAgotar: fin, ...x } })]);
    expect(errores(r({}))).toBe('');
    expect(errores(r({ max: 0 }))).toMatch('reintentos');
    expect(errores(r({ cadaDias: 0 }))).toMatch('reintentos');
    expect(errores(r({ alAgotar: undefined }))).toMatch('falta qué hacer');
    expect(errores(r({ alAgotar: { accion: 'recordatorio', dias: 1 } }))).toMatch('agotarse');
  });

  test('desde cada paso se tiene que poder llegar a un final', () => {
    expect(errores(flujo([paso('a', 'texto', { luego: ir('b') }), paso('b', 'texto', { luego: ir('a') })]))).toMatch('nunca');
    expect(errores(flujo([paso('a', 'sino', { si: { accion: 'reprogramar' }, no: { accion: 'reprogramar' } })]))).toMatch('nunca');
  });

  test('un paso inalcanzable avisa, no bloquea', () => {
    const r = validarFlujo(flujo([paso('a'), paso('b')]), { usuarios });
    expect(r.errores).toEqual([]);
    expect(r.avisos.join()).toMatch('Paso b');
  });

  test('responsables coherentes con el arranque', () => {
    const con = (responsable, extra) => flujo([paso('a', 'texto', { responsable })], extra);
    const semanal = { arranque: 'recurrente', recurrencia: { frecuencia: 'semanal', dia: 1, responsable: ADMIN } };
    expect(errores(con({ tipo: 'iniciador' }))).toBe('');
    expect(errores(con({ tipo: 'iniciador' }, semanal))).toMatch('Quien lo arranca');
    expect(errores(con({ tipo: 'iniciador' }, { arranque: 'renovacion' }))).toMatch('Quien lo arranca');
    expect(errores(con({ tipo: 'usuario', valor: 'e9' }))).toMatch('usuario activo');
    expect(errores(con({ tipo: 'grupo', valor: 'otro' }))).toMatch('grupo');
    expect(errores(con({ tipo: 'respuesta', valor: 'zzz' }))).toMatch('elegido');
    expect(errores(flujo([paso('a', 'texto', { luego: ir('b') }), paso('b', 'texto', { responsable: { tipo: 'respuesta', valor: 'a' } })]))).toMatch('elegido');
    expect(errores(con(undefined))).toMatch('responsable');
  });

  test('"Solo lo ve el administrador": solo a mano y con todos los pasos del administrador', () => {
    expect(errores(flujo([paso('a')], { soloAdmin: true }))).toBe('');
    expect(errores(flujo([paso('a')], { soloAdmin: true, arranque: 'recurrente', recurrencia: { frecuencia: 'mensual', dia: 1, responsable: ADMIN } }))).toMatch('a mano');
    expect(errores(flujo([paso('a', 'texto', { responsable: { tipo: 'usuario', valor: 'e1' } })], { soloAdmin: true }))).toMatch('administrador');
  });

  test('plazo: fin de contrato solo en renovación; la respuesta tiene que ser de un paso con fecha', () => {
    const con = (plazo, extra) => flujo([paso('a', 'texto', { plazo })], extra);
    expect(errores(con({ dias: -45, desde: 'finContrato' }))).toMatch('contrato');
    expect(errores(con({ dias: -45, desde: 'finContrato' }, { arranque: 'renovacion' }))).toBe('');
    expect(errores(con({ dias: -1, desde: 'pasoAnterior' }))).toMatch('días');
    expect(errores(con({ dias: 1.5, desde: 'pasoAnterior' }))).toMatch('días');
    expect(errores(con({ dias: 0, desde: 'respuesta:zzz' }))).toMatch('fecha');
    expect(errores(flujo([paso('a', 'texto', { luego: ir('b') }), paso('b', 'texto', { plazo: { dias: 0, desde: 'respuesta:a' } })]))).toMatch('fecha');
  });

  test('recurrencia completa', () => {
    const con = (recurrencia) => flujo([paso('a')], { arranque: 'recurrente', recurrencia });
    expect(errores(con(undefined))).toMatch('cada cuánto');
    expect(errores(con({ frecuencia: 'semanal', dia: 8, responsable: ADMIN }))).toMatch('día');
    expect(errores(con({ frecuencia: 'mensual', dia: 29, responsable: ADMIN }))).toMatch('día');
    expect(errores(con({ frecuencia: 'mensual', dia: 28 }))).toMatch('responsable');
    expect(errores(con({ frecuencia: 'mensual', dia: 28, responsable: ADMIN }))).toBe('');
  });
});

describe('editar sin perder nada', () => {
  test('"Quién se ocupa" no pisa al Pedido ni a quien se elige en el caso', () => {
    const grupo = { tipo: 'grupo', valor: 'administracion' };
    expect(cambiarResponsables(v1('tasacion'), grupo).pasos[0].responsable).toEqual({ tipo: 'iniciador' });
    const ren = cambiarResponsables(v1('renovacion'), { tipo: 'usuario', valor: 'e1' });
    expect(ren.pasos.find((p) => p.id === 'firmaron').responsable).toEqual({ tipo: 'respuesta', valor: 'quienFirma' });
  });

  test('preparar conserva lo que el editor no muestra', () => {
    const tas = prepararFlujo(v1('tasacion'));
    expect(tas.pasos[0].crearLead).toBe(true);
    expect(tas.pasos[0].campos.map((c) => c.id)).toEqual(['direccion', 'nombre', 'telefono', 'tipo', 'motivo']);
    expect(prepararFlujo(v1('aumentos')).pasos[0].enlace).toEqual({ modulo: 'aumentos', filtro: 'manuales' });
  });

  test('preparar deja cada flujo de la versión 1 igual que estaba', () => {
    for (const d of FLUJOS_V1) {
      const { id, version, ...esperado } = v1(d.id);
      expect([id, prepararFlujo(v1(d.id))]).toEqual([id, esperado]);
    }
  });

  test('preparar limpia lo que no va con el tipo y no guarda id, versión ni firma', () => {
    const f = prepararFlujo(flujo([paso('a', 'texto', { si: fin, no: fin, items: ['x'], opciones: [], campos: [], crearLead: true, reintentos: { max: 1, cadaDias: 1, alAgotar: fin }, titulo: '  T ' })],
      { nombre: ' N ', recurrencia: { frecuencia: 'mensual', dia: 1, responsable: ADMIN }, actualizadoPor: 'x', actualizadoEn: 1 }));
    expect(Object.keys(f)).not.toEqual(expect.arrayContaining(['id']));
    expect(f).toEqual({ nombre: 'N', descripcion: '', activo: true, soloAdmin: false, arranque: 'manual', pasos: [{ id: 'a', titulo: 'T', pregunta: '¿a?', tipo: 'texto', responsable: ADMIN, plazo: { dias: 0, desde: 'pasoAnterior' }, luego: fin }] });
  });

  test('flujo y paso nuevos: ids que no pisan ni reviven referencias', () => {
    const f = nuevoFlujo();
    expect(f.arranque).toBe('manual');
    expect(f.pasos).toHaveLength(1);
    const g = flujo([paso('p1', 'texto', { luego: ir('p2') })]);
    expect(nuevoPaso(g).id).toBe('p3');
    expect(nuevoPaso(g).responsable).toEqual(ADMIN);
  });

  test('cambiar el tipo deja el paso con lo que ese tipo necesita', () => {
    const p = cambiarTipo(paso('a', 'texto', { enlace: { modulo: 'gastos' } }), 'opciones');
    expect(p.opciones).toHaveLength(2);
    expect(p.luego).toBeUndefined();
    expect(p.enlace).toEqual({ modulo: 'gastos' });
    expect(cambiarTipo(p, 'checklist').items).toEqual([]);
    expect(cambiarTipo(p, 'formulario').campos).toHaveLength(1);
  });

  test('mover y quitar pasos', () => {
    const f = flujo([paso('a'), paso('b'), paso('c')]);
    expect(moverPaso(f, 'c', -1).pasos.map((p) => p.id)).toEqual(['a', 'c', 'b']);
    expect(moverPaso(f, 'a', -1).pasos.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(quitarPaso(f, 'b').pasos.map((p) => p.id)).toEqual(['a', 'c']);
  });
});
