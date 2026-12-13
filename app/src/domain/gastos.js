// Gastos de propiedades (docs/diseno-propietarios-caja.md, secciones 3 y 4). Se guardan en `serviciosPagados`.
// La inmobiliaria paga el gasto desde una cuenta y el movimiento baja lo del propietario en esa cuenta.

import { montoValido, ordenarCuentas } from './caja.js';
import { contratoVigente, deudaDesde } from './consultas.js';
import { isoATexto, nextPeriodo, nombreMoneda } from './formato.js';
import { cuentasVisibles, esAdmin, puedeAnularLoCargado } from './permisos.js';

export const TIPOS_GASTO = ['Luz', 'Gas', 'Agua', 'Municipal', 'Inmobiliario', 'Expensas', 'Otro'];
// valor del filtro por propietario para los gastos de propiedades que no tienen uno
export const SIN_PROPIETARIO = 'sinAsignar';

// Cuentas desde las que se pagan gastos y arreglos: activas y nunca las solo del administrador.
// También el empleado puede usar la caja chica (PROJECT_RULES 15); para lo demás vale cuentasPara.
export const cuentasDeGasto = (cuentas, usuario) => ordenarCuentas(cuentasVisibles(cuentas, usuario).filter((c) => c.activa !== false && !c.soloAdmin));

// El contrato que tenía la propiedad en esa fecha. Un activo vencido sin renovar sigue contando: el inquilino está.
export function contratoDeLaFecha(contratos, propertyId, fecha) {
  const cubre = (c) => c.propertyId === propertyId && c.inicio <= fecha && (c.estado === 'Activo' || (!!c.finalizadoEl && fecha <= c.finalizadoEl));
  return contratos.filter(cubre).sort((a, b) => b.inicio.localeCompare(a.inicio))[0] || null;
}

// Fecha de algo que mueve plata: desde la fecha de arranque y hasta hoy. `que`: "del gasto", "del arreglo"…
export function validarFecha(fecha, fechaArranque, hoy, que = 'del gasto') {
  if (!fechaArranque) throw new Error('Falta cargar la fecha de arranque de la caja');
  if (!fecha) throw new Error(`Escribí la fecha ${que} como dd/mm/aaaa`);
  if (fecha < fechaArranque) throw new Error(`La fecha ${que} tiene que ser desde el ${isoATexto(fechaArranque)}: antes la app no lleva las cuentas`);
  if (fecha > hoy) throw new Error(`La fecha ${que} no puede ser posterior a hoy`);
}

export const QUIEN_PAGA = [['propietario', 'Propietario'], ['inquilino', 'Inquilino']];

// Meses del alquiler en los que se le puede sumar un cargo al inquilino: desde que se controla su deuda
// hasta el fin del contrato (vencido sin renovar: hasta el mes actual).
export function mesesParaCargo(contrato, hoy) {
  const mesActual = hoy.slice(0, 7);
  const fin = (contrato.fin || hoy).slice(0, 7);
  const hasta = fin > mesActual ? fin : mesActual;
  const meses = [];
  for (let p = deudaDesde(contrato, hoy), i = 0; p <= hasta && i < 240; p = nextPeriodo(p), i++) meses.push(p);
  return meses;
}

export function cargoAlInquilino({ propiedad, contratos, cuenta, periodoCargo, hoy }) {
  const contrato = contratoVigente(contratos, propiedad.id);
  if (!contrato) throw new Error('La propiedad no tiene un contrato activo: no se le puede cargar a un inquilino');
  if (!mesesParaCargo(contrato, hoy).includes(periodoCargo)) throw new Error('Elegí el mes del alquiler en el que se le suma al inquilino');
  const moneda = contrato.moneda || 'ARS';
  if (cuenta.moneda !== moneda) throw new Error(`El contrato es en ${nombreMoneda(moneda)}: para sumárselo al inquilino, pagalo desde una cuenta en ${nombreMoneda(moneda)}`);
  return { contractId: contrato.id, periodoCargo };
}

// El gasto y su movimiento, que se guardan juntos.
export function armarGasto({ gastoId, movimientoId, propiedad, contratos, tipo, detalle, monto, fecha, cuenta, obs, usuario, fechaArranque, hoy, aCargo = 'propietario', periodoCargo }) {
  if (!propiedad) throw new Error('Elegí la propiedad');
  if (!TIPOS_GASTO.includes(tipo)) throw new Error('Elegí el tipo de gasto');
  const valor = montoValido(monto);
  validarFecha(fecha, fechaArranque, hoy);
  if (!cuenta || !cuentasDeGasto([cuenta], usuario).length) throw new Error('Elegí la cuenta desde la que se pagó');
  if (!QUIEN_PAGA.some(([k]) => k === aCargo)) throw new Error('Elegí quién paga');
  const ownerId = propiedad.ownerId || null;
  // aunque lo pague el inquilino, la inmobiliaria lo adelanta con plata del propietario: el movimiento es el mismo
  const cargo = aCargo === 'inquilino' ? cargoAlInquilino({ propiedad, contratos, cuenta, periodoCargo, hoy }) : null;
  const contractId = contratoDeLaFecha(contratos, propiedad.id, fecha)?.id || null;
  const gasto = {
    propertyId: propiedad.id, ownerId, contractId, tipo, detalle: String(detalle || '').trim(), monto: valor, moneda: cuenta.moneda, fecha,
    cuentaId: cuenta.id, movimientoId, aCargo, obs: String(obs || '').trim(), creadoPor: usuario.uid, ...cargo,
  };
  const movimiento = {
    cuentaId: cuenta.id, moneda: cuenta.moneda, tipo: 'egreso', monto: valor, fecha,
    reparto: [{ titular: ownerId ? 'prop:' + ownerId : 'sinAsignar', monto: valor }],
    origen: { tipo: 'gasto', id: gastoId, detalle: `${tipo} – ${propiedad.direccion || 'sin dirección'}` },
    propertyId: propiedad.id, contractId, periodo: fecha.slice(0, 7), soloAdmin: cuenta.soloAdmin, creadoPor: usuario.uid,
  };
  return { gasto, movimiento };
}

// Historial de un mes (por fecha del gasto), el más nuevo primero. Incluye los anulados (se muestran marcados).
export const gastosDelMes = (gastos, periodo, { propertyId, ownerId } = {}) => gastos
  .filter((g) => String(g.fecha || '').startsWith(periodo)
    && (!propertyId || g.propertyId === propertyId)
    && (!ownerId || (g.ownerId || SIN_PROPIETARIO) === ownerId))
  .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));

export function totalGastos(gastos) {
  const t = { ARS: 0, USD: 0 };
  gastos.filter((g) => !g.anulado).forEach((g) => { t[g.moneda === 'USD' ? 'USD' : 'ARS'] += Math.round(g.monto * 100); });
  return { ARS: t.ARS / 100, USD: t.USD / 100 };
}

// Los mismos permisos de firestore.rules. Una cuenta que el empleado no ve no está entre las suyas.
export const puedeAnularGasto = (gasto, cuentas, usuario, ahora) => !gasto.anulado
  && (esAdmin(usuario) || (puedeAnularLoCargado(usuario, gasto, ahora) && cuentasVisibles(cuentas, usuario).some((c) => c.id === gasto.cuentaId)));
