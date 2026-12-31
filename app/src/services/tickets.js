// El único lugar que arma y agrega tickets. Toda escritura de una persona pasa por `escribir` (o `escribirEnTransaccion`):
// el cambio y su ticket van en el mismo lote, o se guardan los dos o ninguno.
// Lo que la app hace sola escribe directo y está en la lista de exceptuadas (tests/domain/tickets-escrituras.test.js).
import { collection, deleteField, doc, documentId, FieldValue, getDocFromServer, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, Timestamp, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { armarTicket, leerTicket, nuevoCodigo, ticketMinimo } from '../domain/tickets.js';
import { esAdmin } from '../domain/permisos.js';

let perfil = null;
let estado = {};
// Lo que dejó ticket en esta sesión: documento → código. Con eso un "Deshacer" nombra al original sin leer nada; si no
// está acá, se busca al mostrarlo (`completar`).
let codigos = new Map();
export function conectarTickets(quien, enMemoria) {
  if (quien?.uid !== perfil?.uid) codigos = new Map();
  perfil = quien;
  estado = enMemoria;
}

// ---------- anotar qué se escribe ----------
const seSaca = (v) => v instanceof FieldValue && v.isEqual(deleteField());
// los valores que pone el servidor no se saben todavía: no van; un campo que se saca queda en undefined
const conocido = (data) => Object.fromEntries(Object.entries(data).filter(([, v]) => seSaca(v) || !(v instanceof FieldValue)).map(([k, v]) => [k, seSaca(v) ? undefined : v]));
function anotador(lote) {
  const escrituras = [];
  const pasos = []; // lo mismo, tal cual, para repetirlo
  const hacer = (op, ref, args, data) => {
    lote[op](ref, ...args);
    pasos.push([op, ref, args]);
    escrituras.push({ op, ruta: ref.path, ...(data ? { data: conocido(data) } : {}) });
  };
  return {
    escrituras,
    pasos,
    set: (ref, ...args) => hacer('set', ref, args, args[0]),
    // con campos sueltos (FieldPath) no se sabe el nombre: queda anotado el documento
    update: (ref, ...args) => hacer('update', ref, args, args.length > 1 ? {} : args[0]),
    delete: (ref) => hacer('delete', ref, []),
    // lo que la app completa sola junto con el cambio (el rol en Personas): se guarda, pero no es lo que hizo la persona
    deLaApp: (fn) => { const desde = escrituras.length; fn(); escrituras.slice(desde).forEach((x) => { x.auto = true; }); },
  };
}

// Agrega los tickets de un lote y los devuelve: [[código, ticket]]. `info` puede ser una lista (uno por cada cosa).
function agregar(lote, accion, info, escrituras) {
  const nuevos = [];
  const poner = (ticket) => {
    if (!ticket) return;
    const codigo = nuevoCodigo();
    lote.set(doc(db, 'tickets', codigo), { ...ticket, en: serverTimestamp() });
    nuevos.push([codigo, ticket]);
  };
  for (const parte of Array.isArray(info) ? info : [info]) {
    const suyas = parte.ruta ? escrituras.filter((x) => x.ruta === parte.ruta) : escrituras;
    const de = { accion: parte.accion || accion, escrituras: suyas, perfil: perfil || {} };
    try {
      poner(armarTicket({ ...de, info: parte, estado, codigoDe: (ruta) => codigos.get(ruta) }));
    } catch (e) {
      // un texto que no se pudo armar no frena un cobro: va el mínimo
      console.error('No se pudo armar el ticket de ' + de.accion, e);
      poner(ticketMinimo(de));
    }
  }
  return nuevos;
}
const recordar = (nuevos) => nuevos.forEach(([codigo, t]) => t.docs.forEach((ruta) => codigos.set(ruta, codigo)));

// Un código que ya existe hace que la base rechace todo el lote: un ticket no se puede pisar.
async function codigoRepetido(e, nuevos) {
  if (e?.code !== 'permission-denied') return false;
  const existe = await Promise.all(nuevos.map(async ([codigo]) => {
    try {
      return (await getDocFromServer(doc(db, 'tickets', codigo))).exists();
    } catch (otro) {
      // existe pero es solo del administrador; cualquier otra cosa no es un código repetido
      if (otro?.code !== 'permission-denied') console.error('No se pudo revisar el código del ticket', otro);
      return otro?.code === 'permission-denied';
    }
  }));
  return existe.some(Boolean);
}
// `intentar()` devuelve lo guardado y sus tickets. Se prueba con otro código una sola vez; si no era eso, el error es el original.
async function conCodigo(intentar) {
  let nuevos = [];
  const vez = async () => { const r = await intentar((x) => { nuevos = x; }); recordar(nuevos); return r; };
  try { return await vez(); } catch (e) {
    if (!(await codigoRepetido(e, nuevos))) throw e;
    return vez();
  }
}

// `llenar(lote)` escribe el cambio, como en cualquier lote; el ticket se agrega acá. Ver `info` en domain/tickets.js.
export async function escribir(accion, info, llenar) {
  let anotado = null;
  await conCodigo(async (conTickets) => {
    const lote = writeBatch(db);
    // la segunda vez se repite lo mismo: volver a llenar daría ids nuevos
    if (anotado) anotado.pasos.forEach(([op, ref, args]) => lote[op](ref, ...args));
    else { anotado = anotador(lote); llenar(anotado); }
    conTickets(agregar(lote, accion, info || {}, anotado.escrituras));
    await lote.commit();
  });
}

// Lo mismo en una transacción: `llenar({ get, lote })` lee y escribe; si devuelve false no se escribió nada y no hay ticket.
export const escribirEnTransaccion = (accion, info, llenar) => conCodigo((conTickets) => runTransaction(db, async (t) => {
  const lote = anotador(t);
  const r = await llenar({ get: (ref) => t.get(ref), lote });
  conTickets(r === false ? [] : agregar(t, accion, info || {}, lote.escrituras));
  return r;
}));

// Lo que no escribe nada más: imprimir un recibo, abrir WhatsApp. No se espera (sin conexión no termina nunca) y va después
// de abrir la ventana. Si falla queda en la consola: no se le avisa a quien está atendiendo, porque lo que hizo salió bien.
export function dejarTicket(accion, info = {}) {
  escribir(accion, info, () => {}).catch((e) => console.error('No se pudo guardar el ticket de ' + accion, e));
}

// ---------- leer: solo al entrar en Tickets o al imprimir ----------
const deTicket = (x) => leerTicket({ id: x.id, ...x.data() });
const propios = () => (esAdmin(perfil) ? [] : [where('soloAdmin', '==', false)]);
const alComienzo = (dia) => Timestamp.fromDate(new Date(`${dia}T00:00:00-03:00`));
const alFinal = (dia) => Timestamp.fromMillis(alComienzo(dia).toMillis() + 86400000);

// De la más nueva a la más vieja. `filtros`: por (uid), trabajo, plata, desde y hasta (días), contrato, propiedad, persona.
// `despues`: el último que ya se mostró. Devuelve { tickets, hayMas }.
export async function leerTickets(filtros = {}, { despues = null, cuantos = 50 } = {}) {
  const { por, trabajo, plata, desde, hasta, contrato, propiedad, persona } = filtros;
  const q = query(collection(db, 'tickets'), ...propios(),
    ...(por ? [where('por', '==', por)] : []), ...(trabajo ? [where('trabajo', '==', trabajo)] : []), ...(plata ? [where('movioPlata', '==', true)] : []),
    ...(contrato ? [where('contratos', 'array-contains', contrato)] : propiedad ? [where('propiedades', 'array-contains', propiedad)] : persona ? [where('personas', 'array-contains', persona)] : []),
    ...(desde ? [where('en', '>=', alComienzo(desde))] : []), ...(hasta ? [where('en', '<', alFinal(hasta))] : []),
    orderBy('en', 'desc'), orderBy(documentId(), 'desc'), ...(despues ? [startAfter(despues.en, despues.id)] : []), limit(cuantos + 1));
  const lista = (await getDocsFromServer(q)).docs.map(deTicket);
  return { tickets: lista.slice(0, cuantos), hayMas: lista.length > cuantos };
}

export async function leerUnTicket(codigo) {
  try {
    const s = await getDocFromServer(doc(db, 'tickets', codigo));
    return s.exists() ? deTicket(s) : null;
  } catch (e) {
    // la base no deja ver uno del administrador: para el empleado es como si no estuviera
    if (e?.code === 'permission-denied') return null;
    throw e;
  }
}

// Los que tienen alguno de esos documentos en `campo` (docs o anulaDocs), de a 30 por consulta.
async function conDocumentos(campo, rutas) {
  const unicas = [...new Set(rutas)];
  const partes = [];
  for (let i = 0; i < unicas.length; i += 30) partes.push(unicas.slice(i, i + 30));
  const r = await Promise.all(partes.map((x) => getDocsFromServer(query(collection(db, 'tickets'), ...propios(), where(campo, 'array-contains-any', x)))));
  return r.flatMap((s) => s.docs.map(deTicket));
}

// Lo que falta para saber qué se deshizo y con qué ticket: las anulaciones de esos tickets y sus originales.
export async function relacionados(tickets) {
  const a = await conDocumentos('anulaDocs', tickets.filter((t) => !t.deshace).flatMap((t) => t.docs.slice(0, 30)));
  // y lo que deshizo cada una: si la misma cosa se hizo dos veces, la anulación es de la última
  const b = await conDocumentos('docs', [...tickets, ...a].flatMap((t) => t.anulaDocs.slice(0, 60)));
  return [...a, ...b];
}

// Los de los últimos 12 meses, para la copia de seguridad.
export const ticketsDesde = async (dia) => (await getDocsFromServer(query(collection(db, 'tickets'), ...propios(), where('en', '>=', alComienzo(dia)), orderBy('en', 'desc')))).docs.map((x) => ({ id: x.id, ...x.data() }));
