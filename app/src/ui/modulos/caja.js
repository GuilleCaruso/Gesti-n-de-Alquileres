// Caja y bancos (solo lectura): cuentas con su saldo y, al entrar en una, saldo por titular y movimientos del mes.
import { esc, fdate, money, nextPeriodo, periodoLabel, prevPeriodo, totalMonedas } from '../../domain/formato.js';
import { cuentasEnLista, filasTitulares, movimientosDelMes, saldoCuenta, TIPOS_CUENTA, totalesPorMoneda } from '../../domain/caja.js';
import { nombreCompleto } from '../../domain/consultas.js';
import { cuentasVisibles, esAdmin } from '../../domain/permisos.js';
import { verMovimientos } from '../../services/datos.js';
import { periodoActual } from '../base.js';
import { icon } from '../icons.js';

const ORIGENES = { cobro: 'Cobro', gasto: 'Gasto', arreglo: 'Arreglo', liquidacion: 'Liquidación', transferencia: 'Transferencia', retiroHonorarios: 'Retiro de honorarios', saldoInicial: 'Saldo inicial' };
const tipoCuenta = (t) => (TIPOS_CUENTA.find(([k]) => k === t) || [])[1] || '';
const monto = (n, moneda) => `<span class="tnum" ${n < 0 ? 'style="color:var(--danger-600);"' : ''}>${money(n, moneda)}</span>`;
const vacio = (titulo, texto = '') => `<div class="empty-state">${icon('bank')}<div class="empty-state-title">${titulo}</div><div>${texto}</div></div>`;
const encabezado = (titulo, sub) => `<div class="page-head"><div><h1 class="page-title">${titulo}</h1><div class="page-sub">${sub}</div></div></div>`;

function lista(d, perfil) {
  const cuentas = cuentasEnLista(cuentasVisibles(d.cuentas, perfil), d.movimientos);
  const t = totalesPorMoneda(cuentas, d.movimientos);
  const filas = cuentas.map((c) => `<tr class="clickable" data-nav="/caja/${esc(c.id)}">
    <td class="cell-title">${esc(c.nombre)}${c.activa ? '' : ' <span class="badge badge-neutral">inactiva</span>'}</td>
    <td>${esc(tipoCuenta(c.tipo))}</td>
    <td class="num cell-title">${monto(saldoCuenta(d.movimientos, c.id), c.moneda)}</td>
  </tr>`).join('');
  return `${encabezado('Caja y bancos', 'Saldo de cada cuenta. Tocá una para ver de quién es la plata.')}
    ${esAdmin(perfil) && cuentas.length ? `<div class="stat-grid"><div class="stat-tile" id="cajaTotal"><div class="stat-value tnum">${totalMonedas([[t.ARS, 'ARS'], [t.USD, 'USD']])}</div><div class="stat-label">Total en cajas y bancos</div></div></div>` : ''}
    <div class="table-wrap">${cuentas.length
      ? `<table><thead><tr><th>Cuenta</th><th>Tipo</th><th class="num">Saldo</th></tr></thead><tbody>${filas}</tbody></table>`
      : vacio('No hay cuentas para mostrar', esAdmin(perfil) ? 'Cargalas en <b>Configuración → Cuentas</b>.' : 'Las carga el administrador.')}</div>`;
}

function detalle(d, perfil, c, periodo) {
  const titular = (t) => {
    if (t === 'honorarios') return 'Honorarios';
    if (t === 'sinAsignar') return 'Sin asignar';
    const p = d.personas.find((x) => 'prop:' + x.id === t);
    return p ? nombreCompleto(p) : 'Propietario sin datos';
  };
  const filas = filasTitulares(d.movimientos, c.id, esAdmin(perfil)).sort((a, b) => titular(a.titular).localeCompare(titular(b.titular), 'es'));
  const movs = movimientosDelMes(d.movimientos, c.id, periodo);
  const filaMov = (m) => {
    const origen = ORIGENES[m.origen?.tipo] || 'Movimiento';
    // el detalle de un cobro ya dice de qué alquiler es ("Alquiler noviembre 2026 – dirección – propietario")
    const detalleMov = m.origen?.detalle;
    const texto = !detalleMov || detalleMov === origen ? origen : m.origen.tipo === 'cobro' ? detalleMov : `${origen} – ${detalleMov}`;
    return `<tr>
      <td class="tnum">${fdate(m.fecha)}</td>
      <td>${esc(texto)}${m.anulado ? ' <span class="badge badge-neutral">anulado</span>' : ''}</td>
      <td class="num" ${m.anulado ? 'style="text-decoration:line-through; opacity:.6;"' : ''}>${monto(m.tipo === 'egreso' ? -m.monto : m.monto, c.moneda)}</td>
    </tr>`;
  };
  return `
    <button class="btn btn-sm btn-ghost" data-nav="/caja">${icon('back')}Caja y bancos</button>
    ${encabezado(esc(c.nombre), `${esc(tipoCuenta(c.tipo))}${c.activa ? '' : ' · desactivada'}`)}
    <div class="stat-grid"><div class="stat-tile" id="cajaSaldo"><div class="stat-value tnum">${money(saldoCuenta(d.movimientos, c.id), c.moneda)}</div><div class="stat-label">Saldo</div></div></div>
    <div class="section-title" style="margin-bottom:8px;">Saldo por titular</div>
    <div class="table-wrap" id="cajaTitulares" style="margin-bottom:22px;">${filas.length
      ? `<table><thead><tr><th>Titular</th><th class="num">Monto</th></tr></thead><tbody>${filas.map((f) => `<tr><td>${esc(titular(f.titular))}</td><td class="num">${monto(f.monto, c.moneda)}</td></tr>`).join('')}</tbody></table>`
      : vacio('No hay saldos para mostrar')}</div>
    <div class="section-title" style="margin-bottom:8px; display:flex; align-items:center; gap:8px;">Movimientos de
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
      <b>${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
    </div>
    <div class="table-wrap" id="cajaMovimientos">${movs.length
      ? `<table><thead><tr><th>Fecha</th><th>Detalle</th><th class="num">Monto</th></tr></thead><tbody>${movs.map(filaMov).join('')}</tbody></table>`
      : vacio('No hay movimientos en ' + periodoLabel(periodo))}</div>`;
}

export function vista({ d, perfil, id, params }) {
  if (d.errorCuentas || d.errorMovimientos) return encabezado('Caja y bancos', '') + vacio('No se pudo leer la caja', 'Revisá la conexión y volvé a entrar.');
  if (!d.cuentasListas || d.movimientosDe !== 'caja' || !d.movimientos) return encabezado('Caja y bancos', '') + '<div class="empty-state">Cargando…</div>';
  if (!id) return lista(d, perfil);
  const c = cuentasVisibles(d.cuentas, perfil).find((x) => x.id === id);
  if (!c) return encabezado('Caja y bancos', '') + vacio('No se encontró la cuenta', '<a data-nav="/caja" style="text-decoration:underline; cursor:pointer;">Volver a la lista</a>');
  return detalle(d, perfil, c, params.get('p') || periodoActual());
}

export const montar = () => verMovimientos('caja');
