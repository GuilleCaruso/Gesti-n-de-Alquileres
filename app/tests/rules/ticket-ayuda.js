// Un ticket armado con la misma función que usa la app, para sumarlo a los lotes de las pruebas de reglas.
import { doc, serverTimestamp } from 'firebase/firestore';
import { armarTicket, nuevoCodigo } from '../../src/domain/tickets.js';

export const ticket = (uid, rutas, { accion = 'cobro', info, ...estado } = {}) => ({
  ...armarTicket({ accion, info, estado, perfil: { uid, nombre: 'Prueba', rol: uid.startsWith('admin') ? 'admin' : 'empleado', activo: true }, escrituras: rutas.map((ruta) => ({ op: 'set', ruta, data: {} })) }),
  en: serverTimestamp(),
});
export const ponerTicket = (db, lote, uid, rutas, extra) => lote.set(doc(db, 'tickets/' + nuevoCodigo()), ticket(uid, rutas, extra));
