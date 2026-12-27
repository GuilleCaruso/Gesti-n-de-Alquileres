// Cuentas de la familia: gastos personales, no de la oficina ni de una propiedad. Los dueños se descuentan de Honorarios;
// una cuenta corriente tiene un saldo, "Nos debe" o "A favor". La cuenta está en domain/familia.js.
import { conCargos, parteDeCargos } from '../../domain/cargos.js';
import { errorDeMonto, totalesCobro } from '../../domain/cobranzas.js';
import { alquilerParaCargar, compararTexto, idPago, nombreCompleto } from '../../domain/consultas.js';
import {
  alquileresPorCargar, armarAprobacion, armarCarga, CARGAS_CC, conFijo, conGrupo, conMovimiento, conversionDe, cuentaDeSuBanco, cuentasParaDueno, esDueno, ESTADOS_PEDIDO, familiarDe, familiarDelContrato,
  gastadoEnElMes, importadoDelMes, MEDIO_CC, nombreGrupo, pedidosPendientes, puedeAnularRenglon, puedeCancelar, renglonesDe, saldosDe, sinFijo, sinGrupo, textoSaldo, TIPOS_FAMILIAR, TIPOS_RENGLON, totalesPorGrupo, totalPendiente,
} from '../../domain/familia.js';
import { esc, exacto, fdate, nextPeriodo, periodoLabel, prevPeriodo } from '../../domain/formato.js';
import { cuentasDeGasto, validarFecha } from '../../domain/gastos.js';
import { sumaCargos } from '../../domain/negocio.js';
import { esAdmin } from '../../domain/permisos.js';
import { DIA_POR_DEFECTO } from '../../domain/servicios.js';
import { crearCobros, pendiente } from '../../services/cobros.js';
import {
  actualizar, anularImportacion, anularRenglon, aprobarPedido, cerrarPedido, convertirRenglon, crearFamiliar, datos, guardarCarga, importacionesDe, leerDelServidor, nuevoId, verFamilia,
} from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, esperaPagos, hoyIso, intentar, numero, periodoActual, perfilEnUso } from '../base.js';
import { comboPersona, fecha, inputFecha } from '../campos.js';
import { icon } from '../icons.js';
import { cobroPorId } from './cobranzas.js';
import { faltanCargos, notaAlquiler, previoDe } from './cobro-modal.js';
import { importarModal } from './familia-importar.js';
import { anularGastoSuelto, gastoModal } from './gastos.js';
import { verRecibo } from './recibo.js';
import { rutaCuentaCorriente } from '../../domain/rutas.js';
import { botonVolver, linkContrato, linkCuenta, linkLeyendo, linkPropiedad, linkRuta } from '../enlaces.js';
import { navegar } from '../historial.js';

const { registrarCobro, deshacer: deshacerCobro } = crearCobros({ aviso, intentar, confirmar });
const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('personas')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const quien = (d, id) => nombreCompleto(d.personas.find((p) => p.id === id)) || 'Persona sin datos';
const enMonedas = (t) => [t.ARS || !t.USD ? exacto(t.ARS, 'ARS') : null, t.USD ? exacto(t.USD, 'USD') : null].filter(Boolean).join(' + ');
const opciones = (lista, elegida) => lista.map(([v, t]) => `<option value="${esc(v)}" ${v === elegida ? 'selected' : ''}>${esc(t)}</option>`).join('');
const activoDe = (d, id) => { const f = familiarDe(d.familiares, id); if (f?.activo) return f; aviso('Esa cuenta no está activa'); return null; };
const sinArranque = (d) => { if (d.caja?.fechaArranque) return false; aviso('Falta cargar la fecha de arranque de la caja en Configuración'); return true; };

// ---------- pedidos para pagar desde una cuenta reservada ----------
function filaPedido(d, perfil, r, conNombre) {
  const quienPidio = d.equipo.find((u) => u.uid === r.creadoPor)?.nombre;
  const cuenta = d.reservadas[r.cuentaId]?.nombre || d.cuentas.find((c) => c.id === r.cuentaId)?.nombre || 'cuenta del administrador';
  return `<div class="srv-fila" data-pedido="${esc(r.id)}">
    <div class="srv-que"><b>${conNombre ? linkRuta(rutaCuentaCorriente(d, r.personaId), quien(d, r.personaId)) : esc(quien(d, r.personaId))} · ${exacto(r.monto, r.moneda)}</b><span>${esc(r.concepto)} · ${fdate(r.fecha)} · desde ${esc(cuenta)}${quienPidio ? ` · lo pidió ${esc(quienPidio)}` : ''}</span></div>
    <div class="srv-botones">${esAdmin(perfil) ? `<button class="btn btn-sm btn-primary" data-accion="pedido-aprobar" data-id="${esc(r.id)}">Aprobar</button><button class="btn btn-sm" data-accion="pedido-rechazar" data-id="${esc(r.id)}">Rechazar</button>` : '<span class="badge badge-warn">Pendiente de aprobar</span>'}
      ${puedeCancelar(r, perfil) ? `<button class="btn btn-sm" data-accion="pedido-cancelar" data-id="${esc(r.id)}">Cancelar pedido</button>` : ''}</div></div>`;
}
// En Inicio (administrador) y en la pantalla de las cuentas. Sin pedidos no aparece.
export function avisoPedidos(d, perfil, id, personaId) {
  if (d.errorFamilia) return `<div class="note-banner" id="${id}">${icon('alert')}<div>No se pudieron leer los pedidos de pago de la familia. Revisá la conexión y volvé a entrar.</div></div>`;
  const lista = pedidosPendientes(d.pedidosFamilia).filter((r) => !personaId || r.personaId === personaId);
  if (!lista.length) return '';
  return `<section class="card card-pad srv-tarjeta" id="${id}"><div class="ini-cab"><h2 class="section-title">Pagos para aprobar (${lista.length})</h2></div>${lista.map((r) => filaPedido(d, perfil, r, !personaId)).join('')}</section>`;
}
// Junto a la caja: lo pedido todavía no salió de ninguna cuenta.
export function textoPorAprobar(d) {
  const t = totalPendiente(d.pedidosFamilia);
  return t.ARS || t.USD ? `Pendiente de aprobar: ${enMonedas(t)}` : '';
}

// ---------- pantalla ----------
const encabezado = (titulo, sub, botones = '') => `<div class="page-head"><div><h1 class="page-title">${titulo}</h1><div class="page-sub">${sub}</div></div>${botones ? `<div style="display:flex; gap:8px; flex-wrap:wrap;">${botones}</div>` : ''}</div>`;
const tipoTexto = (f) => TIPOS_FAMILIAR.find(([k]) => k === f.tipo)?.[1] || '';

function lista(d, perfil) {
  const saldo = (f) => {
    if (esDueno(f)) return esAdmin(perfil) ? `<span class="tnum">${enMonedas(gastadoEnElMes(f.id, d.familiaRenglones, periodoActual()))}</span><div class="cell-sub">este mes</div>` : '';
    const s = saldosDe(renglonesDe(f.id, d.familiaRenglones, d.familiaImportaciones));
    return ['ARS', 'USD'].filter((m) => s[m] || (m === 'ARS' && !s.USD)).map((m) => `<div class="tnum">${textoSaldo(s[m], m)}</div>`).join('');
  };
  const filas = d.familiares.slice().sort((a, b) => Number(b.activo) - Number(a.activo) || compararTexto(quien(d, a.id), quien(d, b.id)));
  return `${encabezado('Cuentas de la familia', 'Gastos personales: no son de la oficina ni de una propiedad.', esAdmin(perfil) ? `<button class="btn btn-primary" data-accion="familia-alta">${icon('plus')}Agregar persona</button>` : '')}
    ${avisoPedidos(d, perfil, 'familiaPedidos')}
    <div class="table-wrap" id="familiaLista">${filas.length ? `<table><thead><tr><th>Persona</th><th>Tipo</th><th class="num">Cuenta</th><th></th></tr></thead><tbody>${filas.map((f) => `<tr class="clickable" data-nav="/familia/${esc(f.id)}">
      <td class="cell-title">${esc(quien(d, f.id))}${f.activo ? '' : ' <span class="badge badge-neutral">inactiva</span>'}</td><td>${tipoTexto(f)}</td><td class="num">${saldo(f)}</td>
      <td class="row-actions">${f.activo ? `<button class="btn btn-sm btn-primary" data-accion="familia-cargar" data-id="${esc(f.id)}">Cargar gasto</button>` : ''}</td></tr>`).join('')}</tbody></table>`
      : vacio('Todavía no hay ninguna cuenta', esAdmin(perfil) ? 'Tocá <b>Agregar persona</b> para dar de alta la primera.' : 'Las da de alta el administrador.')}</div>`;
}

const nombreCuentaDe = (d, r) => (['suBancoNuestro', 'suyo'].includes(r.tipo) ? 'Su banco' : !r.cuentaId ? '' : d.cuentas.find((c) => c.id === r.cuentaId)?.nombre || d.reservadas[r.cuentaId]?.nombre || 'otra cuenta');
function estadoFila(r) {
  if (r.anulado) return '<span class="badge badge-neutral">anulado</span>';
  if (r.estado && r.estado !== 'aprobado') return `<span class="badge badge-${r.estado === 'pendiente' ? 'warn' : 'neutral'}">${ESTADOS_PEDIDO[r.estado]}</span>${r.resuelto?.motivo ? `<div class="cell-sub">${esc(r.resuelto.motivo)}</div>` : ''}`;
  if (r.resuelto) return '<span class="badge badge-ok">Aprobado</span>';
  if (r.yaImportado) return '<div class="cell-sub">Ya estaba en la planilla importada: no suma de nuevo</div>';
  return '';
}
const noSuma = (r) => r.anulado || r.yaImportado || (r.estado && r.estado !== 'aprobado');

function filaRenglon(d, perfil, f, r) {
  const signo = TIPOS_RENGLON[r.tipo].signo;
  const pasaA = conversionDe(r, perfil);
  const contrato = d.contratos.find((c) => c.id === r.contractId);
  const concepto = r.gastoId ? linkLeyendo('propiedadDelGasto', r.gastoId, r.concepto) : contrato ? linkPropiedad(d, contrato.propertyId, r.concepto) : esc(r.concepto);
  const sub = [TIPOS_RENGLON[r.tipo].texto, r.contractId && r.periodo ? `${linkContrato(d, contrato, `N° ${contrato?.numero || '—'}`)}, ${periodoLabel(r.periodo).toLowerCase()}` : '', r.importado ? 'importado' : ''].filter(Boolean).join(' · ');
  return `<tr>
    <td class="tnum">${r.fecha ? fdate(r.fecha) : '<span class="cell-sub">sin fecha</span>'}</td>
    <td><div class="cell-title">${concepto}</div><div class="cell-sub">${esDueno(f) ? r.importado ? 'importado' : '' : sub}</div>${estadoFila(r)}</td>
    <td>${esc(r.grupo ? nombreGrupo(f, r.grupo) : '')}</td>
    <td>${linkCuenta(d, r.cuentaId, perfil, nombreCuentaDe(d, r))}</td>
    <td class="num tnum" ${noSuma(r) ? 'style="text-decoration:line-through; opacity:.6;"' : ''}>${signo < 0 ? '− ' : ''}${exacto(r.monto, r.moneda)}${signo === 0 && !esDueno(f) ? '<div class="cell-sub">no suma</div>' : ''}</td>
    <td class="row-actions">${puedeCancelar(r, perfil) ? `<button class="btn btn-sm btn-ghost" data-accion="pedido-cancelar" data-id="${esc(r.id)}">Cancelar pedido</button>` : ''}
      ${pasaA ? `<button class="btn btn-sm btn-ghost" data-accion="familia-convertir" data-id="${esc(r.id)}" data-persona="${esc(f.id)}">${pasaA === 'informativo' ? 'Pasar a informativo' : 'Pasar a deuda'}</button>` : ''}
      ${puedeAnularRenglon(r, perfil) ? `<button class="btn btn-sm btn-ghost" data-accion="familia-anular" data-id="${esc(r.id)}">Anular</button>` : ''}</td></tr>`;
}

function alquileres(d, f) {
  if (esperaPagos(d) || !d.cargosListos) return '';
  const meses = alquileresPorCargar(f.id, d, hoyIso());
  if (!meses.length) return '';
  return `<div class="section-title" style="margin-bottom:8px;">Alquileres sin cobrar</div><div class="card card-pad" id="familiaAlquileres" style="margin-bottom:20px;">${meses.map(({ contrato, cobro }) => `<div class="srv-fila"><div class="srv-que"><b>${linkPropiedad(d, contrato.propertyId)}</b>
    <span>${periodoLabel(cobro.periodo)} · ${linkContrato(d, contrato, `N° ${contrato.numero || '—'}`)} · falta ${exacto(totalesDe(cobro).saldo, cobro.moneda)}</span></div>
    ${f.activo ? `<button class="btn btn-sm btn-primary" data-accion="cargar-a-cuenta" data-id="${esc(cobro.id)}" data-p="${cobro.periodo}">Cargar a su cuenta corriente</button>` : ''}</div>`).join('')}</div>`;
}

function importadas(d, perfil, f) {
  const suyas = d.familiaImportaciones.filter((x) => x.personaId === f.id);
  if (!esAdmin(perfil) || !suyas.length) return '';
  return `<div class="section-title" style="margin:20px 0 8px;">Planillas importadas</div><div class="card card-pad" id="familiaImportadas">${suyas.map((x) => `<div class="srv-fila"><div class="srv-que"><b>${esc(x.archivo || 'Planilla')}</b><span>${x.filas.length} renglones, en ${x.moneda === 'USD' ? 'dólares' : 'pesos'}</span></div>
    ${x.anulado ? '<span class="badge badge-neutral">deshecha</span>' : `<button class="btn btn-sm" data-accion="familia-deshacer-importacion" data-id="${esc(x.id)}">Deshacer importación</button>`}</div>`).join('')}</div>`;
}

function detalle(d, perfil, f, params) {
  const todos = renglonesDe(f.id, d.familiaRenglones, d.familiaImportaciones);
  const periodo = params.get('p') || periodoActual();
  const g = params.get('g') || '';
  const delMes = todos.filter((r) => r.mes === periodo && (!g || nombreGrupo(f, r.grupo) === g));
  const s = saldosDe(todos);
  const grupos = totalesPorGrupo(f, todos);
  const cc = !esDueno(f);
  const saldos = ['ARS', 'USD'].filter((m) => m === 'ARS' || todos.some((r) => r.moneda === m)).map((m) => `<div class="stat-tile" id="familiaSaldo${m}"><div class="stat-value tnum">${textoSaldo(s[m], m)}</div><div class="stat-label">Saldo en ${m === 'USD' ? 'dólares' : 'pesos'}</div></div>`).join('');
  const boton = (accion, texto) => `<button class="btn" data-accion="${accion}" data-id="${esc(f.id)}">${texto}</button>`;
  return `${botonVolver(d, '/familia')}
    ${encabezado(esc(quien(d, f.id)), `${tipoTexto(f)}${f.activo ? '' : ' · inactiva'}`, `${f.activo ? `<button class="btn btn-primary" data-accion="familia-cargar" data-id="${esc(f.id)}">${icon('plus')}Cargar gasto</button>${boton('familia-grupos', 'Grupos')}${boton('familia-fijos', 'Gastos fijos')}` : ''}
      ${esAdmin(perfil) ? `${cc && f.activo ? boton('familia-importar', 'Importar planilla') : ''}${boton('familia-activa', f.activo ? 'Desactivar' : 'Activar')}` : ''}`)}
    ${avisoPedidos(d, perfil, 'familiaPedidos', f.id)}
    ${cc ? `<div class="stat-grid">${saldos}</div>` : esAdmin(perfil) ? `<div class="stat-grid"><div class="stat-tile" id="familiaMes"><div class="stat-value tnum">${enMonedas(gastadoEnElMes(f.id, d.familiaRenglones, periodo))}</div><div class="stat-label">Gastado en ${periodoLabel(periodo).toLowerCase()}</div></div></div>` : ''}
    ${cc ? alquileres(d, f) : ''}
    ${cc && grupos.length ? `<div class="section-title" style="margin-bottom:8px;">Total por grupo</div><div class="table-wrap" id="familiaGrupos" style="margin-bottom:20px;"><table><thead><tr><th>Grupo</th><th class="num">Saldo</th><th class="num">Solo informativo</th></tr></thead><tbody>
      ${grupos.map((x) => `<tr><td>${esc(x.nombre)}</td><td class="num tnum">${['ARS', 'USD'].filter((m) => x[m] || (m === 'ARS' && !x.USD)).map((m) => textoSaldo(x[m], m)).join('<br>')}</td><td class="num tnum">${x.informativo.ARS || x.informativo.USD ? enMonedas(x.informativo) : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="section-title" style="margin-bottom:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">Detalle de
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button><b>${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
      ${grupos.length > 1 || g ? `<label class="orden-wrap" style="margin-left:auto;"><span>Grupo</span><select id="familiaFiltro" data-filtro="g"><option value="">Todos</option>${opciones(grupos.map((x) => [x.nombre, x.nombre]), g)}</select></label>` : ''}</div>
    <div class="table-wrap" id="familiaDetalle">${delMes.length ? `<table><thead><tr><th>Fecha</th><th>Concepto</th><th>Grupo</th><th>Cuenta</th><th class="num">Monto</th><th></th></tr></thead><tbody>${delMes.map((r) => filaRenglon(d, perfil, f, r)).join('')}</tbody></table>`
      : vacio(`No hay nada en ${periodoLabel(periodo).toLowerCase()}`)}</div>
    ${importadas(d, perfil, f)}`;
}

export function vista({ d, perfil, id, params }) {
  if (d.errorFamilia || d.errorFamiliaRenglones || d.errorCuentas) return encabezado('Cuentas de la familia', '') + vacio('No se pudieron leer las cuentas de la familia', 'Revisá la conexión y volvé a entrar.');
  if (!d.listo || !d.familiaLista || !d.cuentasListas || !d.familiaRenglones || !d.familiaImportaciones) return encabezado('Cuentas de la familia', '') + '<div class="empty-state">Cargando…</div>';
  if (!id) return lista(d, perfil);
  const f = familiarDe(d.familiares, id);
  return f ? detalle(d, perfil, f, params) : botonVolver(d, '/familia') + encabezado('Cuentas de la familia', '') + vacio('No se encontró la cuenta');
}
export const montar = () => verFamilia(true);

// ---------- cargar ----------
const campoGrupo = (f, id, elegido) => ((f.grupos || []).length ? `<div class="field"><label for="${id}">Grupo</label><select id="${id}">${opciones([['', 'Sin grupo'], ...f.grupos.map((g) => [g.id, g.nombre])], elegido || '')}</select></div>` : '');
const MONEDAS = [['ARS', 'Pesos'], ['USD', 'Dólares']];

// `previo`: { concepto, grupo, fijo: { fijoId, periodoFijo } } al pagar un gasto fijo desde "Servicios para pagar".
export function cargaModal(perfil, f, previo = {}) {
  const d = datos();
  const dueno = esDueno(f);
  const cuentas = () => (dueno ? cuentasParaDueno(datos().cuentas, datos().reservadas, perfil) : cuentasDeGasto(datos().cuentas, perfil));
  const cargas = previo.fijo ? CARGAS_CC.filter(([k]) => ['pagamos', 'suyo'].includes(k)) : CARGAS_CC;
  const box = abrirModal(`<div class="section-title" style="margin-bottom:4px;">Cargar gasto</div><div class="page-sub" style="margin-bottom:12px;">${esc(quien(d, f.id))}${previo.fijo ? ` — ${periodoLabel(previo.fijo.periodoFijo).toLowerCase()}` : ''}</div>
    <div class="form-grid">
      ${dueno ? '' : `<div class="field field-ancho"><label for="faTipo">Qué fue</label><select id="faTipo">${opciones(cargas, 'pagamos')}</select></div>`}
      <div class="field"><label for="faConcepto">Concepto</label><input id="faConcepto" maxlength="200" value="${esc(previo.concepto || '')}"></div>
      <div class="field"><label for="faMonto">Monto (sin puntos de miles)</label><input type="number" id="faMonto" min="0" step="0.01" style="text-align:right;"></div>
      <div class="field"><label for="faFecha">Fecha</label>${inputFecha('faFecha', hoyIso())}</div>
      <div class="field" id="faCuentaFila"><label for="faCuenta" id="faCuentaTitulo">Pagado desde</label><select id="faCuenta">${opciones([['', 'Elegí la cuenta'], ...cuentas().map((c) => [c.id, c.nombre + (c.moneda === 'USD' ? ' (US$)' : '') + (c.pideAprobar ? ' – la aprueba el administrador' : '')])])}</select></div>
      ${dueno ? '' : `<div class="field" id="faMonedaFila"><label for="faMoneda">Moneda</label><select id="faMoneda">${opciones(MONEDAS, 'ARS')}</select></div>`}
      ${campoGrupo(f, 'faGrupo', previo.grupo)}
    </div>
    <div class="page-sub" id="faNota" role="status" style="margin-top:10px;"></div>
    ${botonesModal('Guardar', 'faGuardar')}`, true);
  const boton = box.querySelector('#faGuardar');
  const NOTAS = { pagamos: 'Sale de esa cuenta y sube lo que nos debe.', transferencia: 'Entra a esa cuenta y baja lo que nos debe.', suBancoNuestro: 'Baja lo que nos debe. No mueve ninguna cuenta nuestra: es un gasto nuestro y se descuenta de honorarios.',
    suBancoPropiedad: 'Baja lo que nos debe y entra en la liquidación del propietario. En el paso siguiente elegís la propiedad.', suyo: 'Queda anotado. No cambia lo que nos debe.', informativo: 'Se muestra con su importe y no suma. El administrador lo puede pasar a deuda.' };
  const elegida = () => cuentas().find((c) => c.id === campo('faCuenta'));
  const tipo = () => (dueno ? 'dueno' : campo('faTipo'));
  const refrescar = () => {
    const pide = !!elegida()?.pideAprobar;
    boton.textContent = tipo() === 'suBancoPropiedad' ? 'Continuar' : pide ? 'Enviar pedido' : 'Guardar';
    box.querySelector('#faNota').textContent = dueno ? (pide ? 'No sale plata hasta que el administrador lo apruebe.' : '') : NOTAS[tipo()] || '';
    if (dueno) return;
    const conCuenta = ['pagamos', 'transferencia'].includes(tipo());
    box.querySelector('#faCuentaFila').style.display = conCuenta ? '' : 'none';
    box.querySelector('#faMonedaFila').style.display = conCuenta || tipo() === 'suBancoPropiedad' ? 'none' : '';
    box.querySelector('#faCuentaTitulo').textContent = tipo() === 'transferencia' ? 'Cuenta donde entró' : 'Pagado desde';
  };
  box.querySelectorAll('#faTipo, #faCuenta').forEach((el) => { el.onchange = refrescar; });
  refrescar();
  const id = nuevoId('familiaRenglones');
  boton.onclick = async () => {
    const ahora = datos();
    const familiar = familiarDe(ahora.familiares, f.id);
    if (tipo() === 'suBancoPropiedad') { gastoModal(ahora, perfil, { pagador: { familiar, grupo: campo('faGrupo') }, monto: numero('faMonto') || '', obs: campo('faConcepto'), fecha: fecha('faFecha') }); return; }
    let armada;
    try {
      armada = armarCarga({
        id, familiar, persona: ahora.personas.find((p) => p.id === f.id), tipo: tipo(), concepto: campo('faConcepto'), grupo: campo('faGrupo'), monto: numero('faMonto'), moneda: campo('faMoneda'), cuenta: elegida(),
        cuentas: ahora.cuentas, fecha: fecha('faFecha'), usuario: perfil, fechaArranque: ahora.caja?.fechaArranque, hoy: hoyIso(), fijo: previo.fijo,
      });
    } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => guardarCarga(id, armada), armada.renglon.estado === 'pendiente' ? 'Pedido enviado: lo tiene que aprobar el administrador' : 'Guardado')) cerrarModal();
    else boton.disabled = false;
  };
}

// ---------- alquiler a la cuenta corriente ----------
const totalesDe = (p) => totalesCobro({ alquiler: p.importe, expensas: p.expensas || 0, servicios: p.servicios || 0, cargos: sumaCargos(p), pagadoYa: p.estado === 'Parcial' ? p.pagado || 0 : 0 });

// Carga lo que falta del mes: queda cobrado sin que entre plata, y sube lo que nos debe por el mismo importe.
// Sin cobros, el alquiler del mes se puede corregir acá; el importe guardado cambia recién al confirmar.
async function alquilerModal(d, perfil, id, periodo) {
  if (faltanCargos(d) || sinArranque(d)) return;
  const mes = cobroPorId(d, id, periodo);
  const contrato = d.contratos.find((c) => c.id === mes?.contractId);
  const familiar = familiarDelContrato(d.familiares, contrato);
  if (!mes || !familiar || mes.estado === 'Pagado' || mes.deudaCerrada) { aviso('Ese mes ya no se puede cargar a su cuenta corriente'); return; }
  const mon = contrato.moneda || 'ARS';
  if ((mes.moneda || mon) !== mon) { aviso('La moneda de este cobro no es la del contrato: revisala antes de cargarlo'); return; }
  // lo que ya venía como deuda en la planilla no se suma otra vez: hay que saberlo antes de confirmar
  let importaciones;
  try { importaciones = await importacionesDe(familiar.id); } catch (e) {
    console.error(e); aviso('No se pudo revisar la planilla importada. Revisá la conexión e intentá de nuevo.'); return;
  }
  const alquiler = alquilerParaCargar(contrato, mes);
  const p = { ...mes, importe: alquiler.importe };
  const escrito = () => (alquiler.editable ? Math.round(numero('ccAlq') * 100) / 100 : p.importe);
  const totales = () => totalesDe({ ...p, importe: escrito() });
  const yaEsta = importadoDelMes(familiar.id, { contractId: contrato.id, periodo, moneda: mon }, importaciones);
  const pr = d.propiedades.find((x) => x.id === contrato.propertyId);
  const box = abrirModal(`<div class="section-title" style="margin-bottom:6px;">Cargar a su cuenta corriente</div>
    <div class="page-sub" style="margin-bottom:12px;">${esc(pr?.direccion || 'sin dirección')} — ${esc(quien(d, familiar.id))} — ${periodoLabel(periodo)}</div>
    ${alquiler.guardado === null ? '' : `<div class="note-banner warn" id="ccGuardado" style="margin-bottom:12px;">${icon('alert')}<div>Este mes estaba guardado con ${exacto(alquiler.guardado, mon)}. El contrato dice ${exacto(p.importe, mon)}.</div></div>`}
    ${alquiler.editable ? `<div class="field" style="margin-bottom:12px;"><label for="ccAlq">Alquiler del mes${mon === 'USD' ? ' (dólares)' : ''}</label><input type="number" id="ccAlq" min="0" step="any" value="${p.importe}" style="text-align:right;"><span class="cell-sub" id="ccAlqNota"></span></div>` : ''}
    <div style="margin-bottom:12px;">El mes queda cobrado por <b class="tnum" id="ccMonto"></b><span id="ccDetalle"></span> y no entra plata a ninguna cuenta. Lo que nos debe sube <b class="tnum" id="ccDeuda"></b>.</div>
    ${yaEsta ? `<div class="note-banner warn" id="ccYaEsta" style="margin-bottom:12px;">${icon('alert')}<div>Este alquiler ya está en la planilla importada por ${exacto(yaEsta.monto, mon)}. Se marca solo el cobro: la deuda no se suma de nuevo.</div></div>` : ''}
    <div class="form-grid"><div class="field"><label for="ccFecha">Fecha</label>${inputFecha('ccFecha', hoyIso())}</div>${campoGrupo(familiar, 'ccGrupo')}</div>
    ${botonesModal('Cargar a su cuenta', 'ccOk')}`);
  const refrescar = () => {
    const { total, saldo } = totales();
    const otros = [['expensas', p.expensas], ['servicios', p.servicios], ['reintegros', sumaCargos(p)]].filter(([, n]) => n);
    const partes = otros.length ? [['alquiler', escrito()], ...otros].map(([que, n]) => `${que} ${exacto(n, mon)}`).join(' + ') : '';
    const detalle = [partes, saldo < total ? `ya pagó ${exacto(total - saldo, mon)}` : ''].filter(Boolean).join('; ');
    box.querySelector('#ccMonto').textContent = exacto(total, mon);
    box.querySelector('#ccDetalle').textContent = detalle && ` (${detalle})`;
    box.querySelector('#ccDeuda').textContent = exacto(yaEsta ? 0 : saldo, mon);
    if (alquiler.editable) box.querySelector('#ccAlqNota').textContent = notaAlquiler(escrito(), contrato, p);
  };
  box.querySelector('#ccAlq')?.addEventListener('input', refrescar);
  refrescar();
  // lo que se vio al abrir: si cambió el mes o el contrato, se vuelve a mirar
  const visto = (cobro, c) => JSON.stringify([totalesDe(cobro), alquilerParaCargar(c, cobro)]);
  const boton = box.querySelector('#ccOk');
  boton.onclick = async () => {
    const ahora = datos();
    if (faltanCargos(ahora)) return;
    const igual = cobroPorId(ahora, id, periodo);
    const contratoAhora = ahora.contratos.find((c) => c.id === contrato.id);
    if (!igual || !contratoAhora || visto(igual, contratoAhora) !== visto(mes, contrato)) { aviso('Este cobro cambió mientras tanto. Cerrá la ventana y volvé a abrirlo.'); return; }
    const fechaPago = fecha('ccFecha');
    const importe = escrito();
    // antes que el monto: acá no se escribe cuánto se cobra
    if (alquiler.editable && importe <= 0) { aviso('Revisá el alquiler del mes'); return; }
    const { base, saldo: falta } = totales();
    const saldo = Math.round(falta * 100) / 100;
    const error = errorDeMonto({ monto: saldo, alquiler: importe, soloCargos: p.soloCargos, cantidadCobros: (p.cobros || []).length, saldoAntes: saldo, moneda: mon });
    if (error) { aviso(error); return; }
    let cuenta;
    try { validarFecha(fechaPago, ahora.caja?.fechaArranque, hoyIso(), 'del cobro'); cuenta = cuentaDeSuBanco(ahora.cuentas, mon); } catch (e) { aviso(e.message); return; }
    const guardado = ahora.pagos.find((x) => x.id === id) || null;
    const pagadoYa = p.estado === 'Parcial' ? p.pagado || 0 : 0;
    const aCargos = parteDeCargos({ monto: saldo, base, cargos: sumaCargos(p), pagadoYa, cobros: p.cobros });
    // cómo vuelve el mes al deshacer; si no había nada guardado, con el alquiler que mostraba
    const prev = previoDe(guardado, contrato) || { ...pendiente(), importe: mes.importe };
    const cobros = [...(p.cobros || []), { fecha: fechaPago, monto: saldo, medio: MEDIO_CC, ...(aCargos ? { cargos: aCargos } : {}), ...(prev.importe !== importe ? { importeAntes: prev.importe } : {}) }];
    const registro = {
      contractId: contrato.id, periodo, importe, vencimiento: p.vencimiento, moneda: mon, expensas: p.expensas || 0, servicios: p.servicios || 0,
      estado: 'Pagado', pagado: cobros.reduce((s, x) => s + Math.round(x.monto * 100), 0) / 100, fechaPago, medio: MEDIO_CC, cobros,
    };
    boton.disabled = true;
    const ok = await registrarCobro({
      d: ahora, perfil, contrato, propiedad: pr, cobro: p, guardado, prev, registro, id: idPago(contrato.id, periodo), monto: saldo, aCargos, cargos: conCargos({ ...p, cargos: undefined }, ahora.cargos).cargos || [], cuenta,
      familia: { familiar, grupo: campo('ccGrupo') }, mensaje: 'Cargado a su cuenta corriente',
    });
    if (!ok) { boton.disabled = false; return; }
    cerrarModal();
    verRecibo(ahora, { ...p, ...registro, id }, { monto: saldo, previo: pagadoYa, cuentaCorriente: true });
  };
}

// ---------- alta, grupos y gastos fijos ----------
function altaModal(d) {
  const libres = d.personas.filter((p) => !familiarDe(d.familiares, p.id));
  const box = abrirModal(`<div class="section-title" style="margin-bottom:6px;">Agregar persona</div>
    <div class="page-sub" style="margin-bottom:12px;">Tiene que estar cargada en <b>Personas</b>. El tipo no se puede cambiar después.</div>
    <div class="field" style="margin-bottom:12px;"><label for="alPersonaBuscar">Persona</label>${comboPersona('alPersona', libres, '', 'Escribí nombre, apellido o DNI…', 'Nadie coincide. Si es nueva, cargala antes en Personas.')}</div>
    <div class="field"><label for="alTipo">Tipo de cuenta</label><select id="alTipo">${opciones([['', 'Elegí el tipo'], ...TIPOS_FAMILIAR])}</select>
      <span class="cell-sub"><b>Dueño</b>: lo que se le paga se descuenta de honorarios. <b>Cuenta corriente</b>: lleva un saldo de lo que nos debe.</span></div>
    ${botonesModal('Agregar', 'alOk')}`);
  const boton = box.querySelector('#alOk');
  boton.onclick = async () => {
    const [persona, tipo] = [campo('alPersona'), campo('alTipo')];
    if (!persona) { aviso('Elegí la persona'); return; }
    if (!tipo) { aviso('Elegí el tipo de cuenta'); return; }
    if (!datos().cuentasListas) { aviso('Todavía no se pudieron leer las cuentas. Intentá de nuevo.'); return; }
    boton.disabled = true;
    if (await intentar(() => crearFamiliar(persona, tipo), 'Persona agregada')) { cerrarModal(); navegar(`/familia/${persona}`); } else boton.disabled = false;
  };
}

// Cada cambio se guarda en el momento y la ventana se vuelve a dibujar.
async function guardarLista(f, armar, mensaje, reabrir) {
  let cambios;
  try { cambios = armar(familiarDe(datos().familiares, f.id)); } catch (e) { aviso(e.message); return; }
  if (await intentar(() => actualizar('familiares', f.id, cambios), mensaje)) reabrir({ ...f, ...cambios });
}

function gruposModal(f) {
  const box = abrirModal(`<div class="section-title" style="margin-bottom:12px;">Grupos de ${esc(quien(datos(), f.id))}</div>
    <div id="grLista">${(f.grupos || []).map((g) => `<div class="srv-modal-fila"><input data-grupo="${esc(g.id)}" aria-label="Nombre del grupo" maxlength="60" value="${esc(g.nombre)}"><button class="btn btn-sm" data-guardar="${esc(g.id)}">Guardar nombre</button><button class="btn btn-sm btn-ghost" data-sacar="${esc(g.id)}">Sacar</button></div>`).join('') || '<div class="cell-sub">Todavía no hay grupos. Por ejemplo: Personal.</div>'}</div>
    <div class="srv-modal-fila"><input id="grNuevo" aria-label="Nombre del grupo nuevo" maxlength="60" placeholder="Nombre del grupo nuevo"><button class="btn btn-sm btn-primary" id="grAgregar">${icon('plus')}Agregar</button></div>
    <div style="display:flex; justify-content:flex-end; margin-top:16px;"><button class="btn" data-cerrar>Listo</button></div>`);
  const cambiar = (id, nombre) => guardarLista(f, (x) => ({ grupos: conGrupo(x.grupos || [], { id, nombre }) }), 'Grupo guardado', gruposModal);
  box.querySelector('#grAgregar').onclick = () => cambiar(nuevoId('familiares'), campo('grNuevo'));
  box.querySelectorAll('[data-guardar]').forEach((b) => { b.onclick = () => cambiar(b.dataset.guardar, box.querySelector(`[data-grupo="${CSS.escape(b.dataset.guardar)}"]`).value); });
  box.querySelectorAll('[data-sacar]').forEach((b) => {
    b.onclick = () => guardarLista(f, (x) => ({ grupos: sinGrupo(x, b.dataset.sacar, renglonesDe(f.id, datos().familiaRenglones, datos().familiaImportaciones)) }), 'Grupo sacado', gruposModal);
  });
}

function fijosModal(f) {
  const activos = (f.fijos || []).filter((x) => x.activo);
  const box = abrirModal(`<div class="section-title" style="margin-bottom:4px;">Gastos fijos de ${esc(quien(datos(), f.id))}</div>
    <div class="page-sub" style="margin-bottom:12px;">Los de todos los meses: avisan en "Servicios para pagar" desde el día elegido.</div>
    <div id="fiLista">${activos.map((x) => `<div class="srv-fila"><div class="srv-que"><b>${esc(x.concepto)}</b><span>avisa el día ${x.dia}${x.grupo ? ` · ${esc(nombreGrupo(f, x.grupo))}` : ''}</span></div><button class="btn btn-sm btn-ghost" data-sacar="${esc(x.id)}">Sacar</button></div>`).join('') || '<div class="cell-sub">Todavía no hay ninguno.</div>'}</div>
    <div class="divider"></div>
    <div class="form-grid"><div class="field"><label for="fiConcepto">Concepto</label><input id="fiConcepto" maxlength="200" placeholder="Por ejemplo: Seguro del auto"></div>
      <div class="field"><label for="fiDia">Día de aviso (1 a 28)</label><input type="number" id="fiDia" min="1" max="28" value="${DIA_POR_DEFECTO}"></div>${campoGrupo(f, 'fiGrupo')}</div>
    <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:16px;"><button class="btn" data-cerrar>Listo</button><button class="btn btn-primary" id="fiAgregar">${icon('plus')}Agregar</button></div>`);
  box.querySelector('#fiAgregar').onclick = () => guardarLista(f, (x) => ({ fijos: conFijo(x.fijos || [], { id: nuevoId('familiares'), concepto: campo('fiConcepto'), dia: numero('fiDia'), grupo: campo('fiGrupo') }, hoyIso()) }), 'Gasto fijo agregado', fijosModal);
  box.querySelectorAll('[data-sacar]').forEach((b) => { b.onclick = () => guardarLista(f, (x) => ({ fijos: sinFijo(x.fijos || [], b.dataset.sacar) }), 'Ya no avisa', fijosModal); });
}

// ---------- pedidos ----------
const pedido = (d, id) => { const r = pedidosPendientes(d.pedidosFamilia).find((x) => x.id === id); if (!r) aviso('Ese pedido ya no está pendiente'); return r; };

function aprobarModal(d, perfil, r) {
  const cuenta = () => datos().cuentas.find((c) => c.id === r.cuentaId);
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">Aprobar pago</div>
    <div id="apTexto" style="margin-bottom:12px;">Sale ${exacto(r.monto, r.moneda)} de <b>${esc(cuenta()?.nombre || 'una cuenta que ya no está')}</b> para ${esc(quien(d, r.personaId))}: ${esc(r.concepto)}. Se descuenta de honorarios.</div>
    <div class="field"><label for="apFecha">Fecha del pago</label>${inputFecha('apFecha', r.fecha)}</div>
    ${botonesModal('Aprobar', 'apOk')}`);
  const boton = box.querySelector('#apOk');
  boton.onclick = async () => {
    const ahora = datos();
    const actual = pedido(ahora, r.id);
    if (!actual) return;
    let armado;
    try { armado = armarAprobacion({ renglon: actual, cuenta: cuenta(), persona: ahora.personas.find((p) => p.id === r.personaId), fecha: fecha('apFecha'), usuario: perfil, fechaArranque: ahora.caja?.fechaArranque, hoy: hoyIso() }); } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => aprobarPedido(actual, armado), 'Pago aprobado')) cerrarModal(); else boton.disabled = false;
  };
}
function rechazarModal(d, r) {
  const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">Rechazar pedido</div>
    <div style="margin-bottom:12px;">${esc(quien(d, r.personaId))} · ${exacto(r.monto, r.moneda)} · ${esc(r.concepto)}</div>
    <div class="field"><label for="reMotivo">Motivo</label><input id="reMotivo" maxlength="200"></div>${botonesModal('Rechazar', 'reOk')}`);
  const boton = box.querySelector('#reOk');
  boton.onclick = async () => {
    if (!campo('reMotivo')) { aviso('Escribí el motivo'); return; }
    boton.disabled = true;
    if (await intentar(() => cerrarPedido(r.id, 'rechazado', campo('reMotivo')), 'Pedido rechazado')) cerrarModal(); else boton.disabled = false;
  };
}

// ---------- anular ----------
async function anular(d, perfil, id) {
  const r = d.familiaRenglones?.find((x) => x.id === id);
  if (!r || !puedeAnularRenglon(r, perfil)) return;
  // un alquiler se deshace con su cobro, y un gasto de una propiedad con su gasto: los mismos frenos de siempre
  if (r.tipo === 'alquiler' || r.gastoId) {
    let doc;
    if (!(await intentar(async () => { doc = r.gastoId ? await leerDelServidor('serviciosPagados', r.gastoId) : await leerDelServidor('pagos', idPago(r.contractId, r.periodo)); })) || !doc) return;
    if (r.gastoId) { anularGastoSuelto(d, perfil, doc); return; }
    const otros = (doc.cobros || []).length > 1 ? ' Ese mes tiene más de un cobro: se deshacen todos.' : '';
    confirmar(`¿Deshacer el cobro de ${r.concepto} (${exacto(r.monto, r.moneda)})? El mes vuelve a estar impago y se saca de su cuenta corriente.${otros}`, () => deshacerCobro(datos(), perfil, doc));
    return;
  }
  confirmar(`¿Anular ${r.concepto} (${exacto(r.monto, r.moneda)})?${conMovimiento(r) ? ' También se anula en la caja.' : ''} Queda registrado como anulado.`, () => intentar(() => anularRenglon(r, conMovimiento(r), 'Anulado en cuentas de la familia'), 'Anulado'));
}

function convertir(d, perfil, id, personaId) {
  const buscar = () => renglonesDe(personaId, datos().familiaRenglones || [], datos().familiaImportaciones || []).find((x) => x.id === id);
  const r = buscar();
  const a = r && conversionDe(r, perfil);
  if (!a) return;
  intentar(() => convertirRenglon(r, a), a === 'informativo' ? 'Ahora es solo informativo' : 'Ahora suma a lo que nos debe', () => {
    const actual = buscar();
    const vuelve = actual && conversionDe(actual, perfil);
    if (vuelve) intentar(() => convertirRenglon(actual, vuelve), 'Volvió a como estaba');
  });
}

const soloAdmin = (fn) => (ctx) => { if (esAdmin(perfilEnUso())) fn(ctx); };
export const acciones = {
  'familia-alta': soloAdmin(({ d }) => altaModal(d)),
  'familia-cargar': ({ d, perfil, ds }) => { const f = activoDe(d, ds.id); if (f && !sinArranque(d)) cargaModal(perfil, f); },
  'familia-grupos': ({ d, ds }) => { const f = activoDe(d, ds.id); if (f) gruposModal(f); },
  'familia-fijos': ({ d, ds }) => { const f = activoDe(d, ds.id); if (f) fijosModal(f); },
  'familia-importar': soloAdmin(({ d, ds }) => { const f = activoDe(d, ds.id); if (f) importarModal(f, quien(d, f.id)); }),
  'familia-activa': soloAdmin(({ d, ds }) => {
    const f = familiarDe(d.familiares, ds.id);
    if (!f) return;
    const pasar = (activo) => intentar(() => actualizar('familiares', f.id, { activo }), activo ? 'Cuenta activada' : 'Cuenta desactivada', () => pasar(!activo));
    pasar(!f.activo);
  }),
  'familia-anular': ({ d, perfil, ds }) => anular(d, perfil, ds.id),
  'familia-convertir': soloAdmin(({ d, perfil, ds }) => convertir(d, perfil, ds.id, ds.persona)),
  'familia-deshacer-importacion': soloAdmin(({ d, ds }) => {
    const x = d.familiaImportaciones?.find((y) => y.id === ds.id);
    if (x && !x.anulado) confirmar(`¿Deshacer la importación de ${x.archivo || 'la planilla'}? Se sacan sus ${x.filas.length} renglones del saldo. Lo que se cargó después no cambia.`, () => intentar(() => anularImportacion(x.id), 'Importación deshecha'));
  }),
  'cargar-a-cuenta': ({ d, perfil, ds }) => alquilerModal(d, perfil, ds.id, ds.p),
  'pedido-aprobar': soloAdmin(({ d, perfil, ds }) => { const r = pedido(d, ds.id); if (r && !sinArranque(d)) aprobarModal(d, perfil, r); }),
  'pedido-rechazar': soloAdmin(({ d, ds }) => { const r = pedido(d, ds.id); if (r) rechazarModal(d, r); }),
  'pedido-cancelar': ({ d, perfil, ds }) => {
    const r = pedido(d, ds.id);
    if (r && puedeCancelar(r, perfil)) confirmar(`¿Cancelar el pedido de ${exacto(r.monto, r.moneda)} (${r.concepto})?`, () => intentar(() => cerrarPedido(r.id, 'cancelado'), 'Pedido cancelado'));
  },
};
