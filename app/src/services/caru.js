// Datos de Carmencita (docs/caru.md). Los nombres técnicos van como caru.
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase.js';

const firma = () => ({ actualizadoPor: auth.currentUser?.uid || null, actualizadoEn: serverTimestamp() });

// Los grupos (config/grupos): { administracion: { nombre, miembros: [uid] } }. Los escribe solo el administrador.
export async function leerGrupos() {
  const s = await getDoc(doc(db, 'config', 'grupos'));
  return s.exists() ? s.data().grupos || {} : {};
}
export const guardarGrupos = (grupos) => setDoc(doc(db, 'config', 'grupos'), { grupos, ...firma() });
