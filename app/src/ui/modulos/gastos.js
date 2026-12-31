// Gastos de propiedades (los paga el propietario o se le cargan al inquilino): alta, historial por mes y anular.
// El gasto y su movimiento de caja se guardan y se anulan juntos.
import { esc, exacto, fdate, isoATexto, periodoLabel } from '../../domain/formato.js';
import { agruparGastos, armarGasto, armarGastosComplejo, cuentasDeGasto, detalleDelGrupo, faltaRepartir, gastosDelMes, mesesParaCargo, motivoNoAnularGasto, partesIguales, puedeAnularGasto, QUIEN_PAGA, SIN_PROPIETARIO, textoFalta, TIPOS_GASTO, totalGastos } from '../../domain/gastos.js';
import { cuentaDeSuBanco, gastoDesdeSuBanco } from '../../domain/familia.js';
import { mesConCobros } from '../../domain/cargos.js';
import { mismoServicio } from '../../domain/servicios.js';
import { compararTexto, contratoVigente, idPago, nombreCompleto } from '../../domain/consultas.js';
import { cuentasVisibles, esAdmin } from '../../domain/permisos.js';
import { avisoYaLiquidado, primeroAnular } from '../../domain/liquidaciones.js';
import { liquidacionVigente, propiedadesDe } from '../../domain/propietarios.js';
import { anularGasto, anularGastos, datos, guardarGasto, guardarGastos, leerDelServidor, liquidacionesCon, nuevoId, verGastos } from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, intentar, numero, perfilEnUso, periodoActual } from '../base.js';
import { comboPersona, comboPropiedad, fecha, inputFecha } from '../campos.js';
import { rutaCobros, rutaCuentaCorriente } from '../../domain/rutas.js';
import { linkCuenta, linkPropiedad, linkPropietario, linkRuta } from '../enlaces.js';
import { icon } from '../icons.js';
import { CARGANDO, elegirMes, encabezado, noSeLeyo, porQueNo, vacia } from '../piezas.js';

const vacio = (...que) => vacia('servicios', ...que);
const cabecera = (botones) => encabezado('Gastos', 'Gastos pagados de las propiedades.', botones);

export const propiedadDe = (d, id) => d.propiedades.find((x) => x.id === id);
export const direccion = (d, id) => propiedadDe(d, id)?.direccion || 'Propiedad sin datos';
export const propietario = (d, ownerId) => {
  if (!ownerId || ownerId === SIN_PROPIETARIO) return 'Sin asignar';
  const p = d.personas.find((x) => x.id === ownerId);
  return p ? nombreCompleto(p) : 'Propietario sin datos';
};
const suBanco = (d, personaId) => `Banco de ${nombreCompleto(d.personas.find((x) => x.id === personaId)) || 'la familia'}`;
const pagadoDesde = (d, perfil, g) => (g.pagadoPor ? suBanco(d, g.pagadoPor) : nombreCuenta(d, perfil, g.cuentaId));
const linkPagadoDesde = (d, perfil, g) => (g.pagadoPor ? linkRuta(rutaCuentaCorriente(d, g.pagadoPor), pagadoDesde(d, perfil, g)) : linkCuenta(d, g.cuentaId, perfil, pagadoDesde(d, perfil, g)));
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
  const cargo = g.aCargo === 'inquilino' ? linkRuta(rutaCobros(d, g.contractId, g.periodoCargo), `a cargo del inquilino – ${periodoLabel(g.periodoCargo)}`) : '';
  const sub = [esc(g.detalle), esc(g.obs), cargo].filter(Boolean).join(' · ');
  return `<tr>
    <td class="tnum">${fdate(g.fecha)}</td>
    <td><div class="cell-title">${linkPropiedad(d, g.propertyId, direccion(d, g.propertyId))}</div><div class="cell-sub">${linkPropietario(d, g.ownerId, propietario(d, g.ownerId))}</div></td>
    <td>${esc(g.tipo)}${g.anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}${sub ? `<div class="cell-sub">${sub}</div>` : ''}</td>
    <td>${linkPagadoDesde(d, perfil, g)}</td>
    <td class="num tnum${g.anulado ? ' anulado' : ''}">${exacto(g.monto, g.moneda)}</td>
    <td class="row-actions">${puedeAnularGasto(g, d.cuentas, perfil) ? `<button class="btn btn-sm btn-ghost" data-accion="anular-gasto" data-id="${esc(g.id)}">Anular</button>` : porQueNo(motivoNoAnularGasto(g, d.cuentas, perfil))}</td>
  </tr>`;
}

// Un pago de complejo, en un renglón. Con un filtro puesto se ven solo las partes que coinciden ("2 de 4 propiedades").
function filaComplejo(d, perfil, partes) {
  const [g] = partes;
  const todas = delGrupo(d, g.grupoComplejo);
  const anulado = partes.every((x) => x.anulado);
  const cuantas = `${partes.length < todas.length ? partes.length + ' de ' : ''}${todas.length} ${todas.length === 1 ? 'propiedad' : 'propiedades'}`;
  const tachado = anulado ? ' anulado' : '';
  return `<tr>
    <td class="tnum">${fdate(g.fecha)}</td>
    <td><div class="cell-title">${esc(detalleDelGrupo(g))}</div><div class="cell-sub">${linkPropietario(d, g.ownerId, propietario(d, g.ownerId))}</div></td>
    <td>${esc(g.tipo)} – servicios de complejo · ${cuantas}${anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}${g.obs ? `<div class="cell-sub">${esc(g.obs)}</div>` : ''}
      <details><summary class="cell-sub" style="cursor:pointer;">Ver el detalle</summary>${partes.map((x) => `<div class="cell-sub fila aire separa" data-parte><span>${linkPropiedad(d, x.propertyId, direccion(d, x.propertyId))}</span><span class="tnum">${exacto(x.monto, x.moneda)}</span></div>`).join('')}</details></td>
    <td>${linkPagadoDesde(d, perfil, g)}</td>
    <td class="num tnum${tachado}">${exacto(sumaDe(partes), g.moneda)}</td>
    <td class="row-actions">${puedeAnularGrupo(d, perfil, todas) ? `<button class="btn btn-sm btn-ghost" data-accion="anular-complejo" data-id="${esc(g.grupoComplejo)}">Anular</button>` : porQueNo(todas.map((x) => motivoNoAnularGasto(x, d.cuentas, perfil)).find(Boolean))}</td>
  </tr>`;
}
const delGrupo = (d, grupo) => (d.gastos || []).filter((g) => g.grupoComplejo === grupo);
const sumaDe = (gastos) => -faltaRepartir(0, gastos.map((g) => g.monto));
const puedeAnularGrupo = (d, perfil, gastos) => gastos.length > 0 && gastos.every((g) => puedeAnularGasto(g, d.cuentas, perfil));

export function vista({ d, perfil, params }) {
  if (d.errorCuentas || d.errorCaja || d.errorGastos) return cabecera() + noSeLeyo('No se pudieron leer los gastos');
  if (!d.cuentasListas || !d.cajaLista || !d.gastos || !d.listo) return cabecera() + CARGANDO;
  if (!d.caja?.fechaArranque) {
    return cabecera() + vacio('Falta configurar la caja',
      esAdmin(perfil) ? 'Cargá la fecha de arranque en <b>Configuración → Cuentas</b>.' : 'El administrador tiene que cargar la fecha de arranque.');
  }
  const periodo = params.get('p') || periodoActual();
  const delMes = gastosDelMes(d.gastos, periodo);
  const propertyId = params.get('pr') || '';
  const ownerId = params.get('due') || '';
  const gastos = gastosDelMes(d.gastos, periodo, { propertyId, ownerId });
  return `${cabecera(`<button class="btn" data-accion="pagar-complejo">Pagar servicios de complejo</button><button class="btn btn-primary" data-accion="nuevo-gasto">${icon('plus')}Nuevo gasto</button>`)}
    <div class="section-title fila envuelve al-centro mb-12">Gastos de
      ${elegirMes(periodo)}
    </div>
    <div class="filtros">
      ${filtro('gastosPropiedad', 'pr', 'Propiedad', 'Todas', delMes.map((g) => g.propertyId), propertyId, (id) => direccion(d, id))}
      ${filtro('gastosPropietario', 'due', 'Propietario', 'Todos', delMes.map((g) => g.ownerId || SIN_PROPIETARIO), ownerId, (id) => propietario(d, id))}
    </div>
    <div class="stat-grid"><div class="stat-tile" id="gastosTotal"><div class="stat-value tnum">${totalTexto(gastos)}</div><div class="stat-label">Total del mes${propertyId || ownerId ? ' (con filtro)' : ''}</div></div></div>
    <div class="table-wrap" id="gastosLista">${gastos.length
      ? `<table><thead><tr><th>Fecha</th><th>Propiedad</th><th>Gasto</th><th>Pagado desde</th><th class="num">Monto</th><th></th></tr></thead><tbody>${agruparGastos(gastos).map((l) => (l[0].grupoComplejo ? filaComplejo(d, perfil, l) : fila(d, perfil, l[0]))).join('')}</tbody></table>`
      : vacio('No hay gastos en ' + periodoLabel(periodo), 'Cargá uno con <b>Nuevo gasto</b> o mirá otro mes con las flechas.')}</div>`;
}

export const montar = () => verGastos(true);

const opcion = ([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`;

// Los campos comunes a "Nuevo gasto" y a "Pagar servicios de complejo"
// `pagador`: { familiar }, si lo pagó desde su banco alguien con cuenta corriente: no se elige una cuenta nuestra.
function camposGasto(d, perfil, { monto = 'Monto', detalle = 'Opcional', pagador } = {}) {
  const cuentas = pagador ? ['ARS', 'USD'].map((m) => [m, `${suBanco(d, pagador.familiar.id)} (${m === 'USD' ? 'dólares' : 'pesos'})`])
    : [['', 'Elegí la cuenta'], ...cuentasDeGasto(d.cuentas, perfil).map((c) => [c.id, c.nombre + (c.moneda === 'USD' ? ' (US$)' : '')])];
  return `<div class="field"><label for="gaTipo">Tipo</label><select id="gaTipo">${[['', 'Elegí el tipo'], ...TIPOS_GASTO.map((t) => [t, t])].map(opcion).join('')}</select></div>
      <div class="field"><label for="gaDetalle">Detalle</label><input id="gaDetalle" placeholder="${esc(detalle)}"></div>
      <div class="field"><label for="gaMonto">${monto} (sin puntos de miles)</label><input type="number" id="gaMonto" min="0" step="0.01" class="der"></div>
      <div class="field"><label for="gaFecha">Fecha</label>${inputFecha('gaFecha', hoyIso())}</div>
      <div class="field"><label for="gaCuenta">Pagado desde</label><select id="gaCuenta">${cuentas.map(opcion).join('')}</select></div>`;
}
const campoObs = '<div class="field mt-12"><label for="gaObs">Observaciones</label><input id="gaObs" placeholder="Opcional"></div>';
// lo que se lee igual en las dos ventanas
const leerCampos = (ahora, perfil) => ({
  contratos: ahora.contratos, tipo: campo('gaTipo'), detalle: campo('gaDetalle'), fecha: fecha('gaFecha'), cuenta: ahora.cuentas.find((c) => c.id === campo('gaCuenta')),
  obs: campo('gaObs'), usuario: perfil, fechaArranque: ahora.caja?.fechaArranque, hoy: hoyIso(),
});

// `previo`: lo que ya viene completado { propertyId, tipo, detalle, periodoServicio, monto, fecha, obs, boleta { id, data }, pagador { familiar, grupo } }.
export function gastoModal(d, perfil, previo = {}) {
  const box = abrirModal(`
    <div class="section-title mb-12">Nuevo gasto</div>
    <div class="field mb-12"><label for="gaPropiedadBuscar">Propiedad</label>${comboPropiedad('gaPropiedad', d.propiedades, d.personas, previo.propertyId)}</div>
    ${previo.periodoServicio ? `<div class="page-sub mb-12" id="gaMesServicio">Corresponde a ${esc(periodoLabel(previo.periodoServicio).toLowerCase())}.</div>` : ''}
    <div class="page-sub" id="gaAviso" style="display:none; margin-bottom:12px; color:var(--danger-600);">Esta propiedad no tiene propietario cargado: el gasto queda como "Sin asignar".</div>
    <div class="form-grid">
      ${camposGasto(d, perfil, { pagador: previo.pagador })}
      <div class="field"><label for="gaQuien">¿Quién paga?</label><select id="gaQuien">${QUIEN_PAGA.map(opcion).join('')}</select><span class="cell-sub" id="gaQuienNota"></span></div>
      <div class="field" id="gaMesFila" style="display:none;"><label for="gaMes">Se le suma al alquiler de</label><select id="gaMes"></select></div>
    </div>
    ${campoObs}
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
  if (previo.tipo) box.querySelector('#gaTipo').value = previo.tipo;
  if (previo.monto) box.querySelector('#gaMonto').value = previo.monto;
  if (previo.fecha) box.querySelector('#gaFecha').value = isoATexto(previo.fecha);
  if (previo.obs) box.querySelector('#gaObs').value = previo.obs;
  if (previo.detalle) box.querySelector('#gaDetalle').value = previo.detalle;
  if (previo.propertyId) { elegida.dispatchEvent(new Event('change')); box.querySelector('#gaMonto').focus(); } else refrescarQuien();
  // el mes del aviso (y la boleta de la calculadora) valen solo mientras sea el mismo servicio de la misma propiedad
  const esElPrevio = () => elegida.value === previo.propertyId && mismoServicio({ tipo: campo('gaTipo'), nombre: campo('gaDetalle') }, { tipo: previo.tipo, nombre: previo.detalle });
  const mesDelServicio = () => (previo.periodoServicio && esElPrevio() ? previo.periodoServicio : undefined);
  const nota = box.querySelector('#gaMesServicio');
  // la ventana se reutiliza: de esta, solo mientras siga abierta
  const refrescarMes = () => { if (nota?.isConnected) nota.hidden = !mesDelServicio(); };
  box.addEventListener('input', refrescarMes);
  box.addEventListener('change', refrescarMes);
  const gastoId = nuevoId('serviciosPagados');
  const movimientoId = nuevoId('movimientos');
  const boton = box.querySelector('#gaGuardar');
  boton.onclick = async () => {
    const ahora = datos();
    if (previo.boleta && (!esElPrevio() || campo('gaQuien') !== 'propietario')) { aviso('Este gasto es el de la boleta que calculaste: no cambies la propiedad, el servicio ni quién paga. Si te equivocaste, cerrá la ventana y empezá de nuevo.'); return; }
    let armado;
    try {
      const { pagador } = previo;
      armado = armarGasto({
        ...leerCampos(ahora, perfil), ...(pagador ? { cuenta: cuentaDeSuBanco(ahora.cuentas, campo('gaCuenta')) } : {}), gastoId, movimientoId, propiedad: propiedadDe(ahora, campo('gaPropiedad')), monto: numero('gaMonto'),
        aCargo: campo('gaQuien'), periodoCargo: campo('gaMes'), periodoServicio: mesDelServicio(), boletaServicioId: previo.boleta?.id,
      });
      if (pagador) armado = gastoDesdeSuBanco({ armado, gastoId, ...pagador });
    } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => guardarGasto({ gastoId, movimientoId, ...armado, boleta: previo.boleta }), 'Gasto guardado')) cerrarModal();
    else boton.disabled = false;
  };
}

// Un pago repartido entre propiedades de un mismo propietario: se guarda un gasto por propiedad, todos juntos.
function complejoModal(d, perfil) {
  const duenos = d.personas.filter((p) => d.propiedades.some((pr) => pr.ownerId === p.id));
  const box = abrirModal(`
    <div class="section-title mb-12">Pagar servicios de complejo</div>
    <div class="field mb-12"><label for="gcPropietarioBuscar">Propietario</label>${comboPersona('gcPropietario', duenos, '', 'Escribí nombre, apellido o DNI…', 'Ningún propietario con propiedades coincide.')}</div>
    <div class="form-grid">
      ${camposGasto(d, perfil, { monto: 'Monto total', detalle: 'Opcional, por ejemplo: Complejo Mitre 1200' })}
    </div>
    <div id="gcPropiedades" class="mt-12"></div>
    <div class="page-sub mt-8 t-danger" id="gcFalta" role="status"></div>
    ${campoObs}
    ${botonesModal('Guardar pago', 'gcGuardar')}`, true);
  const elegido = box.querySelector('#gcPropietario');
  const lista = box.querySelector('#gcPropiedades');
  // las propiedades marcadas, en el orden de la lista
  const marcadas = () => [...lista.querySelectorAll('[data-casilla]:checked')].map((casilla) => ({ id: casilla.value, monto: lista.querySelector(`[data-monto="${CSS.escape(casilla.value)}"]`) }));
  const refrescarFalta = () => {
    const partes = marcadas();
    const moneda = datos().cuentas.find((c) => c.id === campo('gaCuenta'))?.moneda;
    box.querySelector('#gcFalta').textContent = partes.length ? textoFalta(faltaRepartir(numero('gaMonto'), partes.map((p) => parseFloat(p.monto.value))), moneda) : '';
  };
  // al marcar o cambiar el total se vuelve a dividir en partes iguales (se pierde lo corregido a mano)
  const repartir = () => {
    const partes = marcadas();
    const montos = partesIguales(numero('gaMonto'), partes.length);
    lista.querySelectorAll('[data-monto]').forEach((el) => { el.value = ''; el.disabled = true; });
    partes.forEach((p, i) => { p.monto.disabled = false; p.monto.value = montos[i] || ''; });
    const todas = lista.querySelector('#gcTodas');
    if (todas) todas.checked = partes.length === lista.querySelectorAll('[data-casilla]').length;
    refrescarFalta();
  };
  elegido.addEventListener('change', () => {
    const suyas = elegido.value ? propiedadesDe(elegido.value, datos().propiedades, datos().contratos) : [];
    lista.innerHTML = suyas.length ? `<label class="mb-6 fila al-centro" style="font-weight:700;"><input type="checkbox" id="gcTodas"> Marcar todas</label>
      ${suyas.map(({ propiedad: pr }) => `<div class="mb-6 fila aire al-centro separa">
        <label class="fila al-centro"><input type="checkbox" data-casilla value="${esc(pr.id)}"> ${esc(pr.direccion || 'sin dirección')}</label>
        <input type="number" data-monto="${esc(pr.id)}" aria-label="Parte de ${esc(pr.direccion || 'sin dirección')}" min="0" step="0.01" disabled class="der" style="width:140px;"></div>`).join('')}` : '';
    refrescarFalta();
  });
  lista.addEventListener('change', (e) => {
    if (e.target.id === 'gcTodas') lista.querySelectorAll('[data-casilla]').forEach((c) => { c.checked = e.target.checked; });
    if (e.target.type === 'checkbox') repartir();
  });
  lista.addEventListener('input', (e) => { if (e.target.dataset.monto) refrescarFalta(); });
  box.querySelector('#gaMonto').addEventListener('input', repartir);
  box.querySelector('#gaCuenta').addEventListener('change', refrescarFalta);
  // los ids se piden una sola vez: si se reintenta, son los mismos documentos y no se duplica el pago
  const grupoComplejo = nuevoId('serviciosPagados');
  const ids = new Map();
  const idsDe = (propertyId) => {
    if (!ids.has(propertyId)) ids.set(propertyId, { gastoId: nuevoId('serviciosPagados'), movimientoId: nuevoId('movimientos') });
    return ids.get(propertyId);
  };
  const boton = box.querySelector('#gcGuardar');
  boton.onclick = async () => {
    const ahora = datos();
    let armados;
    try {
      armados = armarGastosComplejo({
        ...leerCampos(ahora, perfil), grupoComplejo, ownerId: elegido.value, total: numero('gaMonto'),
        partes: marcadas().map((p) => ({ propiedad: propiedadDe(ahora, p.id), monto: parseFloat(p.monto.value), ...idsDe(p.id) })),
      });
    } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => guardarGastos(armados), 'Pago guardado')) cerrarModal();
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

// También desde la cuenta corriente de quien lo pagó con su banco.
export async function anularGastoSuelto(d, perfil, g) {
  if (!g || !puedeAnularGasto(g, d.cuentas, perfil) || await frenadoPorCobros(g)) return;
  let liquidado;
  if (!(await intentar(async () => { liquidado = avisoYaLiquidado([{ id: g.movimientoId, tipo: 'egreso', moneda: g.moneda, reparto: [{ titular: 'prop:' + g.ownerId, monto: g.monto }] }], await liquidacionesCon([g.movimientoId]), d.personas); }))) return;
  confirmar(`¿Anular el gasto de ${g.tipo} de ${exacto(g.monto, g.moneda)} (${direccion(d, g.propertyId)})? ${g.pagadoPor ? `También se saca de la cuenta corriente de ${nombreCompleto(d.personas.find((x) => x.id === g.pagadoPor)) || 'quien lo pagó'}.` : `La plata vuelve a ${nombreCuenta(d, perfil, g.cuentaId)}.`}${g.aCargo === 'inquilino' ? ` Deja de sumarse al alquiler de ${periodoLabel(g.periodoCargo).toLowerCase()}.` : ''}${liquidado ? ` ${liquidado}` : ''} Queda registrado como anulado.`,
    async (ticket) => { if (!(await frenadoPorCobros(g))) intentar(() => anularGasto(g, 'Gasto anulado', ticket), 'Gasto anulado'); }, { conMotivo: true });
}

// Un pago de complejo (o de un arreglo) con alguna parte ya liquidada no se anula. Devuelve true (y avisa) si está frenado o no se pudo saber.
export async function frenadoPorLiquidacion(gastos) {
  let liquidaciones;
  try { liquidaciones = (await liquidacionesCon(gastos.map((g) => g.movimientoId))).filter(liquidacionVigente); } catch (e) {
    console.error(e); aviso('No se pudieron revisar las liquidaciones. Revisá la conexión e intentá de nuevo.'); return true;
  }
  if (!liquidaciones.length) return false;
  aviso(`No se anuló nada, y el saldo del propietario no cambia. ${liquidaciones.map((l) => primeroAnular(l, perfilEnUso())).join(' ')}`);
  return true;
}

async function anularComplejo(d, perfil, grupo) {
  const gastos = delGrupo(d, grupo);
  if (!puedeAnularGrupo(d, perfil, gastos) || await frenadoPorLiquidacion(gastos)) return;
  const [g] = gastos;
  confirmar(`¿Anular el pago de ${g.tipo} – ${detalleDelGrupo(g)} de ${exacto(sumaDe(gastos), g.moneda)}? Se anulan juntas las partes de ${gastos.length === 1 ? 'su única propiedad' : `las ${gastos.length} propiedades`} y la plata vuelve a ${nombreCuenta(d, perfil, g.cuentaId)}. Queda registrado como anulado.`,
    async (ticket) => { if (!(await frenadoPorLiquidacion(gastos))) intentar(() => anularGastos(gastos, 'Gasto anulado', ticket), 'Pago anulado'); }, { conMotivo: true });
}

export const acciones = {
  'pagar-complejo': ({ d, perfil }) => { if (d.caja?.fechaArranque) complejoModal(d, perfil); },
  'anular-complejo': ({ d, perfil, ds }) => anularComplejo(d, perfil, ds.id),
  'nuevo-gasto': ({ d, perfil }) => { if (d.caja?.fechaArranque) gastoModal(d, perfil); },
  'anular-gasto': ({ d, perfil, ds }) => anularGastoSuelto(d, perfil, d.gastos?.find((x) => x.id === ds.id)),
};
