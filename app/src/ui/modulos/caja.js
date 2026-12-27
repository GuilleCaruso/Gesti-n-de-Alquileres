// Caja y bancos: cuentas con su saldo y, al entrar en una, saldo por titular y movimientos del mes.
// Las ventanas de transferir, retirar honorarios y anular están en caja-operaciones.js.
import { esc, fdate, money, nextPeriodo, periodoLabel, prevPeriodo, totalMonedas } from '../../domain/formato.js';
import { anulables, cuentasEnLista, cuentasOrigen, filasTitulares, movimientosDelMes, saldoCuenta, TIPOS_CUENTA, totalesPorMoneda, reservado } from '../../domain/caja.js';
import { cuentasVisibles, esAdmin } from '../../domain/permisos.js';
import { compensacionEntreCuentas } from '../../domain/compensacion.js';
import { verMovimientos } from '../../services/datos.js';
import { periodoActual } from '../base.js';
import { botonVolver, linkCuenta, linkMovimiento, linkRuta } from '../enlaces.js';
import { rutaTitular } from '../../domain/rutas.js';
import { icon } from '../icons.js';
import { acciones as accionesOperaciones, nombreTitular } from './caja-operaciones.js';
import { adelantosDe, sinAdelantosLeidos, tablaAdelantos } from './adelantos.js';
import { textoPorAprobar } from './familia.js';
import { acciones as accionesResumen, tarjetaResumen } from './caja-resumen.js';

export const acciones = { ...accionesOperaciones, ...accionesResumen };

const ORIGENES = { cobro: 'Cobro', gasto: 'Gasto', arreglo: 'Arreglo', liquidacion: 'Liquidación', transferencia: 'Transferencia', retiroHonorarios: 'Retiro de honorarios', saldoInicial: 'Saldo inicial', compensacion: 'Compensación', adelanto: 'Adelanto', ajusteHonorarios: 'Ajuste de honorarios', familia: 'Cuentas de la familia' };
const tipoCuenta = (t) => (TIPOS_CUENTA.find(([k]) => k === t) || [])[1] || '';
const monto = (n, moneda) => `<span class="tnum" ${n < 0 ? 'style="color:var(--danger-600);"' : ''}>${money(n, moneda)}</span>`;
const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('bank')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const encabezado = (titulo, sub, botones = '') => `<div class="page-head"><div><h1 class="page-title">${titulo}</h1><div class="page-sub">${sub}</div></div>${botones ? `<div style="display:flex; gap:8px; flex-wrap:wrap;">${botones}</div>` : ''}</div>`;

// "Transferir" donde el usuario puede sacar plata; "Retirar honorarios" solo el administrador.
function botones(d, perfil, c) {
  const origenes = cuentasOrigen(d.cuentas, perfil, d.movimientos);
  const puede = c ? origenes.some((x) => x.id === c.id) : origenes.length > 0;
  const id = c ? ` data-id="${esc(c.id)}"` : '';
  return `${puede ? `<button class="btn btn-primary" data-accion="transferir"${id}>Transferir</button>` : ''}
    ${esAdmin(perfil) && d.cuentas.length ? `<button class="btn" data-accion="retirar-honorarios"${id}>Retirar honorarios</button>` : ''}`.trim();
}

// Cuánto le debe una cuenta a otra por pagos hechos desde donde el propietario no tenía la plata.
function compensaciones(d, perfil) {
  const visibles = cuentasVisibles(d.cuentas, perfil);
  const nombre = (id) => visibles.find((c) => c.id === id)?.nombre || 'Otras cuentas';
  const lista = compensacionEntreCuentas(visibles, d.movimientos);
  if (!lista.length) return '';
  return `<div class="section-title" style="margin-bottom:8px;">Compensación entre cuentas</div>
    <div class="table-wrap" id="cajaCompensacion" style="margin-bottom:16px;"><table><tbody>${lista.map((x) => `<tr><td>${linkCuenta(d, x.de, perfil, nombre(x.de))} → ${linkCuenta(d, x.a, perfil, nombre(x.a))}: <b class="tnum">${money(x.monto, x.moneda)}</b></td></tr>`).join('')}</tbody></table></div>`;
}

// Lo que la inmobiliaria adelantó de alquileres sin cobrar (solo administrador).
function absorbidos(d) {
  const lista = adelantosDe(d, () => true);
  if (!lista.length) return sinAdelantosLeidos(d);
  return `<div class="section-title" style="margin-bottom:8px;">Gastos absorbidos por la inmobiliaria</div>
    <div class="table-wrap" id="cajaAbsorbidos" style="margin-bottom:16px;">${tablaAdelantos(d, lista)}</div>`;
}

function lista(d, perfil, periodo) {
  const cuentas = cuentasEnLista(cuentasVisibles(d.cuentas, perfil), d.movimientos);
  const t = totalesPorMoneda(cuentas, d.movimientos);
  const filas = cuentas.map((c) => `<tr class="clickable" data-nav="/caja/${esc(c.id)}">
    <td class="cell-title">${esc(c.nombre)}${c.activa ? '' : ' <span class="badge badge-neutral">inactiva</span>'}</td>
    <td>${esc(tipoCuenta(c.tipo))}</td>
    <td class="num cell-title">${monto(saldoCuenta(d.movimientos, c.id), c.moneda)}</td>
  </tr>`).join('');
  return `${encabezado('Caja y bancos', 'Saldo de cada cuenta. Tocá una para ver de quién es la plata.', botones(d, perfil))}
    ${esAdmin(perfil) && cuentas.length ? `<div class="stat-grid"><div class="stat-tile" id="cajaTotal"><div class="stat-value tnum">${totalMonedas([[t.ARS, 'ARS'], [t.USD, 'USD']])}</div><div class="stat-label">Total en cajas y bancos</div>${textoPorAprobar(d) ? `<a class="cell-sub" id="cajaPorAprobar" data-nav="/familia" style="cursor:pointer; text-decoration:underline;">${textoPorAprobar(d)}</a>` : ''}</div></div>` : ''}
    ${compensaciones(d, perfil)}
    ${esAdmin(perfil) ? absorbidos(d) : ''}
    ${cuentas.length ? tarjetaResumen(perfil, periodo) : ''}
    <div class="table-wrap">${cuentas.length
      ? `<table><thead><tr><th>Cuenta</th><th>Tipo</th><th class="num">Saldo</th></tr></thead><tbody>${filas}</tbody></table>`
      : vacio('No hay cuentas para mostrar', esAdmin(perfil) ? 'Cargalas en <b>Configuración → Cuentas</b>.' : 'Las carga el administrador.')}</div>`;
}

// De qué alquiler o de qué transferencia viene un movimiento.
function textoMovimiento(d, perfil, m) {
  if (m.origen?.tipo === 'transferencia') {
    // la otra mitad se busca entre lo que el usuario puede leer: si es de una cuenta reservada, el empleado no la nombra
    const otra = d.movimientos.find((x) => x.transferenciaId === m.transferenciaId && x.id !== m.id);
    const cuenta = otra && cuentasVisibles(d.cuentas, perfil).find((x) => x.id === otra.cuentaId);
    const de = (m.reparto || []).filter((r) => esAdmin(perfil) || !reservado(r.titular)).map((r) => nombreTitular(d, r.titular));
    return `Transferencia ${m.tipo === 'egreso' ? 'a' : 'desde'} ${cuenta ? cuenta.nombre : 'otra cuenta'}${de.length ? ' – ' + de.join(', ') : ''}`;
  }
  if (m.origen?.tipo === 'retiroHonorarios') return esAdmin(perfil) ? 'Retiro de honorarios' : 'Retiro';
  const origen = ORIGENES[m.origen?.tipo] || 'Movimiento';
  if (m.origen?.tipo === 'compensacion') {
    const suyo = Math.abs(m.reparto?.[0]?.monto || 0);
    return `${origen} – ${m.origen.detalle} (se reasignan ${money(suyo, m.moneda)}, sin mover plata)`;
  }
  if (m.origen?.tipo === 'ajusteHonorarios') {
    // los honorarios no se le nombran al empleado (regla 14)
    if (!esAdmin(perfil)) return `Ajuste – ${m.origen.detalle}`;
    return `${origen} – ${m.origen.detalle} (se reasignan ${money(Math.abs(m.reparto?.[0]?.monto || 0), m.moneda)}, sin mover plata)`;
  }
  // el detalle de un cobro ya dice de qué alquiler es ("Alquiler noviembre 2026 – dirección – propietario")
  const detalleMov = m.origen?.detalle;
  const texto = !detalleMov || detalleMov === origen ? origen : m.origen.tipo === 'cobro' ? detalleMov : `${origen} – ${detalleMov}`;
  return m.valor ? `${texto} (${money(m.valor, m.moneda)} a cuenta corriente, sin mover plata)` : texto;
}

// Cuánto le toca al titular en un movimiento, con el signo del movimiento.
const parte = (m, t) => (m.tipo === 'egreso' ? -1 : 1) * (m.reparto || []).filter((r) => r.titular === t).reduce((s, r) => s + r.monto, 0);

function detalle(d, perfil, c, periodo, pedido) {
  const titular = (t) => nombreTitular(d, t);
  const porNombre = (a, b) => titular(a).localeCompare(titular(b), 'es');
  const filas = filasTitulares(d.movimientos, c.id, esAdmin(perfil)).sort((a, b) => porNombre(a.titular, b.titular));
  const delMes = movimientosDelMes(d.movimientos, c.id, periodo);
  const permitido = (t) => esAdmin(perfil) || !reservado(t);
  const filtro = pedido && permitido(pedido) && d.movimientos.some((m) => m.cuentaId === c.id && (m.reparto || []).some((r) => r.titular === pedido)) ? pedido : '';
  const elegibles = [...new Set([...delMes.flatMap((m) => (m.reparto || []).map((r) => r.titular)), filtro])].filter((t) => t && permitido(t)).sort(porNombre);
  const movs = filtro ? delMes.filter((m) => (m.reparto || []).some((r) => r.titular === filtro)) : delMes;
  const filaMov = (m) => `<tr>
      <td class="tnum">${fdate(m.fecha)}</td>
      <td>${linkMovimiento(d, m, perfil, textoMovimiento(d, perfil, m))}${m.anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}</td>
      <td class="num" ${m.anulado ? 'style="text-decoration:line-through; opacity:.6;"' : ''}>${monto(filtro ? parte(m, filtro) : m.tipo === 'egreso' ? -m.monto : m.monto, c.moneda)}</td>
      <td style="text-align:right;">${anulables(m, d.movimientos, d.cuentas, perfil) ? `<button class="btn btn-sm btn-ghost" data-accion="anular-movimiento" data-id="${esc(m.id)}">Anular</button>` : ''}</td>
    </tr>`;
  return `
    ${botonVolver(d, '/caja')}
    ${encabezado(esc(c.nombre), `${esc(tipoCuenta(c.tipo))}${c.activa ? '' : ' · desactivada'}`, botones(d, perfil, c))}
    <div class="stat-grid"><div class="stat-tile" id="cajaSaldo"><div class="stat-value tnum">${money(saldoCuenta(d.movimientos, c.id), c.moneda)}</div><div class="stat-label">Saldo</div></div></div>
    <div class="section-title" style="margin-bottom:8px;">Saldo por titular</div>
    <div class="table-wrap" id="cajaTitulares" style="margin-bottom:22px;">${filas.length
      ? `<table><thead><tr><th>Titular</th><th class="num">Monto</th></tr></thead><tbody>${filas.map((f) => `<tr><td>${linkRuta(rutaTitular(d, f.titular), titular(f.titular))}</td><td class="num">${monto(f.monto, c.moneda)}</td></tr>`).join('')}</tbody></table>`
      : vacio('No hay saldos para mostrar')}</div>
    <div class="section-title" style="margin-bottom:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">Movimientos de
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
      <b>${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
      <label class="orden-wrap" style="margin-left:auto;"><span>Titular</span>
        <select id="cajaFiltro" data-filtro="t"><option value="">Todos</option>${elegibles.map((t) => `<option value="${esc(t)}" ${t === filtro ? 'selected' : ''}>${esc(titular(t))}</option>`).join('')}</select>
      </label>
    </div>
    <div class="table-wrap" id="cajaMovimientos">${movs.length
      ? `<table><thead><tr><th>Fecha</th><th>Detalle</th><th class="num">${filtro ? 'Parte de ' + esc(titular(filtro)) : 'Monto'}</th><th></th></tr></thead><tbody>${movs.map(filaMov).join('')}</tbody></table>`
      : vacio('No hay movimientos en ' + periodoLabel(periodo))}</div>`;
}

export function vista({ d, perfil, id, params }) {
  if (d.errorCuentas || d.errorMovimientos) return encabezado('Caja y bancos', '') + vacio('No se pudo leer la caja', 'Revisá la conexión y volvé a entrar.');
  if (!d.cuentasListas || d.movimientosDe !== 'caja' || !d.movimientos) return encabezado('Caja y bancos', '') + '<div class="empty-state">Cargando…</div>';
  if (!id) return lista(d, perfil, params.get('p') || periodoActual());
  const c = cuentasVisibles(d.cuentas, perfil).find((x) => x.id === id);
  if (!c) return botonVolver(d, '/caja') + encabezado('Caja y bancos', '') + vacio('No se encontró la cuenta');
  return detalle(d, perfil, c, params.get('p') || periodoActual(), params.get('t'));
}

export const montar = () => verMovimientos('caja');
