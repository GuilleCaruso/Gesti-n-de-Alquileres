// Lo que se ve de los adelantos: la tabla "Gastos absorbidos" y la observación en Deudores y en las fichas.
import { detalleAdelantos, observacion } from '../../domain/adelantos.js';
import { esc, money, periodoLabel } from '../../domain/formato.js';
import { rutaLiquidacion } from '../../domain/rutas.js';
import { linkPersona, linkPropietario, linkRuta } from '../enlaces.js';

export const sinAdelantosLeidos = (d) => (d.errorAdelantos ? '<div class="note-banner"><div>No se pudieron leer los alquileres adelantados. Revisá la conexión y volvé a entrar.</div></div>' : '');

// Los adelantos vigentes que cumplen `filtro`.
export const adelantosDe = (d, filtro) => detalleAdelantos(d).filter(filtro);

// "Adelantado al propietario el dd/mm (liquidación N°) – mes", una línea por adelanto.
export const lineasObservacion = (lista) => lista.map((a) => `<div class="cell-sub obs-adelanto">${esc(observacion(a))} – ${esc(periodoLabel(a.periodo))}</div>`).join('');

export const tablaAdelantos = (d, lista) => `<table><thead><tr><th>Propietario</th><th>Inquilino y mes</th><th class="num">Adelantado</th><th class="num">Recuperado</th><th>Cuándo</th><th>Estado</th></tr></thead><tbody>${lista.map((a) => `<tr>
  <td>${linkPropietario(d, a.ownerId)}</td><td>${linkPersona(d, a.tenantId)}<div class="cell-sub">${esc(periodoLabel(a.periodo))}</div></td>
  <td class="num tnum">${money(a.monto, a.moneda)}</td><td class="num tnum">${money(a.recuperado, a.moneda)}</td>
  <td>${esc(a.fecha.slice(8, 10) + '/' + a.fecha.slice(5, 7) + '/' + a.fecha.slice(0, 4))}<div class="cell-sub">${linkRuta(rutaLiquidacion(d, a.ownerId, a.liquidacion), `liquidación N° ${String(a.liquidacion).padStart(4, '0')}`)}</div></td>
  <td>${esc(a.estado)}</td></tr>`).join('')}</tbody></table>`;
