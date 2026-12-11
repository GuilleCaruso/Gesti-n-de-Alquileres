// Datos de Carmencita (docs/caru.md). Los nombres técnicos van como caru.
// Cada acción se escribe en un solo lote: la tarea, su evento y lo que sigue. Las escuchas están en datos.js.
import { arrayRemove, arrayUnion, collection, collectionGroup, deleteField, doc, getDoc, getDocFromServer, getDocsFromServer, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { ultimaRespuesta } from '../domain/caru.js';
import { planDelMotor } from '../domain/caru-motor.js';
import { cambiosDeLaFicha } from '../domain/caru-ventas.js';
import { limitesDelMes } from '../domain/caru-uso.js';
import { listarUsuarios } from './usuarios.js';

const yo = () => auth.currentUser?.uid || null;
const firma = () => ({ actualizadoPor: yo(), actualizadoEn: serverTimestamp() });
const casoRef = (id) => doc(db, 'caruCasos', id);
const tareaRef = (id) => doc(db, 'caruTareas', id);
const leadRef = (id) => doc(db, 'caruLeads', id);
const nuevaTareaRef = () => doc(collection(db, 'caruTareas'));
const eventoRef = (casoId) => doc(collection(db, 'caruCasos', casoId, 'eventos'));
const anotar = (lote, casoId, evento) => lote.set(eventoRef(casoId), { ...evento, por: yo(), en: serverTimestamp() });
const conId = (s) => (s.exists() ? { id: s.id, ...s.data() } : null);
const lista = (snap) => snap.docs.map((x) => ({ id: x.id, ...x.data() }));

// Los grupos (config/grupos): { administracion: { nombre, miembros: [uid] } }. Los escribe solo el administrador.
export async function leerGrupos() {
  const s = await getDoc(doc(db, 'config', 'grupos'));
  return s.exists() ? s.data().grupos || {} : {};
}
export const guardarGrupos = (grupos) => setDoc(doc(db, 'config', 'grupos'), { grupos, ...firma() });

// ---------- leer antes de actuar (del servidor: sin conexión tiene que fallar, no usar lo que haya en memoria) ----------
export async function leerParaActuar(tareaId) {
  const tarea = conId(await getDocFromServer(tareaRef(tareaId)));
  if (!tarea) throw new Error('Esa tarea ya no existe');
  const [caso, eventos] = await Promise.all([getDocFromServer(casoRef(tarea.casoId)), getDocsFromServer(collection(db, 'caruCasos', tarea.casoId, 'eventos'))]);
  return { tarea, caso: conId(caso), eventos: lista(eventos) };
}
export async function tareasDelCaso(casoId, esAdministrador) {
  const filtros = [where('casoId', '==', casoId), ...(esAdministrador ? [] : [where('soloAdmin', '==', false)])];
  return lista(await getDocsFromServer(query(collection(db, 'caruTareas'), ...filtros)));
}

// ---------- arrancar un caso ----------
export const existeCaso = async (casoId) => (await getDocFromServer(casoRef(casoId))).exists();
// Con id fijo (reparación, renovación, recurrentes), si ya existe no se crea otro: devuelve false.
export async function crearCaso({ casoId, caso, tarea }) {
  const ref = casoId ? casoRef(casoId) : doc(collection(db, 'caruCasos'));
  const nueva = nuevaTareaRef();
  const creado = await runTransaction(db, async (t) => {
    if (casoId && (await t.get(ref)).exists()) return false;
    t.set(ref, { ...caso, ...firma(), creadoPor: yo(), creadoEn: serverTimestamp() });
    t.set(nueva, { ...tarea, casoId: ref.id, ...firma(), creadaEn: serverTimestamp() });
    return true;
  });
  return { creado, casoId: ref.id, tareaId: creado ? nueva.id : null };
}

// ---------- responder ----------
// `r` es lo que devuelve el motor (responder). `fichaId`: la ficha de Ventas que ya tenía esa dirección.
// Devuelve lo necesario para "Deshacer".
export async function guardarRespuesta({ tarea, caso, r, fichaId = null }) {
  const existente = caso.leadId || fichaId;
  const leadId = existente || (r.lead ? doc(collection(db, 'caruLeads')).id : null);
  // cómo queda la ficha: como diga el final del caso; si se responde el Pedido, vuelve a estar en curso
  const estado = leadId ? r.cierre?.lead || (r.lead ? 'activo' : null) : null;
  const ficha = existente && estado ? conId(await getDocFromServer(leadRef(leadId))) : null;
  if (existente && estado && !ficha) throw new Error('La ficha de Ventas de este caso no existe');
  // cómo estaba, para poder volverla si se deshace
  const leadAntes = ficha ? ficha.estado : r.cierre?.lead && leadId ? 'activo' : null;

  const cambios = ficha && r.lead ? cambiosDeLaFicha(ficha, r.lead, caso.id) : null;
  // lo que el Pedido cambia en una ficha que ya existía, para que "Deshacer" lo devuelva
  const fichaAntes = cambios ? {
    direccion: ficha.direccion || '', contacto: ficha.contacto || {}, motivo: ficha.motivo || '', titulo: caso.titulo,
    agregado: !(ficha.casos || []).includes(caso.id), vinculado: !caso.leadId,
  } : null;

  const lote = writeBatch(db);
  lote.update(tareaRef(tarea.id), { ...r.cambiosTarea, ...(r.cambiosTarea.estado === 'hecha' ? { respondidaEn: serverTimestamp() } : {}), ...firma() });
  anotar(lote, caso.id, { ...r.evento, ...(leadAntes ? { leadAntes } : {}), ...(fichaAntes ? { fichaAntes } : {}) });
  const siguiente = r.siguiente ? nuevaTareaRef() : null;
  if (siguiente) lote.set(siguiente, { ...r.siguiente, ...firma(), creadaEn: serverTimestamp() });

  // el título lleva la dirección como quedó en la ficha, no como se la escribió esta vez
  const titulo = r.titulo && cambios ? r.titulo.replace(r.lead.direccion, cambios.direccion) : r.titulo;
  if (ficha) {
    lote.update(leadRef(leadId), { ...(cambios ? { ...cambios, casos: arrayUnion(caso.id) } : {}), estado, ...firma() });
  } else if (r.lead && !existente) {
    lote.set(leadRef(leadId), { ...r.lead, origen: 'tasacion', estado, casos: [caso.id], ...firma(), creadoPor: yo(), creadoEn: serverTimestamp() });
  }
  const delCaso = {
    ...(titulo && titulo !== caso.titulo ? { titulo } : {}),
    ...(r.lead && !caso.leadId ? { leadId } : {}),
    ...(r.cierre ? { estado: 'cerrado', resultado: r.cierre.resultado, cerradoPor: yo(), cerradoEn: serverTimestamp() } : {}),
  };
  if (Object.keys(delCaso).length) lote.update(casoRef(caso.id), { ...delCaso, ...firma() });
  await lote.commit();
  return { siguienteId: siguiente?.id || null };
}

// "Deshacer" de un recordatorio: la tarea nunca quedó hecha, vuelve a la fecha que tenía.
export async function deshacerRecordatorio(antes) {
  const lote = writeBatch(db);
  lote.update(tareaRef(antes.id), { vence: antes.vence, hora: antes.hora ?? null, atrasada: !!antes.atrasada, intento: antes.intento || 0, ...firma() });
  anotar(lote, antes.casoId, { tareaId: antes.id, pasoId: antes.pasoId, tipo: 'deshacer', valor: null });
  await lote.commit();
}

// "Deshacer" de una respuesta: `r` es lo que devuelve el motor (deshacer).
export async function guardarDeshacer({ tarea, caso, eventos, r }) {
  const lote = writeBatch(db);
  const borrar = (campos) => Object.fromEntries(campos.map((c) => [c, deleteField()]));
  lote.update(tareaRef(tarea.id), { ...r.cambiosTarea, ...borrar(r.quitarTarea), ...firma() });
  r.cancelar.forEach((id) => lote.update(tareaRef(id), { estado: 'cancelada', ...firma() }));
  const { leadAntes, fichaAntes } = ultimaRespuesta(eventos, tarea.id) || {};
  const delCaso = {
    ...(r.reabrir ? { estado: 'abierto', ...borrar(r.quitarCaso) } : {}),
    // si esa respuesta sumó el caso a una ficha que ya existía, se suelta (para poder corregir la dirección)
    ...(fichaAntes?.vinculado ? { leadId: deleteField(), titulo: fichaAntes.titulo } : {}),
  };
  if (Object.keys(delCaso).length) lote.update(casoRef(caso.id), { ...delCaso, ...firma() });
  if (leadAntes && caso.leadId) {
    const volver = fichaAntes ? { direccion: fichaAntes.direccion, contacto: fichaAntes.contacto, motivo: fichaAntes.motivo, ...(fichaAntes.agregado ? { casos: arrayRemove(caso.id) } : {}) } : {};
    lote.update(leadRef(caso.leadId), { ...volver, estado: leadAntes, ...firma() });
  }
  anotar(lote, caso.id, r.evento);
  await lote.commit();
}

// Reprogramar, tomar y derivar: la tarea y su evento.
export async function guardarCambioTarea({ tarea, cambiosTarea, evento }) {
  const lote = writeBatch(db);
  lote.update(tareaRef(tarea.id), { ...cambiosTarea, ...firma() });
  anotar(lote, tarea.casoId, evento);
  await lote.commit();
}

// Cancelar un caso (solo administrador): en el mismo lote, sus tareas pendientes.
export async function cancelarCaso(casoId) {
  const pendientes = (await tareasDelCaso(casoId, true)).filter((t) => t.estado === 'pendiente');
  const lote = writeBatch(db);
  lote.update(casoRef(casoId), { estado: 'cancelado', ...firma() });
  pendientes.forEach((t) => lote.update(tareaRef(t.id), { estado: 'cancelada', ...firma() }));
  anotar(lote, casoId, { tipo: 'cancelacion', valor: null });
  await lote.commit();
}

// "Carmencita, esto me cuesta" (medición de uso, sección 12).
export async function pedirAyuda(tarea, texto) {
  const lote = writeBatch(db);
  anotar(lote, tarea.casoId, { tareaId: tarea.id, pasoId: tarea.pasoId, tipo: 'pedidoAyuda', valor: texto || null });
  await lote.commit();
}

// ---------- memoria de ventas ----------
export const leadsDelServidor = async () => lista(await getDocsFromServer(collection(db, 'caruLeads')));
export const fichaDelServidor = async (id) => conId(await getDocFromServer(leadRef(id)));
export const agregarNota = (leadId, texto) => setDoc(doc(collection(db, 'caruLeads', leadId, 'notas')), { texto, por: yo(), en: serverTimestamp() });

// Reactivar: la tasación nueva y la ficha, juntas. Si la ficha ya está activa, no se crea otro caso.
export async function reactivarFicha({ leadId, caso, tarea }) {
  const ref = doc(collection(db, 'caruCasos'));
  const nueva = nuevaTareaRef();
  const creado = await runTransaction(db, async (t) => {
    const ficha = await t.get(leadRef(leadId));
    if (!ficha.exists() || ficha.data().estado === 'activo') return false;
    t.set(ref, { ...caso, leadId, ...firma(), creadoPor: yo(), creadoEn: serverTimestamp() });
    t.set(nueva, { ...tarea, casoId: ref.id, ...firma(), creadaEn: serverTimestamp() });
    t.update(leadRef(leadId), { estado: 'activo', casos: arrayUnion(ref.id), ...firma() });
    return true;
  });
  return { creado, casoId: creado ? ref.id : null };
}

// ---------- medición de uso (solo administrador, docs/caru.md sección 12) ----------
// Los eventos y las tareas respondidas del mes, los casos de esos y todos los abiertos.
export async function leerUso(periodo) {
  const [desde, hasta] = limitesDelMes(periodo);
  const entre = (campo) => [where(campo, '>=', desde), where(campo, '<', hasta)];
  const [deEventos, deTareas, abiertos, flujos] = await Promise.all([
    getDocsFromServer(query(collectionGroup(db, 'eventos'), ...entre('en'))),
    getDocsFromServer(query(collection(db, 'caruTareas'), ...entre('respondidaEn'))),
    getDocsFromServer(query(collection(db, 'caruCasos'), where('estado', '==', 'abierto'))),
    flujosDelServidor(),
  ]);
  const eventos = deEventos.docs.map((x) => ({ casoId: x.ref.parent.parent.id, id: x.id, ...x.data() }));
  const tareas = lista(deTareas);
  const casos = lista(abiertos);
  const hay = new Set(casos.map((c) => c.id));
  const faltan = [...new Set([...eventos, ...tareas].map((x) => x.casoId))].filter((id) => !hay.has(id));
  const otros = await Promise.all(faltan.map(async (id) => conId(await getDocFromServer(casoRef(id)))));
  return { eventos, tareas, casos: [...casos, ...otros.filter(Boolean)], flujos };
}

// ---------- flujos (solo administrador) ----------
export async function guardarFlujos(flujos) {
  const lote = writeBatch(db);
  flujos.forEach(({ id, ...flujo }) => lote.set(doc(db, 'caruFlujos', id), { ...flujo, ...firma() }));
  await lote.commit();
}
// Guardar desde el editor: sube la versión. `versionBase` es la que se estaba editando (0 = flujo nuevo): si otro
// lo guardó mientras tanto, no se pisa.
export async function guardarFlujo(id, flujo, versionBase) {
  const ref = id ? doc(db, 'caruFlujos', id) : doc(collection(db, 'caruFlujos'));
  await runTransaction(db, async (t) => {
    const antes = await t.get(ref);
    if (id && (!antes.exists() || (antes.data().version || 1) !== versionBase)) throw new Error('Este flujo cambió mientras lo editabas. Cancelá y volvé a abrirlo.');
    t.set(ref, { ...flujo, version: versionBase + 1, ...firma() });
  });
  return ref.id;
}
export const flujosDelServidor = async () => lista(await getDocsFromServer(collection(db, 'caruFlujos')));

// ---------- fecha de arranque y motor diario ----------
export const guardarFechaArranqueCaru = (fechaArranque) => setDoc(doc(db, 'config', 'caru'), { fechaArranque, ...firma() }, { merge: true });

// Los casos abiertos que ve el usuario (para no abrir dos renovaciones del mismo contrato).
export async function casosAbiertosDelServidor(esAdministrador) {
  const filtros = [where('estado', '==', 'abierto'), ...(esAdministrador ? [] : [where('soloAdmin', '==', false)])];
  return lista(await getDocsFromServer(query(collection(db, 'caruCasos'), ...filtros)));
}

// Crea lo que corresponda (una transacción por caso) y, solo si todo salió bien, anota que hoy ya corrió.
export async function correrMotor({ usuario, esAdministrador, contratos, propiedades, hoy }) {
  const config = (await getDocFromServer(doc(db, 'config', 'caru'))).data();
  const [flujos, casosAbiertos, usuarios] = await Promise.all([flujosDelServidor(), casosAbiertosDelServidor(esAdministrador), listarUsuarios()]);
  const plan = planDelMotor({ config, flujos, contratos, propiedades, casosAbiertos, usuario, usuarios, hoy });
  for (const caso of plan.casos) await crearCaso(caso);
  if (plan.marcar) await updateDoc(doc(db, 'config', 'caru'), { ultimaCorrida: hoy, ...firma() });
}
