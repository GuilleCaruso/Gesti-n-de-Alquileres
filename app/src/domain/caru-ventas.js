// Memoria de ventas, planilla de visita y la vista de Hoy del administrador (docs/caru.md). Solo cálculo.
import { esMia } from './caru.js';

const texto = (v) => String(v ?? '').trim();
const comparable = (s) => texto(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');

// La ficha que ya tiene esa dirección, para no abrir otra de la misma propiedad (null si no hay).
export function fichaConDireccion(fichas, direccion) {
  const buscada = comparable(direccion);
  return (buscada && fichas.find((f) => comparable(f.direccion) === buscada)) || null;
}

// Qué cambia en una ficha que ya existe cuando se responde el Pedido: no se pisa nada con vacíos, y la
// dirección solo se corrige si la ficha no tiene otros casos (la historia es de esa dirección).
export function cambiosDeLaFicha(ficha, datos, casoId) {
  const soloEste = (ficha.casos || []).every((c) => c === casoId);
  return {
    direccion: soloEste && texto(datos.direccion) ? datos.direccion : ficha.direccion || '',
    contacto: { nombre: datos.contacto?.nombre || ficha.contacto?.nombre || '', telefono: datos.contacto?.telefono || ficha.contacto?.telefono || '' },
    motivo: datos.motivo || ficha.motivo || '',
  };
}

// Con qué sale precargado el Pedido (los ids de los campos del formulario).
export const datosDelPedido = (ficha) => ({ direccion: ficha.direccion || '', nombre: ficha.contacto?.nombre || '', telefono: ficha.contacto?.telefono || '', motivo: ficha.motivo || '' });

// El flujo que arranca una tasación: activo, a mano y con el paso que crea la ficha.
export function flujoDeTasacion(flujos) {
  const sirven = flujos.filter((f) => f.activo && f.arranque === 'manual' && !f.soloAdmin && f.pasos?.some((p) => p.crearLead));
  return sirven.find((f) => f.id === 'tasacion') || sirven[0] || null;
}

// El paso cuyo formulario se imprime para completar en la visita: el primero que no es el Pedido.
export function pasoDePlanilla(pasos = []) {
  if (!pasos.some((p) => p.crearLead)) return null;
  return pasos.find((p) => p.tipo === 'formulario' && !p.crearLead) || null;
}

// Hoy del administrador: '' = las mías, 'todas', o el uid de una persona (lo suyo y lo libre de sus grupos).
export function deQuien(tareas, ver, usuario, grupos) {
  if (ver === 'todas') return tareas;
  const quien = ver ? { uid: ver } : usuario;
  return tareas.filter((t) => esMia(t, quien, grupos));
}

export const alertasDe = (tareas) => tareas.filter((t) => t.estado === 'pendiente' && t.alerta).sort((a, b) => String(a.vence).localeCompare(String(b.vence)));
