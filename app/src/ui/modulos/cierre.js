// Cierre de un contrato: finalizar con la entrega de llaves, el seguimiento de los servicios del que se fue y la calculadora de boletas.
import {
  avisoDeudaAnterior, armarBoletaServicio, boletaParaAnterior, boletaRepetida, calcular, contratosDeBoleta, idBoletaServicio, mensajeNuevoInquilino, QUIENES, textoBoletaServicio,
} from '../../domain/calculadora.js';
import {
  armarEntrega, boletaServicioVigente, claveSeguido, CON_MEDIDOR, fijosDesocupada, finDeServicios, idDeuda, lecturaValida, mesDeBoleta, seguimientoAbierto, seguimientoDe, serviciosParaSeguir,
} from '../../domain/cierre.js';
import { boletasDuplicadas, esFinalizado } from '../../domain/boletas-finalizados.js';
import { deudas, nombreCompleto } from '../../domain/consultas.js';
import { esc, exacto, fdate, isoATexto, periodoLabel } from '../../domain/formato.js';
import { diaArgentina } from '../../domain/hoy.js';
import { mesDelGasto, mismoServicio, nombreServicio, serviciosDe, TIPOS_FIJOS } from '../../domain/servicios.js';
import {
  anularBoletaFinalizado, anularBoletaServicio, boletasDelServidor, cerrarSeguimiento, datos, entregaDeCarmencita, finalizarContrato, guardarBoletaServicio, guardarEntrega, deshacerFinalizar,
} from '../../services/datos.js';
import { abrirModal, abrirWhatsApp, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, intentar, numero, perfilEnUso } from '../base.js';
import { fecha, inputFecha, ponerFecha } from '../campos.js';
import { linkLeyendo, linkPersona, linkRuta } from '../enlaces.js';
import { icon } from '../icons.js';
import { gastoModal } from './gastos.js';

const contratoDe = (d, id) => d.contratos.find((c) => c.id === id);
const propiedadDe = (d, id) => d.propiedades.find((p) => p.id === id);
const inquilino = (d, c) => (c ? nombreCompleto(d.personas.find((p) => p.id === c.tenantId)) || 'sin nombre' : '');
const quien = (d, uid) => (d.equipo || []).find((u) => u.uid === uid)?.nombre || '—';
const cuando = (t) => (t ? isoATexto(diaArgentina(t)) : 'recién');
const datosSeguimiento = (d) => ({ boletasServicios: d.boletasServicios || [], boletas: d.boletasFinalizados || [] });
// lo que falta de un contrato; sin haber leído las boletas no se afirma nada
export const seguimientoListo = (d) => d.serviciosListos && d.boletasListas && !d.errorServicios && !d.errorBoletas;
export const seguimientoPendiente = (d) => (c) => (seguimientoListo(d) ? seguimientoAbierto(c, datosSeguimiento(d)) : []);

// ---------- finalizar / corregir la entrega ----------
const valorLectura = (n) => (n == null ? '' : String(n).replace('.', ','));

function camposEntrega(c, pr, fechaInicial) {
  return `<div class="form-grid" style="margin-bottom:12px;">
      <div class="field"><label for="enFecha">Entrega de llaves</label>${inputFecha('enFecha', fechaInicial)}<span class="cell-sub">El inquilino paga los servicios hasta ese día inclusive. No cambia lo que debe de alquiler.</span></div>
    </div>
    <div class="cell-sub" id="enCarmencita" role="status" style="margin-bottom:10px;" hidden></div>
    <div class="kv-label" style="margin-bottom:6px;">Servicios a seguir hasta que llegue la última boleta</div>
    <div id="enServicios" class="srv-tildes">${serviciosParaSeguir(pr, c).map((s) => `<label><input type="checkbox" value="${esc(s.clave)}" ${s.marcado ? 'checked' : ''} ${s.ya ? 'disabled' : ''}> ${esc(s.etiqueta)}</label>`).join('')}</div>
    <div class="kv-label" style="margin:12px 0 6px;">Lecturas de los medidores ese día (opcional)</div>
    <div class="form-grid-3" style="margin-bottom:14px;">${CON_MEDIDOR.map((t) => `<div class="field"><label for="enLectura${t}">${t}</label><input id="enLectura${t}" inputmode="decimal" size="6" value="${esc(valorLectura(c.entrega?.lecturas?.[t]))}"></div>`).join('')}</div>`;
}
function leerEntrega(box, c, pr) {
  const f = fecha('enFecha');
  if (!f) throw new Error('Escribí la fecha de entrega de llaves como dd/mm/aaaa');
  const marcados = new Set([...box.querySelectorAll('#enServicios input:checked')].map((x) => x.value));
  return armarEntrega({
    contrato: c, fecha: f, hoy: hoyIso(), servicios: serviciosParaSeguir(pr, c).filter((s) => marcados.has(s.clave)),
    lecturas: Object.fromEntries(CON_MEDIDOR.map((t) => [t, campo('enLectura' + t)])),
  });
}
// Lo cargado en Carmencita se completa solo, sin pisar lo que ya se escribió.
async function traerDeCarmencita(box, c, { conFecha }) {
  const nota = box.querySelector('#enCarmencita');
  const f = box.querySelector('#enFecha');
  const antes = f.value;
  let e;
  try { e = await entregaDeCarmencita(c.id); } catch (err) {
    console.error('No se pudo leer la entrega en Carmencita', err);
    nota.hidden = false;
    nota.textContent = 'No se pudo revisar si la entrega ya se cargó en Carmencita: escribí la fecha y las lecturas a mano.';
    return;
  }
  if (!nota.isConnected) return;
  const traido = [];
  if (conFecha && e.fecha && f.value === antes) { ponerFecha('enFecha', e.fecha); traido.push('la fecha'); }
  CON_MEDIDOR.forEach((t) => { const el = box.querySelector('#enLectura' + t); if (e.lecturas[t] && !el.value) { el.value = e.lecturas[t]; traido.push(`la lectura de ${t.toLowerCase()}`); } });
  if (traido.length) { nota.hidden = false; nota.textContent = `De Carmencita: ${traido.join(', ')}. Se puede corregir.`; }
}

function finalizarModal(d, c) {
  // sin los cobros y los cargos no se sabe si queda deuda: no se finaliza a ciegas
  if (!d.pagosListos || d.errorPagos || !d.cargosListos || d.errorCargos) { aviso('Todavía no se pudieron leer los cobros y los gastos: no se sabe si el contrato tiene deuda. Revisá la conexión e intentá de nuevo.'); return; }
  const hoy = hoyIso();
  const pr = propiedadDe(d, c.propertyId);
  // uno que todavía no empezó no tiene llaves ni servicios para entregar
  const sinEmpezar = !!c.inicio && c.inicio > hoy;
  const impagos = deudas([{ ...c, estado: 'Finalizado', finalizadoEl: hoy }], d.pagos, hoy, d.cargos)[0]?.items.length || 0;
  const deuda = !impagos ? '' : impagos === 1 ? ' Este contrato tiene 1 mes impago; va a seguir en Deudores.' : ` Este contrato tiene ${impagos} meses impagos; van a seguir en Deudores.`;
  const box = abrirModal(`<div class="section-title" style="margin-bottom:6px;">¿Finalizar el contrato N° ${esc(c.numero || '')}?</div>
    <div class="page-sub" style="margin-bottom:14px;">La propiedad queda disponible. El contrato y sus cobros quedan en el historial.${deuda}</div>
    ${sinEmpezar ? '' : camposEntrega(c, pr, hoy)}
    ${botonesModal('Finalizar contrato', 'confirmarBtn')}`, true);
  if (!sinEmpezar) traerDeCarmencita(box, c, { conFecha: true });
  const boton = box.querySelector('#confirmarBtn');
  boton.onclick = async () => {
    let entrega = null;
    try { if (!sinEmpezar) entrega = leerEntrega(box, c, pr); } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => finalizarContrato(c.id, { finalizadoEl: hoy, entrega }), 'Contrato finalizado', () => intentar(() => deshacerFinalizar(c.id), 'Contrato reactivado'))) cerrarModal();
    else boton.disabled = false;
  };
}

function entregaModal(d, c) {
  const pr = propiedadDe(d, c.propertyId);
  const box = abrirModal(`<div class="section-title" style="margin-bottom:12px;">Entrega de llaves del contrato N° ${esc(c.numero || '')}</div>
    ${camposEntrega(c, pr, c.entrega?.fecha || c.finalizadoEl || hoyIso())}
    ${botonesModal('Guardar entrega', 'enGuardar')}`, true);
  traerDeCarmencita(box, c, { conFecha: !c.entrega });
  const boton = box.querySelector('#enGuardar');
  boton.onclick = async () => {
    const ahora = contratoDe(datos(), c.id);
    if (!esFinalizado(ahora)) { aviso('Ese contrato ya no está finalizado'); return; }
    let entrega;
    try { entrega = leerEntrega(box, ahora, pr); } catch (e) { aviso(e.message); return; }
    const antes = ahora.entrega || null;
    boton.disabled = true;
    if (await intentar(() => guardarEntrega(c.id, entrega), 'Entrega de llaves guardada', () => intentar(() => guardarEntrega(c.id, antes), 'Se deshizo el cambio'))) cerrarModal();
    else boton.disabled = false;
  };
}

// ---------- seguimiento ----------
export function seguimientoHtml(c, lista) {
  return `<div class="boletas-lista">${lista.map((s) => {
    const de = `data-contrato="${esc(c.id)}" data-servicio="${esc(s.clave)}"`;
    return `<div class="srv-fila" data-seguido="${esc(s.clave)}"><div class="srv-que"><b>${esc(s.texto)}</b></div><div class="srv-botones">${s.cerrado
      ? (s.cerradoAMano ? `<button class="btn btn-sm btn-ghost" data-accion="reabrir-seguimiento" ${de}>Reabrir</button>` : '')
      : `<button class="btn btn-sm" data-accion="calcular-boleta" ${de}>Cargar boleta</button><button class="btn btn-sm btn-ghost" data-accion="cerrar-seguimiento" ${de}>Cerrar</button>`}</div></div>`;
  }).join('')}</div>`;
}

// En la ficha de un contrato finalizado
export function entregaFichaHtml(d, c) {
  if (!esFinalizado(c)) return '';
  const e = c.entrega;
  const lecturas = CON_MEDIDOR.filter((t) => e?.lecturas?.[t] != null).map((t) => `${t}: ${esc(valorLectura(e.lecturas[t]))}`).join(' · ');
  const seguidos = e ? seguimientoDe(c, datosSeguimiento(d)) : [];
  return `<div class="divider"></div><div id="fichaEntrega"><div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
      <div class="kv-label" style="margin:0;">Entrega de llaves y últimas boletas</div>
      <button class="btn btn-sm" data-accion="editar-entrega" data-id="${esc(c.id)}">${e ? 'Corregir entrega' : 'Cargar entrega de llaves'}</button></div>
    ${!e ? '<div class="page-sub">Sin fecha de entrega cargada.</div>' : `<div>Entregó las llaves el <b>${fdate(e.fecha)}</b>${lecturas ? ` · Medidores: ${lecturas}` : ''}</div>
      ${!seguidos.length ? '<div class="page-sub">Sin servicios en seguimiento.</div>' : seguimientoListo(d) ? seguimientoHtml(c, seguidos)
        : `<div class="page-sub">${d.errorServicios || d.errorBoletas ? 'No se pudieron leer las boletas: no se sabe qué falta. Revisá la conexión y volvé a entrar.' : 'Cargando…'}</div>`}`}</div>`;
}

function cerrarModalMotivo(c, s) {
  const box = abrirModal(`<div class="section-title" style="margin-bottom:6px;">Cerrar el seguimiento de ${esc(nombreServicio(s).toLowerCase())}</div>
    <div class="page-sub" style="margin-bottom:12px;">Deja de esperarse la boleta. Si hay una impaga, sigue como deuda.</div>
    <div class="field" style="margin-bottom:12px;"><label for="enMotivo">Motivo</label><input id="enMotivo" placeholder="Ej. Dio de baja el servicio"></div>
    ${botonesModal('Cerrar seguimiento', 'enCerrar')}`);
  const boton = box.querySelector('#enCerrar');
  boton.onclick = async () => {
    const motivo = campo('enMotivo').trim();
    if (!motivo) { aviso('Escribí el motivo'); return; }
    boton.disabled = true;
    if (await intentar(() => cerrarSeguimiento(c.id, claveSeguido(s), motivo), 'Seguimiento cerrado', () => intentar(() => cerrarSeguimiento(c.id, claveSeguido(s), null), 'Seguimiento reabierto'))) cerrarModal();
    else boton.disabled = false;
  };
}

// ---------- en la ficha de la propiedad ----------
const EN_FICHA = 12;
export function boletasServiciosHtml(d, pr) {
  const hoy = hoyIso();
  const libres = fijosDesocupada([pr], d.contratos).filter((x) => x.desde <= hoy && (!x.hasta || x.hasta >= hoy));
  const lista = (d.boletasServicios || []).filter((b) => b.propertyId === pr.id && boletaServicioVigente(b)).sort((a, b) => b.hasta.localeCompare(a.hasta));
  return `<div id="fichaBoletasServicios" style="margin-top:12px;">
    ${libres.length ? `<div class="note-banner info" style="margin-bottom:10px;">${icon('alert')}<div>Desocupada: ${esc(libres.map((x) => x.nombre).join(', '))} ${libres.length === 1 ? 'está' : 'están'} a cargo del propietario hasta que empiece un contrato nuevo. ${libres.length === 1 ? 'Aparece' : 'Aparecen'} en Servicios para pagar.</div></div>` : ''}
    <button class="btn btn-sm" data-accion="calcular-boleta" data-propiedad="${esc(pr.id)}">Calcular boleta</button>
    ${d.errorServicios ? '<div class="page-sub" style="margin-top:8px;">No se pudieron leer las boletas repartidas. Revisá la conexión y volvé a entrar.</div>' : ''}
    ${lista.length ? `<details class="boletas-hist" style="margin-top:10px;"><summary>Boletas calculadas (${lista.length})</summary>${lista.slice(0, EN_FICHA).map((b) => `<div class="srv-fila"><div class="srv-que"><b>${esc(textoBoletaServicio(b))}: ${exacto(b.total, 'ARS')}</b>
      <span>La paga: ${esc(QUIENES[b.quien])}${b.quien === 'propietario' ? '' : `, ${linkPersona(d, contratoDe(d, b.quien === 'nuevo' ? b.contratoNuevoId : b.contractId)?.tenantId)}`} · la cargó ${esc(quien(d, b.creadoPor))} el ${cuando(b.creadoEn)}</span></div>
      <div class="srv-botones">${b.quien === 'nuevo' ? `<button class="btn btn-sm" data-accion="whatsapp-boleta" data-id="${esc(b.id)}">${icon('phone')}Avisar</button><button class="btn btn-sm btn-ghost" data-accion="anular-boleta-servicio" data-id="${esc(b.id)}">Anular</button>`
        : `<span class="cell-sub">Se anula desde ${b.quien === 'propietario' ? linkLeyendo('gasto', b.gastoId, 'Gastos') : linkRuta(`/deudores?tab=finalizados&q=${encodeURIComponent(contratoDe(d, b.contractId)?.numero || '')}`, 'Deudores')}</span>`}</div></div>`).join('')}${lista.length > EN_FICHA ? `<div class="cell-sub">Se muestran las últimas ${EN_FICHA}.</div>` : ''}</details>` : ''}</div>`;
}

// ---------- calculadora ----------
const PARTES = [['0', 'Completa'], ['1', '1 de 2'], ['2', '2 de 2']];
const opcion = ([v, t], elegido) => `<option value="${esc(v)}" ${v === elegido ? 'selected' : ''}>${esc(t)}</option>`;

function calculadoraModal(d, pr, { contractId = null, clave = '' } = {}) {
  if (d.errorServicios) { aviso('No se pudieron leer las boletas ya cargadas. Revisá la conexión y volvé a entrar.'); return; }
  if (!d.serviciosListos) { aviso('Todavía se están leyendo las boletas ya cargadas. Intentá de nuevo.'); return; }
  const servicios = [...TIPOS_FIJOS.map((tipo) => ({ tipo })), ...serviciosDe(pr).filter((s) => s.tipo === 'Otro')];
  (contratoDe(d, contractId)?.entrega?.servicios || []).filter((s) => !servicios.some((x) => mismoServicio(x, s))).forEach((s) => servicios.push(s));
  const num = (id, label, nota = '') => `<div class="field"><label for="${id}">${label}</label><input type="number" id="${id}" min="0" step="0.01" style="text-align:right;">${nota}</div>`;
  // el contenedor propio: la ventana se reutiliza y sus eventos no tienen que seguir vivos en la siguiente
  const box = abrirModal(`<div id="calculadora"><div class="section-title" style="margin-bottom:4px;">Calcular boleta</div>
    <div class="page-sub" style="margin-bottom:14px;">${esc(pr.direccion || '')}. La boleta la paga entera uno solo: la cuenta es una guía para decidir quién.</div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field"><label for="cbServicio">Servicio</label><select id="cbServicio">${[['', 'Elegí el servicio'], ...servicios.map((s) => [claveSeguido(s), nombreServicio(s)])].map((o) => opcion(o, clave)).join('')}</select></div>
      <div class="field"><label for="cbParte">Parte</label><select id="cbParte">${PARTES.map((o) => opcion(o, '0')).join('')}</select></div>
      <div class="field"><label for="cbDesde">Desde</label>${inputFecha('cbDesde', '')}</div>
      <div class="field"><label for="cbHasta">Hasta</label>${inputFecha('cbHasta', '')}</div>
      <div class="field"><label for="cbVence">Vencimiento</label>${inputFecha('cbVence', '')}</div>
      ${num('cbTotal', 'Total de la boleta (sin puntos de miles)')}
      ${num('cbDeuda', 'Deuda anterior (si trae)')}
      <div class="field" id="cbIncluidaFila" hidden><label for="cbIncluida">La deuda anterior está</label><select id="cbIncluida">${[['si', 'Incluida en el total'], ['no', 'Aparte del total']].map((o) => opcion(o, 'si')).join('')}</select></div>
    </div>
    <details class="boletas-hist" id="cbMedidor" style="margin-bottom:12px;"><summary>Lecturas del medidor (opcional)</summary>
      <div class="form-grid-3" style="margin-top:10px;">
        <div class="field"><label for="cbLecDesde">Al empezar</label><input id="cbLecDesde" inputmode="decimal" size="6"></div>
        <div class="field"><label for="cbLecEntrega">El día de la entrega</label><input id="cbLecEntrega" inputmode="decimal" size="6"></div>
        <div class="field"><label for="cbLecHasta">Al terminar</label><input id="cbLecHasta" inputmode="decimal" size="6"></div>
      </div></details>
    <div id="cbResultado" aria-live="polite"></div>
    <div class="note-banner" id="cbAviso" role="alert" style="margin:12px 0;" hidden>${icon('alert')}<div></div></div>
    ${botonesModal('Cargar boleta', 'cbGuardar')}</div>`, true).querySelector('#calculadora');
  const boton = box.querySelector('#cbGuardar');
  const resultado = box.querySelector('#cbResultado');
  let elegido = null; // lo que eligió la persona; mientras no elija, la sugerencia
  let confirmada = false;
  const avisar = (t) => { const b = box.querySelector('#cbAviso'); b.hidden = !t; b.lastElementChild.textContent = t || ''; };

  // todo lo escrito y su cuenta; lanza Error si falta algo
  const leer = () => {
    const ahora = datos();
    const f = (id, que) => { const v = fecha(id); if (v === null) throw new Error(`Revisá ${que}: usá dd/mm/aaaa`); return v || ''; };
    const desde = f('cbDesde', '"Desde"');
    const hasta = f('cbHasta', '"Hasta"');
    const vencimiento = f('cbVence', 'el vencimiento');
    const servicio = servicios.find((s) => claveSeguido(s) === campo('cbServicio'));
    const { anterior, nuevo } = contratosDeBoleta(ahora.contratos, pr.id, hasta, contractId);
    const lec = (id) => lecturaValida(campo(id), 'La lectura del medidor') ?? undefined;
    const lecturas = { desde: lec('cbLecDesde'), entrega: lec('cbLecEntrega'), hasta: lec('cbLecHasta') };
    const plata = { total: numero('cbTotal'), deudaAnterior: numero('cbDeuda') || 0, incluida: campo('cbIncluida') === 'si' && numero('cbDeuda') > 0 };
    const cuenta = calcular({ desde, hasta, ...plata, entrega: finDeServicios(anterior), inicioNuevo: nuevo?.inicio, lecturas });
    const posibles = { anterior: !!anterior, propietario: !!pr.ownerId, nuevo: !!nuevo };
    const q = elegido && posibles[elegido] ? elegido : posibles[cuenta.sugerido] ? cuenta.sugerido : Object.keys(posibles).find((k) => posibles[k]);
    const armar = () => armarBoletaServicio({ propiedad: pr, servicio, desde, hasta, vencimiento, ...plata, parte: Number(campo('cbParte')) || 0, lecturas, lecturaEntrega: lecturas.entrega, quien: q, anterior, nuevo });
    return { ahora, anterior, nuevo, cuenta, posibles, q, armar, deuda: plata };
  };
  const refrescar = () => {
    confirmada = false;
    avisar('');
    boton.textContent = 'Cargar boleta';
    box.querySelector('#cbIncluidaFila').hidden = !(numero('cbDeuda') > 0);
    if (!campo('cbDesde') || !campo('cbHasta') || !(numero('cbTotal') > 0)) { resultado.innerHTML = '<div class="page-sub">Escribí desde, hasta y el total para ver la cuenta.</div>'; return; }
    let r;
    try { r = leer(); } catch (e) { resultado.innerHTML = `<div class="page-sub" style="color:var(--danger-600);">${esc(e.message)}</div>`; return; }
    const { cuenta, anterior, nuevo, posibles, q, ahora } = r;
    const detalle = {
      anterior: anterior ? `${inquilino(ahora, anterior)}, hasta el ${isoATexto(finDeServicios(anterior))}${anterior.entrega ? '' : ' (día en que se finalizó: no tiene cargada la entrega de llaves)'}` : 'No hay un contrato finalizado',
      propietario: pr.ownerId ? nombreCompleto(ahora.personas.find((p) => p.id === pr.ownerId)) : 'Sin propietario cargado',
      nuevo: nuevo ? `${inquilino(ahora, nuevo)}, desde el ${isoATexto(nuevo.inicio)}` : 'No hay un contrato nuevo en ese período',
    };
    resultado.innerHTML = `<div class="page-sub" id="cbPeriodo" style="margin-bottom:8px;">${cuenta.dias} días · ${exacto(cuenta.periodo, 'ARS')} del período${cuenta.deudaIncluida ? ` + ${exacto(cuenta.deudaIncluida, 'ARS')} de deuda anterior incluida` : r.deuda.deudaAnterior > 0 ? ` (la deuda anterior de ${exacto(r.deuda.deudaAnterior, 'ARS')} va aparte: no está en el total)` : ''}</div>
      <div role="radiogroup" aria-label="Quién paga la boleta">${cuenta.tramos.map((t, i) => `<label class="srv-fila cb-tramo" data-quien="${t.quien}"><input type="radio" name="cbQuien" value="${t.quien}" ${t.quien === q ? 'checked' : ''} ${posibles[t.quien] ? '' : 'disabled'}>
        <span class="srv-que"><b>${QUIENES[t.quien]}${t.quien === cuenta.sugerido ? ' <span class="badge badge-info">Sugerido</span>' : ''}</b><span>${esc(detalle[t.quien])}</span></span>
        <span class="tnum">${t.dias} ${t.dias === 1 ? 'día' : 'días'} · ${exacto(t.monto, 'ARS')}${cuenta.consumo ? `<br><span class="cell-sub">Por consumo: ${exacto(cuenta.consumo[i].monto, 'ARS')}</span>` : ''}</span></label>`).join('')}</div>
      ${q ? `<div class="page-sub" style="margin-top:8px;">${{ anterior: 'Queda como boleta impaga suya en Deudores, "Ya se fueron". No mueve la caja.', propietario: 'Se abre "Nuevo gasto" ya completado: al guardarlo sale de la cuenta y entra en su próxima liquidación.', nuevo: 'Queda anotado que la paga y se le puede avisar por WhatsApp. No suma deuda ni mueve la caja.' }[q]}</div>` : ''}
      ${q && q !== 'anterior' && cuenta.deudaIncluida ? `<div class="note-banner" id="cbDeudaAjena" style="margin-top:10px;">${icon('alert')}<div>${esc(avisoDeudaAnterior({ quien: q, incluida: true, deudaAnterior: cuenta.deudaIncluida }))}</div></div>` : ''}`;
  };
  // la lectura del día de la entrega, si se cargó al finalizar
  const ponerLectura = () => {
    const s = servicios.find((x) => claveSeguido(x) === campo('cbServicio'));
    const { anterior } = contratosDeBoleta(datos().contratos, pr.id, '', contractId);
    box.querySelector('#cbLecEntrega').value = valorLectura(s && anterior?.entrega?.lecturas?.[s.tipo]);
    box.querySelector('#cbMedidor').hidden = !s || !CON_MEDIDOR.includes(s.tipo);
  };
  box.querySelector('#cbServicio').addEventListener('change', ponerLectura);
  box.addEventListener('input', (e) => { if (e.target.name !== 'cbQuien') refrescar(); });
  box.addEventListener('change', (e) => { if (e.target.name === 'cbQuien') elegido = e.target.value; refrescar(); if (e.target.name === 'cbQuien') box.querySelector(`[name="cbQuien"][value="${elegido}"]`).focus(); });
  ponerLectura();
  refrescar();

  boton.onclick = async () => {
    const ahora = datos();
    let b;
    let r;
    try { r = leer(); b = r.armar(); } catch (e) { aviso(e.message); return; }
    const repetida = boletaRepetida(b, ahora.boletasServicios);
    if (repetida) { avisar(`Ya está cargada: ${textoBoletaServicio(repetida)}. Si estaba mal, anulá la anterior.`); return; }
    const deuda = b.quien === 'anterior' ? boletaParaAnterior(b) : null;
    if (!confirmada) {
      const partes = [];
      const aviso1 = avisoDeudaAnterior(b);
      if (aviso1) partes.push(aviso1);
      if (deuda) {
        let suyas = [];
        boton.disabled = true;
        const leyo = await intentar(async () => { suyas = await boletasDelServidor(b.contractId); });
        boton.disabled = false;
        if (!leyo) return;
        const sueltas = boletasDuplicadas(suyas, deuda).filter((x) => !x.id.startsWith('bs_') && (deuda.concepto !== 'Otro' || x.detalle.toLowerCase().includes(nombreServicio(b).toLowerCase())));
        if (sueltas.length) partes.push(`Ya tiene una deuda cargada de ${deuda.concepto} de ese período (${sueltas.map((x) => exacto(x.monto, x.moneda)).join(', ')}).`);
      }
      // ya se pagó de una cuenta: vale para los tres, o la misma boleta se cobraría dos veces
      const ya = ahora.gastosServicios.filter((g) => !g.anulado && !g.boletaServicioId && g.propertyId === b.propertyId && mismoServicio({ tipo: g.tipo, nombre: g.detalle }, b) && mesDelGasto(g) === mesDeBoleta(b));
      if (ya.length) partes.push(`Ya hay un gasto de ${nombreServicio(b)} de ${periodoLabel(mesDeBoleta(b)).toLowerCase()} (${ya.map((g) => exacto(g.monto, g.moneda)).join(', ')}): puede ser esta misma boleta.`);
      if (partes.length) { avisar(partes.join(' ')); confirmada = true; boton.textContent = 'Cargar igual'; return; }
    }
    const id = idBoletaServicio(b, ahora.boletasServicios);
    if (b.quien === 'propietario') {
      if (!ahora.caja?.fechaArranque) { aviso('Falta cargar la fecha de arranque de la caja en Configuración'); return; }
      gastoModal(ahora, perfilEnUso(), {
        propertyId: pr.id, tipo: b.tipo, detalle: b.tipo === 'Otro' ? b.nombre : '', monto: b.total, obs: `Boleta de ${textoBoletaServicio(b)}`, periodoServicio: mesDeBoleta(b), boleta: { id, data: b },
      });
      return;
    }
    boton.disabled = true;
    const ok = await intentar(() => guardarBoletaServicio(id, b, deuda), deuda ? 'Boleta cargada como deuda del inquilino que se fue' : 'Anotado: la paga el nuevo inquilino',
      () => intentar(() => (deuda ? anularBoletaFinalizado(idDeuda(id), 'Deshecha al cargarla') : anularBoletaServicio(id)), 'Boleta anulada'));
    if (!ok) { boton.disabled = false; return; }
    if (deuda) { cerrarModal(); return; }
    const listo = abrirModal(`<div class="section-title" style="margin-bottom:8px;">La paga el nuevo inquilino</div>
      <div class="page-sub" style="margin-bottom:14px;">${esc(textoBoletaServicio(b))}: <b>${exacto(b.total, 'ARS')}</b>. Quedó anotada en la ficha de la propiedad.</div>
      <div class="modal-actions" style="display:flex; gap:8px; justify-content:flex-end;"><button class="btn" id="cbListo">Cerrar</button><button class="btn btn-primary" id="cbWhatsApp">${icon('phone')}Avisar por WhatsApp</button></div>`);
    listo.querySelector('#cbListo').onclick = cerrarModal;
    listo.querySelector('#cbWhatsApp').onclick = () => { if (avisarNuevo(datos(), b)) cerrarModal(); };
  };
}

function avisarNuevo(d, b) {
  const p = d.personas.find((x) => x.id === contratoDe(d, b.contratoNuevoId)?.tenantId);
  if (!p?.telefono) { aviso('El inquilino no tiene teléfono cargado'); return false; }
  abrirWhatsApp(p.telefono, mensajeNuevoInquilino({ nombre: p.nombre || '', direccion: propiedadDe(d, b.propertyId)?.direccion || '', b }));
  return true;
}

const seguido = (d, ds) => {
  const c = contratoDe(d, ds.contrato);
  const s = (c?.entrega?.servicios || []).find((x) => claveSeguido(x) === ds.servicio);
  return s ? { c, s } : null;
};
export const acciones = {
  'finalizar-contrato': ({ d, ds }) => { const c = contratoDe(d, ds.id); if (c) finalizarModal(d, c); },
  'editar-entrega': ({ d, ds }) => { const c = contratoDe(d, ds.id); if (c) entregaModal(d, c); },
  'cerrar-seguimiento': ({ d, ds }) => { const x = seguido(d, ds); if (x) cerrarModalMotivo(x.c, x.s); },
  'reabrir-seguimiento': ({ d, ds }) => { const x = seguido(d, ds); if (x) intentar(() => cerrarSeguimiento(x.c.id, ds.servicio, null), 'Seguimiento reabierto'); },
  'calcular-boleta': ({ d, ds }) => {
    const c = contratoDe(d, ds.contrato);
    const pr = propiedadDe(d, c?.propertyId || ds.propiedad);
    if (pr) calculadoraModal(d, pr, { contractId: c?.id || null, clave: ds.servicio || '' });
  },
  'whatsapp-boleta': ({ d, ds }) => { const b = d.boletasServicios?.find((x) => x.id === ds.id); if (b) avisarNuevo(d, b); },
  'anular-boleta-servicio': ({ ds }) => confirmar('¿Anular esta boleta? Deja de contar para el seguimiento y se puede volver a cargar.', () => intentar(() => anularBoletaServicio(ds.id), 'Boleta anulada')),
};
