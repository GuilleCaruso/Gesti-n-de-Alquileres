// Carmencita → Flujos (solo administrador): la lista y el editor (docs/caru.md, sección 6).
// Lo que se está editando vive en un borrador acá: la pantalla se puede redibujar sin perder lo escrito.
import { esc } from '../../domain/formato.js';
import { actualizarAumentos, responsableActual, cambiarResponsables, FLUJOS_V1 } from '../../domain/caru-flujos.js';
import {
  arranqueFijo, cambiarTipo, conFecha, creaLead, MAX_PASOS, MODULOS_ENLACE, moverPaso, nuevoFlujo, nuevoPaso, prepararFlujo, puedeSerOpcional, quitarPaso,
  TIPOS, TIPOS_CAMPO, validarFlujo,
} from '../../domain/caru-editor.js';
import { guardarFlujo } from '../../services/caru.js';
import { datos } from '../../services/datos.js';
import { aviso, confirmar, intentar } from '../base.js';
import { botonVolver, textoVolver } from '../enlaces.js';
import { icon } from '../icons.js';
import { volverA } from '../historial.js';

const FLUJOS = '/carmencita?t=flujos';

const ARRANQUE = { manual: 'A mano', recurrente: 'Solo, según el día', renovacion: 'A 60 días del fin de contrato, o desde el contrato', reparacion: 'Desde un arreglo' };
const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const ADMIN = { tipo: 'admin' };

export const claveDe = (r) => (!r?.tipo ? '' : r.valor ? `${r.tipo}:${r.valor}` : r.tipo);
export const deClave = (k) => { const [tipo, ...resto] = k.split(':'); return resto.length ? { tipo, valor: resto.join(':') } : { tipo }; };

export function textoResponsable(d, r) {
  if (!r) return '—';
  if (r.tipo === 'admin') return 'El administrador';
  if (r.tipo === 'grupo') return `Grupo ${d.grupos[r.valor]?.nombre || 'Administración'}`;
  if (r.tipo === 'usuario') return d.equipo.find((u) => u.uid === r.valor)?.nombre || '—';
  return r.tipo === 'iniciador' ? 'Quien lo arranca' : 'Quien se elija en el caso';
}

const cuandoArranca = (f) => {
  if (f.arranque !== 'recurrente' || !f.recurrencia) return ARRANQUE[f.arranque] || '—';
  return f.recurrencia.frecuencia === 'semanal' ? `Cada ${DIAS[f.recurrencia.dia - 1]}` : `El día ${f.recurrencia.dia} de cada mes`;
};

// ---------- lista ----------
function lista(d) {
  if (!d.caruFlujos.length) {
    return `<div class="empty-state">${icon('carmencita')}<div class="empty-state-title">Todavía no hay flujos cargados</div><div>Son los ${FLUJOS_V1.length} de la versión 1. Elegís quién se ocupa de cada uno.</div></div>
      <div style="text-align:center;"><button class="btn btn-primary" data-accion="car-flujos">Cargar los flujos</button></div>`;
  }
  const filas = [...d.caruFlujos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map((f) => `<tr>
    <td class="cell-title">${esc(f.nombre)}${f.soloAdmin ? ' <span class="badge badge-neutral">Solo administrador</span>' : ''}${f.descripcion ? `<span class="cell-sub">${esc(f.descripcion)}</span>` : ''}</td>
    <td>${esc(cuandoArranca(f))}</td><td>${esc(textoResponsable(d, responsableActual(f)))}</td>
    <td>${f.activo ? '<span class="badge badge-ok">Activo</span>' : '<span class="badge badge-neutral">Desactivado</span>'}</td>
    <td><button class="btn btn-sm" data-nav="/carmencita?t=flujos&f=${esc(f.id)}">Editar</button></td></tr>`).join('');
  // la base que ya tenía cargado el flujo del día 1
  const viejo = d.caruFlujos.find((f) => actualizarAumentos(f));
  const actualizarlo = !viejo ? '' : `<div class="note-banner" style="margin-bottom:12px;">${icon('alert')}<div>Los aumentos ahora se preparan el día 25 para el mes siguiente. El flujo "${esc(viejo.nombre)}" todavía arranca el día 1.
    <button class="btn btn-sm btn-primary" data-accion="car-aumentos-25">Actualizar al día 25</button></div></div>`;
  return `${actualizarlo}<button class="btn btn-primary" data-nav="/carmencita?t=flujos&f=nuevo" style="margin-bottom:12px;">Nuevo flujo</button>
    <div class="table-wrap" id="carFlujos"><table><thead><tr><th>Flujo</th><th>Cuándo arranca</th><th>Responsable</th><th>Estado</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>`;
}

// ---------- borrador ----------
const borradores = new Map(); // id (o 'nuevo') -> { id, version, flujo, original, abierto, errores }
export const olvidarBorradores = () => borradores.clear();
let actual = null; // el que se está viendo

let clave = 0;
const conClaves = (f) => ({ ...f, pasos: f.pasos.map((p) => (p.opciones ? { ...p, opciones: p.opciones.map((o) => ({ ...o, _k: ++clave })) } : p)) });

function borradorDe(d, id) {
  // uno sin cambios se arma de nuevo: puede haberlo guardado otro mientras tanto
  if (borradores.has(id) && cambiado(borradores.get(id))) return borradores.get(id);
  let flujo;
  let version = 0;
  if (id === 'nuevo') flujo = nuevoFlujo();
  else {
    const guardado = d.caruFlujos.find((f) => f.id === id);
    if (!guardado) return null;
    const { id: _, version: v, actualizadoPor, actualizadoEn, ...resto } = structuredClone({ ...guardado, actualizadoEn: null });
    flujo = resto;
    version = v || 1;
  }
  flujo = conClaves(flujo);
  const b = { id, version, flujo, original: JSON.stringify(flujo), abierto: id === 'nuevo' ? flujo.pasos[0].id : null, errores: [] };
  borradores.set(id, b);
  return b;
}
const cambiado = (b) => JSON.stringify(b.flujo) !== b.original;
export const hayBorradoresSinGuardar = () => [...borradores.values()].some(cambiado);

// ---------- dibujo del editor ----------
const opciones = (pares, elegido) => pares.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(elegido) ? 'selected' : ''}>${esc(l)}</option>`).join('');
const attrs = (id, set, mas = {}) => `id="${esc(id)}" data-set="${set}" ${Object.entries(mas).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}`;
const campoCaja = (id, etiqueta, control) => `<div class="field"><label for="${esc(id)}">${esc(etiqueta)}</label>${control}</div>`;
const entrada = (id, set, etiqueta, valor, { tipo = 'text', mas, extra = '' } = {}) =>
  campoCaja(id, etiqueta, `<input type="${tipo}" ${attrs(id, set, mas)} value="${esc(Number.isNaN(valor) ? '' : valor ?? '')}" ${extra}>`);
const lista2 = (id, set, etiqueta, pares, elegido, { mas, extra = '' } = {}) =>
  campoCaja(id, etiqueta, `<select ${attrs(id, set, mas)} ${extra}>${opciones(pares, elegido)}</select>`);
const casilla = (id, set, etiqueta, marcada, { mas, extra = '' } = {}) =>
  `<label class="car-item"><input type="checkbox" ${attrs(id, set, mas)} ${marcada ? 'checked' : ''} ${extra}> ${esc(etiqueta)}</label>`;
const boton = (accion, texto, mas = {}, clase = 'btn-ghost', extra = '') =>
  `<button type="button" class="btn btn-sm ${clase}" data-accion="${accion}" ${Object.entries(mas).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} ${extra}>${texto}</button>`;

function responsables(d, f, paso) {
  const base = [['admin', 'El administrador']];
  if (f.soloAdmin) return base;
  base.push(['grupo:administracion', 'Grupo Administración'], ...d.equipo.filter((u) => u.activo).map((u) => [`usuario:${u.uid}`, u.nombre]));
  if (!['recurrente', 'renovacion'].includes(f.arranque)) base.push(['iniciador', 'Quien lo arranca']);
  if (paso) base.push(...f.pasos.filter((p) => p.tipo === 'usuario' && p.id !== paso.id).map((p) => [`respuesta:${p.id}`, `Quien se elija en "${p.titulo}"`]));
  return base;
}
// que el selector muestre lo guardado aunque ya no se pueda elegir (la validación dice qué pasa)
const conElegido = (pares, r) => (!r || pares.some(([k]) => k === claveDe(r)) ? pares : [...pares, [claveDe(r), 'Responsable que ya no se puede usar']]);

const nombreDePaso = (f, p) => `${f.pasos.indexOf(p) + 1}. ${p.titulo || '(sin título)'}`;

function destino(f, paso, cual, d, etiqueta) {
  const id = `fe_${paso.id}_d_${cual}`;
  const mas = { paso: paso.id, d: cual };
  const conEleccion = (paso.tipo === 'sino' || paso.tipo === 'opciones') && cual !== 'alAgotar';
  const acciones = [['ir', 'Ir al paso'], ['terminar', 'Terminar el caso'], ...(conEleccion ? [['recordatorio', 'Volver a preguntar'], ['reprogramar', 'Pedir una fecha nueva']] : [])];
  let resto = '';
  if (d?.accion === 'ir') {
    resto = lista2(id + '_paso', 'destino-paso', 'Paso', [['', 'Elegí el paso'], ...f.pasos.map((p) => [p.id, nombreDePaso(f, p)])], d.paso, { mas });
  } else if (d?.accion === 'recordatorio') {
    resto = entrada(id + '_dias', 'destino-dias', 'En cuántos días', d.dias, { tipo: 'number', mas, extra: 'min="1"' });
  } else if (d?.accion === 'terminar') {
    resto = entrada(id + '_res', 'destino-resultado', 'Resultado', d.resultado, { mas })
      + (creaLead(f) ? lista2(id + '_lead', 'destino-lead', 'La ficha de Ventas queda', [['', 'Como está'], ['inactivo', 'Inactiva'], ['convertido', 'Convertida']], d.lead || '', { mas }) : '');
  }
  return `<div class="fe-destino">${lista2(id, 'destino-accion', etiqueta, [...(d?.accion ? [] : [['', 'Elegí qué hacer']]), ...acciones], d?.accion || '', { mas })}${resto}</div>`;
}

function porTipo(f, p) {
  const mas = { paso: p.id };
  if (p.tipo === 'checklist') {
    return campoCaja(`fe_${p.id}_items`, 'Puntos de la lista (uno por renglón)', `<textarea rows="5" ${attrs(`fe_${p.id}_items`, 'items', mas)}>${esc((p.items || []).join('\n'))}</textarea>`);
  }
  if (p.tipo === 'formulario') {
    const filas = (p.campos || []).map((c) => {
      const m = { paso: p.id, campo: c.id };
      return `<div class="fe-destino fe-campo">${entrada(`fe_${p.id}_c_${c.id}`, 'campo-etiqueta', 'Campo', c.etiqueta, { mas: m })}
        ${lista2(`fe_${p.id}_c_${c.id}_tipo`, 'campo-tipo', 'Tipo', TIPOS_CAMPO, c.tipo, { mas: m })}
        ${casilla(`fe_${p.id}_c_${c.id}_ob`, 'campo-obligatorio', 'Obligatorio', c.obligatorio, { mas: m })}${boton('fe-quitar-campo', 'Quitar campo', m)}</div>`;
    }).join('');
    return filas + boton('fe-campo', 'Agregar campo', mas, '');
  }
  return '';
}

function despues(f, p) {
  const mas = { paso: p.id };
  if (p.tipo === 'sino') {
    const r = p.reintentos;
    const no = r
      ? `<div class="fe-destino">${entrada(`fe_${p.id}_max`, 'max', 'Máximo de veces', r.max, { tipo: 'number', mas, extra: 'min="1"' })}
          ${entrada(`fe_${p.id}_cada`, 'cada', 'Cada cuántos días', r.cadaDias, { tipo: 'number', mas, extra: 'min="1"' })}</div>${destino(f, p, 'alAgotar', r.alAgotar, 'Al agotarse')}`
      : destino(f, p, 'no', p.no || p.luego, 'Si responde "No"');
    return destino(f, p, 'si', p.si || p.luego, 'Si responde "Sí"') + casilla(`fe_${p.id}_reintentos`, 'reintentos', 'Si responde "No", volver a preguntar con un máximo de veces', !!r, { mas }) + no;
  }
  if (p.tipo === 'opciones') {
    return (p.opciones || []).map((o) => {
      const m = { paso: p.id, d: 'op' + o._k };
      return `<div class="fe-opcion">${entrada(`fe_${p.id}_o_${o._k}`, 'opcion', 'Opción', o.valor, { mas: m })}${destino(f, p, 'op' + o._k, o.destino || p.luego, 'Si la elige')}${boton('fe-quitar-opcion', 'Quitar opción', m)}</div>`;
    }).join('') + boton('fe-opcion', 'Agregar opción', mas, '');
  }
  return destino(f, p, 'luego', p.luego || p.si, 'Después de responder')
    + (puedeSerOpcional(p.tipo) ? casilla(`fe_${p.id}_opcional`, 'opcional', 'Se puede dejar vacío', p.opcional, { mas }) : '');
}

function tarjetaPaso(d, f, p, i, abierto) {
  const mas = { paso: p.id };
  const cab = `<div class="car-cab"><div><b>${esc(nombreDePaso(f, p))}</b><span class="cell-sub">${esc(TIPOS.find(([k]) => k === p.tipo)?.[1] || p.tipo)} · ${esc(textoResponsable(d, p.responsable))}</span></div>
    <div class="car-botones">${boton('fe-subir', '↑', mas, 'btn-ghost', `aria-label="Subir" ${i === 0 ? 'disabled' : ''}`)}${boton('fe-bajar', '↓', mas, 'btn-ghost', `aria-label="Bajar" ${i === f.pasos.length - 1 ? 'disabled' : ''}`)}
      ${boton('fe-abrir', abierto ? 'Cerrar' : 'Editar', mas, '')}${boton('fe-quitar', 'Quitar', mas)}</div></div>`;
  if (!abierto) return `<div class="card card-pad fe-paso" data-paso-id="${esc(p.id)}">${cab}</div>`;
  const desde = [['creacion', 'desde que arranca el caso'], ['pasoAnterior', 'desde el paso anterior'], ...(f.arranque === 'renovacion' ? [['finContrato', 'desde el fin del contrato (con signo menos: antes)']] : []),
    ...f.pasos.filter((x) => x.id !== p.id && conFecha(x)).map((x) => [`respuesta:${x.id}`, `desde la fecha de "${x.titulo}"`])];
  const enlace = p.enlace?.modulo || '';
  return `<div class="card card-pad fe-paso abierto" data-paso-id="${esc(p.id)}">${cab}
    <div class="form-grid">
      ${entrada(`fe_${p.id}_titulo`, 'titulo', 'Título', p.titulo, { mas })}
      ${entrada(`fe_${p.id}_pregunta`, 'pregunta', 'Pregunta de Carmencita', p.pregunta, { mas })}
      ${lista2(`fe_${p.id}_tipo`, 'tipo', 'Tipo de respuesta', TIPOS, p.tipo, { mas })}
      ${lista2(`fe_${p.id}_resp`, 'responsable', 'Responsable', conElegido(responsables(d, f, p), p.responsable), claveDe(p.responsable), { mas })}
      ${entrada(`fe_${p.id}_dias`, 'dias', 'Plazo (días)', p.plazo?.dias ?? 0, { tipo: 'number', mas })}
      ${lista2(`fe_${p.id}_desde`, 'desde', 'Se cuentan', desde, p.plazo?.desde || 'pasoAnterior', { mas })}
      ${lista2(`fe_${p.id}_enlace`, 'enlace', 'Acceso directo a', [['', 'Ninguno'], ...MODULOS_ENLACE], enlace, { mas })}
    </div>
    ${porTipo(f, p)}${despues(f, p)}
  </div>`;
}

function editor(d, b) {
  const f = b.flujo;
  const fijo = arranqueFijo(f);
  const des = fijo ? 'disabled' : '';
  const r = f.recurrencia;
  const recurrencia = f.arranque !== 'recurrente' ? '' : `
    ${lista2('fe_frecuencia', 'frecuencia', 'Se repite', [['semanal', 'Cada semana'], ['mensual', 'Cada mes']], r?.frecuencia)}
    ${r?.frecuencia === 'semanal' ? lista2('fe_dia', 'dia', 'El día', DIAS.map((n, i) => [i + 1, n]), r.dia) : entrada('fe_dia', 'dia', 'El día del mes (1 a 28)', r?.dia, { tipo: 'number', extra: 'min="1" max="28"' })}`;
  const quien = responsableActual(f) || r?.responsable || ADMIN;
  const errores = b.errores.length ? `<div class="note-banner" id="feErrores" style="margin-bottom:12px;">${icon('alert')}<div><b>No se guardó:</b><ul>${b.errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div></div>` : '';
  return `<button class="back-link" data-accion="fe-cancelar">${icon('back')}${esc(textoVolver(d, FLUJOS))}</button>
    <h2 class="section-title car-titulo">${b.id === 'nuevo' ? 'Nuevo flujo' : `Editar "${esc(f.nombre)}"`}</h2>
    ${fijo ? `<div class="note-banner info" style="margin-bottom:12px;">${icon('alert')}<div>Este flujo arranca desde la app: acá solo se editan sus pasos.</div></div>` : ''}
    <div class="card card-pad" style="margin-bottom:14px;">
      <div class="form-grid">
        ${entrada('fe_nombre', 'nombre', 'Nombre', f.nombre, { extra: des })}
        ${entrada('fe_descripcion', 'descripcion', 'Descripción', f.descripcion, { extra: des })}
        ${fijo ? campoCaja('fe_arranque', 'Cuándo arranca', `<input id="fe_arranque" value="${esc(ARRANQUE[f.arranque])}" disabled>`)
          : lista2('fe_arranque', 'arranque', 'Cuándo arranca', [['manual', ARRANQUE.manual], ['recurrente', ARRANQUE.recurrente]], f.arranque)}
        ${recurrencia}
        ${lista2('fe_quien', 'quien', 'Quién se ocupa (se pone en todos los pasos)', conElegido(responsables(d, f, null), quien), claveDe(quien), { extra: f.soloAdmin ? 'disabled' : '' })}
      </div>
      ${f.arranque === 'recurrente' && b.id !== 'nuevo' ? '<div class="cell-sub">Si cambiás de semanal a mensual (o al revés), puede crear otra tarea en el mismo período.</div>' : ''}
      ${casilla('fe_activo', 'activo', 'Activo (desactivado no arranca casos nuevos)', f.activo !== false, { extra: des })}
      ${f.arranque === 'manual' ? casilla('fe_soloAdmin', 'soloAdmin', 'Solo lo ve el administrador', f.soloAdmin) : ''}
    </div>
    ${f.pasos.map((p, i) => tarjetaPaso(d, f, p, i, b.abierto === p.id)).join('')}
    ${boton('fe-paso', 'Agregar paso', {}, '', f.pasos.length >= MAX_PASOS ? 'disabled' : '')}
    <div class="cell-sub" style="margin:12px 0;">Los casos ya arrancados siguen con los pasos que tenían.</div>
    ${errores}
    <div class="car-botones">${boton('fe-guardar', 'Guardar', {}, 'btn-primary', b.guardando ? 'disabled' : '')}${boton('fe-cancelar', 'Cancelar')}</div>`;
}

export function vistaFlujos(d, params) {
  const id = params.get('f');
  actual = null;
  if (!id) return lista(d);
  const b = borradorDe(d, id);
  if (!b) return `${botonVolver(d, FLUJOS)}<div class="empty-state">Ese flujo no existe.</div>`;
  actual = b;
  return `<div id="carEditor">${editor(d, b)}</div>`;
}

function repintar() {
  const el = document.getElementById('carEditor');
  if (!el || !actual) return;
  const foco = document.activeElement?.id;
  el.innerHTML = editor(datos(), actual);
  if (foco) document.getElementById(foco)?.focus({ preventScroll: true });
}

// ---------- lo que se escribe ----------
const numero = (v) => (String(v).trim() === '' ? NaN : Number(v));
const enPaso = (id, cambio) => { actual.flujo = { ...actual.flujo, pasos: actual.flujo.pasos.map((p) => (p.id === id ? cambio(p) : p)) }; };

const destinoNuevo = (accion, f, paso) => {
  if (accion === 'ir') return { accion, paso: f.pasos[f.pasos.findIndex((p) => p.id === paso) + 1]?.id || '' };
  if (accion === 'recordatorio') return { accion, dias: 1 };
  if (accion === 'terminar') return { accion, resultado: 'Hecho' };
  return { accion };
};

function conDestino(p, cual, cambio) {
  if (cual === 'alAgotar') return { ...p, reintentos: { ...p.reintentos, alAgotar: cambio(p.reintentos.alAgotar) } };
  if (cual.startsWith('op')) return { ...p, opciones: p.opciones.map((o) => ('op' + o._k === cual ? { ...o, destino: cambio(o.destino || p.luego) } : o)) };
  return { ...p, [cual]: cambio(p[cual] || p.luego || p.si) };
}

// Devuelve true si hay que volver a dibujar (cambió qué campos se muestran).
function aplicar(el) {
  const { set, paso, d: cual, campo } = el.dataset;
  const v = el.type === 'checkbox' ? el.checked : el.value;
  const f = actual.flujo;
  const poner = (cambios) => { actual.flujo = { ...actual.flujo, ...cambios }; };
  const enCampo = (cambios) => enPaso(paso, (p) => ({ ...p, campos: p.campos.map((c) => (c.id === campo ? { ...c, ...cambios } : c)) }));
  switch (set) {
    case 'nombre': case 'descripcion': case 'activo': poner({ [set]: v }); return false;
    case 'arranque': {
      const recurrencia = f.recurrencia || { frecuencia: 'semanal', dia: 1, responsable: responsableActual(f) || ADMIN };
      poner(v === 'recurrente' ? { arranque: v, soloAdmin: false, recurrencia } : { arranque: v });
      return true;
    }
    case 'frecuencia': poner({ recurrencia: { ...f.recurrencia, frecuencia: v, dia: 1 } }); return true;
    case 'dia': poner({ recurrencia: { ...f.recurrencia, dia: numero(v) } }); return false;
    case 'quien': {
      // en todos los pasos, menos el Pedido y los de alguien que se elige en el caso (docs/caru.md)
      const { version, ...nuevo } = cambiarResponsables(f, deClave(v));
      actual.flujo = nuevo;
      return true;
    }
    case 'soloAdmin':
      poner({ soloAdmin: v, pasos: v ? f.pasos.map((p) => ({ ...p, responsable: ADMIN })) : f.pasos });
      return true;
    case 'titulo': case 'pregunta': enPaso(paso, (p) => ({ ...p, [set]: v })); return false;
    case 'tipo': enPaso(paso, (p) => conClaves({ pasos: [cambiarTipo(p, v)] }).pasos[0]); return true;
    case 'responsable': enPaso(paso, (p) => ({ ...p, responsable: deClave(v) })); return true;
    case 'dias': enPaso(paso, (p) => ({ ...p, plazo: { desde: 'pasoAnterior', ...p.plazo, dias: numero(v) } })); return false;
    case 'desde': enPaso(paso, (p) => ({ ...p, plazo: { dias: 0, ...p.plazo, desde: v } })); return false;
    case 'enlace': enPaso(paso, (p) => { const { enlace, ...resto } = p; return v ? { ...resto, enlace: enlace?.modulo === v ? enlace : { modulo: v } } : resto; }); return false;
    case 'items': enPaso(paso, (p) => ({ ...p, items: v.split('\n') })); return false;
    case 'opcional': enPaso(paso, (p) => ({ ...p, opcional: v })); return false;
    case 'reintentos':
      enPaso(paso, (p) => {
        const { reintentos, no, ...resto } = p;
        return v ? { ...resto, reintentos: { max: 3, cadaDias: 3, alAgotar: destinoNuevo('terminar', f, p.id) } } : { ...resto, no: destinoNuevo('terminar', f, p.id) };
      });
      return true;
    case 'max': enPaso(paso, (p) => ({ ...p, reintentos: { ...p.reintentos, max: numero(v) } })); return false;
    case 'cada': enPaso(paso, (p) => ({ ...p, reintentos: { ...p.reintentos, cadaDias: numero(v) } })); return false;
    case 'campo-etiqueta': enCampo({ etiqueta: v }); return false;
    case 'campo-tipo': enCampo({ tipo: v }); return false;
    case 'campo-obligatorio': enCampo({ obligatorio: v }); return false;
    case 'opcion': enPaso(paso, (p) => ({ ...p, opciones: p.opciones.map((o) => ('op' + o._k === cual ? { ...o, valor: v } : o)) })); return false;
    case 'destino-accion': enPaso(paso, (p) => conDestino(p, cual, () => destinoNuevo(v, f, paso))); return true;
    case 'destino-paso': enPaso(paso, (p) => conDestino(p, cual, (d) => ({ ...d, paso: v }))); return false;
    case 'destino-dias': enPaso(paso, (p) => conDestino(p, cual, (d) => ({ ...d, dias: numero(v) }))); return false;
    case 'destino-resultado': enPaso(paso, (p) => conDestino(p, cual, (d) => ({ ...d, resultado: v }))); return false;
    case 'destino-lead': enPaso(paso, (p) => conDestino(p, cual, (d) => { const { lead, ...resto } = d; return v ? { ...resto, lead: v } : resto; })); return false;
    default: return false;
  }
}

export function montarEditor() {
  const el = document.getElementById('carEditor');
  if (!el) return;
  // los selectores y las casillas cambian qué se muestra; lo que se escribe solo se anota en el borrador
  el.oninput = (e) => { const t = e.target; if (t.dataset.set && t.tagName !== 'SELECT' && t.type !== 'checkbox') aplicar(t); };
  el.onchange = (e) => { const t = e.target; if (t.dataset.set && (t.tagName === 'SELECT' || t.type === 'checkbox') && aplicar(t)) repintar(); };
}

// ---------- botones ----------
const cambiar = (hacer) => ({ ds }) => { if (!actual) return; hacer(ds); repintar(); };
const volver = () => volverA(FLUJOS);

function cancelar() {
  const b = actual;
  if (!b) return volver();
  const salir = () => { borradores.delete(b.id); volver(); };
  if (cambiado(b)) confirmar('¿Descartar los cambios? Lo que escribiste en este flujo se pierde.', salir);
  else salir();
}

function guardar(alGuardar) {
  const b = actual;
  if (!b || b.guardando) return;
  const { errores, avisos } = validarFlujo(b.flujo, { usuarios: datos().equipo });
  b.errores = errores;
  repintar();
  if (errores.length) { aviso('Hay cosas para corregir antes de guardar'); return; }
  const flujo = prepararFlujo(b.flujo);
  confirmar(`¿Guardar el flujo "${flujo.nombre}"? Los casos ya arrancados no cambian.${avisos.length ? ' Ojo: ' + avisos.join('. ') + '.' : ''}`, async () => {
    b.guardando = true;
    try {
      await guardarFlujo(b.id === 'nuevo' ? null : b.id, flujo, b.version);
      borradores.delete(b.id);
      aviso('Flujo guardado');
      volver();
      alGuardar();
    } catch (e) {
      console.error(e);
      aviso(e.code ? 'No se pudo guardar. Revisá la conexión y probá de nuevo.' : e.message);
      b.guardando = false;
      repintar();
    }
  });
}

export const accionesDelEditor = (alGuardar) => ({
  'car-aumentos-25': ({ d }) => {
    const flujo = d.caruFlujos.find((f) => actualizarAumentos(f));
    if (!flujo) return;
    confirmar('¿Actualizar "Aumentos del mes" para que arranque el día 25, con los pasos del mes siguiente? Se conserva quién se ocupa; las tareas ya creadas no cambian.',
      () => intentar(() => guardarFlujo('aumentos', actualizarAumentos(flujo), flujo.version || 1), 'Flujo actualizado al día 25'));
  },
  'fe-abrir': cambiar(({ paso }) => { actual.abierto = actual.abierto === paso ? null : paso; }),
  'fe-subir': cambiar(({ paso }) => { actual.flujo = moverPaso(actual.flujo, paso, -1); }),
  'fe-bajar': cambiar(({ paso }) => { actual.flujo = moverPaso(actual.flujo, paso, 1); }),
  'fe-quitar': ({ ds }) => {
    const p = actual?.flujo.pasos.find((x) => x.id === ds.paso);
    if (p) confirmar(`¿Quitar el paso "${p.titulo || 'sin título'}"?`, () => { actual.flujo = quitarPaso(actual.flujo, p.id); repintar(); });
  },
  'fe-paso': cambiar(() => {
    const p = nuevoPaso(actual.flujo);
    actual.flujo = { ...actual.flujo, pasos: [...actual.flujo.pasos, p] };
    actual.abierto = p.id;
  }),
  'fe-campo': cambiar(({ paso }) => enPaso(paso, (p) => {
    let n = p.campos.length + 1;
    while (p.campos.some((c) => c.id === 'c' + n)) n += 1;
    return { ...p, campos: [...p.campos, { id: 'c' + n, etiqueta: '', tipo: 'texto', obligatorio: false }] };
  })),
  'fe-quitar-campo': cambiar(({ paso, campo }) => enPaso(paso, (p) => ({ ...p, campos: p.campos.filter((c) => c.id !== campo) }))),
  'fe-opcion': cambiar(({ paso }) => enPaso(paso, (p) => ({ ...p, opciones: [...p.opciones, { valor: '', destino: { accion: 'terminar', resultado: 'Hecho' }, _k: ++clave }] }))),
  'fe-quitar-opcion': cambiar(({ paso, d }) => enPaso(paso, (p) => ({ ...p, opciones: p.opciones.filter((o) => 'op' + o._k !== d) }))),
  'fe-cancelar': cancelar,
  'fe-guardar': ({ perfil }) => guardar(() => alGuardar(perfil)),
});
