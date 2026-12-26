// Configuración → Cuentas (solo el administrador): alta y edición, fecha de arranque y saldo inicial.
import { esc, fdate, money } from '../../domain/formato.js';
import { armarCuenta, armarSaldoInicial, cambioBloqueado, MONEDAS, ordenarCuentas, saldoInicialVigente, TIPOS_CUENTA } from '../../domain/caja.js';
import { hayMovimientos, anularMovimiento, crearMovimiento, datos, guardarCuenta, guardarFechaArranque, tieneMovimientos, verMovimientos } from '../../services/datos.js';
import { esAdmin } from '../../domain/permisos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, intentar, numero, perfilEnUso, tildado } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { icon } from '../icons.js';

const etiqueta = (lista, clave) => (lista.find(([k]) => k === clave) || [])[1] || '—';
const opciones = (lista, actual) => lista.map(([k, l]) => `<option value="${k}" ${k === actual ? 'selected' : ''}>${l}</option>`).join('');

function filaCuenta(c, d) {
  const si = d.movimientos && saldoInicialVigente(d.movimientos, c.id);
  const saldo = !d.movimientos ? (d.errorMovimientos ? 'No se pudo leer' : 'Cargando…')
    : si ? `<span class="tnum">${money(si.monto, c.moneda)}</span><div class="cell-sub">${fdate(si.fecha)}</div>` : '<span class="cell-sub">sin cargar</span>';
  const botonSaldo = !d.movimientos ? ''
    : si ? `<button class="btn btn-sm btn-ghost" data-accion="anular-saldo" data-id="${esc(c.id)}">Anular saldo inicial</button>`
      : c.activa ? `<button class="btn btn-sm" data-accion="saldo-inicial" data-id="${esc(c.id)}">Cargar saldo inicial</button>` : '';
  return `<tr>
    <td class="cell-title">${esc(c.nombre)}</td>
    <td>${esc(etiqueta(TIPOS_CUENTA, c.tipo))}</td>
    <td>${esc(etiqueta(MONEDAS, c.moneda))}</td>
    <td>${c.soloAdmin ? 'Solo administrador' : 'Todos'}</td>
    <td>${c.activa ? '<span class="badge badge-ok">Activa</span>' : '<span class="badge badge-neutral">Desactivada</span>'}</td>
    <td>${saldo}</td>
    <td class="row-actions">${botonSaldo}<button class="btn btn-sm" data-accion="editar-cuenta" data-id="${esc(c.id)}">Editar</button></td>
  </tr>`;
}

export function tarjetaCuentas(d) {
  const arranque = d.caja?.fechaArranque;
  let cuerpo;
  if (d.errorCuentas || d.errorCaja) cuerpo = '<div class="empty-state">No se pudieron leer las cuentas. Revisá la conexión y volvé a entrar.</div>';
  else if (!d.cuentasListas || !d.cajaLista) cuerpo = '<div class="empty-state">Cargando…</div>';
  else if (!d.cuentas.length) cuerpo = '<div class="empty-state">Todavía no hay cuentas cargadas.</div>';
  else cuerpo = `<table><thead><tr><th>Cuenta</th><th>Tipo</th><th>Moneda</th><th>La ve</th><th>Estado</th><th>Saldo inicial</th><th></th></tr></thead><tbody>${ordenarCuentas(d.cuentas).map((c) => filaCuenta(c, d)).join('')}</tbody></table>`;
  return `<div class="card card-pad" style="margin-top:16px;" id="cfgCuentas">
    <div class="section-title" style="margin-bottom:4px;">Cuentas</div>
    <div class="page-sub" style="margin-bottom:12px;">Cajas, bancos y billeteras de la inmobiliaria. Una cuenta no se borra: se desactiva.</div>
    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:12px;">
      <span id="cfgArranque">Fecha de arranque: <b>${arranque ? fdate(arranque) : 'sin cargar'}</b></span>
      <button class="btn btn-sm" data-accion="fecha-arranque">${arranque ? 'Cambiar' : 'Cargar fecha'}</button>
      <button class="btn btn-sm btn-primary" data-accion="nueva-cuenta" style="margin-left:auto;">${icon('plus')}Nueva cuenta</button>
    </div>
    <div class="table-wrap">${cuerpo}</div>
  </div>`;
}

export const montarCuentas = () => verMovimientos('saldosIniciales');

function cuentaModal(d, id) {
  const c = id ? d.cuentas.find((x) => x.id === id) : { nombre: '', tipo: 'banco', moneda: 'ARS', soloAdmin: false, activa: true };
  if (!c) return;
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:12px;">${id ? 'Editar cuenta' : 'Nueva cuenta'}</div>
    <div class="form-grid">
      <div class="field"><label for="cuNombre">Nombre</label><input id="cuNombre" value="${esc(c.nombre)}"></div>
      <div class="field"><label for="cuTipo">Tipo</label><select id="cuTipo">${opciones(TIPOS_CUENTA, c.tipo)}</select></div>
      <div class="field"><label for="cuMoneda">Moneda</label><select id="cuMoneda">${opciones(MONEDAS, c.moneda)}</select></div>
    </div>
    <label style="display:flex; gap:8px; margin-top:12px;"><input type="checkbox" id="cuSoloAdmin" ${c.soloAdmin ? 'checked' : ''}> Solo la ve el administrador</label>
    <label style="display:flex; gap:8px; margin-top:8px;"><input type="checkbox" id="cuActiva" ${c.activa ? 'checked' : ''}> Activa</label>
    ${botonesModal(id ? 'Guardar cambios' : 'Crear cuenta', 'cuOk')}`);
  const boton = box.querySelector('#cuOk');
  boton.onclick = async () => {
    let cuenta;
    try {
      cuenta = armarCuenta({ nombre: campo('cuNombre'), tipo: campo('cuTipo'), moneda: campo('cuMoneda'), soloAdmin: tildado('cuSoloAdmin'), activa: tildado('cuActiva') });
    } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (id && (c.moneda !== cuenta.moneda || c.soloAdmin !== cuenta.soloAdmin)) {
      let conHistoria;
      try { conHistoria = await tieneMovimientos(id); } catch (e) {
        console.error(e); aviso('No se pudo revisar si la cuenta tiene movimientos. Intentá de nuevo.'); boton.disabled = false; return;
      }
      const motivo = cambioBloqueado(c, cuenta, conHistoria);
      if (motivo) { aviso(motivo); boton.disabled = false; return; }
    }
    const nueva = id ? cuenta : { ...cuenta, orden: d.cuentas.length + 1 };
    const ok = await intentar(() => guardarCuenta(id, nueva), id ? 'Cuenta actualizada' : 'Cuenta creada');
    if (ok) cerrarModal(); else boton.disabled = false;
  };
}

function arranqueModal(d) {
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">Fecha de arranque</div>
    <div class="page-sub" style="margin-bottom:12px;">Desde este día la app lleva las cuentas. Los saldos iniciales se cargan con esta fecha; los ya cargados no cambian.</div>
    <div class="field"><label for="faFecha">Fecha</label>${inputFecha('faFecha', d.caja?.fechaArranque)}</div>
    ${botonesModal('Guardar', 'faOk')}`);
  box.querySelector('#faOk').onclick = async () => {
    const f = fecha('faFecha');
    if (!f) { aviso('Escribí la fecha como dd/mm/aaaa'); return; }
    const guardarla = () => intentar(() => guardarFechaArranque(f), 'Fecha de arranque guardada');
    const antes = d.caja?.fechaArranque;
    if (antes && f !== antes) {
      let hay;
      try { hay = await hayMovimientos(); } catch (e) {
        console.error(e);
        aviso('No se pudo revisar si ya hay movimientos. Revisá la conexión e intentá de nuevo.');
        return;
      }
      if (hay) {
        confirmar(`Ya hay movimientos cargados. Si cambiás la fecha de arranque del ${fdate(antes)} al ${fdate(f)}, no se mueve ni se borra ningún movimiento y los saldos iniciales conservan su fecha. Cambia qué cobros piden cuenta: los de fecha de pago desde el ${fdate(f)}. Los anteriores se cargan sin movimiento (solo el administrador), y gastos, arreglos y pagos de liquidaciones no aceptan fechas anteriores.`, guardarla);
        return;
      }
    }
    if (await guardarla()) cerrarModal();
  };
}

function saldoModal(d, perfil, cuenta) {
  const arranque = d.caja?.fechaArranque;
  if (!arranque) { aviso('Primero cargá la fecha de arranque'); return; }
  const box = abrirModal(`
    <div class="section-title" style="margin-bottom:4px;">Saldo inicial — ${esc(cuenta.nombre)}</div>
    <div class="page-sub" style="margin-bottom:12px;">Lo que había en la cuenta el ${fdate(arranque)}. Queda como "Sin asignar".</div>
    <div class="field"><label for="siMonto">Monto en ${cuenta.moneda === 'USD' ? 'dólares' : 'pesos'} (sin puntos de miles)</label><input type="number" id="siMonto" min="0" step="0.01" style="text-align:right;"></div>
    ${botonesModal('Cargar saldo inicial', 'siOk')}`);
  const boton = box.querySelector('#siOk');
  boton.onclick = async () => {
    const actual = datos().movimientos;
    if (!actual) { aviso('Todavía se están leyendo los saldos. Intentá de nuevo.'); return; }
    if (saldoInicialVigente(actual, cuenta.id)) { aviso('Esta cuenta ya tiene un saldo inicial. Anulalo para cargar otro.'); return; }
    let mov;
    try { mov = armarSaldoInicial({ cuenta, monto: numero('siMonto'), fecha: arranque, uid: perfil.uid }); } catch (e) { aviso(e.message); return; }
    boton.disabled = true;
    if (await intentar(() => crearMovimiento(mov), 'Saldo inicial cargado: ' + money(mov.monto, mov.moneda))) cerrarModal();
    else boton.disabled = false;
  };
}

const cuentaDe = (d, id) => d.cuentas.find((x) => x.id === id);

export const acciones = {
  'nueva-cuenta': ({ d }) => { if (esAdmin(perfilEnUso())) cuentaModal(d, null); },
  'editar-cuenta': ({ d, ds }) => { if (esAdmin(perfilEnUso())) cuentaModal(d, ds.id); },
  'fecha-arranque': ({ d }) => { if (esAdmin(perfilEnUso())) arranqueModal(d); },
  'saldo-inicial': ({ d, perfil, ds }) => { const c = cuentaDe(d, ds.id); if (esAdmin(perfilEnUso()) && c) saldoModal(d, perfil, c); },
  'anular-saldo': ({ d, ds }) => {
    const c = cuentaDe(d, ds.id);
    const si = c && d.movimientos && saldoInicialVigente(d.movimientos, c.id);
    if (!esAdmin(perfilEnUso()) || !si) return;
    confirmar(`¿Anular el saldo inicial de ${c.nombre} (${money(si.monto, c.moneda)})? Queda registrado como anulado y se puede cargar otro.`,
      () => intentar(() => anularMovimiento(si.id, 'Saldo inicial anulado'), 'Saldo inicial anulado'));
  },
};
