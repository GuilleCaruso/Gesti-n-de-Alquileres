// Motor de Carmencita (docs/caru.md). Solo cálculo: recibe el flujo, el caso, la tarea y la respuesta,
// y devuelve qué hay que escribir. No lee ni escribe la base, para poder moverlo después a un servidor.
// Las fechas son texto aaaa-mm-dd.

import { isoATexto, money } from './formato.js';
import { cargadoHoy, esAdmin } from './permisos.js';

export const ALERTA_DESDE = 3;

// ---------- fechas ----------
const aDia = (iso) => new Date(iso + 'T00:00:00Z');
const aIso = (d) => d.toISOString().slice(0, 10);
export const sumarDias = (iso, n) => { const d = aDia(iso); d.setUTCDate(d.getUTCDate() + n); return aIso(d); };
// Un plazo que cae domingo pasa al lunes (el sábado es laborable).
export const habil = (iso) => (aDia(iso).getUTCDay() === 0 ? sumarDias(iso, 1) : iso);
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
// "lunes 14/12"
export const diaYFecha = (iso) => `${DIAS[aDia(iso).getUTCDay()]} ${iso.slice(8)}/${iso.slice(5, 7)}`;
export const esFecha = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(aDia(v).getTime()) && aIso(aDia(v)) === v;
const esHora = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export function semanaIso(iso) {
  const d = aDia(iso);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); // el jueves de esa semana dice de qué año es
  const anio = d.getUTCFullYear();
  const numero = 1 + Math.floor((d - new Date(Date.UTC(anio, 0, 1))) / (7 * 86400000));
  return `${anio}-W${String(numero).padStart(2, '0')}`;
}

// ---------- ids fijos: así un caso automático no se duplica ----------
export const idRenovacion = (contractId, fin) => `renov_${contractId}_${fin}`;
export const idReparacion = (arregloId) => `rep_${arregloId}`;
export const idRecurrente = (flujoId, frecuencia, iso) => `rec_${flujoId}_${frecuencia === 'semanal' ? semanaIso(iso) : iso.slice(0, 7)}`;

// El día de calendario en Argentina (UTC-3) de una hora del servidor (Timestamp de Firestore o Date); null si todavía no llegó.
export function diaDe(momentoServidor) {
  const d = typeof momentoServidor?.toDate === 'function' ? momentoServidor.toDate() : momentoServidor;
  return d instanceof Date ? aIso(new Date(d.getTime() - 3 * 3600 * 1000)) : null;
}

// ---------- vencimientos ----------
const fechaDeRespuesta = (v) => (esFecha(v) ? v : esFecha(v?.fecha) ? v.fecha : null);

export function vencimiento(plazo, { hoy, creado, respuestas = {}, finContrato }) {
  const { dias = 0, desde = 'pasoAnterior' } = plazo || {};
  let base = hoy;
  let hora = null;
  if (desde === 'creacion') base = creado || hoy;
  else if (desde === 'finContrato') base = finContrato || hoy;
  else if (desde.startsWith('respuesta:')) {
    const valor = respuestas[desde.slice('respuesta:'.length)];
    base = fechaDeRespuesta(valor) || hoy;
    if (!dias && esHora(valor?.hora)) hora = valor.hora;
  }
  const vence = habil(sumarDias(base, dias));
  // el plazo ya pasó (se arrancó tarde): vence hoy y queda marcada como atrasada
  return vence < hoy ? { vence: habil(hoy), atrasada: true, hora: null } : { vence, atrasada: false, hora };
}

// ---------- responsables ----------
const activo = (usuarios, uid) => usuarios.some((u) => u.uid === uid && u.activo === true);

function unAdministrador(usuarios, usuario) {
  if (esAdmin(usuario)) return usuario.uid;
  const admin = usuarios.filter(esAdmin).sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || '')))[0];
  if (!admin) throw new Error('No hay ningún administrador activo para asignar la tarea');
  return admin.uid;
}

export function responsableDe(responsable, { usuarios, usuario, creadoPor, respuestas = {}, soloAdmin }) {
  const para = (uid) => ({ responsableUid: uid && activo(usuarios, uid) ? uid : unAdministrador(usuarios, usuario), grupo: null });
  if (soloAdmin) return para(null);
  const { tipo = 'admin', valor } = responsable || {};
  if (tipo === 'grupo') return { responsableUid: null, grupo: valor };
  if (tipo === 'usuario') return para(valor);
  if (tipo === 'iniciador') return para(creadoPor);
  if (tipo === 'respuesta') return para(respuestas[valor]);
  return para(null);
}

// ---------- respuestas anteriores ----------
const momento = (en) => (typeof en?.toMillis === 'function' ? en.toMillis() : en instanceof Date ? en.getTime() : Number(en) || 0);

// Lo que se respondió en cada paso, según los eventos del caso (la respuesta se guarda solo ahí). Lo deshecho no cuenta.
export function respuestasDeCaso(eventos) {
  const vigentes = [];
  for (const e of [...eventos].sort((a, b) => momento(a.en) - momento(b.en))) {
    if (e.tipo === 'respuesta') vigentes.push(e);
    if (e.tipo === 'deshacer') {
      const i = vigentes.map((x) => x.tareaId).lastIndexOf(e.tareaId);
      if (i >= 0) vigentes.splice(i, 1);
    }
  }
  return Object.fromEntries(vigentes.map((e) => [e.pasoId, e.valor]));
}

// La última respuesta vigente de una tarea (null si no tiene), con todo lo que se anotó en su evento.
export function ultimaRespuesta(eventos, tareaId) {
  let ultima = null;
  for (const e of [...eventos].sort((a, b) => momento(a.en) - momento(b.en))) {
    if (e.tareaId !== tareaId) continue;
    if (e.tipo === 'respuesta') ultima = e;
    if (e.tipo === 'deshacer') ultima = null;
  }
  return ultima;
}

// ---------- armar tareas ----------
const pasoDe = (pasos, id) => {
  const paso = pasos.find((p) => p.id === id);
  if (!paso) throw new Error(`El paso "${id}" no existe en este flujo. Avisale al administrador.`);
  return paso;
};

function armarTarea(paso, { casoId, soloAdmin, anteriorId, usuarios, usuario, creadoPor, respuestas, hoy, creado, finContrato }) {
  const { responsableUid, grupo } = responsableDe(paso.responsable, { usuarios, usuario, creadoPor, respuestas, soloAdmin });
  const { vence, hora, atrasada } = vencimiento(paso.plazo, { hoy, creado, respuestas, finContrato });
  return { casoId, pasoId: paso.id, titulo: paso.titulo, pregunta: paso.pregunta, soloAdmin, grupo, responsableUid, vence, hora, atrasada,
    estado: 'pendiente', reprogramaciones: 0, alerta: false, intento: 0, anteriorId: anteriorId || null };
}

// ---------- arrancar un caso ----------
export function iniciarCaso({ flujo, casoId, titulo, origen, usuario, usuarios, hoy, finContrato, contractId, arregloId }) {
  if (!flujo.activo) throw new Error('Ese flujo está desactivado');
  const soloAdmin = !!flujo.soloAdmin;
  if (soloAdmin && !esAdmin(usuario)) throw new Error('Ese flujo lo arranca solo el administrador');
  if (!flujo.pasos?.length) throw new Error('Ese flujo no tiene pasos');
  const tarea = armarTarea(flujo.pasos[0], { casoId, soloAdmin, usuarios, usuario, creadoPor: usuario.uid, respuestas: {}, hoy, creado: hoy, finContrato });
  const caso = {
    flujoId: flujo.id, flujoVersion: flujo.version || 1, pasos: structuredClone(flujo.pasos), titulo: String(titulo || '').trim() || flujo.nombre,
    soloAdmin, estado: 'abierto', origen,
    ...(tarea.grupo ? { grupo: tarea.grupo } : {}), ...(contractId ? { contractId } : {}), ...(arregloId ? { arregloId } : {}),
  };
  return { caso, tarea };
}

// ---------- quién puede qué ----------
const enGrupo = (grupos, grupo, uid) => !!grupos?.[grupo]?.miembros?.includes(uid);
const libre = (tarea) => !tarea.responsableUid;
const puedeVer = (tarea, usuario) => esAdmin(usuario) || tarea.soloAdmin === false;

export const puedeResponder = (tarea, usuario, grupos) => tarea.estado === 'pendiente' && puedeVer(tarea, usuario)
  && (esAdmin(usuario) || tarea.responsableUid === usuario.uid || (libre(tarea) && enGrupo(grupos, tarea.grupo, usuario.uid)));

function exigirPendiente(tarea) {
  if (tarea.estado !== 'pendiente') throw new Error('Esa tarea ya no está pendiente');
}

// ---------- responder ----------
const texto = (v) => String(v ?? '').trim();
const vacio = (v) => v === null || v === undefined || v === false || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);

// Valida lo respondido según el tipo del paso y lo devuelve como se guarda en el evento.
function leerValor(paso, valor, usuarios) {
  if (paso.tipo === 'formulario') {
    const datos = {};
    for (const c of paso.campos || []) {
      const v = texto(valor?.[c.id]);
      if (!v) { if (c.obligatorio) throw new Error(`Falta completar "${c.etiqueta}"`); continue; }
      if (c.tipo === 'fecha' && !esFecha(v)) throw new Error(`"${c.etiqueta}": escribí la fecha como dd/mm/aaaa`);
      datos[c.id] = v;
    }
    if (!Object.keys(datos).length && !paso.opcional) throw new Error('Completá el formulario');
    return Object.keys(datos).length ? datos : null;
  }
  if (vacio(valor)) {
    if (paso.opcional) return null;
    throw new Error(paso.tipo === 'tilde' ? 'Marcá la casilla cuando esté hecho' : 'Falta la respuesta');
  }
  switch (paso.tipo) {
    case 'sino':
      if (!['si', 'no'].includes(valor)) throw new Error('Elegí Sí o No');
      return valor;
    case 'opciones':
      if (!paso.opciones?.some((o) => o.valor === valor)) throw new Error('Elegí una de las opciones');
      return valor;
    case 'fecha':
      if (!esFecha(valor)) throw new Error('Escribí la fecha como dd/mm/aaaa');
      return valor;
    case 'fechaHora':
      if (!esFecha(valor.fecha)) throw new Error('Escribí la fecha como dd/mm/aaaa');
      if (!esHora(valor.hora)) throw new Error('Escribí la hora (por ejemplo, 15:30)');
      return { fecha: valor.fecha, hora: valor.hora };
    case 'monto': {
      const n = Number(valor);
      if (!Number.isFinite(n) || n <= 0) throw new Error('Escribí un monto mayor que cero');
      return n;
    }
    case 'usuario':
      if (!activo(usuarios, valor)) throw new Error('Elegí un usuario de la app');
      return valor;
    case 'checklist':
      if ((paso.items || []).some((i) => !valor.includes(i))) throw new Error('Faltan puntos por marcar');
      return [...valor];
    case 'tilde':
      return true;
    default:
      return texto(valor);
  }
}

// Qué hay que hacer después de esa respuesta.
function destinoDe(paso, tarea, valor) {
  if (valor === 'no' && paso.reintentos) {
    const intento = (tarea.intento || 0) + 1;
    if (intento >= paso.reintentos.max) return paso.reintentos.alAgotar;
    return { accion: 'recordatorio', dias: paso.reintentos.cadaDias, intento };
  }
  if (valor !== null && paso.tipo === 'sino') return (valor === 'si' ? paso.si : paso.no) || paso.luego;
  if (valor !== null && paso.tipo === 'opciones') return paso.opciones.find((o) => o.valor === valor)?.destino || paso.luego;
  return paso.luego || paso.si;
}

// Esa respuesta pide elegir una fecha nueva antes de guardarla.
export const pideFecha = (paso, tarea, valor) => destinoDe(paso, tarea, valor)?.accion === 'reprogramar';

function reprogramada(tarea, fecha, hora, hoy) {
  if (!esFecha(fecha) || fecha < hoy) throw new Error('Elegí la fecha nueva (de hoy en adelante)');
  if (hora && !esHora(hora)) throw new Error('Escribí la hora (por ejemplo, 15:30)');
  const reprogramaciones = (tarea.reprogramaciones || 0) + 1;
  return { vence: habil(fecha), hora: hora || null, atrasada: false, reprogramaciones, alerta: reprogramaciones >= ALERTA_DESDE };
}

// El Pedido de una tasación arma la ficha de la memoria de ventas y le pone la dirección al título del caso.
function deTasacion(paso, valor, caso) {
  if (!paso.crearLead || !valor) return { lead: null, titulo: null };
  return {
    lead: { direccion: valor.direccion || '', contacto: { nombre: valor.nombre || '', telefono: valor.telefono || '' }, motivo: valor.motivo || '' },
    titulo: valor.direccion ? `${String(caso.titulo).split(' – ')[0]} – ${valor.direccion}` : null,
  };
}

export function responder({ caso, tarea, valor, fechaNueva, horaNueva, usuario, usuarios, grupos, hoy, eventos = [], finContrato }) {
  exigirPendiente(tarea);
  if (!puedeResponder(tarea, usuario, grupos)) throw new Error('Esa tarea no es tuya: la responde su responsable o el administrador');
  const paso = pasoDe(caso.pasos, tarea.pasoId);
  const v = leerValor(paso, valor, usuarios);
  const destino = destinoDe(paso, tarea, v);
  if (!destino) throw new Error(`El paso "${paso.titulo}" no dice qué hacer con esa respuesta. Avisale al administrador.`);
  // responder una tarea libre del grupo la toma
  const toma = libre(tarea) ? { responsableUid: usuario.uid } : {};
  const evento = { tareaId: tarea.id, pasoId: paso.id, tipo: 'respuesta', valor: v };
  const delPedido = deTasacion(paso, v, caso);
  const sinCambioDeCaso = { siguiente: null, cierre: null, ...delPedido };

  if (destino.accion === 'recordatorio') {
    const cambiosTarea = { vence: habil(sumarDias(hoy, destino.dias)), hora: null, atrasada: false, ...(destino.intento ? { intento: destino.intento } : {}), ...toma };
    return { cambiosTarea, evento, ...sinCambioDeCaso };
  }
  if (destino.accion === 'reprogramar') {
    const cambios = reprogramada(tarea, fechaNueva, horaNueva, hoy);
    return { cambiosTarea: { ...cambios, ...toma }, evento: { ...evento, tipo: 'reprogramacion', valor: { respuesta: v, vence: cambios.vence } }, ...sinCambioDeCaso };
  }

  const cambiosTarea = { estado: 'hecha', respondidaPor: usuario.uid, ...toma };
  if (destino.accion === 'terminar') {
    return { cambiosTarea, evento, siguiente: null, cierre: { resultado: destino.resultado, ...(destino.lead ? { lead: destino.lead } : {}) }, ...delPedido };
  }
  const respuestas = { ...respuestasDeCaso(eventos), [paso.id]: v };
  const creado = diaDe(caso.creadoEn) || hoy;
  const siguiente = armarTarea(pasoDe(caso.pasos, destino.paso), {
    casoId: caso.id, soloAdmin: !!caso.soloAdmin, anteriorId: tarea.id, usuarios, usuario, creadoPor: caso.creadoPor, respuestas, hoy, creado, finContrato,
  });
  return { cambiosTarea, evento, siguiente, cierre: null, ...delPedido };
}

// ---------- reprogramar, tomar, derivar ----------
export function reprogramar({ tarea, fecha, hora, usuario, hoy }) {
  exigirPendiente(tarea);
  if (!esAdmin(usuario)) {
    if (libre(tarea)) throw new Error('Primero tenés que tomar la tarea');
    if (tarea.responsableUid !== usuario.uid || tarea.soloAdmin !== false) throw new Error('Esa tarea no es tuya: la reprograma su responsable o el administrador');
  }
  const cambiosTarea = reprogramada(tarea, fecha, hora, hoy);
  return { cambiosTarea, evento: { tareaId: tarea.id, pasoId: tarea.pasoId, tipo: 'reprogramacion', valor: { vence: cambiosTarea.vence } } };
}

export function tomar({ tarea, usuario, grupos }) {
  exigirPendiente(tarea);
  if (!libre(tarea)) throw new Error('Otra persona ya la tomó');
  if (!puedeVer(tarea, usuario) || !enGrupo(grupos, tarea.grupo, usuario.uid)) throw new Error('No sos parte del grupo de esa tarea');
  return { cambiosTarea: { responsableUid: usuario.uid }, evento: { tareaId: tarea.id, pasoId: tarea.pasoId, tipo: 'toma', valor: null } };
}

export function derivar({ tarea, aUid, usuario, usuarios }) {
  exigirPendiente(tarea);
  if (!esAdmin(usuario)) throw new Error('Solo el administrador deriva tareas');
  const destino = usuarios.find((u) => u.uid === aUid && u.activo === true);
  if (!destino) throw new Error('Elegí a quién derivarla');
  if (tarea.soloAdmin && !esAdmin(destino)) throw new Error('Esa tarea es solo del administrador: no se puede derivar a un empleado');
  return { cambiosTarea: { responsableUid: aUid }, evento: { tareaId: tarea.id, pasoId: tarea.pasoId, tipo: 'derivacion', valor: aUid } };
}

// ---------- deshacer ----------
export const puedeDeshacer = (tarea, usuario, ahora) => tarea.estado === 'hecha' && puedeVer(tarea, usuario)
  && (esAdmin(usuario) || (tarea.respondidaPor === usuario.uid && cargadoHoy(tarea.respondidaEn, ahora)));

// La tarea vuelve a pendiente, la que había creado queda cancelada y el caso se reabre si esa respuesta lo cerró.
export function deshacer({ caso, tarea, tareas, usuario, ahora }) {
  if (!puedeDeshacer(tarea, usuario, ahora)) throw new Error('Solo se puede deshacer lo tuyo y del mismo día (lo demás, el administrador)');
  if (caso.estado === 'cancelado') throw new Error('El caso está cancelado');
  const siguientes = tareas.filter((t) => t.anteriorId === tarea.id && t.estado !== 'cancelada');
  if (siguientes.some((t) => t.estado !== 'pendiente')) throw new Error('El paso siguiente ya se respondió: deshacé primero ese');
  const reabrir = caso.estado === 'cerrado';
  return {
    cambiosTarea: { estado: 'pendiente' },
    // lo que hay que borrar del documento (no alcanza con dejarlo vacío: las reglas exigen que no esté)
    quitarTarea: ['respondidaPor', 'respondidaEn'],
    cancelar: siguientes.map((t) => t.id),
    reabrir,
    quitarCaso: reabrir ? ['resultado', 'cerradoPor', 'cerradoEn'] : [],
    evento: { tareaId: tarea.id, pasoId: tarea.pasoId, tipo: 'deshacer', valor: null },
  };
}

// ---------- lo que se ve ----------
export const esMia = (tarea, usuario, grupos) => tarea.responsableUid === usuario.uid || (libre(tarea) && enGrupo(grupos, tarea.grupo, usuario.uid));

const porFecha = (a, b) => String(a.vence).localeCompare(String(b.vence)) || String(a.hora || '99').localeCompare(String(b.hora || '99')) || String(a.id).localeCompare(String(b.id));

// Vencida, o creada tarde y ya en su día. Lo que vence mañana no está atrasado (la creada tarde un domingo vence el lunes).
export const estaAtrasada = (t, hoy) => t.vence < hoy || (!!t.atrasada && t.vence <= hoy);

// "Hoy": atrasadas, de hoy y de los próximos 7 días.
export function agruparHoy(tareas, hoy) {
  const hasta = sumarDias(hoy, 7);
  const pendientes = tareas.filter((t) => t.estado === 'pendiente').sort(porFecha);
  return {
    atrasadas: pendientes.filter((t) => estaAtrasada(t, hoy)),
    hoy: pendientes.filter((t) => t.vence === hoy && !t.atrasada),
    proximas: pendientes.filter((t) => t.vence > hoy && t.vence <= hasta && !estaAtrasada(t, hoy)),
  };
}

// Las que cuenta el número del menú: mías, atrasadas o de hoy.
export const paraHoy = (tareas, usuario, grupos, hoy) => tareas.filter((t) => t.estado === 'pendiente' && (t.vence <= hoy || estaAtrasada(t, hoy)) && esMia(t, usuario, grupos)).sort(porFecha);

const nombreDe = (usuarios, uid) => usuarios.find((u) => u.uid === uid)?.nombre || '—';

// Lo respondido en un paso, para leerlo.
export function textoRespuesta(paso, valor, usuarios) {
  if (valor === null || valor === undefined || valor === '') return '(sin respuesta)';
  switch (paso?.tipo) {
    case 'sino': return valor === 'si' ? 'Sí' : 'No';
    case 'tilde': return 'Hecho';
    case 'usuario': return nombreDe(usuarios, valor);
    case 'fecha': return isoATexto(valor);
    case 'fechaHora': return `${isoATexto(valor.fecha)} ${valor.hora}`;
    case 'monto': return money(valor);
    case 'checklist': return valor.join(' · ');
    case 'formulario':
      return (paso.campos || []).filter((c) => valor[c.id]).map((c) => `${c.etiqueta}: ${c.tipo === 'fecha' ? isoATexto(valor[c.id]) : c.tipo === 'monto' ? money(Number(valor[c.id])) : valor[c.id]}`).join(' · ') || '(sin respuesta)';
    default: return String(valor);
  }
}

// A dónde lleva el acceso directo de un paso.
export function rutaDelEnlace(enlace, { propertyId }) {
  // la liquidación de un adelanto: la ficha del propietario con esa liquidación abierta
  if (enlace.liquidacion) return `#/${enlace.modulo}/${enlace.id}?liq=${enlace.liquidacion}`;
  if (enlace.modulo === 'contratos' && propertyId) return `#/propiedades/${propertyId}?tab=contrato`;
  return `#/${enlace.modulo}${enlace.filtro ? '?filtro=' + enlace.filtro : ''}`;
}
