// Cuentas y saldos (docs/diseno-propietarios-caja.md, secciones 2 y 3).
// La plata de cada cuenta está repartida entre sus dueños ("titulares"): 'prop:<personaId>', 'honorarios' o 'sinAsignar'.
// Los montos siempre son positivos: el signo lo da el tipo del movimiento (ingreso o egreso).

export const TIPOS_CUENTA = [['banco', 'Banco'], ['billetera', 'Billetera'], ['efectivo', 'Efectivo']];
export const MONEDAS = [['ARS', 'Pesos'], ['USD', 'Dólares']];

// se suma en centavos para que no queden restos tipo 0,0000001
const centavos = (n) => Math.round((n || 0) * 100);
const signo = (m) => (m.tipo === 'egreso' ? -1 : 1);
const vigentes = (movs, cuentaId) => movs.filter((m) => m.cuentaId === cuentaId && !m.anulado);

export const saldoCuenta = (movs, cuentaId) => vigentes(movs, cuentaId).reduce((s, m) => s + signo(m) * centavos(m.monto), 0) / 100;

// Cuánto hay de cada titular en una cuenta: [{ titular, monto }], sin los que quedaron en cero.
export function porTitular(movs, cuentaId) {
  const t = new Map();
  vigentes(movs, cuentaId).forEach((m) => (m.reparto || []).forEach((r) => t.set(r.titular, (t.get(r.titular) || 0) + signo(m) * centavos(r.monto))));
  return [...t].filter(([, c]) => c !== 0).map(([titular, c]) => ({ titular, monto: c / 100 }));
}

// La fila "Honorarios" solo la ve el administrador (PROJECT_RULES, regla 14).
export const filasTitulares = (movs, cuentaId, admin) => porTitular(movs, cuentaId).filter((f) => admin || f.titular !== 'honorarios');

export function totalesPorMoneda(cuentas, movs) {
  const t = { ARS: 0, USD: 0 };
  cuentas.forEach((c) => { t[c.moneda === 'USD' ? 'USD' : 'ARS'] += centavos(saldoCuenta(movs, c.id)); });
  return { ARS: t.ARS / 100, USD: t.USD / 100 };
}

export const ordenarCuentas = (cuentas) => cuentas.slice().sort((a, b) => (a.orden || 0) - (b.orden || 0) || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));

// Las activas, y las desactivadas que todavía tienen saldo (para que no desaparezca plata).
export const cuentasEnLista = (cuentas, movs) => ordenarCuentas(cuentas.filter((c) => c.activa !== false || saldoCuenta(movs, c.id) !== 0));

// El más nuevo primero.
export const movimientosOrdenados = (movs) => movs.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));

// Incluye los anulados (se muestran marcados).
export const movimientosDelMes = (movs, cuentaId, periodo) =>
  movimientosOrdenados(movs.filter((m) => m.cuentaId === cuentaId && String(m.fecha || '').startsWith(periodo)));

// Datos de una cuenta listos para guardar. "efectivo" se deduce del tipo.
export function armarCuenta({ nombre, tipo, moneda, soloAdmin, activa }) {
  const limpio = String(nombre || '').trim();
  if (!limpio) throw new Error('Completá el nombre de la cuenta');
  if (!TIPOS_CUENTA.some(([k]) => k === tipo)) throw new Error('Elegí el tipo de cuenta');
  if (!MONEDAS.some(([k]) => k === moneda)) throw new Error('Elegí la moneda');
  return { nombre: limpio, tipo, efectivo: tipo === 'efectivo', moneda, soloAdmin: !!soloAdmin, activa: !!activa };
}

// Cada movimiento copia la moneda y "soloAdmin" de su cuenta y no se puede modificar:
// con movimientos cargados esos dos datos quedan fijos. Devuelve el motivo, o null si se puede guardar.
export function cambioBloqueado(antes, despues, tieneMovimientos) {
  if (!tieneMovimientos) return null;
  if (antes.moneda !== despues.moneda) return 'No se puede cambiar la moneda: la cuenta ya tiene movimientos';
  if (antes.soloAdmin !== despues.soloAdmin) return 'No se puede cambiar "Solo administrador": la cuenta ya tiene movimientos';
  return null;
}

export const saldoInicialVigente = (movs, cuentaId) => vigentes(movs, cuentaId).find((m) => m.origen?.tipo === 'saldoInicial') || null;

export function armarSaldoInicial({ cuenta, monto, fecha, uid }) {
  if (!fecha) throw new Error('Primero cargá la fecha de arranque');
  if (!(monto > 0)) throw new Error('El saldo inicial tiene que ser mayor que cero');
  const valor = centavos(monto) / 100;
  return {
    cuentaId: cuenta.id, moneda: cuenta.moneda, tipo: 'ingreso', monto: valor, fecha,
    reparto: [{ titular: 'sinAsignar', monto: valor }],
    origen: { tipo: 'saldoInicial', id: cuenta.id, detalle: 'Saldo inicial' },
    soloAdmin: cuenta.soloAdmin, creadoPor: uid,
  };
}
