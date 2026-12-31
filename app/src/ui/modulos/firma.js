// El cobro de la firma en pantalla: el bloque de la ficha, lo pendiente en Cobranzas, la ventana de cobro, el recibo y anular.
// Los cálculos están en domain/firma.js y lo que se guarda, en services/firma.js.
import { cuentasDeCobro, pideCuenta } from '../../domain/caja.js';
import { conCargos } from '../../domain/cargos.js';
import { nombreCompleto } from '../../domain/consultas.js';
import {
  CONCEPTOS, depositoCobrado, estadoFirma, firmasPendientes, importeEnLetras, movimientosDeFirma, movimientosDeposito, operacionesFirma, pagosDeFirmas, renglonesRecibo, seCobraFirma, textoConcepto, totalConcepto, totalFirma,
} from '../../domain/firma.js';
import { esc, exacto, fdate, nombreMoneda } from '../../domain/formato.js';
import { liquidacionVigente } from '../../domain/propietarios.js';
import { comoEsta, numeroTexto } from '../../domain/liquidaciones.js';
import { montoPagado, pagoTotal } from '../../domain/negocio.js';
import { buscarOperacion, normalizarOperacion } from '../../domain/operacion.js';
import { motivoNoAnular, puedeAnularLoCargado } from '../../domain/permisos.js';
import { mensajeReciboFirma, nombreArchivoRecibo } from '../../domain/recibo-whatsapp.js';
import { datos, leer, liquidacionesCon, pagosAnteriores } from '../../services/datos.js';
import { armarCobroFirma, crearFirmas, leerFirma, listoParaFirma } from '../../services/firma.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, INMOBILIARIA, intentar, LOGO, modalAbierto, numero, perfilEnUso } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { linkContrato, linkPersona, linkPropiedad } from '../enlaces.js';
import { icon } from '../icons.js';
import { CARGANDO, porQueNo } from '../piezas.js';
import { textoRepetido, textoSinCuenta } from './cobro-modal.js';
import { mostrarRecibo } from './recibo.js';

const { cobrar, anular } = crearFirmas({ aviso, intentar });

const monedaDe = (c) => (c.moneda === 'USD' ? 'USD' : 'ARS');
const direccionDe = (d, c) => d.propiedades.find((x) => x.id === c.propertyId)?.direccion || 'sin dirección';
const inquilinosDe = (d, c) => [c.tenantId, c.tenantId2].map((id) => d.personas.find((x) => x.id === id)).filter(Boolean).map(nombreCompleto).join(' y ');
const cuentaDe = (d, id) => d.cuentas.find((x) => x.id === id)?.nombre || 'otra cuenta';
const listas = (d) => d.firmasListas && !d.errorFirmas && d.pagosListos && !d.errorPagos && d.cargosListos && !d.errorCargos;
const conError = (d) => d.errorFirmas || d.errorPagos || d.errorCargos;
const estadoDe = (d, c) => estadoFirma(c, { pagos: d.pagos, cargos: d.cargos, firmas: d.cobrosFirma, hoy: hoyIso() });
const NO_SE_LEYO = '<div class="note-banner"><div>No se pudieron leer los cobros de la firma. Revisá la conexión y volvé a entrar.</div></div>';
const boton = (c, clase = '') => `<button class="btn ${clase} btn-primary" data-accion="cobrar-firma" data-id="${esc(c.id)}">Cobrar la firma</button>`;

// ---------- en la ficha del contrato ----------
export function firmaFichaHtml(d, c) {
  const suyas = d.cobrosFirma.filter((f) => f.contractId === c.id).sort((a, b) => a.n - b.n);
  if (c.estado !== 'Activo' && !suyas.length && d.firmasListas) return '';
  const marco = (cuerpo, accion = '') => `<div class="divider"></div><div id="fichaFirma"><div class="mb-8 fila envuelve al-centro separa"><div class="kv-label mt-0 mb-0">Cobro de la firma</div>${accion}</div>${cuerpo}</div>`;
  if (conError(d)) return marco(NO_SE_LEYO);
  if (!listas(d)) return marco(CARGANDO);
  const e = estadoDe(d, c);
  const $ = (n) => exacto(n, c.moneda);
  const fila = (nombre, total, cobrado, falta) => `<tr><td class="cell-title">${nombre}</td><td class="num tnum">${$(total)}</td><td class="num tnum">${$(cobrado)}</td><td class="num tnum">${falta > 0 ? `<b>${$(falta)}</b>` : 'Cobrado'}</td></tr>`;
  const m = e.cobroMes;
  const filas = [
    m ? fila(esc(textoConcepto('mes', e.periodo)), pagoTotal(m), montoPagado(m), e.falta.mes) : '',
    e.enCurso && (e.pactado.deposito || e.cobrado.deposito) ? fila('Depósito', e.pactado.deposito, e.cobrado.deposito, e.falta.deposito) : '',
    e.enCurso && (e.pactado.honorarios || e.cobrado.honorarios) ? fila('Honorarios de la firma', e.pactado.honorarios, e.cobrado.honorarios, e.falta.honorarios) : '',
  ].join('');
  const tabla = filas && c.estado === 'Activo' ? `<div class="table-wrap mb-10"><table class="firma-tabla"><thead><tr><th>Concepto</th><th class="num">Acordado</th><th class="num">Cobrado</th><th class="num">Falta</th></tr></thead><tbody>${filas}</tbody></table></div>` : '';
  const deAntes = e.enCurso ? '' : `<div class="page-sub mb-10">${c.deposito ? `El depósito de ${$(c.deposito)} es solo un dato: no hay ningún cobro registrado.` : 'No hay ningún cobro de la firma registrado.'}</div>`;
  const cobros = suyas.map((f) => `<div class="srv-fila" data-firma="${esc(f.id)}"><div class="srv-que"><b${f.anulado ? ' class="anulado"' : ''}>${fdate(f.fecha)} · ${$(totalFirma(f))}</b>${f.anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}
      <span>${f.partes.map((p) => `${esc(cuentaDe(d, p.cuentaId))}: ${CONCEPTOS.filter((k) => p[k] > 0).map((k) => `${textoConcepto(k, f.periodo).toLowerCase()} ${$(p[k])}`).join(', ')}`).join('<br>')}</span></div>
      <div class="srv-botones">${f.anulado ? '' : `<button class="btn btn-sm" data-accion="recibo-firma" data-id="${esc(f.id)}">${icon('printer')}Recibo</button>${puedeAnularLoCargado(perfilEnUso(), f) ? `<button class="btn btn-sm btn-ghost" data-accion="anular-firma" data-id="${esc(f.id)}">Anular</button>` : porQueNo(motivoNoAnular(perfilEnUso(), f))}`}</div></div>`).join('');
  return marco(deAntes + tabla + (cobros ? `<div class="boletas-lista">${cobros}</div>` : ''), seCobraFirma(c, e) ? boton(c, 'btn-sm') : '');
}

// ---------- en Cobranzas: el depósito y los honorarios que faltan (el primer mes ya está en su mes) ----------
export function firmasPendientesHtml(d, filtro) {
  if (d.errorFirmas) return `<div class="mt-18">${NO_SE_LEYO}</div>`;
  if (!listas(d)) return '';
  const lista = firmasPendientes(d.contratos, { pagos: d.pagos, cargos: d.cargos, firmas: d.cobrosFirma, hoy: hoyIso() }).filter(({ contrato }) => !filtro || filtro(contrato));
  if (!lista.length) return '';
  const celda = (n, c) => (n > 0 ? exacto(n, c.moneda) : '—');
  return `<div id="firmasPendientes" class="mt-18"><div class="section-title mb-4">Falta cobrar de la firma</div>
    <div class="page-sub mb-10">Depósitos y honorarios de contratos nuevos. No son alquiler: no suman en los totales de arriba.</div>
    <div class="table-wrap"><table class="fichas"><thead><tr><th>N°</th><th>Propiedad</th><th>Inquilino</th><th class="num">Depósito</th><th class="num">Honorarios de la firma</th><th></th></tr></thead><tbody>
    ${lista.map(({ contrato: c, estado: e }) => `<tr><td class="cell-title tnum c-num">${linkContrato(d, c)}</td><td class="c-prop"><div class="cell-title">${linkPropiedad(d, c.propertyId)}</div></td><td>${linkPersona(d, c.tenantId)}</td>
      <td class="num tnum" data-titulo="Depósito">${celda(e.falta.deposito, c)}</td><td class="num tnum" data-titulo="Honorarios de la firma">${celda(e.falta.honorarios, c)}</td><td class="row-actions">${boton(c, 'btn-sm')}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

// ---------- la ventana de cobro ----------
const PARTES = [0, 1];
export async function cobrarFirmaModal(perfil, contratoId) {
  if (!listoParaFirma(datos())) { aviso('Todavía no se pudieron leer las cuentas, los cargos o los adelantos. Revisá la conexión e intentá de nuevo.'); return; }
  if (!datos().caja?.fechaArranque) { aviso('Falta cargar la fecha de arranque de la caja en Configuración'); return; }
  const espera = abrirModal(`<div id="firmaLeyendo">${CARGANDO}</div>`, true).querySelector('#firmaLeyendo');
  let visto;
  try { visto = await leerFirma(contratoId); } catch (e) {
    console.error(e);
    if (espera.isConnected) cerrarModal();
    aviso('No se pudo leer el contrato. Revisá la conexión e intentá de nuevo.');
    return;
  }
  // mientras se leía pudieron cerrar la ventana o abrir otra
  if (!espera.isConnected || !modalAbierto()) return;
  const d = datos();
  const { contrato: c, estado: e } = visto;
  if (!seCobraFirma(c, e)) { cerrarModal(); aviso(c.estado === 'Activo' ? 'La firma de este contrato ya está cobrada' : 'El contrato ya no está activo'); return; }
  const moneda = monedaDe(c);
  const $ = (n) => exacto(n, moneda);
  const conMes = e.falta.mes > 0;
  // en un contrato de antes no se sabe qué se acordó: se escribe acá, y queda guardado con el cobro
  const acordado = e.enCurso ? '' : `<div class="note-banner info mb-12">${icon('alert')}<div>Este contrato se cargó antes de que la app cobrara la firma. Escribí lo que se acordó: queda guardado con el cobro.</div></div>
    <div class="form-grid mb-12">
      <div class="field"><label for="fiPacDeposito">Depósito acordado</label><input type="number" id="fiPacDeposito" min="0" step="any" class="der" value="${c.deposito || ''}" ${c.deposito ? 'disabled' : ''}></div>
      <div class="field"><label for="fiPacHonorarios">Honorarios de la firma acordados</label><input type="number" id="fiPacHonorarios" min="0" step="any" class="der"></div>
    </div>`;
  const importe = (k, i) => `<div class="field"><label for="fi_${k}${i}">${esc(textoConcepto(k, e.periodo))}</label><input type="number" id="fi_${k}${i}" min="0" step="any" class="der"><span class="cell-sub" id="fiNota_${k}${i}"></span></div>`;
  const parte = (i) => `<fieldset class="card card-pad mb-12 firma-parte" id="fiParte${i}" ${i ? 'hidden' : ''}><legend class="kv-label" id="fiTitulo${i}" ${i ? '' : 'hidden'}>${i ? 'Segunda cuenta' : 'Primera cuenta'}</legend>
      <div class="form-grid">${(conMes ? CONCEPTOS : CONCEPTOS.slice(1)).map((k) => importe(k, i)).join('')}
        <div class="field"><label for="fiMedio${i}">Medio de pago</label><select id="fiMedio${i}"><option>Efectivo</option><option ${i ? 'selected' : ''}>Transferencia</option></select></div>
        <div class="field"><label for="fiCuenta${i}">Cuenta donde entra</label><select id="fiCuenta${i}"></select><span class="cell-sub t-danger" id="fiCuentaNota${i}"></span></div>
        <div class="field field-ancho" id="fiOperacionFila${i}"><label for="fiOperacion${i}">N° de operación</label><input id="fiOperacion${i}" autocomplete="off" maxlength="60"><span class="cell-sub">El del comprobante del inquilino.</span></div>
      </div></fieldset>`;
  const box = abrirModal(`<div id="cobroFirma"><div class="section-title mb-6">Cobrar la firma</div>
    <div class="page-sub mb-14">${esc(direccionDe(d, c))} — ${esc(inquilinosDe(d, c))} — contrato N° ${esc(c.numero || '—')}${moneda === 'USD' ? ' — en dólares' : ''}</div>
    ${acordado}
    ${e.cobroMes && !conMes ? `<div class="cell-sub mb-12" id="fiMesCobrado">${icon('check')} ${esc(textoConcepto('mes', e.periodo))}: ya está cobrado.</div>` : ''}
    ${PARTES.map(parte).join('')}
    <button type="button" class="btn btn-sm mb-12" id="fiRepartir" aria-expanded="false">Repartir entre dos cuentas</button>
    <div class="form-grid mb-12"><div class="field"><label for="fiFecha">Fecha de pago</label>${inputFecha('fiFecha', hoyIso())}</div>
      <div class="field"><label for="fiTotal">Total</label><input id="fiTotal" disabled class="der" style="font-weight:700;"></div></div>
    <div id="fiReparto" aria-live="polite" class="mb-12"></div>
    ${c.ownerId ? '' : `<div class="cell-sub t-warn mb-12">${icon('alert')} Este contrato no tiene propietario cargado: el alquiler y el depósito quedan como «Sin asignar».</div>`}
    <div class="note-banner warn mb-12" id="fiDup" role="alert" hidden>${icon('alert')}<div><b id="fiDupTexto"></b><div class="mt-6"><button type="button" class="btn btn-sm" id="fiDupOk">Registrar igual</button></div></div></div>
    ${botonesModal('Cobrar', 'fiOk')}</div>`, true).querySelector('#cobroFirma');
  const el = (id) => box.querySelector('#' + id);
  const conceptos = conMes ? CONCEPTOS : CONCEPTOS.slice(1);
  const entrada = (k, i) => el(`fi_${k}${i}`);
  const valor = (k, i) => (entrada(k, i) ? numero(`fi_${k}${i}`) : 0);
  const redondo = (n) => Math.round(n * 100) / 100;
  let dos = false;
  // lo que se cobra en total de cada concepto: al escribir en la segunda cuenta se descuenta de la primera
  const total = {};
  const pactado = () => (e.enCurso ? undefined : { deposito: numero('fiPacDeposito'), honorarios: numero('fiPacHonorarios') });
  const falta = (k) => (e.enCurso || k === 'mes' ? e.falta[k] : pactado()[k]);
  const proponer = (cuales) => cuales.forEach((k) => {
    total[k] = falta(k);
    if (entrada(k, 1)) entrada(k, 1).value = '';
    entrada(k, 0).value = total[k] || '';
  });
  const leer = () => ({
    fecha: fecha('fiFecha'), pactado: pactado(),
    partes: PARTES.slice(0, dos ? 2 : 1).map((i) => ({ cuentaId: campo('fiCuenta' + i), medio: campo('fiMedio' + i), operacion: campo('fiOperacion' + i), ...Object.fromEntries(CONCEPTOS.map((k) => [k, valor(k, i)])) })),
  });
  // el reparto sale del mismo cálculo que se guarda; si falta algo para calcularlo, se dice qué
  const refrescar = () => {
    const x = leer();
    el('fiTotal').value = $(redondo(x.partes.reduce((s, p) => s + CONCEPTOS.reduce((t, k) => t + p[k], 0), 0)));
    conceptos.forEach((k) => { el(`fiNota_${k}0`).textContent = `Falta cobrar ${$(falta(k))}`; });
    // para mostrarlo alcanza con los importes: la cuenta y el comprobante se piden al confirmar
    const muestra = x.partes.map((p, i) => ({ ...p, cuentaId: p.cuentaId || opciones(i)[0]?.id, operacion: `VISTA${i}` })).filter((p) => CONCEPTOS.some((k) => p[k] !== 0));
    let texto;
    try {
      const { reparto: r } = armarCobroFirma(visto, { ...x, fecha: x.fecha || hoyIso(), partes: muestra }, perfil);
      const linea = (nombre, n) => `<div class="resliq-concepto"><span>${nombre}</span><b class="tnum">${$(n)}</b></div>`;
      texto = `<div class="card card-pad" id="fiVista">${r.sinAsignar ? linea('Sin asignar (falta el propietario)', r.sinAsignar) : linea('Al propietario', r.propietario)}${linea('A honorarios', r.honorarios)}${r.adelantos ? linea('Vuelve a la inmobiliaria (ya se le adelantó al propietario)', r.adelantos) : ''}${r.otros ? linea('Reintegros a otros propietarios', r.otros) : ''}</div>`;
    } catch (err) { texto = `<div class="page-sub t-danger" id="fiError">${esc(err.message)}</div>`; }
    el('fiReparto').innerHTML = texto;
  };
  const opciones = (i) => cuentasDeCobro(datos().cuentas, perfil, campo('fiMedio' + i), moneda);
  const refrescarCuenta = (i) => {
    const lista = opciones(i);
    const sel = el('fiCuenta' + i);
    const elegida = lista.some((x) => x.id === sel.value) ? sel.value : lista.length === 1 ? lista[0].id : '';
    sel.innerHTML = (lista.length === 1 ? '' : '<option value="">Elegí la cuenta</option>') + lista.map((x) => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join('');
    sel.value = elegida;
    el('fiCuentaNota' + i).textContent = lista.length ? '' : textoSinCuenta(campo('fiMedio' + i), moneda);
    el('fiOperacionFila' + i).hidden = campo('fiMedio' + i) === 'Efectivo';
  };
  let confirmadas = '';
  const ok = el('fiOk');
  const sinRepetido = () => { el('fiDup').hidden = true; };
  PARTES.forEach((i) => {
    refrescarCuenta(i);
    el('fiMedio' + i).addEventListener('change', () => { refrescarCuenta(i); sinRepetido(); refrescar(); });
    el('fiCuenta' + i).addEventListener('change', refrescar);
    el('fiOperacion' + i).addEventListener('input', sinRepetido);
    conceptos.forEach((k) => entrada(k, i).addEventListener('input', () => {
      if (i) entrada(k, 0).value = Math.max(0, redondo(total[k] - valor(k, 1))) || '';
      else total[k] = redondo(valor(k, 0) + (dos ? valor(k, 1) : 0));
      refrescar();
    }));
  });
  ['fiPacDeposito', 'fiPacHonorarios'].forEach((id) => el(id)?.addEventListener('input', () => { proponer([id === 'fiPacDeposito' ? 'deposito' : 'honorarios']); refrescar(); }));
  ['input', 'change'].forEach((ev) => el('fiFecha').addEventListener(ev, refrescar));
  el('fiRepartir').onclick = () => {
    dos = !dos;
    el('fiParte1').hidden = !dos;
    el('fiTitulo0').hidden = !dos;
    el('fiRepartir').textContent = dos ? 'Cobrar todo en una cuenta' : 'Repartir entre dos cuentas';
    el('fiRepartir').setAttribute('aria-expanded', String(dos));
    // al volver a una sola, lo que estaba en la segunda vuelve a la primera
    if (!dos) conceptos.forEach((k) => { entrada(k, 1).value = ''; entrada(k, 0).value = total[k] || ''; });
    refrescar();
  };
  proponer(conceptos);
  refrescar();

  ok.onclick = async () => {
    if (ok.disabled) return;
    const x = leer();
    if (x.fecha === null) { aviso('La fecha de pago está mal escrita: usá dd/mm/aaaa'); return; }
    if (x.fecha && !pideCuenta(datos().caja?.fechaArranque, x.fecha)) { aviso('La firma se cobra con fecha desde el arranque de la caja'); return; }
    try { armarCobroFirma(visto, x, perfil); } catch (err) { aviso(err.message); return; }
    ok.disabled = true;
    try {
      const operaciones = x.partes.filter((p) => p.medio !== 'Efectivo').map((p) => normalizarOperacion(p.operacion));
      if (operaciones.length && operaciones.join() !== confirmadas) {
        let viejos;
        try { viejos = await pagosAnteriores(); } catch (err) {
          console.error(err);
          aviso('No se pudo revisar si ese comprobante ya se registró. Revisá la conexión e intentá de nuevo.');
          return;
        }
        if (!ok.isConnected || !modalAbierto()) return;
        const todos = [...datos().pagos, ...viejos, ...pagosDeFirmas(datos().cobrosFirma)];
        const repetido = operaciones.map((o) => buscarOperacion(todos, o)).find(Boolean);
        if (repetido) {
          el('fiDupTexto').textContent = textoRepetido(datos(), repetido);
          el('fiDup').hidden = false;
          el('fiDupOk').onclick = () => { confirmadas = operaciones.join(); sinRepetido(); ok.onclick(); };
          return;
        }
      }
      const firma = await cobrar({ visto, entrada: x, perfil });
      if (firma) reciboFirma(datos(), firma);
    } finally { ok.disabled = false; }
  };
}

// ---------- el recibo ----------
export function reciboFirmaHtml(d, f) {
  const c = d.contratos.find((x) => x.id === f.contractId);
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || {};
  // recién cobrado, la lista de la pantalla puede no tenerlo todavía
  const firmas = d.cobrosFirma.some((x) => x.id === f.id) ? d.cobrosFirma : [...d.cobrosFirma, f];
  const { pactado } = estadoFirma(c, { pagos: d.pagos, cargos: d.cargos, firmas, hoy: hoyIso() });
  const total = totalFirma(f);
  const $ = (n) => exacto(n, f.moneda);
  const operaciones = operacionesFirma(f);
  const medios = [...new Set(f.partes.map((p) => p.medio))].map((m) => (m === 'Transferencia' && operaciones.length ? `Transferencia – Op. N° ${operaciones.join(' y ')}` : m)).join(' y ');
  const pago = d.pagos.find((p) => p.contractId === c.id && p.periodo === f.periodo);
  const renglones = renglonesRecibo(f, { firmas, pactado, pago: pago && conCargos(pago, d.cargos) });
  return `
    <div class="receipt-print"><div class="receipt-box">
      <div class="receipt-side"><div>RECIBO DE FIRMA</div><div class="receipt-nofactura">DOCUMENTO NO VÁLIDO COMO FACTURA</div></div>
      <div class="receipt-body">
        <div class="receipt-head"><img src="${LOGO}" alt=""><div class="receipt-org"><b>${esc(INMOBILIARIA.nombre)}</b><div>${esc(INMOBILIARIA.localidad)} · ${esc(INMOBILIARIA.telefono)}</div></div></div>
        <div class="receipt-row"><span class="rl">Contrato N°</span><span class="rv">${esc(c.numero || '—')}</span><span class="rl" style="margin-left:14px;">Fecha</span><span class="rv">${fdate(f.fecha)}</span></div>
        <div class="receipt-row"><span class="rl">Recibido de</span><span class="rv">${esc(inquilinosDe(d, c))}</span></div>
        <div class="receipt-row"><span class="rl">La suma de</span><span class="rv tnum">${$(total)}</span></div>
        <div class="receipt-row"><span class="rl" style="white-space:normal;">${esc(importeEnLetras(total))} ${nombreMoneda(f.moneda)}</span></div>
        <div class="receipt-row"><span class="rl">Por la firma del contrato de</span><span class="rv">${esc([pr.direccion, pr.localidad].filter(Boolean).join(', '))}</span></div>
        <div class="receipt-row"><span class="rl">Medio de pago</span><span class="rv">${esc(medios)}</span></div>
        ${renglones.map((x) => `<div class="receipt-row"><span class="rv">${esc(x.texto)}${x.cuenta ? ' (pago a cuenta)' : ''}</span><span class="rl tnum">${$(x.monto)}</span></div>`).join('')}
        <div class="receipt-row"><span class="rv"><b>Total</b></span><span class="rl tnum">${$(total)}</span></div>
        <div class="receipt-sign">Firma _______________________________</div>
      </div>
    </div></div>`;
}

function reciboFirma(d, f) {
  const c = d.contratos.find((x) => x.id === f.contractId);
  if (!c) { cerrarModal(); return; }
  const operaciones = operacionesFirma(f);
  mostrarRecibo(d, c, {
    html: reciboFirmaHtml(d, f), porWhatsApp: operaciones.length > 0, archivo: nombreArchivoRecibo(c.numero, f.n > 1 ? `firma-${f.n}` : 'firma'), reabrir: () => reciboFirma(datos(), f),
    ticket: { contratos: [c.id], detalle: `Recibo de la firma por ${exacto(totalFirma(f), f.moneda)}` },
    mensaje: (nombre) => mensajeReciboFirma({ nombre, direccion: direccionDe(d, c), importe: exacto(totalFirma(f), f.moneda), operaciones }),
  });
}

// ---------- anular ----------
export async function anularFirmaModal(d, perfil, id) {
  const f = d.cobrosFirma.find((x) => x.id === id);
  if (!f || f.anulado) { aviso('Ese cobro ya no está vigente'); return; }
  let quien;
  if (!(await intentar(async () => { quien = f.creadoPor === perfil.uid ? perfil.nombre : (await leer('usuarios', f.creadoPor))?.nombre; }))) return;
  const motivo = motivoNoAnular(perfil, f, quien);
  if (motivo) { aviso(`Eso se cobró con la firma, que se anula entera. ${motivo}`); return; }
  const c = d.contratos.find((x) => x.id === f.contractId);
  let liquidada = null;
  // los honorarios de la firma no entran en liquidaciones: se busca por el alquiler y el depósito
  const ids = movimientosDeFirma(f).filter((m) => m.concepto !== 'honorarios').map((m) => m.id);
  if (ids.length && !(await intentar(async () => { liquidada = (await liquidacionesCon(ids)).find(liquidacionVigente) || null; }))) return;
  const partes = CONCEPTOS.filter((k) => totalConcepto(f, k) > 0).map((k) => `${textoConcepto(k, f.periodo).toLowerCase()} ${exacto(totalConcepto(f, k), f.moneda)}`);
  confirmar(`¿Anular el cobro de la firma del ${fdate(f.fecha)} de ${c ? inquilinosDe(d, c) : '—'} (contrato N° ${c?.numero || '—'}), por ${exacto(totalFirma(f), f.moneda)} (${partes.join(', ')}), en ${[...new Set(f.partes.map((p) => cuentaDe(d, p.cuentaId)))].join(' y ')}${quien ? `, que cargó ${quien}` : ''}? Se deshace entero: sale de la caja${f.periodo ? ', el mes vuelve a quedar sin ese pago' : ''} y vuelve a figurar pendiente. No se borra: queda anulado.${liquidada
    ? ` Ya entró en la liquidación ${numeroTexto(liquidada.numero)} del propietario, ${comoEsta(liquidada)}: esa liquidación no cambia, y la diferencia se descuenta en la próxima, como con cualquier alquiler ya liquidado.` : ''}`,
  (ticket) => anular(perfil, id, 'Cobro de la firma anulado', ticket), { conMotivo: true });
}

// Al confirmar una entrada: cobrar ahora o después. El contrato ya está creado.
export function ofrecerCobroFirma(perfil, contrato) {
  const e = estadoFirma(contrato, { pagos: [], cargos: undefined, firmas: [], hoy: hoyIso() });
  if (!seCobraFirma(contrato, e)) return;
  const box = abrirModal(`<div id="ofrecerFirma"><div class="section-title mb-6">Alquiler creado</div>
    <div class="page-sub mb-14">El contrato N° ${esc(contrato.numero || '—')} ya está guardado. Falta cobrar la firma:</div>
    ${CONCEPTOS.filter((k) => e.falta[k] > 0).map((k) => `<div class="resliq-concepto"><span>${esc(textoConcepto(k, e.periodo))}</span><b class="tnum">${exacto(e.falta[k], contrato.moneda)}</b></div>`).join('')}
    <div class="cell-sub mt-10">Si la cobrás después, está en la ficha del contrato y en Cobranzas.</div>
    <div class="mt-16 fila al-final envuelve"><button class="btn" data-cerrar>Más tarde</button><button class="btn btn-primary" id="ofrecerCobrar">Cobrar la firma</button></div></div>`);
  box.querySelector('#ofrecerCobrar').onclick = () => cobrarFirmaModal(perfil, contrato.id);
}

// Al terminar el contrato: quién tiene el depósito. Solo avisa: la app no programa la devolución.
export async function avisoDeposito(lugar, d, c) {
  const decir = (texto) => { lugar.hidden = false; lugar.textContent = texto; };
  if (d.errorFirmas || !d.firmasListas) { decir('No se pudo revisar si el depósito se cobró. Revisá la conexión y volvé a abrir esta ventana.'); return; }
  const movs = movimientosDeposito(c.id, d.cobrosFirma);
  if (!movs.length) return;
  const $ = (n) => exacto(n, c.moneda);
  try {
    const pagadas = (await liquidacionesCon(movs.map((m) => m.id))).filter((l) => liquidacionVigente(l) && l.estado === 'Pagada');
    const { monto, pasado } = depositoCobrado(movs, (id) => pagadas.some((l) => l.movimientos.includes(id)));
    decir(pasado === monto ? `El depósito de ${$(monto)} lo tiene el propietario.`
      : pasado ? `Del depósito de ${$(monto)}, ${$(pasado)} los tiene el propietario; el resto todavía no se le pasó.`
        : `El depósito de ${$(monto)} todavía no se le pasó al propietario: está pendiente de liquidar.`);
  } catch (e) {
    console.error(e);
    decir('No se pudo revisar si el depósito ya se le pasó al propietario.');
  }
}

export const acciones = {
  'cobrar-firma': ({ perfil, ds }) => cobrarFirmaModal(perfil, ds.id),
  'recibo-firma': ({ d, ds }) => { const f = d.cobrosFirma.find((x) => x.id === ds.id); if (f) reciboFirma(d, f); },
  'anular-firma': ({ d, perfil, ds }) => anularFirmaModal(d, perfil, ds.id),
};
