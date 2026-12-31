// Aumentos: índices del mes, contratos por vencimiento, actualizar (con historial y deshacer),
// aviso por WhatsApp (uno o a todos, con registro) y nota impresa para el inquilino.
import { esc, fdate, money } from '../../domain/formato.js';
import {
  aumentosDelMesQueViene, compararNumero, compararTexto, contratosActivos, datosAumento, DIA_APLICAR_PROXIMO, deshacerUltimoAumento, mesDelContrato, nombreCompleto,
  puedeAplicarProximo, textoMesContrato, ultimoAumento,
} from '../../domain/consultas.js';
import { computeNuevo, conPorcentaje, estadoIndices, etiquetaAumento, faltaIndice, indiceValido, motivoManual, pendienteActualizacion, sinAumento } from '../../domain/negocio.js';
import { diaArgentina, nombreMesArgentina } from '../../domain/hoy.js';
import { aumentosParaAvisar, idAviso, mensajeAumento } from '../../domain/avisos-aumento.js';
import { esAdmin } from '../../domain/permisos.js';
import { actualizar, actualizarLote, borrar, guardarIndices, quitarAvisoViejo, registrarAvisoAumento } from '../../services/datos.js';
import { dejarTicket } from '../../services/tickets.js';
import { abrirModal, aviso, confirmar, docFoot, docHead, hoyIso, imprimir, intentar, abrirWhatsApp, ordenElegido, perfilEnUso, selectorOrden } from '../base.js';
import { linkContrato, linkPersona, linkPropiedad } from '../enlaces.js';
import { icon } from '../icons.js';
import { alquilerHtml, metodoLabel } from './contratos.js';
import { CARGANDO, encabezado, noSeLeyo, vacia } from '../piezas.js';

const diasHasta = (iso) => Math.round((new Date(iso + 'T00:00:00') - new Date(hoyIso() + 'T00:00:00')) / 86400000);

// El índice que se carga es trimestral: a un contrato por ICL/IPC de otro plazo no se le sugiere monto. Fijo sí: su % es del contrato.
const sinSugerencia = (c) => c.tipoAumento === 'Personalizado' || (c.tipoAumento !== 'Fijo' && Number(c.frecuencia || 3) !== 3);

const diaMes = (iso) => fdate(iso).replace(/\/\d{4}$/, '');

const nombreDe = (d, uid) => (d.equipo || []).find((u) => u.uid === uid)?.nombre || (perfilEnUso()?.uid === uid ? perfilEnUso()?.nombre : '');

// Debajo de "Índices del mes": cuándo se cargaron y, si son de un mes anterior, el aviso.
function cuandoSeCargaron(d, hoy) {
  const { fecha, viejos, sinFecha } = estadoIndices(d.indices, hoy);
  const banner = (texto) => `<div class="note-banner mb-12" id="avisoIndices">${icon('alert')}<div>${texto}</div></div>`;
  if (sinFecha) return banner('No se sabe cuándo se cargaron estos índices. Revisá que sean los de este mes antes de actualizar.');
  if (!fecha) return '';
  if (viejos) {
    const mes = nombreMesArgentina(d.indices.actualizadoEn);
    return banner(`Estos índices se cargaron el ${diaMes(fecha)}. Si son de ${mes}, cargá los de ${nombreMesArgentina(new Date(`${hoy}T12:00:00Z`))} antes de actualizar.`);
  }
  // sin lecturas nuevas: el equipo (si ya se leyó) o quien está usando la app
  const nombre = nombreDe(d, d.indices.actualizadoPor);
  return `<div class="cell-sub mb-8" id="indicesCargados">Cargados el ${fdate(fecha)}${nombre ? ` por ${esc(nombre)}` : ''}</div>`;
}

// Texto extra de las confirmaciones: solo si algún contrato se calcula con los índices y estos no son de este mes.
function ojoIndices(d, contratos) {
  const { fecha, viejos, sinFecha } = estadoIndices(d.indices, hoyIso());
  if (!viejos || !contratos.some((c) => ['ICL', 'IPC'].includes(c.tipoAumento) && !sinSugerencia(c))) return '';
  return sinFecha ? ' Ojo: no se sabe cuándo se cargaron los índices, ¿son los de este mes?' : ` Ojo: los índices son del ${diaMes(fecha)}, ¿son los de este mes?`;
}

// el % escrito en la fila de la lista manual; null si no está o no sirve
function porcentajeDe(c) {
  const texto = document.getElementById('pct_' + c.id)?.value.trim().replace(',', '.');
  if (!texto) return null;
  const n = Number(texto);
  return indiceValido(n) ? n : null;
}

const casilla = 'padding:6px 8px; border:1px solid var(--border-strong); border-radius:7px; background:var(--paper-50); color:var(--ink-900); text-align:right;';

// desde cuándo se puede aplicar lo del mes que viene
const desdeElDia = (hoy) => fdate(`${hoy.slice(0, 8)}${DIA_APLICAR_PROXIMO}`);
const pendientesDe = (d, hoy, proximo) => (proximo ? aumentosDelMesQueViene(d.contratos, hoy).porAplicar : contratosActivos(d.contratos).filter((c) => pendienteActualizacion(c, hoy)));

const cabecera = (sub) => encabezado('Aumentos', sub);

// Sin los índices leídos (o si falló su lectura) no se guarda, aplica ni imprime nada a ciegas.
function sinIndices(d) {
  if (d.errorIndices) { aviso('No se pudieron leer los índices. Revisá la conexión y volvé a entrar.'); return true; }
  if (!d.indicesListos) { aviso('Todavía se están leyendo los índices. Intentá de nuevo.'); return true; }
  return false;
}

// ---------- avisar a todos ----------
let porDesmarcar = null; // id del aviso que está pidiendo confirmación
let frenado = false;

// Un clic abre un solo WhatsApp: por un segundo no se atiende otro (el segundo clic de un doble clic caería en el siguiente).
function frenar(d) {
  if (frenado) return true;
  frenado = true;
  setTimeout(() => { frenado = false; pintarAvisos(d); }, 1000);
  return false;
}

// false (y lo dice) si todavía no se sabe a quién se avisó.
function avisosLeidos(d) {
  if (d.avisosAumento) return true;
  aviso(d.errorAvisos ? 'No se pudieron leer los avisos. Revisá la conexión y volvé a entrar.' : 'Cargando…');
  return false;
}

const textoAvisado = (d, a) => {
  const nombre = nombreDe(d, a.por);
  return `Avisado el ${diaMes(diaArgentina(a.en))}${nombre ? ` por ${esc(nombre)}` : ''}`;
};
// la misma cuenta que las reglas: el mismo día cualquiera, después el administrador
const puedeDesmarcar = (a) => esAdmin(perfilEnUso()) || diaArgentina(a.en) === hoyIso();
// un aviso viejo (otro monto) hay que reemplazarlo; si no se puede borrar, "al siguiente" lo saltea
const sePuedeAvisar = (d, x) => !x.aviso && (!x.viejo || puedeDesmarcar(x.viejo)) && !!d.personas.find((p) => p.id === x.contrato.tenantId)?.telefono;

// Abre WhatsApp y, si el aumento ya está aplicado, lo anota. WhatsApp va primero y en el mismo clic (si no, se bloquea).
function mandar(d, c, linea, anotar) {
  const t = d.personas.find((x) => x.id === c.tenantId) || {};
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || {};
  const moneda = c.moneda || 'ARS';
  abrirWhatsApp(t.telefono, mensajeAumento({ nombre: t.nombre, direccion: pr.direccion, nuevo: linea.nuevo, moneda, fecha: linea.fecha }));
  if (anotar && anotarAviso(d, c, linea, 'aumento-avisado-whatsapp')) return;
  dejarTicket('whatsapp-aumento', { contratos: [c.id], detalle: `Alquiler nuevo: ${money(linea.nuevo, moneda)} desde el ${fdate(linea.fecha)}` });
}

// Devuelve si lo anotó (con su ticket); el mismo importe ya avisado no se vuelve a anotar.
function anotarAviso(d, c, linea, accion) {
  const previo = d.avisosAumento.find((a) => a.id === idAviso(c.id, linea.fecha));
  if (previo?.nuevo === linea.nuevo) return false;
  // no se edita: el viejo se borra y se crea otro, en dos escrituras (en un lote las reglas lo ven como edición)
  Promise.all([previo && quitarAvisoViejo(previo.id), registrarAvisoAumento({ contractId: c.id, fecha: linea.fecha, nuevo: linea.nuevo, moneda: c.moneda || 'ARS' }, accion)])
    .catch((e) => { console.error(e); aviso('No se pudo marcar como avisado'); });
  return true;
}

function panelAvisos(d) {
  const lista = aumentosParaAvisar(d.contratos, d.avisosAumento, hoyIso());
  const faltan = lista.filter((x) => !x.aviso);
  const P = (id) => d.personas.find((x) => x.id === id);
  const filas = lista.map(({ contrato: c, linea, aviso: a, viejo }) => {
    const t = P(c.tenantId);
    const pr = d.propiedades.find((x) => x.id === c.propertyId) || { direccion: '—' };
    const estado = a ? `<span class="badge badge-ok">${textoAvisado(d, a)}</span>`
      : t?.telefono ? '<span class="badge badge-warn">Pendiente</span>'
        : `<span class="badge badge-warn">Sin teléfono</span>${t ? ` <a data-accion="ver-persona" data-id="${esc(t.id)}">Ver ficha</a>` : ''}`;
    const desmarcar = !a || !puedeDesmarcar(a) ? ''
      : porDesmarcar === a.id
        ? `<span class="cell-sub">¿Desmarcar?</span> <button class="btn btn-sm btn-danger" data-accion="desmarcar-aviso" data-id="${esc(a.id)}">Sí, desmarcar</button> <button class="btn btn-sm" data-accion="pedir-desmarcar" data-id="">No</button>`
        : `<button class="btn btn-sm btn-ghost" data-accion="pedir-desmarcar" data-id="${esc(a.id)}">Desmarcar</button>`;
    const yaSeAviso = a || (viejo && !puedeDesmarcar(viejo)) ? ''
      : `<button class="btn btn-sm" data-accion="ya-se-aviso" data-id="${esc(c.id)}" ${frenado ? 'disabled' : ''}>Ya se avisó</button>`;
    const antes = viejo ? `<span class="cell-sub">Se le dijo ${money(viejo.nuevo, c.moneda)}${puedeDesmarcar(viejo) ? '' : ' · lo desmarca el administrador'}</span>` : '';
    return `<div class="aviso-fila" data-contrato="${esc(c.id)}" style="border-top:1px solid var(--border); padding:10px 0;">
      <div class="cell-title">${esc(nombreCompleto(t))}</div>
      <div class="cell-sub">N° ${esc(c.numero || '—')} · ${esc(pr.direccion)}</div>
      <div class="tnum">${money(linea.nuevo, c.moneda)} · rige desde ${fdate(linea.fecha)}</div>
      <div class="mt-4 fila envuelve al-centro">${estado}${antes}${yaSeAviso}${desmarcar}</div>
    </div>`;
  }).join('');
  const haySiguiente = faltan.some((x) => sePuedeAvisar(d, x));
  return `<div class="section-title mb-6">Avisar aumentos por WhatsApp</div>
    <div id="avisosFaltan" class="mb-10">Faltan ${faltan.length} de ${lista.length}${faltan.length || !lista.length ? '' : ' · <b>Listo: se avisó a todos</b>'}</div>
    ${filas}
    <div class="mt-14 fila envuelve al-final">
      <button class="btn" data-cerrar>Cerrar</button>
      ${faltan.length ? `<button class="btn btn-primary" data-accion="avisar-siguiente" ${haySiguiente && !frenado ? '' : 'disabled'}>${icon('phone')}Avisar al siguiente</button>` : ''}
    </div>`;
}

function pintarAvisos(d) {
  const el = document.getElementById('avisosPanel');
  if (el && d.avisosAumento) el.innerHTML = panelAvisos(d);
}

function botonAvisarATodos(d) {
  const lista = aumentosParaAvisar(d.contratos, d.avisosAumento, hoyIso());
  const faltan = d.avisosAumento ? lista.filter((x) => !x.aviso).length : null;
  if (!lista.length || faltan === 0) return '';
  return `<button class="btn" data-accion="avisar-todos">${icon('phone')}Avisar a todos por WhatsApp${faltan ? ` (${faltan})` : ''}</button>`;
}

export function vista({ d, params }) {
  if (d.errorIndices) return `${cabecera()}${noSeLeyo('No se pudieron leer los índices')}`;
  if (!d.indicesListos) return `${cabecera()}${CARGANDO}`;
  const manuales = params.get('filtro') === 'manuales';
  const proximo = params.get('filtro') === 'proximo';
  const ver = manuales ? 'manuales' : proximo ? 'proximo' : params.get('ver') || 'proximos';
  const hoy = hoyIso();
  const delProximo = aumentosDelMesQueViene(d.contratos, hoy);
  const bloqueado = proximo && !puedeAplicarProximo(hoy);
  const conProximo = proximo ? ' data-proximo="1"' : '';
  // en la lista manual y en la del mes que viene, los que no se calculan solos tienen el % a escribir
  const conPct = manuales || proximo;
  const P = (id) => d.personas.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || { direccion: '—' };
  const ORDENES = [['aumento', 'Próximo aumento'], ['numero', 'N° de carpeta'], ['direccion', 'Dirección'], ['inquilino', 'Inquilino']];
  const orden = ordenElegido('aumentos', params, ORDENES, 'aumento');
  const claves = {
    aumento: (a, b) => String(a.proxAct || '').localeCompare(String(b.proxAct || '')),
    numero: (a, b) => compararNumero(a.numero, b.numero),
    direccion: (a, b) => compararTexto(PR(a.propertyId).direccion, PR(b.propertyId).direccion),
    inquilino: (a, b) => compararTexto(nombreCompleto(P(a.tenantId)), nombreCompleto(P(b.tenantId))),
  };
  let lista = contratosActivos(d.contratos).filter((c) => !sinAumento(c)).sort((a, b) => claves[orden](a, b) || compararNumero(a.numero, b.numero));
  if (ver === 'proximos') lista = lista.filter((c) => diasHasta(c.proxAct) <= 45);
  const pendientes = contratosActivos(d.contratos).filter((c) => pendienteActualizacion(c, hoy));
  const aMano = pendientes.filter((c) => motivoManual(c, d.indices));
  if (manuales) lista = lista.filter((c) => aMano.includes(c));
  if (proximo) lista = lista.filter((c) => delProximo.porAplicar.includes(c));
  const enVista = proximo ? delProximo.porAplicar : pendientes;
  const contrato = (c) => `<td><div class="cell-title">${linkPropiedad(d, c.propertyId)}</div><div class="cell-sub">${linkContrato(d, c, `N° ${c.numero || '—'}`)} · ${linkPersona(d, c.tenantId)}${textoMesContrato(mesDelContrato(c, hoy.slice(0, 7))) ? ' · ' + textoMesContrato(mesDelContrato(c, hoy.slice(0, 7))) : ''}</div></td>`;
  const filas = lista.map((c) => {
    const dias = diasHasta(c.proxAct);
    const sinIndice = faltaIndice(c, d.indices);
    const vacio = sinIndice || sinSugerencia(c);
    const sugerido = vacio ? '' : computeNuevo(c, d.indices);
    const falta = sinIndice ? 'Falta ' + c.tipoAumento : vacio ? 'A mano' : '';
    const motivo = conPct ? motivoManual(c, d.indices) : '';
    const aPct = manuales || !!motivo;
    const estado = dias <= 0 ? `<span class="badge badge-warn">${icon('alert')}Pendiente</span>` : dias <= 14 ? `<span class="badge badge-info">En ${dias} día${dias > 1 ? 's' : ''}</span>` : '';
    return `<tr>
      ${contrato(c)}
      <td>${esc(metodoLabel(c))}<div class="cell-sub">${motivo ? esc(motivo) : `cada ${c.frecuencia} meses`}${c.revisarAumento ? ' · <span class="badge badge-info">Revisar</span>' : ''}</div>${manuales ? `<div class="cell-sub">Rige desde ${fdate(c.proxAct)}</div>` : ''}</td>
      <td class="num tnum">${alquilerHtml(c, hoy)}</td>
      ${conPct ? `<td class="num">${aPct ? `<input type="number" step="0.01" id="pct_${esc(c.id)}" data-pct="${esc(c.id)}" value="${c.tipoAumento === 'Fijo' ? esc(c.pctFijo ?? '') : ''}" aria-label="Porcentaje de aumento" style="width:58px; ${casilla}"> %` : ''}</td>` : ''}
      <td class="num">${c.moneda === 'USD' ? '<span class="cell-sub">US$</span> ' : ''}<input type="number" step="${c.moneda === 'USD' ? 10 : 1000}" id="nuevo_${esc(c.id)}" value="${sugerido}" placeholder="${falta}" style="width:${manuales ? 96 : 118}px; ${casilla}"></td>
      ${manuales ? '' : `<td class="tnum">${fdate(c.proxAct)} ${estado}</td>`}
      <td class="row-actions">
        <button class="btn btn-sm" data-accion="whatsapp-aumento" data-id="${esc(c.id)}" title="Avisar por WhatsApp" aria-label="Avisar por WhatsApp">${icon('phone')}${manuales ? '' : 'WhatsApp'}</button>
        <button class="btn btn-sm" data-accion="nota-aumento" data-id="${esc(c.id)}" title="Imprimir nota para el inquilino" aria-label="Imprimir nota para el inquilino">${icon('printer')}${manuales ? '' : 'Nota'}</button>
        <button class="btn btn-sm btn-primary" data-accion="aplicar-aumento" data-id="${esc(c.id)}"${conProximo}${bloqueado ? ` disabled title="Se puede aplicar desde el ${desdeElDia(hoy)}"` : ''}>Actualizar</button>
      </td>
    </tr>`;
  }).join('');
  // los que ya se cargaron: siguen a la vista para avisar al inquilino o deshacer
  const aplicadas = !proximo ? '' : delProximo.aplicados.slice().sort((a, b) => claves[orden](a.contrato, b.contrato) || compararNumero(a.contrato.numero, b.contrato.numero))
    .map(({ contrato: c, linea }) => {
      const a = (d.avisosAumento || []).find((x) => x.id === idAviso(c.id, linea.fecha) && x.nuevo === linea.nuevo);
      return `<tr>
      ${contrato(c)}
      <td>${esc(linea.indice)}<div class="cell-sub"><span class="badge badge-ok">Aplicado</span></div>${a ? `<div class="cell-sub">${textoAvisado(d, a)}</div>` : ''}</td>
      <td class="num tnum">${money(linea.anterior, c.moneda)}</td><td></td>
      <td class="num tnum"><b>${money(linea.nuevo, c.moneda)}</b></td>
      <td class="tnum">${fdate(linea.fecha)}</td>
      <td class="row-actions">
        <button class="btn btn-sm" data-accion="whatsapp-aumento" data-id="${esc(c.id)}" data-aplicado="1">${icon('phone')}WhatsApp</button>
        <button class="btn btn-sm" data-accion="nota-aumento" data-id="${esc(c.id)}" data-aplicado="1">${icon('printer')}Nota</button>
        <button class="btn btn-sm btn-ghost btn-danger" data-accion="deshacer-proximo" data-id="${esc(c.id)}">Deshacer</button>
      </td>
    </tr>`;
    }).join('');
  const pills = [['proximos', 'ver=proximos', 'Pendientes y próximos 45 días'], ['proximo', 'filtro=proximo', `Próximo mes (${delProximo.porAplicar.length})`], ['todos', 'ver=todos', 'Todos los contratos'], ['manuales', 'filtro=manuales', `Requieren actualización manual (${aMano.length})`]]
    .map(([k, qs, l]) => `<button class="pill ${ver === k ? 'active' : ''}" data-nav="/aumentos?${qs}">${l}</button>`).join('');
  return `
    ${cabecera(`${pendientes.length} contrato(s) con la actualización vencida`)}
    <div class="card card-pad mb-16">
      <div class="section-title mb-6">Índices del mes</div>
      ${cuandoSeCargaron(d, hoy)}
      <div class="page-sub mb-12">Cargá el % del ICL y del IPC del período que corresponde. El "alquiler nuevo" se calcula solo (redondeado a $1.000; en dólares, a US$ 10) y siempre se puede corregir a mano antes de actualizar. Solo se calculan solos los contratos que aumentan cada 3 meses; los demás están en "Requieren actualización manual".</div>
      <div style="display:flex; gap:16px; flex-wrap:wrap; align-items:flex-end;">
        <div class="field"><label for="idxIcl">ICL (%)</label><input type="number" step="0.01" id="idxIcl" value="${d.indices.ICL ?? 0}"></div>
        <div class="field"><label for="idxIpc">IPC (%)</label><input type="number" step="0.01" id="idxIpc" value="${d.indices.IPC ?? 0}"></div>
        <button class="btn btn-primary" data-accion="guardar-indices">Guardar índices</button>
        <button class="btn" data-accion="actualizar-pendientes"${conProximo} ${enVista.length && !bloqueado ? '' : 'disabled'}>${icon('bolt')}${proximo ? 'Actualizar todos los del mes que viene' : 'Actualizar todos los pendientes'}</button>
        <button class="btn" data-accion="notas-pendientes"${conProximo} ${enVista.length ? '' : 'disabled'}>${icon('printer')}${proximo ? 'Notas del mes que viene' : 'Notas de los pendientes'}</button>
        ${botonAvisarATodos(d)}
      </div>
      ${proximo ? `<div class="note-banner mt-12">${icon('alert')}<div>${bloqueado ? `Se pueden aplicar desde el ${desdeElDia(hoy)}. ` : ''}Antes de aplicar, revisá que el ICL y el IPC cargados sean los que corresponden. Lo que se cobra este mes no cambia.</div></div>` : ''}
    </div>
    <div class="mb-12 fila aire envuelve al-centro"><div class="pill-row">${pills}</div>${selectorOrden(ORDENES, orden)}</div>
    <div class="table-wrap">${filas || aplicadas
      ? `<table><thead><tr><th>Contrato</th><th>${conPct ? 'Índice y motivo' : 'Índice'}</th><th class="num">Alquiler actual</th>${conPct ? '<th class="num">Aumento</th>' : ''}<th class="num">Alquiler nuevo</th>${manuales ? '' : '<th>Rige desde</th>'}<th></th></tr></thead><tbody>${filas}${aplicadas}</tbody></table>`
      : vacia('check', manuales ? 'No hay contratos que requieran actualización manual' : proximo ? 'No hay aumentos que rijan el mes que viene' : 'No hay actualizaciones en los próximos 45 días', 'Aparecen solos cuando se acerca la fecha del próximo aumento de cada contrato.')}</div>`;
}

// En la lista manual, el alquiler nuevo sale del % que se escribe.
export function montar({ d }) {
  pintarAvisos(d);
  document.querySelectorAll('#view [data-pct]').forEach((el) => {
    el.oninput = () => {
      const c = d.contratos.find((x) => x.id === el.dataset.pct);
      const pct = porcentajeDe(c);
      document.getElementById('nuevo_' + c.id).value = pct === null ? '' : conPorcentaje(c, pct);
    };
  });
}

// Lo que está escrito en la fila (sugerido o corregido a mano). 0 = vacío.
const valorNuevo = (c) => {
  const el = document.getElementById('nuevo_' + c.id);
  return Math.round(el ? parseFloat(el.value) || 0 : 0);
};
// después de actualizar, el monto escrito a mano no tiene que quedar pegado en la fila
const olvidarEdicion = (c) => ['nuevo_', 'pct_'].forEach((campo) => { const el = document.getElementById(campo + c.id); if (el) el.defaultValue = el.value; });

// Nota impresa: `h` = {fecha, anterior, nuevo, indice}
export function notaAumentoHtml(d, c, h) {
  const P = (id) => d.personas.find((x) => x.id === id) || {};
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || {};
  const inquilinos = [P(c.tenantId), c.tenantId2 ? P(c.tenantId2) : null].filter(Boolean).map(nombreCompleto).join(' y ');
  return docHead('Notificación de actualización de alquiler', `Contrato N° ${esc(c.numero || '—')}`) + `
    <p style="text-align:right;">Paso del Rey, ${fdate(hoyIso())}</p>
    <p>Sr./Sra. <b>${esc(inquilinos)}</b><br>Inmueble: ${esc(pr.direccion)}, ${esc(pr.localidad)}</p>
    <p>Por medio de la presente le notificamos que, conforme a lo pactado en el contrato de locación N° ${esc(c.numero || '—')},
    el alquiler del inmueble se actualiza a partir del <b>${fdate(h.fecha)}</b> (${esc(h.indice)}).</p>
    <table style="margin:14px 0;"><thead><tr><th>Alquiler anterior</th><th>Nuevo alquiler</th><th>Rige desde</th></tr></thead>
      <tbody><tr><td class="num">${money(h.anterior, c.moneda)}</td><td class="num"><b>${money(h.nuevo, c.moneda)}</b></td><td>${fdate(h.fecha)}</td></tr></tbody></table>
    <p>Quedamos a disposición por cualquier consulta. Saludos cordiales.</p>
    <div class="doc-sign"><div>Caruso Propiedades</div><div>Recibí copia — firma y aclaración del inquilino</div></div>
    ${docFoot()}`;
}
export const imprimirNotaAumento = (d, c, h) => imprimir([notaAumentoHtml(d, c, h)]);

function aplicar(d, c, nuevo, pct) {
  const prev = { alquilerActual: c.alquilerActual, proxAct: c.proxAct, historial: c.historial || [], revisarAumento: !!c.revisarAumento };
  const cambios = { ...datosAumento(c, nuevo, etiquetaAumento(c, d.indices, nuevo, pct), hoyIso()), revisarAumento: false };
  return { prev, cambios };
}

export const acciones = {
  'guardar-indices': ({ d }) => {
    if (sinIndices(d)) return;
    const icl = parseFloat(document.getElementById('idxIcl').value) || 0;
    const ipc = parseFloat(document.getElementById('idxIpc').value) || 0;
    if (!indiceValido(icl) || !indiceValido(ipc)) { aviso('Revisá los índices: tienen que ser un porcentaje entre -100 y 1000'); return; }
    intentar(() => guardarIndices(icl, ipc), 'Índices guardados');
  },
  'aplicar-aumento': ({ d, ds }) => {
    if (sinIndices(d)) return;
    const c = d.contratos.find((x) => x.id === ds.id);
    if (ds.proximo && !puedeAplicarProximo(hoyIso())) { aviso(`Se puede aplicar desde el ${desdeElDia(hoyIso())}`); return; }
    const nuevo = valorNuevo(c);
    if (nuevo <= 0) {
      aviso(faltaIndice(c, d.indices) ? `Falta cargar el ${c.tipoAumento} del mes (arriba, en "Índices del mes") o escribir el alquiler nuevo a mano.` : 'Escribí el alquiler nuevo');
      return;
    }
    const pct = porcentajeDe(c); // se lee antes de abrir la confirmación: la pantalla puede redibujarse
    const igual = nuevo <= c.alquilerActual
      ? ` Ojo: el alquiler nuevo no es mayor al actual.` : '';
    confirmar(`¿Actualizar el contrato N° ${c.numero || ''} de ${money(c.alquilerActual, c.moneda)} a ${money(nuevo, c.moneda)} desde el ${fdate(c.proxAct)}?${igual}${ojoIndices(d, [c])}`, () => {
      if (sinIndices(d)) return;
      const { prev, cambios } = aplicar(d, c, nuevo, pct);
      olvidarEdicion(c);
      intentar(() => actualizar('contratos', c.id, cambios, 'aumento'), `N° ${c.numero || ''}: nuevo alquiler ${money(nuevo, c.moneda)} desde ${fdate(c.proxAct)}`,
        () => intentar(() => actualizar('contratos', c.id, prev, 'aumento-deshacer'), 'Aumento deshecho'));
    });
  },
  'actualizar-pendientes': ({ d, ds }) => {
    if (sinIndices(d)) return;
    if (ds.proximo && !puedeAplicarProximo(hoyIso())) { aviso(`Se pueden aplicar desde el ${desdeElDia(hoyIso())}`); return; }
    const pend = pendientesDe(d, hoyIso(), !!ds.proximo);
    const due = pend.filter((c) => !motivoManual(c, d.indices));
    const quedan = pend.length - due.length;
    const aMano = quedan ? `${quedan} ${quedan === 1 ? 'requiere' : 'requieren'} actualización manual y no se ${quedan === 1 ? 'toca' : 'tocan'}. ` : '';
    const sinIndice = [...new Set(pend.filter((c) => c.tipoAumento !== 'Personalizado' && Number(c.frecuencia || 3) === 3 && faltaIndice(c, d.indices)).map((c) => c.tipoAumento))];
    if (!due.length) {
      aviso(sinIndice.length ? `Falta cargar el ${sinIndice.join(' y el ')} del mes.` : quedan ? `No hay pendientes que se calculen solos: ${quedan} en "Requieren actualización manual".` : 'No hay actualizaciones pendientes');
      return;
    }
    const rige = ds.proximo ? `Rigen desde el ${[...new Set(due.map((c) => c.proxAct))].sort().map(fdate).join(' y el ')}. ` : '';
    confirmar(`¿Actualizar ${due.length} contrato(s) ${ds.proximo ? 'del mes que viene' : 'pendiente(s)'} con los índices cargados? ${rige}${aMano}Se puede deshacer desde la ficha de cada contrato.${ojoIndices(d, due)}`, () => {
      if (sinIndices(d)) return;
      const lotes = due.map((c) => ({ c, ...aplicar(d, c, computeNuevo(c, d.indices)) }));
      intentar(
        async () => {
          await actualizarLote(lotes.map(({ c, cambios }) => ({ coleccion: 'contratos', id: c.id, cambios })), 'aumento');
          due.forEach(olvidarEdicion);
        },
        `${due.length} contrato(s) actualizado(s)`,
        () => intentar(
          () => actualizarLote(lotes.map(({ c, prev }) => ({ coleccion: 'contratos', id: c.id, cambios: prev })), 'aumento-deshacer'),
          'Actualización masiva deshecha',
        ),
      );
    });
  },
  'whatsapp-aumento': ({ d, ds }) => {
    if (!ds.aplicado && sinIndices(d)) return;
    const c = d.contratos.find((x) => x.id === ds.id);
    const linea = ds.aplicado ? ultimoAumento(c) : { nuevo: valorNuevo(c), fecha: c.proxAct };
    if (!linea) return;
    if (linea.nuevo <= 0) { aviso('Primero cargá el índice o escribí el alquiler nuevo'); return; }
    const t = d.personas.find((x) => x.id === c.tenantId);
    if (!t || !t.telefono) { aviso('El inquilino no tiene teléfono cargado'); return; }
    if ((ds.aplicado && !avisosLeidos(d)) || frenar(d)) return;
    mandar(d, c, linea, !!ds.aplicado);
  },
  'avisar-todos': ({ d }) => {
    if (!avisosLeidos(d)) return;
    porDesmarcar = null;
    abrirModal(`<div id="avisosPanel">${panelAvisos(d)}</div>`, true);
  },
  'avisar-siguiente': ({ d }) => {
    if (!avisosLeidos(d)) return;
    const sigue = aumentosParaAvisar(d.contratos, d.avisosAumento, hoyIso())
      .find((x) => sePuedeAvisar(d, x));
    if (!sigue || frenar(d)) return;
    porDesmarcar = null;
    mandar(d, sigue.contrato, sigue.linea, true);
    pintarAvisos(d);
  },
  // avisado a mano: lo anota sin abrir WhatsApp
  'ya-se-aviso': ({ d, ds }) => {
    if (!avisosLeidos(d)) return;
    const x = aumentosParaAvisar(d.contratos, d.avisosAumento, hoyIso()).find((y) => y.contrato.id === ds.id);
    if (!x || x.aviso || frenar(d)) return;
    porDesmarcar = null;
    anotarAviso(d, x.contrato, x.linea, 'aumento-avisado');
    pintarAvisos(d);
  },
  'pedir-desmarcar': ({ d, ds }) => {
    porDesmarcar = ds.id || null;
    pintarAvisos(d);
  },
  'desmarcar-aviso': ({ d, ds }) => {
    porDesmarcar = null;
    intentar(() => borrar('avisosAumento', ds.id), 'Aviso desmarcado');
    pintarAvisos(d);
  },
  'deshacer-proximo': ({ d, ds }) => {
    const c = d.contratos.find((x) => x.id === ds.id);
    const ultimo = ultimoAumento(c);
    if (!ultimo) return;
    confirmar(`¿Deshacer el aumento del ${fdate(ultimo.fecha)} (${money(ultimo.anterior, c.moneda)} → ${money(ultimo.nuevo, c.moneda)})? El contrato queda otra vez para actualizar desde esa fecha.`, (ticket) => {
      const prev = { alquilerActual: c.alquilerActual, proxAct: c.proxAct, historial: c.historial };
      intentar(() => actualizar('contratos', c.id, deshacerUltimoAumento(c), 'aumento-deshacer', ticket), 'Aumento deshecho', () => intentar(() => actualizar('contratos', c.id, prev, 'aumento-restaurar'), 'Aumento restaurado'));
    }, { conMotivo: true });
  },
  'nota-aumento': ({ d, ds }) => {
    if (sinIndices(d)) return;
    const c = d.contratos.find((x) => x.id === ds.id);
    if (ds.aplicado) { if (ultimoAumento(c)) imprimirNotaAumento(d, c, ultimoAumento(c)); return; }
    const nuevo = valorNuevo(c);
    if (nuevo <= 0) { aviso('Primero cargá el índice o escribí el alquiler nuevo'); return; }
    imprimirNotaAumento(d, c, { fecha: c.proxAct, anterior: c.alquilerActual, nuevo, indice: etiquetaAumento(c, d.indices, nuevo, porcentajeDe(c)) });
  },
  'notas-pendientes': ({ d, ds }) => {
    if (sinIndices(d)) return;
    const due = pendientesDe(d, hoyIso(), !!ds.proximo).filter((c) => valorNuevo(c) > 0);
    if (!due.length) { aviso('No hay notas para imprimir: falta cargar el índice o el alquiler nuevo'); return; }
    imprimir(due.map((c) => { const nuevo = valorNuevo(c); return notaAumentoHtml(d, c, { fecha: c.proxAct, anterior: c.alquilerActual, nuevo, indice: etiquetaAumento(c, d.indices, nuevo, porcentajeDe(c)) }); }));
  },
};
