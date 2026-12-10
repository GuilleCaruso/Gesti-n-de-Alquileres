// Mensajes para cuando algo falla: no es lo mismo que la base lo rechace que no tener conexión.

export const mensajeAlGuardar = (e) => (e?.code === 'permission-denied'
  ? 'La base no permite este cambio (puede que no tengas permiso o que el dato haya cambiado). Avisale al administrador.'
  : 'No se pudo guardar. Revisá la conexión e intentá de nuevo.');

// Códigos de Firebase Authentication al ingresar.
const CLAVE_MAL = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'];
export function mensajeAlIngresar(e) {
  if (e?.code === 'auth/network-request-failed') return 'No se pudo conectar. Revisá la conexión e intentá de nuevo.';
  if (e?.code === 'auth/too-many-requests') return 'Demasiados intentos seguidos. Esperá unos minutos y volvé a probar.';
  return CLAVE_MAL.includes(e?.code) ? 'Email o contraseña incorrectos.' : 'No se pudo ingresar. Intentá de nuevo.';
}
