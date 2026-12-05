// Operaciones de Caja y bancos: transferir entre cuentas, retirar honorarios y anular.
// Siempre se muestra un resumen o una confirmación antes de escribir.
import { esc, money } from '../../domain/formato.js';
import {
  anulables, armarRetiroHonorarios, armarTransferencia, cuentasDestino, cuentasOrigen, MODOS_TRANSFERENCIA, porTitular, saldoCuenta, titularesParaTransferir,
} from '../../domain/caja.js';
import { nombreCompleto } from '../../domain/consultas.js';
import { cuentasVisibles, esAdmin } from '../../domain/permisos.js';
import { anularMovimientos, datos, guardarMovimientos, nuevoId } from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, intentar, numero } from '../base.js';

export function nombreTitular(d, t) {
  if (t === 'honorarios') return 'Honorarios';
  if (t === 'sinAsignar') return 'Sin asignar';
  const p = d.personas.find((x) => 'prop:' + x.id === t);
  return p ? nombreCompleto(p) : 'Propietario sin datos';
}

// Como money(), pero sin redondear cuando hay centavos: lo que se confirma es el importe exacto.
export const exacto = (n, moneda) => (Number.isInteger(n) ? money(n, moneda)
  : (moneda === 'USD' ? 'US$ ' : '$ ') + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const opcion = (valor, texto, elegida) => `<option value="${esc(valor)}" ${valor === elegida ? 'selected' : ''}>${esc(texto)}</option>`;
const lista = (vacia, opciones, elegida) => opcion('', vacia) + opciones.map(([v, t]) => opcion(v, t, elegida)).join('');

// Paso 2: el resumen. Al confirmar se vuelve a armar con los saldos de ese momento; si cambiaron, no se guarda.
function resumen({ idResumen, texto, boton, idBoton, armar, guardar, mensajeOk }) {
  let armado;
  try { armado = armar(); } catch (e) { aviso(e.message); return; }
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:10px;">Confirmar</div>
    <div id="${idResumen}" style="margin-bottom:6px;">${esc(texto(armado))}</div>
    ${botonesModal(boton, idBoton)}`);
  const ok = box.querySelector('#' + idBoton);
  ok.onclick = async () => {
    let ahora;
    try { ahora = armar(); } catch (e) { aviso(e.message); return; }
    if (JSON.stringify(ahora) !== JSON.stringify(armado)) { aviso('Los saldos cambiaron mientras confirmabas. Cerrá y volvé a intentarlo.'); return; }
    ok.disabled = true;
    if (await intentar(() => guardar(ahora), mensajeOk)) cerrarModal(); else ok.disabled = false;
  };
}

const movimientosListos = (d) => {
  if (d.movimientos && d.movimientosDe === 'caja') return d.movimientos;
  throw new Error('Todavía se están leyendo los movimientos. Intentá de nuevo.');
};

function transferirModal(perfil, cuentaId) {
  const d = datos();
  const origenes = cuentasOrigen(d.cuentas, perfil, d.movimientos);
  const conMoneda = (c) => [c.id, c.nombre + (c.moneda === 'USD' ? ' (US$)' : '')];
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:12px;">Transferir entre cuentas</div>
    <div class="form-grid">
      <div class="field"><label for="trOrigen">Desde</label><select id="trOrigen">${lista('Elegí la cuenta', origenes.map(conMoneda), cuentaId)}</select></div>
      <div class="field"><label for="trDestino">Hacia</label><select id="trDestino"></select></div>
      <div class="field"><label for="trModo">Qué pasar</label><select id="trModo">${lista('Elegí qué pasar', MODOS_TRANSFERENCIA)}</select></div>
      <div class="field" id="trCampoTitular"><label for="trTitular">De quién</label><select id="trTitular"></select></div>
      <div class="field" id="trCampoMonto"><label for="trMonto">Monto (sin puntos de miles)</label><input type="number" id="trMonto" min="0" step="0.01" style="text-align:right;"></div>
    </div>
    <div class="page-sub" id="trInfo" style="margin-top:10px;"></div>
    ${botonesModal('Continuar', 'trOk')}`);
  const el = (id) => box.querySelector('#' + id);
  const cuenta = (id) => datos().cuentas.find((x) => x.id === id);
  const alElegirOrigen = () => {
    const o = cuenta(campo('trOrigen'));
    const movs = datos().movimientos || [];
    el('trDestino').innerHTML = lista('Elegí la cuenta', cuentasDestino(datos().cuentas, perfil, o).map(conMoneda), campo('trDestino'));
    const titulares = o ? titularesParaTransferir(movs, o.id, esAdmin(perfil)) : [];
    el('trTitular').innerHTML = lista('Elegí de quién', titulares.map((f) => [f.titular, `${nombreTitular(datos(), f.titular)} — ${exacto(f.monto, o.moneda)}`]), campo('trTitular'));
    el('trInfo').textContent = o ? `Saldo de ${o.nombre}: ${exacto(saldoCuenta(movs, o.id), o.moneda)}` : '';
  };
  const alElegirModo = () => {
    const modo = campo('trModo');
    el('trCampoTitular').style.display = modo === 'titular' || modo === 'monto' ? '' : 'none';
    el('trCampoMonto').style.display = modo === 'monto' ? '' : 'none';
  };
  el('trOrigen').onchange = alElegirOrigen;
  el('trModo').onchange = alElegirModo;
  alElegirOrigen();
  alElegirModo();
  el('trOk').onclick = () => {
    const pedido = { origenId: campo('trOrigen'), destinoId: campo('trDestino'), modo: campo('trModo'), titular: campo('trTitular'), monto: numero('trMonto') };
    const transferenciaId = nuevoId('movimientos');
    const fecha = hoyIso();
    const armar = () => armarTransferencia({
      ...pedido, origen: cuenta(pedido.origenId), destino: cuenta(pedido.destinoId), movimientos: movimientosListos(datos()), usuario: perfil, fecha, transferenciaId,
    });
    const texto = (t) => {
      const o = cuenta(pedido.origenId);
      const total = exacto(t.monto, o.moneda);
      const que = pedido.modo === 'todo' ? `todo (${total})` : `${total} de ${nombreTitular(datos(), pedido.titular)}`;
      return `Pasa ${que} de ${o.nombre} a ${cuenta(pedido.destinoId).nombre}.`;
    };
    const ids = [nuevoId('movimientos'), nuevoId('movimientos')];
    resumen({
      idResumen: 'trResumen', texto, boton: 'Confirmar transferencia', idBoton: 'trConfirmar', armar,
      guardar: (t) => guardarMovimientos(t.movimientos.map((data, i) => ({ id: ids[i], data }))), mensajeOk: 'Transferencia hecha',
    });
  };
}

const honorariosEn = (movs, cuentaId) => porTitular(movs, cuentaId).find((f) => f.titular === 'honorarios')?.monto || 0;

function retiroModal(perfil, cuentaId) {
  const d = datos();
  const conHonorarios = cuentasVisibles(d.cuentas, perfil).filter((c) => honorariosEn(d.movimientos, c.id) > 0);
  if (cuentaId ? !conHonorarios.some((c) => c.id === cuentaId) : !conHonorarios.length) {
    aviso(cuentaId ? 'Esa cuenta no tiene honorarios para retirar' : 'No hay honorarios para retirar en ninguna cuenta');
    return;
  }
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:12px;">Retirar honorarios</div>
    <div class="form-grid">
      <div class="field"><label for="rhCuenta">Cuenta</label><select id="rhCuenta">${lista('Elegí la cuenta', conHonorarios.map((c) => [c.id, `${c.nombre} — ${exacto(honorariosEn(d.movimientos, c.id), c.moneda)}`]), cuentaId)}</select></div>
      <div class="field"><label for="rhMonto">Monto (sin puntos de miles)</label><input type="number" id="rhMonto" min="0" step="0.01" style="text-align:right;"></div>
    </div>
    ${botonesModal('Continuar', 'rhOk')}`);
  box.querySelector('#rhOk').onclick = () => {
    const pedido = { cuentaId: campo('rhCuenta'), monto: numero('rhMonto') };
    const cuenta = () => datos().cuentas.find((x) => x.id === pedido.cuentaId);
    const id = nuevoId('movimientos');
    const fecha = hoyIso();
    resumen({
      idResumen: 'rhResumen', boton: 'Confirmar retiro', idBoton: 'rhConfirmar', mensajeOk: 'Honorarios retirados',
      armar: () => armarRetiroHonorarios({ cuenta: cuenta(), monto: pedido.monto, movimientos: movimientosListos(datos()), usuario: perfil, fecha, id }),
      texto: (m) => `Retira ${exacto(m.monto, m.moneda)} de honorarios de ${cuenta().nombre}.`,
      guardar: (m) => guardarMovimientos([{ id, data: m }]),
    });
  };
}

function anular(perfil, movimientoId) {
  const d = datos();
  const m = d.movimientos?.find((x) => x.id === movimientoId);
  const ids = m && anulables(m, d.movimientos, d.cuentas, perfil);
  if (!ids) return;
  const nombre = (id) => d.cuentas.find((x) => x.id === d.movimientos.find((y) => y.id === id)?.cuentaId)?.nombre || '';
  const esRetiro = m.origen.tipo === 'retiroHonorarios';
  const pregunta = esRetiro
    ? `¿Anular el retiro de honorarios de ${exacto(m.monto, m.moneda)} de ${nombre(m.id)}? Queda registrado como anulado.`
    : `¿Anular la transferencia de ${exacto(m.monto, m.moneda)} de ${nombre(ids[0])} a ${nombre(ids[1])}? Se anulan los dos movimientos y quedan registrados.`;
  confirmar(pregunta, () => intentar(
    () => anularMovimientos(ids, esRetiro ? 'Retiro de honorarios anulado' : 'Transferencia anulada'),
    esRetiro ? 'Retiro anulado' : 'Transferencia anulada'));
}

const conMovimientos = (fn) => (ctx) => { if (ctx.d.movimientos) fn(ctx.perfil, ctx.ds.id); };

export const acciones = {
  transferir: conMovimientos(transferirModal),
  'retirar-honorarios': conMovimientos((perfil, id) => { if (esAdmin(perfil)) retiroModal(perfil, id); }),
  'anular-movimiento': conMovimientos(anular),
};
