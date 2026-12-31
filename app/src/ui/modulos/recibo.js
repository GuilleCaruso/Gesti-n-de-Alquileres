// Lo que se imprime de Cobranzas: el recibo, los recibos del mes y la planilla de control.
import { esc, exacto, fdate, money, nombreMoneda, numeroALetras, periodoLabel, totalMonedas } from '../../domain/formato.js';
import { mesDelContrato, textoMesContrato, cobrosDelMes, tramoProporcional, nombreCompleto } from '../../domain/consultas.js';
import { pagoTotal, pendienteActualizacion, sumaCargos } from '../../domain/negocio.js';
import { datosRecibo, saldoRecibo } from '../../domain/cobranzas.js';
import { esAdmin } from '../../domain/permisos.js';
import { abrirModal, aviso, botonesModal, cerrarModal, docFoot, docHead, hoyIso, imprimir, INMOBILIARIA, LOGO, perfilEnUso } from '../base.js';
import { icon } from '../icons.js';
import { elegirCelular, mensajeRecibo, nombreArchivoRecibo } from '../../domain/recibo-whatsapp.js';
import { copiarImagen, descargarImagen, enviarRecibo, imagenDelRecibo, textoAvisoCopia, textoAvisoEnvio } from '../recibo-whatsapp.js';
import { dejarTicket } from '../../services/tickets.js';
import { personaModal } from './personas.js';

export const lineaCargo = (c, moneda) => `Reintegro – ${c.concepto} – ${money(c.monto, moneda)}`;

// ---------- recibo ----------
export function reciboHtml(d, p, opc) {
  const c = d.contratos.find((x) => x.id === p.contractId);
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || {};
  const P = (id) => d.personas.find((x) => x.id === id);
  const recibidoDe = [P(c.tenantId), c.tenantId2 ? P(c.tenantId2) : null].filter(Boolean).map(nombreCompleto).join(' y ');
  const [y, m] = p.periodo.split('-').map(Number);
  const tramo = tramoProporcional(c, p);
  const desde = new Date(y, m - 1, tramo ? tramo.desde : 1).toLocaleDateString('es-AR');
  const hasta = (tramo ? new Date(y, m - 1, tramo.hasta) : new Date(y, m, 0)).toLocaleDateString('es-AR');
  const { monto, previo, fecha: fechaCobro, operacion, cuentaCorriente } = datosRecibo(p, opc);
  const total = pagoTotal(p);
  const { saldo, parcial } = saldoRecibo(total, previo, monto);
  const $ = (n) => money(n, p.moneda);
  const letras = numeroALetras(monto);
  const nota = saldo > 0 ? ' (pago a cuenta)' : previo > 0 ? ' (cancela el saldo del mes)' : '';
  // en un pago parcial lo importante es cuánto pagó, cuánto debía y cuánto le queda
  const desglose = parcial ? `
          <div><span class="kv-label">Total del mes</span><div class="tnum">${$(total)}</div><div class="receipt-mini">alquiler ${$(p.importe)}${p.expensas ? ' + exp ' + $(p.expensas) : ''}${p.servicios ? ' + serv ' + $(p.servicios) : ''}${p.cargos ? ' + reintegros ' + $(sumaCargos(p)) : ''}</div></div>
          <div class="receipt-destacado"><span class="kv-label">Pagó ahora</span><div class="tnum">${$(monto)}</div>${previo ? `<div class="receipt-mini">antes ya había pagado ${$(previo)}</div>` : ''}</div>
          <div><span class="kv-label">${saldo > 0 ? 'Saldo pendiente' : 'Saldo'}</span><div class="tnum">${saldo > 0 ? $(saldo) : 'Cancelado'}</div></div>` : `
          <div><span class="kv-label">Alquiler</span><div class="tnum">${$(p.importe)}</div></div>
          <div><span class="kv-label">Expensas</span><div class="tnum">${p.expensas ? $(p.expensas) : '—'}</div></div>
          <div><span class="kv-label">Servicios</span><div class="tnum">${p.servicios ? $(p.servicios) : '—'}</div></div>`;
  return `
    <div class="receipt-print"><div class="receipt-box">
      <div class="receipt-side"><div>RECIBO DE ALQUILER</div><div class="receipt-nofactura">DOCUMENTO NO VÁLIDO COMO FACTURA</div></div>
      <div class="receipt-body">
        <div class="receipt-head"><img src="${LOGO}" alt=""><div class="receipt-org"><b>${esc(INMOBILIARIA.nombre)}</b><div>${esc(INMOBILIARIA.localidad)} · ${esc(INMOBILIARIA.telefono)}</div></div></div>
        <div class="receipt-row"><span class="rl">Contrato N°</span><span class="rv">${esc(c.numero || '—')}</span><span class="rl" style="margin-left:14px;">Fecha</span><span class="rv">${fdate(fechaCobro || p.fechaPago || hoyIso())}</span></div>
        <div class="receipt-row"><span class="rl">Recibido de</span><span class="rv">${esc(recibidoDe)}</span></div>
        <div class="receipt-row"><span class="rl">La suma de ${p.moneda === 'USD' ? 'US$' : '$'}</span><span class="rv tnum">${Math.round(monto).toLocaleString('es-AR')}${nota}</span></div>
        <div class="receipt-row"><span class="rl" style="white-space:normal;">${esc(letras.charAt(0).toUpperCase() + letras.slice(1))} ${nombreMoneda(p.moneda)}</span></div>
        <div class="receipt-row"><span class="rl">Por alquiler de</span><span class="rv">${esc(pr.direccion)}, ${esc(pr.localidad)}</span></div>
        <div class="receipt-row"><span class="rl">Correspondiente a</span><span class="rv">${periodoLabel(p.periodo)} (del ${desde} al ${hasta})${textoMesContrato(mesDelContrato(c, p.periodo)) ? ` · <b>${textoMesContrato(mesDelContrato(c, p.periodo)).replace(/^mes/, 'Mes')} del contrato</b>` : ''}</span></div>${operacion ? `
        <div class="receipt-row"><span class="rl">Medio de pago</span><span class="rv">Transferencia – Op. N° ${esc(operacion)}</span></div>` : cuentaCorriente ? `
        <div class="receipt-row"><span class="rl">Medio de pago</span><span class="rv">Cuenta corriente</span></div>` : ''}
        <div class="receipt-breakdown">${desglose}
        </div>${p.cargos ? `
        <div class="receipt-mini receipt-cargos">${p.cargos.map((x) => `<div class="tnum">${esc(lineaCargo(x, p.moneda))}</div>`).join('')}<div class="tnum"><b>Total del mes ${$(total)}</b></div></div>` : ''}
        <div class="receipt-sign">Firma _______________________________</div>
      </div>
    </div></div>`;
}
const CORTE = '<div class="receipt-cut"><span>✂ cortar aquí</span></div>';

export function verRecibo(d, p, opc) {
  const { monto, operacion } = datosRecibo(p, opc);
  const c = d.contratos.find((x) => x.id === p.contractId);
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || {};
  mostrarRecibo(d, c, {
    html: reciboHtml(d, p, opc), porWhatsApp: !!operacion, archivo: nombreArchivoRecibo(c.numero, p.periodo), reabrir: () => verRecibo(d, p, opc),
    ticket: { contratos: [c.id], periodo: p.periodo, detalle: `Recibo por ${exacto(monto, p.moneda)}` },
    mensaje: (nombre) => mensajeRecibo({ nombre, periodo: p.periodo, direccion: pr.direccion || '', importe: monto, moneda: p.moneda, operacion }),
  });
}

// La ventana de un recibo: verlo, imprimirlo y, si se pagó por transferencia, mandarlo por WhatsApp.
export function mostrarRecibo(d, c, { html, porWhatsApp, archivo, mensaje, reabrir, ticket }) {
  const inquilinos = [c.tenantId, c.tenantId2].map((id) => d.personas.find((x) => x.id === id)).filter(Boolean);
  const destino = porWhatsApp ? elegirCelular(inquilinos) : null;
  const botones = `
      <button class="btn" id="rwCopiar">Copiar recibo</button>
      <button class="btn" id="rwDescargar">Descargar recibo</button>`;
  const whatsapp = !porWhatsApp ? '' : destino ? `
    <div id="rwBloque" class="mt-14">
      <div class="fila envuelve">
        <button class="btn" id="rwBoton">${icon('phone')}Enviar recibo por WhatsApp</button>${botones}
      </div>
      <div class="cell-sub mt-4">Copia el recibo y abre el chat del inquilino. En WhatsApp: Ctrl+V y Enter.</div>
      <div class="note-banner info" id="rwAviso" role="status" style="display:none; margin-top:10px;"></div>
    </div>` : `
    <div id="rwBloque" class="mt-14">
      <div class="fila envuelve">
        <button class="btn" disabled>${icon('phone')}Enviar recibo por WhatsApp</button>${botones}
      </div>
      <div class="cell-sub mt-4">El inquilino no tiene un celular válido cargado. <a href="#" id="rwFicha">Abrir su ficha</a></div>
      <div class="note-banner info" id="rwAviso" role="status" style="display:none; margin-top:10px;"></div>
    </div>`;
  const box = abrirModal(`<div class="recibo-vista">${html}</div>` + whatsapp + `
    <div class="mt-18 fila al-final envuelve">
      <button class="btn" data-cerrar>Cerrar</button>
      <button class="btn btn-primary" id="imprimirRecibo">${icon('printer')}Imprimir</button>
    </div>`, true);
  box.querySelector('#imprimirRecibo').onclick = () => { imprimir([html]); dejarTicket('recibo-imprimir', ticket); };
  const ficha = box.querySelector('#rwFicha');
  if (ficha) ficha.onclick = (e) => { e.preventDefault(); personaModal(d, inquilinos[0]?.id, reabrir); };
  if (!porWhatsApp) return;
  // la imagen se arma al abrir: en el clic ya está lista y el navegador deja usar el portapapeles
  const imagen = imagenDelRecibo(box.querySelector('.receipt-print'));
  imagen.catch((e) => console.error(e));
  const aviso_ = box.querySelector('#rwAviso');
  const mostrar = (texto) => { aviso_.textContent = texto; aviso_.style.display = texto ? '' : 'none'; };
  const copiar = box.querySelector('#rwCopiar');
  copiar.onclick = async () => {
    copiar.disabled = true;
    try {
      const copiado = await copiarImagen(imagen);
      mostrar(textoAvisoCopia(copiado));
      if (copiado) dejarTicket('recibo-copiar', ticket);
    } finally { copiar.disabled = false; }
  };
  const descargar_ = box.querySelector('#rwDescargar');
  descargar_.onclick = async () => {
    descargar_.disabled = true;
    try {
      await descargarImagen(imagen, archivo);
      mostrar(`Recibo descargado como ${archivo}.`);
      dejarTicket('recibo-descargar', ticket);
    } catch (e) {
      console.error(e);
      aviso('No se pudo preparar la imagen del recibo. Probá de nuevo o imprimilo.');
    } finally { descargar_.disabled = false; }
  };
  const boton = box.querySelector('#rwBoton');
  if (!boton) return;
  const nombre = destino.persona.nombre || nombreCompleto(destino.persona);
  boton.onclick = async () => {
    boton.disabled = true;
    try {
      const r = await enviarRecibo({ imagen, telefono: destino.telefono, mensaje: mensaje(nombre), archivo });
      const texto = textoAvisoEnvio(r, nombre);
      mostrar(texto);
      if (r.via !== 'cancelado') dejarTicket(r.via === 'compartido' ? 'recibo-compartir' : 'recibo-enviar', ticket);
    } catch (e) {
      console.error(e);
      aviso('No se pudo preparar la imagen del recibo. Probá de nuevo o imprimilo.');
    } finally {
      boton.disabled = false;
    }
  };
}

// ---------- recibos del mes ----------
export function recibosDelMesModal(d, periodo) {
  const hoy = hoyIso();
  // los meses impagos de contratos finalizados se cobran desde Cobranzas: no se imprimen con el resto
  const cobros = cobrosDelMes(d.contratos, d.pagos, periodo, hoy, d.cargos, { deudaFinalizados: false });
  const C = (id) => d.contratos.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || {};
  const pend = cobros.filter((p) => { const c = C(p.contractId); return c && c.estado === 'Activo' && pendienteActualizacion(c, hoy); });
  const listos = cobros.length - pend.length;
  const box = abrirModal(`
    <div class="section-title mb-4">Imprimir recibos — ${periodoLabel(periodo)}</div>
    <div class="page-sub mb-14">Un recibo por alquiler del mes, cobrado o no, por el importe completo. Dos recibos por hoja A4.</div>
    <div class="task-list mb-14">
      <div class="task-row"><span class="task-dot" style="background:var(--ok-600)"></span><div class="task-text"><b>${listos}</b> listos</div></div>
      <div class="task-row"><span class="task-dot" style="background:var(--warn-600)"></span><div class="task-text"><b>${pend.length}</b> con actualización pendiente${pend.length ? `<div class="task-sub">Saldrían con el alquiler anterior: ${pend.map((p) => esc(PR(C(p.contractId).propertyId).direccion)).join(' · ')}</div>` : ''}</div>${pend.length ? '<button class="btn btn-sm" data-cerrar data-nav="/aumentos">Ir a Aumentos</button>' : ''}</div>
    </div>
    ${pend.length ? `<div class="mb-12" style="display:flex; flex-direction:column; gap:8px;">
      <label class="fila al-centro"><input type="radio" name="rcAlcance" value="todos" data-sin-datos checked> Todos (${cobros.length})</label>
      <label class="fila al-centro"><input type="radio" name="rcAlcance" value="listos" data-sin-datos> Solo los listos (${listos})</label></div>` : ''}
    <label class="mb-6 fila al-centro"><input type="checkbox" id="rcPlanilla" data-sin-datos checked> Incluir planilla de control (primera hoja)</label>
    ${botonesModal('Imprimir', 'rcOk')}`, true);
  box.querySelector('#rcOk').onclick = () => {
    const sel = box.querySelector('input[name="rcAlcance"]:checked');
    const lista = sel && sel.value === 'listos' ? cobros.filter((p) => !pend.includes(p)) : cobros;
    if (!lista.length) { aviso('No hay recibos para imprimir'); return; }
    const paginas = [];
    if (box.querySelector('#rcPlanilla').checked) paginas.push(planillaHtml(d, lista, pend, periodo));
    for (let i = 0; i < lista.length; i += 2) {
      const entero = (p) => reciboHtml(d, p, { monto: pagoTotal(p), previo: 0, cuentaCorriente: p.estado === 'Pagado' && (p.cobros || []).length > 0 && p.cobros.every((x) => x.cuentaCorriente) });
      paginas.push(entero(lista[i]) + (lista[i + 1] ? CORTE + entero(lista[i + 1]) : ''));
    }
    cerrarModal();
    imprimir(paginas);
    dejarTicket('recibos-del-mes', { contratos: lista.map((p) => p.contractId), periodo, detalle: `${lista.length} ${lista.length === 1 ? 'recibo' : 'recibos'}` });
  };
}

function planillaHtml(d, lista, pend, periodo) {
  const C = (id) => d.contratos.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || {};
  const P = (id) => d.personas.find((x) => x.id === id);
  const total = totalMonedas(lista.map((p) => [pagoTotal(p), p.moneda]));
  return docHead('Planilla de control de recibos', periodoLabel(periodo)) + `
    <table><thead><tr><th>Contrato</th><th>Propiedad</th><th>Inquilino</th><th class="num">Importe</th><th>Cobro</th><th>Actualización</th></tr></thead><tbody>
    ${lista.map((p) => { const c = C(p.contractId); return `<tr><td>${esc(c.numero || '—')}</td><td>${esc(PR(c.propertyId).direccion)}</td><td>${esc(nombreCompleto(P(c.tenantId)))}</td><td class="num">${money(pagoTotal(p), p.moneda)}</td><td>${esc(p.estado === 'Parcial' ? 'Parcial — ' + money(p.pagado, p.moneda) : p.estado)}</td><td>${pend.includes(p) ? '<span class="doc-warn">⚠ Pendiente</span>' : '✓'}</td></tr>`; }).join('')}
    <tr class="doc-total"><td colspan="3">${lista.length} recibos</td><td class="num">${esAdmin(perfilEnUso()) ? total : ''}</td><td colspan="2"></td></tr></tbody></table>
    ${docFoot()}`;
}
