// Datos de la operación diaria, cargados en tiempo real desde Firestore.
// Las pantallas leen de `datos()`; cuando algo cambia en la base (lo cargue quien lo cargue), se avisa a `alCambiar`.
import { collection, collectionGroup, deleteDoc, deleteField, doc, FieldPath, getDoc, getDocFromServer, getDocs, getDocsFromServer, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { figuraEnMovimientos } from '../domain/caja.js';
import { periodoDesdeNecesario } from '../domain/consultas.js';
import { idAviso } from '../domain/avisos-aumento.js';
import { esAdmin } from '../domain/permisos.js';
import { boletaDeLaDeuda, entregaDeCaso, idDeuda } from '../domain/cierre.js';
import { primerPeriodo } from '../domain/servicios.js';
import { hoyArgentina } from '../domain/hoy.js';
import { CAMPOS_REACTIVAR } from '../domain/reactivar.js';
import { espejoReservadas, idMarca, marcaDelFijo } from '../domain/familia.js';

const estado = { personas: [], propiedades: [], contratos: [], pagos: [], listo: false };
// Sin los cobros del servidor no se puede saber quién debe: las pantallas esperan `pagosListos`.
const pagosSinLeer = () => ({ pagosListos: false, errorPagos: false });
// Un mes anterior a los que se leen siempre, mientras se lo mira en Cobranzas. `mesSinLeer`: el que todavía no llegó.
const mesVacio = () => ({ mesSinLeer: null, errorMes: false });
Object.assign(estado, mesVacio());
let mesPedido = null;
let bajaMes = null;
let pagosDeSiempre = [];
let pagosDelMes = [];
const juntarPagos = () => { estado.pagos = [...pagosDeSiempre, ...pagosDelMes]; };
// Sin leer los índices del servidor no se sabe si están en 0 o todavía no llegaron.
const indicesVacios = () => ({ indices: { ICL: 0, IPC: 0 }, indicesListos: false, errorIndices: false });
Object.assign(estado, pagosSinLeer(), indicesVacios());
// Caja y bancos va aparte: no condiciona `listo`, así el resto de la app no depende de estas lecturas.
const cajaVacia = () => ({ cuentas: [], cuentasListas: false, errorCuentas: false, caja: null, cajaLista: false, errorCaja: false });
const movimientosVacios = () => ({ movimientos: null, movimientosDe: null, errorMovimientos: false });
Object.assign(estado, cajaVacia(), movimientosVacios());
let bajaMovimientos = null;
const gastosVacios = () => ({ gastos: null, errorGastos: false });
Object.assign(estado, gastosVacios());
let bajaGastos = null;
const arreglosVacios = () => ({ arreglos: null, errorArreglos: false });
Object.assign(estado, arreglosVacios());
let bajaArreglos = null;
// Inicio lee solo los arreglos abiertos (Pendiente y En curso), no todo el historial.
const abiertosVacios = () => ({ arreglosAbiertos: null, errorArreglosAbiertos: false });
Object.assign(estado, abiertosVacios());
let bajaAbiertos = null;
const liquidacionesVacias = () => ({ liquidaciones: null, errorLiquidaciones: false });
Object.assign(estado, liquidacionesVacias());
let bajaLiquidaciones = null;
// Entradas de alquileres nuevos: todas en #/entrada, o solo las "para_confirmar" para el aviso en Inicio (admin).
const entradasVacias = () => ({ entradas: null, entradasModo: null, errorEntradas: false });
Object.assign(estado, entradasVacias());
let bajaEntradas = null;
// Boletas impagas de contratos finalizados (constancia): solo mientras se está en Deudores o en una ficha.
const boletasVacias = () => ({ boletasFinalizados: null, boletasListas: false, errorBoletas: false });
Object.assign(estado, boletasVacias());
let bajaBoletas = null;
// Avisos de aumento ya mandados: solo mientras se está en Aumentos. null = todavía no se leyeron.
const avisosVacios = () => ({ avisosAumento: null, errorAvisos: false });
Object.assign(estado, avisosVacios());
let bajaAvisos = null;
// Servicios para pagar: los gastos de los últimos meses y los "este mes no vino". Se piden al entrar en Inicio, Servicios o
// Carmencita y se conservan mientras dure la sesión (se vuelve seguido a esas pantallas y cada lectura cuenta).
const serviciosVacios = () => ({ gastosServicios: null, serviciosNoVino: null, boletasServicios: null, serviciosListos: false, errorServicios: false });
Object.assign(estado, serviciosVacios());
let bajasServicios = [];
// Cuentas de la familia: quiénes tienen, los pedidos sin aprobar y los nombres de las cuentas reservadas se leen siempre (son
// pocos y los usan Inicio, Caja, Cobranzas y Servicios); los renglones y lo importado, solo en su pantalla.
const familiaVacia = () => ({ familiares: [], pedidosFamilia: [], reservadas: {}, familiaLista: false, errorFamilia: false });
const renglonesVacios = () => ({ familiaRenglones: null, familiaImportaciones: null, errorFamiliaRenglones: false });
Object.assign(estado, familiaVacia(), renglonesVacios());
let bajasFamilia = [];
// Los adelantos de alquileres sin cobrar (son pocos) se leen siempre: Cobranzas, Deudores y las fichas los necesitan.
const adelantosVacios = () => ({ adelantos: [], adelantosListos: false, errorAdelantos: false });
Object.assign(estado, adelantosVacios());
// Los cobros de la firma (uno o dos por contrato): los usan Cobranzas y la ficha del contrato.
const firmasVacias = () => ({ cobrosFirma: [], firmasListas: false, errorFirmas: false });
Object.assign(estado, firmasVacias());
// Lo cargado a inquilinos (gastos y arreglos) se lee siempre: sin eso los montos a cobrar estarían mal.
const cargosVacios = () => ({ cargos: { gastos: [], arreglos: [] }, cargosListos: false, errorCargos: false });
Object.assign(estado, cargosVacios());
let bajasCargos = [];
// ---------- Carmencita ----------
// Los grupos y las tareas pendientes se escuchan siempre (Hoy y el número del menú); lo demás, incluido el equipo, solo en sus pantallas.
const caruVacio = () => ({ grupos: {}, gruposListos: false, caruTareas: null, caruTareasDe: null, errorCaru: false });
const configCaruVacia = () => ({ caruConfig: null, caruConfigListo: false, errorCaruConfig: false });
const equipoVacio = () => ({ equipo: [], equipoListo: false, errorEquipo: false });
const casosVacios = () => ({ caruCasos: null, errorCaruCasos: false });
const cerradosVacios = () => ({ caruCerrados: null, errorCaruCerrados: false });
const flujosVacios = () => ({ caruFlujos: null, errorCaruFlujos: false });
const casoVacio = () => ({ caruCaso: null });
const leadsVacios = () => ({ caruLeads: null, errorCaruLeads: false });
const fichaVacia = () => ({ caruFicha: null });
Object.assign(estado, caruVacio(), configCaruVacia(), equipoVacio(), casosVacios(), cerradosVacios(), flujosVacios(), casoVacio(), leadsVacios(), fichaVacia());
let bajasTareas = [];
let claveTareas = null;
let bajaEquipo = null;
let bajaCasos = null;
let bajaCerrados = null;
let limiteCerrados = 0;
let bajaFlujos = null;
let bajasCaso = [];

const oyentes = new Set();
let bajas = [];
let usuario = null;
// Cobros anteriores a `desde` (no están en `estado.pagos`): se leen una vez, recién cuando hacen falta.
let desde = null;
let anteriores = null;
let bajaPagos = null;
// si se toca un mes viejo, lo leído queda desactualizado
const olvidarAnteriores = (pagoId) => { if (pagoId.slice(-7) < desde) anteriores = null; };

export const datos = () => estado;
export const alCambiar = (fn) => { oyentes.add(fn); return () => oyentes.delete(fn); };
const avisar = () => oyentes.forEach((fn) => fn());

// Los cobros se cargan desde `haceUnAnio` (alcanza para el día a día), o antes si algún contrato controla la deuda
// desde antes: por eso su consulta se arma recién cuando llegan los contratos.
export function iniciarDatos(perfil, haceUnAnio, hoy) {
  detenerDatos();
  usuario = perfil;
  const cargadas = new Set();
  const llego = (nombre, snap) => {
    estado[nombre] = docs(snap);
    cargadas.add(nombre);
    estado.listo = cargadas.size >= 4;
  };
  const fallo = (nombre) => (err) => {
    console.error('Error al leer ' + nombre, err);
    // sin contratos tampoco se llegan a pedir los cobros
    if (nombre === 'pagos' || nombre === 'contratos') { estado.errorPagos = true; avisar(); }
  };
  const suscribir = (nombre, q, despues) => onSnapshot(q, (snap) => {
    llego(nombre, snap);
    if (despues) despues();
    avisar();
  }, fallo(nombre));
  // una sola consulta; se vuelve a armar solo si aparece un mes más viejo que el que ya se está leyendo
  const leerPagos = () => {
    const necesario = periodoDesdeNecesario(estado.contratos, haceUnAnio, hoy);
    if (bajaPagos && necesario >= desde) return;
    if (bajaPagos) bajaPagos();
    desde = necesario;
    anteriores = null;
    verMesAnterior(null);
    Object.assign(estado, pagosSinLeer());
    // lo que venga de la memoria antes que del servidor puede estar incompleto (o vacío, sin conexión): se ignora
    bajaPagos = onSnapshot(query(collection(db, 'pagos'), where('periodo', '>=', desde)), { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache && !estado.pagosListos) return;
      llego('pagos', snap);
      pagosDeSiempre = estado.pagos;
      juntarPagos();
      estado.pagosListos = true;
      avisar();
    }, fallo('pagos'));
  };
  bajas = [
    suscribir('personas', collection(db, 'personas')),
    suscribir('propiedades', collection(db, 'propiedades')),
    suscribir('contratos', collection(db, 'contratos'), leerPagos),
    // lo que venga de la memoria antes que del servidor puede estar vacío: no confundir "sin leer" con 0
    onSnapshot(doc(db, 'config', 'indices'), { includeMetadataChanges: true }, (s) => {
      if (s.metadata.fromCache && !estado.indicesListos) return;
      Object.assign(estado, { indices: s.exists() ? s.data() : { ICL: 0, IPC: 0 }, indicesListos: true, errorIndices: false });
      avisar();
    }, (err) => { console.error('Error al leer los índices', err); estado.errorIndices = true; avisar(); }),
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
  // lo que venga de la memoria antes que del servidor puede estar incompleto: se cobraría de más al propietario
  bajas.push(onSnapshot(query(collection(db, 'movimientos'), where('origen.tipo', '==', 'adelanto'), where('soloAdmin', '==', false)), { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache && !estado.adelantosListos) return;
    Object.assign(estado, { adelantos: docs(snap), adelantosListos: true, errorAdelantos: false });
    avisar();
  }, (err) => { console.error('Error al leer los adelantos', err); estado.errorAdelantos = true; avisar(); }));
  // igual que los adelantos: con una parte se ofrecería cobrar lo ya cobrado
  bajas.push(onSnapshot(collection(db, 'cobrosFirma'), { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache && !estado.firmasListas) return;
    Object.assign(estado, { cobrosFirma: docs(snap), firmasListas: true, errorFirmas: false });
    avisar();
  }, (err) => { console.error('Error al leer los cobros de la firma', err); estado.errorFirmas = true; avisar(); }));
  const llegaronFamilia = new Set();
  const escucharFamilia = (nombre, q, leer) => onSnapshot(q, (snap) => {
    llegaronFamilia.add(nombre);
    Object.assign(estado, { [nombre]: leer(snap), familiaLista: llegaronFamilia.size === 3 });
    avisar();
  }, (err) => { console.error('Error al leer las cuentas de la familia', err); estado.errorFamilia = true; avisar(); });
  bajas.push(
    escucharFamilia('familiares', collection(db, 'familiares'), docs),
    escucharFamilia('pedidosFamilia', query(collection(db, 'familiaRenglones'), where('reservado', '==', false), where('estado', '==', 'pendiente')), docs),
    escucharFamilia('reservadas', doc(db, 'config', 'cuentasReservadas'), (s) => (s.exists() ? s.data().cuentas || {} : {})),
  );
  bajas.push(onSnapshot(doc(db, 'config', 'caru'), (s) => {
    Object.assign(estado, { caruConfig: s.exists() ? s.data() : null, caruConfigListo: true });
    avisar();
  }, (err) => { console.error('Error al leer la configuración de Carmencita', err); estado.errorCaruConfig = true; avisar(); }));
  bajas.push(onSnapshot(doc(db, 'config', 'grupos'), (s) => {
    Object.assign(estado, { grupos: s.exists() ? s.data().grupos || {} : {}, gruposListos: true });
    verCaruTareas();
    avisar();
  }, (err) => { console.error('Error al leer los grupos', err); estado.errorCaru = true; avisar(); }));
}

// Los usuarios de la app (para nombrar responsables), solo mientras se está en Carmencita.
export function verCaruEquipo(si) {
  if (si === !!bajaEquipo) return;
  if (bajaEquipo) bajaEquipo();
  bajaEquipo = null;
  Object.assign(estado, equipoVacio());
  if (!si) return;
  bajaEquipo = onSnapshot(collection(db, 'usuarios'), (snap) => {
    Object.assign(estado, { equipo: snap.docs.map((x) => ({ uid: x.id, ...x.data() })).sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''))), equipoListo: true });
    avisar();
  }, (err) => { console.error('Error al leer el equipo', err); estado.errorEquipo = true; avisar(); });
}

// Las tareas pendientes, con cualquier fecha (el calendario muestra otras semanas y la lista de casos, el paso de cada
// uno). El administrador, todas; el empleado, las que puede ver. Cada pantalla filtra: el número del botón, hasta hoy.
// Se vuelve a armar si cambian mis grupos (para no avisar como nuevas las de un grupo al que me acaban de sumar).
export function verCaruTareas() {
  if (!usuario || !estado.gruposListos) return;
  const mios = Object.keys(estado.grupos).filter((g) => estado.grupos[g].miembros?.includes(usuario.uid)).sort();
  const clave = esAdmin(usuario) ? 'admin' : `equipo|${mios.join()}`;
  if (clave === claveTareas) return;
  soltarTareas();
  claveTareas = clave;
  const col = collection(db, 'caruTareas');
  const pendiente = where('estado', '==', 'pendiente');
  const consultas = [esAdmin(usuario) ? query(col, pendiente) : query(col, where('soloAdmin', '==', false), pendiente)];
  const partes = consultas.map(() => null);
  bajasTareas = consultas.map((q, i) => onSnapshot(q, (snap) => {
    // `local`: lo escribió esta computadora y todavía no volvió del servidor (no se avisa como tarea nueva)
    partes[i] = snap.docs.map((x) => ({ id: x.id, ...x.data(), local: x.metadata.hasPendingWrites }));
    if (partes.every(Boolean)) {
      estado.caruTareas = [...new Map(partes.flat().map((t) => [t.id, t])).values()];
      estado.errorCaru = false;
      estado.caruTareasDe = clave;
    }
    avisar();
  }, (err) => { console.error('Error al leer las tareas de Carmencita', err); estado.errorCaru = true; avisar(); }));
}
function soltarTareas() {
  bajasTareas.forEach((baja) => baja());
  bajasTareas = [];
  claveTareas = null;
}

const delEquipo = (col, ...filtros) => (esAdmin(usuario) ? query(collection(db, col), ...filtros) : query(collection(db, col), where('soloAdmin', '==', false), ...filtros));

export function verCaruCasos(si) {
  if (si === !!bajaCasos) return;
  if (bajaCasos) bajaCasos();
  bajaCasos = null;
  Object.assign(estado, casosVacios());
  if (!si) return;
  bajaCasos = onSnapshot(delEquipo('caruCasos', where('estado', '==', 'abierto')), (snap) => { estado.caruCasos = docs(snap); avisar(); },
    (err) => { console.error('Error al leer los casos', err); estado.errorCaruCasos = true; avisar(); });
}

// Los cerrados y cancelados, de a tandas (los más nuevos primero). `cuantos` = 0 los suelta.
export function verCaruCerrados(cuantos) {
  if (cuantos === limiteCerrados) return;
  if (bajaCerrados) bajaCerrados();
  bajaCerrados = null;
  limiteCerrados = cuantos;
  Object.assign(estado, cerradosVacios());
  if (!cuantos) return;
  bajaCerrados = onSnapshot(delEquipo('caruCasos', where('estado', 'in', ['cerrado', 'cancelado']), orderBy('creadoEn', 'desc'), limit(cuantos)), (snap) => { estado.caruCerrados = docs(snap); avisar(); },
    (err) => { console.error('Error al leer los casos terminados', err); estado.errorCaruCerrados = true; avisar(); });
}

export function verCaruFlujos(si) {
  if (si === !!bajaFlujos) return;
  if (bajaFlujos) bajaFlujos();
  bajaFlujos = null;
  Object.assign(estado, flujosVacios());
  if (!si) return;
  bajaFlujos = onSnapshot(collection(db, 'caruFlujos'), (snap) => { estado.caruFlujos = docs(snap); avisar(); },
    (err) => { console.error('Error al leer los flujos', err); estado.errorCaruFlujos = true; avisar(); });
}

// Un caso con sus tareas y lo que pasó en él, mientras se lo está viendo.
export function verCaruCaso(id) {
  if ((estado.caruCaso?.id || null) === id) return;
  bajasCaso.forEach((baja) => baja());
  bajasCaso = [];
  Object.assign(estado, casoVacio());
  if (!id) return;
  estado.caruCaso = { id, caso: undefined, tareas: null, eventos: null, error: false };
  const poner = (cambios) => { estado.caruCaso = { ...estado.caruCaso, ...cambios }; avisar(); };
  const fallo = (err) => { console.error('Error al leer el caso', err); poner({ error: true }); };
  bajasCaso = [
    onSnapshot(doc(db, 'caruCasos', id), (s) => poner({ caso: s.exists() ? { id: s.id, ...s.data() } : null }), fallo),
    onSnapshot(delEquipo('caruTareas', where('casoId', '==', id)), (snap) => poner({ tareas: docs(snap) }), fallo),
    onSnapshot(collection(db, 'caruCasos', id, 'eventos'), (snap) => poner({ eventos: docs(snap) }), fallo),
  ];
}

const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

// La memoria de ventas, mientras se está en Ventas.
let bajaLeads = null;
export function verCaruLeads(si) {
  if (si === !!bajaLeads) return;
  if (bajaLeads) bajaLeads();
  bajaLeads = null;
  Object.assign(estado, leadsVacios());
  if (!si) return;
  bajaLeads = onSnapshot(collection(db, 'caruLeads'), (snap) => { estado.caruLeads = docs(snap); avisar(); },
    (err) => { console.error('Error al leer la memoria de ventas', err); estado.errorCaruLeads = true; avisar(); });
}

// Los casos (los que se pueden ver) y las notas de una ficha.
let bajasFicha = [];
export function verCaruFicha(id) {
  if ((estado.caruFicha?.id || null) === id) return;
  bajasFicha.forEach((baja) => baja());
  bajasFicha = [];
  Object.assign(estado, fichaVacia());
  if (!id) return;
  estado.caruFicha = { id, casos: null, notas: null, error: false };
  const poner = (cambios) => { estado.caruFicha = { ...estado.caruFicha, ...cambios }; avisar(); };
  const fallo = (err) => { console.error('Error al leer la ficha de Ventas', err); poner({ error: true }); };
  bajasFicha = [
    onSnapshot(delEquipo('caruCasos', where('leadId', '==', id)), (snap) => poner({ casos: docs(snap) }), fallo),
    onSnapshot(collection(db, 'caruLeads', id, 'notas'), (snap) => poner({ notas: docs(snap) }), fallo),
  ];
}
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

// El mes que se está mirando en Cobranzas, si es anterior a los que se leen siempre. Al salir se suelta.
export function verMesAnterior(periodo) {
  const mes = periodo && desde && periodo < desde ? periodo : null;
  if (mes === mesPedido) return;
  if (bajaMes) bajaMes();
  bajaMes = null;
  mesPedido = mes;
  pagosDelMes = [];
  juntarPagos();
  Object.assign(estado, mesVacio(), { mesSinLeer: mes });
  if (!mes) return;
  // lo que venga de la memoria antes que del servidor puede estar incompleto: figuraría impago algo pagado
  bajaMes = onSnapshot(query(collection(db, 'pagos'), where('periodo', '==', mes)), { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache && estado.mesSinLeer) return;
    pagosDelMes = docs(snap);
    juntarPagos();
    estado.mesSinLeer = null;
    avisar();
  }, (err) => { console.error('Error al leer los cobros de ' + mes, err); estado.errorMes = true; avisar(); });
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

// Lo que venga de la memoria antes que del servidor puede estar incompleto: se avisaría de pagar algo ya pagado.
export function verServicios() {
  if (bajasServicios.length) return;
  const desde = primerPeriodo(hoyArgentina());
  const escuchar = (nombre, q) => onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache && !estado[nombre]) return;
    estado[nombre] = snap.docs.map((x) => ({ id: x.id, ...x.data({ serverTimestamps: 'estimate' }) }));
    estado.serviciosListos = !!estado.gastosServicios && !!estado.serviciosNoVino && !!estado.boletasServicios;
    avisar();
  }, (err) => { console.error('Error al leer los servicios para pagar', err); estado.errorServicios = true; avisar(); });
  bajasServicios = [
    escuchar('gastosServicios', query(collection(db, 'serviciosPagados'), where('fecha', '>=', `${desde}-01`))),
    escuchar('serviciosNoVino', query(collection(db, 'serviciosNoVino'), where('periodo', '>=', desde))),
    escuchar('boletasServicios', collection(db, 'boletasServicios')),
  ];
}
function soltarServicios() {
  bajasServicios.forEach((baja) => baja());
  bajasServicios = [];
  Object.assign(estado, serviciosVacios());
}

export function verFamilia(si) {
  if (si === !!bajasFamilia.length) return;
  bajasFamilia.forEach((baja) => baja());
  bajasFamilia = [];
  Object.assign(estado, renglonesVacios());
  if (!si) return;
  // lo que venga de la memoria antes que del servidor puede estar incompleto: el saldo estaría mal
  const escuchar = (nombre, q) => onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache && !estado[nombre]) return;
    estado[nombre] = snap.docs.map((x) => ({ id: x.id, ...x.data({ serverTimestamps: 'estimate' }) }));
    avisar();
  }, (err) => { console.error('Error al leer los renglones de la familia', err); estado.errorFamiliaRenglones = true; avisar(); });
  // al empleado, sin lo que salió de una cuenta reservada (así lo exigen las reglas)
  const renglones = collection(db, 'familiaRenglones');
  bajasFamilia = [
    escuchar('familiaRenglones', esAdmin(usuario) ? renglones : query(renglones, where('reservado', '==', false))),
    escuchar('familiaImportaciones', collection(db, 'familiaImportaciones')),
  ];
}

// "Este mes no vino": no se borra; al deshacerlo queda anulado, con quién y cuándo.
export async function guardarNoVino(marca) {
  const ref = doc(collection(db, 'serviciosNoVino'));
  await setDoc(ref, { ...marca, por: usuario.uid, en: serverTimestamp() });
  return ref.id;
}
export const anularNoVino = (id) => updateDoc(doc(db, 'serviciosNoVino', id), { anulado: { por: usuario.uid, en: serverTimestamp() } });

// Los arreglos, todos, solo mientras se está en Arreglos.
export function verArreglos(si) {
  if (si === !!bajaArreglos) return;
  if (bajaArreglos) bajaArreglos();
  bajaArreglos = null;
  Object.assign(estado, arreglosVacios());
  if (!si) return;
  bajaArreglos = onSnapshot(collection(db, 'arreglos'), (snap) => { estado.arreglos = docs(snap); avisar(); },
    (err) => { console.error('Error al leer arreglos', err); estado.errorArreglos = true; avisar(); });
}

// Los arreglos Pendiente y En curso, solo mientras se está en Inicio.
export function verArreglosAbiertos(si) {
  if (si === !!bajaAbiertos) return;
  if (bajaAbiertos) bajaAbiertos();
  bajaAbiertos = null;
  Object.assign(estado, abiertosVacios());
  if (!si) return;
  bajaAbiertos = onSnapshot(query(collection(db, 'arreglos'), where('etapa', 'in', ['Pendiente', 'En curso'])), (snap) => { estado.arreglosAbiertos = docs(snap); avisar(); },
    (err) => { console.error('Error al leer los arreglos abiertos', err); estado.errorArreglosAbiertos = true; avisar(); });
}

// Las liquidaciones a propietarios, solo mientras se está en una pantalla que las usa.
export function verLiquidaciones(si) {
  if (si === !!bajaLiquidaciones) return;
  if (bajaLiquidaciones) bajaLiquidaciones();
  bajaLiquidaciones = null;
  Object.assign(estado, liquidacionesVacias());
  if (!si) return;
  bajaLiquidaciones = onSnapshot(collection(db, 'liquidaciones'), (snap) => { estado.liquidaciones = docs(snap); avisar(); },
    (err) => { console.error('Error al leer liquidaciones', err); estado.errorLiquidaciones = true; avisar(); });
}

// Entradas de alquileres nuevos: 'todas' (pantalla Entrada), 'pendientes' (aviso en Inicio para admin) o null (soltar).
export function verEntradas(modo) {
  if (modo === estado.entradasModo) return;
  if (bajaEntradas) bajaEntradas();
  bajaEntradas = null;
  Object.assign(estado, entradasVacias(), { entradasModo: modo });
  if (!modo) return;
  const q = modo === 'pendientes'
    ? query(collection(db, 'entradas'), where('estado', '==', 'para_confirmar'))
    : collection(db, 'entradas');
  bajaEntradas = onSnapshot(q, (snap) => {
    estado.entradas = snap.docs.map((x) => ({ id: x.id, ...x.data(), local: x.metadata.hasPendingWrites }));
    estado.errorEntradas = false;
    avisar();
  }, (err) => { console.error('Error al leer entradas', err); estado.errorEntradas = true; avisar(); });
}

// Los avisos de aumento que rigen desde `desdeFecha`; sin fecha, se sueltan.
export function verAvisosAumento(desdeFecha) {
  if (!!desdeFecha === !!bajaAvisos) return;
  if (bajaAvisos) bajaAvisos();
  bajaAvisos = null;
  Object.assign(estado, avisosVacios());
  if (!desdeFecha) return;
  bajaAvisos = onSnapshot(query(collection(db, 'avisosAumento'), where('fecha', '>=', desdeFecha)), { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache && !estado.avisosAumento) return;
    // `estimate`: el recién marcado todavía no volvió con la hora del servidor
    estado.avisosAumento = snap.docs.map((x) => ({ id: x.id, ...x.data({ serverTimestamps: 'estimate' }) }));
    avisar();
  }, (err) => { console.error('Error al leer los avisos de aumento', err); estado.errorAvisos = true; avisar(); });
}

export const registrarAvisoAumento = ({ contractId, fecha, nuevo, moneda }) =>
  setDoc(doc(db, 'avisosAumento', idAviso(contractId, fecha)), { contractId, fecha, nuevo, moneda, por: usuario.uid, en: serverTimestamp() });

// Boletas impagas de contratos finalizados: solo mientras se está en Deudores o en la ficha de una propiedad.
export function verBoletasFinalizados(si) {
  if (si === !!bajaBoletas) return;
  if (bajaBoletas) bajaBoletas();
  bajaBoletas = null;
  Object.assign(estado, boletasVacias());
  if (!si) return;
  // lo que venga de la memoria antes que del servidor puede estar vacío: "sin leer" no es "no debe nada"
  bajaBoletas = onSnapshot(collection(db, 'boletasFinalizados'), { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache && !estado.boletasListas) return;
    Object.assign(estado, { boletasFinalizados: docs(snap), boletasListas: true, errorBoletas: false });
    avisar();
  }, (err) => { console.error('Error al leer las boletas de contratos finalizados', err); estado.errorBoletas = true; avisar(); });
}

export function reintentarBoletasFinalizados() {
  verBoletasFinalizados(false);
  verBoletasFinalizados(true);
  avisar();
}

const soltarCargos = () => { bajasCargos.forEach((baja) => baja()); bajasCargos = []; };

export function leerCargos() {
  soltarCargos();
  Object.assign(estado, cargosVacios());
  const llegaron = new Set();
  const escuchar = (nombre, coleccion, campo) => onSnapshot(query(collection(db, coleccion), where(campo, '==', 'inquilino')), (snap) => {
    llegaron.add(nombre);
    Object.assign(estado, { cargos: { ...estado.cargos, [nombre]: docs(snap) }, cargosListos: llegaron.size === 2 });
    avisar();
  }, (err) => { console.error('Error al leer los cargos a inquilinos', err); estado.errorCargos = true; avisar(); });
  bajasCargos = [escuchar('gastos', 'serviciosPagados', 'aCargo'), escuchar('arreglos', 'arreglos', 'pagaQuien')];
  avisar();
}

export function detenerDatos() {
  bajas.forEach((baja) => baja());
  bajas = [];
  if (bajaPagos) bajaPagos();
  bajaPagos = null;
  pagosDeSiempre = [];
  verMesAnterior(null);
  verMovimientos(null);
  verGastos(false);
  verArreglos(false);
  verArreglosAbiertos(false);
  verLiquidaciones(false);
  verEntradas(null);
  verBoletasFinalizados(false);
  verAvisosAumento(null);
  soltarServicios();
  verFamilia(false);
  Object.assign(estado, adelantosVacios(), firmasVacias(), familiaVacia());
  soltarCargos();
  soltarTareas();
  verCaruEquipo(false);
  verCaruCasos(false);
  verCaruCerrados(0);
  verCaruFlujos(false);
  verCaruCaso(null);
  verCaruLeads(false);
  verCaruFicha(null);
  anteriores = null;
  Object.assign(estado, { personas: [], propiedades: [], contratos: [], pagos: [], listo: false }, pagosSinLeer(), indicesVacios(), cajaVacia(), cargosVacios(), caruVacio(), configCaruVacia());
}

const firma = () => ({ actualizadoPor: usuario?.uid || null, actualizadoEn: serverTimestamp() });

// Crea (sin id) o reemplaza campos (con id) de un documento. Devuelve el id.
export async function guardar(coleccion, id, data) {
  const ref = id ? doc(db, coleccion, id) : doc(collection(db, coleccion));
  const extra = id ? firma() : { ...firma(), creadoPor: usuario?.uid || null, creadoEn: serverTimestamp() };
  await setDoc(ref, { ...data, ...extra }, { merge: true });
  if (coleccion === 'pagos') olvidarAnteriores(ref.id);
  return ref.id;
}

// Los cobros de más de un año atrás (falla sin conexión, en vez de contestar con lo que haya en memoria).
export async function pagosAnteriores() {
  if (!anteriores) anteriores = docs(await getDocsFromServer(query(collection(db, 'pagos'), where('periodo', '<', desde))));
  return anteriores;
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
  const nombres = ['personas', 'propiedades', 'contratos', 'pagos', 'cobrosFirma', 'config', 'cuentas', 'movimientos', 'serviciosPagados', 'arreglos', 'liquidaciones',
    'entradas', 'boletasFinalizados', 'serviciosNoVino', 'boletasServicios', 'familiares', 'familiaRenglones', 'familiaImportaciones', 'caruFlujos', 'caruCasos', 'caruTareas', 'caruLeads'];
  // las subcolecciones de Carmencita, todas juntas: cada una guarda de qué caso o de qué lead es
  const hijos = async (col, padre) => (await getDocs(collectionGroup(db, col))).docs.map((x) => ({ [padre]: x.ref.parent.parent.id, id: x.id, ...x.data() }));
  const [listas, caruEventos, caruNotas] = await Promise.all([Promise.all(nombres.map(leer)), hijos('eventos', 'casoId'), hijos('notas', 'leadId')]);
  return { ...Object.fromEntries(nombres.map((n, i) => [n, listas[i]])), caruEventos, caruNotas };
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
// `nuevos`: [{id, data}] a crear; `anular`: ids de movimientos a anular. Si van a una cuenta corriente, también su renglón
// (tiene el mismo id): `renglon`, al crear, y `renglones`, los ids a anular.
export async function guardarCobro({ pagoId, pago, nuevos = [], anular = [], renglones = [], motivo, contrato }) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'pagos', pagoId), { ...pago, ...firma() }, { merge: true });
  if (contrato) lote.update(doc(db, 'contratos', contrato.id), { ...contrato.cambios, ...firma() });
  nuevos.forEach((n) => { crearEnLote(lote, n); if (n.renglon) crearRenglonEnLote(lote, n.id, n.renglon); });
  anular.forEach((id) => lote.update(doc(db, 'movimientos', id), marcaAnulado(motivo)));
  renglones.forEach((id) => lote.update(doc(db, 'familiaRenglones', id), marcaAnulado(motivo)));
  await lote.commit();
  olvidarAnteriores(pagoId);
}

// El cobro de la firma: su documento, sus movimientos y el primer mes (si se cobró), en un solo lote.
export async function guardarFirma({ id, firma: data, movimientos, pagoId, pago }) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'cobrosFirma', id), { ...data, creadoPor: usuario?.uid || null, creadoEn: serverTimestamp() });
  movimientos.forEach((m) => crearEnLote(lote, m));
  if (pagoId) lote.set(doc(db, 'pagos', pagoId), { ...pago, ...firma() }, { merge: true });
  await lote.commit();
  if (pagoId) olvidarAnteriores(pagoId);
}
export async function anularFirma({ id, movimientos, pagoId, pago, motivo }) {
  const lote = writeBatch(db);
  lote.update(doc(db, 'cobrosFirma', id), marcaAnulado(motivo));
  movimientos.forEach((m) => lote.update(doc(db, 'movimientos', m), marcaAnulado(motivo)));
  if (pagoId) lote.set(doc(db, 'pagos', pagoId), { ...pago, ...firma() }, { merge: true });
  await lote.commit();
  if (pagoId) olvidarAnteriores(pagoId);
}
// Lo que hace falta para cobrarla, del servidor: sin conexión falla en vez de cobrar con lo que haya en memoria.
export async function firmaDelServidor(contratoId) {
  const [contrato, pagos, firmas] = await Promise.all([leerDelServidor('contratos', contratoId), porContratos('pagos', [contratoId]), porContratos('cobrosFirma', [contratoId])]);
  return { contrato, pagos, firmas };
}

// ---------- gastos de propiedades ----------
// Cada gasto y su movimiento se cargan, y se anulan, en un solo lote. Los de un pago de complejo van todos en el mismo.
export async function guardarGastos(lista) {
  const lote = writeBatch(db);
  lista.forEach(({ gastoId, gasto, movimientoId, movimiento, boleta, renglon }) => {
    lote.set(doc(db, 'serviciosPagados', gastoId), { ...gasto, ...firma(), creadoPor: usuario?.uid || null, creadoEn: serverTimestamp() });
    if (boleta) crearBoletaServicio(lote, boleta.id, { ...boleta.data, gastoId });
    crearEnLote(lote, { id: movimientoId, data: movimiento });
    // pagado desde el banco de alguien de la familia
    if (renglon) crearRenglonEnLote(lote, movimientoId, renglon);
  });
  await lote.commit();
}
export const guardarGasto = (g) => guardarGastos([g]);

export async function anularGastos(gastos, motivo) {
  const lote = writeBatch(db);
  gastos.forEach((g) => {
    lote.update(doc(db, 'serviciosPagados', g.id), marcaAnulado(motivo));
    lote.update(doc(db, 'movimientos', g.movimientoId), marcaAnulado(motivo));
    if (g.boletaServicioId) lote.update(doc(db, 'boletasServicios', g.boletaServicioId), quienYCuando());
    if (g.pagadoPor) lote.update(doc(db, 'familiaRenglones', g.movimientoId), marcaAnulado(motivo));
  });
  await lote.commit();
}
export const anularGasto = (gasto, motivo) => anularGastos([gasto], motivo);

// ---------- cuentas de la familia ----------
// El renglón tiene el id de su movimiento: nacen y se anulan en el mismo lote.
const crearRenglonEnLote = (lote, id, data) => lote.set(doc(db, 'familiaRenglones', id), { ...data, creadoPor: usuario.uid, creadoEn: serverTimestamp() });
// Lo único que el empleado sabe de las cuentas solo del administrador: nombre, moneda y si están activas.
const espejarEnLote = (lote, cuentas) => lote.set(doc(db, 'config', 'cuentasReservadas'), { cuentas: espejoReservadas(cuentas), ...firma() });
// Una cuenta y el espejo de las reservadas, juntos.
export async function guardarCuenta(id, data) {
  const ref = id ? doc(db, 'cuentas', id) : doc(collection(db, 'cuentas'));
  const lote = writeBatch(db);
  lote.set(ref, { ...data, ...firma(), ...(id ? {} : { creadoPor: usuario.uid, creadoEn: serverTimestamp() }) }, { merge: true });
  espejarEnLote(lote, [...estado.cuentas.filter((c) => c.id !== ref.id), { ...estado.cuentas.find((c) => c.id === ref.id), ...data, id: ref.id }]);
  await lote.commit();
}
export async function crearFamiliar(personaId, tipo) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'familiares', personaId), { tipo, activo: true, grupos: [], fijos: [], ...firma(), creadoPor: usuario.uid, creadoEn: serverTimestamp() });
  espejarEnLote(lote, estado.cuentas);
  await lote.commit();
}

// `movimiento`: null si no mueve la caja (o es un pedido). Un gasto fijo pagado deja la marca del mes; un pedido, recién al aprobarse.
const marcarFijo = (lote, id, renglon) => { if (renglon.fijoId) lote.set(doc(db, 'serviciosNoVino', idMarca(id)), { ...marcaDelFijo(renglon), por: usuario.uid, en: serverTimestamp() }); };
export async function guardarCarga(id, { renglon, movimiento }) {
  const lote = writeBatch(db);
  crearRenglonEnLote(lote, id, renglon);
  if (movimiento) crearEnLote(lote, { id, data: movimiento });
  if (renglon.estado !== 'pendiente') marcarFijo(lote, id, renglon);
  await lote.commit();
}
export async function anularRenglon(r, conMovimiento, motivo) {
  const lote = writeBatch(db);
  lote.update(doc(db, 'familiaRenglones', r.id), marcaAnulado(motivo));
  if (conMovimiento) lote.update(doc(db, 'movimientos', r.id), marcaAnulado(motivo));
  if (r.fijoId) lote.update(doc(db, 'serviciosNoVino', idMarca(r.id)), quienYCuando());
  await lote.commit();
}
const resuelto = (motivo) => ({ resuelto: { por: usuario.uid, en: serverTimestamp(), ...(motivo ? { motivo } : {}) } });
export async function aprobarPedido(r, { cambios, movimiento }) {
  const lote = writeBatch(db);
  lote.update(doc(db, 'familiaRenglones', r.id), { ...cambios, ...resuelto() });
  crearEnLote(lote, { id: r.id, data: movimiento });
  marcarFijo(lote, r.id, r);
  await lote.commit();
}
export const cerrarPedido = (id, como, motivo) => updateDoc(doc(db, 'familiaRenglones', id), { estado: como, ...resuelto(motivo) });

// "Solo informativo" a deuda y al revés: se agrega un cambio, con quién y cuándo.
export function convertirRenglon(r, a) {
  const importado = r.importado && estado.familiaImportaciones.find((x) => x.id === r.importacionId);
  const n = Object.keys((importado || r).cambios || {}).length + 1;
  const cambio = { [`cambios.${n}`]: { a, por: usuario.uid, en: serverTimestamp(), ...(importado ? { fila: r.fila } : {}) } };
  return importado ? updateDoc(doc(db, 'familiaImportaciones', r.importacionId), cambio) : updateDoc(doc(db, 'familiaRenglones', r.id), { tipo: a, ...cambio });
}

// Las de una persona, del servidor (Cobranzas no las tiene cargadas).
export const importacionesDe = async (personaId) => docs(await getDocsFromServer(query(collection(db, 'familiaImportaciones'), where('personaId', '==', personaId))));
// Con los grupos nuevos de la planilla, todo junto. Si ya existe ese id, las reglas la rechazan.
export async function guardarImportacion(id, data, grupos) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'familiaImportaciones', id), { ...data, cambios: {}, creadoPor: usuario.uid, creadoEn: serverTimestamp() });
  if (grupos) lote.update(doc(db, 'familiares', data.personaId), { grupos, ...firma() });
  await lote.commit();
}
export const anularImportacion = (id) => updateDoc(doc(db, 'familiaImportaciones', id), marcaAnulado('Importación deshecha'));

// Las liquidaciones que incluyen alguno de esos movimientos (hasta 30). Se pregunta al servidor y solo trae esas.
export const liquidacionesCon = async (movimientoIds) =>
  docs(await getDocsFromServer(query(collection(db, 'liquidaciones'), where('movimientos', 'array-contains-any', movimientoIds))));

// ---------- liquidaciones ----------
// El id es el número: si otra persona lo usó recién, las reglas rechazan esta escritura y no se pisa nada.
// La liquidación y sus movimientos (adelantos y ajuste de honorarios), en un solo lote.
export async function emitirLiquidacion(id, data, movimientos = [], aviso = null) {
  const lote = writeBatch(db);
  lote.set(doc(db, 'liquidaciones', id), { ...data, ...firma(), creadoEn: serverTimestamp() });
  movimientos.forEach((m) => crearEnLote(lote, m));
  // la tarea de Carmencita que le avisa al administrador, junto con lo que avisa
  if (aviso) {
    lote.set(doc(db, 'caruCasos', aviso.casoId), { ...aviso.caso, ...firma(), creadoPor: usuario.uid, creadoEn: serverTimestamp() });
    lote.set(doc(db, 'caruTareas', aviso.casoId), { ...aviso.tarea, ...firma(), creadaEn: serverTimestamp() });
  }
  await lote.commit();
}

// Los pagos y sus egresos van juntos en un solo lote; las reglas rechazan uno sin el otro.
export async function registrarPago({ id, movimientos, compensaciones = [], cambios }) {
  const lote = writeBatch(db);
  [...movimientos, ...compensaciones].forEach((m) => crearEnLote(lote, m));
  lote.update(doc(db, 'liquidaciones', id), { ...cambios, ...firma() });
  await lote.commit();
}

export async function deshacerPago({ id, movimientoId, compensaciones = [], cambios, motivo }) {
  const lote = writeBatch(db);
  [movimientoId, ...compensaciones].forEach((m) => lote.update(doc(db, 'movimientos', m), marcaAnulado(motivo)));
  lote.update(doc(db, 'liquidaciones', id), { ...cambios, ...firma() });
  await lote.commit();
}

// `movimientos`: ids de sus adelantos y de su ajuste de honorarios, que se anulan con ella.
export async function anularLiquidacion(id, cambios, motivo, movimientos = []) {
  const lote = writeBatch(db);
  lote.update(doc(db, 'liquidaciones', id), { ...cambios, anulada: marcaAnulado(motivo).anulado, ...firma() });
  movimientos.forEach((m) => lote.update(doc(db, 'movimientos', m), marcaAnulado(motivo)));
  await lote.commit();
}

// ---------- arreglos ----------
// Cambia campos de un arreglo y saca los de `quitar`.
const sinCampos = (claves) => Object.fromEntries(claves.map((k) => [k, deleteField()]));
export const cambiarArreglo = (id, cambios, quitar = []) => actualizar('arreglos', id, { ...cambios, ...sinCampos(quitar) });

// El pago al técnico y su movimiento, y la anulación de los dos, van en un solo lote.
export async function guardarPagoArreglo({ arregloId, cambios, movimientoId, movimiento }) {
  const lote = writeBatch(db);
  lote.update(doc(db, 'arreglos', arregloId), { ...cambios, ...firma() });
  crearEnLote(lote, { id: movimientoId, data: movimiento });
  await lote.commit();
}

// El arreglo suelta el movimiento (`quitar`: los campos del pago) y el movimiento queda anulado.
export async function anularPagoArreglo(arreglo, { cambios, quitar }, motivo) {
  const lote = writeBatch(db);
  lote.update(doc(db, 'arreglos', arreglo.id), { ...cambios, ...sinCampos(quitar) });
  lote.update(doc(db, 'movimientos', arreglo.movimientoId), marcaAnulado(motivo));
  await lote.commit();
}

// Uno que tuvo un pago ya anulado: agrega solo `anulado`; la caja no se toca.
export const anularArreglo = (id, motivo) => updateDoc(doc(db, 'arreglos', id), marcaAnulado(motivo));

// "Deshacer" un borrado: el documento vuelve tal cual estaba.
export const restaurarArreglo = (id, data) => setDoc(doc(db, 'arreglos', id), data);

export const propiedadConArreglos = (propertyId) => hayAlguno('arreglos', 'propertyId', propertyId);
export const contratoConArreglos = (contratoId) => hayAlguno('arreglos', 'contractId', contratoId);

// ---------- boletas impagas de contratos finalizados (constancia) ----------
export const crearBoletaFinalizado = (data) => guardar('boletasFinalizados', null, data);
export const pagarBoletaFinalizado = (id, { fecha, nota = '' }) =>
  updateDoc(doc(db, 'boletasFinalizados', id), { pagada: { fecha, nota, por: usuario?.uid || null, en: serverTimestamp() }, ...firma() });
export const deshacerPagoBoletaFinalizado = (id) =>
  updateDoc(doc(db, 'boletasFinalizados', id), { pagada: null, ...firma() });
// Si nació de la calculadora, se anula también su boleta de servicio: el seguimiento la vuelve a esperar.
function anularDeudaEnLote(lote, id, motivo) {
  lote.update(doc(db, 'boletasFinalizados', id), { anulada: { motivo, por: usuario?.uid || null, en: serverTimestamp() }, ...firma() });
  const boletaServicio = boletaDeLaDeuda(id);
  if (boletaServicio) lote.update(doc(db, 'boletasServicios', boletaServicio), quienYCuando());
}
export async function anularBoletaFinalizado(id, motivo) {
  const lote = writeBatch(db);
  anularDeudaEnLote(lote, id, motivo);
  await lote.commit();
}
export const boletasDelServidor = (contratoId) => porContratos('boletasFinalizados', [contratoId]);
export const contratoConBoletas = async (contratoId) => (await hayAlguno('boletasFinalizados', 'contractId', contratoId))
  || (await hayAlguno('boletasServicios', 'contractId', contratoId)) || hayAlguno('boletasServicios', 'contratoNuevoId', contratoId);

// ---------- cierre de contrato: entrega de llaves, seguimiento y boletas de servicios ----------
const quienYCuando = () => ({ anulado: { por: usuario.uid, en: serverTimestamp() } });
const firmarEntrega = (entrega) => ({ ...entrega, por: usuario.uid, en: serverTimestamp() });
export const finalizarContrato = (id, { finalizadoEl, entrega }) => actualizar('contratos', id, { estado: 'Finalizado', finalizadoEl, finalizadoFirma: { por: usuario.uid, en: serverTimestamp() }, ...(entrega ? { entrega: firmarEntrega(entrega) } : {}) });
// el "Deshacer" de finalizar: también saca la entrega y el seguimiento
export const deshacerFinalizar = (id) => actualizar('contratos', id, { estado: 'Activo', ...sinCampos(['entrega', 'finalizadoFirma']) });
// Todo lo que hace falta para reactivar uno finalizado, del servidor: si algo no se puede leer falla todo.
export async function leerParaReactivar(id) {
  const contrato = await leerDelServidor('contratos', id);
  if (!contrato) throw new Error('El contrato ya no existe');
  const dePropiedad = async (coleccion) => docs(await getDocsFromServer(query(collection(db, coleccion), where('propertyId', '==', contrato.propertyId))));
  const [historia, propiedad, contratos, boletasServicios] = await Promise.all([
    historialDeContrato(id), leerDelServidor('propiedades', contrato.propertyId), dePropiedad('contratos'), dePropiedad('boletasServicios')]);
  return { contrato, propiedad, contratos, boletasServicios, ...historia };
}
// `antes`: lo que tenía (`antesDeReactivar`); queda como registro y con eso se deshace.
export const reactivarContrato = (id, { antes, deudaDesde }) => actualizar('contratos', id, {
  ...sinCampos(CAMPOS_REACTIVAR), estado: 'Activo', deudaDesde, reactivado: { por: usuario.uid, en: serverTimestamp(), antes },
});
export const deshacerReactivar = (id, antes) => actualizar('contratos', id, { ...sinCampos(CAMPOS_REACTIVAR), ...antes });
export const guardarEntrega = (id, entrega) => actualizar('contratos', id, { entrega: entrega ? firmarEntrega(entrega) : deleteField() });
// Cerrar un servicio a mano (motivo) o reabrirlo (null). La clave puede tener cualquier letra: va como FieldPath.
export const cerrarSeguimiento = (id, clave, motivo) => updateDoc(doc(db, 'contratos', id),
  new FieldPath('entrega', 'cerrados', clave), motivo ? { motivo, por: usuario.uid, en: serverTimestamp() } : deleteField(),
  'entrega.por', usuario.uid, 'entrega.en', serverTimestamp(), 'actualizadoPor', usuario.uid, 'actualizadoEn', serverTimestamp());

const crearBoletaServicio = (lote, id, data) => lote.set(doc(db, 'boletasServicios', id), { ...data, creadoPor: usuario.uid, creadoEn: serverTimestamp() });
// `deuda`: la boleta impaga del inquilino que se fue (null si le toca al nuevo inquilino). La del propietario va con su gasto.
export async function guardarBoletaServicio(id, data, deuda) {
  const lote = writeBatch(db);
  crearBoletaServicio(lote, id, data);
  if (deuda) lote.set(doc(db, 'boletasFinalizados', idDeuda(id)), { ...deuda, ...firma(), creadoPor: usuario.uid, creadoEn: serverTimestamp() });
  await lote.commit();
}
export const anularBoletaServicio = (id) => updateDoc(doc(db, 'boletasServicios', id), quienYCuando());

// La entrega que se cargó en Carmencita para este contrato, si hay un caso.
export async function entregaDeCarmencita(contractId) {
  const casos = await getDocsFromServer(delEquipo('caruCasos', where('contractId', '==', contractId)));
  const eventos = await Promise.all(casos.docs.filter((c) => c.data().estado !== 'cancelado').map((c) => getDocsFromServer(collection(db, 'caruCasos', c.id, 'eventos'))));
  const leidas = eventos.map((s) => entregaDeCaso(docs(s)));
  return { fecha: leidas.map((x) => x.fecha).filter(Boolean).sort().pop() || '', lecturas: Object.assign({}, ...leidas.map((x) => x.lecturas)) };
}

// Cierre de deuda de un contrato finalizado: todo en un solo lote (contrato + boletas anuladas o nuevas).
export async function corregirDeudaFinalizado({ contractId, deudaCerrada, anularBoletas = [], motivoAnulacion = '', nuevasBoletas = [] }) {
  const lote = writeBatch(db);
  lote.update(doc(db, 'contratos', contractId), {
    deudaCerrada: { ...deudaCerrada, por: usuario?.uid || null, en: serverTimestamp() },
    ...firma(),
  });
  anularBoletas.forEach((id) => {
    anularDeudaEnLote(lote, id, motivoAnulacion);
  });
  nuevasBoletas.forEach((data) => {
    lote.set(doc(collection(db, 'boletasFinalizados')), { ...data, ...firma(), creadoPor: usuario?.uid || null, creadoEn: serverTimestamp() });
  });
  await lote.commit();
}

export const deshacerCierreDeuda = (contractId) =>
  updateDoc(doc(db, 'contratos', contractId), { deudaCerrada: deleteField(), ...firma() });

// Recuperar un contrato borrado: si tenía `deudaCerrada`, re-firma `por` y `en` para cumplir las reglas sin perder el campo.
export async function restaurarContrato(id, copia) {
  const data = { ...copia };
  if (data.deudaCerrada) {
    data.deudaCerrada = {
      hasta: data.deudaCerrada.hasta,
      motivo: data.deudaCerrada.motivo,
      detalle: data.deudaCerrada.detalle || '',
      por: usuario?.uid || null,
      en: serverTimestamp(),
    };
  }
  await guardar('contratos', id, data);
}

// ¿Hay algún movimiento cargado? Para avisar antes de cambiar la fecha de arranque.
export const hayMovimientos = async () => !(await getDocsFromServer(query(collection(db, 'movimientos'), limit(1)))).empty;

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

const porContratos = async (coleccion, ids) => {
  const res = [];
  for (let i = 0; i < ids.length; i += 30) {
    const lote = ids.slice(i, i + 30);
    const q = lote.length === 1
      ? query(collection(db, coleccion), where('contractId', '==', lote[0]))
      : query(collection(db, coleccion), where('contractId', 'in', lote));
    res.push(...docs(await getDocsFromServer(q)));
  }
  return res;
};

// Historia de uno o varios contratos leída del servidor (para controlar cambios de moneda).
// Usa solo consultas permitidas también al empleado (en movimientos, solo adelantos con soloAdmin == false).
export async function historiasContratosDelServidor(contratoIds) {
  const ids = [...new Set((contratoIds || []).filter(Boolean))];
  if (!ids.length) return { contratos: [], pagos: [], gastos: [], arreglos: [], adelantos: [], firmas: [] };
  const [contratos, pagos, gastos, arreglos, firmas, adelantos] = await Promise.all([
    Promise.all(ids.map((id) => leerDelServidor('contratos', id))),
    porContratos('pagos', ids),
    porContratos('serviciosPagados', ids),
    porContratos('arreglos', ids),
    porContratos('cobrosFirma', ids),
    getDocsFromServer(query(collection(db, 'movimientos'), where('origen.tipo', '==', 'adelanto'), where('soloAdmin', '==', false))).then(docs),
  ]);
  const conjunto = new Set(ids);
  return {
    contratos: contratos.filter(Boolean),
    pagos,
    gastos,
    arreglos,
    firmas,
    adelantos: adelantos.filter((m) => conjunto.has(m.contractId)),
  };
}

// Lo de un contrato para "Historial del alquiler", del servidor: si algo no se puede leer falla todo, no vuelve una parte.
export async function historialDeContrato(id) {
  const [pagos, gastos, arreglos, boletas, firmas] = await Promise.all(['pagos', 'serviciosPagados', 'arreglos', 'boletasFinalizados', 'cobrosFirma'].map((x) => porContratos(x, [id])));
  return { pagos, gastos, arreglos, boletas, firmas };
}

// ¿La persona figura en gastos o movimientos? La base no puede buscar un titular dentro del reparto:
// si no tiene gastos, se leen todos los movimientos (se hace muy de vez en cuando).
export async function personaConHistoria(personaId) {
  if (await leerDelServidor('familiares', personaId)) return true;
  if (await hayAlguno('serviciosPagados', 'ownerId', personaId) || await hayAlguno('arreglos', 'ownerId', personaId)) return true;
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
