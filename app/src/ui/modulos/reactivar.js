// "Reactivar contrato": recupera uno finalizado por error, mostrando antes qué deuda va a figurar. Solo el administrador.
import { textoMotivoCierre } from '../../domain/boletas-finalizados.js';
import { nombreCompleto } from '../../domain/consultas.js';
import { esc, isoATexto, money, periodoLabel } from '../../domain/formato.js';
import { diaArgentina } from '../../domain/hoy.js';
import { esAdmin } from '../../domain/permisos.js';
import { antesDeReactivar, deudaAlReactivar, mesesParaReactivar, motivosNoReactivar } from '../../domain/reactivar.js';
import { deshacerReactivar, leerParaReactivar, reactivarContrato } from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, cerrarModal, hoyIso, intentar, modalAbierto, perfilEnUso } from '../base.js';
import { icon } from '../icons.js';

export const botonReactivar = (c) => (c.estado !== 'Activo' && esAdmin(perfilEnUso()) ? `<button class="btn" data-accion="reactivar-contrato" data-id="${esc(c.id)}">Reactivar contrato</button>` : '');

export function reactivadoTexto(d, c) {
  const { por, en, antes } = c.reactivado;
  const quien = (d.equipo || []).find((u) => u.uid === por)?.nombre;
  return `${en ? isoATexto(diaArgentina(en)) : 'recién'}${quien ? ` por ${esc(quien)}` : ''}<div class="cell-sub">Había estado finalizado${antes?.finalizadoEl ? ` el ${isoATexto(antes.finalizadoEl)}` : ''}</div>`;
}

const banner = (html, info) => `<div class="note-banner ${info ? 'info' : ''}" style="margin-bottom:12px;">${icon('alert')}<div>${html}</div></div>`;
const mes = (p) => periodoLabel(p).toLowerCase();

function detalleHtml(r) {
  const lista = (items) => `<ul>${items.map((i) => `<li>${esc(periodoLabel(i.periodo))}: <b class="tnum">${money(i.saldo, r.moneda)}</b>${i.parcial ? ' (saldo)' : ''}</li>`).join('')}</ul>`;
  return `<div class="cd-resumen" style="margin-bottom:12px;">${r.items.length
    ? `<b>Van a aparecer en Deudores:</b>${lista(r.items)}<div>Total: <b class="tnum" id="reTotal">${money(r.saldo, r.moneda)}</b></div>` : '<b>No va a aparecer ninguna deuda en Deudores.</b>'}
    ${r.porVencer ? `<div style="margin-top:6px;">${esc(periodoLabel(r.porVencer.periodo))} queda por cobrar: <b class="tnum">${money(r.porVencer.saldo, r.moneda)}</b>. Si no se cobra, aparece en Deudores después del ${isoATexto(r.porVencer.vencimiento)}.</div>` : ''}</div>
    ${r.dejan.length ? banner(`Hoy figura como deuda y va a dejar de figurar, por ser anterior al mes elegido:${lista(r.dejan)}Si se debe, elegí un mes anterior.`) : ''}`;
}

const fichaHtml = (d, c) => {
  const pr = d.propiedades.find((x) => x.id === c.propertyId);
  const kv = (l, v) => `<div class="kv"><div class="kv-label">${l}</div><div class="kv-value">${v}</div></div>`;
  return `<div class="kv-grid" style="margin-bottom:14px;">${kv('N° de contrato', esc(c.numero || '—'))}${kv('Inquilino', esc(nombreCompleto(d.personas.find((x) => x.id === c.tenantId))))}
    ${kv('Propiedad', esc(pr?.direccion || '—'))}${kv('Fecha de fin', isoATexto(c.fin) || '—')}${kv('Finalizado el', isoATexto(c.finalizadoEl) || 'Sin dato')}</div>`;
};
const TITULO = '<div class="section-title" style="margin-bottom:12px;">Reactivar contrato</div>';
const CERRAR = '<div style="display:flex; justify-content:flex-end; margin-top:16px;"><button class="btn" data-cerrar>Cerrar</button></div>';

async function reactivarModal(d, id) {
  if (!esAdmin(perfilEnUso())) return;
  const c = d.contratos.find((x) => x.id === id);
  if (!c) { aviso('No se encontró ese contrato'); return; }
  const box = abrirModal(`${TITULO}${fichaHtml(d, c)}<div id="reCuerpo" aria-live="polite"><div class="empty-state">Cargando…</div>${CERRAR}</div>`, true);
  // si mientras tanto se abrió otra ventana, este cuerpo ya no está en la página y no se pisa nada
  const cuerpo = box.querySelector('#reCuerpo');
  const abierta = () => cuerpo.isConnected && modalAbierto();
  const noSePuede = (motivos) => { cuerpo.innerHTML = `<div id="reMotivos">${banner(`<b>No se puede reactivar.</b><ul style="margin:4px 0 0 18px; padding:0;">${motivos.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`)}</div>${CERRAR}`; };

  let leido;
  try { leido = await leerParaReactivar(id); } catch (e) {
    console.error('No se pudo leer el contrato para reactivarlo', e);
    cuerpo.innerHTML = `${banner('No se pudo revisar si el contrato se puede reactivar. Revisá la conexión y volvé a intentar.')}${CERRAR}`;
    return;
  }
  const motivos = motivosNoReactivar(leido.contrato, leido);
  if (motivos.length) { noSePuede(motivos); return; }

  const hoy = hoyIso();
  const { opciones, valor } = mesesParaReactivar(leido.contrato, hoy);
  const { fin, deudaCerrada } = leido.contrato;
  cuerpo.innerHTML = `
    ${fin && fin < hoy ? banner(`<b>La fecha de fin ya pasó (${isoATexto(fin)}).</b> Va a figurar vencido, y se va a seguir cobrando, hasta que lo renueves o lo finalices.`) : ''}
    ${deudaCerrada ? banner(`<b>Tenía la deuda cerrada hasta ${esc(mes(deudaCerrada.hasta))}</b> (${esc(textoMotivoCierre(deudaCerrada))}). Al reactivar, ese cierre se quita: lo que vuelve a contar como deuda es lo que se ve acá abajo.`) : ''}
    <div class="field" style="margin-bottom:12px;"><label for="reDesde">Controlar deuda desde</label><select id="reDesde">${opciones.map((m) => `<option value="${m}" ${m === valor ? 'selected' : ''}>${periodoLabel(m)}</option>`).join('')}</select>
      <span class="cell-sub">Los meses desde ahí que no figuren cobrados van a aparecer en Deudores.</span></div>
    <div id="reDetalle"></div>
    <div class="cell-sub">Vuelve a estar activo y la propiedad, alquilada. Se quitan la fecha en que se finalizó y la entrega de llaves; queda registrado.</div>
    ${botonesModal('Reactivar contrato', 'reOk')}`;
  const sel = cuerpo.querySelector('#reDesde');
  const boton = cuerpo.querySelector('#reOk');
  const detalle = () => detalleHtml(deudaAlReactivar(leido.contrato, sel.value, leido, hoy));
  let visto;
  const pintar = () => { visto = detalle(); cuerpo.querySelector('#reDetalle').innerHTML = visto; };
  sel.addEventListener('change', pintar);
  pintar();

  boton.onclick = async () => {
    if (boton.disabled) return;
    boton.disabled = true;
    sel.disabled = true;
    const seguir = () => { boton.disabled = false; sel.disabled = false; };
    // pudo cambiar algo desde que se abrió: se vuelve a leer todo
    try { leido = await leerParaReactivar(id); } catch (e) {
      console.error('No se pudo volver a leer el contrato para reactivarlo', e);
      aviso('No se pudo revisar el contrato. Revisá la conexión e intentá de nuevo.');
      seguir();
      return;
    }
    if (!abierta()) return;
    const ahora = motivosNoReactivar(leido.contrato, leido);
    if (ahora.length) { noSePuede(ahora); return; }
    if (detalle() !== visto) { pintar(); aviso('La deuda cambió mientras confirmabas: revisá el detalle'); seguir(); return; }
    const antes = antesDeReactivar(leido.contrato);
    if (await intentar(() => reactivarContrato(id, { antes, deudaDesde: sel.value }), 'Contrato reactivado', () => intentar(() => deshacerReactivar(id, antes), 'Se deshizo: el contrato quedó finalizado'))) cerrarModal();
    else seguir();
  };
}

export const acciones = { 'reactivar-contrato': ({ d, ds }) => reactivarModal(d, ds.id) };
