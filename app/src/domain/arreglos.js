// Arreglos (docs/etapas-5-a-10.md, Etapa 6; PROJECT_RULES 22). Pendiente → En curso → Arreglado.
// "Arreglado" = terminado y ya pagado al especialista por la inmobiliaria: ahí se genera el movimiento.
// "Pagado" no se guarda: se calcula desde las liquidaciones o desde lo cobrado al inquilino.

import { montoValido } from './caja.js';
import { conCargos } from './cargos.js';
import { contratoVigente } from './consultas.js';
import { periodoLabel } from './formato.js';
import { movimientoPagado } from './liquidaciones.js';
import { cargoAlInquilino, contratoDeLaFecha, cuentasDeGasto, QUIEN_PAGA, SIN_PROPIETARIO, validarFecha } from './gastos.js';
import { cargadoHoy, cuentasPara, esAdmin } from './permisos.js';

export const ETAPAS = ['Pendiente', 'En curso', 'Arreglado'];
export const ETAPAS_ABIERTAS = ['Pendiente', 'En curso'];
const soloAnulando = 'Un arreglo ya arreglado no se cambia: hay que anularlo y cargarlo de nuevo';

const anotar = (historial, etapa, usuario, hoy) => [...(historial || []), { etapa, fecha: hoy, por: usuario.uid }];
const texto = (v) => String(v || '').trim();

function validarQuien(pagaQuien) {
  if (!QUIEN_PAGA.some(([k]) => k === pagaQuien)) throw new Error('Elegí quién paga');
}

// Alta o edición mientras no esté arreglado. `anterior` es el arreglo que se está editando.
export function armarArreglo({ propiedad, contratos, descripcion, especialista, urgente, fechaAviso, costo, moneda, pagaQuien, etapa, obs, usuario, hoy, anterior }) {
  if (anterior?.etapa === 'Arreglado') throw new Error(soloAnulando);
  if (!propiedad) throw new Error('Elegí la propiedad');
  if (!texto(descripcion)) throw new Error('Escribí qué hay que arreglar');
  if (!fechaAviso) throw new Error('Escribí la fecha de aviso como dd/mm/aaaa');
  if (fechaAviso > hoy) throw new Error('La fecha de aviso no puede ser posterior a hoy');
  const valor = costo ? montoValido(costo) : null;
  if (!['ARS', 'USD'].includes(moneda)) throw new Error('Elegí la moneda');
  validarQuien(pagaQuien);
  if (!ETAPAS_ABIERTAS.includes(etapa)) throw new Error('Elegí la etapa');
  const vigente = contratoVigente(contratos, propiedad.id);
  if (pagaQuien === 'inquilino' && !vigente) throw new Error('La propiedad no tiene un contrato activo: no se le puede cargar a un inquilino');
  const contrato = pagaQuien === 'inquilino' ? vigente : contratoDeLaFecha(contratos, propiedad.id, fechaAviso);
  return {
    propertyId: propiedad.id, ownerId: propiedad.ownerId || null, contractId: contrato?.id || null, descripcion: texto(descripcion), especialista: texto(especialista),
    urgente: !!urgente, etapa, costo: valor, moneda, pagaQuien, fechaAviso, obs: texto(obs),
    historial: anterior?.etapa === etapa ? anterior.historial || [] : anotar(anterior?.historial, etapa, usuario, hoy),
  };
}

export function cambiarEtapa(arreglo, etapa, usuario, hoy) {
  if (arreglo.etapa === 'Arreglado') throw new Error(soloAnulando);
  if (!ETAPAS_ABIERTAS.includes(etapa)) throw new Error('Elegí la etapa');
  return { etapa, historial: anotar(arreglo.historial, etapa, usuario, hoy) };
}

// El paso a Arreglado: los cambios del arreglo y su movimiento, que se guardan juntos.
export function armarArreglado({ arreglo, movimientoId, propiedad, contratos, fecha, costo, especialista, moneda, cuenta, pagaQuien, periodoCargo, usuario, fechaArranque, hoy }) {
  if (arreglo.etapa === 'Arreglado') throw new Error('Este arreglo ya está arreglado');
  if (!propiedad) throw new Error('No se encontró la propiedad del arreglo');
  validarFecha(fecha, fechaArranque, hoy, 'del arreglo');
  if (arreglo.fechaAviso && fecha < arreglo.fechaAviso) throw new Error('La fecha del arreglo no puede ser anterior a la del aviso');
  const valor = montoValido(costo);
  if (!texto(especialista)) throw new Error('Escribí quién hizo el arreglo (especialista)');
  validarQuien(pagaQuien);
  if (!cuenta || !cuentasDeGasto([cuenta], usuario).length) throw new Error('Elegí la cuenta desde la que se le pagó');
  if (cuenta.moneda !== moneda) throw new Error(`El costo está en ${moneda === 'USD' ? 'dólares' : 'pesos'}: elegí una cuenta en esa moneda`);
  const cargo = pagaQuien === 'inquilino' ? cargoAlInquilino({ propiedad, contratos, cuenta, periodoCargo, hoy }) : null;
  const ownerId = propiedad.ownerId || null;
  const contractId = cargo ? cargo.contractId : contratoDeLaFecha(contratos, propiedad.id, fecha)?.id || null;
  const cambios = {
    etapa: 'Arreglado', fechaArreglado: fecha, costo: valor, moneda, especialista: texto(especialista), cuentaId: cuenta.id, movimientoId, pagaQuien, ownerId, contractId,
    ...(cargo ? { periodoCargo: cargo.periodoCargo } : {}), historial: anotar(arreglo.historial, 'Arreglado', usuario, hoy),
  };
  const movimiento = {
    cuentaId: cuenta.id, moneda, tipo: 'egreso', monto: valor, fecha, reparto: [{ titular: ownerId ? 'prop:' + ownerId : 'sinAsignar', monto: valor }],
    origen: { tipo: 'arreglo', id: arreglo.id, detalle: `${arreglo.descripcion} – ${propiedad.direccion || 'sin dirección'}` },
    propertyId: propiedad.id, contractId, periodo: fecha.slice(0, 7), soloAdmin: cuenta.soloAdmin, creadoPor: usuario.uid,
  };
  return { cambios, movimiento };
}

// Lo que se muestra: la etapa, o para uno arreglado si ya está Pagado (PROJECT_RULES 22).
export function estadoArreglo(a, { liquidaciones = [], pagos = [], cargos } = {}) {
  if (a.anulado) return 'Anulado';
  if (a.etapa !== 'Arreglado') return a.etapa;
  if (a.pagaQuien === 'inquilino') {
    const pago = pagos.find((p) => p.contractId === a.contractId && p.periodo === a.periodoCargo);
    return pago && conCargos(pago, cargos).estado === 'Pagado' ? 'Pagado' : `Arreglado – se cobra con el alquiler de ${periodoLabel(a.periodoCargo).toLowerCase()}`;
  }
  return movimientoPagado(a.movimientoId, liquidaciones) ? 'Pagado' : 'Arreglado – se descuenta en la próxima liquidación';
}

const filtrar = ({ propertyId, ownerId } = {}) => (a) => (!propertyId || a.propertyId === propertyId) && (!ownerId || (a.ownerId || SIN_PROPIETARIO) === ownerId);

// Pendientes o En curso: urgentes primero y después el aviso más viejo.
export const arreglosPorEtapa = (arreglos, etapa, filtro) => arreglos
  .filter((a) => a.etapa === etapa && !a.anulado).filter(filtrar(filtro))
  .sort((a, b) => Number(!!b.urgente) - Number(!!a.urgente) || String(a.fechaAviso).localeCompare(String(b.fechaAviso)));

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
export const arregladosDelMes = (arreglos, periodo, filtro) => arreglos
  .filter((a) => a.etapa === 'Arreglado' && String(a.fechaArreglado || '').startsWith(periodo)).filter(filtrar(filtro))
  .sort((a, b) => String(b.fechaArreglado).localeCompare(String(a.fechaArreglado)));

// Los mismos permisos de firestore.rules. El empleado: solo el pago que registró él (el paso a Arreglado), el mismo día.
const pagadoPorEl = (a, usuario, ahora) => {
  const paso = (a.historial || []).findLast((h) => h.etapa === 'Arreglado');
  return !!paso && paso.por === usuario.uid && cargadoHoy(paso.fecha + 'T12:00:00-03:00', ahora);
};
export const anularArregloPermitido = (a, cuentas, usuario, ahora) => a.etapa === 'Arreglado' && !a.anulado
  && (esAdmin(usuario) || (pagadoPorEl(a, usuario, ahora) && cuentasPara(cuentas, usuario, 'egreso').some((c) => c.id === a.cuentaId)));
