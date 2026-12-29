// "Historial del alquiler": resumen de solo lectura de un contrato finalizado (el cálculo, en domain/historial-alquiler.js).
// Se lee del servidor al abrir la ventana. Regla 14: el empleado ve cantidades, fechas y el alquiler, no los totales de plata.
import { garantesDe, nombreCompleto } from '../../domain/consultas.js';
import { esc, exacto, fdate, periodoLabel } from '../../domain/formato.js';
import { historialAlquiler, textoDuracion } from '../../domain/historial-alquiler.js';
import { esAdmin } from '../../domain/permisos.js';
import { historialDeContrato } from '../../services/datos.js';
import { abrirModal, aviso, hoyIso } from '../base.js';
import { icon } from '../icons.js';
import { CARGANDO } from '../piezas.js';

const SIN_DATO = 'sin dato';
const n = (cantidad, uno, varios) => `${cantidad} ${cantidad === 1 ? uno : varios}`;
const enMes = (per) => periodoLabel(per).toLowerCase();
// el signo y el monto no se separan al cortar el renglón
const pegado = (texto) => String(texto).replaceAll('$ ', '$\u00a0');
const plata = (t) => pegado([t.ARS || !t.USD ? exacto(t.ARS, 'ARS') : null, t.USD ? exacto(t.USD, 'USD') : null].filter(Boolean).join(' + '));
const renglon = (nombre, valor, nota = '') => `<div class="resliq-concepto"><span>${nombre}</span><b class="tnum">${pegado(valor)}</b></div>${nota ? `<div class="cell-sub">${nota}</div>` : ''}`;
const seccion = (titulo, cuerpo) => `<section class="resliq-item"><div class="kv-label">${titulo}</div><div class="histalq-renglones">${cuerpo}</div></section>`;

export const botonHistorial = (c) => `<button class="btn btn-sm" data-accion="historial-alquiler" data-id="${esc(c.id)}">Historial del alquiler</button>`;

function encabezado(d, c) {
  const nombres = (ids) => ids.filter(Boolean).map((id) => esc(nombreCompleto(d.personas.find((p) => p.id === id)))).join(' · ') || '—';
  const garantes = garantesDe(c);
  const direccion = d.propiedades.find((p) => p.id === c.propertyId)?.direccion || 'Propiedad sin datos';
  return `<div class="section-title mb-4">Historial del alquiler</div>
    <div class="page-sub mb-12"><b>N° ${esc(c.numero || '—')} · ${esc(direccion)}</b><br>
      ${c.tenantId2 ? 'Inquilinos' : 'Inquilino'}: ${nombres([c.tenantId, c.tenantId2])}<br>
      ${garantes.length > 1 ? 'Garantes' : 'Garante'}: ${nombres(garantes)}<br>
      Propietario: ${nombres([c.ownerId])}</div>`;
}

function avisoDatos(h) {
  const cartel = (texto) => `<div class="note-banner info mb-12" id="histalqDesde">${icon('alert')}<div>${texto}</div></div>`;
  if (!h.primerDato) return cartel('La app no tiene datos de este alquiler: no se sabe qué se pagó.');
  return h.faltaElComienzo ? cartel(`Datos de la app desde ${enMes(h.primerDato)}. Lo anterior no está cargado.`) : '';
}

function seccionPeriodo({ periodo: p }) {
  return seccion('Período', renglon('Inicio', fdate(p.inicio)) + renglon('Fin pactado', fdate(p.finPactado))
    + renglon('Finalizado el', p.finalizado ? fdate(p.finalizado) : SIN_DATO) + renglon('Duración', textoDuracion(p.meses))
    + renglon('Terminó antes del fin pactado', p.antesDelFin == null ? SIN_DATO : p.antesDelFin ? 'Sí' : 'No')
    + renglon('Renovaciones registradas', p.renovaciones));
}

function seccionAlquiler({ alquiler: a, moneda }) {
  const monto = (x) => (x == null ? SIN_DATO : exacto(x, moneda));
  const nota = a.primeroSeguro ? '' : `El alquiler del comienzo no se sabe: ${a.mesDeCarga ? `el contrato se cargó en ${enMes(a.mesDeCarga)}` : 'no hay registro de cuándo se cargó el contrato'}.`;
  return seccion('Alquiler', renglon(a.primeroSeguro ? 'Primer alquiler' : 'Primer alquiler conocido', monto(a.primero), nota)
    + renglon('Último alquiler', monto(a.ultimo)) + renglon('Aumentos (sin contar renovaciones)', a.aumentos));
}

function seccionPagos({ pagos: p }) {
  return seccion('Pagos', renglon('Meses pagados', p.pagados) + renglon('Pagados a término', p.aTermino)
    + renglon('Pagados con atraso', p.conAtraso + (p.conAtraso ? ` (${n(p.promedioAtraso, 'día', 'días')} en promedio)` : ''))
    + (p.sinDato ? renglon('Pagados sin dato de la fecha o del vencimiento', p.sinDato) : '')
    + renglon('Meses sin pagar', p.sinPagar == null ? SIN_DATO : p.sinPagar, p.aMedioPagar ? `${n(p.aMedioPagar, 'está pagado', 'están pagados')} en parte.` : '')
    + (p.cerrados ? renglon('Meses sacados de la deuda con "Corregir deuda"', p.cerrados) : '')
    + (p.sinRegistro ? renglon('Meses sin ningún cobro registrado', p.sinRegistro, 'La app no los cuenta como deuda.') : ''));
}

function seccionCierre({ cierre: c, moneda }, admin) {
  const debe = c.deuda ? n(c.deuda.meses, 'mes', 'meses') + (admin ? ` · ${exacto(c.deuda.saldo, c.deuda.moneda)}` : '') : 'Nada';
  const boletas = (b, texto) => (b.cantidad ? b.cantidad + (admin ? ` · ${texto}` : '') : 'Ninguna');
  return seccion('Cierre', renglon('Debe hoy de alquiler', c.deudaSegura ? debe : c.deuda ? `Al menos ${debe}` : SIN_DATO, c.deudaSegura ? '' : 'No se sabe qué día se finalizó: la app no puede calcular el alquiler que quedó sin pagar.')
    + (c.corregida ? renglon('Deuda corregida', c.corregida.fecha ? fdate(c.corregida.fecha) : SIN_DATO, `Cerrada hasta ${enMes(c.corregida.hasta)}. Motivo: ${esc(c.corregida.motivo)}.`) : '')
    + renglon('Boletas y otras deudas pendientes', boletas(c.boletasPendientes, c.boletasPendientes.texto))
    + renglon('Boletas y otras deudas pagadas', boletas(c.boletasPagadas, plata(c.boletasPagadas)))
    + renglon('Depósito registrado', c.deposito ? exacto(c.deposito, moneda) : 'No hay', 'La app no guarda si se devolvió.')
    + c.firmas.map((f) => renglon(`Cobrado al firmar, el ${fdate(f.fecha)}`, [f.deposito ? `depósito ${exacto(f.deposito, moneda)}` : '', f.honorarios ? `honorarios ${exacto(f.honorarios, moneda)}` : ''].filter(Boolean).join(' + ') || 'primer mes')).join(''));
}

function tablaPorAnio(h, admin) {
  if (!h.anios.length) return '';
  const linea = (nombre, x) => `<div>${nombre}: ${x.cantidad}${admin && x.cantidad ? ` · <span class="tnum">${plata(x)}</span>` : ''}</div>`;
  const celda = (titulo, cuerpo) => `<td data-titulo="${titulo}"><div>${cuerpo}</div></td>`;
  const filas = h.anios.map((a) => `<tr><td class="cell-title tnum">${a.anio}</td>
    ${celda('Cobrado', `<div>${n(a.meses, 'mes', 'meses')}</div>${admin ? `<b class="tnum">${plata(a.cobrado)}</b>` : ''}`)}
    ${celda('Pagó el propietario', linea('Gastos', a.gastos.propietario) + linea('Arreglos', a.arreglos.propietario))}
    ${celda('A cargo del inquilino', linea('Gastos', a.gastos.inquilino) + linea('Arreglos', a.arreglos.inquilino))}</tr>`).join('');
  return `<div class="kv-label mt-14 mb-6">Por año</div>
    <div class="table-wrap"><table class="histalq-tabla"><thead><tr><th>Año</th><th>Cobrado</th><th>Pagó el propietario</th><th>A cargo del inquilino<div class="cell-sub" style="text-transform:none; letter-spacing:0; font-weight:400;">ya está dentro de lo que se le cobra</div></th></tr></thead><tbody>${filas}</tbody></table></div>
    <div class="cell-sub mt-6">Lo que está a cargo del inquilino ya está dentro de lo que se le cobra: no se suma aparte. Lo cobrado va en el año del mes de alquiler, y los gastos y arreglos, en el año en que se pagaron. No entran los de la propiedad que no son de este contrato.</div>`;
}

const cuerpoHtml = (h, admin) => `${avisoDatos(h)}
  <div class="resliq-lista">${seccionPeriodo(h)}${seccionAlquiler(h)}${seccionPagos(h)}${seccionCierre(h, admin)}</div>
  ${tablaPorAnio(h, admin)}
  ${h.obs ? `<div class="kv-label mt-14 mb-4">Observaciones del contrato</div><div class="renglones">${esc(h.obs)}</div>` : ''}`;

async function abrir(d, perfil, id) {
  const c = d.contratos.find((x) => x.id === id);
  if (!c) { aviso('No se encontró ese contrato'); return; }
  const box = abrirModal(`<div id="historialAlquiler">${encabezado(d, c)}
    <div id="histalqCuerpo" aria-live="polite">${CARGANDO}</div>
    <div class="mt-16 fila al-final envuelve"><button class="btn" data-cerrar>Cerrar</button></div></div>`, true);
  // si mientras tanto se abrió otra ventana, este cuerpo ya no está en la página y no se pisa nada
  const cuerpo = box.querySelector('#histalqCuerpo');
  try {
    cuerpo.innerHTML = cuerpoHtml(historialAlquiler(c, await historialDeContrato(id), hoyIso()), esAdmin(perfil));
  } catch (e) {
    console.error('No se pudo armar el historial del alquiler', e);
    cuerpo.innerHTML = `<div class="note-banner" id="histalqError">${icon('alert')}<div>No se pudo leer el historial de este alquiler. Revisá la conexión y volvé a intentar.</div><button class="btn btn-sm al-borde" data-accion="historial-alquiler" data-id="${esc(id)}">Reintentar</button></div>`;
  }
}

export const acciones = { 'historial-alquiler': ({ d, perfil, ds }) => abrir(d, perfil, ds.id) };
