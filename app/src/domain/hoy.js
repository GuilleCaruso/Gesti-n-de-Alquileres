// "Hoy" en la app es SIEMPRE el día de Argentina, sin importar la zona horaria de la computadora.
// Es la única cuenta del día: usa UTC-3 fijo, igual que `deHoy` en firestore.rules, para que la app y la base
// coincidan. Para saber qué día es, se usa esto; nunca getFullYear/getMonth/getDate (hora local de la PC).
// Límite: si la PC tiene mal la HORA (no la zona), "hoy" sigue saliendo mal.

const UTC_MENOS_3 = 3 * 3600 * 1000;

// Date, Timestamp de Firestore o milisegundos → Date; null si todavía no hay hora (la del servidor no llegó) o no vale.
const aDate = (momento) => {
  const d = typeof momento?.toDate === 'function' ? momento.toDate() : typeof momento === 'number' ? new Date(momento) : momento;
  return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
};
const corrido = (d) => new Date(d.getTime() - UTC_MENOS_3); // sus campos UTC son los de la pared de Argentina

// 'AAAA-MM-DD' del día de Argentina de ese momento; null si no hay momento.
export function diaArgentina(momento) {
  const d = aDate(momento);
  return d ? corrido(d).toISOString().slice(0, 10) : null;
}

// El día de hoy (o del `ahora` que se pase, para las pruebas).
export const hoyArgentina = (ahora = new Date()) => diaArgentina(ahora);

// 'AAAA-MM' del mes de Argentina de ese momento.
export const mesArgentina = (momento = new Date()) => diaArgentina(momento)?.slice(0, 7) ?? null;

// '31/12/2026 22:30' en hora de Argentina; null si todavía no hay hora.
export function fechaHoraArgentina(momento) {
  const d = aDate(momento);
  if (!d) return null;
  const x = corrido(d);
  return `${x.toLocaleDateString('es-AR', { timeZone: 'UTC' })} ${x.toLocaleTimeString('es-AR', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false })}`;
}

// Nombre del mes de Argentina de ese momento ('diciembre').
export const nombreMesArgentina = (momento = new Date()) => {
  const d = aDate(momento);
  return d ? corrido(d).toLocaleDateString('es-AR', { timeZone: 'UTC', month: 'long' }) : '';
};
