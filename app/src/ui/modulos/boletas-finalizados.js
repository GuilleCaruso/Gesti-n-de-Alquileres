// Boletas impagas de contratos finalizados (constancia): ventanas de alta, pago, anulación,
// historial plegado y bloque en la ficha del contrato finalizado.
import {
  armarBoleta, boletasDeContrato, boletasDuplicadas, CONCEPTOS_BOLETA, esFinalizado,
  estadoBoleta, etiquetaBoleta, etiquetaPeriodoBoleta, totalesBoletas,
  validarAnulacionBoleta, validarPagoBoleta,
} from '../../domain/boletas-finalizados.js';
import { compararNumero, nombreCompleto } from '../../domain/consultas.js';
import { esc, exacto, fdate } from '../../domain/formato.js';
import { fechaHoraArgentina } from '../../domain/hoy.js';
import {
  anularBoletaFinalizado, crearBoletaFinalizado, datos,
  deshacerPagoBoletaFinalizado, pagarBoletaFinalizado, reintentarBoletasFinalizados,
} from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, intentar, numero, perfilEnUso, periodoActual } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { icon } from '../icons.js';

export const avisoSinBoletas = () => `<div class="note-banner" id="avisoSinBoletas" style="margin-bottom:12px;">${icon('alert')}<div>No se pudieron leer las boletas de contratos finalizados: los datos pueden estar incompletos y no se puede reclamar. <button class="btn btn-sm" data-accion="reintentar-boletas">Reintentar</button></div></div>`;

function nombreUsuario(d, uid) {
  if (!uid) return '—';
  const u = (d.equipo || []).find((x) => x.uid === uid);
  if (u?.nombre) return u.nombre;
  const actual = perfilEnUso();
  if (actual?.uid === uid && actual.nombre) return actual.nombre;
  return uid;
}

const cuandoTexto = (ts) => fechaHoraArgentina(ts) || 'recién';

export function listaBoletasPendientesHtml(boletas) {
  return boletas.map((b) => `<div class="boleta-item" data-boleta-id="${esc(b.id)}">
    <span class="boleta-desc"><b>${esc(b.concepto)}</b>${b.detalle ? ` (${esc(b.detalle)})` : ''} · ${esc(etiquetaPeriodoBoleta(b))} · <b class="tnum">${exacto(b.monto, b.moneda)}</b></span>
    <span class="boleta-btns">
      <button class="btn btn-sm btn-primary" data-accion="pagar-boleta" data-id="${esc(b.id)}">Pagó</button>
      <button class="btn btn-sm btn-ghost btn-danger" data-accion="anular-boleta" data-id="${esc(b.id)}">Anular</button>
    </span>
  </div>`).join('');
}

export function historialBoletasHtml(d, boletas, { conContrato = true, id = 'historialBoletas' } = {}) {
  if (!boletas.length) return '';
  const C = (cid) => d.contratos.find((x) => x.id === cid) || {};
  const PR = (pid) => d.propiedades.find((x) => x.id === pid) || { direccion: '—' };
  const P = (pid) => d.personas.find((x) => x.id === pid);
  const filas = boletas.map((b) => {
    const est = estadoBoleta(b);
    const c = C(b.contractId);
    const badge = est === 'pagada' ? '<span class="badge badge-ok">Pagada</span>' : '<span class="badge badge-neutral">Anulada</span>';
    const info = est === 'pagada'
      ? `Pagó el ${fdate(b.pagada.fecha)}${b.pagada.nota ? ` · ${esc(b.pagada.nota)}` : ''}<div class="cell-sub">Por ${esc(nombreUsuario(d, b.pagada.por))} · ${esc(cuandoTexto(b.pagada.en))}</div>`
      : `Motivo: ${esc(b.anulada.motivo)}<div class="cell-sub">Por ${esc(nombreUsuario(d, b.anulada.por))} · ${esc(cuandoTexto(b.anulada.en))}</div>`;
    const accion = est === 'pagada'
      ? `<button class="btn btn-sm btn-ghost" data-accion="deshacer-pago-boleta" data-id="${esc(b.id)}">Deshacer</button>`
      : '';
    return `<tr>
      ${conContrato ? `<td><div class="cell-title">N° ${esc(c.numero || '—')} · ${esc(PR(c.propertyId).direccion)}</div><div class="cell-sub">${esc(nombreCompleto(P(c.tenantId)))}</div></td>` : ''}
      <td><div class="cell-title">${esc(b.concepto)}${b.detalle ? ` <span class="cell-sub">(${esc(b.detalle)})</span>` : ''}</div><div class="cell-sub">${esc(etiquetaPeriodoBoleta(b))}</div></td>
      <td class="num tnum">${exacto(b.monto, b.moneda)}</td>
      <td>${badge}<div class="cell-sub" style="margin-top:2px;">${info}</div></td>
      <td class="row-actions">${accion}</td>
    </tr>`;
  }).join('');
  return `<details class="boletas-hist" id="${esc(id)}">
    <summary>Historial de boletas pagadas y anuladas (${boletas.length})</summary>
    <div class="table-wrap" style="margin-top:10px;">
      <table><thead><tr>${conContrato ? '<th>Contrato</th>' : ''}<th>Concepto y período</th><th class="num">Importe</th><th>Estado</th><th></th></tr></thead><tbody>${filas}</tbody></table>
    </div>
  </details>`;
}

// Bloque en la ficha de un contrato finalizado: constancia de boletas pendientes + historial plegado.
export function boletasFichaHtml(d, contrato) {
  if (!esFinalizado(contrato)) return '';
  const cab = `<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
    <div class="kv-label" style="margin:0;">Boletas pendientes (constancia)</div>
    <button class="btn btn-sm btn-primary" data-accion="nueva-boleta" data-contrato="${esc(contrato.id)}">${icon('plus')}Agregar deuda</button>
  </div>`;
  if (d.errorBoletas) return `<div class="divider"></div>${cab}${avisoSinBoletas()}`;
  if (!d.boletasListas) return `<div class="divider"></div>${cab}<div class="page-sub">Cargando…</div>`;
  const { pendientes, historial } = boletasDeContrato(d.boletasFinalizados, contrato.id);
  const tot = totalesBoletas(pendientes);
  return `<div class="divider"></div>
    ${cab}
    ${pendientes.length
      ? `<div class="boletas-lista" id="fichaBoletas">${listaBoletasPendientesHtml(pendientes)}</div>
         <div class="page-sub" style="margin-top:8px;">Total boletas pendientes: <b class="tnum">${tot.texto}</b></div>`
      : '<div class="page-sub">Sin boletas pendientes cargadas.</div>'}
    ${historialBoletasHtml(d, historial, { conContrato: false, id: 'fichaHistorialBoletas' })}`;
}

export function boletaModal(d, contratoId = '') {
  if (d.errorBoletas) { aviso('No se pudieron leer las boletas de contratos finalizados. Reintentá antes de cargar.'); return; }
  if (!d.boletasListas) { aviso('Todavía se están leyendo las boletas. Intentá de nuevo.'); return; }
  const finalizados = d.contratos.filter(esFinalizado)
    .sort((a, b) => String(b.finalizadoEl || '').localeCompare(String(a.finalizadoEl || '')) || compararNumero(a.numero, b.numero));
  if (!finalizados.length) { aviso('Todavía no hay contratos finalizados'); return; }
  const PR = (pid) => d.propiedades.find((x) => x.id === pid) || { direccion: '—' };
  const P = (pid) => d.personas.find((x) => x.id === pid);
  const elegido = finalizados.find((c) => c.id === contratoId) || null;
  const monedaInicial = elegido?.moneda || 'ARS';
  const opcionesContrato = finalizados.map((c) => {
    const fin = c.finalizadoEl ? ` · fin ${fdate(c.finalizadoEl)}` : '';
    return `<option value="${esc(c.id)}" ${c.id === contratoId ? 'selected' : ''}>N° ${esc(c.numero || '—')} · ${esc(PR(c.propertyId).direccion)} — ${esc(nombreCompleto(P(c.tenantId)))}${fin}</option>`;
  }).join('');
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">Agregar boleta impaga</div>
    <div class="page-sub" style="margin-bottom:14px;">Queda solo como constancia: no pasa por Caja ni se suma a los alquileres.</div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field" style="grid-column:1/-1;"><label for="boContrato">Contrato finalizado</label><select id="boContrato" ${contratoId ? 'disabled' : ''}>${contratoId ? '' : '<option value="">Elegí el contrato…</option>'}${opcionesContrato}</select></div>
      <div class="field"><label for="boConcepto">Concepto</label><select id="boConcepto">${CONCEPTOS_BOLETA.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><label for="boMoneda">Moneda</label><select id="boMoneda"><option value="ARS" ${monedaInicial !== 'USD' ? 'selected' : ''}>Pesos ($)</option><option value="USD" ${monedaInicial === 'USD' ? 'selected' : ''}>Dólares (US$)</option></select></div>
      <div class="field"><label for="boDesde">Período desde</label><input type="month" id="boDesde" value="${periodoActual()}"></div>
      <div class="field"><label for="boHasta">Período hasta (opcional)</label><input type="month" id="boHasta" value=""></div>
      <div class="field"><label for="boMonto">Importe</label><input type="number" id="boMonto" min="0" step="0.01" style="text-align:right;" placeholder="0"></div>
      <div class="field"><label for="boDetalle" id="boDetalleLabel">Detalle (opcional)</label><input id="boDetalle" placeholder="Ej. N° de factura o aclaración"></div>
    </div>
    <div class="note-banner" id="boDup" style="display:none; margin-bottom:12px;">${icon('alert')}<div id="boDupTexto"></div></div>
    ${botonesModal('Guardar boleta', 'boGuardar')}`, true);

  const selContrato = box.querySelector('#boContrato');
  const selConcepto = box.querySelector('#boConcepto');
  const selMoneda = box.querySelector('#boMoneda');
  const detLabel = box.querySelector('#boDetalleLabel');
  const detInput = box.querySelector('#boDetalle');
  const dupBox = box.querySelector('#boDup');
  const dupTexto = box.querySelector('#boDupTexto');
  const boton = box.querySelector('#boGuardar');

  let confirmadaClave = null;
  const limpiarDup = () => {
    confirmadaClave = null;
    dupBox.style.display = 'none';
    boton.textContent = 'Guardar boleta';
  };
  const refrescarConcepto = () => {
    const otro = selConcepto.value === 'Otro';
    detLabel.textContent = otro ? 'Detalle (obligatorio)' : 'Detalle (opcional)';
    detInput.placeholder = otro ? 'Aclaración obligatoria para "Otro"' : 'Ej. N° de factura o aclaración';
    limpiarDup();
  };
  selContrato.addEventListener('change', () => {
    const c = finalizados.find((x) => x.id === selContrato.value);
    if (c) selMoneda.value = c.moneda === 'USD' ? 'USD' : 'ARS';
    limpiarDup();
  });
  selConcepto.addEventListener('change', refrescarConcepto);
  ['#boDesde', '#boHasta'].forEach((s) => box.querySelector(s).addEventListener('change', limpiarDup));
  refrescarConcepto();

  boton.onclick = async () => {
    if (boton.disabled) return;
    const ahora = datos();
    if (ahora.errorBoletas || !ahora.boletasListas) { aviso('No se pudieron leer las boletas de contratos finalizados. Reintentá antes de cargar.'); return; }
    const cid = contratoId || campo('boContrato');
    const contrato = ahora.contratos.find((x) => x.id === cid);
    let armada;
    try {
      armada = armarBoleta({
        contrato,
        concepto: campo('boConcepto'),
        periodoDesde: campo('boDesde'),
        periodoHasta: campo('boHasta'),
        monto: numero('boMonto'),
        moneda: campo('boMoneda'),
        detalle: campo('boDetalle'),
      });
    } catch (e) { aviso(e.message); return; }
    const clave = `${armada.contractId}|${armada.concepto}|${armada.periodoDesde}|${armada.periodoHasta || ''}`;
    const dups = boletasDuplicadas(ahora.boletasFinalizados, armada);
    if (dups.length && confirmadaClave !== clave) {
      confirmadaClave = clave;
      const montos = dups.map((x) => exacto(x.monto, x.moneda)).join(', ');
      dupTexto.textContent = `Ya hay ${dups.length === 1 ? 'una boleta pendiente' : `${dups.length} boletas pendientes`} de ${armada.concepto} para ${etiquetaPeriodoBoleta(armada)} en este contrato (${montos}). Si corresponde cargar otra, tocá "Guardar igual".`;
      dupBox.style.display = '';
      boton.textContent = 'Guardar igual';
      return;
    }
    boton.disabled = true;
    if (await intentar(() => crearBoletaFinalizado(armada), 'Boleta agregada')) cerrarModal();
    else boton.disabled = false;
  };
}

function pagarBoletaModal(d, boleta) {
  const c = d.contratos.find((x) => x.id === boleta.contractId) || {};
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || { direccion: '—' };
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">Marcar boleta como pagada</div>
    <div class="page-sub" style="margin-bottom:14px;">${esc(pr.direccion)} · ${esc(etiquetaBoleta(boleta))} · <b>${exacto(boleta.monto, boleta.moneda)}</b></div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field"><label for="boFechaPago">Fecha de pago</label>${inputFecha('boFechaPago', hoyIso())}</div>
      <div class="field"><label for="boNotaPago">Comprobante / nota (opcional)</label><input id="boNotaPago" placeholder="Ej. Mandó comprobante por WhatsApp"></div>
    </div>
    ${botonesModal('Confirmar pago', 'boPagarOk')}`);
  const boton = box.querySelector('#boPagarOk');
  boton.onclick = async () => {
    if (boton.disabled) return;
    const f = fecha('boFechaPago');
    if (f === null) { aviso('Revisá la fecha de pago: usá dd/mm/aaaa'); return; }
    let pago;
    try { pago = validarPagoBoleta({ fecha: f || hoyIso(), nota: campo('boNotaPago') }); } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    const ok = await intentar(
      () => pagarBoletaFinalizado(boleta.id, pago),
      'Boleta marcada como pagada',
      () => intentar(() => deshacerPagoBoletaFinalizado(boleta.id), 'Pago deshecho'),
    );
    if (ok) cerrarModal();
    else boton.disabled = false;
  };
}

function anularBoletaModal(d, boleta) {
  const c = d.contratos.find((x) => x.id === boleta.contractId) || {};
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || { direccion: '—' };
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">Anular boleta</div>
    <div class="page-sub" style="margin-bottom:14px;">${esc(pr.direccion)} · ${esc(etiquetaBoleta(boleta))} · <b>${exacto(boleta.monto, boleta.moneda)}</b>. Queda en el historial y no se puede volver a activar.</div>
    <div class="field" style="margin-bottom:12px;"><label for="boMotivoAnular">Motivo de la anulación</label><input id="boMotivoAnular" placeholder="Ej. Cargada por error"></div>
    ${botonesModal('Anular boleta', 'boAnularOk')}`);
  const boton = box.querySelector('#boAnularOk');
  boton.onclick = async () => {
    if (boton.disabled) return;
    let motivo;
    try { motivo = validarAnulacionBoleta(campo('boMotivoAnular')); } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => anularBoletaFinalizado(boleta.id, motivo), 'Boleta anulada')) cerrarModal();
    else boton.disabled = false;
  };
}

export const acciones = {
  'nueva-boleta': ({ d, ds }) => boletaModal(d, ds.contrato || ''),
  'pagar-boleta': ({ d, ds }) => {
    const b = (d.boletasFinalizados || []).find((x) => x.id === ds.id);
    if (b) pagarBoletaModal(d, b);
  },
  'deshacer-pago-boleta': ({ d, ds }) => {
    const b = (d.boletasFinalizados || []).find((x) => x.id === ds.id);
    if (!b || !b.pagada || b.anulada) return;
    confirmar(`¿Deshacer el pago de ${etiquetaBoleta(b)} (${exacto(b.monto, b.moneda)})? Vuelve a quedar pendiente.`, () =>
      intentar(() => deshacerPagoBoletaFinalizado(b.id), 'Pago deshecho'));
  },
  'anular-boleta': ({ d, ds }) => {
    const b = (d.boletasFinalizados || []).find((x) => x.id === ds.id);
    if (b && !b.pagada && !b.anulada) anularBoletaModal(d, b);
  },
  'reintentar-boletas': () => reintentarBoletasFinalizados(),
};
