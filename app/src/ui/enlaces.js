// Nombres, direcciones y N° de contrato que llevan a su ficha, para listas y fichas de pantalla (no para ventanas ni lo impreso).
// Sin el id, o si la ficha no existe, queda el texto solo. Los clics los atiende shell.js (data-accion o data-nav).
import { nombreCompleto } from '../domain/consultas.js';
import { esc } from '../domain/formato.js';

const enlace = (existe, atributos, texto) => (existe ? `<a class="enlace-ficha" ${atributos}>${esc(texto)}</a>` : esc(texto));
const irA = (ruta) => `href="#${esc(ruta)}" data-nav="${esc(ruta)}"`;
const persona = (d, id) => d.personas.find((x) => x.id === id);
const propiedad = (d, id) => d.propiedades.find((x) => x.id === id);

export const linkPropietario = (d, id, texto = nombreCompleto(persona(d, id))) => enlace(persona(d, id), irA(`/propietarios/${id}`), texto);
// inquilinos y garantes: abre sus datos
export const linkPersona = (d, id, texto = nombreCompleto(persona(d, id))) => enlace(persona(d, id), `href="#/personas" data-accion="ver-persona" data-id="${esc(id)}"`, texto);
export const linkPropiedad = (d, id, texto = propiedad(d, id)?.direccion || '—') => enlace(propiedad(d, id), irA(`/propiedades/${id}`), texto);
export const linkContrato = (d, c, texto = c?.numero || '—') => enlace(c && propiedad(d, c.propertyId), irA(`/propiedades/${c?.propertyId}?tab=contrato&c=${c?.id}`), texto);
