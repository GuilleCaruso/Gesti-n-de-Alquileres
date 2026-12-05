// Gastos de propiedades (a cargo del propietario): alta, historial por mes y anular.
// El gasto y su movimiento de caja se guardan y se anulan juntos.
import { esc, fdate, nextPeriodo, periodoLabel, prevPeriodo } from '../../domain/formato.js';
import { armarGasto, cuentasDeGasto, gastosDelMes, mesesParaCargo, puedeAnularGasto, QUIEN_PAGA, SIN_PROPIETARIO, TIPOS_GASTO, totalGastos } from '../../domain/gastos.js';
import { mesConCobros } from '../../domain/cargos.js';
import { compararTexto, contratoVigente, idPago, nombreCompleto } from '../../domain/consultas.js';
import { cuentasVisibles, esAdmin } from '../../domain/permisos.js';
import { anularGasto, datos, guardarGasto, leerDelServidor, nuevoId, verGastos } from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, intentar, numero, periodoActual } from '../base.js';
import { comboPropiedad, fecha, inputFecha } from '../campos.js';
import { icon } from '../icons.js';
import { exacto } from './caja-operaciones.js';

const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('servicios')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const encabezado = (sub, boton = '') => `<div class="page-head"><div><h1 class="page-title">Gastos</h1><div class="page-sub">${sub}</div></div>${boton}</div>`;

export const propiedadDe = (d, id) => d.propiedades.find((x) => x.id === id);
export const direccion = (d, id) => propiedadDe(d, id)?.direccion || 'Propiedad sin datos';
export const propietario = (d, ownerId) => {
  if (!ownerId || ownerId === SIN_PROPIETARIO) return 'Sin asignar';
  const p = d.personas.find((x) => x.id === ownerId);
  return p ? nombreCompleto(p) : 'Propietario sin datos';
};
// una cuenta reservada al administrador no se le nombra al empleado
export const nombreCuenta = (d, perfil, id) => cuentasVisibles(d.cuentas, perfil).find((c) => c.id === id)?.nombre || 'otra cuenta';

function totalTexto(gastos) {
  const t = totalGastos(gastos);
  return [t.ARS || !t.USD ? exacto(t.ARS, 'ARS') : null, t.USD ? exacto(t.USD, 'USD') : null].filter(Boolean).join(' + ');
}

// Opciones de un filtro: lo que aparece en la lista, más lo que esté elegido.
export function filtro(id, parametro, titulo, todos, valores, elegido, texto) {
  const lista = [...new Set([...valores, elegido])].filter(Boolean).sort((a, b) => compararTexto(texto(a), texto(b)));
  return `<label class="orden-wrap"><span>${titulo}</span>
    <select id="${id}" data-filtro="${parametro}"><option value="">${todos}</option>${lista.map((v) => `<option value="${esc(v)}" ${v === elegido ? 'selected' : ''}>${esc(texto(v))}</option>`).join('')}</select>
  </label>`;
}

function fila(d, perfil, g) {
  const cargo = g.aCargo === 'inquilino' ? `a cargo del inquilino – ${periodoLabel(g.periodoCargo)}` : '';
  const sub = [g.detalle, g.obs, cargo].filter(Boolean).join(' · ');
  return `<tr>
    <td class="tnum">${fdate(g.fecha)}</td>
    <td><div class="cell-title">${esc(direccion(d, g.propertyId))}</div><div class="cell-sub">${esc(propietario(d, g.ownerId))}</div></td>
    <td>${esc(g.tipo)}${g.anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}${sub ? `<div class="cell-sub">${esc(sub)}</div>` : ''}</td>
    <td>${esc(nombreCuenta(d, perfil, g.cuentaId))}</td>
    <td class="num tnum" ${g.anulado ? 'style="text-decoration:line-through; opacity:.6;"' : ''}>${exacto(g.monto, g.moneda)}</td>
    <td style="text-align:right;">${puedeAnularGasto(g, d.cuentas, perfil) ? `<button class="btn btn-sm btn-ghost" data-accion="anular-gasto" data-id="${esc(g.id)}">Anular</button>` : ''}</td>
  </tr>`;
}

export function vista({ d, perfil, params }) {
  if (d.errorCuentas || d.errorCaja || d.errorGastos) return encabezado('') + vacio('No se pudieron leer los gastos', 'Revisá la conexión y volvé a entrar.');
  if (!d.cuentasListas || !d.cajaLista || !d.gastos || !d.listo) return encabezado('') + '<div class="empty-state">Cargando…</div>';
  if (!d.caja?.fechaArranque) {
    return encabezado('Gastos de las propiedades, a cargo del propietario.') + vacio('Falta configurar la caja',
      esAdmin(perfil) ? 'Cargá la fecha de arranque en <b>Configuración → Cuentas</b>.' : 'El administrador tiene que cargar la fecha de arranque.');
  }
  const periodo = params.get('p') || periodoActual();
  const delMes = gastosDelMes(d.gastos, periodo);
  const propertyId = params.get('pr') || '';
  const ownerId = params.get('due') || '';
  const gastos = gastosDelMes(d.gastos, periodo, { propertyId, ownerId });
  return `${encabezado('Gastos de las propiedades, a cargo del propietario.', `<button class="btn btn-primary" data-accion="nuevo-gasto">${icon('plus')}Nuevo gasto</button>`)}
    <div class="section-title" style="margin-bottom:12px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">Gastos de
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
      <b>${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
    </div>
    <div style="display:flex; gap:14px; flex-wrap:wrap; margin-bottom:16px;">
      ${filtro('gastosPropiedad', 'pr', 'Propiedad', 'Todas', delMes.map((g) => g.propertyId), propertyId, (id) => direccion(d, id))}
      ${filtro('gastosPropietario', 'due', 'Propietario', 'Todos', delMes.map((g) => g.ownerId || SIN_PROPIETARIO), ownerId, (id) => propietario(d, id))}
    </div>
    <div class="stat-grid"><div class="stat-tile" id="gastosTotal"><div class="stat-value tnum">${totalTexto(gastos)}</div><div class="stat-label">Total del mes${propertyId || ownerId ? ' (con filtro)' : ''}</div></div></div>
    <div class="table-wrap" id="gastosLista">${gastos.length
      ? `<table><thead><tr><th>Fecha</th><th>Propiedad</th><th>Gasto</th><th>Pagado desde</th><th class="num">Monto</th><th></th></tr></thead><tbody>${gastos.map((g) => fila(d, perfil, g)).join('')}</tbody></table>`
      : vacio('No hay gastos en ' + periodoLabel(periodo))}</div>`;
}

export const montar = () => verGastos(true);

function gastoModal(d, perfil) {
  const cuentas = cuentasDeGasto(d.cuentas, perfil);
  const opcion = ([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`;
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:12px;">Nuevo gasto</div>
    <div class="field" style="margin-bottom:12px;"><label for="gaPropiedadBuscar">Propiedad</label>${comboPropiedad('gaPropiedad', d.propiedades, d.personas)}</div>
    <div class="page-sub" id="gaAviso" style="display:none; margin-bottom:12px; color:var(--danger-600);">Esta propiedad no tiene propietario cargado: el gasto queda como "Sin asignar".</div>
    <div class="form-grid">
      <div class="field"><label for="gaTipo">Tipo</label><select id="gaTipo">${[['', 'Elegí el tipo'], ...TIPOS_GASTO.map((t) => [t, t])].map(opcion).join('')}</select></div>
      <div class="field"><label for="gaDetalle">Detalle</label><input id="gaDetalle" placeholder="Opcional"></div>
      <div class="field"><label for="gaMonto">Monto (sin puntos de miles)</label><input type="number" id="gaMonto" min="0" step="0.01" style="text-align:right;"></div>
      <div class="field"><label for="gaFecha">Fecha</label>${inputFecha('gaFecha', hoyIso())}</div>
      <div class="field"><label for="gaCuenta">Pagado desde</label><select id="gaCuenta">${[['', 'Elegí la cuenta'], ...cuentas.map((c) => [c.id, c.nombre + (c.moneda === 'USD' ? ' (US$)' : '')])].map(opcion).join('')}</select></div>
      <div class="field"><label for="gaQuien">¿Quién paga?</label><select id="gaQuien">${QUIEN_PAGA.map(opcion).join('')}</select><span class="cell-sub" id="gaQuienNota"></span></div>
      <div class="field" id="gaMesFila" style="display:none;"><label for="gaMes">Se le suma al alquiler de</label><select id="gaMes"></select></div>
    </div>
    <div class="field" style="margin-top:12px;"><label for="gaObs">Observaciones</label><input id="gaObs" placeholder="Opcional"></div>
    ${botonesModal('Guardar gasto', 'gaGuardar')}`, true);
  const elegida = box.querySelector('#gaPropiedad');
  const quien = box.querySelector('#gaQuien');
  const mes = box.querySelector('#gaMes');
  // "Inquilino" solo con un contrato activo en la propiedad elegida
  const refrescarQuien = () => {
    const c = elegida.value ? contratoVigente(datos().contratos, elegida.value) : null;
    quien.querySelector('[value="inquilino"]').disabled = !c;
    if (!c) quien.value = 'propietario';
    box.querySelector('#gaQuienNota').textContent = elegida.value && !c ? 'Sin contrato activo: lo paga el propietario.' : '';
    box.querySelector('#gaMesFila').style.display = quien.value === 'inquilino' ? '' : 'none';
    if (!c) { mes.innerHTML = ''; return; }
    const meses = mesesParaCargo(c, hoyIso());
    const previo = mes.value;
    mes.innerHTML = meses.map((m) => opcion([m, periodoLabel(m)])).join('');
    mes.value = meses.includes(previo) ? previo : meses.includes(periodoActual()) ? periodoActual() : meses[0] || '';
  };
  elegida.addEventListener('change', () => {
    const pr = propiedadDe(datos(), elegida.value);
    box.querySelector('#gaAviso').style.display = pr && !pr.ownerId ? '' : 'none';
    refrescarQuien();
  });
  quien.addEventListener('change', refrescarQuien);
  refrescarQuien();
  const gastoId = nuevoId('serviciosPagados');
  const movimientoId = nuevoId('movimientos');
  const boton = box.querySelector('#gaGuardar');
  boton.onclick = async () => {
    const ahora = datos();
    let armado;
    try {
      armado = armarGasto({
        gastoId, movimientoId, propiedad: propiedadDe(ahora, campo('gaPropiedad')), contratos: ahora.contratos, tipo: campo('gaTipo'), detalle: campo('gaDetalle'),
        monto: numero('gaMonto'), fecha: fecha('gaFecha'), cuenta: ahora.cuentas.find((c) => c.id === campo('gaCuenta')), obs: campo('gaObs'),
        usuario: perfil, fechaArranque: ahora.caja?.fechaArranque, hoy: hoyIso(), aCargo: campo('gaQuien'), periodoCargo: campo('gaMes'),
      });
    } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => guardarGasto({ gastoId, movimientoId, ...armado }), 'Gasto guardado')) cerrarModal();
    else boton.disabled = false;
  };
}

// Un cargo al inquilino no se anula si ese mes ya tiene cobros. Devuelve true (y avisa) si está frenado o no se pudo saber.
export async function frenadoPorCobros(g, aCargo = g.aCargo) {
  if (aCargo !== 'inquilino') return false;
  let pago;
  try { pago = await leerDelServidor('pagos', idPago(g.contractId, g.periodoCargo)); } catch (e) {
    console.error(e); aviso('No se pudieron revisar los cobros de ese mes. Revisá la conexión e intentá de nuevo.'); return true;
  }
  if (mesConCobros(pago)) { aviso(`Primero deshacé los cobros de ${periodoLabel(g.periodoCargo).toLowerCase()}`); return true; }
  return false;
}

async function anular(d, perfil, id) {
  const g = d.gastos?.find((x) => x.id === id);
  if (!g || !puedeAnularGasto(g, d.cuentas, perfil) || await frenadoPorCobros(g)) return;
  confirmar(`¿Anular el gasto de ${g.tipo} de ${exacto(g.monto, g.moneda)} (${direccion(d, g.propertyId)})? La plata vuelve a ${nombreCuenta(d, perfil, g.cuentaId)}.${g.aCargo === 'inquilino' ? ` Deja de sumarse al alquiler de ${periodoLabel(g.periodoCargo).toLowerCase()}.` : ''} Queda registrado como anulado.`,
    async () => { if (!(await frenadoPorCobros(g))) intentar(() => anularGasto(g, 'Gasto anulado'), 'Gasto anulado'); });
}

export const acciones = {
  'nuevo-gasto': ({ d, perfil }) => { if (d.caja?.fechaArranque) gastoModal(d, perfil); },
  'anular-gasto': ({ d, perfil, ds }) => anular(d, perfil, ds.id),
};
