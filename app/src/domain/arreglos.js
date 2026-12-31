// Arreglos (docs/etapas-5-a-10.md, Etapa 6; PROJECT_RULES 22). Pendiente → En curso → Arreglado, y aparte el pago al técnico.
// "Arreglado" = el trabajo está hecho: no mueve plata. Sin `movimientoId` falta pagarle al técnico; con él, está pagado
// (los de antes del 23/12/2026 se pagaban al marcarlos: todos lo tienen).
// "Liquidado" y "Cobrado al inquilino" no se guardan: se calculan desde las liquidaciones o desde lo cobrado.

import { montoValido } from './caja.js';
import { conCargos } from './cargos.js';
import { contratoVigente } from './consultas.js';
import { periodoLabel } from './formato.js';
import { movimientoPagado, numeroTexto, primeroAnular } from './liquidaciones.js';
import { cargoAlInquilino, contratoDeLaFecha, cuentasDeGasto, QUIEN_PAGA, SIN_PROPIETARIO, validarFecha } from './gastos.js';
import { diaArgentina, hoyArgentina } from './hoy.js';
import { cargadoHoy, cuentasVisibles, DE_CUENTA_RESERVADA, esAdmin, motivoNoAnular } from './permisos.js';
import { liquidacionVigente } from './propietarios.js';

export const ETAPAS = ['Pendiente', 'En curso', 'Arreglado'];
export const ETAPAS_ABIERTAS = ['Pendiente', 'En curso'];
const soloAnulando = 'Un arreglo ya pagado al técnico no se cambia: primero hay que anular el pago';
// en el historial, además de las etapas
const PAGO = 'Pago al técnico';
const PAGO_ANULADO = 'Pago anulado';

export const pagadoAlTecnico = (a) => a.etapa === 'Arreglado' && !!a.movimientoId;
export const faltaPagar = (a) => a.etapa === 'Arreglado' && !a.movimientoId && !a.anulado;
// Los mismos permisos de firestore.rules (solo el administrador). `tuvoPago` es la marca que deja anular un pago: ese ya
// no se borra (regla 12), se anula.
export const sePuedeBorrar = (a) => !a.movimientoId && !a.tuvoPago && !a.anulado;
export const sePuedeAnular = (a) => !!a.tuvoPago && !a.movimientoId && !a.anulado;
export const fechaDePago = (a) => (pagadoAlTecnico(a) ? a.fechaPago || a.fechaArreglado || '' : '');

const anotar = (historial, etapa, usuario, hoy) => [...(historial || []), { etapa, fecha: hoy, por: usuario.uid }];
const texto = (v) => String(v || '').trim();

const yaAnulado = 'Este arreglo está anulado: no se puede cambiar';
function validarCambio(a) {
  if (a?.anulado) throw new Error(yaAnulado);
  if (a?.movimientoId) throw new Error(soloAnulando);
}

export function motivoDeAnulacion(motivo) {
  if (!texto(motivo)) throw new Error('Escribí el motivo de la anulación');
  return texto(motivo);
}

function validarQuien(pagaQuien) {
  if (!QUIEN_PAGA.some(([k]) => k === pagaQuien)) throw new Error('Elegí quién paga');
}

function validarFechaArreglado(fecha, fechaAviso, hoy) {
  if (!fecha) throw new Error('Escribí la fecha del arreglo como dd/mm/aaaa');
  if (fecha > hoy) throw new Error('La fecha del arreglo no puede ser posterior a hoy');
  if (fechaAviso && fecha < fechaAviso) throw new Error('La fecha del arreglo no puede ser anterior a la del aviso');
}

// Alta o edición mientras no esté pagado al técnico. `anterior` es el arreglo que se está editando; si ya está arreglado,
// sigue arreglado y se le puede corregir la fecha (`fechaArreglado`).
export function armarArreglo({ propiedad, contratos, descripcion, especialista, urgente, fechaAviso, costo, moneda, pagaQuien, etapa, obs, usuario, hoy, anterior, fechaArreglado }) {
  validarCambio(anterior);
  const hecho = anterior?.etapa === 'Arreglado';
  if (hecho !== (etapa === 'Arreglado')) throw new Error(anterior ? 'Este arreglo cambió de etapa: cerrá la ventana y volvé a abrirlo' : 'Elegí la etapa');
  if (!propiedad) throw new Error('Elegí la propiedad');
  if (!texto(descripcion)) throw new Error('Escribí qué hay que arreglar');
  if (!fechaAviso) throw new Error('Escribí la fecha de aviso como dd/mm/aaaa');
  if (fechaAviso > hoy) throw new Error('La fecha de aviso no puede ser posterior a hoy');
  const valor = costo ? montoValido(costo) : null;
  if (!['ARS', 'USD'].includes(moneda)) throw new Error('Elegí la moneda');
  validarQuien(pagaQuien);
  if (!ETAPAS.includes(etapa)) throw new Error('Elegí la etapa');
  if (hecho) validarFechaArreglado(fechaArreglado, fechaAviso, hoy);
  const vigente = contratoVigente(contratos, propiedad.id);
  if (pagaQuien === 'inquilino' && !vigente) throw new Error('La propiedad no tiene un contrato activo: no se le puede cargar a un inquilino');
  const contrato = pagaQuien === 'inquilino' ? vigente : contratoDeLaFecha(contratos, propiedad.id, fechaAviso);
  return {
    propertyId: propiedad.id, ownerId: propiedad.ownerId || null, contractId: contrato?.id || null, descripcion: texto(descripcion), especialista: texto(especialista),
    urgente: !!urgente, etapa, costo: valor, moneda, pagaQuien, fechaAviso, obs: texto(obs), ...(hecho ? { fechaArreglado } : {}),
    historial: anterior?.etapa === etapa ? anterior.historial || [] : anotar(anterior?.historial, etapa, usuario, hoy),
  };
}

// A Pendiente o En curso; también uno arreglado al que todavía no se le pagó al técnico.
export function cambiarEtapa(arreglo, etapa, usuario, hoy) {
  validarCambio(arreglo);
  if (!ETAPAS_ABIERTAS.includes(etapa)) throw new Error('Elegí la etapa');
  return { etapa, historial: anotar(arreglo.historial, etapa, usuario, hoy) };
}

// El trabajo está hecho. No mueve plata: el especialista y el costo pueden faltar.
export function marcarArreglado({ arreglo, fecha, costo, especialista, moneda, usuario, hoy }) {
  validarCambio(arreglo);
  if (arreglo.etapa === 'Arreglado') throw new Error('Este arreglo ya está arreglado');
  validarFechaArreglado(fecha, arreglo.fechaAviso, hoy);
  const valor = costo ? montoValido(costo) : null;
  if (!['ARS', 'USD'].includes(moneda)) throw new Error('Elegí la moneda');
  return { etapa: 'Arreglado', fechaArreglado: fecha, costo: valor, moneda, especialista: texto(especialista), historial: anotar(arreglo.historial, 'Arreglado', usuario, hoy) };
}

// El pago al técnico: los cambios del arreglo y su movimiento, que se guardan juntos. Puede ser anterior al arreglo (una seña).
export function armarPago({ arreglo, movimientoId, propiedad, contratos, fecha, costo, especialista, moneda, cuenta, pagaQuien, periodoCargo, usuario, fechaArranque, hoy }) {
  if (arreglo.anulado) throw new Error(yaAnulado);
  if (arreglo.movimientoId) throw new Error('Este arreglo ya está pagado');
  if (!faltaPagar(arreglo)) throw new Error('Primero hay que marcarlo como arreglado');
  if (!propiedad) throw new Error('No se encontró la propiedad del arreglo');
  validarFecha(fecha, fechaArranque, hoy, 'del pago');
  const valor = montoValido(costo);
  if (!texto(especialista)) throw new Error('Escribí quién hizo el arreglo (especialista)');
  validarQuien(pagaQuien);
  if (!cuenta || !cuentasDeGasto([cuenta], usuario).length) throw new Error('Elegí la cuenta desde la que se le pagó');
  if (cuenta.moneda !== moneda) throw new Error(`El costo está en ${moneda === 'USD' ? 'dólares' : 'pesos'}: elegí una cuenta en esa moneda`);
  const cargo = pagaQuien === 'inquilino' ? cargoAlInquilino({ propiedad, contratos, cuenta, periodoCargo, hoy }) : null;
  const ownerId = propiedad.ownerId || null;
  const contractId = cargo ? cargo.contractId : contratoDeLaFecha(contratos, propiedad.id, fecha)?.id || null;
  const cambios = {
    fechaPago: fecha, costo: valor, moneda, especialista: texto(especialista), cuentaId: cuenta.id, movimientoId, pagaQuien, ownerId, contractId,
    ...(cargo ? { periodoCargo: cargo.periodoCargo } : {}), historial: anotar(arreglo.historial, PAGO, usuario, hoy),
  };
  const movimiento = {
    cuentaId: cuenta.id, moneda, tipo: 'egreso', monto: valor, fecha, reparto: [{ titular: ownerId ? 'prop:' + ownerId : 'sinAsignar', monto: valor }],
    origen: { tipo: 'arreglo', id: arreglo.id, detalle: `${arreglo.descripcion} – ${propiedad.direccion || 'sin dirección'}` },
    propertyId: propiedad.id, contractId, periodo: fecha.slice(0, 7), soloAdmin: cuenta.soloAdmin, creadoPor: usuario.uid,
  };
  return { cambios, movimiento };
}

// El arreglo vuelve a "A pagar": pierde lo del pago (CAMPOS_PAGO) y queda anotado quién lo anuló, con la marca `tuvoPago`.
export const CAMPOS_PAGO = ['movimientoId', 'cuentaId', 'fechaPago', 'periodoCargo'];
export function anularPago(arreglo, usuario, hoy) {
  if (!pagadoAlTecnico(arreglo) || arreglo.anulado) throw new Error('Este arreglo no tiene un pago para anular');
  return { tuvoPago: true, historial: anotar(arreglo.historial, PAGO_ANULADO, usuario, hoy) };
}

// La liquidación vigente en la que entró el pago al técnico: mientras exista, ese pago no se anula.
export const liquidacionDelPago = (a, liquidaciones = []) => (a.movimientoId ? liquidaciones.find((l) => liquidacionVigente(l) && (l.movimientos || []).includes(a.movimientoId)) : undefined);

// Lo que se muestra: la etapa, o para uno arreglado cómo está su pago (PROJECT_RULES 22).
export function estadoArreglo(a, { liquidaciones = [], pagos = [], cargos } = {}) {
  if (a.anulado) return 'Anulado';
  if (a.etapa !== 'Arreglado') return a.etapa;
  if (!a.movimientoId) return 'Falta pagarle al técnico';
  const liquidacion = liquidacionDelPago(a, liquidaciones);
  if (a.pagaQuien === 'inquilino') {
    const enCual = liquidacion ? ` · liquidación ${numeroTexto(liquidacion.numero)}` : '';
    const pago = pagos.find((p) => p.contractId === a.contractId && p.periodo === a.periodoCargo);
    return (pago && conCargos(pago, cargos).estado === 'Pagado' ? 'Cobrado al inquilino' : `Pagado al técnico – se cobra con el alquiler de ${periodoLabel(a.periodoCargo).toLowerCase()}`) + enCual;
  }
  if (!liquidacion) return 'Pagado al técnico – se descuenta en la próxima liquidación';
  const n = numeroTexto(liquidacion.numero);
  return movimientoPagado(a.movimientoId, liquidaciones) ? `Liquidado en la ${n}` : `En la liquidación ${n}, pendiente de pago`;
}

const filtrar = ({ propertyId, ownerId } = {}) => (a) => (!propertyId || a.propertyId === propertyId) && (!ownerId || (a.ownerId || SIN_PROPIETARIO) === ownerId);

// Pendientes o En curso: urgentes primero y después el aviso más viejo.
export const arreglosPorEtapa = (arreglos, etapa, filtro) => arreglos
  .filter((a) => a.etapa === etapa && !a.anulado).filter(filtrar(filtro))
  .sort((a, b) => Number(!!b.urgente) - Number(!!a.urgente) || String(a.fechaAviso).localeCompare(String(b.fechaAviso)));

// Arreglados a los que falta pagarle al técnico, de cualquier mes: el más viejo primero.
export const arreglosAPagar = (arreglos, filtro) => arreglos.filter(faltaPagar).filter(filtrar(filtro))
  .sort((a, b) => String(a.fechaArreglado).localeCompare(String(b.fechaArreglado)));

// ---------- tarjeta de Inicio ----------
// Días de calendario entre dos fechas aaaa-mm-dd, sin zona horaria. Nunca negativo.
const diaNumero = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
export const diasDesde = (desde, hoy) => (desde && hoy ? Math.max(0, Math.round(diaNumero(hoy) - diaNumero(desde))) : 0);
export const textoHace = (dias) => (dias === 0 ? 'hoy' : dias === 1 ? 'hace 1 día' : `hace ${dias} días`);

// Pendientes y En curso (sin anulados), con los `max` más importantes: urgentes primero y después el aviso más viejo.
export function resumenAbiertos(arreglos, hoy, max = 5) {
  const abiertos = arreglos.filter((a) => ETAPAS_ABIERTAS.includes(a.etapa) && !a.anulado)
    .sort((a, b) => Number(!!b.urgente) - Number(!!a.urgente) || String(a.fechaAviso).localeCompare(String(b.fechaAviso)) || String(a.id).localeCompare(String(b.id)));
  return {
    pendientes: abiertos.filter((a) => a.etapa === 'Pendiente').length,
    enCurso: abiertos.filter((a) => a.etapa === 'En curso').length,
    urgentes: abiertos.filter((a) => a.urgente).length,
    destacados: abiertos.slice(0, max).map((a) => ({ id: a.id, propertyId: a.propertyId, descripcion: a.descripcion, etapa: a.etapa, urgente: !!a.urgente, dias: diasDesde(a.fechaAviso, hoy) })),
  };
}

// Historial de un mes (por fecha de arreglado), el más nuevo primero, con los anulados (se muestran marcados).
// Uno anulado después de volver a En curso no tiene esa fecha: va en el mes en que se anuló.
const fechaEnHistorial = (a) => a.fechaArreglado || (a.anulado ? diaArgentina(a.anulado.en) || hoyArgentina() : '');
export const arregladosDelMes = (arreglos, periodo, filtro) => arreglos
  .filter((a) => (a.etapa === 'Arreglado' || a.anulado) && fechaEnHistorial(a).startsWith(periodo)).filter(filtrar(filtro))
  .sort((a, b) => fechaEnHistorial(b).localeCompare(fechaEnHistorial(a)));

// Los que movieron plata en un mes (por fecha de pago al técnico), con los anulados de antes.
export const pagadosDelMes = (arreglos, periodo, filtro) => arreglos
  .filter((a) => fechaDePago(a).startsWith(periodo)).filter(filtrar(filtro));

// Los mismos permisos de firestore.rules. El empleado: solo el pago que registró él, el mismo día.
// los viejos (sin fechaPago) se pagaban al pasar a Arreglado
const pasoDelPago = (a) => (a.historial || []).findLast((h) => h.etapa === (a.fechaPago ? PAGO : 'Arreglado'));
const pagadoPorEl = (a, usuario, ahora) => {
  const paso = pasoDelPago(a);
  return !!paso && paso.por === usuario.uid && cargadoHoy(paso.fecha + 'T12:00:00-03:00', ahora);
};
export const anularPagoPermitido = (a, cuentas, usuario, ahora) => pagadoAlTecnico(a) && !a.anulado
  && (esAdmin(usuario) || (pagadoPorEl(a, usuario, ahora) && cuentasVisibles(cuentas, usuario).some((c) => c.id === a.cuentaId)));
// Por qué no puede, para mostrarlo donde iría el botón; null si puede o no hay un pago vigente.
export function motivoNoAnularPago(a, { cuentas, usuario, liquidaciones, ahora }) {
  if (!pagadoAlTecnico(a) || a.anulado) return null;
  const liquidacion = liquidacionDelPago(a, liquidaciones);
  if (liquidacion) return primeroAnular(liquidacion, usuario);
  if (anularPagoPermitido(a, cuentas, usuario, ahora)) return null;
  const paso = pasoDelPago(a);
  return motivoNoAnular(usuario, { creadoPor: paso?.por, creadoEn: `${paso?.fecha || '2000-01-01'}T12:00:00-03:00` }, null, ahora) || DE_CUENTA_RESERVADA;
}
