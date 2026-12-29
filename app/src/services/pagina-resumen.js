// Página /resumen: la sesión de quien tiene `lectores/{uid}` y una lectura completa de lo que se muestra.
// Solo lee. No usa `escucharSesion` ni las escuchas de datos.js: esas son de los usuarios de la app.
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, query, where } from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { ETAPAS_ABIERTAS } from '../domain/arreglos.js';
import { periodoDesdeNecesario } from '../domain/consultas.js';
import { prevPeriodo } from '../domain/formato.js';

export const escucharLector = (cb) => onAuthStateChanged(auth, cb);

export async function tieneAlta(uid) {
  const s = await getDocFromServer(doc(db, 'lectores', uid));
  return s.exists() && s.data().activo === true;
}

// Del servidor, nunca de la memoria: sin conexión falla, y si falla una parte falla todo (no hay números a medias).
const leer = async (nombre, ...filtros) => (await getDocsFromServer(query(collection(db, nombre), ...filtros))).docs.map((x) => ({ id: x.id, ...x.data() }));
// los únicos movimientos que esta persona puede leer (firestore.rules): de donde salen los honorarios
const CON_HONORARIOS = ['cobro', 'honorariosFirma', 'ajusteHonorarios'];

export async function leerTodo(hoy) {
  const periodo = hoy.slice(0, 7);
  const haceUnAnio = `${Number(periodo.slice(0, 4)) - 1}${periodo.slice(4)}`;
  const [personas, propiedades, contratos, gastosCargados, arreglosCargados, arreglos] = await Promise.all([
    leer('personas'), leer('propiedades'), leer('contratos'),
    leer('serviciosPagados', where('aCargo', '==', 'inquilino')), leer('arreglos', where('pagaQuien', '==', 'inquilino')),
    leer('arreglos', where('etapa', 'in', ETAPAS_ABIERTAS)),
  ]);
  const pagos = await leer('pagos', where('periodo', '>=', periodoDesdeNecesario(contratos, haceUnAnio, hoy)));
  // después de los pagos: un cobro cargado en el medio llega con su movimiento, nunca sin él
  const movimientos = (await Promise.all(CON_HONORARIOS.map((tipo) => leer('movimientos',
    where('soloAdmin', '==', false), where('origen.tipo', '==', tipo), where('fecha', '>=', `${prevPeriodo(periodo)}-01`))))).flat();
  return { personas, propiedades, contratos, pagos, cargos: { gastos: gastosCargados, arreglos: arreglosCargados }, arreglos, movimientos };
}
