// Consultas puras sobre los datos cargados (personas, propiedades, contratos, pagos).
// No leen la base: reciben los arrays y devuelven resultados. Se prueban en tests/domain.

import { coincide, coincidePorComienzo, palabras, primeroLoMejor } from './busqueda.js';
import { nextPeriodo, prevPeriodo } from './formato.js';
import { mesArgentina } from './hoy.js';
import { esAdmin } from './permisos.js';
import { conCargos, mesesConCargos } from './cargos.js';
import { pagoTotal, conEstado, sinAumento } from './negocio.js';

export const nombreCompleto = (p) => (p ? `${p.nombre || ''} ${p.apellido || ''}`.trim() || '—' : '—');

// Garantes de un contrato: lee `guarantorIds` (contratos nuevos) o `guarantorId` (contratos viejos, sin migrar).
export function garantesDe(c) {
  if (!c) return [];
  const base = Array.isArray(c.guarantorIds) && c.guarantorIds.length
    ? c.guarantorIds
    : (c.guarantorId ? [c.guarantorId] : []);
  return [...new Set(base.filter(Boolean))];
}

// Arma la dupla de campos para guardar en Firestore manteniendo `guarantorId` como el primero.
export function normalizarGarantes(ids) {
  const guarantorIds = [...new Set((ids || []).filter(Boolean))];
  return { guarantorIds, guarantorId: guarantorIds[0] || null };
}

// Suma meses a una fecha ISO sin desbordar (31/01 + 1 mes = 28 o 29/02, no 3/03).
// Fin de contrato por defecto: 2 años menos un día (01/09/2025 → 31/08/2027).
export function finPorDefecto(inicio, meses = 24) {
  const f = new Date(addMonths(inicio, meses) + 'T00:00:00Z');
  f.setUTCDate(f.getUTCDate() - 1);
  return f.toISOString().slice(0, 10);
}

export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12), nm = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

export const contratosActivos = (contratos) => contratos.filter((c) => c.estado === 'Activo');

// El contrato vigente de una propiedad (como mucho uno activo).
export const contratoVigente = (contratos, propertyId) => contratos.find((c) => c.propertyId === propertyId && c.estado === 'Activo') || null;

// El inquilino actual sale del contrato vigente: no se guarda en la propiedad (PROJECT_RULES 8).
export const inquilinoActual = (contratos, propertyId) => contratoVigente(contratos, propertyId)?.tenantId || null;

export const estadoPropiedad = (prop, contratos) => (contratoVigente(contratos, prop.id) ? 'Alquilada' : prop.estado === 'Alquilada' ? 'Disponible' : prop.estado || 'Disponible');

export const cubrePeriodo = (c, periodo) => c.inicio.slice(0, 7) <= periodo && (!c.fin || c.fin.slice(0, 7) >= periodo);

export const idPago = (contractId, periodo) => `${contractId}_${periodo}`;

// ---------- mes proporcional ----------
// Desde este mes, si el contrato empieza o termina a mitad de mes, el alquiler se cobra por los días (expensas y
// servicios no). Los meses anteriores quedan como estaban.
const PROPORCIONAL_DESDE = '2026-12';

// Los días que se cobran de un mes partido, o null si es un mes entero. Se mira `fin`, no la fecha en que se finalizó.
export function diasProporcionales(contrato, periodo) {
  if (periodo < PROPORCIONAL_DESDE) return null;
  const [y, m] = periodo.split('-').map(Number);
  const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dia = (iso) => (iso && iso.slice(0, 7) === periodo ? Number(iso.slice(8, 10)) : null);
  const desde = dia(contrato.inicio) || 1;
  const hasta = dia(contrato.fin) || total;
  return (desde === 1 && hasta === total) || hasta < desde ? null : { desde, hasta, dias: hasta - desde + 1, total };
}

// El alquiler que corresponde cobrar en un mes: el vigente, por los días si el mes está partido (a $100; en dólares, a US$ 1).
function alquilerACobrar(contrato, periodo) {
  const entero = alquilerDelPeriodo(contrato, periodo);
  const d = diasProporcionales(contrato, periodo);
  if (!d) return entero;
  const paso = contrato.moneda === 'USD' ? 1 : 100;
  return Math.round((entero * d.dias) / d.total / paso) * paso;
}

// Los días que cubre un cobro, solo si su alquiler es el proporcional (cambiado a mano, vale como mes entero).
export function tramoProporcional(contrato, cobro) {
  const d = diasProporcionales(contrato, cobro.periodo);
  return d && cobro.importe === alquilerACobrar(contrato, cobro.periodo) ? d : null;
}

// Un documento de pagos ya deshecho (sin cobros ni pagado) que quedó en otra moneda tras corregir el contrato
// no debe pisar la moneda ni el importe nuevos del contrato.
const sinCobrosDeOtraMoneda = (p, c) => !!p && !!c && !(p.pagado > 0) && !(p.cobros || []).length && !!p.moneda && p.moneda !== (c.moneda || 'ARS');

// Cobro del mes de un contrato: el guardado, o uno "a cobrar" armado desde el contrato si todavía no se registró nada.
export function cobroDelMes(contrato, periodo, pagos) {
  const existente = pagos.find((p) => p.contractId === contrato.id && p.periodo === periodo);
  if (existente && !sinCobrosDeOtraMoneda(existente, contrato)) return existente;
  const exp = contrato.expensas && contrato.expensas.aplica ? contrato.expensas.monto || 0 : 0;
  return {
    id: idPago(contrato.id, periodo), contractId: contrato.id, periodo, moneda: contrato.moneda || 'ARS',
    importe: alquilerACobrar(contrato, periodo), expensas: exp, servicios: contrato.serviciosMes || 0,
    estado: 'Pendiente', vencimiento: `${periodo}-${String(contrato.diaVencimiento || 10).padStart(2, '0')}`, nuevo: true,
  };
}

// Todos los cobros del mes: contratos activos que cubren el período + cobros ya registrados de contratos que terminaron.
// Un contrato vencido que nadie finalizó ni renovó se sigue cobrando (marcado), hasta el mes actual:
// el inquilino sigue en la propiedad y el alquiler no puede desaparecer de la lista.
export const contratoVencido = (c, hoyIso) => c.estado === 'Activo' && !!c.fin && !!hoyIso && c.fin < hoyIso;
export function diasParaVencer(c, hoyIso) {
  return Math.round((new Date(c.fin + 'T00:00:00Z') - new Date(hoyIso + 'T00:00:00Z')) / 86400000);
}
// Contratos activos vencidos o que vencen dentro de `dias`, del más urgente al menos.
export const contratosPorVencer = (contratos, hoyIso, dias = 60) =>
  contratosActivos(contratos).filter((c) => c.fin && diasParaVencer(c, hoyIso) <= dias).sort((a, b) => a.fin.localeCompare(b.fin));

// Un mes del que solo quedan los cargos (el alquiler no se controla: contrato terminado, o mes anterior al control de deuda).
function cobroSoloCargos(contrato, periodo) {
  return { ...cobroDelMes(contrato, periodo, []), importe: 0, expensas: 0, servicios: 0, soloCargos: true };
}

// Un contrato finalizado debe lo que estaba vencido el día en que se finalizó y, si terminó solo (en su fecha de fin
// o después), todo hasta el mes de fin. Sin `finalizadoEl` (importado ya terminado) no se sabe: no se reclama alquiler.
// `p` es el cobro del mes; que además esté vencido hoy lo mira quien lo suma.
const debeDeFinalizado = (c, p) => c.estado !== 'Activo' && !!c.finalizadoEl
  && ((!!c.fin && c.fin <= c.finalizadoEl && p.periodo <= c.fin.slice(0, 7)) || p.vencimiento < c.finalizadoEl);

// Un contrato finalizado con `deudaCerrada` ignora toda deuda calculada de períodos <= `hasta`.
// En un contrato Activo el campo no tiene efecto.
export const periodoCerrado = (c, periodo) => !!c && c.estado !== 'Activo'
  && typeof c.deudaCerrada?.hasta === 'string' && periodo <= c.deudaCerrada.hasta;

export const tieneCobroRegistrado = (p) => !!p && ((p.pagado || 0) > 0 || (p.cobros || []).length > 0);

// El alquiler con el que se carga un mes a una cuenta corriente. Sin ningún cobro, el que corresponde hoy según el contrato
// (`guardado`: el que tenía el mes, si es otro). Con cobros, o un mes de solo cargos, no se cambia.
export function alquilerParaCargar(contrato, cobro) {
  if (cobro.soloCargos || tieneCobroRegistrado(cobro)) return { importe: cobro.importe, editable: false, guardado: null };
  const importe = alquilerACobrar(contrato, cobro.periodo);
  return { importe, editable: true, guardado: cobro.importe === importe ? null : cobro.importe };
}

// Los meses de un contrato finalizado que pueden tener deuda de alquiler, desde "Controlar deuda desde".
function mesesDeFinalizado(c, pagos, hoyIso) {
  const lista = [];
  if (c.estado === 'Activo' || !c.finalizadoEl) return lista;
  const ultimo = c.finalizadoEl.slice(0, 7);
  for (let per = deudaDesde(c, hoyIso), i = 0; per <= ultimo && per <= hoyIso.slice(0, 7) && i < 240; per = nextPeriodo(per), i++) {
    if (periodoCerrado(c, per)) continue;
    const p = cobroDelMes(c, per, pagos);
    if (debeDeFinalizado(c, p)) lista.push(p);
  }
  return lista;
}

// ---------- lo guardado y lo que dice el contrato ----------
export const importesDe = (p) => ({ importe: p.importe || 0, expensas: p.expensas || 0, servicios: p.servicios || 0 });
export const mismosImportes = (a, b) => ['importe', 'expensas', 'servicios'].every((k) => Math.round((a[k] || 0) * 100) === Math.round((b[k] || 0) * 100));

// Alquiler, expensas y servicios que el contrato dice para el mes de `p`, o null si no se pueden comparar: está en otra
// moneda, o es un mes de solo reintegros en el que el alquiler no se controla.
export function importesDelContrato(c, p, hoyIso) {
  if (!c || (p.moneda && p.moneda !== (c.moneda || 'ARS'))) return null;
  const seControla = c.estado === 'Activo' ? p.periodo >= deudaDesde(c, hoyIso) : mesesDeFinalizado(c, [], hoyIso).some((m) => m.periodo === p.periodo);
  return p.importe || seControla ? importesDe(cobroDelMes(c, p.periodo, [])) : null;
}

// Un mes sin ningún pago que quedó guardado con otros importes que los del contrato: devuelve los del contrato, o null.
export function importesDistintos(c, p, hoyIso) {
  if (p.nuevo || tieneCobroRegistrado(p)) return null;
  const suyos = importesDelContrato(c, p, hoyIso);
  return suyos && !mismosImportes(suyos, p) ? suyos : null;
}

// `fuentes`: de dónde salen los cargos al inquilino ({ gastos }); sin ellas, el cobro es solo el alquiler.
// `deudaFinalizados: false` deja afuera los meses impagos de contratos finalizados (recibos del mes).
export function cobrosDelMes(contratos, pagos, periodo, hoyIso, fuentes, { deudaFinalizados = true } = {}) {
  const sigueSinRenovar = (c) => contratoVencido(c, hoyIso) && c.inicio.slice(0, 7) <= periodo && periodo <= hoyIso.slice(0, 7);
  const activos = contratosActivos(contratos).filter((c) => cubrePeriodo(c, periodo) || sigueSinRenovar(c));
  const lista = activos.map((c) => cobroDelMes(c, periodo, pagos));
  pagos.filter((p) => {
    if (p.periodo !== periodo || activos.some((c) => c.id === p.contractId)) return false;
    const c = contratos.find((x) => x.id === p.contractId);
    if (sinCobrosDeOtraMoneda(p, c)) return false;
    if (periodoCerrado(c, periodo) && !tieneCobroRegistrado(p)) return false;
    return true;
  }).forEach((p) => lista.push(p));
  // lo que quedó sin cobrar de un contrato finalizado se cobra desde su mes, como cualquier otro
  if (deudaFinalizados) contratos.forEach((c) => {
    const p = mesesDeFinalizado(c, pagos, hoyIso).find((x) => x.periodo === periodo);
    if (p && !lista.some((x) => x.contractId === c.id)) lista.push(p);
  });
  // un cargo no desaparece aunque ese mes no tenga cobro
  mesesConCargos(fuentes).filter((m) => m.periodo === periodo).forEach(({ contractId }) => {
    const c = contratos.find((x) => x.id === contractId);
    if (c && !periodoCerrado(c, periodo) && !lista.some((p) => p.contractId === contractId)) lista.push(cobroSoloCargos(c, periodo));
  });
  // los cobros guardados antes de que existiera la moneda toman la del contrato
  return lista.map((guardado) => {
    const p = conCargos(guardado, fuentes);
    const c = contratos.find((x) => x.id === p.contractId);
    const fuera = !!c && !cubrePeriodo(c, p.periodo) && c.estado === 'Activo';
    const cerrada = periodoCerrado(c, p.periodo);
    return p.moneda && !fuera && !cerrada ? p : {
      ...p,
      moneda: p.moneda || c?.moneda || 'ARS',
      ...(fuera ? { contratoVencido: true } : {}),
      ...(cerrada ? { deudaCerrada: true } : {}),
    };
  });
}

// "Cobros y recibos" de la ficha: los últimos `cantidad` meses del contrato, del más nuevo al más viejo, con el mismo
// criterio que Cobranzas (un vencido sin renovar se sigue cobrando). Antes de "Controlar deuda desde" solo lo registrado o con cargos.
export function cobrosDeFicha(c, pagos, hoyIso, fuentes, cantidad = 12) {
  const suyos = pagos.filter((x) => x.contractId === c.id);
  const desde = deudaDesde(c, hoyIso);
  const lista = [];
  for (let per = c.inicio.slice(0, 7), i = 0; per <= hoyIso.slice(0, 7) && i < 240; per = nextPeriodo(per), i++) {
    const p = cobrosDelMes([c], suyos, per, hoyIso, fuentes)[0];
    if (p && (per >= desde || !p.nuevo || p.cargos)) lista.push(p);
  }
  // un mes que todavía no llegó y ya tiene algún pago también está: si no, no se podría deshacer
  const adelantados = suyos.filter((x) => x.periodo > hoyIso.slice(0, 7) && tieneCobroRegistrado(x)).sort((a, b) => a.periodo.localeCompare(b.periodo))
    .map((x) => cobrosDelMes([c], suyos, x.periodo, hoyIso, fuentes)[0]).filter(Boolean);
  return [...lista.slice(-cantidad), ...adelantados].reverse();
}

// "Pago del mes" de una propiedad en la ficha del propietario, con el mismo criterio que Cobranzas y Deudores.
// null: no hay nada que decir (sin contrato activo, el mes no le toca, o es anterior a "Controlar deuda desde" y no
// hay nada registrado: no se sabe qué pasó, y esos cobros ni se leen). `falta` solo si pagó una parte.
export function pagoDelMes(contrato, periodo, { pagos, cargos, adelantos, hoy }) {
  if (contrato?.estado !== 'Activo') return null;
  const p = cobrosDelMes([contrato], pagos.filter((x) => x.contractId === contrato.id), periodo, hoy, cargos)[0];
  if (!p || (periodo < deudaDesde(contrato, hoy) && p.nuevo && !p.cargos)) return null;
  const cobrado = p.estado === 'Pagado';
  return {
    cobrado,
    falta: p.estado === 'Parcial' ? Math.round((pagoTotal(p) - p.pagado) * 100) / 100 : 0,
    moneda: p.moneda,
    adelantado: !cobrado && (adelantos || []).some((a) => !a.anulado && a.contractId === contrato.id && a.periodo === periodo),
  };
}

// Estado para mostrar: un pendiente con vencimiento pasado es "Vencido".
export function estadoCobro(pago, hoyIso) {
  if (pago.estado === 'Pagado' || pago.estado === 'Parcial') return pago.estado;
  return pago.vencimiento && pago.vencimiento < hoyIso ? 'Vencido' : 'Pendiente';
}

export const saldoCobro = (p) => pagoTotal(p) - (p.estado === 'Parcial' ? p.pagado || 0 : 0);

// Cambios a guardar al aplicar un aumento: nuevo alquiler, próxima fecha y una línea más de historial.
// `fecha` = desde cuándo rige (la próxima actualización que vencía); `registrado` = el día que se cargó.
export function datosAumento(contrato, nuevo, indice, hoyIso) {
  return {
    alquilerActual: nuevo,
    proxAct: addMonths(contrato.proxAct, contrato.frecuencia),
    historial: [...(contrato.historial || []), { fecha: contrato.proxAct, registrado: hoyIso, anterior: contrato.alquilerActual, nuevo, indice }],
  };
}

// La última línea del historial, si es un aumento (una renovación no se deshace ni tiene nota).
export const ultimoAumento = (contrato) => {
  const linea = (contrato.historial || []).at(-1);
  return linea && !linea.renovacion ? linea : null;
};

// Deshacer el último aumento: vuelve el monto anterior, la fecha de actualización y saca la línea del historial.
export function deshacerUltimoAumento(contrato) {
  const hist = contrato.historial || [];
  const ultimo = ultimoAumento(contrato);
  if (!ultimo) return null;
  return { alquilerActual: ultimo.anterior, proxAct: sinAumento(contrato) ? '' : ultimo.fecha, historial: hist.slice(0, -1) };
}

// ---------- renovación ----------
// Renovar es correr la fecha de fin de un contrato vencido o por vencer (los 60 días del aviso, contados sobre el fin
// guardado); más lejos, es corregir la fecha. El alquiler nuevo rige desde el día siguiente al fin anterior y queda como
// una línea del historial, igual que un aumento: así los meses anteriores conservan su importe.
export function lineaRenovacion(contrato, { fin, alquilerActual }, hoyIso) {
  if (contrato.estado !== 'Activo' || !contrato.fin || !fin || fin <= contrato.fin || diasParaVencer(contrato, hoyIso) > 60) return null;
  const dia = new Date(contrato.fin + 'T00:00:00Z');
  dia.setUTCDate(dia.getUTCDate() + 1);
  const fecha = dia.toISOString().slice(0, 10);
  return { fecha, registrado: hoyIso, anterior: alquilerDelPeriodo(contrato, prevPeriodo(fecha.slice(0, 7))), nuevo: alquilerActual, indice: 'Renovación', renovacion: true,
    antes: { fin: contrato.fin, alquilerActual: contrato.alquilerActual, proxAct: contrato.proxAct || '' } };
}

// ---------- deshacer una renovación ----------
const ultimaRenovacion = (c) => { const l = (c.historial || []).at(-1); return l?.renovacion ? l : null; };
// Por qué no se puede deshacer esa línea del historial, o null.
export function motivoNoDeshacerRenovacion(contrato, linea, usuario) {
  if (!esAdmin(usuario)) return 'Una renovación la deshace el administrador.';
  if (contrato.estado !== 'Activo') return 'El contrato está finalizado: primero reactivalo.';
  return ultimaRenovacion(contrato) === linea ? null : 'Hay algo cargado después en el historial: deshacé primero eso.';
}
// El fin anterior: lo guardó la renovación o, en las viejas, es el día antes de que empezara a regir.
export function finAntesDeRenovar(linea) {
  if (linea.antes) return linea.antes.fin;
  const dia = new Date(linea.fecha + 'T00:00:00Z');
  dia.setUTCDate(dia.getUTCDate() - 1);
  return dia.toISOString().slice(0, 10);
}
// Cómo queda el contrato. `fin`: el que se escribió, para las que no lo guardaron (tampoco la próxima actualización: no se toca).
export function deshacerRenovacion(contrato, fin) {
  const linea = ultimaRenovacion(contrato);
  if (!linea) return null;
  const antes = linea.antes || { fin, alquilerActual: linea.anterior, proxAct: contrato.proxAct || '' };
  return { ...antes, historial: contrato.historial.slice(0, -1) };
}
// Los meses renovados que ya tienen algún pago: del día siguiente a `fin` en adelante. Si `fin` cae a mitad de mes, ese mes
// cuenta solo si se cobró desde que se cargó la renovación: antes se cobró con el alquiler de siempre.
export function mesesRenovadosCobrados(contrato, fin, pagos) {
  const dia = new Date(fin + 'T00:00:00Z');
  dia.setUTCDate(dia.getUTCDate() + 1);
  const desde = dia.toISOString().slice(0, 7);
  const registrado = ultimaRenovacion(contrato)?.registrado || '';
  const cobradoRenovado = (p) => p.periodo > fin.slice(0, 7) || !p.cobros?.length || p.cobros.some((x) => !x.fecha || x.fecha >= registrado);
  return pagos.filter((p) => p.contractId === contrato.id && p.periodo >= desde && tieneCobroRegistrado(p) && cobradoRenovado(p)).map((p) => p.periodo).sort();
}

// El historial que queda al guardar una edición del contrato, o null si no cambia. Se anota la renovación aunque el
// alquiler sea el mismo, para que una corrección posterior no toque los meses viejos; esa corrección queda en la línea.
export function historialAlEditar(contrato, edicion, hoyIso) {
  const hist = contrato.historial || [];
  const renovacion = lineaRenovacion(contrato, edicion, hoyIso);
  if (renovacion) return [...hist, renovacion];
  const ultima = hist.at(-1);
  if (!ultima?.renovacion || edicion.alquilerActual === contrato.alquilerActual) return null;
  return [...hist.slice(0, -1), { ...ultima, nuevo: edicion.alquilerActual }];
}

// Qué decir bajo "Alquiler actual" mientras se edita: desde qué mes va a regir lo escrito, o null si no hay que avisar.
// `aumentoDesde`: un aumento ya cargado que rige desde la renovación en adelante, y que hay que revisar.
export function avisoRenovacion(contrato, edicion, hoyIso) {
  const hist = contrato.historial || [];
  const cambia = edicion.alquilerActual > 0 && edicion.alquilerActual !== contrato.alquilerActual;
  const renovacion = lineaRenovacion(contrato, edicion, hoyIso);
  if (renovacion) {
    const despues = hist.find((h) => !h.renovacion && h.fecha >= renovacion.fecha);
    return cambia || despues ? { desde: renovacion.fecha.slice(0, 7), aumentoDesde: despues ? despues.fecha.slice(0, 7) : null } : null;
  }
  if (!cambia || !hist.some((h) => h.renovacion)) return null;
  return { desde: hist.reduce((max, h) => (h.fecha > max ? h.fecha : max), '').slice(0, 7), aumentoDesde: null };
}

// Alquiler vigente en un mes: si un aumento rige después de ese mes, se usa el monto anterior.
export function alquilerDelPeriodo(contrato, periodo) {
  let monto = contrato.alquilerActual;
  const hist = [...(contrato.historial || [])].sort((a, b) => b.fecha.localeCompare(a.fecha));
  for (const h of hist) if (h.fecha.slice(0, 7) > periodo) monto = h.anterior;
  return monto;
}

// ---------- aumentos del mes que viene ----------
// Se pueden aplicar desde el 25 del mes anterior al que rigen. No hace falta nada más para que este mes no cambie:
// alquilerDelPeriodo mira la fecha de cada línea del historial.
export const DIA_APLICAR_PROXIMO = 25;
export const puedeAplicarProximo = (hoyIso) => Number(hoyIso.slice(8, 10)) >= DIA_APLICAR_PROXIMO;

// `porAplicar`: los que tienen la próxima actualización en el mes siguiente. `aplicados`: los que ya la tienen
// cargada, con esa línea (la última del historial, la única que se puede deshacer).
export function aumentosDelMesQueViene(contratos, hoyIso) {
  const mes = nextPeriodo(hoyIso.slice(0, 7));
  const suyos = contratosActivos(contratos).filter((c) => !sinAumento(c));
  const porAplicar = suyos.filter((c) => String(c.proxAct || '').slice(0, 7) === mes && (!c.fin || c.proxAct <= c.fin));
  const aplicados = suyos.map((contrato) => ({ contrato, linea: ultimoAumento(contrato) })).filter((x) => x.linea?.fecha.slice(0, 7) === mes);
  return { porAplicar, aplicados };
}

// El alquiler que rige este mes y, si ya está cargado uno que rige más adelante, desde cuándo y cuánto.
export function alquilerVigente(contrato, hoyIso) {
  const mes = hoyIso.slice(0, 7);
  // una renovación que no cambia el monto no anuncia nada
  const futuros = (contrato.historial || []).filter((h) => h.fecha.slice(0, 7) > mes && !(h.renovacion && h.anterior === h.nuevo)).sort((a, b) => a.fecha.localeCompare(b.fecha));
  return { monto: alquilerDelPeriodo(contrato, mes), proximo: futuros.length ? { fecha: futuros[0].fecha, monto: futuros[0].nuevo } : null };
}

// Buscador global: dirección, localidad, tipo, ID, N° de contrato, propietario e inquilino; y personas por nombre o DNI.
// `primeroPersonas`: lo escrito es el nombre de alguien (por comienzo de palabra), y esa persona va antes que sus propiedades.
export function buscar(q, { personas, propiedades, contratos }) {
  if (!palabras(q).length) return { propiedades: [], personas: [], primeroPersonas: false };
  const P = (id) => personas.find((p) => p.id === id);
  const dePropiedad = (pr) => {
    const c = contratoVigente(contratos, pr.id);
    return [pr.id, pr.tipo, pr.direccion, pr.localidad, nombreCompleto(P(pr.ownerId)), c ? nombreCompleto(P(c.tenantId)) : '', c ? c.numero : ''];
  };
  const dePersona = (p) => [nombreCompleto(p), p.dni, p.telefono];
  const mejores = (lista, de) => primeroLoMejor(q, lista.filter((x) => coincide(q, ...de(x))), de).slice(0, 8);
  return {
    propiedades: mejores(propiedades, dePropiedad), personas: mejores(personas, dePersona),
    primeroPersonas: personas.some((p) => coincidePorComienzo([nombreCompleto(p)], q)),
  };
}

// ---------- deudores ----------
// Mes desde el que se controla la deuda de un contrato. La app no sabe qué pasó antes de que el contrato
// se cargara: por defecto arranca el mes en que se cargó (o el de inicio, si es posterior). Se puede cambiar
// a mano en el contrato (`deudaDesde`) para registrar una deuda anterior.
export function deudaDesde(c, hoyIso) {
  const mesInicio = c.inicio ? c.inicio.slice(0, 7) : null;
  if (c.deudaDesde) return mesInicio && c.deudaDesde < mesInicio ? mesInicio : c.deudaDesde;
  const mesAlta = (typeof c.creadoEn?.toDate === 'function' ? mesArgentina(c.creadoEn) : null) || hoyIso.slice(0, 7);
  const piso = mesInicio || hoyIso.slice(0, 7);
  return mesAlta > piso ? mesAlta : piso;
}

// Meses que ofrece "Controlar deuda desde" en el contrato: los últimos 12 (y el actual si es más viejo), nunca antes del inicio.
export function mesesDeudaPosibles(inicio, deudaActual, hoyIso) {
  const mesInicio = inicio ? inicio.slice(0, 7) : null;
  const meses = [];
  for (let m = hoyIso.slice(0, 7), i = 0; i < 13; m = prevPeriodo(m), i++) {
    if (mesInicio && m < mesInicio) break;
    meses.push(m);
  }
  const actual = deudaActual && (!mesInicio || deudaActual >= mesInicio) ? deudaActual : mesInicio;
  if (actual && !meses.includes(actual)) meses.push(actual);
  return meses;
}

// Opciones y mes seleccionado para "Controlar deuda desde" según el inicio y la preferencia de la persona.
// Si la preferencia queda antes del inicio, se muestra el mes de inicio sin pisarla: si el inicio vuelve atrás, se recupera.
export function selectorDeuda(inicio, preferida, hoyIso) {
  const mesInicio = inicio ? inicio.slice(0, 7) : null;
  const opciones = mesesDeudaPosibles(inicio, preferida, hoyIso);
  const valor = preferida && (!mesInicio || preferida >= mesInicio) ? preferida : (mesInicio || opciones[0] || '');
  return { opciones, valor: opciones.includes(valor) ? valor : (opciones.at(-1) || '') };
}

// Desde qué mes hay que leer los cobros: un año atrás, o antes si algún contrato puede deber desde antes (activo, o
// finalizado con meses vencidos). Sin eso, un mes ya cobrado que no se leyó figuraría como deuda.
export const periodoDesdeNecesario = (contratos, haceUnAnio, hoyIso) =>
  contratos.filter((c) => c.estado === 'Activo' || mesesDeFinalizado(c, [], hoyIso).length)
    .reduce((min, c) => { const d = deudaDesde(c, hoyIso); return d < min ? d : min; }, haceUnAnio);

// Lo que debe cada contrato: meses anteriores con saldo, y el mes actual si ya pasó el día de vencimiento.
// Contratos finalizados: lo que quedó sin cobrar (ver debeDeFinalizado) y lo registrado a medio pagar. Los cargos al
// inquilino se deben siempre.
export function deudas(contratos, pagos, hoyIso, fuentes) {
  const mesActual = hoyIso.slice(0, 7);
  const cargados = mesesConCargos(fuentes);
  const lista = [];
  contratos.forEach((c) => {
    const items = [];
    const vistos = new Set();
    const vencido = (p) => p.periodo < mesActual || (!!p.vencimiento && p.vencimiento < hoyIso);
    const sumar = (p) => {
      const total = pagoTotal(p);
      const pagado = p.estado === 'Pagado' ? total : p.estado === 'Parcial' ? p.pagado || 0 : 0;
      const distinto = importesDistintos(c, p, hoyIso);
      if (total - pagado > 0) items.push({ id: p.id, periodo: p.periodo, total, pagado, saldo: total - pagado, parcial: pagado > 0, ...(distinto ? { distinto, guardado: importesDe(p) } : {}) });
    };
    if (c.estado === 'Activo') {
      const hasta = c.fin && c.fin >= hoyIso ? c.fin.slice(0, 7) : mesActual; // vencido sin renovar: se sigue cobrando
      for (let per = deudaDesde(c, hoyIso), i = 0; per <= mesActual && per <= hasta && i < 240; per = nextPeriodo(per), i++) {
        vistos.add(per);
        const p = conCargos(cobroDelMes(c, per, pagos), fuentes);
        if (vencido(p)) sumar(p);
      }
    } else {
      mesesDeFinalizado(c, pagos, hoyIso).forEach((m) => {
        vistos.add(m.periodo);
        const p = conCargos(m, fuentes);
        if (vencido(p)) sumar(p);
      });
      pagos.filter((p) => p.contractId === c.id && !vistos.has(p.periodo) && !periodoCerrado(c, p.periodo) && conEstado(p).estado === 'Parcial').forEach((p) => { vistos.add(p.periodo); sumar(conCargos(p, fuentes)); });
    }
    // meses con cargos que quedaron afuera: se debe lo registrado más los cargos, o los cargos solos
    cargados.filter((m) => m.contractId === c.id && m.periodo <= mesActual && !periodoCerrado(c, m.periodo)).forEach(({ periodo }) => {
      if (vistos.has(periodo)) return;
      vistos.add(periodo);
      const registrado = pagos.find((p) => p.contractId === c.id && p.periodo === periodo && conEstado(p).estado !== 'Pendiente');
      const p = conCargos(registrado || cobroSoloCargos(c, periodo), fuentes);
      if (registrado || vencido(p)) sumar(p);
    });
    if (items.length) {
      items.sort((a, b) => a.periodo.localeCompare(b.periodo));
      lista.push({ contrato: c, moneda: c.moneda || 'ARS', items, saldo: items.reduce((s, x) => s + x.saldo, 0) });
    }
  });
  // primero los que deben más meses; a igualdad, la deuda más vieja
  return lista.sort((a, b) => b.items.length - a.items.length || a.items[0].periodo.localeCompare(b.items[0].periodo));
}

// "Mayor deuda": pesos y dólares no se comparan entre sí; primero los pesos.
export const compararDeuda = (a, b) => Number(a.moneda === 'USD') - Number(b.moneda === 'USD') || b.saldo - a.saldo;

// El N° que se pide exacto desde un enlace: vale mientras el buscador siga diciendo ese número.
export const numeroExacto = (params) => { const n = params.get('n'); return n && params.get('q') === n ? n : null; };

// ---------- mes del contrato ----------
// Qué mes del contrato corresponde a un período: el mes de inicio es el 1.
// Total = meses del contrato completo (1/8/2025 al 31/7/2027 → 24). Puede pasarse del total si venció y sigue.
export function mesDelContrato(c, periodo) {
  if (!c || !c.inicio || !periodo) return null;
  const [yi, mi] = c.inicio.split('-').map(Number);
  const [yp, mp] = periodo.split('-').map(Number);
  const mes = (yp * 12 + mp) - (yi * 12 + mi) + 1;
  let total = null;
  if (c.fin) {
    // duración en meses redondeada: 1/8/2025 al 31/7/2027 y 1/3/2026 al 28/2/2028 dan 24
    const dias = (new Date(c.fin + 'T00:00:00Z') - new Date(c.inicio + 'T00:00:00Z')) / 86400000 + 1;
    total = Math.round(dias / 30.4375);
  }
  return { mes, total };
}
export const textoMesContrato = (m) => (!m || m.mes < 1 ? '' : m.total ? `mes ${m.mes} de ${m.total}` : `mes ${m.mes}`);

// Comparadores para ordenar listas: N° de carpeta con números (2 antes que 10) y textos sin importar tildes.
export const compararNumero = (a, b) => String(a || '').localeCompare(String(b || ''), 'es', { numeric: true });
export const compararTexto = (a, b) => String(a || '').localeCompare(String(b || ''), 'es', { sensitivity: 'base' });

// Motivo por el que no se puede cambiar la moneda de un contrato, o null si se puede.
// Bloquea cualquier dato vigente ligado al contrato: cobros, gastos o arreglos no anulados, adelantos no anulados,
// o aumentos/renovaciones en el historial. Lo anulado o deshecho, y la deuda calculada sin nada registrado, no bloquean.
export function motivoNoCambiarMoneda(contrato, monedaNueva, { pagos = [], gastos = [], arreglos = [], adelantos = [], firmas = [] } = {}) {
  const actual = contrato?.moneda || 'ARS';
  const nueva = monedaNueva || 'ARS';
  if (actual === nueva) return null;
  const id = contrato?.id;
  const delContrato = (x) => !id || x.contractId === id;
  const motivos = [];
  if ((pagos || []).some((p) => delContrato(p) && ((p.pagado || 0) > 0 || (p.cobros || []).length > 0))
    || firmas.some((f) => delContrato(f) && !f.anulado)) motivos.push('cobros');
  if ((gastos || []).some((g) => delContrato(g) && !g.anulado)) motivos.push('gastos');
  if ((arreglos || []).some((a) => delContrato(a) && !a.anulado)) motivos.push('arreglos');
  if ((adelantos || []).some((m) => delContrato(m) && !m.anulado && (!m.origen || m.origen.tipo === 'adelanto'))) motivos.push('adelantos');
  const hist = contrato?.historial || [];
  if (hist.length > 0) {
    const tieneRenov = hist.some((h) => h.renovacion);
    const tieneAum = hist.some((h) => !h.renovacion);
    if (tieneAum && tieneRenov) motivos.push('aumentos', 'renovaciones en el historial');
    else if (tieneRenov) motivos.push('renovaciones en el historial');
    else motivos.push('aumentos en el historial');
  }
  if (!motivos.length) return null;
  const lista = motivos.length === 1 ? motivos[0] : `${motivos.slice(0, -1).join(', ')} y ${motivos.at(-1)}`;
  return `No se puede cambiar la moneda: este contrato tiene ${lista}. Si la moneda se cargó mal, deshacé eso primero; si el contrato cambió de moneda, finalizalo y cargá uno nuevo.`;
}
