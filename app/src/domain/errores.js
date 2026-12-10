// Mensajes para cuando algo falla: no es lo mismo que la base lo rechace que no tener conexión.

export const mensajeAlGuardar = (e) => (e?.code === 'permission-denied'
  ? 'La base no permite este cambio (puede que no tengas permiso o que el dato haya cambiado). Avisale al administrador.'
  : 'No se pudo guardar. Revisá la conexión e intentá de nuevo.');
