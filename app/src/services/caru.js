// Datos de Carmencita (docs/caru.md). Los nombres técnicos van como caru.
// Cada acción se escribe en un solo lote: la tarea, su evento y lo que sigue. Las escuchas están en datos.js.
import { collection, deleteField, doc, getDoc, getDocFromServer, getDocsFromServer, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { ultimaRespuesta } from '../domain/caru.js';
import { planDelMotor } from '../domain/caru-motor.js';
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
// `r` es lo que devuelve el motor (responder). Devuelve lo necesario para "Deshacer".
export async function guardarRespuesta({ tarea, caso, r }) {
  const leadId = caso.leadId || (r.lead ? doc(collection(db, 'caruLeads')).id : null);
  const finDelLead = leadId ? r.cierre?.lead : null;
  // cómo estaba el lead, para poder volverlo si se deshace
  const leadAntes = finDelLead ? (caso.leadId ? (await getDocFromServer(leadRef(leadId))).data()?.estado || 'activo' : 'activo') : null;

  const lote = writeBatch(db);
  lote.update(tareaRef(tarea.id), { ...r.cambiosTarea, ...(r.cambiosTarea.estado === 'hecha' ? { respondidaEn: serverTimestamp() } : {}), ...firma() });
  anotar(lote, caso.id, { ...r.evento, ...(leadAntes ? { leadAntes } : {}) });
  const siguiente = r.siguiente ? nuevaTareaRef() : null;
  if (siguiente) lote.set(siguiente, { ...r.siguiente, ...firma(), creadaEn: serverTimestamp() });

  if (r.lead && !caso.leadId) {
    lote.set(leadRef(leadId), { ...r.lead, origen: 'tasacion', estado: finDelLead || 'activo', casos: [caso.id], ...firma(), creadoPor: yo(), creadoEn: serverTimestamp() });
  } else if (r.lead || finDelLead) {
    lote.update(leadRef(leadId), { ...(r.lead || {}), ...(finDelLead ? { estado: finDelLead } : {}), ...firma() });
  }
  const delCaso = {
    ...(r.titulo && r.titulo !== caso.titulo ? { titulo: r.titulo } : {}),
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
  if (r.reabrir) lote.update(casoRef(caso.id), { estado: 'abierto', ...borrar(r.quitarCaso), ...firma() });
  const leadAntes = ultimaRespuesta(eventos, tarea.id)?.leadAntes;
  if (leadAntes && caso.leadId) lote.update(leadRef(caso.leadId), { estado: leadAntes, ...firma() });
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
