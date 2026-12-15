// "Usuarios de esta computadora": los últimos que entraron, para cambiar de usuario sin escribir el mail.
// Solo nombre y mail: nunca contraseñas ni tokens.
const MAXIMO = 5;

export const mismoMail = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Arma cada entrada de cero: cualquier otro dato que venga se descarta.
const entrada = (u) => (typeof u?.email === 'string' && u.email.trim()
  ? { nombre: typeof u.nombre === 'string' ? u.nombre.trim() : '', email: u.email.trim() }
  : null);

// `texto` es lo que está guardado en la computadora: si está roto, es como si no hubiera nada.
export function leerRecientes(texto) {
  let lista;
  try { lista = JSON.parse(texto || '[]'); } catch (e) { console.warn('La lista de usuarios de esta computadora no se pudo leer', e); return []; }
  return Array.isArray(lista) ? lista.map(entrada).filter(Boolean).slice(0, MAXIMO) : [];
}

export const quitar = (lista, email) => lista.filter((u) => !mismoMail(u.email, email));

// El que entra queda primero.
export function recordar(lista, usuario) {
  const nuevo = entrada(usuario);
  return nuevo ? [nuevo, ...quitar(lista, nuevo.email)].slice(0, MAXIMO) : lista;
}
