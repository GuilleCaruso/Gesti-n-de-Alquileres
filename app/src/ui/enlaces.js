// Nombres, direcciones y N° de contrato que llevan a su ficha, para listas y fichas de pantalla (no para ventanas ni lo impreso).
// Sin el id, o si la ficha no existe, queda el texto solo. Los clics los atiende shell.js (data-accion o data-nav).
import { nombreCompleto } from '../domain/consultas.js';
import { esc } from '../domain/formato.js';
import { numeroTexto } from '../domain/liquidaciones.js';
import { LEIDOS, nombrePantalla, rutaCuenta, rutaMovimiento } from '../domain/rutas.js';
import { datos, leer } from '../services/datos.js';
import { aviso, modalAbierto } from './base.js';
import { deDonde, direccionActual, navegar } from './historial.js';
import { icon } from './icons.js';

const enlace = (existe, atributos, texto) => (existe ? `<a class="enlace-ficha" ${atributos}>${esc(texto)}</a>` : esc(texto));
const irA = (ruta) => `href="#${esc(ruta)}" data-nav="${esc(ruta)}"`;
const persona = (d, id) => d.personas.find((x) => x.id === id);
const propiedad = (d, id) => d.propiedades.find((x) => x.id === id);

export const linkPropietario = (d, id, texto = nombreCompleto(persona(d, id))) => enlace(persona(d, id), irA(`/propietarios/${id}`), texto);
// inquilinos y garantes: abre sus datos
export const linkPersona = (d, id, texto = nombreCompleto(persona(d, id))) => enlace(persona(d, id), `href="#/personas" data-accion="ver-persona" data-id="${esc(id)}"`, texto);
export const linkPropiedad = (d, id, texto = propiedad(d, id)?.direccion || '—') => enlace(propiedad(d, id), irA(`/propiedades/${id}`), texto);
export const linkContrato = (d, c, texto = c?.numero || '—') => enlace(c && propiedad(d, c.propertyId), irA(`/propiedades/${c?.propertyId}?tab=contrato&c=${c?.id}`), texto);

// A una dirección de domain/rutas.js. Sin dirección (no hay a dónde ir, o no lo puede ver) queda el texto.
export const linkRuta = (ruta, texto) => enlace(ruta, irA(ruta), texto);
// Lo que hay que leer para saber a dónde lleva se lee recién al tocarlo (`que`: una clave de LEIDOS).
export const linkLeyendo = (que, id, texto) => enlace(id, `href="#" data-accion="ver-origen" data-que="${que}" data-id="${esc(id)}"`, texto);
export function linkMovimiento(d, m, usuario, texto) {
  const r = rutaMovimiento(d, m, usuario);
  return r?.leer ? linkLeyendo(r.leer, r.id, texto) : linkRuta(r?.ruta, texto);
}
export const linkCuenta = (d, id, usuario, texto, titular) => linkRuta(rutaCuenta(d, id, usuario, titular), texto);
export const linkLiquidacion = (l) => enlace(l, `href="#" data-accion="ver-liquidacion" data-id="${esc(l.id)}"`, numeroTexto(l.numero));

export const acciones = {
  'por-que-no': ({ ds }) => aviso(ds.motivo),
  'ver-origen': async ({ ds }) => {
    const [coleccion, ruta] = LEIDOS[ds.que];
    const antes = direccionActual();
    let x;
    try { x = await leer(coleccion, ds.id); } catch (e) {
      console.error(e);
      aviso('No se pudo abrir. Revisá la conexión e intentá de nuevo.');
      return;
    }
    if (direccionActual() !== antes || modalAbierto()) return; // mientras se leía, se fue a otro lado
    const destino = x && ruta(datos(), x);
    if (destino) navegar(destino); else aviso('No se encontró lo que lo generó');
  },
};

// El botón de volver de una ficha: a la pantalla de la que se vino (con sus filtros y su posición) o, si se entró directo, a `lista`.
export const textoVolver = (d, lista) => `Volver a ${nombrePantalla(deDonde() || '#' + lista, d)}`;
export const botonVolver = (d, lista) => `<button type="button" class="back-link" data-volver="${esc(lista)}">${icon('back')}${esc(textoVolver(d, lista))}</button>`;
