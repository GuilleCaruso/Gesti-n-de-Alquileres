// Los links de nombres, direcciones y N° de contrato: escapan el texto y, sin ficha a dónde ir, dejan el texto solo.
import { describe, expect, it } from 'vitest';
import { linkContrato, linkPersona, linkPropiedad, linkPropietario } from '../../src/ui/enlaces.js';

const d = { personas: [{ id: 'p1', nombre: 'Ana <b>', apellido: 'Ejemplo' }], propiedades: [{ id: 'pr1', direccion: 'Calle "A" & B' }] };

describe('links a las fichas', () => {
  it('cada uno a lo suyo, con el texto escapado', () => {
    expect(linkPropietario(d, 'p1')).toBe('<a class="enlace-ficha" href="#/propietarios/p1" data-nav="/propietarios/p1">Ana &lt;b&gt; Ejemplo</a>');
    expect(linkPersona(d, 'p1')).toBe('<a class="enlace-ficha" href="#/personas" data-accion="ver-persona" data-id="p1">Ana &lt;b&gt; Ejemplo</a>');
    expect(linkPropiedad(d, 'pr1')).toBe('<a class="enlace-ficha" href="#/propiedades/pr1" data-nav="/propiedades/pr1">Calle &quot;A&quot; &amp; B</a>');
    expect(linkContrato(d, { id: 'c1', propertyId: 'pr1', numero: '12' })).toContain('data-nav="/propiedades/pr1?tab=contrato&amp;c=c1">12</a>');
  });
  it('sin id o sin la ficha queda el texto, también escapado', () => {
    expect([linkPropietario(d, null), linkPersona(d, 'x'), linkPropiedad(d, undefined), linkContrato(d, undefined)]).toEqual(['—', '—', '—', '—']);
    expect(linkPropietario(d, 'sin', 'Sin <asignar>')).toBe('Sin &lt;asignar&gt;');
    expect(linkContrato(d, { id: 'c1', propertyId: 'otra', numero: '12' })).toBe('12');
  });
});
