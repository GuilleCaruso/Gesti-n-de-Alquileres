// Datos de la operación diaria, cargados en tiempo real desde Firestore.
// Las pantallas leen de `datos()`; cuando algo cambia en la base (lo cargue quien lo cargue), se avisa a `alCambiar`.
import { collection, deleteDoc, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { figuraEnMovimientos } from '../domain/caja.js';
import { esAdmin } from '../domain/permisos.js';

const estado = { personas: [], propiedades: [], contratos: [], pagos: [], indices: { ICL: 0, IPC: 0 }, listo: false };
// Caja y bancos va aparte: no condiciona `listo`, así el resto de la app no depende de estas lecturas.
const cajaVacia = () => ({ cuentas: [], cuentasListas: false, errorCuentas: false, caja: null, cajaLista: false, errorCaja: false });
const movimientosVacios = () => ({ movimientos: null, movimientosDe: null, errorMovimientos: false });
Object.assign(estado, cajaVacia(), movimientosVacios());
let bajaMovimientos = null;
const gastosVacios = () => ({ gastos: null, errorGastos: false });
Object.assign(estado, gastosVacios());
let bajaGastos = null;
// Los gastos a cargo del inquilino se leen siempre: sin ellos los montos a cobrar estarían mal.
const cargosVacios = () => ({ cargos: { gastos: [] }, cargosListos: false, errorCargos: false });
Object.assign(estado, cargosVacios());
let bajaCargos = null;
const oyentes = new Set();
let bajas = [];
let usuario = null;

export const datos = () => estado;
export const alCambiar = (fn) => { oyentes.add(fn); return () => oyentes.delete(fn); };
const avisar = () => oyentes.forEach((fn) => fn());

// `periodoDesde`: se cargan los cobros desde ese mes (un año para atrás alcanza para el día a día).
export function iniciarDatos(perfil, periodoDesde) {
  detenerDatos();
  usuario = perfil;
  const cargadas = new Set();
  const suscribir = (nombre, q) => onSnapshot(q, (snap) => {
    estado[nombre] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    cargadas.add(nombre);
    estado.listo = cargadas.size >= 4;
    avisar();
  }, (err) => console.error('Error al leer ' + nombre, err));
  bajas = [
    suscribir('personas', collection(db, 'personas')),
    suscribir('propiedades', collection(db, 'propiedades')),
    suscribir('contratos', collection(db, 'contratos')),
    suscribir('pagos', query(collection(db, 'pagos'), where('periodo', '>=', periodoDesde))),
    onSnapshot(doc(db, 'config', 'indices'), (s) => { estado.indices = s.exists() ? s.data() : { ICL: 0, IPC: 0 }; avisar(); }),
    // el empleado tiene que filtrar por soloAdmin: sin ese filtro las reglas rechazan la consulta
    onSnapshot(visibles('cuentas'), (snap) => {
      Object.assign(estado, { cuentas: docs(snap), cuentasListas: true, errorCuentas: false });
      avisar();
    }, (err) => { console.error('Error al leer cuentas', err); estado.errorCuentas = true; avisar(); }),
    onSnapshot(doc(db, 'config', 'caja'), (s) => {
      Object.assign(estado, { caja: s.exists() ? s.data() : null, cajaLista: true, errorCaja: false });
      avisar();
    }, (err) => { console.error('Error al leer la configuración de caja', err); estado.errorCaja = true; avisar(); }),
  ];
  leerCargos();
}

const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const visibles = (coleccion) => (esAdmin(usuario) ? collection(db, coleccion) : query(collection(db, coleccion), where('soloAdmin', '==', false)));

// Los movimientos no se cargan al entrar a la app (lecturas del plan gratis): solo mientras una pantalla los pide.
// modo: 'caja' (todos los que el usuario puede ver), 'saldosIniciales' (solo administrador) o null (soltar).
export function verMovimientos(modo) {
  if (modo === estado.movimientosDe) return;
  if (bajaMovimientos) bajaMovimientos();
  bajaMovimientos = null;
  Object.assign(estado, movimientosVacios(), { movimientosDe: modo });
  if (!modo) return;
  const q = modo === 'saldosIniciales' ? query(collection(db, 'movimientos'), where('origen.tipo', '==', 'saldoInicial')) : visibles('movimientos');
  bajaMovimientos = onSnapshot(q, (snap) => { estado.movimientos = docs(snap); avisar(); },
    (err) => { console.error('Error al leer movimientos', err); estado.errorMovimientos = true; avisar(); });
}

// Los gastos de propiedades (colección serviciosPagados) también se leen solo mientras se está en Gastos.
export function verGastos(si) {
  if (si === !!bajaGastos) return;
  if (bajaGastos) bajaGastos();
  bajaGastos = null;
  Object.assign(estado, gastosVacios());
  if (!si) return;
  bajaGastos = onSnapshot(collection(db, 'serviciosPagados'), (snap) => { estado.gastos = docs(snap); avisar(); },
    (err) => { console.error('Error al leer gastos', err); estado.errorGastos = true; avisar(); });
}

export function leerCargos() {
  if (bajaCargos) bajaCargos();
  bajaCargos = onSnapshot(query(collection(db, 'serviciosPagados'), where('aCargo', '==', 'inquilino')), (snap) => {
    Object.assign(estado, { cargos: { ...estado.cargos, gastos: docs(snap) }, cargosListos: true, errorCargos: false });
    avisar();
  }, (err) => { console.error('Error al leer los cargos a inquilinos', err); estado.errorCargos = true; avisar(); });
}

export function detenerDatos() {
  bajas.forEach((baja) => baja());
  bajas = [];
  verMovimientos(null);
  verGastos(false);
  if (bajaCargos) bajaCargos();
  bajaCargos = null;
  Object.assign(estado, { personas: [], propiedades: [], contratos: [], pagos: [], listo: false }, cajaVacia(), cargosVacios());
}

const firma = () => ({ actualizadoPor: usuario?.uid || null, actualizadoEn: serverTimestamp() });

// Crea (sin id) o reemplaza campos (con id) de un documento. Devuelve el id.
export async function guardar(coleccion, id, data) {
  const ref = id ? doc(db, coleccion, id) : doc(collection(db, coleccion));
  const extra = id ? firma() : { ...firma(), creadoPor: usuario?.uid || null, creadoEn: serverTimestamp() };
  await setDoc(ref, { ...data, ...extra }, { merge: true });
  return ref.id;
}

export const actualizar = (coleccion, id, cambios) => updateDoc(doc(db, coleccion, id), { ...cambios, ...firma() });

// Un documento tal como está ahora (aunque no esté entre los cargados en pantalla), o null.
export async function leer(coleccion, id) {
  const s = await getDoc(doc(db, coleccion, id));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}

// Como `leer`, pero preguntando al servidor: sin conexión falla en vez de contestar desde la memoria.
export async function leerDelServidor(coleccion, id) {
  const s = await getDocFromServer(doc(db, coleccion, id));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}

// Todo lo que hay en la base, para la copia de seguridad (incluye los cobros de todos los años).
export async function leerTodo() {
  const leer = async (col) => (await getDocs(collection(db, col))).docs.map((x) => ({ id: x.id, ...x.data() }));
  const nombres = ['personas', 'propiedades', 'contratos', 'pagos', 'config', 'cuentas', 'movimientos', 'serviciosPagados'];
  const listas = await Promise.all(nombres.map(leer));
  return Object.fromEntries(nombres.map((n, i) => [n, listas[i]]));
}

// Borrado físico: solo el administrador, y solo lo que no tiene historia (lo controla cada pantalla).
export const borrar = (coleccion, id) => deleteDoc(doc(db, coleccion, id));

// ¿El contrato tiene algún cobro registrado? Busca en toda la base, no solo en el último año cargado.
export async function tieneCobros(contratoId) {
  const r = await getDocs(query(collection(db, 'pagos'), where('contractId', '==', contratoId)));
  return r.docs.some((x) => (x.data().pagado || 0) > 0 || (x.data().cobros || []).length > 0);
}

export const guardarIndices = (ICL, IPC) => setDoc(doc(db, 'config', 'indices'), { ICL, IPC, ...firma() });

// ---------- caja y bancos ----------
export const guardarFechaArranque = (fechaArranque) => setDoc(doc(db, 'config', 'caja'), { fechaArranque, ...firma() }, { merge: true });

export const crearMovimiento = (data) => guardar('movimientos', null, data);

// Un movimiento no se borra ni se edita: solo se le agrega "anulado" (las reglas no admiten ningún otro campo).
const marcaAnulado = (motivo) => ({ anulado: { por: usuario?.uid || null, en: serverTimestamp(), motivo } });
export const anularMovimiento = (id, motivo) => updateDoc(doc(db, 'movimientos', id), marcaAnulado(motivo));

// Un movimiento nuevo dentro de un lote.
const crearEnLote = (lote, { id, data }) =>
  lote.set(doc(db, 'movimientos', id), { ...data, ...firma(), creadoPor: usuario?.uid || null, creadoEn: serverTimestamp() });

// Varios movimientos que van juntos (las dos mitades de una transferencia): [{id, data}], en un solo lote.
export async function guardarMovimientos(nuevos) {
  const lote = writeBatch(db);
  nuevos.forEach((n) => crearEnLote(lote, n));
  await lote.commit();
}

export async function anularMovimientos(ids, motivo) {
  const lote = writeBatch(db);
  ids.forEach((id) => lote.update(doc(db, 'movimientos', id), marcaAnulado(motivo)));
  await lote.commit();
}

// Un cobro y sus movimientos se escriben en un solo lote: o se guarda todo o no se guarda nada.
// `nuevos`: [{id, data}] a crear; `anular`: ids de movimientos a anular.
export async function guardarCobro({ pagoId, pago, nuevos = [], anular = [], motivo }) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'pagos', pagoId), { ...pago, ...firma() }, { merge: true });
  nuevos.forEach((n) => crearEnLote(lote, n));
  anular.forEach((id) => lote.update(doc(db, 'movimientos', id), marcaAnulado(motivo)));
  await lote.commit();
}

// ---------- gastos de propiedades ----------
// El gasto y su movimiento se cargan, y se anulan, en un solo lote.
export async function guardarGasto({ gastoId, gasto, movimientoId, movimiento }) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'serviciosPagados', gastoId), { ...gasto, ...firma(), creadoPor: usuario?.uid || null, creadoEn: serverTimestamp() });
  crearEnLote(lote, { id: movimientoId, data: movimiento });
  await lote.commit();
}

export async function anularGasto(gasto, motivo) {
  const lote = writeBatch(db);
  lote.update(doc(db, 'serviciosPagados', gasto.id), marcaAnulado(motivo));
  lote.update(doc(db, 'movimientos', gasto.movimientoId), marcaAnulado(motivo));
  await lote.commit();
}

// ¿La propiedad tiene gastos (anulados también)? Pregunta al servidor, como tieneMovimientos.
export async function tieneGastos(propertyId) {
  const r = await getDocsFromServer(query(collection(db, 'serviciosPagados'), where('propertyId', '==', propertyId), limit(1)));
  return !r.empty;
}

// ---------- frenos de borrado (regla 12): solo borra el administrador, que puede leer todo ----------
const hayAlguno = async (coleccion, campo, valor) => !(await getDocsFromServer(query(collection(db, coleccion), where(campo, '==', valor), limit(1)))).empty;

// ¿El contrato tiene gastos o movimientos, anulados incluidos?
export const contratoConHistoria = async (contratoId) =>
  (await hayAlguno('serviciosPagados', 'contractId', contratoId)) || hayAlguno('movimientos', 'contractId', contratoId);

// ¿La persona figura en gastos o movimientos? La base no puede buscar un titular dentro del reparto:
// si no tiene gastos, se leen todos los movimientos (se hace muy de vez en cuando).
export async function personaConHistoria(personaId) {
  if (await hayAlguno('serviciosPagados', 'ownerId', personaId)) return true;
  return figuraEnMovimientos(docs(await getDocsFromServer(collection(db, 'movimientos'))), personaId);
}

// Pregunta al servidor: sin conexión tiene que fallar, no responder "no tiene" desde la memoria.
export async function tieneMovimientos(cuentaId) {
  const r = await getDocsFromServer(query(collection(db, 'movimientos'), where('cuentaId', '==', cuentaId), limit(1)));
  return !r.empty;
}

// Id nuevo sin escribir todavía (para armar lotes que se referencian entre sí).
export const nuevoId = (coleccion) => doc(collection(db, coleccion)).id;

// Cambios en lote sobre documentos existentes: [{coleccion, id, cambios}], de a 400 por tanda.
export async function actualizarLote(items) {
  for (let i = 0; i < items.length; i += 400) {
    const lote = writeBatch(db);
    items.slice(i, i + 400).forEach(({ coleccion, id, cambios }) => lote.update(doc(db, coleccion, id), { ...cambios, ...firma() }));
    await lote.commit();
  }
}

// Escritura en lote (importación): [{coleccion, id, data}], de a 400 por tanda.
export async function guardarLote(items) {
  for (let i = 0; i < items.length; i += 400) {
    const lote = writeBatch(db);
    items.slice(i, i + 400).forEach(({ coleccion, id, data }) =>
      lote.set(doc(db, coleccion, id), { ...data, ...firma(), creadoPor: usuario?.uid || null, creadoEn: serverTimestamp(), importado: true }));
    await lote.commit();
  }
}
