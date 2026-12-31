// La ventana "Deshacer cobro": qué pagos tiene el mes, cuál se deshace y cómo queda. Deshacerlo es cosa de services/cobros.js.
import { nombreCompleto, periodoCerrado } from '../../domain/consultas.js';
import { mismosFijos } from '../../domain/deshacer-cobro.js';
import { esc, exacto, fdate, periodoLabel } from '../../domain/formato.js';
import { sumaCargos } from '../../domain/negocio.js';
import { abrirModal, cerrarModal, modalAbierto, motivosHtml, ponerMotivos } from '../base.js';
import { icon } from '../icons.js';

const nota = (clase, id, texto) => `<div class="note-banner ${clase} mb-12" id="${id}">${icon('alert')}<div>${texto}</div></div>`;

// `vista`: lo que arma services/cobros.js. `alConfirmar({ opcion, segun })`.
export function deshacerModal(d, vista, alConfirmar) {
  if (modalAbierto()) return; // un doble clic, o ya se abrió otra cosa mientras se leía
  const { pago, contrato: c, pagos, ultimo, todos } = vista;
  const mon = pago.moneda || c?.moneda || 'ARS';
  const $ = (n) => exacto(n, mon);
  const mes = periodoLabel(pago.periodo);
  const nombre = (id) => nombreCompleto(d.personas.find((x) => x.id === id));
  const donde = (x) => (x.cuentaCorriente ? `cuenta corriente de ${nombre(x.cuentaCorriente)}`
    : x.reservada ? 'cuenta del administrador' : d.cuentas.find((y) => y.id === x.cuentaId)?.nombre || `sin cuenta de caja${x.medio ? ` (${x.medio.toLowerCase()})` : ''}`);
  const puede = (o) => !!o && !o.motivo;
  const inicial = vista.conTodos ? 'todos' : 'ultimo';
  const opcion = (id, clave, titulo, texto, o) => `<label class="cd-opt"><input type="radio" name="dcAlcance" id="${id}" value="${clave}" data-sin-datos ${clave === inicial ? 'checked' : ''} ${puede(o) ? '' : 'disabled'}><span><b>${titulo}</b><span class="cell-sub">${esc(o.motivo || texto)}</span></span></label>`;
  const suma = (lista) => $(lista.reduce((s, x) => s + Math.round((x.monto || 0) * 100), 0) / 100);
  // si el pago que se quería sacar no es el último, poder sacar solo el último no alcanza
  const sePuede = puede(vista[inicial]);
  const inmueble = d.propiedades.find((x) => x.id === c?.propertyId);
  const box = abrirModal(`<div id="ventanaDeshacer">
    <div class="section-title mb-6">${sePuede ? 'Deshacer cobro' : 'Este cobro no lo podés deshacer'}</div>
    <div class="page-sub mb-12"><b>${esc(nombre(c?.tenantId))}</b> — ${esc(inmueble?.direccion || 'sin dirección')} — <b>${mes}</b></div>
    <div class="resliq-conceptos mb-12" id="dcPagos">${pagos.map((x) => `<div class="resliq-concepto"><span><b class="tnum">${$(x.monto)}</b> · ${fdate(x.fecha)} · ${esc(donde(x))}</span><span class="der">${x.quien ? `cargó ${esc(x.quien)}` : 'no quedó anotado quién lo cargó'}</span></div>`).join('')}</div>
    ${vista.firma ? `<div class="cell-sub mb-12">Además hay ${$(vista.firma)} cobrados con la firma: eso queda, y se anula aparte.</div>` : ''}
    ${!sePuede ? nota('warn', 'dcMotivo', esc(vista[inicial].motivo)) : `
    ${vista.conTodos ? nota('info', 'dcPosteriores', 'Después de ese pago hubo otros: para sacarlo hay que deshacer también los que vinieron después.') : ''}
    ${todos ? `<div class="cd-opciones mb-12" role="radiogroup" aria-label="Qué pagos se deshacen">
      ${opcion('dcUltimo', 'ultimo', 'Solo el último pago', `${suma(pagos.slice(-1))} del ${fdate(pagos.at(-1).fecha)}. Los anteriores quedan como están.`, ultimo)}
      ${opcion('dcTodos', 'todos', vista.firma ? 'Todos los pagos después de la firma' : 'Todos los pagos del mes', `${pagos.length} pagos, ${suma(pagos)}`, todos)}</div>` : ''}
    <div id="dcQueda"></div>${motivosHtml()}`}
    <div class="mt-16 fila al-final envuelve">
      <button class="btn" data-cerrar>${sePuede ? 'Cancelar' : 'Cerrar'}</button>
      ${sePuede ? '<button class="btn btn-primary" id="confirmarBtn">Deshacer</button>' : ''}
    </div></div>`);
  if (!sePuede) return;
  const motivo = ponerMotivos(box);
  const elegido = (nombreCampo) => box.querySelector(`input[name="${nombreCampo}"]:checked`)?.value;
  const alcance = () => elegido('dcAlcance') || 'ultimo';
  const segun = () => elegido('dcSegun') || 'antes';
  // "alquiler $ 400.000 + expensas $ 5.000"
  const detalle = (r) => [['alquiler', r.pago.importe], ['expensas', r.pago.expensas], ['servicios', r.pago.servicios], ['reintegros', sumaCargos(r)]]
    .filter(([que, n]) => n || que === 'alquiler').map(([que, n]) => `${que} ${$(n)}`).join(' + ');
  const resultado = () => {
    const r = vista[alcance()][segun()];
    box.querySelector('#dcResultado').innerHTML = `${mes} queda ${r.pago.pagado ? `con <b class="tnum">${$(r.pago.pagado)}</b> pagados` : 'sin ningún pago'} y debe <b class="tnum" id="dcDebe">${$(r.debe)}</b> (${detalle(r)}).`;
  };
  const dibujar = () => {
    const o = vista[alcance()];
    const { cambios, conflicto } = o.contrato;
    const fijos = cambios && !mismosFijos(cambios, { serviciosMes: 0 })
      ? [['expensas', cambios.expensas.aplica ? cambios.expensas.monto : 0], ['servicios', cambios.serviciosMes]].filter(([, n]) => n).map(([que, n]) => `${que} ${$(n)}`).join(' y ') : 'sin expensas ni servicios';
    box.querySelector('#dcQueda').innerHTML = `
      ${o.elegir ? `<div class="mb-8" id="dcElegir"><b>¿Con qué importe queda el mes?</b><div class="cell-sub">Este cobro es de antes de que se guardara lo que había, y el contrato dice otra cosa.</div></div>
      <div class="cd-opciones mb-12" role="radiogroup" aria-label="Con qué importe queda el mes">
        <label class="cd-opt"><input type="radio" name="dcSegun" id="dcContrato" value="delContrato" data-sin-datos checked><span><b>El del contrato</b><span class="cell-sub">Queda debiendo ${$(o.delContrato.debe)} (${detalle(o.delContrato)})</span></span></label>
        <label class="cd-opt"><input type="radio" name="dcSegun" id="dcGuardado" value="antes" data-sin-datos><span><b>El que está guardado</b><span class="cell-sub">Queda debiendo ${$(o.antes.debe)} (${detalle(o.antes)})</span></span></label></div>` : ''}
      <div class="mb-12" id="dcResultado"></div>
      ${cambios ? `<div class="cell-sub mb-12" id="dcFijos">El contrato vuelve a quedar ${fijos === 'sin expensas ni servicios' ? fijos : `con ${fijos}`} para los próximos meses.</div>` : ''}
      ${o.liquidado ? nota('info', 'dcLiquidado', esc(o.liquidado)) : ''}
      ${conflicto ? nota('warn', 'dcConflicto', 'Alguien cambió después las expensas o los servicios del contrato: eso no se pisa. Revisalo en Editar contrato.') : ''}
      ${periodoCerrado(c, pago.periodo) ? '<div class="cell-sub mb-12">La deuda de este mes está cerrada: no vuelve a figurar en Deudores.</div>' : ''}`;
    resultado();
  };
  box.querySelector('#ventanaDeshacer').addEventListener('change', (e) => { if (e.target.name === 'dcAlcance') dibujar(); else if (e.target.name === 'dcSegun') resultado(); });
  dibujar();
  box.querySelector('#confirmarBtn').onclick = () => { const eleccion = { opcion: alcance(), segun: segun(), ...motivo() }; cerrarModal(); alConfirmar(eleccion); };
}
