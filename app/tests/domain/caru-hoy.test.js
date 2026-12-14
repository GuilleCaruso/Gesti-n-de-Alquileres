// Carmencita: lo que se ve en "Hoy", la memoria de ventas al responder y los flujos de la versión 1.
import { describe, expect, test } from 'vitest';
import {
  agruparHoy, diaYFecha, esMia, iniciarCaso, paraHoy, pideFecha, responder, respuestasDeCaso, rutaDelEnlace, textoRespuesta,
} from '../../src/domain/caru.js';
import { armarFlujo, cambiaronResponsables, cambiarResponsables, FLUJOS_V1, responsableActual, responsablePorDefecto } from '../../src/domain/caru-flujos.js';

const admin = { uid: 'a1', nombre: 'Admin Uno', rol: 'admin', activo: true };
const emp = { uid: 'e1', nombre: 'Empleada Uno', rol: 'empleado', activo: true };
const usuarios = [admin, emp];
const grupos = { administracion: { nombre: 'Administración', miembros: ['e1'] } };
const HOY = '2026-12-14';
const t = (id, extra) => ({ id, estado: 'pendiente', responsableUid: 'e1', grupo: null, soloAdmin: false, vence: HOY, hora: null, atrasada: false, ...extra });

describe('Hoy', () => {
  test('separa atrasadas, de hoy y próximos 7 días, ordenadas por fecha y hora', () => {
    const r = agruparHoy([
      t('d', { vence: '2026-12-16' }), t('c', { vence: HOY, hora: '16:00' }), t('b', { vence: HOY, hora: '09:00' }),
      t('a', { vence: '2026-12-10' }), t('e', { vence: HOY, atrasada: true }), t('f', { vence: '2026-12-22' }), t('g', { estado: 'hecha' }),
    ], HOY);
    expect(r.atrasadas.map((x) => x.id)).toEqual(['a', 'e']);
    expect(r.hoy.map((x) => x.id)).toEqual(['b', 'c']);
    expect(r.proximas.map((x) => x.id)).toEqual(['d']); // el 22 queda fuera de los 7 días
  });
  test('lo que vence mañana nunca está atrasado, aunque se haya creado tarde un domingo; el lunes sí', () => {
    const lista = [t('tarde', { vence: '2026-12-14', atrasada: true }), t('lunes', { vence: '2026-12-14' })];
    const domingo = agruparHoy(lista, '2026-12-13');
    expect(domingo.atrasadas).toEqual([]);
    expect(domingo.proximas.map((x) => x.id)).toEqual(['lunes', 'tarde']);
    expect(paraHoy(lista, emp, grupos, '2026-12-13')).toEqual([]);
    const lunes = agruparHoy(lista, '2026-12-14');
    expect(lunes.atrasadas.map((x) => x.id)).toEqual(['tarde']);
    expect(lunes.hoy.map((x) => x.id)).toEqual(['lunes']);
  });
  test('el día en que se crea una tarea anunciada se lee con su nombre', () => {
    expect(diaYFecha('2026-12-14')).toBe('lunes 14/12');
    expect(diaYFecha('2027-04-11')).toBe('domingo 11/04');
  });
  test('son mías las que tengo a mi nombre y las libres de mi grupo', () => {
    expect(esMia(t('a'), emp, grupos)).toBe(true);
    expect(esMia(t('a', { responsableUid: 'a1' }), emp, grupos)).toBe(false);
    expect(esMia(t('a', { responsableUid: null, grupo: 'administracion' }), emp, grupos)).toBe(true);
    expect(esMia(t('a', { responsableUid: null, grupo: 'administracion' }), admin, grupos)).toBe(false);
  });
  test('el número del menú cuenta las mías que vencen hasta hoy', () => {
    const lista = [t('a', { vence: '2026-12-01' }), t('b'), t('c', { vence: '2026-12-15' }), t('d', { responsableUid: 'a1' }), t('e', { estado: 'hecha' })];
    expect(paraHoy(lista, emp, grupos, HOY).map((x) => x.id)).toEqual(['a', 'b']);
  });
});

const flujoV1 = (id, responsable) => armarFlujo(FLUJOS_V1.find((f) => f.id === id), responsable);
const arranca = (id, extra = {}) => {
  const r = iniciarCaso({ flujo: flujoV1(id), casoId: 'k1', usuario: emp, usuarios, hoy: HOY, origen: { tipo: 'manual' }, ...extra });
  return { caso: { id: 'k1', creadoPor: 'e1', ...r.caso }, tarea: { id: 't1', ...r.tarea } };
};

// Recorre un flujo respondiendo cada paso; devuelve lo que quedó.
function recorrer(id, valores, extra = {}) {
  let { caso, tarea } = arranca(id, extra);
  const eventos = [];
  const pasos = [];
  let n = 1;
  let ultimo;
  for (const [pasoEsperado, valor, mas] of valores) {
    expect(tarea.pasoId).toBe(pasoEsperado);
    pasos.push(tarea);
    ultimo = responder({ caso, tarea, valor, usuario: admin, usuarios, grupos, hoy: tarea.vence, eventos, finContrato: extra.finContrato, ...(mas || {}) });
    eventos.push({ ...ultimo.evento, en: n });
    if (ultimo.siguiente) tarea = { id: 't' + (++n), ...ultimo.siguiente };
    else tarea = { ...tarea, ...ultimo.cambiosTarea };
  }
  return { caso, tarea, ultimo, pasos, eventos };
}

describe('memoria de ventas al responder', () => {
  test('el Pedido arma la ficha del lead y le pone la dirección al título del caso', () => {
    const c = arranca('tasacion');
    const r = responder({ ...c, valor: { direccion: 'Calle Uno 100', nombre: 'Persona', telefono: '11 0000-0000', tipo: 'Casa', motivo: 'venta' }, usuario: emp, usuarios, grupos, hoy: HOY });
    expect(r.lead).toEqual({ direccion: 'Calle Uno 100', contacto: { nombre: 'Persona', telefono: '11 0000-0000' }, motivo: 'venta' });
    expect(r.titulo).toBe('Tasación – Calle Uno 100');
  });
  test('un paso sin crearLead no toca la ficha', () => {
    const c = arranca('reparacion');
    const r = responder({ ...c, valor: 'Pérdida en el baño', usuario: admin, usuarios, grupos, hoy: HOY });
    expect(r.lead).toBeNull();
    expect(r.titulo).toBeNull();
  });
});

describe('flujos de la versión 1', () => {
  test('son datos sin nombres ni UID, con ids de paso únicos y destinos que existen', () => {
    expect(FLUJOS_V1.map((f) => f.id)).toEqual(['tasacion', 'renovacion', 'reparacion', 'avisos', 'aumentos', 'deudores', 'arca', 'liquidaciones']);
    for (const def of FLUJOS_V1) {
      const f = armarFlujo(def);
      const ids = f.pasos.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      const destinos = f.pasos.flatMap((p) => [p.si, p.no, p.luego, p.reintentos?.alAgotar, ...(p.opciones || []).map((o) => o.destino)]).filter(Boolean);
      destinos.filter((d) => d.accion === 'ir').forEach((d) => expect(ids).toContain(d.paso));
      expect(f).not.toHaveProperty('responsablePorDefecto');
      f.pasos.forEach((p) => expect(['usuario']).not.toContain(p.responsable.tipo));
      expect(f.soloAdmin).toBe(false);
    }
  });
  test('responsables por defecto: tasación y ARCA el administrador; renovación, reparación y las mensuales el grupo', () => {
    const por = Object.fromEntries(FLUJOS_V1.map((f) => [f.id, responsablePorDefecto(f).tipo]));
    expect(por).toEqual({ tasacion: 'admin', renovacion: 'grupo', reparacion: 'grupo', avisos: 'admin', aumentos: 'grupo', deudores: 'grupo', arca: 'admin', liquidaciones: 'grupo' });
  });
  test('el responsable elegido va a todos los pasos, salvo el Pedido (quien arranca) y quien va a la firma', () => {
    const tas = flujoV1('tasacion', { tipo: 'usuario', valor: 'e1' });
    expect(tas.pasos[0].responsable).toEqual({ tipo: 'iniciador' });
    expect(tas.pasos[1].responsable).toEqual({ tipo: 'usuario', valor: 'e1' });
    expect(armarFlujo(FLUJOS_V1[0], null, { tipo: 'admin' }).pasos[0].responsable).toEqual({ tipo: 'admin' });
    const ren = flujoV1('renovacion');
    expect(ren.pasos.find((p) => p.id === 'firmaron').responsable).toEqual({ tipo: 'respuesta', valor: 'quienFirma' });
    expect(ren.pasos.find((p) => p.id === 'inspeccion').responsable).toEqual({ tipo: 'respuesta', valor: 'quienEntrega' });
    expect(flujoV1('aumentos', { tipo: 'admin' }).recurrencia).toEqual({ frecuencia: 'mensual', dia: 25, responsable: { tipo: 'admin' } });
  });
  test('recurrencias: lunes, día 11 y 25; liquidaciones a mano', () => {
    const rec = Object.fromEntries(FLUJOS_V1.filter((f) => f.arranque === 'recurrente').map((f) => [f.id, [f.recurrencia.frecuencia, f.recurrencia.dia]]));
    expect(rec).toEqual({ avisos: ['semanal', 1], aumentos: ['mensual', 25], deudores: ['mensual', 11], arca: ['mensual', 25] });
    expect(FLUJOS_V1.find((f) => f.id === 'liquidaciones').arranque).toBe('manual');
  });
  test('Aumentos del mes siguiente es un solo checklist, con el punto de los manuales y su enlace', () => {
    const [p, ...mas] = flujoV1('aumentos').pasos;
    expect(mas).toEqual([]);
    expect(p.tipo).toBe('checklist');
    expect(p.items).toContain('Actualizar a mano los contratos que no entran en Actualizar todos');
    expect(rutaDelEnlace(p.enlace, {})).toBe('#/aumentos?filtro=proximo');
  });
  test('una reparación entera: de la causa a "Resuelto"', () => {
    const r = recorrer('reparacion', [
      ['causa', 'Pérdida en el baño'],
      ['visita', { tecnico: 'Plomero', fecha: '2026-12-17' }],
      ['presupuesto', 50000],
      ['aprobo', 'Sí'],
      ['terminado', 'si'],
      ['arreglado', true],
    ], { arregloId: 'ar1' });
    expect(r.ultimo.cierre).toEqual({ resultado: 'Resuelto' });
    expect(r.pasos.find((p) => p.pasoId === 'presupuesto').vence).toBe('2026-12-17');
  });
  test('una tasación sin respuesta termina como lead inactivo tras 3 seguimientos', () => {
    const base = [
      ['pedido', { direccion: 'Calle Uno 100', nombre: 'Persona' }],
      ['visita', { fecha: '2026-12-16', hora: '10:00' }],
      ['hecha', 'si'],
      ['datos', { m2cubiertos: '80', valor: '100000' }],
      ['informe', 'si'],
      ['enviada', 'si'],
      ['respondio', 'no'], ['respondio', 'no'], ['respondio', 'no'],
    ];
    const r = recorrer('tasacion', base);
    expect(r.ultimo.cierre).toEqual({ resultado: 'Sin respuesta', lead: 'inactivo' });
    expect(r.pasos[2]).toMatchObject({ vence: '2026-12-16', hora: '10:00' }); // ¿Se hizo la visita?
    expect(r.pasos[6].vence).toBe('2026-12-21'); // respuesta del propietario: 3 días después del envío
  });
  test('tasación aceptada: lead convertido', () => {
    const r = recorrer('tasacion', [
      ['pedido', { direccion: 'D', nombre: 'N' }], ['visita', { fecha: '2026-12-16', hora: '10:00' }], ['hecha', 'si'], ['datos', { estado: 'Bueno' }],
      ['informe', 'si'], ['enviada', 'si'], ['respondio', 'si'], ['decidio', 'Trabaja con nosotros'],
    ]);
    expect(r.ultimo.cierre).toEqual({ resultado: 'Aceptada', lead: 'convertido' });
  });
  test('renovación aceptada: papeles hasta "Renovado"; la firma la ve quien va', () => {
    const r = recorrer('renovacion', [
      ['renueva', 'si'], ['precio', 120000], ['acepta', 'si'], ['redactado', 'si'], ['firma', { fecha: '2027-02-10', hora: '17:00' }], ['quienFirma', 'e1'],
      ['firmaron', 'si'], ['registrar', true], ['avisados', 'si'],
    ], { finContrato: '2027-03-01', contractId: 'c1' });
    expect(r.ultimo.cierre).toEqual({ resultado: 'Renovado' });
    expect(r.pasos[0].vence).toBe('2026-12-31'); // 60 días antes del fin
    expect(r.pasos.find((p) => p.pasoId === 'firmaron')).toMatchObject({ vence: '2027-02-10', hora: '17:00', responsableUid: 'e1' });
  });
  test('si no renueva, sigue por la entrega de llaves', () => {
    const r = recorrer('renovacion', [
      ['renueva', 'no'], ['entrega', { fecha: '2027-03-01', hora: '10:00' }], ['quienEntrega', 'e1'], ['inspeccion', 'Buen estado'],
      ['lecturas', { luz: '100', gas: '200', agua: '300' }], ['llaves', 'si'], ['pendientes', ''], ['finalizar', true],
    ], { finContrato: '2027-03-01', contractId: 'c1' });
    expect(r.ultimo.cierre).toEqual({ resultado: 'Entregado' });
  });
  test('deshacer un "No" que fue recordatorio descarta esa respuesta', () => {
    const eventos = [
      { tipo: 'respuesta', tareaId: 't1', pasoId: 'a', valor: 'no', en: 1 },
      { tipo: 'deshacer', tareaId: 't1', pasoId: 'a', en: 2 },
    ];
    expect(respuestasDeCaso(eventos)).toEqual({});
  });
});

describe('pantalla', () => {
  test('solo las respuestas que mandan a reprogramar piden fecha', () => {
    const paso = (id) => flujoV1('tasacion').pasos.find((p) => p.id === id);
    expect(pideFecha(paso('hecha'), {}, 'no')).toBe(true);
    expect(pideFecha(paso('hecha'), {}, 'si')).toBe(false);
    expect(pideFecha(paso('informe'), {}, 'no')).toBe(false); // es un recordatorio
    expect(pideFecha(paso('respondio'), { intento: 0 }, 'no')).toBe(false); // reintento
  });
  test('cambiar responsables no toca el Pedido (salvo que se elija) ni quien va a la firma, y sube la versión', () => {
    const e1 = { tipo: 'usuario', valor: 'e1' };
    const ren = cambiarResponsables({ id: 'renovacion', ...flujoV1('renovacion'), actualizadoPor: 'x', actualizadoEn: 1 }, e1);
    expect(ren.version).toBe(2);
    expect(ren).not.toHaveProperty('actualizadoEn');
    expect(ren.pasos.find((p) => p.id === 'renueva').responsable).toEqual(e1);
    expect(ren.pasos.find((p) => p.id === 'firmaron').responsable).toEqual({ tipo: 'respuesta', valor: 'quienFirma' });
    expect(responsableActual(ren)).toEqual(e1);
    const tas = cambiarResponsables(flujoV1('tasacion'), e1);
    expect(tas.pasos[0].responsable).toEqual({ tipo: 'iniciador' });
    expect(cambiarResponsables(flujoV1('tasacion'), e1, { tipo: 'admin' }).pasos[0].responsable).toEqual({ tipo: 'admin' });
    expect(cambiarResponsables(flujoV1('aumentos'), e1).recurrencia).toEqual({ frecuencia: 'mensual', dia: 25, responsable: e1 });
  });
});

describe('guardar solo lo que cambió', () => {
  test('elegir lo mismo no cuenta como cambio, aunque la base devuelva las claves en otro orden', () => {
    const grupo = { valor: 'administracion', tipo: 'grupo' };
    const ren = flujoV1('renovacion');
    expect(cambiaronResponsables(ren, cambiarResponsables(ren, grupo))).toBe(false);
    expect(cambiaronResponsables(ren, cambiarResponsables(ren, { tipo: 'admin' }))).toBe(true);
  });
});

describe('flujo incompleto', () => {
  test('un paso sin responsable no rompe la lista de flujos', () => {
    expect(responsableActual({ pasos: [{ id: 'a' }] })).toBeNull();
  });
});

describe('textos y enlaces', () => {
  test('cada respuesta se lee en castellano', () => {
    const paso = (tipo, extra) => ({ tipo, ...extra });
    expect(textoRespuesta(paso('sino'), 'si', usuarios)).toBe('Sí');
    expect(textoRespuesta(paso('tilde'), true, usuarios)).toBe('Hecho');
    expect(textoRespuesta(paso('usuario'), 'e1', usuarios)).toBe('Empleada Uno');
    expect(textoRespuesta(paso('fecha'), '2026-12-16', usuarios)).toBe('16/12/2026');
    expect(textoRespuesta(paso('fechaHora'), { fecha: '2026-12-16', hora: '10:00' }, usuarios)).toBe('16/12/2026 10:00');
    expect(textoRespuesta(paso('monto'), 120000, usuarios)).toBe('$ 120.000');
    expect(textoRespuesta(paso('formulario', { campos: [{ id: 'luz', etiqueta: 'Luz' }, { id: 'dia', etiqueta: 'Día', tipo: 'fecha' }] }), { luz: '10', dia: '2026-12-16' }, usuarios)).toBe('Luz: 10 · Día: 16/12/2026');
    expect(textoRespuesta(paso('checklist'), ['a', 'b'], usuarios)).toBe('a · b');
    expect(textoRespuesta(paso('texto'), null, usuarios)).toBe('(sin respuesta)');
  });
  test('a dónde lleva el enlace de un paso', () => {
    expect(rutaDelEnlace({ modulo: 'contratos' }, { propertyId: 'p1' })).toBe('#/propiedades/p1?tab=contrato');
    expect(rutaDelEnlace({ modulo: 'contratos' }, {})).toBe('#/contratos');
    expect(rutaDelEnlace({ modulo: 'arreglos' }, {})).toBe('#/arreglos');
  });
});
