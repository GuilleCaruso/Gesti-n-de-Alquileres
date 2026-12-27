// Personas: una sola ficha por persona, con uno o más roles (PROJECT_RULES 8).
import { adelantosDe, lineasObservacion } from './adelantos.js';
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import { esc } from '../../domain/formato.js';
import { contratoVigente, garantesDe, nombreCompleto } from '../../domain/consultas.js';
import { TRATAMIENTOS } from '../../domain/entrada.js';
import { borrar, guardar, personaConHistoria } from '../../services/datos.js';
import { esAdmin } from '../../domain/permisos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, intentar, lupa, perfilEnUso } from '../base.js';
import { esPropietario, rutaCuentaCorriente, rutaPropietario } from '../../domain/rutas.js';
import { icon } from '../icons.js';

export const ROLES = ['Propietario', 'Inquilino', 'Garante', 'Contacto'];

export function vista({ d, params }) {
  const q = params.get('q') || '';
  const buscable = (p) => [nombreCompleto(p), p.dni, p.telefono, (p.roles || []).join(' ')];
  const ordenadas = d.personas
    .filter((p) => coincide(q, ...buscable(p)))
    .sort((a, b) => (a.apellido || '').localeCompare(b.apellido || '') || (a.nombre || '').localeCompare(b.nombre || ''));
  const lista = primeroLoMejor(q, ordenadas, buscable);
  const filas = lista.map((p) => `
    <tr class="clickable" data-accion="ver-persona" data-id="${esc(p.id)}">
      <td><div class="cell-title">${esc(p.apellido)}, ${esc(p.nombre)}</div><div class="cell-sub">DNI ${esc(p.dni || '—')}</div></td>
      <td class="chiprow">${(p.roles || []).map((r) => `<span class="badge badge-neutral">${esc(r)}</span>`).join('')}</td>
      <td>${esc(p.telefono || '—')}</td>
      <td>${esc(p.email || '—')}</td>
    </tr>`).join('');
  return `
    <div class="page-head">
      <div><h1 class="page-title">Personas</h1><div class="page-sub">${lista.length} de ${d.personas.length} personas</div></div>
      <button class="btn btn-primary" data-accion="nueva-persona">${icon('plus')}Nueva persona</button>
    </div>
    <div class="search-wrap" style="max-width:340px; margin-bottom:16px;">${lupa}
      <input class="search-input" data-filtro="q" id="filtroPersonas" placeholder="Buscar por nombre, DNI, teléfono o rol..." value="${esc(params.get('q') || '')}"></div>
    <div class="table-wrap">${lista.length
      ? `<table><thead><tr><th>Persona</th><th>Roles</th><th>Teléfono</th><th>Email</th></tr></thead><tbody>${filas}</tbody></table>`
      : `<div class="empty-state">${icon('personas')}<div class="empty-state-title">${d.personas.length ? 'No encontramos personas' : 'Todavía no hay personas cargadas'}</div></div>`}</div>`;
}

// Alta o edición. `alGuardar(id)` se llama con el id de la persona guardada.
export function personaModal(d, id, alGuardar, rolInicial) {
  const p = id ? d.personas.find((x) => x.id === id) : { roles: rolInicial ? [rolInicial] : [] };
  const relaciones = id ? relacionesHtml(d, id) : '';
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:14px;">${id ? esc(nombreCompleto(p)) : 'Nueva persona'}</div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field"><label for="peNombre">Nombre</label><input id="peNombre" value="${esc(p.nombre || '')}"></div>
      <div class="field"><label for="peApellido">Apellido</label><input id="peApellido" value="${esc(p.apellido || '')}"></div>
      <div class="field"><label for="peDni">DNI</label><input id="peDni" value="${esc(p.dni || '')}" placeholder="Ej: 30.123.456"></div>
      <div class="field"><label for="peCuit">CUIT / CUIL</label><input id="peCuit" value="${esc(p.cuit || '')}" placeholder="Opcional"></div>
      <div class="field"><label for="peTel">Teléfono / WhatsApp</label><input id="peTel" value="${esc(p.telefono || '')}" placeholder="Ej: 11 2233-4455"></div>
      <div class="field"><label for="peEmail">Email</label><input id="peEmail" value="${esc(p.email || '')}" placeholder="Opcional"></div>
      <div class="field" style="grid-column:1/-1;"><label for="peDom">Domicilio</label><input id="peDom" value="${esc(p.domicilio || '')}" placeholder="Opcional"></div>
      <div class="form-grid-3 field-ancho">
        <div class="field"><label for="peTrat">Tratamiento</label><select id="peTrat"><option value="">—</option>${TRATAMIENTOS.map((t) => `<option value="${t}" ${p.tratamiento === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label for="peNac">Nacionalidad</label><input id="peNac" value="${esc(p.nacionalidad || '')}" placeholder="Opcional"></div>
        <div class="field"><label for="peEstCiv">Estado civil</label><input id="peEstCiv" value="${esc(p.estadoCivil || '')}" placeholder="Opcional"></div>
      </div>
    </div>
    <div class="field" style="margin-bottom:6px;"><label>Roles (puede tener más de uno)</label></div>
    <div style="display:flex; gap:20px; flex-wrap:wrap; margin-bottom:6px;">
      ${ROLES.map((r) => `<label style="display:flex; gap:7px; align-items:center; font-weight:600;"><input type="checkbox" class="peRol" value="${r}" ${(p.roles || []).includes(r) ? 'checked' : ''}> ${r}</label>`).join('')}
    </div>
    ${relaciones}
    ${id && esAdmin(perfilEnUso()) ? `<div style="margin-top:14px;"><button class="btn btn-ghost btn-danger btn-sm" type="button" data-accion="borrar-persona" data-id="${esc(id)}">Borrar persona</button></div>` : ''}
    ${botonesModal(id ? 'Guardar cambios' : 'Guardar persona', 'peGuardar')}`, true);
  const guardarBtn = box.querySelector('#peGuardar');
  guardarBtn.onclick = async () => {
    if (guardarBtn.disabled) return;
    const datosP = {
      nombre: campo('peNombre'), apellido: campo('peApellido'), dni: campo('peDni'), cuit: campo('peCuit'),
      telefono: campo('peTel'), email: campo('peEmail'), domicilio: campo('peDom'),
      tratamiento: campo('peTrat'), nacionalidad: campo('peNac'), estadoCivil: campo('peEstCiv'),
      roles: [...box.querySelectorAll('.peRol:checked')].map((x) => x.value),
    };
    if (!datosP.nombre || !datosP.apellido) { aviso('Completá nombre y apellido'); return; }
    if (!datosP.roles.length) { aviso('Elegí al menos un rol'); return; }
    if (datosP.dni && d.personas.some((x) => x.id !== id && x.dni && x.dni.replace(/\D/g, '') === datosP.dni.replace(/\D/g, ''))) {
      aviso('Ya hay otra persona cargada con ese DNI'); return;
    }
    let nuevoId = id;
    guardarBtn.disabled = true;
    const ok = await intentar(async () => { nuevoId = await guardar('personas', id, datosP); }, id ? 'Persona actualizada' : 'Persona creada');
    if (ok) { cerrarModal(); if (alGuardar) alGuardar(nuevoId); }
    else guardarBtn.disabled = false;
  };
}

function relacionesHtml(d, id) {
  const comoDueno = d.propiedades.filter((pr) => pr.ownerId === id);
  const alquila = d.contratos.filter((c) => c.estado === 'Activo' && (c.tenantId === id || c.tenantId2 === id));
  const garantiza = d.contratos.filter((c) => c.estado === 'Activo' && garantesDe(c).includes(id));
  const PR = (pid) => d.propiedades.find((x) => x.id === pid);
  const fila = (pr, extra) => `<div class="task-row"><div class="task-text">${esc(pr.direccion)}<div class="task-sub">${esc(pr.localidad)}${extra ? ' · ' + extra : ''}</div></div><button class="btn btn-sm" data-cerrar data-nav="/propiedades/${esc(pr.id)}">Ver</button></div>`;
  const acceso = (titulo, ruta) => (ruta ? `<div class="task-row"><div class="task-text">${titulo}</div><button class="btn btn-sm" data-cerrar data-nav="${esc(ruta)}">Ver</button></div>` : '');
  const persona = d.personas.find((p) => p.id === id);
  const fichas = acceso('Ficha de propietario', persona && esPropietario(d, persona) && rutaPropietario(d, id)) + acceso('Cuenta de la familia', rutaCuentaCorriente(d, id));
  const bloques = [
    fichas && `<div id="peFichas">${fichas}</div>`,
    comoDueno.length ? `<div class="kv-label" style="margin:12px 0 4px;">Propietario de</div>${comoDueno.map((pr) => fila(pr, contratoVigente(d.contratos, pr.id) ? 'alquilada' : 'disponible')).join('')}` : '',
    alquila.length ? `<div class="kv-label" style="margin:12px 0 4px;">Alquila</div>${alquila.map((c) => fila(PR(c.propertyId), 'contrato N° ' + esc(c.numero || '—'))).join('')}` : '',
    garantiza.length ? `<div class="kv-label" style="margin:12px 0 4px;">Garante de</div>${garantiza.map((c) => fila(PR(c.propertyId), 'contrato N° ' + esc(c.numero || '—'))).join('')}` : '',
  ].join('');
  const suyos = d.contratos.filter((c) => c.tenantId === id || c.tenantId2 === id).map((c) => c.id);
  const adelantados = lineasObservacion(adelantosDe(d, (a) => suyos.includes(a.contractId)));
  const todo = bloques + (adelantados ? `<div class="kv-label" style="margin:12px 0 4px;">Alquileres adelantados al propietario</div><div id="peAdelantos">${adelantados}</div>` : '');
  return todo ? `<div class="divider"></div>${todo}` : '';
}

export const acciones = {
  'nueva-persona': ({ d }) => personaModal(d, null),
  'ver-persona': ({ d, ds }) => personaModal(d, ds.id),
  'borrar-persona': async ({ d, ds }) => {
    const p = d.personas.find((x) => x.id === ds.id);
    if (!esAdmin(perfilEnUso()) || !p) return;
    const usos = [
      ...d.propiedades.filter((pr) => pr.ownerId === p.id).map((pr) => 'propietario de ' + pr.direccion),
      ...d.contratos.filter((c) => [c.tenantId, c.tenantId2, ...garantesDe(c), c.ownerId].includes(p.id)).map((c) => 'figura en el contrato N° ' + (c.numero || '—')),
    ];
    if (usos.length) { aviso(`No se puede borrar: ${[...new Set(usos)].join('; ')}.`); return; }
    // regla 12: los gastos y movimientos viejos a su nombre son historia
    let conHistoria;
    try { conHistoria = await personaConHistoria(p.id); } catch (e) {
      console.error(e); aviso('No se pudo revisar si la persona tiene historia. Intentá de nuevo.'); return;
    }
    if (conHistoria) { aviso('No se puede borrar: figura en gastos o movimientos de caja, o en arreglos.'); return; }
    confirmar(`¿Borrar a ${nombreCompleto(p)}? Usalo solo si se cargó por error.`, () => {
      const { id, ...copia } = p;
      intentar(() => borrar('personas', p.id), 'Persona borrada', () => intentar(() => guardar('personas', p.id, copia), 'Persona recuperada'));
    });
  },
};
