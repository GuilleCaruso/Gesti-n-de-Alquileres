// Arreglos: Pendiente → En curso → Arreglado (el trabajo está hecho, no mueve plata). El pago al técnico se registra
// aparte, desde "A pagar": el pago y su movimiento de caja se guardan y se anulan juntos.
import { esc, exacto, fdate, nextPeriodo, periodoLabel, prevPeriodo } from '../../domain/formato.js';
import { anularPago, anularPagoPermitido, armarArreglo, armarPago, arregladosDelMes, arreglosAPagar, arreglosPorEtapa, cambiarEtapa, CAMPOS_PAGO, estadoArreglo, ETAPAS_ABIERTAS, faltaPagar, fechaDePago, liquidacionDelPago, marcarArreglado, motivoDeAnulacion, pagadoAlTecnico, sePuedeAnular, sePuedeBorrar } from '../../domain/arreglos.js';
import { contratoVigente } from '../../domain/consultas.js';
import { cuentasDeGasto, mesesParaCargo, QUIEN_PAGA, SIN_PROPIETARIO } from '../../domain/gastos.js';
import { esAdmin } from '../../domain/permisos.js';
import { actualizar, anularArreglo, anularPagoArreglo, borrar, cambiarArreglo, datos, guardar, guardarPagoArreglo, nuevoId, restaurarArreglo, verArreglos, verLiquidaciones } from '../../services/datos.js';
import { abrirModal, aviso, avisoSinCargos, botonesModal, campo, cerrarModal, confirmar, hoyIso, intentar, numero, periodoActual, perfilEnUso, tildado } from '../base.js';
import { comboPropiedad, fecha, inputFecha } from '../campos.js';
import { rutaCobros, rutaLiquidacion } from '../../domain/rutas.js';
import { linkCuenta, linkPropiedad, linkPropietario, linkRuta } from '../enlaces.js';
import { icon } from '../icons.js';
import { direccion, filtro, frenadoPorCobros, frenadoPorLiquidacion, nombreCuenta, propiedadDe, propietario } from './gastos.js';

const PESTANAS = [['pendientes', 'Pendientes', 'Pendiente'], ['encurso', 'En curso', 'En curso'], ['arreglados', 'Arreglados', 'Arreglado'], ['apagar', 'A pagar', '']];
const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('arreglos')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const encabezado = (boton = '') => `<div class="page-head"><div><h1 class="page-title">Arreglos</h1><div class="page-sub">Pedidos de arreglo de las propiedades.</div></div>${boton}</div>`;
const quienPaga = (a) => (a.pagaQuien === 'inquilino' ? 'Paga el inquilino' : 'Paga el propietario');
const boton = (accion, a, texto) => `<button class="btn btn-sm btn-ghost" data-accion="${accion}" data-id="${esc(a.id)}">${texto}</button>`;

// `tab`: en "A pagar" van los botones de lo que falta pagar; en "Arreglados", anular el pago si no está en una liquidación.
function botonesDe(d, perfil, a, tab) {
  // el que alguna vez tuvo un pago no se borra: se anula
  const borrar = !esAdmin(perfil) ? '' : sePuedeAnular(a) ? boton('anular-arreglo', a, 'Anular arreglo') : boton('borrar-arreglo', a, 'Borrar');
  if (tab === 'apagar') return boton('pagar-arreglo', a, 'Registrar pago') + boton('editar-arreglo', a, 'Editar') + boton('volver-en-curso', a, 'Volver a En curso') + borrar;
  if (tab === 'arreglados') return anularPagoPermitido(a, d.cuentas, perfil) && !liquidacionDelPago(a, d.liquidaciones) ? boton('anular-pago-arreglo', a, 'Anular pago') : '';
  return (a.etapa === 'Pendiente' ? boton('arreglo-en-curso', a, 'En curso') : '') + boton('arreglo-listo', a, 'Arreglado') + boton('editar-arreglo', a, 'Editar') + borrar;
}

function fila(d, perfil, a, tab) {
  const arreglado = a.etapa === 'Arreglado';
  const sub = [esc(a.especialista), quienPaga(a), pagadoAlTecnico(a) ? `pagado el ${fdate(fechaDePago(a))} desde ${linkCuenta(d, a.cuentaId, perfil, nombreCuenta(d, perfil, a.cuentaId))}` : '', esc(a.obs), a.tuvoPago && a.anulado ? `Motivo: ${esc(a.anulado.motivo)}` : ''].filter(Boolean).join(' · ');
  const liquidacion = liquidacionDelPago(a, d.liquidaciones);
  const suya = a.pagaQuien === 'inquilino' ? a.movimientoId && rutaCobros(d, a.contractId, a.periodoCargo) : liquidacion && rutaLiquidacion(d, liquidacion.ownerId, liquidacion.id);
  const estado = arreglado && !a.anulado ? `<div class="cell-sub">${linkRuta(suya, estadoArreglo(a, { liquidaciones: d.liquidaciones, pagos: d.pagos, cargos: d.cargos }))}</div>` : '';
  return `<tr>
    <td class="tnum">${arreglado || !a.anulado ? fdate(arreglado ? a.fechaArreglado : a.fechaAviso) : '—'}</td>
    <td><div class="cell-title">${linkPropiedad(d, a.propertyId, direccion(d, a.propertyId))}</div><div class="cell-sub">${linkPropietario(d, a.ownerId, propietario(d, a.ownerId))}</div></td>
    <td>${esc(a.descripcion)}${a.urgente && !arreglado ? ' <span class="badge badge-danger">urgente</span>' : ''}${a.anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}<div class="cell-sub">${sub}</div>${estado}${!arreglado && !a.anulado ? boton('car-seguir', a, 'Seguir con Carmencita') : ''}</td>
    <td class="num tnum" ${a.anulado ? 'style="text-decoration:line-through; opacity:.6;"' : ''}>${a.costo ? exacto(a.costo, a.moneda) : '—'}</td>
    <td style="text-align:right;">${botonesDe(d, perfil, a, tab)}</td>
  </tr>`;
}

export function vista({ d, perfil, params }) {
  if (d.errorArreglos || d.errorCuentas || d.errorCaja || d.errorLiquidaciones) return encabezado() + vacio('No se pudieron leer los arreglos', 'Revisá la conexión y volvé a entrar.');
  if (!d.arreglos || !d.liquidaciones || !d.listo || !d.cuentasListas || !d.cajaLista || (!d.cargosListos && !d.errorCargos)) return encabezado() + '<div class="empty-state">Cargando…</div>';
  const [tab, , etapa] = PESTANAS.find(([k]) => k === params.get('t')) || PESTANAS[0];
  const periodo = params.get('p') || periodoActual();
  const propertyId = params.get('pr') || '';
  const ownerId = params.get('due') || '';
  const de = (f) => (tab === 'apagar' ? arreglosAPagar(d.arreglos, f) : etapa === 'Arreglado' ? arregladosDelMes(d.arreglos, periodo, f) : arreglosPorEtapa(d.arreglos, etapa, f));
  const todos = de();
  const lista = de({ propertyId, ownerId });
  const pills = PESTANAS.map(([k, l, e]) => {
    const n = e === 'Arreglado' ? '' : ` (${(k === 'apagar' ? arreglosAPagar(d.arreglos) : arreglosPorEtapa(d.arreglos, e)).length})`;
    return `<button class="pill ${tab === k ? 'active' : ''}" data-param="t" data-valor="${k}">${l}${n}</button>`;
  }).join('');
  const mes = etapa !== 'Arreglado' ? '' : `<div class="section-title" style="margin-bottom:12px; display:flex; align-items:center; gap:8px;">Arreglados en
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
      <b>${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
    </div>`;
  const nada = tab === 'apagar' ? 'No falta pagar ningún arreglo' : etapa === 'Arreglado' ? 'No hay arreglos terminados en ' + periodoLabel(periodo) : 'No hay arreglos ' + (etapa === 'Pendiente' ? 'pendientes' : 'en curso');
  return `${encabezado(`<button class="btn btn-primary" data-accion="nuevo-arreglo">${icon('plus')}Nuevo arreglo</button>`)}
    ${d.errorCargos ? avisoSinCargos() : ''}
    <div class="pill-row" style="margin-bottom:14px;">${pills}</div>
    ${mes}
    <div style="display:flex; gap:14px; flex-wrap:wrap; margin-bottom:16px;">
      ${filtro('arreglosPropiedad', 'pr', 'Propiedad', 'Todas', todos.map((a) => a.propertyId), propertyId, (id) => direccion(d, id))}
      ${filtro('arreglosPropietario', 'due', 'Propietario', 'Todos', todos.map((a) => a.ownerId || SIN_PROPIETARIO), ownerId, (id) => propietario(d, id))}
    </div>
    <div class="table-wrap" id="arreglosLista">${lista.length
      ? `<table><thead><tr><th>${ETAPAS_ABIERTAS.includes(etapa) ? 'Aviso' : 'Arreglado'}</th><th>Propiedad</th><th>Arreglo</th><th class="num">Costo</th><th></th></tr></thead><tbody>${lista.map((a) => fila(d, perfil, a, tab)).join('')}</tbody></table>`
      : vacio(nada)}</div>`;
}

export const montar = () => { verArreglos(true); verLiquidaciones(true); };

const opcion = (valor, texto, elegida) => `<option value="${esc(valor)}" ${valor === elegida ? 'selected' : ''}>${esc(texto)}</option>`;
const opciones = (lista, elegida) => lista.map(([v, t]) => opcion(v, t, elegida)).join('');
const MONEDAS = [['ARS', 'Pesos'], ['USD', 'Dólares']];

const campoQuien = (elegido) => `<div class="field"><label for="arQuien">¿Quién paga?</label><select id="arQuien">${opciones(QUIEN_PAGA, elegido)}</select><span class="cell-sub" id="arQuienNota"></span></div>`;
const campoMoneda = (elegida) => `<div class="field"><label for="arMoneda">Moneda</label><select id="arMoneda">${opciones(MONEDAS, elegida)}</select></div>`;
const campoCosto = (valor) => `<div class="field"><label for="arCosto">Costo (sin puntos de miles)</label><input type="number" id="arCosto" min="0" step="0.01" value="${esc(valor || '')}" style="text-align:right;"></div>`;
const campoFechaArreglado = (valor) => `<div class="field"><label for="arFecha">Fecha en que se arregló</label>${inputFecha('arFecha', valor)}</div>`;
const campoEspecialista = (valor) => `<div class="field"><label for="arEspecialista">Especialista</label><input id="arEspecialista" value="${esc(valor || '')}" placeholder="Quién lo hace"></div>`;

// "Inquilino" solo con un contrato activo; con él, el mes al que se le suma (solo al registrar el pago).
function prepararQuien(box, idPropiedad, conMes) {
  const quien = box.querySelector('#arQuien');
  const refrescar = () => {
    const id = idPropiedad();
    const c = id ? contratoVigente(datos().contratos, id) : null;
    quien.querySelector('[value="inquilino"]').disabled = !c;
    if (!c) quien.value = 'propietario';
    box.querySelector('#arQuienNota').textContent = id && !c ? 'Sin contrato activo: lo paga el propietario.' : '';
    if (!conMes) return;
    const mes = box.querySelector('#arMes');
    box.querySelector('#arMesFila').style.display = quien.value === 'inquilino' ? '' : 'none';
    const meses = c ? mesesParaCargo(c, hoyIso()) : [];
    const previo = mes.value;
    mes.innerHTML = opciones(meses.map((m) => [m, periodoLabel(m)]));
    mes.value = meses.includes(previo) ? previo : meses.includes(periodoActual()) ? periodoActual() : meses[0] || '';
  };
  quien.addEventListener('change', refrescar);
  refrescar();
  return refrescar;
}

function arregloModal(d, perfil, anterior) {
  const a = anterior || { etapa: 'Pendiente', moneda: 'ARS', pagaQuien: 'propietario', fechaAviso: hoyIso() };
  const hecho = a.etapa === 'Arreglado';
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:12px;">${anterior ? 'Editar arreglo' : 'Nuevo arreglo'}</div>
    <div class="field" style="margin-bottom:12px;"><label for="arPropiedadBuscar">Propiedad</label>${comboPropiedad('arPropiedad', d.propiedades, d.personas, a.propertyId)}</div>
    <div class="field" style="margin-bottom:12px;"><label for="arDescripcion">Qué hay que arreglar</label><input id="arDescripcion" value="${esc(a.descripcion || '')}"></div>
    <div class="form-grid">
      ${campoEspecialista(a.especialista)}
      <div class="field"><label for="arAviso">Fecha de aviso</label>${inputFecha('arAviso', a.fechaAviso)}</div>
      ${hecho ? campoFechaArreglado(a.fechaArreglado)
    : `<div class="field"><label for="arEtapa">Etapa</label><select id="arEtapa">${opciones(ETAPAS_ABIERTAS.map((e) => [e, e]), a.etapa)}</select></div>`}
      ${campoQuien(a.pagaQuien)}
      ${campoCosto(a.costo)}
      ${campoMoneda(a.moneda)}
    </div>
    <label style="display:flex; gap:8px; align-items:center; margin-top:12px;"><input type="checkbox" id="arUrgente" ${a.urgente ? 'checked' : ''}> Urgente</label>
    <div class="field" style="margin-top:12px;"><label for="arObs">Observaciones</label><input id="arObs" value="${esc(a.obs || '')}" placeholder="Opcional"></div>
    ${botonesModal('Guardar', 'arGuardar')}`, true);
  const elegida = box.querySelector('#arPropiedad');
  elegida.addEventListener('change', prepararQuien(box, () => elegida.value));
  const ok = box.querySelector('#arGuardar');
  ok.onclick = async () => {
    const ahora = datos();
    const actual = anterior && (ahora.arreglos?.find((x) => x.id === anterior.id) || anterior);
    let armado;
    try {
      armado = armarArreglo({
        propiedad: propiedadDe(ahora, campo('arPropiedad')), contratos: ahora.contratos, descripcion: campo('arDescripcion'), especialista: campo('arEspecialista'),
        urgente: tildado('arUrgente'), fechaAviso: fecha('arAviso'), costo: numero('arCosto'), moneda: campo('arMoneda'), pagaQuien: campo('arQuien'),
        etapa: hecho ? 'Arreglado' : campo('arEtapa'), fechaArreglado: hecho ? fecha('arFecha') : '', obs: campo('arObs'), usuario: perfil, hoy: hoyIso(), anterior: actual,
      });
    } catch (e) { aviso(e.message); return; }
    ok.disabled = true;
    if (await intentar(() => guardar('arreglos', anterior?.id || null, armado), 'Arreglo guardado')) cerrarModal();
    else ok.disabled = false;
  };
}

// Deja esos campos como estaban en `a`; los que no tenía, los saca.
const volverA = (a, claves) => cambiarArreglo(a.id, Object.fromEntries(claves.filter((k) => a[k] !== undefined).map((k) => [k, a[k]])), claves.filter((k) => a[k] === undefined));

function listoModal(d, perfil, a) {
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:6px;">Arreglo terminado</div>
    <div class="page-sub" style="margin-bottom:12px;">${esc(a.descripcion)} – ${esc(direccion(d, a.propertyId))}. Queda en "A pagar" hasta registrar el pago al técnico.</div>
    <div class="form-grid">
      ${campoFechaArreglado(hoyIso())}
      ${campoEspecialista(a.especialista)}
      ${campoCosto(a.costo)}
      ${campoMoneda(a.moneda)}
    </div>
    ${botonesModal('Marcar como arreglado', 'arListo')}`, true);
  const ok = box.querySelector('#arListo');
  ok.onclick = async () => {
    const actual = buscarArreglo(datos(), a.id) || a;
    let cambios;
    try {
      cambios = marcarArreglado({ arreglo: actual, fecha: fecha('arFecha'), costo: numero('arCosto'), especialista: campo('arEspecialista'), moneda: campo('arMoneda'), usuario: perfil, hoy: hoyIso() });
    } catch (e) { aviso(e.message); return; }
    ok.disabled = true;
    const deshacer = () => intentar(() => volverA(actual, Object.keys(cambios)), `Volvió a ${actual.etapa === 'Pendiente' ? 'pendiente' : 'en curso'}`);
    if (await intentar(() => actualizar('arreglos', a.id, cambios), 'Arreglo terminado', deshacer)) cerrarModal();
    else ok.disabled = false;
  };
}

function pagoModal(d, perfil, a) {
  const cuentas = cuentasDeGasto(d.cuentas, perfil);
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:6px;">Registrar pago al técnico</div>
    <div class="page-sub" style="margin-bottom:12px;">${esc(a.descripcion)} – ${esc(direccion(d, a.propertyId))}</div>
    <div class="form-grid">
      <div class="field"><label for="arFechaPago">Fecha de pago</label>${inputFecha('arFechaPago', hoyIso())}</div>
      ${campoEspecialista(a.especialista)}
      ${campoCosto(a.costo)}
      ${campoMoneda(a.moneda)}
      <div class="field"><label for="arCuenta">Pagado desde</label><select id="arCuenta">${opciones([['', 'Elegí la cuenta'], ...cuentas.map((c) => [c.id, c.nombre + (c.moneda === 'USD' ? ' (US$)' : '')])])}</select></div>
      ${campoQuien(a.pagaQuien)}
      <div class="field" id="arMesFila" style="display:none;"><label for="arMes">Se le suma al alquiler de</label><select id="arMes"></select></div>
    </div>
    ${botonesModal('Registrar pago', 'arPagar')}`, true);
  prepararQuien(box, () => a.propertyId, true);
  // el id se pide una sola vez: si se reintenta, es el mismo movimiento y no se duplica el pago
  const movimientoId = nuevoId('movimientos');
  const ok = box.querySelector('#arPagar');
  ok.onclick = async () => {
    const ahora = datos();
    const actual = buscarArreglo(ahora, a.id) || a;
    let armado;
    try {
      armado = armarPago({
        arreglo: actual, movimientoId, propiedad: propiedadDe(ahora, actual.propertyId), contratos: ahora.contratos, fecha: fecha('arFechaPago'), costo: numero('arCosto'),
        especialista: campo('arEspecialista'), moneda: campo('arMoneda'), cuenta: ahora.cuentas.find((c) => c.id === campo('arCuenta')), pagaQuien: campo('arQuien'),
        periodoCargo: campo('arMes'), usuario: perfil, fechaArranque: ahora.caja?.fechaArranque, hoy: hoyIso(),
      });
    } catch (e) { aviso(e.message); return; }
    ok.disabled = true;
    if (await intentar(() => guardarPagoArreglo({ arregloId: a.id, movimientoId, ...armado }), 'Pago registrado')) cerrarModal();
    else ok.disabled = false;
  };
}

const buscarArreglo = (d, id) => d.arreglos?.find((x) => x.id === id);

function enCurso({ d, perfil, ds }) {
  const a = buscarArreglo(d, ds.id);
  if (!a || a.etapa !== 'Pendiente' || a.anulado) return;
  const antes = { etapa: a.etapa, historial: a.historial || [] };
  intentar(() => actualizar('arreglos', a.id, cambiarEtapa(a, 'En curso', perfil, hoyIso())), 'Arreglo en curso',
    () => intentar(() => actualizar('arreglos', a.id, antes), 'Volvió a pendiente'));
}

function volverEnCurso({ d, perfil, ds }) {
  const a = buscarArreglo(d, ds.id);
  if (!a || !faltaPagar(a)) return;
  intentar(() => cambiarArreglo(a.id, cambiarEtapa(a, 'En curso', perfil, hoyIso()), ['fechaArreglado']), 'Volvió a En curso',
    () => intentar(() => volverA(a, ['etapa', 'historial', 'fechaArreglado']), 'Arreglo terminado'));
}

function borrarArreglo({ d, ds }) {
  const a = buscarArreglo(d, ds.id);
  if (!esAdmin(perfilEnUso()) || !a || !sePuedeBorrar(a)) return;
  confirmar(`¿Borrar el arreglo "${a.descripcion}" (${direccion(d, a.propertyId)})? Usalo solo si se cargó por error.`, () => {
    const { id, ...copia } = a;
    intentar(() => borrar('arreglos', id), 'Arreglo borrado', () => intentar(() => restaurarArreglo(id, copia), 'Arreglo recuperado'));
  });
}

function anularModal({ d, ds }) {
  const a = buscarArreglo(d, ds.id);
  if (!esAdmin(perfilEnUso()) || !a || !sePuedeAnular(a)) return;
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:6px;">Anular arreglo</div>
    <div class="page-sub" style="margin-bottom:12px;">${esc(a.descripcion)} – ${esc(direccion(d, a.propertyId))}. No mueve plata: su pago ya está anulado. Queda en "Arreglados" como anulado y no se puede volver a cambiar.</div>
    <div class="field"><label for="arMotivo">Motivo de la anulación</label><input id="arMotivo" placeholder="Ej. Cargado por error"></div>
    ${botonesModal('Anular arreglo', 'arAnular')}`);
  const ok = box.querySelector('#arAnular');
  ok.onclick = async () => {
    let motivo;
    try { motivo = motivoDeAnulacion(campo('arMotivo')); } catch (e) { aviso(e.message); return; }
    ok.disabled = true;
    if (await intentar(() => anularArreglo(a.id, motivo), 'Arreglo anulado')) cerrarModal();
    else ok.disabled = false;
  };
}

async function anular({ d, perfil, ds }) {
  const a = buscarArreglo(d, ds.id);
  const frenado = async () => await frenadoPorCobros(a, a.pagaQuien) || frenadoPorLiquidacion([a]);
  if (!a || !anularPagoPermitido(a, d.cuentas, perfil) || await frenado()) return;
  const sale = a.pagaQuien === 'inquilino' ? ` Deja de sumarse al alquiler de ${periodoLabel(a.periodoCargo).toLowerCase()}.` : '';
  confirmar(`¿Anular el pago al técnico del arreglo "${a.descripcion}" de ${exacto(a.costo, a.moneda)} (${direccion(d, a.propertyId)})? La plata vuelve a ${nombreCuenta(d, perfil, a.cuentaId)}.${sale} El arreglo vuelve a "A pagar".`,
    async () => {
      if (!(await frenado())) intentar(() => anularPagoArreglo(a, { cambios: anularPago(a, perfil, hoyIso()), quitar: CAMPOS_PAGO }, 'Pago del arreglo anulado'), 'Pago anulado');
    });
}

export const acciones = {
  'nuevo-arreglo': ({ d, perfil }) => arregloModal(d, perfil),
  'editar-arreglo': ({ d, perfil, ds }) => { const a = buscarArreglo(d, ds.id); if (a && !a.movimientoId && !a.anulado) arregloModal(d, perfil, a); },
  'arreglo-en-curso': enCurso,
  'arreglo-listo': ({ d, perfil, ds }) => {
    const a = buscarArreglo(d, ds.id);
    if (a && a.etapa !== 'Arreglado' && !a.anulado) listoModal(d, perfil, a);
  },
  'volver-en-curso': volverEnCurso,
  'pagar-arreglo': ({ d, perfil, ds }) => {
    const a = buscarArreglo(d, ds.id);
    if (!a || !faltaPagar(a)) return;
    if (!d.caja?.fechaArranque) { aviso('Falta cargar la fecha de arranque de la caja'); return; }
    pagoModal(d, perfil, a);
  },
  'borrar-arreglo': borrarArreglo,
  'anular-arreglo': anularModal,
  'anular-pago-arreglo': anular,
};
