// Liquidaciones a propietarios: emitir, ver e imprimir (A4, para que la firme el propietario).
// Se usan desde la ficha del propietario.
import { esc, exacto, fdate, money, periodoLabel } from '../../domain/formato.js';
import { pideCuenta, saldoCuenta } from '../../domain/caja.js';
import { armarAdelantos, avisoParaElAdmin, cuentaDeAdelanto, evaluarCandidatos, recuperacionIniciada, textoOmitidosAdelanto } from '../../domain/adelantos.js';
import { nombreCompleto } from '../../domain/consultas.js';
import { esAdmin } from '../../domain/permisos.js';
import {
  aPagar, ajusteAnterior, armarAnulacion, armarDeshacerPago, armarLiquidacion, armarPago, cuentasParaPagar, detalleLiquidacion, diferenciaPendiente, estadoLiquidacion, faltanMovimientos, hayEnMoneda,
  montoPropuesto, motivoNoAnularLiquidacion, numeroTexto, pendiente, puedeAnular, puedeDeshacerPago, puedePagar, redondeoDe, renglonesImporte, resumenTotal, siguienteNumero, textoEstado,
} from '../../domain/liquidaciones.js';
import { resumenLiquidacion } from '../../domain/resumen-liquidacion.js';
import { compensacionEntreCuentas } from '../../domain/compensacion.js';
import { anularLiquidacion, datos, deshacerPago, emitirLiquidacion, leer, nuevoId, registrarPago } from '../../services/datos.js';
import { listarUsuarios } from '../../services/usuarios.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, docFoot, docHead, hoyIso, imprimir, intentar } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { linkLiquidacion } from '../enlaces.js';
import { icon } from '../icons.js';
import { porQueNo } from '../piezas.js';
import { nombreCuenta } from './gastos.js';
import { cambiarDireccion, direccionActual } from '../historial.js';

const MONEDAS = [['ARS', 'En pesos'], ['USD', 'En dólares']];
export const importes = (l) => MONEDAS.filter(([m]) => hayEnMoneda(l, m)).map(([m]) => exacto(aPagar(l, m), m)).join(' · ') || exacto(0, 'ARS');
const delPropietario = (d, ownerId) => d.liquidaciones.filter((l) => l.ownerId === ownerId).sort((a, b) => (b.numero || 0) - (a.numero || 0));

const accion = (nombre, l, texto) => `<button class="btn btn-sm btn-ghost" data-accion="${nombre}" data-id="${esc(l.id)}">${texto}</button>`;
const pagadoTexto = (l) => ((l.pagos || []).length ? MONEDAS.filter(([m]) => pendiente(l)[m] > 0).map(([m]) => 'falta ' + exacto(pendiente(l)[m], m)).join(' · ') : '');

export function listaLiquidaciones(d, perfil, ownerId) {
  const lista = delPropietario(d, ownerId);
  if (!lista.length) return '<div class="empty-state chico">Todavía no hay liquidaciones. Se hacen con "Emitir liquidación".</div>';
  return `<table><thead><tr><th>Número</th><th>Fecha</th><th class="num">A pagar</th><th>Estado</th><th></th></tr></thead><tbody>${lista.map((l) => `<tr>
    <td>${linkLiquidacion(l)}</td><td class="tnum">${fdate(l.fecha)}</td><td class="num tnum">${importes(l)}</td><td>${esc(textoEstado(l, d.liquidaciones))}<div class="cell-sub">${l.estado === 'Pagada parcial' ? pagadoTexto(l) : ''}</div></td>
    <td class="row-actions">${accion('ver-liquidacion', l, 'Ver')}${accion('imprimir-liquidacion', l, 'Imprimir')}${
      puedePagar(l, d.liquidaciones, perfil) ? accion('pagar-liquidacion', l, 'Registrar pago') : ''}${
      puedeDeshacerPago(l, d.liquidaciones, perfil) ? accion('deshacer-pago', l, 'Deshacer pago') : ''}${
      puedeAnular(l, d.liquidaciones, perfil) ? accion('anular-liquidacion', l, 'Anular') : porQueNo(motivoNoAnularLiquidacion(l, d.liquidaciones, perfil))}</td></tr>`).join('')}</tbody></table>`;
}

const renglon = (texto, fecha, monto, moneda) => `<tr><td>${esc(texto)}</td><td>${fecha ? fdate(fecha) : ''}</td><td class="num">${exacto(monto, moneda)}</td></tr>`;

function detalleHtml(grupo, moneda) {
  return grupo.propiedades.map((p) => `<div class="doc-grupo">${esc(p.direccion)}</div>
    <table class="doc-lineas"><thead><tr><th>Concepto</th><th>Fecha</th><th class="num">Monto</th></tr></thead><tbody>
    ${p.cobros.map((c) => renglon(`Cobrado – ${c.mes} – ${c.inquilino}`, c.fecha, c.monto, moneda)).join('')}${(p.adelantos || []).map((a) => renglon(a.concepto, a.fecha, a.monto, moneda)).join('')}${(p.depositos || []).map((x) => renglon(x.concepto, x.fecha, x.monto, moneda)).join('')}
    ${p.honorarios ? renglon('Honorarios', null, -p.honorarios, moneda) : ''}
    ${p.gastos.map((g) => renglon('Gasto – ' + g.concepto, g.fecha, -g.monto, moneda)).join('')}
    ${p.arreglos.map((a) => renglon('Arreglo – ' + a.concepto, a.fecha, -a.monto, moneda)).join('')}
    </tbody></table>`).join('');
}

function totalesHtml(d, perfil, l, moneda) {
  const t = l.totales[moneda];
  const ajuste = ajusteAnterior(l, d.liquidaciones);
  const pagos = (l.pagos || []).filter((p) => (p.moneda || 'ARS') === moneda);
  const fila = (texto, monto) => `<tr><td colspan="2">${esc(texto)}</td><td class="num">${exacto(monto, moneda)}</td></tr>`;
  return `<table style="margin-top:10px;"><tbody>
    ${fila('Cobrado', t.cobrado)}${t.adelantos ? fila('Adelantos (alquileres no cobrados)', t.adelantos) : ''}${t.depositos ? fila('Depósito', t.depositos) : ''}${fila('Honorarios', -t.honorarios)}${fila('Gastos', -t.gastos)}${fila('Arreglos', -t.arreglos)}${fila('Saldo anterior', t.saldoAnterior)}
    ${ajuste && ajuste[moneda] ? fila(`(el saldo anterior incluye este ajuste por operaciones anuladas después de la liquidación ${numeroTexto(ajuste.anterior.numero)})`, ajuste[moneda]) : ''}
    ${renglonesImporte(l, moneda).map(([texto, monto], i, todos) => `<tr${i === todos.length - 1 ? ' class="doc-total"' : ''}><td colspan="2">${texto}</td><td class="num">${monto}</td></tr>`).join('')}
    ${pagos.map((p) => `<tr><td colspan="2">Pagado el ${fdate(p.fecha)} – ${esc(nombreCuenta(d, perfil, p.cuentaId))}</td><td class="num">${exacto(p.monto, moneda)}</td></tr>`).join('')}
    ${pagos.length ? fila('Pendiente de pago', pendiente(l)[moneda]) : ''}
    </tbody></table>`;
}

// El pie con los totales de todo el desglose, pesos y dólares por separado.
function resumenHtml(l) {
  const partes = MONEDAS.map(([m, titulo]) => ({ titulo, filas: resumenTotal(l, m) })).filter((x) => x.filas.length);
  if (!partes.length) return '';
  const dosMonedas = MONEDAS.filter(([m]) => hayEnMoneda(l, m)).length > 1;
  return `<div class="doc-resumen" style="break-inside:avoid;"><h3>Resumen total</h3>${partes.map(({ titulo, filas }) => `${dosMonedas ? `<div class="doc-grupo">${titulo}</div>` : ''}
    <table><tbody>${filas.map(([texto, monto], i) => `<tr${i === filas.length - 1 ? ' class="doc-total"' : ''}><td>${texto}</td><td class="num">${monto}</td></tr>`).join('')}</tbody></table>`).join('')}</div>`;
}

// El papel. Los totales, el número y la fecha son los guardados; las líneas salen de sus movimientos.
export function liquidacionHtml(d, perfil, l) {
  const persona = d.personas.find((x) => x.id === l.ownerId);
  const detalle = detalleLiquidacion(l, d);
  const monedas = MONEDAS.filter(([m]) => hayEnMoneda(l, m) || detalle.some((g) => g.moneda === m));
  return `${docHead('Liquidación a propietario', `${numeroTexto(l.numero)} · ${fdate(l.fecha)}`)}
    <div class="doc-kv"><div><span>Propietario:</span> <b>${esc(nombreCompleto(persona))}</b></div><div><span>DNI / CUIT:</span> ${esc(persona?.dni || persona?.cuit || '—')}</div></div>
    ${estadoLiquidacion(l, d.liquidaciones) === 'Anulada' ? '<p class="doc-warn">LIQUIDACIÓN ANULADA</p>' : ''}
    ${monedas.map(([m, titulo]) => {
      const grupo = detalle.find((g) => g.moneda === m);
      return `<h3>${titulo}</h3>${grupo ? detalleHtml(grupo, m) : '<p>Sin movimientos nuevos.</p>'}${totalesHtml(d, perfil, l, m)}`;
    }).join('')}
    ${resumenHtml(l)}
    <div class="doc-sign"><div>Firma del propietario</div><div>Aclaración</div></div>
    <div class="doc-nofactura">Documento no válido como factura</div>
    ${docFoot()}`;
}

const buscar = (d, id) => d.liquidaciones?.find((x) => x.id === id);

function imprimirLiquidacion(d, perfil, l) {
  if (!d.movimientos || faltanMovimientos(l, d.movimientos)) { aviso('Todavía se están leyendo los movimientos de esta liquidación. Intentá de nuevo.'); return; }
  imprimir([liquidacionHtml(d, perfil, l)]);
}

// Las acciones de una emitida, a mano también al verla (las mismas que en la lista).
const DESDE_LA_VISTA = [
  ['lqAnular', 'Anular', puedeAnular, (perfil, id) => anular(perfil, id)],
  ['lqDeshacer', 'Deshacer pago', puedeDeshacerPago, (perfil, id) => deshacer(perfil, id)],
  ['lqPagar', 'Registrar pago', puedePagar, (perfil, id) => pagar(perfil, id)],
];

function verModal(d, perfil, l) {
  const acciones = DESDE_LA_VISTA.filter(([, , puede]) => puede(l, d.liquidaciones, perfil));
  const box = abrirModal(`<div class="doc doc-preview" id="lqVista">${liquidacionHtml(d, perfil, l)}</div>
    <div class="mt-16 fila envuelve al-final">
      ${acciones.map(([id, texto]) => `<button class="btn" id="${id}">${texto}</button>`).join('')}
      <button class="btn" data-cerrar>Cerrar</button>
      <button class="btn btn-primary" id="lqImprimir">Imprimir</button></div>`, true);
  box.querySelector('#lqImprimir').onclick = () => imprimirLiquidacion(datos(), perfil, buscar(datos(), l.id) || l);
  acciones.forEach(([id, , , hacer]) => { box.querySelector('#' + id).onclick = () => hacer(perfil, l.id); });
}

// Los alquileres sin cobrar que se le pueden adelantar, con la caja configurada.
function adelantables(perfil, ownerId) {
  const d = datos();
  if (!d.movimientos || !d.pagosListos || !d.cargosListos || !d.adelantosListos || !pideCuenta(d.caja?.fechaArranque, hoyIso())) return { disponibles: [], omitidos: [] };
  const { disponibles, omitidos } = evaluarCandidatos({ ...d, ownerId, hoy: hoyIso() });
  return { disponibles: disponibles.filter((c) => cuentaDeAdelanto(d.cuentas, c.moneda)), omitidos };
}

// La liquidación como saldría si se emitiera ahora, con los meses adelantados de `claves`.
function armarAhora(perfil, ownerId, claves = []) {
  const d = datos();
  if (!d.movimientos || !d.liquidaciones || !d.cuentasListas || !d.pagosListos) throw new Error('Todavía se están leyendo los datos. Intentá de nuevo.');
  const { disponibles } = claves.length ? adelantables(perfil, ownerId) : { disponibles: [] };
  const elegidos = disponibles.filter((c) => claves.includes(c.clave));
  if (elegidos.length !== claves.length) throw new Error('Cambió la deuda de un mes elegido. Cerrá y volvé a intentarlo.');
  const usuario = perfil;
  const adelantos = armarAdelantos({ elegidos, liquidacionId: String(siguienteNumero(d.liquidaciones)), ownerId, cuentas: d.cuentas, usuario, fecha: hoyIso() });
  const movimientos = [...d.movimientos, ...adelantos.map((m) => ({ id: m.id, ...m.data }))];
  const armado = armarLiquidacion({ ownerId, movimientos, contratos: d.contratos, liquidaciones: d.liquidaciones, cuentas: d.cuentas, pagos: d.pagos, usuario, fecha: hoyIso(), nombre: nombreDe(d, ownerId) });
  // lo que se guarda junto con la liquidación: los adelantos y el ajuste de honorarios
  return { ...armado, nuevos: armado.ajuste ? [...adelantos, armado.ajuste] : adelantos, adelantos };
}

// Los datos con los movimientos que todavía no llegaron (o no se guardaron): el detalle del papel sale de ellos.
const conMovimientos = (d, nuevos) => ({ ...d, movimientos: [...(d.movimientos || []).filter((m) => !nuevos.some((x) => x.id === m.id)), ...nuevos.map((m) => ({ id: m.id, ...m.data }))] });

// Ver cuánto hay que pagar sin emitir: no guarda nada ni se imprime.
function previsualizar(perfil, ownerId) {
  let armado;
  try { armado = armarAhora(perfil, ownerId); } catch (e) { aviso(e.message); return; }
  const l = { id: armado.id, ...armado.liquidacion };
  const box = abrirModal(`
    <div class="note-banner info mb-12" id="lqPrevia"><div>Vista previa: no está emitida y no se guardó nada. A pagar: <b>${importes(l)}</b>.</div></div>
    <div class="doc doc-preview" id="lqVista">${liquidacionHtml(conMovimientos(datos(), armado.nuevos), perfil, l)}</div>
    <div class="mt-16 fila envuelve al-final">
      <button class="btn" data-cerrar>Cerrar</button><button class="btn btn-primary" id="lqPrevEmitir">Emitir</button></div>`, true);
  box.querySelector('#lqPrevEmitir').onclick = () => emitir(perfil, ownerId);
}

// Resumen y confirmación. Al confirmar se vuelve a armar con los datos de ese momento; si cambiaron, no se guarda.
function emitir(perfil, ownerId) {
  const { disponibles, omitidos } = adelantables(perfil, ownerId);
  const avisoOmitidos = textoOmitidosAdelanto(omitidos, datos().propiedades);
  const elegidas = new Set();
  const armar = () => armarAhora(perfil, ownerId, [...elegidas]);
  let armado = null;
  // sin nada para liquidar, igual se abre si hay alquileres para adelantar
  try { armado = armar(); } catch (e) { if (!disponibles.length) { aviso(avisoOmitidos ? `${e.message}. ${avisoOmitidos}` : e.message); return; } }
  const quien = nombreCompleto(datos().personas.find((x) => x.id === ownerId));
  const numero = siguienteNumero(datos().liquidaciones || []);
  const resumen = () => {
    if (!armado) return `Para ${esc(quien)}: no hay movimientos nuevos. Podés adelantarle alquileres sin cobrar.`;
    const l = armado.liquidacion;
    const nuevos = l.movimientos.length - (armado.ajuste ? 1 : 0);
    return `Para ${esc(quien)}: ${nuevos === 1 ? '1 movimiento nuevo' : nuevos + ' movimientos nuevos'}.
      ${MONEDAS.filter(([m]) => hayEnMoneda(l, m)).map(([m]) => `<div>${renglonesImporte(l, m).map(([texto, monto]) => `${texto}: <b>${monto}</b>`).join(' · ')}</div>`).join('')}`;
  };
  const casillas = disponibles.map((c) => `<label class="fila tilde"><input type="checkbox" class="lqAdelanto" value="${esc(c.clave)}">
    <span>${esc(nombreCompleto(datos().personas.find((x) => x.id === c.contrato.tenantId)))} – ${esc(periodoLabel(c.periodo))}: debe ${money(c.saldo, c.moneda)}, recibe <b>${money(c.recibe, c.moneda)}</b></span></label>`).join('');
  const box = abrirModal(`
    <div class="section-title mb-10">Emitir liquidación ${esc(numeroTexto(numero))}</div>
    <div id="lqResumen" class="mb-6">${resumen()}</div>
    ${avisoOmitidos ? `<div class="note-banner mt-8 mb-8" id="lqAdelantosAviso"><div>${esc(avisoOmitidos)}</div></div>` : ''}
    ${disponibles.length ? `<details id="lqAdelantos" class="mb-8 mt-8"><summary style="cursor:pointer; font-weight:700;">Agregar alquileres sin cobrar (${disponibles.length})</summary>
      <div class="con-tope mt-6">${casillas}</div>
      <div class="page-sub">La plata la pone la inmobiliaria. Cuando el inquilino pague ese mes, vuelve a la inmobiliaria.</div></details>` : ''}
    <div class="page-sub">Emitir no paga nada: es el detalle para que el propietario lo firme.</div>
    ${botonesModal('Emitir', 'lqEmitir')}`);
  const ok = box.querySelector('#lqEmitir');
  box.querySelectorAll('.lqAdelanto').forEach((c) => {
    c.onchange = () => {
      if (c.checked) elegidas.add(c.value); else elegidas.delete(c.value);
      try { armado = armar(); box.querySelector('#lqResumen').innerHTML = resumen(); } catch (e) { armado = null; box.querySelector('#lqResumen').textContent = e.message; }
    };
  });
  ok.onclick = async () => {
    let ahora;
    try { ahora = armar(); } catch (e) { aviso(e.message); return; }
    if (JSON.stringify(ahora) !== JSON.stringify(armado)) { aviso('Los datos cambiaron mientras confirmabas. Cerrá y volvé a intentarlo.'); return; }
    ok.disabled = true;
    let paraElAdmin = null;
    try {
      // si adelanta un empleado hay que saber a qué administrador avisarle
      if (ahora.adelantos.length && !esAdmin(perfil)) {
        paraElAdmin = avisoParaElAdmin({ adelantos: ahora.adelantos, liquidacionId: ahora.id, ownerId, usuario: perfil, usuarios: await listarUsuarios(), personas: datos().personas, contratos: datos().contratos, hoy: hoyIso() });
      }
    } catch (e) {
      console.error('No se pudo armar el aviso para el administrador', e);
      aviso('No se guardó nada: no se pudo preparar el aviso para el administrador. Revisá la conexión e intentá de nuevo.');
      ok.disabled = false;
      return;
    }
    try {
      await emitirLiquidacion(ahora.id, ahora.liquidacion, ahora.nuevos, paraElAdmin);
    } catch (e) {
      console.error(e);
      aviso(e.code === 'permission-denied' ? 'Otra persona emitió una liquidación recién. Volvé a intentarlo.' : 'No se pudo guardar. Revisá la conexión e intentá de nuevo.');
      ok.disabled = false;
      return;
    }
    aviso('Liquidación emitida');
    cerrarModal();
    const d = datos();
    const guardada = buscar(d, ahora.id) || { id: ahora.id, ...ahora.liquidacion };
    verModal({ ...conMovimientos(d, ahora.nuevos), liquidaciones: [...(d.liquidaciones || []).filter((x) => x.id !== ahora.id), guardada] }, perfil, guardada);
  };
}

// ---------- pagar, deshacer y anular (solo el administrador) ----------
const nombreDe = (d, ownerId) => nombreCompleto(d.personas.find((x) => x.id === ownerId));
function listos(id) {
  const d = datos();
  if (!d.movimientos || d.movimientosDe !== 'caja' || !d.liquidaciones || !d.cajaLista) throw new Error('Todavía se están leyendo los datos. Intentá de nuevo.');
  const l = buscar(d, id);
  if (!l) throw new Error('Todavía se están leyendo los datos de esa liquidación. Intentá de nuevo.');
  return { d, l };
}

// Lo que hay que mirar antes de pagar: quién la emitió y si el neto sale de los movimientos.
const controlHtml = (d, l) => {
  const real = diferenciaPendiente(l, d.liquidaciones, d.movimientos);
  const montos = (t) => MONEDAS.filter(([m]) => t[m] || pendiente(l)[m]).map(([m]) => exacto(t[m], m)).join(' · ');
  return `<div class="page-sub mb-8" id="pgEmitida">Emitida por…</div>${real ? `<div class="note-banner mb-12" id="pgAviso">
    <div><b>Ojo: no coincide.</b> Según los movimientos, lo pendiente es ${montos(real)}; la liquidación dice ${montos(pendiente(l))}. Puede ser que se haya anulado algo después de emitirla. Revisala antes de pagar.</div></div>` : ''}`;
};

async function ponerEmisor(box, l) {
  let texto;
  try {
    const u = l.creadaPor && await leer('usuarios', l.creadaPor);
    texto = 'Emitida por ' + (u?.nombre || 'un usuario sin nombre cargado');
  } catch (e) {
    console.error(e);
    texto = 'No se pudo leer quién la emitió.';
  }
  const donde = box.querySelector('#pgEmitida');
  if (donde) donde.textContent = texto;
}

function pagar(perfil, id) {
  let inicio;
  try { inicio = listos(id); } catch (e) { aviso(e.message); return; }
  const { d, l } = inicio;
  const cuentas = cuentasParaPagar(l, d.movimientos, d.cuentas);
  const falta = MONEDAS.filter(([m]) => pendiente(l)[m] > 0).map(([m]) => exacto(pendiente(l)[m], m)).join(' · ');
  const res = esAdmin(perfil) ? resumenLiquidacion(l, d, { hoy: hoyIso() }) : null;
  const box = abrirModal(`
    <div class="section-title mb-6">Pagar liquidación ${esc(numeroTexto(l.numero))}</div>
    <div class="page-sub mb-${res ? 4 : 12}" id="pgPendiente">${esc(nombreDe(d, l.ownerId))} · pendiente ${falta}. Poné cuánto sale de cada cuenta.</div>
    ${res ? `<div class="page-sub mb-10" id="pgResumenAlq">${esc(res.textoCorto)}</div>` : ''}
    ${controlHtml(d, l)}
    <div class="field"><label for="pgFecha">Fecha del pago</label>${inputFecha('pgFecha', hoyIso())}</div>
    <table id="pgCuentas" class="mt-10"><thead><tr><th>Cuenta</th><th class="num">Tiene de este propietario</th><th class="num">Pagar (sin puntos de miles)</th></tr></thead><tbody>
    ${cuentas.map(({ cuenta, tiene }, i) => `<tr><td>${esc(cuenta.nombre)}</td>
      <td class="num tnum"><span class="solo-celular">Tiene de este propietario: </span>${exacto(tiene, cuenta.moneda || 'ARS')}${tiene > 0 ? ` <button class="btn btn-sm btn-ghost" data-usar="${i}">Usar</button>` : ''}</td>
      <td class="num"><input type="number" min="0" step="0.01" id="pg_${esc(cuenta.id)}" aria-label="Pagar desde ${esc(cuenta.nombre)}" placeholder="Pagar" class="der"></td></tr>`).join('')}
    </tbody></table>
    ${botonesModal('Continuar', 'pgOk')}`, true);
  ponerEmisor(box, l);
  // "Usar": lo que hay en esa cuenta, sin pasarse de lo que falta
  box.querySelectorAll('[data-usar]').forEach((b) => {
    b.onclick = () => {
      const { cuenta, tiene } = cuentas[+b.dataset.usar];
      const mon = cuenta.moneda || 'ARS';
      const otras = cuentas.filter((x) => x.cuenta.id !== cuenta.id && (x.cuenta.moneda || 'ARS') === mon).reduce((s, x) => s + Math.round((+campo('pg_' + x.cuenta.id) || 0) * 100), 0);
      box.querySelector('#pg_' + CSS.escape(cuenta.id)).value = montoPropuesto(l, mon, tiene, otras / 100) || '';
    };
  });
  box.querySelector('#pgOk').onclick = () => {
    const dia = fecha('pgFecha');
    const montos = cuentas.map((x) => ({ cuentaId: x.cuenta.id, monto: campo('pg_' + x.cuenta.id) })).filter((x) => x.monto !== '' && +x.monto !== 0)
      .map((x) => ({ ...x, monto: +x.monto, movimientoId: nuevoId('movimientos') }));
    resumenPago(perfil, id, dia, montos);
  };
}

function resumenPago(perfil, id, dia, lineas) {
  const armar = () => {
    const { d, l } = listos(id);
    return armarPago({ liquidacion: l, liquidaciones: d.liquidaciones, lineas, cuentas: d.cuentas, nombre: nombreDe(d, l.ownerId), usuario: perfil, fecha: dia, fechaArranque: d.caja?.fechaArranque, hoy: hoyIso(), movimientos: d.movimientos });
  };
  let armado;
  try { armado = armar(); } catch (e) { aviso(e.message); return; }
  const d = datos();
  const l = buscar(d, id);
  const tiene = Object.fromEntries(cuentasParaPagar(l, d.movimientos, d.cuentas).map((x) => [x.cuenta.id, x.tiene]));
  // pasarse de lo que hay solo por el redondeo hacia arriba no es para avisar
  const margen = (mon) => Math.max(0, redondeoDe(l, mon));
  const lineasTexto = armado.movimientos.map(({ data }) => `<li>${exacto(data.monto, data.moneda)} desde ${esc(nombreCuenta(d, perfil, data.cuentaId))}${
    Math.round((data.monto - tiene[data.cuentaId]) * 100) > Math.round(margen(data.moneda) * 100) ? ' <span class="badge badge-danger">más de lo que hay de este propietario en esa cuenta</span>' : ''}${
    data.monto > saldoCuenta(d.movimientos, data.cuentaId) ? ' <span class="badge badge-danger">la cuenta queda en negativo</span>' : ''}</li>`).join('');
  // lo que la app va a anotar para que el propietario no quede con plata en una cuenta y en contra en otra
  const compensa = compensacionEntreCuentas(d.cuentas, armado.compensaciones.map((m) => m.data))
    .map((x) => `${nombreCuenta(d, perfil, x.de)} → ${nombreCuenta(d, perfil, x.a)}: ${exacto(x.monto, x.moneda)}`);
  const box = abrirModal(`
    <div class="section-title mb-10">Confirmar el pago</div>
    <div id="pgResumen">Se le paga a ${esc(nombreDe(d, l.ownerId))}:<ul>${lineasTexto}</ul>La liquidación queda <b>${armado.cambios.estado}</b>.${compensa.length ? `<div class="page-sub">Se anota la compensación entre cuentas (no mueve plata): ${esc(compensa.join(' · '))}</div>` : ''}</div>
    ${controlHtml(d, l)}
    ${botonesModal('Registrar pago', 'pgConfirmar')}`);
  ponerEmisor(box, l);
  const ok = box.querySelector('#pgConfirmar');
  ok.onclick = async () => {
    let ahora;
    try { ahora = armar(); } catch (e) { aviso(e.message); return; }
    if (JSON.stringify(ahora) !== JSON.stringify(armado)) { aviso('Los datos cambiaron mientras confirmabas. Cerrá y volvé a intentarlo.'); return; }
    ok.disabled = true;
    if (await intentar(() => registrarPago({ id, ...ahora }), 'Pago registrado')) cerrarModal(); else ok.disabled = false;
  };
}

// Pide confirmación y vuelve a armar con los datos de ese momento.
function conConfirmacion(armar, mensaje, guardar, mensajeOk) {
  let armado;
  try { armado = armar(); } catch (e) { aviso(e.message); return; }
  confirmar(mensaje(armado), (ticket) => {
    let ahora;
    try { ahora = armar(); } catch (e) { aviso(e.message); return; }
    if (JSON.stringify(ahora) !== JSON.stringify(armado)) { aviso('Los datos cambiaron mientras confirmabas. Volvé a intentarlo.'); return; }
    intentar(() => guardar(ahora, ticket), mensajeOk);
  }, { conMotivo: true });
}

// los movimientos que se anulan, tal como están, para el ticket
const losDe = (ids) => [...datos().movimientos, ...datos().adelantos].filter((m) => ids.includes(m.id));

const deshacer = (perfil, id) => conConfirmacion(
  () => { const { d, l } = listos(id); return { numero: l.numero, propietario: nombreDe(d, l.ownerId), conAdelantos: adelantosDeLiquidacion(d, l).length > 0, ...armarDeshacerPago(l, d.liquidaciones, perfil) }; },
  (a) => `¿Deshacer el último pago de la liquidación ${numeroTexto(a.numero)} de ${a.propietario}? ${exacto(a.pago.monto, a.pago.moneda)} desde ${nombreCuenta(datos(), perfil, a.pago.cuentaId)}. La plata vuelve a figurar en esa cuenta.${a.compensaciones.length ? ' También se anula la compensación entre cuentas de ese pago.' : ''}${a.conAdelantos ? ' Los alquileres adelantados siguen en la liquidación: para deshacerlos, anulala después.' : ''}`,
  (a, ticket) => deshacerPago({ id, movimientoId: a.movimientoId, compensaciones: a.compensaciones, cambios: a.cambios, motivo: 'Pago de liquidación deshecho', ticket: { ...ticket, movimientos: losDe([a.movimientoId, ...a.compensaciones]) } }),
  'Pago deshecho');

// Los movimientos que se anulan con ella: sus adelantos y su ajuste de honorarios, los que sigan vigentes.
const adelantosDeLiquidacion = (d, l) => d.adelantos.filter((m) => !m.anulado && m.origen.id === l.id).map((m) => m.id);
const ajustesDeLiquidacion = (d, l) => d.movimientos.filter((m) => !m.anulado && m.origen?.tipo === 'ajusteHonorarios' && m.origen.id === l.id).map((m) => m.id);

const anular = (perfil, id) => conConfirmacion(
  () => {
    const { d, l } = listos(id);
    const cambios = armarAnulacion(l, d.liquidaciones, perfil);
    if (!d.adelantosListos || !d.pagosListos) throw new Error('Todavía se están leyendo los datos. Intentá de nuevo.');
    if (recuperacionIniciada(l, d)) throw new Error('El inquilino ya pagó (todo o parte) de un mes adelantado en esta liquidación: primero deshacé ese cobro en Cobranzas.');
    return { numero: l.numero, propietario: nombreDe(d, l.ownerId), cambios, adelantos: adelantosDeLiquidacion(d, l), ajustes: ajustesDeLiquidacion(d, l) };
  },
  (a) => `¿Anular la liquidación ${numeroTexto(a.numero)} de ${a.propietario}? No se borra: queda anulada y sus movimientos vuelven a estar sin liquidar.${a.adelantos.length ? ' Los alquileres adelantados se deshacen: el inquilino los sigue debiendo.' : ''}${a.ajustes.length ? ' También se deshace el ajuste de honorarios de esta liquidación.' : ''}`,
  (a, ticket) => anularLiquidacion(id, a.cambios, 'Anulada por el administrador', [...a.adelantos, ...a.ajustes], { ...ticket, movimientos: losDe([...a.adelantos, ...a.ajustes]) }),
  'Liquidación anulada');

// El enlace de la tarea de un adelanto (?liq=N) abre esa liquidación una sola vez: el parámetro se saca de la
// dirección antes de abrir, así los redibujos no la vuelven a abrir.
export function abrirDesdeEnlace({ d, perfil, params }) {
  const numero = params?.get('liq');
  if (!numero || !d.liquidaciones || !d.movimientos || !d.listo) return;
  cambiarDireccion(direccionActual().split('?')[0]);
  const l = buscar(d, numero);
  if (!l) { aviso('No se encontró esa liquidación'); return; }
  if (l.estado === 'Anulada') aviso('Esa liquidación está anulada');
  verModal(d, perfil, l);
}

// Resumen rápido de una liquidación emitida (solo administrador), antes de registrar el pago.
function verResumen(d, perfil, id) {
  if (!esAdmin(perfil)) return;
  const l = buscar(d, id);
  if (!l) { aviso('No se encontró esa liquidación'); return; }
  const res = resumenLiquidacion(l, d, { hoy: hoyIso() });
  if (res.estado !== 'listo') { aviso(res.textoCorto); return; }
  const quien = nombreDe(d, l.ownerId);
  const parcial = (l.pagos || []).length > 0;
  const falta = MONEDAS.filter(([m]) => pendiente(l)[m] > 0).map(([m]) => exacto(pendiente(l)[m], m)).join(' · ');
  const importeCab = parcial && falta ? `Falta pagar ${falta}` : `A pagar ${importes(l)}`;
  const marca = (a) => {
    if (a.tono === 'ok') return `<span class="badge badge-ok">${icon('check')} Cobrado</span>`;
    if (a.tono === 'danger') return `<span class="badge badge-danger">${icon('alert')} Revisar</span>`;
    if (!a.enLiquidacion) return `<span class="badge badge-warn">${icon('alert')} Quedó afuera</span>`;
    return `<span class="badge badge-warn">${icon('alert')} Atención</span>`;
  };
  const filasAlq = res.alquileres.length
    ? `<div class="resliq-lista">${res.alquileres.map((a) => {
      const monto = a.importes.length ? a.importes.map((x) => exacto(x.monto, x.moneda)).join(' · ') : '—';
      const meta = [a.inquilino, a.mesesTexto].filter(Boolean).join(' · ');
      return `<div class="resliq-item">
        <div class="resliq-top">
          <div class="resliq-izq">${marca(a)} <b>${esc(a.direccion)}</b></div>
          <div class="resliq-monto tnum">${esc(monto)}</div>
        </div>
        ${meta ? `<div class="cell-sub">${esc(meta)}</div>` : ''}
        <div class="resliq-motivo">${esc(a.motivo)}</div>
      </div>`;
    }).join('')}</div>`
    : '<div class="cell-sub mt-8 mb-8">Sin alquileres en esta liquidación.</div>';
  const pieConceptos = res.conceptos.length
    ? `<div class="resliq-conceptos">${res.conceptos.map((c) => `<div class="resliq-concepto"><span>${esc(c.etiqueta)}</span><b class="tnum">${esc(exacto(c.monto, c.moneda))}</b></div>`).join('')}</div>`
    : '';
  abrirModal(`
    <div id="lqResumenModal">
      <div class="section-title mb-4">Resumen de liquidación ${esc(numeroTexto(l.numero))}</div>
      <div class="page-sub mb-12"><b>${esc(quien)}</b> · ${fdate(l.fecha)} · <span class="tnum">${esc(importeCab)}</span></div>
      ${filasAlq}
      ${pieConceptos}
      ${res.hayAfuera ? '<div class="cell-sub mt-10">Lo que quedó afuera se calcula con los datos de hoy.</div>' : ''}
      <div class="mt-16 fila envuelve al-final">
        <button class="btn" data-cerrar>Cerrar</button>
        <button class="btn" data-accion="ver-liquidacion" data-id="${esc(l.id)}">Ver liquidación completa</button>
        ${puedePagar(l, d.liquidaciones, perfil) ? `<button class="btn btn-primary" data-accion="pagar-liquidacion" data-id="${esc(l.id)}">Registrar pago</button>` : ''}
      </div>
    </div>`, true);
}

export const acciones = {
  'pagar-liquidacion': ({ perfil, ds }) => pagar(perfil, ds.id),
  'resumen-liquidacion': ({ d, perfil, ds }) => verResumen(d, perfil, ds.id),
  'deshacer-pago': ({ perfil, ds }) => deshacer(perfil, ds.id),
  'anular-liquidacion': ({ perfil, ds }) => anular(perfil, ds.id),
  'emitir-liquidacion': ({ perfil, ds }) => emitir(perfil, ds.id),
  'previsualizar-liquidacion': ({ perfil, ds }) => previsualizar(perfil, ds.id),
  'todavia-no': () => aviso('El aviso queda hasta que registres el pago'),
  'ver-liquidacion': ({ d, perfil, ds }) => { const l = buscar(d, ds.id); if (l && d.movimientos) verModal(d, perfil, l); },
  'imprimir-liquidacion': ({ d, perfil, ds }) => { const l = buscar(d, ds.id); if (l) imprimirLiquidacion(d, perfil, l); },
};
