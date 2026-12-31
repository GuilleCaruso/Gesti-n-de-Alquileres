// La impresión del cierre del día: lo que hay que leer en ese momento y hasta qué ticket tiene la hoja de cada carpeta.
import { collection, doc, getDocsFromServer, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { leerTickets } from './tickets.js';
import { esAdmin } from '../domain/permisos.js';
import { ETAPAS_ABIERTAS } from '../domain/arreglos.js';

const lista = async (q) => (await getDocsFromServer(q)).docs.map((x) => ({ id: x.id, ...x.data() }));

// Todos los que cumplen, sin tope: de a 500.
export async function todosLosTickets(filtros) {
  const tickets = [];
  for (let seguir = true; seguir;) {
    const r = await leerTickets(filtros, { despues: tickets.at(-1) || null, cuantos: 500 });
    tickets.push(...r.tickets);
    seguir = r.hayMas;
  }
  return tickets;
}

// `piso-admin` y `piso-empleado`: desde qué momento hay que mirar. Lo de antes ya está impreso o no va en ninguna hoja.
const idPiso = (perfil) => (esAdmin(perfil) ? 'piso-admin' : 'piso-empleado');
export async function leerMarcas(perfil) {
  const marcas = new Map((await lista(collection(db, 'hojasImpresas'))).map((x) => [x.id, x]));
  return { marcas, piso: marcas.get(idPiso(perfil))?.hasta || null };
}

// Solo después de que alguien dice que salieron bien. `hojas`: [{ id, hasta }].
export async function guardarImpresas(hojas, piso, perfil) {
  const todas = [...hojas, ...(piso ? [{ id: idPiso(perfil), hasta: piso }] : [])];
  for (let i = 0; i < todas.length; i += 400) {
    const lote = writeBatch(db);
    todas.slice(i, i + 400).forEach(({ id, hasta }) => lote.set(doc(db, 'hojasImpresas', id), { hasta: hasta || null, en: serverTimestamp(), por: perfil.uid }));
    await lote.commit();
  }
}

export const arreglosAbiertosDelServidor = () => lista(query(collection(db, 'arreglos'), where('etapa', 'in', ETAPAS_ABIERTAS)));
export const pagosDelContrato = (id) => lista(query(collection(db, 'pagos'), where('contractId', '==', id)));
// Solo el administrador puede leer los de una cuenta suya.
export const movimientosDeCuentas = (ids) => (ids.length ? lista(query(collection(db, 'movimientos'), where('cuentaId', 'in', ids.slice(0, 30)))) : []);
