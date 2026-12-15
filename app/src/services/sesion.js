// Ingreso, salida y perfil del usuario logueado (usuarios/{uid}: nombre, email, rol, activo).
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDoc, setDoc, waitForPendingWrites } from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { ADMIN_INICIAL_UID } from '../firebase-config.js';

// cb recibe: {estado:'fuera'} | {estado:'sinAcceso', user} | {estado:'sinConexion', user} | {estado:'dentro', user, perfil}
export function escucharSesion(cb) {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) return cb({ estado: 'fuera' });
    try {
      const ref = doc(db, 'usuarios', user.uid);
      let snap = await getDoc(ref);
      // primera vez del administrador: crea su propio perfil (permitido solo para su UID en firestore.rules)
      if (!snap.exists() && user.uid === ADMIN_INICIAL_UID) {
        await setDoc(ref, { nombre: user.email.split('@')[0], email: user.email, rol: 'admin', activo: true });
        snap = await getDoc(ref);
      }
      const perfil = snap.exists() ? { uid: user.uid, ...snap.data() } : null;
      // sin mail en el perfil, el de la sesión: siempre tiene que verse quién está
      if (perfil && !perfil.email) perfil.email = user.email;
      if (!perfil || perfil.activo !== true) return cb({ estado: 'sinAcceso', user });
      cb({ estado: 'dentro', user, perfil });
    } catch (e) {
      console.error(e);
      // las reglas niegan la lectura a quien no tiene acceso; cualquier otra falla es de conexión
      if (e.code === 'permission-denied') cb({ estado: 'sinAcceso', user });
      else cb({ estado: 'sinConexion', user });
    }
  });
}

export const entrar = (email, clave) => signInWithEmailAndPassword(auth, email.trim(), clave);
export const salir = () => signOut(auth);
export const recuperarClave = (email) => sendPasswordResetEmail(auth, email.trim());

// ¿Queda algo guardado en esta computadora que todavía no llegó al servidor? (sin conexión). Espera hasta `ms`.
export function hayCambiosSinEnviar(ms = 3000) {
  let reloj;
  const limite = new Promise((r) => { reloj = setTimeout(() => r(true), ms); });
  const enviado = waitForPendingWrites(db).then(() => false, (e) => { console.error('No se pudo saber si quedan cambios sin enviar', e); return true; });
  return Promise.race([enviado, limite]).finally(() => clearTimeout(reloj));
}
