// Propiedades: lista con filtros, alta/edición y ficha con pestañas (Información, Contrato, Cobros).
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import { esc, fdate, isoATexto, money } from '../../domain/formato.js';
import { compararNumero, compararTexto, contratoVigente, estadoPropiedad, nombreCompleto } from '../../domain/consultas.js';
import { TIPOS_PROPIEDAD } from '../../domain/entrada.js';
import { pendienteActualizacion } from '../../domain/negocio.js';
import { borrar, guardar, propiedadConArreglos, tieneGastos } from '../../services/datos.js';
import { esAdmin } from '../../domain/permisos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, intentar, lupa, marcarConDatos, numero, ordenElegido, selectorOrden, perfilEnUso, siSeCancela, tildado } from '../base.js';
import { comboPersona, elegirPersona } from '../campos.js';
import { botonVolver, linkContrato, linkPersona, linkPropiedad, linkPropietario } from '../enlaces.js';
import { icon } from '../icons.js';
import { personaModal } from './personas.js';
import { alquilerHtml, fichaContratoHtml } from './contratos.js';
import { cobrosContratoHtml } from './cobranzas.js';
import { botonHistorial } from './historial-alquiler.js';
import { serviciosFichaHtml } from './servicios.js';
import { boletasServiciosHtml } from './cierre.js';
import { navegar } from '../historial.js';

const TIPOS = TIPOS_PROPIEDAD;
const ESTADOS_MANUALES = ['Disponible', 'Reservada', 'En mantenimiento', 'Baja'];

export function badgeEstado(estado) {
  const map = { Alquilada: 'ok', Disponible: 'info', Reservada: 'warn', 'En mantenimiento': 'warn', Baja: 'neutral',
    Activo: 'ok', Finalizado: 'neutral', Rescindido: 'danger', Pagado: 'ok', Pendiente: 'warn', Parcial: 'info', Vencido: 'danger' };
  return `<span class="badge badge-${map[estado] || 'neutral'}">${esc(estado)}</span>`;
}

export function vista({ d, params }) {
  const filtro = params.get('filtro') || 'todas';
  const q = params.get('q') || '';
  const P = (id) => d.personas.find((x) => x.id === id);
  let lista = d.propiedades.map((pr) => ({ pr, c: contratoVigente(d.contratos, pr.id), estado: estadoPropiedad(pr, d.contratos) }));
  if (filtro === 'alquiladas') lista = lista.filter((x) => x.estado === 'Alquilada');
  if (filtro === 'disponibles') lista = lista.filter((x) => x.estado === 'Disponible');
  const buscable = ({ pr, c }) => [pr.tipo, pr.direccion, pr.localidad, nombreCompleto(P(pr.ownerId)), c ? nombreCompleto(P(c.tenantId)) : '', c ? c.numero : ''];
  if (q) lista = lista.filter((x) => coincide(q, ...buscable(x)));
  const ORDENES = [['direccion', 'Dirección'], ['numero', 'N° de carpeta'], ['propietario', 'Propietario'], ['inquilino', 'Inquilino'], ['localidad', 'Localidad']];
  const orden = ordenElegido('propiedades', params, ORDENES, 'direccion');
  const claves = {
    direccion: (a, b) => compararTexto(a.pr.direccion, b.pr.direccion),
    numero: (a, b) => compararNumero(a.c?.numero || '~', b.c?.numero || '~'),
    propietario: (a, b) => compararTexto(nombreCompleto(P(a.pr.ownerId)), nombreCompleto(P(b.pr.ownerId))),
    inquilino: (a, b) => compararTexto(a.c ? nombreCompleto(P(a.c.tenantId)) : '~', b.c ? nombreCompleto(P(b.c.tenantId)) : '~'),
    localidad: (a, b) => compararTexto(a.pr.localidad, b.pr.localidad),
  };
  lista.sort((a, b) => claves[orden](a, b) || compararTexto(a.pr.direccion, b.pr.direccion));
  lista = primeroLoMejor(q, lista, buscable);
  const filas = lista.map(({ pr, c, estado }) => `
    <tr class="clickable" data-nav="/propiedades/${esc(pr.id)}">
      <td><div class="cell-title">${linkPropiedad(d, pr.id)}</div><div class="cell-sub">${esc(pr.tipo)} · ${esc(pr.localidad)}</div></td>
      <td>${linkPropietario(d, pr.ownerId)}</td>
      <td>${c ? linkPersona(d, c.tenantId) : '<span class="cell-sub">—</span>'}</td>
      <td class="num tnum">${c ? alquilerHtml(c, hoyIso()) : '—'}</td>
      <td>${badgeEstado(estado)} ${c && pendienteActualizacion(c, hoyIso()) ? `<span class="badge badge-warn">${icon('alert')}Actualizar</span>` : ''}</td>
    </tr>`).join('');
  const pills = [['todas', 'Todas'], ['alquiladas', 'Alquiladas'], ['disponibles', 'Disponibles']]
    .map(([k, l]) => `<button class="pill ${filtro === k ? 'active' : ''}" data-param="filtro" data-valor="${k}">${l}</button>`).join('');
  return `
    <div class="page-head">
      <div><h1 class="page-title">Propiedades</h1><div class="page-sub">${lista.length} de ${d.propiedades.length} propiedades</div></div>
      <button class="btn btn-primary" data-accion="nueva-propiedad">${icon('plus')}Nueva propiedad</button>
    </div>
    <div style="display:flex; gap:14px; flex-wrap:wrap; align-items:center; margin-bottom:16px;">
      <div class="search-wrap" style="max-width:340px;">${lupa}<input class="search-input" data-filtro="q" id="filtroPropiedades" placeholder="Buscar dirección, propietario, inquilino..." value="${esc(params.get('q') || '')}"></div>
      <div class="pill-row">${pills}</div>
      ${selectorOrden(ORDENES, orden)}
    </div>
    <div class="table-wrap">${lista.length
      ? `<table><thead><tr><th>Propiedad</th><th>Propietario</th><th>Inquilino</th><th class="num">Alquiler</th><th>Estado</th></tr></thead><tbody>${filas}</tbody></table>`
      : `<div class="empty-state">${icon('propiedades')}<div class="empty-state-title">${d.propiedades.length ? 'No encontramos propiedades' : 'Todavía no hay propiedades cargadas'}</div></div>`}</div>`;
}

export function vistaFicha({ d, id, params }) {
  const pr = d.propiedades.find((x) => x.id === id);
  if (!pr) return `${d.listo ? botonVolver(d, '/propiedades') : ''}<div class="empty-state">${icon('propiedades')}<div class="empty-state-title">${d.listo ? 'Propiedad no encontrada' : 'Cargando…'}</div></div>`;
  const tab = params.get('tab') || 'info';
  const P = (pid) => d.personas.find((x) => x.id === pid);
  const owner = P(pr.ownerId);
  const vigente = contratoVigente(d.contratos, pr.id);
  const cid = params.get('c') || '';
  const elegido = cid ? d.contratos.find((x) => x.id === cid && x.propertyId === pr.id) : null;
  const c = elegido || vigente;
  const anteriores = d.contratos.filter((x) => x.propertyId === pr.id && x.estado !== 'Activo')
    .sort((a, b) => String(b.finalizadoEl || b.fin || '').localeCompare(String(a.finalizadoEl || a.fin || '')));
  const estado = estadoPropiedad(pr, d.contratos);
  const kv = (l, v) => `<div class="kv"><div class="kv-label">${l}</div><div class="kv-value">${v}</div></div>`;
  let body = '';
  if (tab === 'info') {
    const extras = [pr.cochera && 'Cochera', pr.patio && 'Patio', pr.terraza && 'Terraza', pr.balcon && 'Balcón'].filter(Boolean).join(' · ') || '—';
    body = `<div class="kv-grid">
      ${kv('Dirección', esc(pr.direccion))}${kv('Localidad', esc(pr.localidad))}
      ${pr.partido ? kv('Partido', esc(pr.partido)) : ''}
      ${kv('Tipo', esc(pr.tipo))}${kv('Superficie', pr.m2 ? pr.m2 + ' m²' : '—')}
      ${kv('Ambientes', `${pr.ambientes || 0} amb · ${pr.dormitorios || 0} dorm · ${pr.banos || 0} baño(s)`)}${kv('Extras', extras)}
      ${kv('Propietario', owner ? `${linkPropietario(d, owner.id)} · ${esc(owner.telefono || '')}` : '—')}
      ${kv('Inquilino actual', vigente ? linkPersona(d, vigente.tenantId) : '—')}
      ${kv('Cuenta de gas', esc(pr.nroGas || '—'))}${kv('Cuenta de luz', esc(pr.nroLuz || '—'))}
      ${kv('Cuenta de agua', esc(pr.nroAgua || '—'))}${kv('Partida municipal', esc(pr.nroMunicipal || '—'))}
    </div>${serviciosFichaHtml(pr)}${boletasServiciosHtml(d, pr)}${pr.descripcionContrato ? `<div class="divider"></div><div class="kv-label">Descripción para el contrato</div><div style="margin-top:4px; white-space:pre-line;">${esc(pr.descripcionContrato)}</div>` : ''}${pr.instalaciones ? `<div class="divider"></div><div class="kv-label">Instalaciones</div><div style="margin-top:4px; white-space:pre-line;">${esc(pr.instalaciones)}</div>` : ''}${pr.obs ? `<div class="divider"></div><div class="kv-label">Observaciones</div><div style="margin-top:4px;">${esc(pr.obs)}</div>` : ''}`;
  } else if (tab === 'contrato') {
    const listaAnteriores = !anteriores.length ? '' : `<details class="boletas-hist" style="margin-top:16px;" ${vigente ? '' : 'open'}>
      <summary>Contratos finalizados (${anteriores.length})</summary>
      <div class="table-wrap" style="margin-top:10px;"><table><thead><tr><th>N°</th><th>Inquilino</th><th>Período</th><th>Estado</th><th></th></tr></thead><tbody>
        ${anteriores.map((x) => `<tr>
          <td class="cell-title tnum">${linkContrato(d, x)}</td>
          <td>${linkPersona(d, x.tenantId)}</td>
          <td class="tnum">${fdate(x.inicio)} – ${fdate(x.fin)}${x.finalizadoEl ? `<div class="cell-sub">Finalizado el ${isoATexto(x.finalizadoEl)}</div>` : ''}</td>
          <td>${badgeEstado(x.estado)}</td>
          <td class="row-actions">
            <button class="btn btn-sm" data-nav="/propiedades/${esc(pr.id)}?tab=contrato&c=${esc(x.id)}">Ver ficha</button>
            ${botonHistorial(x)}
            <button class="btn btn-sm" data-accion="nueva-boleta" data-contrato="${esc(x.id)}">${icon('plus')}Agregar deuda</button>
          </td>
        </tr>`).join('')}
      </tbody></table></div>
    </details>`;
    if (elegido && elegido.estado !== 'Activo') {
      body = `<div style="margin-bottom:12px;"><button class="btn btn-sm btn-ghost" data-nav="/propiedades/${esc(pr.id)}?tab=contrato">${icon('back')}${vigente ? 'Volver al contrato vigente' : 'Volver'}</button></div>${fichaContratoHtml(d, elegido)}`;
    } else if (vigente) {
      body = fichaContratoHtml(d, vigente) + listaAnteriores;
    } else {
      body = `<div class="empty-state">${icon('contratos')}<div class="empty-state-title">Sin contrato vigente</div>
         <button class="btn btn-primary" style="margin-top:12px;" data-accion="nuevo-contrato" data-propiedad="${esc(pr.id)}">${icon('plus')}Nuevo contrato para esta propiedad</button></div>${listaAnteriores}`;
    }
  } else if (tab === 'cobros') {
    body = c ? cobrosContratoHtml(d, c) : `<div class="empty-state">${icon('cobranzas')}<div class="empty-state-title">Sin contrato vigente</div></div>`;
  }
  const tabs = [['info', 'Información'], ['contrato', 'Contrato'], ['cobros', 'Cobros y recibos']];
  return `
    ${botonVolver(d, '/propiedades')}
    <div class="ficha-head">
      <div><div class="ficha-id">PROPIEDAD</div><div class="ficha-title">${esc(pr.tipo)} — ${esc(pr.direccion)}</div>
        <div class="ficha-meta">${esc(pr.localidad)} · ${badgeEstado(estado)}</div></div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button class="btn" data-accion="editar-propiedad" data-id="${esc(pr.id)}">Editar propiedad</button>
        ${esAdmin(perfilEnUso()) ? `<button class="btn btn-ghost btn-danger" data-accion="borrar-propiedad" data-id="${esc(pr.id)}">Borrar</button>` : ''}
      </div>
    </div>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="tab-btn ${tab === k ? 'active' : ''}" data-param="tab" data-valor="${k}">${l}</button>`).join('')}</div>
    <div>${body}</div>`;
}

export function propiedadModal(d, id, alGuardar) {
  const pr = id ? d.propiedades.find((x) => x.id === id) : { tipo: 'Casa', localidad: 'Paso del Rey', estado: 'Disponible', ambientes: 2, dormitorios: 1, banos: 1 };
  const alquilada = id && contratoVigente(d.contratos, id);
  // en una propiedad ya creada, el propietario lo cambia solo el administrador
  const reservado = !!id && !esAdmin(perfilEnUso());
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:14px;">${id ? 'Editar propiedad' : 'Nueva propiedad'}</div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field"><label for="prTipo">Tipo</label><select id="prTipo">${TIPOS.map((t) => `<option ${t === pr.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="field"><label for="prEstado">Estado</label>${alquilada ? '<input value="Alquilada (tiene contrato vigente)" disabled>' : `<select id="prEstado">${ESTADOS_MANUALES.map((t) => `<option ${t === pr.estado ? 'selected' : ''}>${t}</option>`).join('')}</select>`}</div>
      <div class="field"><label for="prDir">Dirección</label><input id="prDir" value="${esc(pr.direccion || '')}" placeholder="Ej: Belgrano 1234, 1°B"></div>
      <div class="field"><label for="prLoc">Localidad</label><input id="prLoc" value="${esc(pr.localidad || '')}"></div>
      <div class="field"><label for="prPartido">Partido</label><input id="prPartido" value="${esc(pr.partido || '')}" placeholder="Ej: Moreno"></div>
      <div class="field" style="grid-column:1/-1;"><label for="prOwnerBuscar">Propietario</label>
        <div style="display:flex; gap:8px;">${comboPersona('prOwner', d.personas, pr.ownerId)}
        <button class="btn" id="prNuevoOwner" type="button" ${reservado ? 'disabled' : ''}>${icon('plus')}Nuevo</button></div>${reservado ? '<span class="cell-sub">El propietario lo cambia el administrador.</span>' : ''}</div>
      <div class="field"><label for="prAmb">Ambientes</label><input type="number" id="prAmb" min="0" value="${pr.ambientes ?? ''}"></div>
      <div class="field"><label for="prDorm">Dormitorios</label><input type="number" id="prDorm" min="0" value="${pr.dormitorios ?? ''}"></div>
      <div class="field"><label for="prBanos">Baños</label><input type="number" id="prBanos" min="0" value="${pr.banos ?? ''}"></div>
      <div class="field"><label for="prM2">Superficie (m²)</label><input type="number" id="prM2" min="0" value="${pr.m2 ?? ''}"></div>
      <div class="field"><label for="prGas">Cuenta de gas</label><input id="prGas" value="${esc(pr.nroGas || '')}" placeholder="Opcional"></div>
      <div class="field"><label for="prLuz">Cuenta de luz</label><input id="prLuz" value="${esc(pr.nroLuz || '')}" placeholder="Opcional"></div>
      <div class="field"><label for="prAgua">Cuenta de agua</label><input id="prAgua" value="${esc(pr.nroAgua || '')}" placeholder="Opcional"></div>
      <div class="field"><label for="prMuni">Partida municipal</label><input id="prMuni" value="${esc(pr.nroMunicipal || '')}" placeholder="Opcional"></div>
    </div>
    <div style="display:flex; gap:20px; flex-wrap:wrap; margin-bottom:12px;">
      ${[['prCochera', 'Cochera', pr.cochera], ['prPatio', 'Patio', pr.patio], ['prTerraza', 'Terraza', pr.terraza], ['prBalcon', 'Balcón', pr.balcon]]
        .map(([i, l, v]) => `<label style="display:flex; gap:7px; align-items:center; font-weight:600;"><input type="checkbox" id="${i}" ${v ? 'checked' : ''}> ${l}</label>`).join('')}
    </div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field field-ancho"><label for="prDescContrato">Descripción para el contrato</label><textarea id="prDescContrato" rows="2" placeholder="Ej: un dúplex que consta en planta baja de living-comedor y cocina, y en planta alta de 2 dormitorios y baño">${esc(pr.descripcionContrato || '')}</textarea></div>
      <div class="field field-ancho"><label for="prInstalaciones">Instalaciones</label><textarea id="prInstalaciones" rows="2" placeholder="Ej: agua de motor, pozo negro, instalación de luz">${esc(pr.instalaciones || '')}</textarea></div>
      <div class="field field-ancho"><label for="prObs">Observaciones</label><input id="prObs" value="${esc(pr.obs || '')}" placeholder="Opcional"></div>
    </div>
    ${botonesModal(id ? 'Guardar cambios' : 'Guardar propiedad', 'prGuardar')}`, true);
  if (reservado) box.querySelector('#prOwnerBuscar').disabled = true;
  // propietario nuevo sin perder lo cargado: se guarda un borrador y se vuelve a abrir
  box.querySelector('#prNuevoOwner').onclick = () => {
    const borrador = leer();
    const seguir = (ownerId) => { propiedadModal(d, id, alGuardar); marcarConDatos(); setTimeout(() => rellenar({ ...borrador, ownerId }), 0); };
    personaModal(d, null, seguir, 'Propietario');
    siSeCancela(() => seguir(borrador.ownerId));
  };
  function leer() {
    return {
      tipo: campo('prTipo'), direccion: campo('prDir'), localidad: campo('prLoc'), partido: campo('prPartido'), ownerId: campo('prOwner'),
      ambientes: numero('prAmb'), dormitorios: numero('prDorm'), banos: numero('prBanos'), m2: numero('prM2'),
      cochera: tildado('prCochera'), patio: tildado('prPatio'), terraza: tildado('prTerraza'), balcon: tildado('prBalcon'),
      nroGas: campo('prGas'), nroLuz: campo('prLuz'), nroAgua: campo('prAgua'), nroMunicipal: campo('prMuni'),
      descripcionContrato: campo('prDescContrato'), instalaciones: campo('prInstalaciones'), obs: campo('prObs'),
      ...(document.getElementById('prEstado') ? { estado: campo('prEstado') } : {}),
    };
  }
  function rellenar(b) {
    const set = (i, v) => { const el = document.getElementById(i); if (el) el.value = v ?? ''; };
    set('prTipo', b.tipo); set('prDir', b.direccion); set('prLoc', b.localidad); set('prPartido', b.partido); elegirPersona('prOwner', b.ownerId);
    set('prAmb', b.ambientes); set('prDorm', b.dormitorios); set('prBanos', b.banos); set('prM2', b.m2 || '');
    set('prGas', b.nroGas); set('prLuz', b.nroLuz); set('prAgua', b.nroAgua); set('prMuni', b.nroMunicipal);
    set('prDescContrato', b.descripcionContrato); set('prInstalaciones', b.instalaciones); set('prObs', b.obs);
    if (b.estado) set('prEstado', b.estado);
    ['Cochera', 'Patio', 'Terraza', 'Balcon'].forEach((k) => { const el = document.getElementById('pr' + k); if (el) el.checked = !!b[k.toLowerCase()]; });
  }
  const guardarBtn = box.querySelector('#prGuardar');
  guardarBtn.onclick = async () => {
    if (guardarBtn.disabled) return;
    const datosPr = leer();
    if (!datosPr.direccion || !datosPr.localidad) { aviso('Completá dirección y localidad'); return; }
    if (reservado) delete datosPr.ownerId;
    else if (!datosPr.ownerId) { aviso('Elegí el propietario (o crealo con "Nuevo")'); return; }
    let nuevoId = id;
    const owner = d.personas.find((p) => p.id === datosPr.ownerId);
    guardarBtn.disabled = true;
    const ok = await intentar(async () => {
      nuevoId = await guardar('propiedades', id, datosPr);
      if (owner && !(owner.roles || []).includes('Propietario')) await guardar('personas', owner.id, { roles: [...(owner.roles || []), 'Propietario'] });
    }, id ? 'Propiedad actualizada' : 'Propiedad creada');
    if (ok) { cerrarModal(); if (alGuardar) alGuardar(nuevoId); else if (!id) navegar('/propiedades/' + nuevoId); }
    else guardarBtn.disabled = false;
  };
}

export const acciones = {
  'nueva-propiedad': ({ d }) => propiedadModal(d, null),
  'editar-propiedad': ({ d, ds }) => propiedadModal(d, ds.id),
  'borrar-propiedad': async ({ d, ds }) => {
    const pr = d.propiedades.find((x) => x.id === ds.id);
    if (!esAdmin(perfilEnUso()) || !pr) return;
    const contratos = d.contratos.filter((c) => c.propertyId === pr.id);
    if (contratos.length) {
      aviso(`Esta propiedad tiene ${contratos.length === 1 ? 'un contrato' : contratos.length + ' contratos'} (N° ${contratos.map((c) => c.numero || '—').join(', ')}). Borrá primero el contrato, o pasala a "Baja" desde Editar.`);
      return;
    }
    // regla 12: los gastos son historia de la propiedad
    let conGastos, conArreglos;
    try { conGastos = await tieneGastos(pr.id); conArreglos = !conGastos && await propiedadConArreglos(pr.id); } catch (e) {
      console.error(e); aviso('No se pudo revisar si la propiedad tiene gastos o arreglos. Intentá de nuevo.'); return;
    }
    if (conGastos || conArreglos) { aviso(`Esta propiedad tiene ${conGastos ? 'gastos' : 'arreglos'} registrados: no se borra. Pasala a "Baja" desde Editar.`); return; }
    confirmar(`¿Borrar la propiedad ${pr.direccion}? Usalo solo si se cargó por error.`, async () => {
      const { id, ...copia } = pr;
      const ok = await intentar(() => borrar('propiedades', pr.id), 'Propiedad borrada', () => intentar(() => guardar('propiedades', pr.id, copia), 'Propiedad recuperada'));
      if (ok) navegar('/propiedades');
    });
  },
};

