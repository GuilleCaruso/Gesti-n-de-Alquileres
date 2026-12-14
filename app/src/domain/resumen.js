// Resumen mensual de cuentas (solo administrador). Todo se calcula desde los movimientos; no se guarda nada.
// Las fechas son texto aaaa-mm-dd: se comparan como texto, sin zonas horarias.
// Un mes entra con su fecha (no con creadoEn). Los anulados se muestran marcados y no suman.

import { ordenarCuentas, porTitular } from './caja.js';
import { nombreCompleto } from './consultas.js';

const centavos = (n) => Math.round((n || 0) * 100);
const signo = (m) => (m.tipo === 'egreso' ? -1 : 1);
const fechaDe = (m) => String(m.fecha || '');
const fechaTexto = (iso) => (iso ? String(iso).split('-').reverse().join('/') : '');
const pesosODolares = (m) => (m === 'USD' ? 'Dólares' : 'Pesos');
const claveMoneda = (m) => (m === 'USD' ? 'USD' : 'ARS');

const ORIGENES = { gasto: 'Gasto', arreglo: 'Arreglo', liquidacion: 'Liquidación', compensacion: 'Compensación', adelanto: 'Adelanto', ajusteHonorarios: 'Ajuste de honorarios' };

// Los del mes `periodo` (aaaa-mm), por fecha y, a igual fecha, por id.
const delMes = (m, periodo) => fechaDe(m).startsWith(periodo);
const hastaElMes = (m, periodo) => fechaDe(m) < periodo + '-32'; // todo lo del mes y lo anterior

// ---------- Hoja "Resumen" ----------
// Una fila por cuenta: las activas y las desactivadas que tuvieron movimientos en el mes o saldo al inicio.
export function resumenCuentas(cuentas, movs, periodo) {
  const vigentes = movs.filter((m) => !m.anulado);
  const filas = [];
  for (const c of ordenarCuentas(cuentas)) {
    const propios = vigentes.filter((m) => m.cuentaId === c.id);
    const inicio = propios.filter((m) => fechaDe(m) < periodo).reduce((s, m) => s + signo(m) * centavos(m.monto), 0);
    const delPeriodo = propios.filter((m) => delMes(m, periodo));
    const entradas = delPeriodo.filter((m) => m.tipo !== 'egreso').reduce((s, m) => s + centavos(m.monto), 0);
    const salidas = delPeriodo.filter((m) => m.tipo === 'egreso').reduce((s, m) => s + centavos(m.monto), 0);
    if (c.activa === false && !delPeriodo.length && inicio === 0) continue;
    filas.push({ cuentaId: c.id, nombre: c.nombre, moneda: claveMoneda(c.moneda), inicio, entradas, salidas, final: inicio + entradas - salidas });
  }
  const totales = {};
  for (const moneda of ['ARS', 'USD']) {
    const t = { inicio: 0, entradas: 0, salidas: 0, final: 0 };
    filas.filter((f) => f.moneda === moneda).forEach((f) => { for (const k of Object.keys(t)) t[k] += f[k]; });
    totales[moneda] = t;
  }
  const aPesos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? v / 100 : v]));
  return {
    filas: filas.map((f) => ({ ...f, ...aPesos({ inicio: f.inicio, entradas: f.entradas, salidas: f.salidas, final: f.final }) })),
    totales: { ARS: aPesos(totales.ARS), USD: aPesos(totales.USD) },
  };
}

// ---------- Hoja "Movimientos" ----------
function nombreTitular(t, personas) {
  if (t === 'honorarios') return 'Honorarios';
  if (t === 'sinAsignar') return 'Sin asignar';
  if (t === 'compensacion') return 'Compensación';
  if (t === 'adelantos') return 'Gastos absorbidos';
  const persona = personas.find((p) => 'prop:' + p.id === t);
  return persona ? nombreCompleto(persona) : t;
}

function textoOrigen(m, movs, cuentas) {
  const tipo = m.origen?.tipo;
  const detalle = m.origen?.detalle || '';
  if (tipo === 'cobro') return detalle || 'Cobro';
  if (tipo === 'transferencia') {
    const otra = m.transferenciaId ? movs.find((x) => x.transferenciaId === m.transferenciaId && x.id !== m.id) : null;
    const nombre = otra ? cuentas.find((c) => c.id === otra.cuentaId)?.nombre : null;
    return `Transferencia ${m.tipo === 'egreso' ? 'a' : 'desde'} ${nombre || 'otra cuenta'}`;
  }
  if (tipo === 'retiroHonorarios') return 'Retiro de honorarios';
  if (tipo === 'saldoInicial') return 'Saldo inicial';
  const base = ORIGENES[tipo] || 'Movimiento';
  return !detalle || detalle === base ? base : `${base} – ${detalle}`;
}

// `usuarios`: { uid: nombre }. Sin el nombre, va el código.
// `operaciones`: { movimientoId: N° de operación } de los cobros por transferencia (ver operacion.js).
export function filasMovimientos({ cuentas, movimientos, personas, usuarios = {}, periodo, operaciones = {} }) {
  return movimientos.filter((m) => delMes(m, periodo))
    .sort((a, b) => fechaDe(a).localeCompare(fechaDe(b)) || String(a.id).localeCompare(String(b.id)))
    .map((m) => {
      const reparto = m.reparto || [];
      const titulares = reparto.length === 1 ? nombreTitular(reparto[0].titular, personas)
        : reparto.map((r) => `${nombreTitular(r.titular, personas)}: ${r.monto}`).join(' | ');
      return {
        // una compensación no es plata que entra ni que sale
        fecha: fechaDe(m), cuenta: cuentas.find((c) => c.id === m.cuentaId)?.nombre || '', moneda: claveMoneda(m.moneda), tipo: m.origen?.tipo === 'compensacion' ? 'Compensación' : m.origen?.tipo === 'adelanto' ? 'Adelanto' : m.origen?.tipo === 'ajusteHonorarios' ? 'Ajuste' : m.tipo === 'egreso' ? 'Salida' : 'Entrada',
        monto: m.monto ?? null, origen: textoOrigen(m, movimientos, cuentas), titulares, cargo: usuarios[m.creadoPor] || m.creadoPor || '', anulado: !!m.anulado, operacion: operaciones[m.id] || '',
      };
    });
}

// ---------- Hoja "Por propietario" ----------
// Cuánto hay de cada titular en cada cuenta al cierre del mes (sin anulados). Honorarios y Sin asignar van aparte.
export function porPropietarioAlCierre({ cuentas, movimientos, personas, periodo }) {
  const hasta = movimientos.filter((m) => hastaElMes(m, periodo));
  const filas = [];
  for (const c of ordenarCuentas(cuentas)) {
    for (const f of porTitular(hasta, c.id)) {
      filas.push({ titular: f.titular, nombre: nombreTitular(f.titular, personas), cuentaId: c.id, cuenta: c.nombre, moneda: claveMoneda(c.moneda), monto: f.monto });
    }
  }
  // propietarios por nombre, después Honorarios, Sin asignar y al final la Compensación entre cuentas
  const peso = (t) => (t === 'honorarios' ? 1 : t === 'sinAsignar' ? 2 : t === 'compensacion' ? 3 : 0);
  filas.sort((a, b) => peso(a.titular) - peso(b.titular) || a.nombre.localeCompare(b.nombre, 'es') || a.cuenta.localeCompare(b.cuenta, 'es'));
  const totales = [];
  for (const f of filas) {
    const t = totales.find((x) => x.titular === f.titular && x.moneda === f.moneda);
    if (t) t.cents += centavos(f.monto);
    else totales.push({ titular: f.titular, nombre: f.nombre, moneda: f.moneda, cents: centavos(f.monto) });
  }
  return { filas, totales: totales.map(({ cents, ...t }) => ({ ...t, monto: cents / 100 })) };
}

// ---------- hojas para write-excel-file ----------
export function hojasResumen({ cuentas, movimientos, personas, usuarios, periodo, operaciones }) {
  const r = resumenCuentas(cuentas, movimientos, periodo);
  const pie = (moneda, texto) => (r.filas.some((f) => f.moneda === moneda)
    ? [[texto, pesosODolares(moneda), r.totales[moneda].inicio, r.totales[moneda].entradas, r.totales[moneda].salidas, r.totales[moneda].final]] : []);
  const p = porPropietarioAlCierre({ cuentas, movimientos, personas, periodo });
  const porTitularFilas = [];
  const titulares = [...new Set(p.filas.map((f) => f.titular))];
  for (const t of titulares) {
    p.filas.filter((f) => f.titular === t).forEach((f) => porTitularFilas.push([f.nombre, f.cuenta, pesosODolares(f.moneda), f.monto]));
    p.totales.filter((x) => x.titular === t).forEach((x) => porTitularFilas.push([`Total ${x.nombre}`, '', pesosODolares(x.moneda), x.monto]));
  }
  const delPeriodo = filasMovimientos({ cuentas, movimientos, personas, usuarios, periodo, operaciones });
  // la columna aparece cuando hay algún cobro con número
  const conOperacion = delPeriodo.some((m) => m.operacion);
  const columna = (valor) => (conOperacion ? [valor] : []);
  return [
    { sheet: 'Resumen', data: [
      ['Cuenta', 'Moneda', 'Saldo al inicio', 'Entradas', 'Salidas', 'Saldo al final'],
      ...r.filas.map((f) => [f.nombre, pesosODolares(f.moneda), f.inicio, f.entradas, f.salidas, f.final]),
      ...pie('ARS', 'Total pesos'), ...pie('USD', 'Total dólares'),
    ] },
    { sheet: 'Movimientos', data: [
      ['Fecha', 'Cuenta', 'Moneda', 'Tipo', 'Monto', 'Origen', 'Titular', 'Cargó', 'Estado', ...columna('N° de operación')],
      ...delPeriodo.map((m) => [fechaTexto(m.fecha), m.cuenta, pesosODolares(m.moneda), m.tipo, m.monto, m.origen, m.titulares, m.cargo, m.anulado ? 'ANULADO' : '', ...columna(m.operacion)]),
    ] },
    { sheet: 'Por propietario', data: [['Titular', 'Cuenta', 'Moneda', 'Monto'], ...porTitularFilas] },
  ];
}
