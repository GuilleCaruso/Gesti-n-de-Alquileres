// Las direcciones de la app (#/seccion/id?parametros): cómo se llama cada pantalla, a dónde vuelve cada ficha y a qué
// pantalla lleva un titular o un movimiento de la caja. `null`: no hay a dónde ir, o el usuario no lo puede ver.
import { faltaPagar } from './arreglos.js';
import { nombreCompleto } from './consultas.js';
import { cuentasVisibles, SECCIONES, seccionesSistema } from './permisos.js';

export function leerRuta(hash) {
  const [ruta, qs] = String(hash || '').replace(/^#?\/?/, '').split('?');
  const [seccion, id] = ruta.split('/');
  return { seccion: seccion || 'inicio', id, params: new URLSearchParams(qs || '') };
}

const buscar = (lista, id) => (lista || []).find((x) => x.id === id);
const nombreDe = (d, id) => nombreCompleto(buscar(d.personas, id));
const DE_FICHA = {
  propiedades: (d, id) => buscar(d.propiedades, id)?.direccion,
  propietarios: nombreDe,
  familia: (d, id) => nombreDe(d, id) && `Cuenta de ${nombreDe(d, id)}`,
  caja: (d, id) => buscar(d.cuentas, id)?.nombre,
  carmencita: (d, id) => (d.caruCaso?.id === id && d.caruCaso.caso?.titulo) || buscar(d.caruCasos, id)?.titulo,
};
const DE_CARMENCITA = { casos: 'Casos de Carmencita', ventas: 'Ventas de Carmencita', flujos: 'Flujos de Carmencita' };
const TODAS = [...SECCIONES, ...seccionesSistema({ rol: 'admin', activo: true })];

// "Cobranzas y recibos", la dirección de la propiedad, el nombre de la persona…
export function nombrePantalla(hash, d) {
  const { seccion, id, params } = leerRuta(hash);
  if (seccion === 'carmencita' && !id) return buscar(d.caruLeads, params.get('l'))?.direccion || DE_CARMENCITA[params.get('t')] || 'Carmencita';
  return (id && DE_FICHA[seccion]?.(d, id)) || TODAS.find((s) => s.key === seccion)?.label || 'Inicio';
}

// Las pestañas, el mes y los contratos anteriores son la misma ficha: no cambian a dónde se vuelve.
const ficha = (hash) => { const { seccion, id, params } = leerRuta(hash); return [seccion, id, params.get('l'), params.get('f')].join('|'); };
export const mismaPantalla = (a, b) => ficha(a) === ficha(b);

// De dónde se vino al pasar de una pantalla a otra, y a cuántos pasos del historial quedó.
export function origenAlIr(actual, hash) {
  if (!mismaPantalla(actual.hash, hash)) return { desde: actual.hash || '#/inicio', pasos: 1 };
  return actual.desde ? { desde: actual.desde, pasos: actual.pasos + 1 } : { desde: null, pasos: 0 };
}

// ---------- a qué lleva cada cosa ----------
const con = (ruta, params) => { const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString(); return ruta + (qs && '?' + qs); };
const mesDe = (fecha) => String(fecha || '').slice(0, 7);

const rutaPropiedad = (d, id) => (buscar(d.propiedades, id) ? `/propiedades/${id}` : null);
export const rutaPropietario = (d, id) => (buscar(d.personas, id) ? `/propietarios/${id}` : null);
// propietario por su rol, o por tener o haber tenido una propiedad alquilada
export const esPropietario = (d, p) => (p.roles || []).includes('Propietario') || [...(d.propiedades || []), ...(d.contratos || [])].some((x) => x.ownerId === p.id);
export const rutaCuentaCorriente = (d, id) => (buscar(d.familiares, id) ? `/familia/${id}` : null);
// la cuenta, con el filtro del titular; el empleado no llega a una reservada
export const rutaCuenta = (d, id, usuario, titular) => (cuentasVisibles(d.cuentas || [], usuario).some((c) => c.id === id) ? con(`/caja/${id}`, { t: titular }) : null);
export const rutaCobros = (d, contractId, periodo) => {
  const c = buscar(d.contratos, contractId);
  const q = c && (c.numero || buscar(d.propiedades, c.propertyId)?.direccion);
  return q ? con('/cobranzas', { p: periodo, q }) : null;
};
// la firma se ve en la ficha de su contrato
export const rutaFirma = (d, m) => (rutaPropiedad(d, m.propertyId) ? con(`/propiedades/${m.propertyId}`, { tab: 'contrato', c: m.contractId }) : null);
export const rutaGastos = ({ fecha, propertyId }) => con('/gastos', { p: mesDe(fecha), pr: propertyId });
export const rutaLiquidacion = (d, ownerId, id) => (id && rutaPropietario(d, ownerId) ? con(`/propietarios/${ownerId}`, { liq: id }) : null);
export function rutaArreglo(a) {
  if (faltaPagar(a)) return con('/arreglos', { t: 'apagar', pr: a.propertyId });
  if (a.etapa !== 'Arreglado') return con('/arreglos', { t: a.etapa === 'En curso' ? 'encurso' : 'pendientes', pr: a.propertyId });
  return con('/arreglos', { t: 'arreglados', p: mesDe(a.fechaArreglado), pr: a.propertyId });
}

// Los titulares que no son una persona (honorarios, sin asignar…) no llevan a ningún lado.
export function rutaTitular(d, titular) {
  const [tipo, id] = String(titular || '').split(':');
  return tipo === 'prop' ? rutaPropietario(d, id) : tipo === 'cc' ? rutaCuentaCorriente(d, id) : null;
}
const duenoDe = (m, tipo) => (m.reparto || []).map((r) => r.titular.split(':')).find(([t]) => t === tipo)?.[1];

// Devuelve { ruta } o, si para saberla hay que leer lo que lo generó, { leer: una clave de LEIDOS, id }: se lee al tocarlo.
const A_LO_SUYO = {
  cobro: (d, m) => rutaCobros(d, m.contractId, m.periodo),
  deposito: rutaFirma,
  honorariosFirma: rutaFirma,
  gasto: (d, m) => rutaGastos(m),
  arreglo: (d, m) => { const a = buscar(d.arreglos, m.origen.id); return a ? rutaArreglo(a) : { leer: 'arreglo', id: m.origen.id }; },
  liquidacion: (d, m) => rutaLiquidacion(d, duenoDe(m, 'prop'), m.origen.id),
  adelanto: (d, m) => rutaLiquidacion(d, duenoDe(m, 'prop'), m.origen.id),
  ajusteHonorarios: (d, m) => rutaLiquidacion(d, duenoDe(m, 'prop'), m.origen.id),
  compensacion: (d, m) => rutaLiquidacion(d, duenoDe(m, 'prop'), m.origen.id),
  // lo de un dueño sale de honorarios: de quién es lo dice el renglón
  familia: (d, m) => (duenoDe(m, 'cc') ? rutaRenglon(d, { personaId: duenoDe(m, 'cc'), fecha: m.fecha }) : { leer: 'renglon', id: m.origen.id }),
  // la otra mitad, solo si es de una cuenta que el usuario puede ver
  transferencia: (d, m, usuario) => {
    const otra = (d.movimientos || []).find((x) => x.transferenciaId && x.transferenciaId === m.transferenciaId && x.id !== m.id);
    const cuenta = otra && cuentasVisibles(d.cuentas, usuario).find((c) => c.id === otra.cuentaId);
    return cuenta ? con(`/caja/${cuenta.id}`, { p: mesDe(m.fecha) }) : null;
  },
  retiroHonorarios: () => null,
  saldoInicial: () => null,
};
export const ORIGENES_CON_RUTA = Object.keys(A_LO_SUYO);
export function rutaMovimiento(d, m, usuario) {
  const r = A_LO_SUYO[m.origen?.tipo]?.(d, m, usuario);
  return typeof r === 'string' ? { ruta: r } : r || null;
}
export const rutaRenglon = (d, r) => { const ruta = rutaCuentaCorriente(d, r.personaId); return ruta && con(ruta, { p: r.mes || mesDe(r.fecha) }); };
// clave: [colección, a dónde lleva lo leído]
export const LEIDOS = {
  arreglo: ['arreglos', (d, x) => rutaArreglo(x)],
  renglon: ['familiaRenglones', (d, x) => rutaRenglon(d, x)],
  gasto: ['serviciosPagados', (d, x) => rutaGastos(x)],
  propiedadDelGasto: ['serviciosPagados', (d, x) => rutaPropiedad(d, x.propertyId)],
};
