// El calendario de Carmencita (Hoy y el panel): cómo se agrupan y se pintan las tareas. Solo cálculo, no guarda nada.
import { estaAtrasada, sumarDias } from './caru.js';

// El rojo es de las atrasadas y el naranja del botón principal: no están en la paleta. Los valores, en tema.css.
export const COLORES = ['azul', 'violeta', 'verde', 'turquesa', 'magenta', 'oliva', 'marron', 'pizarra'];
const TIPOS = {
  deudores: ['azul', 'revisión de deudores', 'revisiones de deudores'],
  renovacion: ['violeta', 'renovación', 'renovaciones'],
  aumentos: ['verde', 'tarea de aumentos', 'tareas de aumentos'],
  avisos: ['turquesa', 'revisión de avisos', 'revisiones de avisos'],
  arca: ['magenta', 'facturación ARCA', 'facturaciones ARCA'],
  tasacion: ['oliva', 'tasación', 'tasaciones'],
  reparacion: ['marron', 'reparación', 'reparaciones'],
  liquidaciones: ['pizarra', 'liquidación', 'liquidaciones'],
};

// Un flujo creado en el editor recibe uno según su id (siempre el mismo), menos el azul de deudores.
export function colorDe(flujoId) {
  if (TIPOS[flujoId]) return TIPOS[flujoId][0];
  const suma = [...String(flujoId)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return COLORES[1 + (suma % (COLORES.length - 1))];
}

export function nombreDelTipo(flujoId, n, flujo) {
  const t = TIPOS[flujoId];
  if (t) return `${n} ${n === 1 ? t[1] : t[2]}`;
  return `${n} ${n === 1 ? 'tarea' : 'tareas'} de ${flujo?.nombre || 'Carmencita'}`;
}

// ---------- desde cuándo está atrasada ----------
// Lunes de una semana "aaaa-Wss": el 4 de enero siempre está en la semana 1.
function lunesDeSemana(anio, semana) {
  return sumarDias(diasDeLaSemana(`${anio}-01-04`)[0], (semana - 1) * 7);
}
function diaDelFlujo(casoId, recurrencia) {
  if (recurrencia?.frecuencia === 'mensual') {
    const m = casoId.match(/_(\d{4}-\d{2})$/);
    return m ? `${m[1]}-${String(recurrencia.dia).padStart(2, '0')}` : null;
  }
  if (recurrencia?.frecuencia === 'semanal') {
    const m = casoId.match(/_(\d{4})-W(\d{2})$/);
    return m ? sumarDias(lunesDeSemana(m[1], Number(m[2])), recurrencia.dia - 1) : null;
  }
  return null;
}

// La fecha en que se tenía que disparar. Una tarea creada tarde guarda en `vence` el día en que se creó: la original
// se calcula del id del caso (período o fin del contrato). Si no se puede saber, queda `vence`.
export function atrasadaDesde(t, caso, flujo) {
  if (!t.atrasada || t.reprogramaciones) return t.vence;
  const paso = caso?.pasos?.find((p) => p.id === t.pasoId);
  let original = null;
  if (paso?.plazo?.desde === 'finContrato') {
    const fin = caso.origen?.tipo === 'renovacion' && t.casoId.match(/_(\d{4}-\d{2}-\d{2})$/);
    if (fin) original = sumarDias(fin[1], paso.plazo.dias || 0);
  } else if (caso?.origen?.tipo === 'recurrente' && !t.anteriorId) {
    original = diaDelFlujo(t.casoId, flujo?.recurrencia);
  }
  return original && original < t.vence ? original : t.vence;
}

// ---------- agrupación ----------
// Una tarjeta por tipo (flujo), responsable (o grupo sin tomar) y día; aparte las atrasadas y las que todavía no existen.
export function agrupar(tareas, { hoy, casos, flujos = [] }) {
  const grupos = new Map();
  for (const t of tareas) {
    if (t.estado !== 'pendiente') continue;
    const caso = casos.get(t.casoId);
    const flujoId = t.flujoId || caso?.flujoId || '';
    const anticipada = !!t.seCrea;
    const atrasada = !anticipada && estaAtrasada(t, hoy);
    const dia = atrasada ? atrasadaDesde(t, caso, flujos.find((f) => f.id === flujoId)) : t.vence;
    const clave = [atrasada ? 'a' : anticipada ? 'p' : 'd', flujoId, t.responsableUid || 'g:' + t.grupo, dia].join('|');
    if (!grupos.has(clave)) grupos.set(clave, { clave, flujoId, dia, atrasada, anticipada, responsableUid: t.responsableUid || null, grupo: t.grupo, tareas: [] });
    grupos.get(clave).tareas.push(t);
  }
  const orden = (g) => `${g.dia}|${g.tareas.map((t) => t.hora || '99').sort()[0]}|${g.anticipada ? 1 : 0}|${g.flujoId}`;
  return [...grupos.values()].sort((a, b) => orden(a).localeCompare(orden(b)));
}

// ---------- semana y mes ----------
export function diasDeLaSemana(iso) {
  const lunes = sumarDias(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
}
// El primer día del mes que está `n` meses más allá.
const primeroDe = (iso, n) => {
  const d = new Date(iso.slice(0, 7) + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
// Las semanas completas que tocan el mes.
export function diasDelMes(iso) {
  const desde = diasDeLaSemana(primeroDe(iso, 0))[0];
  const hasta = diasDeLaSemana(sumarDias(primeroDe(iso, 1), -1))[6];
  const dias = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}
export const correr = (iso, vista, n) => (vista === 'mes' ? primeroDe(iso, n) : sumarDias(iso, 7 * n));
