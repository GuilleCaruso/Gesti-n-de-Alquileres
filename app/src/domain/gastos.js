// Gastos de propiedades (docs/diseno-propietarios-caja.md, secciones 3 y 4). Se guardan en `serviciosPagados`.
// La inmobiliaria paga el gasto desde una cuenta y el movimiento baja lo del propietario en esa cuenta.

import { montoValido, ordenarCuentas } from './caja.js';
import { contratoVigente, deudaDesde } from './consultas.js';
import { exacto, isoATexto, nextPeriodo, nombreMoneda } from './formato.js';
import { cuentasVisibles, DE_CUENTA_RESERVADA, esAdmin, motivoNoAnular, puedeAnularLoCargado } from './permisos.js';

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
export function armarGasto({ gastoId, movimientoId, propiedad, contratos, tipo, detalle, monto, fecha, cuenta, obs, usuario, fechaArranque, hoy, aCargo = 'propietario', periodoCargo, periodoServicio, boletaServicioId }) {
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
    // el mes que se debía, si se cargó desde "Servicios para pagar"
    ...(periodoServicio ? { periodoServicio } : {}),
    // la boleta de la calculadora que se paga con este gasto: se anulan juntos
    ...(boletaServicioId ? { boletaServicioId } : {}),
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
// Por qué no puede, para mostrarlo donde iría el botón; null si puede o ya está anulado.
export const motivoNoAnularGasto = (gasto, cuentas, usuario, ahora) => (gasto.anulado || puedeAnularGasto(gasto, cuentas, usuario, ahora) ? null
  : motivoNoAnular(usuario, gasto, null, ahora) || DE_CUENTA_RESERVADA);

// ---------- servicios de complejo ----------
// Un pago repartido entre propiedades de un mismo propietario: un gasto por propiedad, unidos por `grupoComplejo`.
export const DETALLE_COMPLEJO = 'Servicios de complejo';
// Se guardan y se anulan en un solo lote, y Firestore permite 20 lecturas de las reglas por lote (getAfter incluido).
// Peor caso, contando aparte exists, get y getAfter del mismo documento: 3 por propiedad más 3 comunes (el perfil dos
// veces y la cuenta) = 18 con 5 propiedades. El emulador deja pasar más: es un cálculo, no una medición.
export const MAX_COMPLEJO = 5;

const centavos = (n) => Math.round((Number(n) || 0) * 100);

// Partes iguales en centavos; la última absorbe la diferencia.
export function partesIguales(total, cantidad) {
  if (!cantidad) return [];
  const parte = Math.floor(centavos(total) / cantidad);
  return Array.from({ length: cantidad }, (_, i) => (i < cantidad - 1 ? parte : centavos(total) - parte * (cantidad - 1)) / 100);
}

// Lo que falta (positivo) o sobra (negativo) para que las partes den el total.
export const faltaRepartir = (total, montos) => (centavos(total) - montos.reduce((s, m) => s + centavos(m), 0)) / 100;

export function textoFalta(falta, moneda) {
  if (!falta) return '';
  return `${falta > 0 ? 'Faltan' : 'Sobran'} ${exacto(Math.abs(falta), moneda)} para llegar al monto total`;
}

// `partes`: [{ propiedad, monto, gastoId, movimientoId }]. Lo demás, como en armarGasto. Siempre lo paga el propietario.
export function armarGastosComplejo({ grupoComplejo, ownerId, partes, total, detalle, ...comun }) {
  if (!ownerId) throw new Error('Elegí el propietario');
  if (!partes.length) throw new Error('Marcá al menos una propiedad');
  if (partes.length > MAX_COMPLEJO) throw new Error(`Se pueden pagar hasta ${MAX_COMPLEJO} propiedades por vez: cargá el resto en otro pago`);
  if (partes.some((p) => p.propiedad?.ownerId !== ownerId)) throw new Error('Una de las propiedades ya no es de ese propietario: cerrá la ventana y empezá de nuevo');
  montoValido(total);
  const falta = faltaRepartir(total, partes.map((p) => p.monto));
  if (falta) throw new Error(textoFalta(falta, comun.cuenta?.moneda));
  const nombre = String(detalle || '').trim() || DETALLE_COMPLEJO;
  return partes.map(({ propiedad, monto, gastoId, movimientoId }, i) => {
    if (!(centavos(monto) > 0)) throw new Error(`Escribí un monto mayor que cero para ${propiedad.direccion || 'cada propiedad'}, o destildala`);
    const { gasto, movimiento } = armarGasto({ ...comun, gastoId, movimientoId, propiedad, monto, detalle: `${nombre} (${i + 1} de ${partes.length})`, aCargo: 'propietario' });
    return { gastoId, movimientoId, gasto: { ...gasto, grupoComplejo }, movimiento };
  });
}

// El historial con los de un mismo pago juntos: una lista por renglón, en el lugar del primero.
export function agruparGastos(gastos) {
  const grupos = new Map();
  gastos.forEach((g) => {
    const clave = g.grupoComplejo ? 'grupo:' + g.grupoComplejo : g.id;
    grupos.set(clave, [...(grupos.get(clave) || []), g]);
  });
  return [...grupos.values()].map((l) => l.sort((a, b) => String(a.detalle).localeCompare(String(b.detalle), 'es', { numeric: true })));
}

// "Complejo Mitre 1200 (1 de 4)" → "Complejo Mitre 1200"
export const detalleDelGrupo = (gasto) => String(gasto.detalle || '').replace(/ \(\d+ de \d+\)$/, '');
