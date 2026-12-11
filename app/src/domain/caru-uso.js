// Hoja "Uso de Carmencita" del Resumen del mes (docs/caru.md, sección 12): sirve para decidir dónde ayudar más.
// Se calcula de los eventos y las tareas del mes; no se guarda nada.
import { diaDe, sumarDias } from './caru.js';
import { isoATexto, nextPeriodo } from './formato.js';

const DIA = 86400000;
const ms = (m) => (typeof m?.toMillis === 'function' ? m.toMillis() : m instanceof Date ? m.getTime() : 0);

// El mes según el calendario de Argentina (UTC-3): [desde, hasta).
export const limitesDelMes = (periodo) => [new Date(`${periodo}-01T03:00:00Z`), new Date(`${nextPeriodo(periodo)}-01T03:00:00Z`)];

function mediana(lista) {
  if (!lista.length) return null;
  const v = [...lista].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return Math.round((v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) * 10) / 10;
}

// Los eventos del mes, sin las respuestas que después se deshicieron.
function vigentes(eventos) {
  const out = [];
  for (const e of [...eventos].sort((a, b) => ms(a.en) - ms(b.en))) {
    if (e.tipo !== 'deshacer') { out.push(e); continue; }
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i].tareaId === e.tareaId && out[i].casoId === e.casoId && out[i].tipo === 'respuesta') { out.splice(i, 1); break; }
    }
  }
  return out;
}

// `casos`: los de esas tareas y eventos, y todos los abiertos.
export function usoDeCarmencita({ periodo, hoy, flujos, casos, tareas, eventos }) {
  const casoDe = new Map(casos.map((c) => [c.id, c]));
  const flujoDe = (id) => flujos.find((f) => f.id === id)?.nombre || id || '—';
  const delMes = (m) => !!m && String(diaDe(m)).startsWith(periodo);
  const filas = new Map();
  const filaDe = (casoId, pasoId) => {
    const caso = casoDe.get(casoId);
    if (!caso || !pasoId) return null;
    const clave = `${caso.flujoId}|${pasoId}`;
    if (!filas.has(clave)) {
      const orden = caso.pasos.findIndex((p) => p.id === pasoId);
      filas.set(clave, { flujo: flujoDe(caso.flujoId), paso: caso.pasos[orden]?.titulo || pasoId, orden, respondidas: 0, dias: [], reprogramaciones: 0, no: 0, ayudas: 0, textos: [] });
    }
    return filas.get(clave);
  };

  for (const t of tareas) {
    if (t.estado !== 'hecha' || !delMes(t.respondidaEn)) continue;
    const f = filaDe(t.casoId, t.pasoId);
    if (!f) continue;
    f.respondidas += 1;
    if (t.creadaEn) f.dias.push((ms(t.respondidaEn) - ms(t.creadaEn)) / DIA);
  }
  for (const e of vigentes(eventos.filter((x) => delMes(x.en)))) {
    if (!['respuesta', 'reprogramacion', 'pedidoAyuda'].includes(e.tipo)) continue;
    const f = filaDe(e.casoId, e.pasoId);
    if (!f) continue;
    if (e.tipo === 'pedidoAyuda') {
      f.ayudas += 1;
      if (e.valor) f.textos.push(e.valor);
      continue;
    }
    if (e.tipo === 'reprogramacion') f.reprogramaciones += 1;
    const dijo = e.tipo === 'reprogramacion' ? e.valor?.respuesta : e.valor;
    if (typeof dijo === 'string' && dijo.toLowerCase() === 'no') f.no += 1;
  }

  const pasos = [...filas.values()].sort((a, b) => a.flujo.localeCompare(b.flujo, 'es') || a.orden - b.orden)
    .map(({ dias, orden, ...f }) => ({ ...f, mediana: mediana(dias) }));
  const abiertos = casos.filter((c) => c.estado === 'abierto' && c.creadoEn && diaDe(c.creadoEn) < sumarDias(hoy, -14))
    .map((c) => ({ titulo: c.titulo, flujo: flujoDe(c.flujoId), arrancado: diaDe(c.creadoEn), dias: Math.round((new Date(hoy) - new Date(diaDe(c.creadoEn))) / DIA) }))
    .sort((a, b) => b.dias - a.dias || a.titulo.localeCompare(b.titulo, 'es'));
  return { pasos, abiertos };
}

// Para write-excel-file; null si no hay nada que contar.
export function hojaDeUso({ pasos, abiertos }) {
  if (!pasos.length && !abiertos.length) return null;
  return { sheet: 'Uso de Carmencita', data: [
    ['Flujo', 'Paso', 'Respondidas', 'Mediana de días', 'Reprogramaciones', 'Respuestas "No"', 'Pedidos de ayuda', 'Qué costó'],
    ...pasos.map((p) => [p.flujo, p.paso, p.respondidas, p.mediana, p.reprogramaciones, p.no, p.ayudas, p.textos.join(' | ')]),
    [''],
    ['Casos abiertos hace más de 14 días (a hoy)'],
    ['Caso', 'Flujo', 'Arrancado', 'Días'],
    ...abiertos.map((c) => [c.titulo, c.flujo, isoATexto(c.arrancado), c.dias]),
  ] };
}
