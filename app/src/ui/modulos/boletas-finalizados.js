// Boletas y otras deudas impagas de contratos finalizados (constancia) y corrección/cierre de deuda:
// ventanas de alta, pago, anulación, corrección de deuda, historiales plegados y bloques en la ficha.
import {
  alquilerSuperpuesto, armarBoleta, armarCierreDeuda, avisosCierreDeuda,
  boletasDeContrato, boletasDuplicadas, CONCEPTOS_BOLETA, esFinalizado,
  estadoBoleta, etiquetaBoleta, etiquetaPeriodoBoleta, huellaCierreDeuda,
  MOTIVOS_CIERRE_DEUDA, textoMotivoCierre, tieneAlquilerEnBoletas, totalesBoletas,
  validarAnulacionBoleta, validarPagoBoleta,
} from '../../domain/boletas-finalizados.js';
import { compararNumero, deudas, nombreCompleto } from '../../domain/consultas.js';
import { esc, exacto, fdate, money, periodoLabel } from '../../domain/formato.js';
import { fechaHoraArgentina } from '../../domain/hoy.js';
import { esAdmin } from '../../domain/permisos.js';
import {
  anularBoletaFinalizado, corregirDeudaFinalizado, crearBoletaFinalizado, datos,
  deshacerCierreDeuda, deshacerPagoBoletaFinalizado, pagarBoletaFinalizado, reintentarBoletasFinalizados,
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
  const tituloHist = tieneAlquilerEnBoletas(boletas)
    ? `Historial de otras deudas pagadas y anuladas (${boletas.length})`
    : `Historial de boletas pagadas y anuladas (${boletas.length})`;
  return `<details class="boletas-hist" id="${esc(id)}">
    <summary>${tituloHist}</summary>
    <div class="table-wrap" style="margin-top:10px;">
      <table><thead><tr>${conContrato ? '<th>Contrato</th>' : ''}<th>Concepto y período</th><th class="num">Importe</th><th>Estado</th><th></th></tr></thead><tbody>${filas}</tbody></table>
    </div>
  </details>`;
}

// Historial plegado "Deudas cerradas": contrato, inquilino, motivo, quién, cuándo y "Deshacer" (solo admin).
export function historialDeudasCerradasHtml(d, contratos, { id = 'historialDeudasCerradas' } = {}) {
  const cerrados = (contratos || []).filter((c) => esFinalizado(c) && c.deudaCerrada);
  if (!cerrados.length) return '';
  const PR = (pid) => d.propiedades.find((x) => x.id === pid) || { direccion: '—' };
  const P = (pid) => d.personas.find((x) => x.id === pid);
  const msDe = (t) => (typeof t?.toDate === 'function' ? t.toDate().getTime() : typeof t === 'number' ? t : 0);
  const ordenados = cerrados.slice().sort((a, b) => msDe(b.deudaCerrada.en) - msDe(a.deudaCerrada.en));
  const admin = esAdmin(perfilEnUso());
  const filas = ordenados.map((c) => {
    const dc = c.deudaCerrada;
    return `<tr>
      <td><div class="cell-title"><a data-nav="/propiedades/${esc(c.propertyId)}?tab=contrato&c=${esc(c.id)}">N° ${esc(c.numero || '—')} · ${esc(PR(c.propertyId).direccion)}</a></div></td>
      <td>${esc(nombreCompleto(P(c.tenantId)))}</td>
      <td><div>${esc(textoMotivoCierre(dc))}</div><div class="cell-sub">Hasta ${esc(periodoLabel(dc.hasta))}</div></td>
      <td><div>${esc(nombreUsuario(d, dc.por))}</div><div class="cell-sub">${esc(cuandoTexto(dc.en))}</div></td>
      <td class="row-actions">${admin ? `<button class="btn btn-sm btn-ghost" data-accion="deshacer-cierre-deuda" data-id="${esc(c.id)}">Deshacer</button>` : ''}</td>
    </tr>`;
  }).join('');
  return `<details class="boletas-hist" id="${esc(id)}">
    <summary>Deudas cerradas (${ordenados.length})</summary>
    <div class="table-wrap" style="margin-top:10px;">
      <table><thead><tr><th>Contrato</th><th>Inquilino</th><th>Motivo</th><th>Quién y cuándo</th><th></th></tr></thead><tbody>${filas}</tbody></table>
    </div>
  </details>`;
}

// Aviso en la ficha de un contrato finalizado que tiene deuda cerrada.
export function deudaCerradaBannerHtml(d, c) {
  if (!esFinalizado(c) || !c.deudaCerrada) return '';
  const dc = c.deudaCerrada;
  const admin = esAdmin(perfilEnUso());
  return `<div class="note-banner info" id="fichaDeudaCerrada" style="margin-bottom:14px;">${icon('check')}<div>
    <b>Deuda calculada cerrada hasta ${esc(periodoLabel(dc.hasta))}.</b> Motivo: ${esc(textoMotivoCierre(dc))}.
    <div class="cell-sub" style="margin-top:2px;">Por ${esc(nombreUsuario(d, dc.por))} · ${esc(cuandoTexto(dc.en))}</div>
  </div>${admin ? `<button class="btn btn-sm" style="margin-left:auto;" data-accion="deshacer-cierre-deuda" data-id="${esc(c.id)}">Deshacer</button>` : ''}</div>`;
}

// Bloque en la ficha de un contrato finalizado: constancia de boletas / otras deudas pendientes + historial plegado.
export function boletasFichaHtml(d, contrato) {
  if (!esFinalizado(contrato)) return '';
  const { pendientes, historial } = d.boletasListas && !d.errorBoletas
    ? boletasDeContrato(d.boletasFinalizados, contrato.id)
    : { pendientes: [], historial: [] };
  const conAlq = tieneAlquilerEnBoletas(pendientes);
  const titulo = conAlq ? 'Otras deudas pendientes (constancia)' : 'Boletas pendientes (constancia)';
  const cab = `<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
    <div class="kv-label" style="margin:0;">${titulo}</div>
    <button class="btn btn-sm btn-primary" data-accion="nueva-boleta" data-contrato="${esc(contrato.id)}">${icon('plus')}Agregar deuda</button>
  </div>`;
  if (d.errorBoletas) return `<div class="divider"></div>${cab}${avisoSinBoletas()}`;
  if (!d.boletasListas) return `<div class="divider"></div>${cab}<div class="page-sub">Cargando…</div>`;
  const tot = totalesBoletas(pendientes);
  return `<div class="divider"></div>
    ${cab}
    ${pendientes.length
      ? `<div class="boletas-lista" id="fichaBoletas">${listaBoletasPendientesHtml(pendientes)}</div>
         <div class="page-sub" style="margin-top:8px;">${conAlq ? 'Total otras deudas pendientes' : 'Total boletas pendientes'}: <b class="tnum">${tot.texto}</b></div>`
      : '<div class="page-sub">Sin boletas ni otras deudas pendientes cargadas.</div>'}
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
    <div class="section-title" id="boTitulo" style="margin-bottom:4px;">Agregar deuda</div>
    <div class="page-sub" style="margin-bottom:14px;">Queda solo como constancia: no pasa por Caja ni se suma a los alquileres calculados.</div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field" style="grid-column:1/-1;"><label for="boContrato">Contrato finalizado</label><select id="boContrato" ${contratoId ? 'disabled' : ''}>${contratoId ? '' : '<option value="">Elegí el contrato…</option>'}${opcionesContrato}</select></div>
      <div class="field"><label for="boConcepto">Concepto</label><select id="boConcepto">${CONCEPTOS_BOLETA.map((c) => `<option value="${esc(c)}" ${c === 'Luz' ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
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
  const textoGuardar = () => (selConcepto.value === 'Alquiler' ? 'Guardar deuda' : 'Guardar boleta');
  const limpiarDup = () => {
    confirmadaClave = null;
    dupBox.style.display = 'none';
    boton.textContent = textoGuardar();
  };
  const refrescarConcepto = () => {
    const otro = selConcepto.value === 'Otro';
    const alq = selConcepto.value === 'Alquiler';
    detLabel.textContent = otro ? 'Detalle (obligatorio)' : 'Detalle (opcional)';
    detInput.placeholder = otro ? 'Aclaración obligatoria para "Otro"' : alq ? 'Ej. Saldo pendiente de alquiler viejo' : 'Ej. N° de factura o aclaración';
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
    const alquilerCalc = armada.concepto === 'Alquiler' && ahora.pagosListos && !ahora.errorPagos && ahora.cargosListos && !ahora.errorCargos
      ? deudas(ahora.contratos, ahora.pagos, hoyIso(), ahora.cargos).find((x) => x.contrato.id === armada.contractId) || null
      : null;
    const superp = alquilerSuperpuesto(alquilerCalc, armada);
    if ((dups.length || superp.length) && confirmadaClave !== clave) {
      confirmadaClave = clave;
      const partes = [];
      if (superp.length) {
        const meses = superp.map((i) => `${periodoLabel(i.periodo)} (${money(i.saldo, alquilerCalc.moneda)})`).join(', ');
        partes.push(`La app ya calcula deuda de alquiler para ${meses} en este contrato. Para no duplicarla, podés cerrar la deuda calculada con "Corregir deuda" o tocar "Guardar igual".`);
      }
      if (dups.length) {
        const montos = dups.map((x) => exacto(x.monto, x.moneda)).join(', ');
        const sust = armada.concepto === 'Alquiler'
          ? (dups.length === 1 ? 'una deuda pendiente' : `${dups.length} deudas pendientes`)
          : (dups.length === 1 ? 'una boleta pendiente' : `${dups.length} boletas pendientes`);
        partes.push(`Ya hay ${sust} de ${armada.concepto} para ${etiquetaPeriodoBoleta(armada)} en este contrato (${montos}). Si corresponde cargar otra, tocá "Guardar igual".`);
      }
      dupTexto.textContent = partes.join(' ');
      dupBox.style.display = '';
      boton.textContent = 'Guardar igual';
      return;
    }
    boton.disabled = true;
    const msgOk = armada.concepto === 'Alquiler' ? 'Deuda agregada' : 'Boleta agregada';
    if (await intentar(() => crearBoletaFinalizado(armada), msgOk)) cerrarModal();
    else boton.disabled = false;
  };
}

function pagarBoletaModal(d, boleta) {
  const c = d.contratos.find((x) => x.id === boleta.contractId) || {};
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || { direccion: '—' };
  const esAlq = boleta.concepto === 'Alquiler';
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">${esAlq ? 'Marcar deuda como pagada' : 'Marcar boleta como pagada'}</div>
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
      esAlq ? 'Deuda marcada como pagada' : 'Boleta marcada como pagada',
      () => intentar(() => deshacerPagoBoletaFinalizado(boleta.id), 'Pago deshecho'),
    );
    if (ok) cerrarModal();
    else boton.disabled = false;
  };
}

function anularBoletaModal(d, boleta) {
  const c = d.contratos.find((x) => x.id === boleta.contractId) || {};
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || { direccion: '—' };
  const esAlq = boleta.concepto === 'Alquiler';
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">${esAlq ? 'Anular deuda' : 'Anular boleta'}</div>
    <div class="page-sub" style="margin-bottom:14px;">${esc(pr.direccion)} · ${esc(etiquetaBoleta(boleta))} · <b>${exacto(boleta.monto, boleta.moneda)}</b>. Queda en el historial y no se puede volver a activar.</div>
    <div class="field" style="margin-bottom:12px;"><label for="boMotivoAnular">Motivo de la anulación</label><input id="boMotivoAnular" placeholder="Ej. Cargada por error"></div>
    ${botonesModal(esAlq ? 'Anular deuda' : 'Anular boleta', 'boAnularOk')}`);
  const boton = box.querySelector('#boAnularOk');
  boton.onclick = async () => {
    if (boton.disabled) return;
    let motivo;
    try { motivo = validarAnulacionBoleta(campo('boMotivoAnular')); } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => anularBoletaFinalizado(boleta.id, motivo), esAlq ? 'Deuda anulada' : 'Boleta anulada')) cerrarModal();
    else boton.disabled = false;
  };
}

function faltanDatosParaCorregir(d) {
  const faltan = [];
  if (!d.pagosListos || d.errorPagos) faltan.push('los cobros');
  if (!d.cargosListos || d.errorCargos) faltan.push('los cargos al inquilino');
  if (!d.adelantosListos || d.errorAdelantos) faltan.push('los adelantos');
  if (!d.boletasListas || d.errorBoletas) faltan.push('las boletas');
  return faltan.length ? `Todavía no se pudieron leer ${faltan.join(', ')}. Revisá la conexión e intentá de nuevo.` : null;
}

export function corregirDeudaModal(d, contractId) {
  if (!esAdmin(perfilEnUso())) return;
  const falta = faltanDatosParaCorregir(d);
  if (falta) { aviso(falta); return; }
  const c = d.contratos.find((x) => x.id === contractId);
  if (!esFinalizado(c)) { aviso('Solo se puede corregir la deuda de contratos finalizados'); return; }
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || { direccion: '—' };
  const inq = nombreCompleto(d.personas.find((x) => x.id === c.tenantId));
  const hoy = hoyIso();
  const hasta = periodoActual();
  const alquiler = deudas(d.contratos, d.pagos, hoy, d.cargos).find((x) => x.contrato.id === c.id) || null;
  const pendientes = boletasDeContrato(d.boletasFinalizados, c.id).pendientes;
  const huellaInicial = huellaCierreDeuda(alquiler, pendientes);
  const avisos = avisosCierreDeuda({ contrato: c, alquiler, hasta, pagos: d.pagos, cargos: d.cargos, adelantos: d.adelantos });
  const conAlqPend = tieneAlquilerEnBoletas(pendientes);
  const labelPend = conAlqPend ? 'otras deudas pendientes' : 'boletas pendientes';
  const monedaDef = c.moneda === 'USD' ? 'USD' : 'ARS';

  const avisosHtml = [
    avisos.adelantos.length
      ? `<div class="note-banner" id="cdAvisoAdelanto" style="margin-bottom:10px;">${icon('alert')}<div><b>Adelanto sin recuperar:</b> ${avisos.adelantos.map((a) => `${esc(periodoLabel(a.periodo))} (${money(a.monto, a.moneda)})`).join(', ')}. La inmobiliaria ya se lo pagó al propietario y no se va a recuperar.</div></div>`
      : '',
    avisos.cargos.length
      ? `<div class="note-banner" id="cdAvisoCargos" style="margin-bottom:10px;">${icon('alert')}<div><b>Cargos al inquilino sin cobrar:</b> ${avisos.cargos.map((x) => `${esc(periodoLabel(x.periodo))}: ${money(x.monto, x.moneda)} (${esc(x.conceptos.join(', '))})`).join('; ')}. Al cerrar la deuda dejan de figurar como deuda calculada.</div></div>`
      : '',
  ].join('');

  const resumenMesesHtml = alquiler?.items?.length
    ? `<div><b>Meses calculados que se cierran (hasta ${esc(periodoLabel(hasta))}):</b><ul>${alquiler.items.map((i) => `<li>${esc(periodoLabel(i.periodo))}: <b class="tnum">${money(i.saldo, alquiler.moneda)}</b>${i.parcial ? ' (saldo)' : ''}</li>`).join('')}</ul><div class="cell-sub">Total calculado: <b class="tnum">${money(alquiler.saldo, alquiler.moneda)}</b></div></div>`
    : `<div class="cell-sub">No hay meses calculados pendientes (se registra el cierre hasta ${esc(periodoLabel(hasta))}).</div>`;

  const resumenBoletasHtml = pendientes.length
    ? `<div style="margin-top:8px;"><b>${conAlqPend ? 'Otras deudas' : 'Boletas'} pendientes que se anulan:</b><ul>${pendientes.map((b) => `<li>${esc(etiquetaBoleta(b))}: <b class="tnum">${exacto(b.monto, b.moneda)}</b></li>`).join('')}</ul><div class="cell-sub">Total que se anula: <b class="tnum">${totalesBoletas(pendientes).texto}</b></div></div>
       <div class="cell-sub" style="margin-top:6px; color:var(--danger-600); font-weight:600;">${conAlqPend ? 'Las otras deudas anuladas no se reactivan.' : 'Las boletas anuladas no se reactivan.'}</div>`
    : `<div class="cell-sub" style="margin-top:6px;">No hay ${labelPend} para anular.</div>`;

  let nextIdx = 0;
  const filaNuevaHtml = (idx) => `<div class="cd-item" data-cd-item="${idx}">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <b class="cd-item-titulo">Deuda ${idx + 1}</b>
      <button type="button" class="btn btn-sm btn-ghost btn-danger" data-cd-quitar="${idx}">Quitar</button>
    </div>
    <div class="form-grid">
      <div class="field"><label for="cdConcepto${idx}">Concepto</label><select id="cdConcepto${idx}" data-cd-concepto>${CONCEPTOS_BOLETA.map((x) => `<option value="${esc(x)}" ${x === 'Alquiler' ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div class="field"><label for="cdMoneda${idx}">Moneda</label><select id="cdMoneda${idx}"><option value="ARS" ${monedaDef !== 'USD' ? 'selected' : ''}>Pesos ($)</option><option value="USD" ${monedaDef === 'USD' ? 'selected' : ''}>Dólares (US$)</option></select></div>
      <div class="field"><label for="cdDesde${idx}">Período desde</label><input type="month" id="cdDesde${idx}" value="${hasta}"></div>
      <div class="field"><label for="cdHasta${idx}">Período hasta (opcional)</label><input type="month" id="cdHasta${idx}" value=""></div>
      <div class="field"><label for="cdMonto${idx}">Importe</label><input type="number" id="cdMonto${idx}" min="0" step="0.01" style="text-align:right;" placeholder="0"></div>
      <div class="field"><label for="cdDetItem${idx}" data-cd-det-label>Detalle (opcional)</label><input id="cdDetItem${idx}" placeholder="Ej. Saldo acordado o N° de factura"></div>
    </div>
  </div>`;

  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">Corregir deuda</div>
    <div class="page-sub" style="margin-bottom:14px;">Contrato N° ${esc(c.numero || '—')} · ${esc(pr.direccion)} — ${esc(inq)}. No crea cobros ni movimientos de caja.</div>
    ${avisosHtml}
    <div class="cd-opciones" style="margin-bottom:12px;">
      <label class="cd-opt"><input type="radio" name="cdOpcion" id="cdOptNada" value="nada" checked><span><b>Ya no debe nada</b><span class="cell-sub">Cierra los meses calculados y anula ${pendientes.length ? `las ${labelPend}` : 'las boletas pendientes'} con el mismo motivo.</span></span></label>
      <label class="cd-opt"><input type="radio" name="cdOpcion" id="cdOptOtra" value="otra"><span><b>Debe otra cosa</b><span class="cell-sub">Cierra los meses calculados y carga una o más deudas como constancia. ${pendientes.length ? `Las ${labelPend} que ya estaban quedan.` : ''}</span></span></label>
    </div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field"><label for="cdMotivo">Motivo</label><select id="cdMotivo"><option value="">Elegí el motivo…</option>${MOTIVOS_CIERRE_DEUDA.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}</select></div>
      <div class="field"><label for="cdDetalle" id="cdDetalleLabel">Detalle (opcional)</label><input id="cdDetalle" placeholder="Aclaración opcional"></div>
    </div>
    <div class="cd-resumen" id="cdResumenNada">${resumenMesesHtml}${resumenBoletasHtml}</div>
    <div id="cdPanelOtra" style="display:none;">
      <div class="cd-resumen" style="margin-bottom:10px;">${resumenMesesHtml}${pendientes.length ? `<div class="cell-sub" style="margin-top:6px;">Las ${pendientes.length} ${labelPend} ya cargadas quedan sin cambios.</div>` : ''}</div>
      <div id="cdNuevasLista"></div>
      <button type="button" class="btn btn-sm" id="cdAgregarItem" style="margin-top:8px;">${icon('plus')}Agregar otra deuda</button>
    </div>
    ${botonesModal('Confirmar corrección', 'cdGuardar')}`, true);

  const optNada = box.querySelector('#cdOptNada');
  const optOtra = box.querySelector('#cdOptOtra');
  const resumenNada = box.querySelector('#cdResumenNada');
  const panelOtra = box.querySelector('#cdPanelOtra');
  const nuevasLista = box.querySelector('#cdNuevasLista');
  const selMotivo = box.querySelector('#cdMotivo');
  const detLabel = box.querySelector('#cdDetalleLabel');
  const detInput = box.querySelector('#cdDetalle');
  const boton = box.querySelector('#cdGuardar');

  const refrescarBotonesQuitar = () => {
    const items = [...nuevasLista.querySelectorAll('[data-cd-item]')];
    items.forEach((el, pos) => {
      el.querySelector('.cd-item-titulo').textContent = `Deuda ${pos + 1}`;
      el.querySelector('[data-cd-quitar]').style.display = items.length > 1 ? '' : 'none';
    });
  };
  const agregarFila = () => {
    const idx = nextIdx++;
    nuevasLista.insertAdjacentHTML('beforeend', filaNuevaHtml(idx));
    const el = nuevasLista.querySelector(`[data-cd-item="${idx}"]`);
    const selC = el.querySelector('[data-cd-concepto]');
    const lblD = el.querySelector('[data-cd-det-label]');
    const inpD = el.querySelector(`#cdDetItem${idx}`);
    selC.addEventListener('change', () => {
      const otro = selC.value === 'Otro';
      lblD.textContent = otro ? 'Detalle (obligatorio)' : 'Detalle (opcional)';
      inpD.placeholder = otro ? 'Aclaración obligatoria para "Otro"' : 'Ej. Saldo acordado o N° de factura';
    });
    el.querySelector('[data-cd-quitar]').onclick = () => { el.remove(); refrescarBotonesQuitar(); };
    refrescarBotonesQuitar();
  };
  agregarFila();
  box.querySelector('#cdAgregarItem').onclick = agregarFila;

  const refrescarOpcion = () => {
    const esOtra = optOtra.checked;
    resumenNada.style.display = esOtra ? 'none' : '';
    panelOtra.style.display = esOtra ? '' : 'none';
  };
  optNada.addEventListener('change', refrescarOpcion);
  optOtra.addEventListener('change', refrescarOpcion);

  selMotivo.addEventListener('change', () => {
    const otro = selMotivo.value === 'Otro';
    detLabel.textContent = otro ? 'Detalle (obligatorio)' : 'Detalle (opcional)';
    detInput.placeholder = otro ? 'Aclaración obligatoria para "Otro"' : 'Aclaración opcional';
  });

  boton.onclick = async () => {
    if (boton.disabled) return;
    const ahora = datos();
    const faltaAhora = faltanDatosParaCorregir(ahora);
    if (faltaAhora) { aviso(faltaAhora); return; }
    const alquilerAhora = deudas(ahora.contratos, ahora.pagos, hoyIso(), ahora.cargos).find((x) => x.contrato.id === c.id) || null;
    const pendientesAhora = boletasDeContrato(ahora.boletasFinalizados, c.id).pendientes;
    if (huellaCierreDeuda(alquilerAhora, pendientesAhora) !== huellaInicial) {
      aviso('Los datos cambiaron mientras confirmabas. Cerrá y volvé a intentarlo.');
      return;
    }
    const contratoActual = ahora.contratos.find((x) => x.id === c.id);
    let cierre;
    try {
      cierre = armarCierreDeuda({
        contrato: contratoActual,
        hasta: periodoActual(),
        motivo: campo('cdMotivo'),
        detalle: campo('cdDetalle'),
      });
    } catch (e) { aviso(e.message); return; }

    const esOtra = optOtra.checked;
    let anularBoletas = [];
    let nuevasBoletas = [];
    if (esOtra) {
      const filas = [...nuevasLista.querySelectorAll('[data-cd-item]')];
      if (!filas.length) { aviso('Agregá al menos una deuda'); return; }
      try {
        nuevasBoletas = filas.map((el) => {
          const idx = el.dataset.cdItem;
          return armarBoleta({
            contrato: contratoActual,
            concepto: campo(`cdConcepto${idx}`),
            periodoDesde: campo(`cdDesde${idx}`),
            periodoHasta: campo(`cdHasta${idx}`),
            monto: numero(`cdMonto${idx}`),
            moneda: campo(`cdMoneda${idx}`),
            detalle: campo(`cdDetItem${idx}`),
          });
        });
      } catch (e) { aviso(e.message); return; }
    } else {
      anularBoletas = pendientesAhora.map((b) => b.id);
    }

    boton.disabled = true;
    const ok = await intentar(
      () => corregirDeudaFinalizado({
        contractId: c.id,
        deudaCerrada: cierre,
        anularBoletas,
        motivoAnulacion: textoMotivoCierre(cierre),
        nuevasBoletas,
      }),
      'Deuda corregida',
    );
    if (ok) cerrarModal();
    else boton.disabled = false;
  };
}

export const acciones = {
  'nueva-boleta': ({ d, ds }) => boletaModal(d, ds.contrato || ''),
  'corregir-deuda': ({ d, ds }) => corregirDeudaModal(d, ds.id),
  'deshacer-cierre-deuda': ({ d, ds }) => {
    if (!esAdmin(perfilEnUso())) return;
    const c = d.contratos.find((x) => x.id === ds.id);
    if (!esFinalizado(c) || !c.deudaCerrada) return;
    confirmar(
      `¿Deshacer el cierre de deuda del contrato N° ${c.numero || '—'}? Se quita el cierre y vuelve la deuda calculada por la app. No revive boletas anuladas ni borra deudas cargadas a mano.`,
      () => intentar(() => deshacerCierreDeuda(c.id), 'Cierre de deuda deshecho'),
    );
  },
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
