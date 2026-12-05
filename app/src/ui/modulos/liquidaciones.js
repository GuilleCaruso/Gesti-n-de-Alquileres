// Liquidaciones a propietarios: emitir, ver e imprimir (A4, para que la firme el propietario).
// Se usan desde la ficha del propietario.
import { esc, fdate } from '../../domain/formato.js';
import { nombreCompleto } from '../../domain/consultas.js';
import { ajusteAnterior, armarLiquidacion, detalleLiquidacion, estadoLiquidacion, faltanMovimientos, hayEnMoneda, numeroTexto, pendiente } from '../../domain/liquidaciones.js';
import { datos, emitirLiquidacion } from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, cerrarModal, docFoot, docHead, hoyIso, imprimir, intentar } from '../base.js';
import { exacto } from './caja-operaciones.js';
import { nombreCuenta } from './gastos.js';

const MONEDAS = [['ARS', 'En pesos'], ['USD', 'En dólares']];
const netos = (l) => MONEDAS.filter(([m]) => hayEnMoneda(l, m)).map(([m]) => exacto(l.totales[m].neto, m)).join(' · ') || exacto(0, 'ARS');
const delPropietario = (d, ownerId) => d.liquidaciones.filter((l) => l.ownerId === ownerId).sort((a, b) => (b.numero || 0) - (a.numero || 0));

export function listaLiquidaciones(d, ownerId) {
  const lista = delPropietario(d, ownerId);
  if (!lista.length) return '<div class="empty-state">Todavía no hay liquidaciones</div>';
  return `<table><thead><tr><th>Número</th><th>Fecha</th><th class="num">Neto</th><th>Estado</th><th></th></tr></thead><tbody>${lista.map((l) => `<tr>
    <td>${esc(numeroTexto(l.numero))}</td><td class="tnum">${fdate(l.fecha)}</td><td class="num tnum">${netos(l)}</td><td>${esc(estadoLiquidacion(l, d.liquidaciones))}</td>
    <td style="text-align:right;"><button class="btn btn-sm btn-ghost" data-accion="ver-liquidacion" data-id="${esc(l.id)}">Ver</button><button class="btn btn-sm btn-ghost" data-accion="imprimir-liquidacion" data-id="${esc(l.id)}">Imprimir</button></td></tr>`).join('')}</tbody></table>`;
}

const renglon = (texto, fecha, monto, moneda) => `<tr><td>${esc(texto)}</td><td>${fecha ? fdate(fecha) : ''}</td><td class="num">${exacto(monto, moneda)}</td></tr>`;

function detalleHtml(grupo, moneda) {
  return grupo.propiedades.map((p) => `<div class="doc-grupo">${esc(p.direccion)}</div>
    <table class="doc-lineas"><thead><tr><th>Concepto</th><th>Fecha</th><th class="num">Monto</th></tr></thead><tbody>
    ${p.cobros.map((c) => renglon(`Cobrado – ${c.mes} – ${c.inquilino}`, c.fecha, c.monto, moneda)).join('')}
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
    ${fila('Cobrado', t.cobrado)}${fila('Honorarios', -t.honorarios)}${fila('Gastos', -t.gastos)}${fila('Arreglos', -t.arreglos)}${fila('Saldo anterior', t.saldoAnterior)}
    ${ajuste && ajuste[moneda] ? fila(`(el saldo anterior incluye este ajuste por operaciones anuladas después de la liquidación ${numeroTexto(ajuste.anterior.numero)})`, ajuste[moneda]) : ''}
    <tr class="doc-total"><td colspan="2">Neto a favor del propietario</td><td class="num">${exacto(t.neto, moneda)}</td></tr>
    ${pagos.map((p) => `<tr><td colspan="2">Pagado el ${fdate(p.fecha)} – ${esc(nombreCuenta(d, perfil, p.cuentaId))}</td><td class="num">${exacto(p.monto, moneda)}</td></tr>`).join('')}
    ${pagos.length ? fila('Pendiente de pago', pendiente(l)[moneda]) : ''}
    </tbody></table>`;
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
    <div class="doc-sign"><div>Firma del propietario</div><div>Aclaración</div></div>
    <div class="doc-nofactura">Documento no válido como factura</div>
    ${docFoot()}`;
}

const buscar = (d, id) => d.liquidaciones?.find((x) => x.id === id);

function imprimirLiquidacion(d, perfil, l) {
  if (!d.movimientos || faltanMovimientos(l, d.movimientos)) { aviso('Todavía se están leyendo los movimientos de esta liquidación. Intentá de nuevo.'); return; }
  imprimir([liquidacionHtml(d, perfil, l)]);
}

function verModal(d, perfil, l) {
  const box = abrirModal(`<div class="doc doc-preview" id="lqVista">${liquidacionHtml(d, perfil, l)}</div>${botonesModal('Imprimir', 'lqImprimir')}`, true);
  box.querySelector('#lqImprimir').onclick = () => imprimirLiquidacion(datos(), perfil, buscar(datos(), l.id) || l);
}

// Resumen y confirmación. Al confirmar se vuelve a armar con los datos de ese momento; si cambiaron, no se guarda.
function emitir(perfil, ownerId) {
  const armar = () => {
    const d = datos();
    if (!d.movimientos || !d.liquidaciones) throw new Error('Todavía se están leyendo los datos. Intentá de nuevo.');
    return armarLiquidacion({ ownerId, movimientos: d.movimientos, contratos: d.contratos, liquidaciones: d.liquidaciones, usuario: perfil, fecha: hoyIso() });
  };
  let armado;
  try { armado = armar(); } catch (e) { aviso(e.message); return; }
  const l = armado.liquidacion;
  const nuevos = l.movimientos.length;
  const quien = nombreCompleto(datos().personas.find((x) => x.id === ownerId));
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:10px;">Emitir liquidación ${esc(numeroTexto(l.numero))}</div>
    <div id="lqResumen" style="margin-bottom:6px;">Para ${esc(quien)}: ${nuevos === 1 ? '1 movimiento nuevo' : nuevos + ' movimientos nuevos'}. Neto: <b>${netos(l)}</b>.</div>
    <div class="page-sub">Emitir no paga nada: es el detalle para que el propietario lo firme.</div>
    ${botonesModal('Emitir', 'lqEmitir')}`);
  const ok = box.querySelector('#lqEmitir');
  ok.onclick = async () => {
    let ahora;
    try { ahora = armar(); } catch (e) { aviso(e.message); return; }
    if (JSON.stringify(ahora) !== JSON.stringify(armado)) { aviso('Los datos cambiaron mientras confirmabas. Cerrá y volvé a intentarlo.'); return; }
    ok.disabled = true;
    if (!(await intentar(() => emitirLiquidacion(ahora.id, ahora.liquidacion), 'Liquidación emitida'))) { ok.disabled = false; return; }
    cerrarModal();
    const d = datos();
    const guardada = buscar(d, ahora.id) || { id: ahora.id, ...ahora.liquidacion };
    verModal({ ...d, liquidaciones: [...(d.liquidaciones || []).filter((x) => x.id !== ahora.id), guardada] }, perfil, guardada);
  };
}

export const acciones = {
  'emitir-liquidacion': ({ perfil, ds }) => emitir(perfil, ds.id),
  'ver-liquidacion': ({ d, perfil, ds }) => { const l = buscar(d, ds.id); if (l && d.movimientos) verModal(d, perfil, l); },
  'imprimir-liquidacion': ({ d, perfil, ds }) => { const l = buscar(d, ds.id); if (l) imprimirLiquidacion(d, perfil, l); },
};
