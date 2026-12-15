// Lo que esta computadora recuerda de quienes la usan (localStorage): la lista de la pantalla de ingreso
// y la limpieza de lo que era de otro usuario.
import { leerRecientes, mismoMail, quitar, recordar } from '../domain/equipo-reciente.js';

const CLAVE = 'caruso.usuarios';
// Preferencias de cada persona. El tema, cómo se abre WhatsApp y la última copia son de la computadora y quedan.
const esDeUsuario = (clave) => clave === 'caruso.cajaInicio' || clave.startsWith('caruso.orden.');

export function recientes() {
  try { return leerRecientes(localStorage.getItem(CLAVE)); } catch (e) { console.warn('Sin almacenamiento: no hay lista de usuarios', e); return []; }
}
const guardar = (lista) => {
  try { localStorage.setItem(CLAVE, JSON.stringify(lista)); } catch (e) { console.warn('Sin almacenamiento: la lista de usuarios no se guarda', e); }
};

function olvidarPreferencias() {
  try { Object.keys(localStorage).filter(esDeUsuario).forEach((k) => localStorage.removeItem(k)); } catch (e) { console.warn('Sin almacenamiento: no hay preferencias que borrar', e); }
}

// El primero de la lista es el último que usó la computadora: si ahora entra otro, sus preferencias no le quedan.
export function recordarIngreso(usuario) {
  const antes = recientes();
  if (antes.length && !mismoMail(antes[0].email, usuario.email)) olvidarPreferencias();
  guardar(recordar(antes, usuario));
}

export function quitarReciente(email) {
  // si se quita al último que la usó, ya no se sabe de quién eran las preferencias: se borran
  if (mismoMail(recientes()[0]?.email, email)) olvidarPreferencias();
  guardar(quitar(recientes(), email));
}
