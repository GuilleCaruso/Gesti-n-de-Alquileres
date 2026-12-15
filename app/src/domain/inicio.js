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

export const textoHaceDias = (d) => (d === 0 ? 'Hoy' : d === 1 ? 'Hace 1 día' : `Hace ${d} días`);
const textoEn = (d) => (d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : `En ${d} días`);
export const iniciales = (nombre) => String(nombre || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
const meses = (n) => `${n} ${n === 1 ? 'mes' : 'meses'}`;

// Deudores con más atraso, arreglos urgentes y contratos vencidos o por terminar, del más al menos urgente.
// Rojo (primero): debe 2 meses o más / atraso de 30 días o más, arreglo urgente, contrato vencido. Ámbar: el resto.
// Dentro de cada color, por días: de atraso (deuda), desde el aviso (arreglo), vencido (contrato) o cerca del fin (contrato por terminar).
// A igualdad: deuda, arreglo, contrato; y por id.
export function atencionInmediata({ deudas, arreglos, contratos, personas, propiedades, hoy, conMontos, max = 5 }) {
  const persona = (id) => personas.find((p) => p.id === id);
  const direccion = (id) => propiedades.find((p) => p.id === id)?.direccion || 'Propiedad sin dirección';
  const items = [];
  (deudas || []).forEach((d) => {
    const atraso = diasDeAtraso(d, hoy);
    const nombre = nombreCompleto(persona(d.contrato.tenantId));
    const monto = conMontos ? ` · ${money(d.saldo, d.moneda)}` : '';
    items.push({ tipo: 'deuda', id: d.contrato.id, rojo: d.items.length >= 2 || atraso >= 30, puntos: atraso, orden: 0, ini: iniciales(nombre), titulo: nombre,
      detalle: `Debe ${meses(d.items.length)}${monto}`, chip: textoHaceDias(atraso), nav: `/deudores?${alContrato(d.contrato)}` });
  });
  (arreglos || []).filter((a) => a.urgente && !a.anulado).forEach((a) => {
    const dias = diasDesde(a.fechaAviso, hoy);
    items.push({ tipo: 'arreglo', id: a.id, rojo: true, puntos: dias, orden: 1, ini: '!', titulo: `${String(a.descripcion || 'Arreglo urgente').slice(0, 60)} – ${direccion(a.propertyId)}`,
      detalle: `Arreglo urgente · ${String(a.etapa || '').toLowerCase()}`, chip: textoHaceDias(dias), nav: `/arreglos?t=${a.etapa === 'En curso' ? 'encurso' : 'pendientes'}&pr=${encodeURIComponent(a.propertyId || '')}` });
  });
  contratosPorVencer(contratos || [], hoy).forEach((c) => {
    const vencido = contratoVencido(c, hoy);
    const dias = diasParaVencer(c, hoy);
    items.push({ tipo: 'contrato', id: c.id, rojo: vencido, puntos: vencido ? -dias : 60 - dias, orden: 2, ini: 'C', titulo: `Contrato N° ${c.numero || '—'}`,
      detalle: `${vencido ? 'Venció' : 'Termina'} el ${c.fin.split('-').reverse().join('/')} · renovar o finalizar`, chip: vencido ? 'Vencido' : textoEn(dias), nav: `/contratos?filtro=porvencer&${alContrato(c)}` });
  });
  return items
    .sort((a, b) => Number(b.rojo) - Number(a.rojo) || b.puntos - a.puntos || a.orden - b.orden || String(a.id).localeCompare(String(b.id)))
    .slice(0, max)
    .map(({ puntos, orden, ...resto }) => ({ ...resto, tono: resto.rojo ? 'rojo' : 'ambar' }));
}

// Inquilinos con deuda para el empleado: meses adeudados y hace cuánto, sin ninguna plata.
export function deudoresSinMontos({ deudas, personas, propiedades, hoy, max = 4 }) {
  return (deudas || []).slice(0, max).map((d) => {
    const atraso = diasDeAtraso(d, hoy);
    const nombre = nombreCompleto(personas.find((p) => p.id === d.contrato.tenantId));
    const dir = propiedades.find((p) => p.id === d.contrato.propertyId)?.direccion || 'Propiedad sin dirección';
    return { id: d.contrato.id, ini: iniciales(nombre), nombre, detalle: `Debe ${meses(d.items.length)} · ${dir}`, nav: `/deudores?${alContrato(d.contrato)}`, chip: textoHaceDias(atraso), tono: d.items.length >= 2 || atraso >= 30 ? 'rojo' : 'ambar' };
  });
}

// Contratos que terminan (o ya vencieron) para "Contratos por terminar": por fecha de fin, no por día de pago.
export function contratosPorTerminar({ contratos, propiedades, hoy, max = 3 }) {
  return contratosPorVencer(contratos || [], hoy).slice(0, max)
    .map((c) => ({ id: c.id, numero: c.numero || '—', direccion: propiedades.find((p) => p.id === c.propertyId)?.direccion || 'Propiedad sin dirección',
      fin: c.fin.split('-').reverse().join('/'), nav: `/contratos?filtro=porvencer&${alContrato(c)}`, chip: contratoVencido(c, hoy) ? 'Vencido' : textoEn(diasParaVencer(c, hoy)), tono: contratoVencido(c, hoy) ? 'rojo' : 'ambar' }));
}

// ---------- Cobrado por mes ----------
// Suma de los cobros (cada cobro, por su fecha) de los últimos `cantidad` meses, el actual incluido ("hasta hoy").
// Pesos y dólares nunca se suman: el gráfico es en pesos y se avisa si hubo dólares.
export function cobradoPorMes(pagos, hoy, cantidad = 6, contratos = []) {
  const [y, m] = hoy.slice(0, 7).split('-').map(Number);
  const periodos = Array.from({ length: cantidad }, (_, i) => { const t = y * 12 + (m - 1) - (cantidad - 1 - i); return `${Math.floor(t / 12)}-${dos((t % 12) + 1)}`; });
  const por = Object.fromEntries(periodos.map((p) => [p, { ARS: 0, USD: 0 }]));
  (pagos || []).forEach((p) => {
    const cobros = Array.isArray(p.cobros) && p.cobros.length ? p.cobros : (p.pagado > 0 && p.fechaPago ? [{ monto: p.pagado, fecha: p.fechaPago }] : []);
    cobros.forEach((c) => { const mes = String(c.fecha || '').slice(0, 7); if (por[mes]) por[mes][moneda(p.moneda || contratos.find((x) => x.id === p.contractId)?.moneda)] += centavos(c.monto); });
  });
  return {
    meses: periodos.map((periodo) => ({ periodo, etiqueta: periodoLabel(periodo).split(' ')[0].slice(0, 3).replace(/^./, (c) => c.toUpperCase()), pesos: por[periodo].ARS / 100, actual: periodo === hoy.slice(0, 7) })),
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
export const SELECCIONES_CAJA = [['todas', 'Todas'], ['efectivo', 'Efectivo'], ['bancos', 'Bancos y billeteras']];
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

// Honorarios que entraron en el mes (partes "honorarios" de los cobros del mes y de los ajustes al liquidar, sin anulados), por moneda.
export function honorariosDelMes(movimientos, periodo) {
  const t = { ARS: 0, USD: 0 };
  (movimientos || []).filter((m) => !m.anulado && ['cobro', 'ajusteHonorarios'].includes(m.origen?.tipo) && String(m.fecha || '').startsWith(periodo))
    .forEach((m) => (m.reparto || []).filter((r) => r.titular === 'honorarios').forEach((r) => { t[moneda(m.moneda)] += (m.tipo === 'egreso' ? -1 : 1) * centavos(r.monto); }));
  return { ARS: t.ARS / 100, USD: t.USD / 100 };
}
