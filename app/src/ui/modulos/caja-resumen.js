// Caja y bancos: "Resumen del mes" (solo administrador). Descarga un Excel o imprime la hoja Resumen.
// El cálculo está en domain/resumen.js; acá solo la tarjeta, la descarga y la impresión.
import { esc, nextPeriodo, periodoLabel, prevPeriodo } from '../../domain/formato.js';
import { resumenCuentas, hojasResumen } from '../../domain/resumen.js';
import { esAdmin } from '../../domain/permisos.js';
import { operacionesPorMovimiento } from '../../domain/operacion.js';
import { leer } from '../../services/datos.js';
import { listarUsuarios } from '../../services/usuarios.js';
import { leerUso } from '../../services/caru.js';
import { hojaDeUso, usoDeCarmencita } from '../../domain/caru-uso.js';
import { aviso, descargar, docFoot, docHead, hoyIso, imprimir, soyAdmin } from '../base.js';
import { icon } from '../icons.js';
import { exacto } from './caja-operaciones.js';

export const tarjetaResumen = (perfil, periodo) => (!esAdmin(perfil) ? '' : `
  <div class="card card-pad" id="cajaResumen" style="margin-bottom:16px;">
    <div class="section-title" style="margin-bottom:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">Resumen del mes
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button>
      <b>${periodoLabel(periodo)}</b>
      <button class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button>
    </div>
    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
      <button class="btn btn-primary" data-accion="resumen-excel" data-periodo="${esc(periodo)}">${icon('doc')}Descargar resumen del mes</button>
      <button class="btn" data-accion="resumen-imprimir" data-periodo="${esc(periodo)}">Imprimir resumen</button>
      <span class="cell-sub">Un Excel con saldos por cuenta, movimientos y plata de cada propietario. No se guarda nada: se calcula de los movimientos.</span>
    </div>
  </div>`);

const listo = (d) => !!d.movimientos && d.movimientosDe === 'caja' && d.cuentasListas;

// Nombre de quien cargó cada movimiento. Si no se pueden leer los usuarios, se avisa y en esa columna va el código.
async function nombresDeUsuarios() {
  try {
    return Object.fromEntries((await listarUsuarios()).map((u) => [u.uid, u.nombre]));
  } catch (e) {
    console.error(e);
    aviso('No se pudo leer la lista de usuarios: en "Cargó" va el código de cada uno.');
    return {};
  }
}

// Los cobros del mes con su N° de operación. En pantalla hay un año de pagos: los que falten se leen de a uno.
async function operacionesDelMes(d, periodo) {
  const cargados = new Set(d.pagos.map((p) => p.id));
  const faltan = [...new Set(d.movimientos.filter((m) => m.origen?.tipo === 'cobro' && String(m.fecha || '').startsWith(periodo) && !cargados.has(m.origen.id)).map((m) => m.origen.id))];
  const viejos = await Promise.all(faltan.map((id) => leer('pagos', id)));
  return operacionesPorMovimiento([...d.pagos, ...viejos.filter(Boolean)]);
}

async function excel({ d, ds, el }) {
  if (!soyAdmin() || !listo(d)) return;
  el.disabled = true;
  try {
    const usuarios = await nombresDeUsuarios();
    const { default: escribirExcel } = await import('write-excel-file/universal');
    const hojas = hojasResumen({ cuentas: d.cuentas, movimientos: d.movimientos, personas: d.personas, usuarios, periodo: ds.periodo, operaciones: await operacionesDelMes(d, ds.periodo) });
    let sinUso = false;
    try {
      const hoja = hojaDeUso(usoDeCarmencita({ periodo: ds.periodo, hoy: hoyIso(), ...(await leerUso(ds.periodo)) }));
      if (hoja) hojas.push(hoja);
    } catch (e) {
      console.error('No se pudo leer el uso de Carmencita', e);
      sinUso = true;
    }
    descargar(await escribirExcel(hojas).toBlob(), `caruso-resumen-${ds.periodo}.xlsx`);
    aviso(`Resumen de ${periodoLabel(ds.periodo).toLowerCase()} listo${sinUso ? ', pero sin la hoja "Uso de Carmencita": no se pudo leer. Probá de nuevo.' : ''}`);
  } catch (e) {
    console.error(e);
    aviso('No se pudo armar el resumen. Intentá de nuevo.');
  } finally {
    el.disabled = false;
  }
}

function imprimirResumen({ d, ds }) {
  if (!soyAdmin() || !listo(d)) return;
  const r = resumenCuentas(d.cuentas, d.movimientos, ds.periodo);
  const celdas = (f) => [f.inicio, f.entradas, f.salidas, f.final].map((n) => `<td class="num">${exacto(n, f.moneda)}</td>`).join('');
  const total = (moneda, texto) => (r.filas.some((f) => f.moneda === moneda) ? `<tr class="doc-total"><td colspan="2">${texto}</td>${celdas({ ...r.totales[moneda], moneda })}</tr>` : '');
  imprimir([`${docHead('Resumen de cuentas', esc(periodoLabel(ds.periodo)))}
    <table><thead><tr><th>Cuenta</th><th>Moneda</th><th class="num">Saldo al inicio</th><th class="num">Entradas</th><th class="num">Salidas</th><th class="num">Saldo al final</th></tr></thead>
    <tbody>${r.filas.map((f) => `<tr><td>${esc(f.nombre)}</td><td>${f.moneda === 'USD' ? 'Dólares' : 'Pesos'}</td>${celdas(f)}</tr>`).join('')}
    ${total('ARS', 'Total pesos')}${total('USD', 'Total dólares')}</tbody></table>${docFoot()}`]);
}

export const acciones = { 'resumen-excel': excel, 'resumen-imprimir': imprimirResumen };
