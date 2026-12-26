// Deudores: lo que quedó sin pagar de alquileres, separado en "Con contrato vigente" y "Ya se fueron"
// (contratos finalizados, que además pueden tener constancia de boletas impagas aparte de los alquileres).
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import {
  boletaPendiente, boletasDeContrato, esFinalizado, mensajeReclamoFinalizado, resumenFinalizados, separarDeudores, tieneAlquilerEnBoletas,
} from '../../domain/boletas-finalizados.js';
import { totalesDeuda } from '../../domain/cobranzas.js';
import { esc, fdate, money, periodoLabel } from '../../domain/formato.js';
import { compararDeuda, compararNumero, compararTexto, deudas, nombreCompleto, numeroExacto } from '../../domain/consultas.js';
import { esAdmin } from '../../domain/permisos.js';
import { abrirWhatsApp, aviso, avisoSinCargos, esperaPagos, hoyIso, lupa, ordenElegido, selectorOrden, perfilEnUso } from '../base.js';
import { linkContrato, linkPersona, linkPropiedad } from '../enlaces.js';
import { icon } from '../icons.js';
import { seguimientoHtml, seguimientoPendiente } from './cierre.js';
import { adelantosDe, lineasObservacion, sinAdelantosLeidos } from './adelantos.js';
import { avisoSinBoletas, historialBoletasHtml, historialDeudasCerradasHtml, listaBoletasPendientesHtml } from './boletas-finalizados.js';

const mesCorto = (per) => periodoLabel(per).replace(/^(\p{L}{3})\p{L}*\s(\d{2})(\d{2})$/u, '$1 $3');
const msDe = (t) => (typeof t?.toDate === 'function' ? t.toDate().getTime() : typeof t === 'number' ? t : 0);

const chipsMeses = (c, items, moneda) => items.map((x) => `<button class="badge ${x.parcial ? 'badge-info' : 'badge-danger'}" style="border:0; cursor:pointer; font:inherit; font-size:12px; font-weight:700;" data-nav="/cobranzas?p=${esc(x.periodo)}&q=${encodeURIComponent(c.numero || '')}" title="Ir a cobrar ${esc(periodoLabel(x.periodo))}">${esc(mesCorto(x.periodo))} · ${money(x.saldo, moneda)}${x.parcial ? ' (saldo)' : ''}</button>`).join('');

export function vista({ d, params }) {
  const q = params.get('q') || '';
  const tab = params.get('tab') === 'finalizados' ? 'finalizados' : 'vigentes';
  const P = (id) => d.personas.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || { direccion: '—', localidad: '' };
  if (!d.cargosListos && !d.errorCargos) return '<div class="empty-state">Cargando…</div>';
  if (esperaPagos(d)) return esperaPagos(d);

  const hoy = hoyIso();
  const todas = deudas(d.contratos, d.pagos, hoy, d.cargos);
  const boletasTodas = !d.errorBoletas && d.boletasListas ? (d.boletasFinalizados || []) : [];
  const { vigentes: vigentesTodas, finalizados: finalizadosTodos } = separarDeudores({ deudasAlquiler: todas, contratos: d.contratos, boletas: boletasTodas, seguimiento: seguimientoPendiente(d) });

  const exacto = numeroExacto(params);
  const buscableContrato = (c) => [c.numero, PR(c.propertyId).direccion, nombreCompleto(P(c.tenantId)), nombreCompleto(P(c.ownerId))];
  const coincideContrato = (c) => (exacto ? String(c.numero) === exacto : !q || coincide(q, ...buscableContrato(c)));

  const vigentesLista = vigentesTodas.filter((x) => coincideContrato(x.contrato));
  const finalizadosLista = finalizadosTodos.filter((x) => coincideContrato(x.contrato));
  const otraLista = tab === 'vigentes' ? finalizadosLista : vigentesLista;

  const cuentaFin = d.errorBoletas ? '!' : d.boletasListas && (d.serviciosListos || d.errorServicios) ? finalizadosTodos.length : '…';
  const head = `<div class="page-head">
    <div><h1 class="page-title">Deudores</h1><div class="page-sub">${tab === 'finalizados'
      ? 'Contratos finalizados con alquileres impagos, boletas pendientes (constancia aparte de la caja) o servicios que esperan la última boleta.'
      : 'Alquileres impagos de meses anteriores y los de este mes que ya vencieron. Tocá un mes para ir a cobrarlo.'}</div></div>
    ${tab === 'finalizados' ? `<button class="btn btn-primary" data-accion="nueva-boleta">${icon('plus')}Agregar deuda</button>` : ''}
  </div>`;
  const tabs = `<div class="tabs" role="tablist">
    <button class="tab-btn ${tab === 'vigentes' ? 'active' : ''}" data-param="tab" data-valor="vigentes" role="tab" aria-selected="${tab === 'vigentes'}">Con contrato vigente (${vigentesTodas.length})</button>
    <button class="tab-btn ${tab === 'finalizados' ? 'active' : ''}" data-param="tab" data-valor="finalizados" role="tab" aria-selected="${tab === 'finalizados'}">Ya se fueron (${cuentaFin})</button>
  </div>`;

  // "Sin leer" no se muestra como "no debe nada"
  if (tab === 'finalizados' && ((!d.boletasListas && !d.errorBoletas) || (!d.serviciosListos && !d.errorServicios))) {
    return `${head}${tabs}<div class="empty-state">Cargando…</div>`;
  }

  const ORDENES = [['meses', 'Más meses adeudados'], ['numero', 'N° de carpeta'], ['inquilino', 'Inquilino'], ['direccion', 'Dirección'], ['monto', 'Mayor deuda']];
  const orden = ordenElegido('deudores', params, ORDENES, 'meses');
  const avisoOtra = (q || exacto) && otraLista.length
    ? `<div class="note-banner info" id="avisoOtraPestana" style="margin-bottom:14px;">${icon('alert')}<div>Hay <b>${otraLista.length}</b> ${otraLista.length === 1 ? 'resultado' : 'resultados'} en <b>${tab === 'vigentes' ? 'Ya se fueron' : 'Con contrato vigente'}</b>. <button class="btn btn-sm" data-param="tab" data-valor="${tab === 'vigentes' ? 'finalizados' : 'vigentes'}">Ver en "${tab === 'vigentes' ? 'Ya se fueron' : 'Con contrato vigente'}"</button></div></div>`
    : '';
  const barraFiltros = `<div style="display:flex; gap:14px; flex-wrap:wrap; align-items:center; margin-bottom:16px;">
    <div class="search-wrap" style="max-width:340px;">${lupa}<input class="search-input" data-filtro="q" id="filtroDeudores" placeholder="Buscar N°, propiedad, inquilino o propietario..." value="${esc(params.get('q') || '')}"></div>
    ${selectorOrden(ORDENES, orden)}
  </div>`;

  if (tab === 'vigentes') {
    const claves = {
      meses: () => 0, // ya vienen así
      numero: (a, b) => compararNumero(a.contrato.numero, b.contrato.numero),
      inquilino: (a, b) => compararTexto(nombreCompleto(P(a.contrato.tenantId)), nombreCompleto(P(b.contrato.tenantId))),
      direccion: (a, b) => compararTexto(PR(a.contrato.propertyId).direccion, PR(b.contrato.propertyId).direccion),
      monto: compararDeuda,
    };
    let lista = vigentesLista.slice().sort(claves[orden]);
    lista = primeroLoMejor(q, lista, (x) => buscableContrato(x.contrato));
    const { cantidad, meses, total } = totalesDeuda(vigentesTodas);
    const filas = lista.map(({ contrato: c, items, saldo, moneda }) => {
      const t = P(c.tenantId);
      return `<tr>
        <td class="cell-title tnum">${linkContrato(d, c)}</td>
        <td><div class="cell-title">${linkPropiedad(d, c.propertyId)}</div><div class="cell-sub">${esc(PR(c.propertyId).localidad)}</div></td>
        <td>${linkPersona(d, c.tenantId)}<div class="cell-sub">${esc((t && t.telefono) || 'sin teléfono')}</div>${lineasObservacion(adelantosDe(d, (a) => a.contractId === c.id && items.some((x) => x.periodo === a.periodo)))}</td>
        <td><div class="chiprow">${chipsMeses(c, items, moneda)}</div></td>
        <td class="num tnum cell-title">${money(saldo, moneda)}<div class="cell-sub">${items.length} ${items.length === 1 ? 'mes' : 'meses'}</div></td>
        <td class="row-actions"><button class="btn btn-sm" data-accion="whatsapp-deuda" data-id="${esc(c.id)}">${icon('phone')}Reclamar</button></td>
      </tr>`;
    }).join('');
    return `
      ${head}
      ${tabs}
      ${d.errorCargos ? avisoSinCargos() : ''}
      ${sinAdelantosLeidos(d)}
      <div class="stat-grid">
        <div class="stat-tile"><div class="stat-value tnum" style="color:var(--${cantidad ? 'danger' : 'ok'}-600);">${cantidad}</div><div class="stat-label">Inquilinos con deuda</div></div>
        <div class="stat-tile"><div class="stat-value tnum">${meses}</div><div class="stat-label">Meses adeudados</div></div>
        ${esAdmin(perfilEnUso()) ? `<div class="stat-tile"><div class="stat-value tnum">${total}</div><div class="stat-label">Deuda total</div></div>` : ''}
      </div>
      ${barraFiltros}
      ${avisoOtra}
      <div class="table-wrap">${lista.length
        ? `<table><thead><tr><th>N°</th><th>Propiedad</th><th>Inquilino</th><th>Debe</th><th class="num">Total</th><th></th></tr></thead><tbody>${filas}</tbody></table>`
        : `<div class="empty-state">${icon('check')}<div class="empty-state-title">${vigentesTodas.length ? 'Nadie coincide con la búsqueda' : 'No hay deudas registradas'}</div></div>`}</div>
      <div class="page-sub" style="margin-top:12px;">La app controla la deuda desde el mes en que se cargó cada contrato. Si alguien debía de antes, cambiá "Controlar deuda desde" en <b>Editar contrato</b>.</div>`;
  }

  // ---------- Pestaña "Ya se fueron" (contratos finalizados) ----------
  const clavesFin = {
    meses: () => 0,
    numero: (a, b) => compararNumero(a.contrato.numero, b.contrato.numero),
    inquilino: (a, b) => compararTexto(nombreCompleto(P(a.contrato.tenantId)), nombreCompleto(P(b.contrato.tenantId))),
    direccion: (a, b) => compararTexto(PR(a.contrato.propertyId).direccion, PR(b.contrato.propertyId).direccion),
    monto: (a, b) => {
      if (a.alquiler && b.alquiler) return compararDeuda(a.alquiler, b.alquiler);
      if (a.alquiler !== b.alquiler) return a.alquiler ? -1 : 1;
      return (b.totalBoletas.ARS - a.totalBoletas.ARS) || (b.totalBoletas.USD - a.totalBoletas.USD);
    },
  };
  let lista = finalizadosLista.slice().sort(clavesFin[orden]);
  lista = primeroLoMejor(q, lista, (x) => buscableContrato(x.contrato));
  const res = resumenFinalizados(finalizadosTodos);
  const sinReclamar = !d.boletasListas || d.errorBoletas;
  const admin = esAdmin(perfilEnUso());
  const conAlqGlobal = tieneAlquilerEnBoletas(finalizadosTodos.flatMap((x) => x.boletas));
  const filas = lista.map(({ contrato: c, alquiler, boletas, totalBoletas, seguimiento }) => {
    const t = P(c.tenantId);
    const finTexto = c.finalizadoEl ? `Finalizó el ${fdate(c.finalizadoEl)}` : 'Contrato finalizado';
    const conAlqFila = tieneAlquilerEnBoletas(boletas);
    const bloqueAlquiler = alquiler ? `<div class="deuda-grupo">
      <div class="cell-sub" style="margin-bottom:4px;">Alquileres</div>
      <div class="chiprow">${chipsMeses(c, alquiler.items, alquiler.moneda)}</div>
    </div>` : '';
    const bloqueBoletas = boletas.length ? `<div class="deuda-grupo">
      <div class="cell-sub" style="margin-bottom:4px;">${conAlqFila ? 'Otras deudas' : 'Boletas'}</div>
      <div class="boletas-lista">${listaBoletasPendientesHtml(boletas)}</div>
    </div>` : '';
    const bloqueSeguimiento = seguimiento.length ? `<div class="deuda-grupo">
      <div class="cell-sub" style="margin-bottom:4px;">Últimas boletas (entregó el ${fdate(c.entrega.fecha)})</div>
      ${seguimientoHtml(c, seguimiento)}
    </div>` : '';
    const totAlquiler = alquiler ? `<div><div class="cell-sub">Alquiler</div><div class="cell-title tnum">${money(alquiler.saldo, alquiler.moneda)}</div><div class="cell-sub">${alquiler.items.length} ${alquiler.items.length === 1 ? 'mes' : 'meses'}</div></div>` : '';
    const totBol = boletas.length ? `<div${alquiler ? ' style="margin-top:8px;"' : ''}><div class="cell-sub">${conAlqFila ? 'Otras deudas' : 'Boletas'}</div><div class="cell-title tnum">${totalBoletas.texto}</div><div class="cell-sub">${boletas.length} ${conAlqFila ? (boletas.length === 1 ? 'deuda' : 'deudas') : (boletas.length === 1 ? 'boleta' : 'boletas')}</div></div>` : '';
    const adelantos = alquiler ? lineasObservacion(adelantosDe(d, (a) => a.contractId === c.id && alquiler.items.some((x) => x.periodo === a.periodo))) : '';
    return `<tr>
      <td class="cell-title tnum">${linkContrato(d, c)}</td>
      <td><div class="cell-title">${linkPropiedad(d, c.propertyId)}</div><div class="cell-sub">${esc(PR(c.propertyId).localidad)} · ${esc(finTexto)}</div></td>
      <td>${linkPersona(d, c.tenantId)}<div class="cell-sub">${esc((t && t.telefono) || 'sin teléfono')}</div>${adelantos}</td>
      <td>${bloqueAlquiler}${bloqueBoletas}${bloqueSeguimiento}</td>
      <td class="num">${totAlquiler}${totBol}${alquiler || boletas.length ? '' : '<span class="cell-sub">Sin deuda</span>'}</td>
      <td class="row-actions"><div class="deudores-fin-acc">
        ${admin ? `<button class="btn btn-sm" data-accion="corregir-deuda" data-id="${esc(c.id)}">Corregir deuda</button>` : ''}
        <button class="btn btn-sm" data-accion="nueva-boleta" data-contrato="${esc(c.id)}">${icon('plus')}Agregar deuda</button>
        ${alquiler || boletas.length ? `<button class="btn btn-sm" data-accion="whatsapp-deuda" data-id="${esc(c.id)}"${sinReclamar ? ' disabled title="No se pueden reclamar sin leer las boletas"' : ''}>${icon('phone')}Reclamar</button>` : ''}
      </div></td>
    </tr>`;
  }).join('');

  const historial = boletasTodas
    .filter((b) => !boletaPendiente(b))
    .filter((b) => {
      const c = d.contratos.find((x) => x.id === b.contractId);
      return c && coincideContrato(c);
    })
    .sort((a, b) => msDe(b.anulada?.en || b.pagada?.en) - msDe(a.anulada?.en || a.pagada?.en));
  const cerradasLista = d.contratos.filter((c) => esFinalizado(c) && c.deudaCerrada && coincideContrato(c));

  const vacioFin = d.errorBoletas
    ? '<div class="empty-state">No se pudieron leer las boletas de contratos finalizados. Revisá la conexión y volvé a intentar.</div>'
    : `<div class="empty-state">${icon('check')}<div class="empty-state-title">${finalizadosTodos.length ? 'Nadie coincide con la búsqueda' : 'No hay deudas de contratos finalizados'}</div></div>`;

  return `
    ${head}
    ${tabs}
    ${d.errorCargos ? avisoSinCargos() : ''}
    ${d.errorBoletas ? avisoSinBoletas() : ''}
    ${d.errorServicios ? `<div class="note-banner" id="avisoSinSeguimiento" style="margin-bottom:12px;">${icon('alert')}<div>No se pudo leer qué boletas se esperan de los que se fueron: puede faltar alguno en la lista. Revisá la conexión y volvé a entrar.</div></div>` : ''}
    ${sinAdelantosLeidos(d)}
    <div class="stat-grid">
      <div class="stat-tile"><div class="stat-value tnum"${d.errorBoletas ? '' : ` style="color:var(--${res.cantidad ? 'danger' : 'ok'}-600);"`}>${d.errorBoletas ? '—' : res.cantidad}</div><div class="stat-label">Ex inquilinos con deuda</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${res.mesesAlquiler}</div><div class="stat-label">Meses adeudados</div></div>
      <div class="stat-tile"><div class="stat-value tnum">${d.errorBoletas ? '—' : res.cantidadBoletas}</div><div class="stat-label">${conAlqGlobal ? 'Otras deudas pendientes' : 'Boletas pendientes'}</div></div>
      ${admin ? `<div class="stat-tile"><div class="stat-value tnum">${res.totalAlquiler}</div><div class="stat-label">Deuda de alquiler</div></div>` : ''}
      ${admin ? `<div class="stat-tile"><div class="stat-value tnum">${d.errorBoletas ? '—' : res.totalBoletas}</div><div class="stat-label">${conAlqGlobal ? 'Total otras deudas' : 'Total boletas'}</div></div>` : ''}
    </div>
    ${barraFiltros}
    ${avisoOtra}
    <div class="table-wrap">${lista.length
      ? `<table><thead><tr><th>N°</th><th>Propiedad</th><th>Inquilino</th><th>Debe</th><th class="num">Total</th><th></th></tr></thead><tbody>${filas}</tbody></table>`
      : vacioFin}</div>
    ${historialBoletasHtml(d, historial, { conContrato: true })}
    ${historialDeudasCerradasHtml(d, cerradasLista)}`;
}

export const acciones = {
  'whatsapp-deuda': ({ d, ds }) => {
    if (d.errorCargos) { aviso('No se pudieron leer los gastos a cargo de inquilinos: reintentá antes de reclamar'); return; }
    const c = d.contratos.find((y) => y.id === ds.id);
    if (!c) return;
    if (esFinalizado(c)) {
      if (d.errorBoletas) { aviso('No se pudieron leer las boletas de contratos finalizados: reintentá antes de reclamar.'); return; }
      if (!d.boletasListas) { aviso('Todavía se están leyendo las boletas. Intentá de nuevo.'); return; }
      const alquiler = deudas(d.contratos, d.pagos, hoyIso(), d.cargos).find((y) => y.contrato.id === c.id) || null;
      const boletas = boletasDeContrato(d.boletasFinalizados, c.id).pendientes;
      if (!alquiler && !boletas.length) return;
      const t = d.personas.find((p) => p.id === c.tenantId);
      if (!t || !t.telefono) { aviso('El inquilino no tiene teléfono cargado'); return; }
      const pr = d.propiedades.find((p) => p.id === c.propertyId) || {};
      abrirWhatsApp(t.telefono, mensajeReclamoFinalizado({ nombre: t.nombre || '', direccion: pr.direccion || '', alquiler, boletas }));
      return;
    }
    const x = deudas(d.contratos, d.pagos, hoyIso(), d.cargos).find((y) => y.contrato.id === ds.id);
    if (!x) return;
    const t = d.personas.find((p) => p.id === c.tenantId);
    if (!t || !t.telefono) { aviso('El inquilino no tiene teléfono cargado'); return; }
    const pr = d.propiedades.find((p) => p.id === c.propertyId) || {};
    const detalle = x.items.map((i) => `${periodoLabel(i.periodo)}: ${money(i.saldo, x.moneda)}${i.parcial ? ' (saldo)' : ''}`).join(', ');
    abrirWhatsApp(t.telefono, `Hola ${t.nombre || ''}! Te escribimos de Caruso Propiedades. Según nuestros registros, del alquiler de ${pr.direccion || ''} está pendiente de pago: ${detalle}.${x.items.length > 1 ? ` Total: ${money(x.saldo, x.moneda)}.` : ''} Si ya lo abonaste, por favor envianos el comprobante. Cualquier consulta, quedamos a disposición.`);
  },
};
