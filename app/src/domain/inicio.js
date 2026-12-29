// Lógica de la pantalla Inicio (solo cálculo, nada se guarda). Las fechas son texto aaaa-mm-dd.
// El empleado nunca recibe montos totales (PROJECT_RULES, regla 14): lo que es plata se pide con `conMontos`.

import { diasDesde } from './arreglos.js';
import { cuentasEnLista, saldoCuenta, totalesPorMoneda } from './caja.js';
import { contratoVencido, contratosPorVencer, diasParaVencer, nombreCompleto } from './consultas.js';
import { money, periodoLabel } from './formato.js';

const centavos = (n) => Math.round((n || 0) * 100);
const moneda = (m) => (m === 'USD' ? 'USD' : 'ARS');
const dos = (n) => String(n).padStart(2, '0');

// El buscador filtra por parte del texto; `n` pide ese contrato y no "los que contienen" su número (1, 10, 21…).
const alContrato = (c) => { const n = encodeURIComponent(c.numero || ''); return `q=${n}&n=${n}`; };

// ---------- Atención inmediata ----------
const ultimoDia = (periodo) => { const [y, m] = periodo.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

// Días que pasaron desde el vencimiento del mes adeudado más viejo de un contrato (0 si todavía no venció).
export function diasDeAtraso(deuda, hoy) {
  const periodo = deuda.items[0].periodo;
  const dia = Math.min(Number(deuda.contrato.diaVencimiento) || 10, ultimoDia(periodo));
  return diasDesde(`${periodo}-${dos(dia)}`, hoy);
}

const textoDias = (d) => (d === 0 ? 'Hoy' : d === 1 ? '1 día' : `${d} días`);
export const textoHaceDias = (d) => (d === 0 ? 'Hoy' : d === 1 ? 'Hace 1 día' : `Hace ${d} días`);
const textoEn = (d) => (d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : `En ${d} días`);
export const iniciales = (nombre) => String(nombre || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
const meses = (n) => `${n} ${n === 1 ? 'mes' : 'meses'}`;

// El color dice cuánto se demora algo: gris reciente, ámbar desde una semana, rojo desde 30 días.
export const tonoPorDias = (dias) => (dias >= 30 ? 'rojo' : dias >= 7 ? 'ambar' : 'gris');

// Los inquilinos que más tardan en pagar, del más al menos atrasado (a igualdad, el que debe más meses; y por id).
// Con `conMontos` dice cuánto debe; sin él (el empleado), la dirección en su lugar.
export function atencionInmediata({ deudas, personas, propiedades, hoy, conMontos, max = 5 }) {
  return (deudas || []).map((d) => ({ d, dias: diasDeAtraso(d, hoy) }))
    .sort((a, b) => b.dias - a.dias || b.d.items.length - a.d.items.length || String(a.d.contrato.id).localeCompare(String(b.d.contrato.id)))
    .slice(0, max)
    .map(({ d, dias }) => {
      const nombre = nombreCompleto(personas.find((p) => p.id === d.contrato.tenantId));
      const dato = conMontos ? money(d.saldo, d.moneda) : propiedades.find((p) => p.id === d.contrato.propertyId)?.direccion || 'Propiedad sin dirección';
      return { id: d.contrato.id, ini: iniciales(nombre), nombre, detalle: `Debe ${meses(d.items.length)}, ${dato}`, nav: `/deudores?${alContrato(d.contrato)}`,
        chip: textoDias(dias), tono: d.items.length >= 2 ? 'rojo' : tonoPorDias(dias) };
    });
}

// Qué parte está cobrada, con un decimal. Nunca 100 si falta alguno.
export const porcentajeCobrado = (pagados, total) => (!total ? 0 : pagados >= total ? 100 : Math.min(99.9, Math.round((pagados / total) * 1000) / 10));

// Contratos que terminan (o ya vencieron) para "Contratos por terminar": por fecha de fin, no por día de pago.
export function contratosPorTerminar({ contratos, propiedades, hoy, max = 3 }) {
  return contratosPorVencer(contratos || [], hoy).slice(0, max)
    .map((c) => ({ id: c.id, numero: c.numero || '—', direccion: propiedades.find((p) => p.id === c.propertyId)?.direccion || 'Propiedad sin dirección',
      fin: c.fin.split('-').reverse().join('/'), nav: `/contratos?filtro=porvencer&${alContrato(c)}`, chip: contratoVencido(c, hoy) ? 'Vencido' : textoEn(diasParaVencer(c, hoy)), tono: contratoVencido(c, hoy) ? 'rojo' : 'ambar' }));
}

// ---------- Cobrado por mes ----------
// Suma de los cobros (cada cobro, por su fecha) de los últimos `cantidad` meses, el actual incluido ("hasta hoy").
// Los meses anteriores al primer cobro en pesos no van (el actual, siempre).
// Pesos y dólares nunca se suman: el gráfico es en pesos y se avisa si hubo dólares.
export function cobradoPorMes(pagos, hoy, cantidad = 6, contratos = []) {
  const [y, m] = hoy.slice(0, 7).split('-').map(Number);
  const periodos = Array.from({ length: cantidad }, (_, i) => { const t = y * 12 + (m - 1) - (cantidad - 1 - i); return `${Math.floor(t / 12)}-${dos((t % 12) + 1)}`; });
  const por = Object.fromEntries(periodos.map((p) => [p, { ARS: 0, USD: 0 }]));
  let primero = periodos.at(-1);
  (pagos || []).forEach((p) => {
    const cobros = Array.isArray(p.cobros) && p.cobros.length ? p.cobros : (p.pagado > 0 && p.fechaPago ? [{ monto: p.pagado, fecha: p.fechaPago }] : []);
    cobros.forEach((c) => {
      const mes = String(c.fecha || '').slice(0, 7);
      const mon = moneda(p.moneda || contratos.find((x) => x.id === p.contractId)?.moneda);
      if (por[mes]) por[mes][mon] += centavos(c.monto);
      if (mes && mon === 'ARS' && c.monto > 0 && mes < primero) primero = mes;
    });
  });
  return {
    meses: periodos.filter((p) => p >= primero).map((periodo) => ({ periodo, nombre: periodoLabel(periodo).split(' ')[0], pesos: por[periodo].ARS / 100, actual: periodo === hoy.slice(0, 7) })),
    hayDolares: periodos.some((p) => por[p].USD > 0),
  };
}

// "98,5 M" (millones de pesos con un decimal, sin ceros de más); menos de un millón, en miles.
export function textoMillones(pesos) {
  if (pesos >= 1e6) return `${(Math.round(pesos / 1e5) / 10).toLocaleString('es-AR')} M`;
  if (pesos >= 1e3) return `${Math.round(pesos / 1e3).toLocaleString('es-AR')} mil`;
  return pesos ? `${Math.round(pesos)}` : '0';
}

// ---------- Caja y bancos ----------
// Selección: 'todas', 'efectivo', 'bancos' (bancos y billeteras) o 'cuenta:<id>'.
export const SELECCIONES_CAJA = [['todas', 'Todas las cuentas'], ['efectivo', 'Efectivo'], ['bancos', 'Bancos y billeteras']];
export const seleccionCajaValida = (sel, cuentas) => (SELECCIONES_CAJA.some(([k]) => k === sel) || (String(sel).startsWith('cuenta:') && cuentas.some((c) => 'cuenta:' + c.id === sel)) ? sel : 'todas');

// Las cuentas de la selección con su saldo y el total por moneda. Son las mismas funciones y la misma lista que usa Caja y bancos.
export function cajaElegida(cuentasVisibles, movimientos, sel) {
  const lista = cuentasEnLista(cuentasVisibles, movimientos);
  const s = seleccionCajaValida(sel, lista);
  const elegidas = lista.filter((c) => s === 'todas' || (s === 'efectivo' ? c.tipo === 'efectivo' : s === 'bancos' ? c.tipo === 'banco' || c.tipo === 'billetera' : 'cuenta:' + c.id === s));
  return { seleccion: s, cuentas: elegidas.map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, moneda: moneda(c.moneda), saldo: saldoCuenta(movimientos, c.id) })), total: totalesPorMoneda(elegidas, movimientos) };
}

// Lo que se le debe a los propietarios: su parte (prop:*) en todos los movimientos no anulados, por moneda.
// Es lo mismo que la suma del saldo de cada propietario en Propietarios (cobros, gastos y arreglos menos lo pagado en
// liquidaciones, que es un egreso con su parte): neto, así que un propietario con saldo negativo resta. "Sin asignar" no entra.
export function porPagarAPropietarios(movimientos) {
  const t = { ARS: 0, USD: 0 };
  (movimientos || []).filter((m) => !m.anulado).forEach((m) => (m.reparto || []).filter((r) => String(r.titular).startsWith('prop:'))
    .forEach((r) => { t[moneda(m.moneda)] += (m.tipo === 'egreso' ? -1 : 1) * centavos(r.monto); }));
  return { ARS: t.ARS / 100, USD: t.USD / 100 };
}

// Honorarios que entraron en el mes (partes "honorarios" de los cobros del mes, de las firmas y de los ajustes al liquidar, sin anulados), por moneda.
export function honorariosDelMes(movimientos, periodo) {
  const t = { ARS: 0, USD: 0 };
  (movimientos || []).filter((m) => !m.anulado && ['cobro', 'honorariosFirma', 'ajusteHonorarios'].includes(m.origen?.tipo) && String(m.fecha || '').startsWith(periodo))
    .forEach((m) => (m.reparto || []).filter((r) => r.titular === 'honorarios').forEach((r) => { t[moneda(m.moneda)] += (m.tipo === 'egreso' ? -1 : 1) * centavos(r.monto); }));
  return { ARS: t.ARS / 100, USD: t.USD / 100 };
}
