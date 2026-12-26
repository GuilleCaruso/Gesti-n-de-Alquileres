// La ventana "Registrar cobro": lee el formulario, lo valida y arma el pago. Guardarlo es cosa de services/cobros.js.
import { esc, money, nombreMoneda, periodoLabel } from '../../domain/formato.js';
import { alquilerDelPeriodo, diasProporcionales, tramoProporcional, idPago, nombreCompleto } from '../../domain/consultas.js';
import { conEstado, montoPagado, sumaCargos } from '../../domain/negocio.js';
import { conCargos, parteDeCargos } from '../../domain/cargos.js';
import { errorDeMonto, totalesCobro } from '../../domain/cobranzas.js';
import { cuentasDeCobro, COBRO_DEL_ADMIN, cobroSinCuentaSoloAdmin, pideCuenta } from '../../domain/caja.js';
import { buscarOperacion, normalizarOperacion, operacionValida } from '../../domain/operacion.js';
import { fechaPosteriorAHoy } from '../../domain/permisos.js';
import { datos, pagosAnteriores } from '../../services/datos.js';
import { crearCobros } from '../../services/cobros.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, hoyIso, intentar, modalAbierto, numero } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { icon } from '../icons.js';
import { lineaCargo, verRecibo } from './recibo.js';

const { registrarCobro } = crearCobros({ aviso, intentar });

// sin los cargos leídos no se sabe cuánto se debe
export const faltanCargos = (d) => {
  if (d.cargosListos && !d.errorCargos) return false;
  aviso('Todavía no se pudieron leer los gastos a cargo de inquilinos. Revisá la conexión e intentá de nuevo.');
  return true;
};

// Cómo estaba el mes, para deshacer el cobro. Uno vacío que quedó de otra moneda no cuenta.
export function previoDe(guardado, contrato) {
  const g = guardado && ((guardado.pagado || 0) > 0 || (guardado.cobros || []).length > 0 || !guardado.moneda || guardado.moneda === (contrato.moneda || 'ARS')) ? guardado : null;
  return g ? { estado: conEstado(g).estado, pagado: montoPagado(g), fechaPago: g.fechaPago || null, medio: g.medio || null, expensas: g.expensas || 0, servicios: g.servicios || 0, cobros: g.cobros || [], importe: g.importe } : null;
}

// Bajo "Alquiler", cuando se escribe otro importe que el del mes (`p.importe`).
export const notaAlquiler = (escrito, contrato, p) => (escrito !== p.importe ? `Solo para este mes (${tramoProporcional(contrato || {}, p) ? 'el proporcional es' : 'el contrato dice'} ${money(p.importe, p.moneda)}). Si el contrato está mal, corregilo en el contrato o en Aumentos.` : '');

const textoSinCuenta = (medio, moneda) => `No hay ninguna cuenta activa en ${nombreMoneda(moneda)} para cobrar ${medio === 'Efectivo' ? 'en efectivo' : 'por transferencia'}. La tiene que cargar el administrador en Configuración → Cuentas.`;

export function cobrarModal(d, perfil, p) {
  // `p` trae los cargos y el estado calculados; `guardado` es lo que está en la base (para deshacer y comparar)
  const guardado = d.pagos.find((x) => x.id === p.id) || null;
  const cargos = p.cargos || [];
  const aCobrarCargos = sumaCargos(p);
  // en un mes partido se avisa cuántos días se están cobrando (con el contrato terminado no hay alquiler que prorratear)
  const contrato = d.contratos.find((x) => x.id === p.contractId);
  // uno ya registrado con otro importe (de antes, o cambiado a mano) no se presenta como proporcional
  const tramo = contrato && !p.soloCargos && (p.nuevo || tramoProporcional(contrato, p)) ? diasProporcionales(contrato, p.periodo) : null;
  const huellaCargos = (lista) => JSON.stringify((lista || []).map((x) => [x.id, x.monto]));
  const c = d.contratos.find((x) => x.id === p.contractId);
  const pr = d.propiedades.find((x) => x.id === c.propertyId) || {};
  const t = d.personas.find((x) => x.id === c.tenantId);
  const pagadoYa = p.estado === 'Parcial' ? p.pagado || 0 : 0;
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:6px;">Registrar cobro</div>
    <div class="page-sub" style="margin-bottom:14px;">${esc(pr.direccion)} — ${esc(nombreCompleto(t))} — ${periodoLabel(p.periodo)}</div>
    <div class="form-grid" style="margin-bottom:12px;">
      <div class="field"><label for="coAlq">Alquiler${p.moneda === 'USD' ? ' (dólares)' : ''}</label><input type="number" id="coAlq" min="0" step="any" value="${p.importe}" style="text-align:right;"><span class="cell-sub" id="coAlqNota"></span></div>
      <div class="field"><label for="coExp">Expensas</label><input type="number" id="coExp" min="0" step="100" value="${p.expensas || 0}" style="text-align:right;"></div>
      <div class="field"><label for="coServ">Servicios</label><input type="number" id="coServ" min="0" step="100" value="${p.servicios || 0}" style="text-align:right;"></div>
      <div class="field"><label>Total del mes</label><input id="coTotal" disabled style="text-align:right; font-weight:700;"></div>
      <div class="field"><label for="coMonto" id="coMontoLabel">Cobrado ahora</label><input type="number" id="coMonto" min="0" style="text-align:right;"></div>
      <div class="field"><label for="coFecha">Fecha de pago</label>${inputFecha('coFecha', hoyIso())}</div>
      <div class="field field-ancho"><label for="coMedio">Medio de pago</label><select id="coMedio"><option>Efectivo</option><option>Transferencia</option></select></div>
      <div class="field field-ancho" id="coCuentaFila" style="display:none;"><label for="coCuenta">Cuenta donde entra</label><select id="coCuenta"></select><span class="cell-sub" id="coCuentaNota" style="color:var(--danger-600);"></span></div>
      <div class="field field-ancho" id="coOperacionFila" style="display:none;"><label for="coOperacion">N° de operación</label><textarea id="coOperacion" rows="1" autocomplete="off"></textarea><span class="cell-sub">El del comprobante del inquilino.</span></div>
    </div>
    <div class="note-banner warn" id="coDup" style="display:none; margin-bottom:12px;">${icon('alert')}<div><b id="coDupTexto"></b><div style="margin-top:6px;"><button type="button" class="btn btn-sm" id="coDupOk">Registrar igual</button></div></div></div>
    ${tramo ? `<div class="note-banner info" style="margin-bottom:12px;">${icon('alert')}<div><b>Mes proporcional</b>: del ${tramo.desde} al ${tramo.hasta} (${tramo.dias} de ${tramo.total} días). El alquiler del mes entero es ${money(alquilerDelPeriodo(contrato, p.periodo), p.moneda)}. Expensas y servicios van enteros.</div></div>` : ''}
    ${cargos.length ? `<div id="coCargos" class="cell-sub" style="margin-bottom:12px;">${cargos.map((x) => `<div>${esc(lineaCargo(x, p.moneda))}</div>`).join('')}<div>Se suman al total del mes.</div></div>` : ''}
    <div class="cell-sub" id="coSinDueno" style="display:none; color:var(--warn-600); margin-bottom:12px;">${icon('alert')} Este contrato no tiene propietario cargado: la plata queda como «Sin asignar».</div>
    ${c.estado === 'Activo' && !p.soloCargos ? `<label id="coRecordarFila" style="display:none; gap:8px; align-items:flex-start; font-weight:600; margin-bottom:12px;"><input type="checkbox" id="coRecordar" checked style="margin-top:3px;"> <span>Usar estas expensas y servicios también los próximos meses<br><span class="cell-sub" style="font-weight:400;">Destildalo si es un gasto solo de este mes.</span></span></label>` : ''}
    ${botonesModal('Confirmar cobro', 'coOk')}`, true);
  const expContrato = c.expensas && c.expensas.aplica ? c.expensas.monto || 0 : 0;
  // ¿cambiaron las expensas o los servicios respecto de lo que el contrato trae todos los meses?
  const cambioFijos = () => numero('coExp') !== expContrato || numero('coServ') !== (c.serviciosMes || 0);
  const importe = () => numero('coAlq');
  const totales = () => totalesCobro({ alquiler: importe(), expensas: numero('coExp'), servicios: numero('coServ'), cargos: aCobrarCargos, pagadoYa });
  const refrescar = () => {
    const { total, saldo } = totales();
    box.querySelector('#coTotal').value = money(total, p.moneda);
    box.querySelector('#coMontoLabel').textContent = `Cobrado ahora (falta ${money(saldo, p.moneda)}${pagadoYa ? ', ya pagó ' + money(pagadoYa, p.moneda) : ''})`;
    box.querySelector('#coMonto').value = saldo;
    const filaRec = box.querySelector('#coRecordarFila');
    if (filaRec) filaRec.style.display = cambioFijos() ? 'flex' : 'none';
    box.querySelector('#coAlqNota').textContent = notaAlquiler(importe(), contrato, p);
  };
  ['coAlq', 'coExp', 'coServ'].forEach((i) => box.querySelector('#' + i).addEventListener('input', refrescar));
  refrescar();
  const moneda = c.moneda || 'ARS';
  const opcionesCuenta = () => cuentasDeCobro(d.cuentas, perfil, campo('coMedio'), moneda);
  // la cuenta se pide solo desde la fecha de arranque (con la fecha mal escrita no se muestra: se avisa al confirmar)
  const refrescarCuenta = () => {
    const f = fecha('coFecha');
    const pide = f !== null && pideCuenta(d.caja?.fechaArranque, f || hoyIso());
    box.querySelector('#coCuentaFila').style.display = pide ? '' : 'none';
    box.querySelector('#coSinDueno').style.display = pide && !c.ownerId ? 'block' : 'none';
    if (!pide) return;
    const lista = opcionesCuenta();
    const sel = box.querySelector('#coCuenta');
    const elegida = lista.some((x) => x.id === sel.value) ? sel.value : lista.length === 1 ? lista[0].id : '';
    sel.innerHTML = (lista.length === 1 ? '' : '<option value="">Elegí la cuenta</option>') + lista.map((x) => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join('');
    sel.value = elegida;
    box.querySelector('#coCuentaNota').textContent = !d.cuentasListas ? 'Leyendo las cuentas…' : lista.length ? '' : textoSinCuenta(campo('coMedio'), moneda);
  };
  box.querySelector('#coMedio').addEventListener('change', refrescarCuenta);
  // el número repetido se registra solo si se confirma ese mismo número
  let confirmada = null;
  const sinAvisoDuplicado = () => { box.querySelector('#coDup').style.display = 'none'; };
  const refrescarOperacion = () => {
    box.querySelector('#coOperacionFila').style.display = campo('coMedio') === 'Transferencia' ? '' : 'none';
    sinAvisoDuplicado();
  };
  box.querySelector('#coMedio').addEventListener('change', refrescarOperacion);
  const operacionCampo = box.querySelector('#coOperacion');
  // en el celular 40 caracteres no entran en un renglón: el campo crece para mostrarlos enteros
  operacionCampo.addEventListener('input', () => {
    operacionCampo.style.height = 'auto';
    operacionCampo.style.height = `${operacionCampo.scrollHeight + operacionCampo.offsetHeight - operacionCampo.clientHeight}px`;
    sinAvisoDuplicado();
  });
  operacionCampo.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  refrescarOperacion();
  ['input', 'change'].forEach((ev) => box.querySelector('#coFecha').addEventListener(ev, refrescarCuenta));
  refrescarCuenta();
  const boton = box.querySelector('#coOk');
  boton.onclick = async () => {
    const monto = Math.round(numero('coMonto') * 100) / 100;
    const error = errorDeMonto({ monto, alquiler: importe(), soloCargos: p.soloCargos, cantidadCobros: (p.cobros || []).length, saldoAntes: totales().total - pagadoYa, moneda: p.moneda });
    if (error) { aviso(error); return; }
    const fechaPago = fecha('coFecha');
    if (fechaPago === null) { aviso('La fecha de pago está mal escrita: usá dd/mm/aaaa'); return; }
    if (fechaPago && fechaPosteriorAHoy(fechaPago)) { aviso('La fecha de pago no puede ser posterior a hoy'); return; }
    const ahora = datos();
    if (faltanCargos(ahora)) return;
    const ahoraCargos = conCargos({ ...p, cargos: undefined }, ahora.cargos).cargos;
    if (huellaCargos(ahoraCargos) !== huellaCargos(cargos)) { aviso('Los cargos de este mes cambiaron. Cerrá la ventana y volvé a abrirla.'); return; }
    // sin saber si ya hay fecha de arranque no se cobra: podría quedar un cobro sin su movimiento
    if (!d.cajaLista || d.errorCaja) { aviso('Todavía no se pudo leer la configuración de caja. Revisá la conexión e intentá de nuevo.'); return; }
    let cuenta = null;
    if (pideCuenta(d.caja?.fechaArranque, fechaPago || hoyIso())) {
      if (!d.cuentasListas || d.errorCuentas) { aviso('Todavía no se pudieron leer las cuentas. Revisá la conexión e intentá de nuevo.'); return; }
      if ((p.moneda || moneda) !== moneda) { aviso(`Este cobro está en ${nombreMoneda(p.moneda)} y el contrato en ${nombreMoneda(moneda)}: revisá la moneda del contrato antes de cobrar.`); return; }
      const lista = opcionesCuenta();
      if (!lista.length) { aviso(textoSinCuenta(campo('coMedio'), moneda)); return; }
      cuenta = lista.find((x) => x.id === campo('coCuenta'));
      if (!cuenta) { refrescarCuenta(); aviso('Elegí la cuenta donde entra la plata'); return; }
    } else if (cobroSinCuentaSoloAdmin(d.caja, perfil)) {
      aviso(COBRO_DEL_ADMIN); return;
    } else if (cargos.length) {
      // sin movimiento, al propietario no le volvería lo que adelantó
      aviso('Este mes tiene reintegros: la fecha de pago tiene que ser desde la fecha de arranque de la caja'); return;
    }
    let operacion = null;
    if (campo('coMedio') === 'Transferencia') {
      operacion = normalizarOperacion(campo('coOperacion'));
      if (!operacionValida(operacion)) {
        aviso(operacion ? 'El N° de operación tiene que tener de 4 a 40 letras o números' : 'Cargá el N° de operación del comprobante');
        return;
      }
      if (operacion !== confirmada) {
        boton.disabled = true;
        let viejos;
        try { viejos = await pagosAnteriores(); } catch (e) {
          console.error(e);
          aviso('No se pudo revisar si ese comprobante ya se registró. Revisá la conexión e intentá de nuevo.');
          boton.disabled = false;
          return;
        }
        boton.disabled = false;
        // mientras se leía pudieron cerrar la ventana
        if (!boton.isConnected || !modalAbierto()) return;
        const repetido = buscarOperacion([...datos().pagos, ...viejos], operacion);
        if (repetido) {
          const numeroContrato = d.contratos.find((x) => x.id === repetido.contractId)?.numero || '—';
          box.querySelector('#coDupTexto').textContent = `Este comprobante ya se registró en el contrato N° ${numeroContrato}, ${periodoLabel(repetido.periodo)}`;
          box.querySelector('#coDup').style.display = '';
          box.querySelector('#coDupOk').onclick = () => { confirmada = operacion; sinAvisoDuplicado(); boton.onclick(); };
          return;
        }
      }
    }
    const { base, total: nuevoTotal } = totales();
    const cobros = [...(p.cobros || []), { fecha: fechaPago || hoyIso(), monto, medio: campo('coMedio'), ...(operacion ? { operacion } : {}) }];
    const pagado = montoPagado({ cobros });
    const completo = Math.round(pagado * 100) >= Math.round(nuevoTotal * 100);
    const prev = previoDe(guardado, c);
    const aCargos = parteDeCargos({ monto, base, cargos: aCobrarCargos, pagadoYa, cobros: p.cobros });
    if (aCargos) cobros.at(-1).cargos = aCargos;
    const registro = {
      contractId: p.contractId, periodo: p.periodo, importe: importe(), vencimiento: p.vencimiento, moneda: p.moneda || 'ARS',
      expensas: numero('coExp'), servicios: numero('coServ'),
      estado: completo ? 'Pagado' : 'Parcial', pagado,
      fechaPago: fechaPago || hoyIso(), medio: campo('coMedio'),
      cobros,
    };
    const id = idPago(p.contractId, p.periodo);
    const recordar = c.estado === 'Activo' && cambioFijos() && box.querySelector('#coRecordar')?.checked;
    const fijos = { expensas: { aplica: registro.expensas > 0, monto: registro.expensas }, serviciosMes: registro.servicios };
    if (cuenta) boton.disabled = true; // un doble clic dejaría un movimiento sin cobro
    const ok = await registrarCobro({
      d, perfil, contrato: c, propiedad: pr, cobro: p, guardado, prev, registro, id, monto, aCargos, cargos, cuenta, recordar, fijos,
      mensaje: completo ? 'Cobro registrado' : `Pago parcial registrado — faltan ${money(nuevoTotal - pagado, p.moneda)}`,
    });
    if (!ok) boton.disabled = false;
    if (ok) {
      cerrarModal();
      verRecibo(d, { ...p, ...registro, id }, { monto, previo: pagadoYa, operacion });
    }
  };
}
