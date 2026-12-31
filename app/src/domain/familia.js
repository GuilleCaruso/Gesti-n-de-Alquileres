// Cuentas de la familia (docs/notas/2026-12-26-cuentas-familia.md). Son gastos personales, no de la oficina ni de una propiedad.
// "Dueño": lo que se le paga se descuenta de Honorarios. "Cuenta corriente": un saldo, "Nos debe" o "A favor", que sale de
// sus renglones (no se guarda). En caja su titular es 'cc:<personaId>'; en negativo, nos debe.
// Su banco no es una cuenta nuestra: lo que se paga desde ahí va con monto 0 y el importe en `valor`, como los adelantos.

import { cuentaDeAdelanto } from './adelantos.js';
import { montoValido } from './caja.js';
import { cobrosDelMes, deudas, idPago, saldoCobro } from './consultas.js';
import { exacto, periodoLabel } from './formato.js';
import { cuentasDeGasto, validarFecha } from './gastos.js';
import { esAdmin, motivoNoAnular, puedeAnularLoCargado } from './permisos.js';
import { DIA_POR_DEFECTO, diaValido, parejo } from './servicios.js';

export const TIPOS_FAMILIAR = [['dueno', 'Dueño'], ['corriente', 'Cuenta corriente']];
export const MEDIO_CC = 'Cuenta corriente';
// Grupos y gastos fijos van dentro del documento de la persona: con un tope.
export const MAX_GRUPOS = 40;

const centavos = (n) => Math.round((n || 0) * 100);
const moneda = (x) => (x.moneda === 'USD' ? 'USD' : 'ARS');
const enMonedas = (t) => ({ ARS: t.ARS / 100, USD: t.USD / 100 });
export const titularCC = (personaId) => 'cc:' + personaId;
export const esDueno = (f) => f?.tipo === 'dueno';
export const familiarDe = (familiares, personaId) => (familiares || []).find((f) => f.id === personaId) || null;
export const familiarDelContrato = (familiares, contrato) => (familiares || [])
  .find((f) => f.activo && f.tipo === 'corriente' && [contrato?.tenantId, contrato?.tenantId2].includes(f.id)) || null;

// ---------- renglones ----------
// `signo`: cómo cambia la deuda. 'deuda' es un "solo informativo" que el administrador pasó a deuda.
export const TIPOS_RENGLON = {
  dueno: { signo: 0, texto: 'Gasto' },
  pagamos: { signo: 1, texto: 'Pagamos algo suyo' },
  transferencia: { signo: -1, texto: 'Nos transfirió o entregó efectivo' },
  suBancoNuestro: { signo: -1, texto: 'Pagó algo nuestro desde su banco' },
  suyo: { signo: 0, texto: 'Pagó algo suyo desde su banco' },
  informativo: { signo: 0, texto: 'Solo informativo' },
  deuda: { signo: 1, texto: 'Deuda' },
  alquiler: { signo: 1, texto: 'Alquiler' },
  favor: { signo: -1, texto: 'Saldo inicial a favor' },
  contra: { signo: 1, texto: 'Saldo inicial en contra' },
  gasto: { signo: 1, texto: 'Gasto' },
};
// Lo que se ofrece al cargar, en palabras de quien lo usa.
export const CARGAS_CC = [
  ['pagamos', 'Pagamos algo suyo con plata nuestra'], ['transferencia', 'Nos transfirió plata o entregó efectivo'],
  ['suBancoNuestro', 'Pagó algo nuestro desde su banco'], ['suBancoPropiedad', 'Pagó algo de una propiedad desde su banco'],
  ['suyo', 'Pagó algo suyo desde su banco'], ['informativo', 'Solo informativo'],
];
export const conMovimiento = (r) => ['dueno', 'pagamos', 'transferencia', 'suBancoNuestro', 'alquiler'].includes(r.tipo);

// Las filas de una importación, con los cambios de tipo que haya hecho el administrador.
export function filasImportadas(imp) {
  const ultimo = new Map(Object.entries(imp.cambios || {}).sort((a, b) => a[0] - b[0]).map(([, c]) => [c.fila, c.a]));
  return imp.filas.map((f, i) => ({
    ...f, id: `${imp.id}#${i}`, fila: i, importacionId: imp.id, importado: true, personaId: imp.personaId, moneda: imp.moneda,
    tipo: ultimo.has(i) ? ultimo.get(i) : f.tipo, ...(imp.anulado ? { anulado: imp.anulado } : {}),
  }));
}

const claveAlquiler = (x) => `${x.contractId}_${x.periodo}_${moneda(x)}`;
const cuenta = (x) => !x.anulado && TIPOS_RENGLON[x.tipo].signo;

// Los renglones de una persona, los cargados y los importados, el más nuevo primero. `mes`: donde se muestra.
// Un alquiler que ya estaba como deuda en la planilla importada no se suma otra vez (`yaImportado`): manda la planilla.
// Se calcula acá, así deshacer el cobro o la importación lo vuelve a dejar bien solo.
export function renglonesDe(personaId, renglones, importaciones) {
  const importados = (importaciones || []).filter((i) => i.personaId === personaId).flatMap(filasImportadas);
  const enPlanilla = new Set(importados.filter((x) => x.contractId && x.periodo && cuenta(x) > 0).map(claveAlquiler));
  const cargados = (renglones || []).filter((r) => r.personaId === personaId)
    .map((r) => (r.tipo === 'alquiler' && enPlanilla.has(claveAlquiler(r)) ? { ...r, yaImportado: true } : r));
  return [...cargados, ...importados]
    .map((r) => ({ ...r, mes: r.fecha ? r.fecha.slice(0, 7) : r.mes }))
    .sort((a, b) => b.mes.localeCompare(a.mes) || String(b.fecha || '').localeCompare(String(a.fecha || '')) || String(a.id).localeCompare(String(b.id)));
}

// En centavos: positivo sube lo que nos debe.
const suma = (r) => (r.yaImportado ? 0 : (cuenta(r) || 0) * centavos(r.monto));

// Positivo: nos debe. Negativo: tiene a favor.
export function saldosDe(lista) {
  const t = { ARS: 0, USD: 0 };
  lista.forEach((r) => { t[moneda(r)] += suma(r); });
  return enMonedas(t);
}
export const textoSaldo = (monto, mon) => (monto > 0 ? `Nos debe ${exacto(monto, mon)}` : monto < 0 ? `A favor ${exacto(-monto, mon)}` : 'Al día');

export const SIN_GRUPO = 'Sin grupo';
export const nombreGrupo = (familiar, id) => (familiar?.grupos || []).find((g) => g.id === id)?.nombre || SIN_GRUPO;

// Cuánto suma cada grupo al saldo y cuánto hay solo informativo: [{ grupo, nombre, ARS, USD, informativo: { ARS, USD } }].
export function totalesPorGrupo(familiar, lista) {
  const t = new Map();
  lista.filter((r) => !r.anulado).forEach((r) => {
    const nombre = nombreGrupo(familiar, r.grupo);
    if (!t.has(nombre)) t.set(nombre, { nombre, ARS: 0, USD: 0, info: { ARS: 0, USD: 0 } });
    const g = t.get(nombre);
    g[moneda(r)] += suma(r);
    if (r.tipo === 'informativo') g.info[moneda(r)] += centavos(r.monto);
  });
  return [...t.values()].map((g) => ({ nombre: g.nombre, ...enMonedas(g), informativo: enMonedas(g.info) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

// ---------- alta y configuración ----------
export function conGrupo(grupos, { id, nombre }) {
  const limpio = String(nombre || '').trim();
  if (!limpio) throw new Error('Escribí el nombre del grupo');
  if (limpio.length > 60) throw new Error('El nombre del grupo es muy largo');
  if (grupos.some((g) => g.id !== id && parejo(g.nombre) === parejo(limpio))) throw new Error(`Ya hay un grupo "${limpio}"`);
  if (grupos.some((g) => g.id === id)) return grupos.map((g) => (g.id === id ? { id, nombre: limpio } : g));
  if (grupos.length >= MAX_GRUPOS) throw new Error(`Se pueden tener hasta ${MAX_GRUPOS} grupos`);
  return [...grupos, { id, nombre: limpio }];
}
// Uno con renglones no se saca: se les perdería el grupo.
export function sinGrupo(familiar, id, lista) {
  if (lista.some((r) => r.grupo === id) || (familiar.fijos || []).some((f) => f.grupo === id)) throw new Error('Ese grupo tiene renglones cargados: cambiale el nombre en vez de sacarlo');
  return (familiar.grupos || []).filter((g) => g.id !== id);
}

// Un gasto de todos los meses. `desde`: el día en que se cargó; de antes no se avisa.
export function conFijo(fijos, { id, concepto, grupo, dia }, hoy) {
  const limpio = textoConcepto(concepto);
  if (!diaValido(dia)) throw new Error('El día de aviso va del 1 al 28');
  const antes = fijos.find((f) => f.id === id);
  const nuevo = { id, concepto: limpio, dia: Number(dia), desde: antes?.activo ? antes.desde : hoy, activo: true, ...(grupo ? { grupo } : {}) };
  if (!antes && fijos.length >= MAX_GRUPOS) throw new Error(`Se pueden tener hasta ${MAX_GRUPOS} gastos fijos`);
  return antes ? fijos.map((f) => (f.id === id ? nuevo : f)) : [...fijos, nuevo];
}
export const sinFijo = (fijos, id) => fijos.map((f) => (f.id === id ? { ...f, activo: false } : f));

// Para "Servicios para pagar" (domain/servicios.js, pendientesFijos).
export const claveFijo = (personaId, fijoId) => `familia|${personaId}|${fijoId}`;
export const fijosDeFamilia = (familiares) => (familiares || []).filter((f) => f.activo).flatMap((f) => (f.fijos || []).filter((x) => x.activo)
  .map((x) => ({ clave: claveFijo(f.id, x.id), dia: x.dia || DIA_POR_DEFECTO, desde: x.desde, personaId: f.id, fijoId: x.id, nombre: x.concepto })));
// Un pago de un gasto fijo deja la marca del mes con este id (en `serviciosNoVino`): no dice cuánto ni desde dónde se pagó.
export const idMarca = (renglonId) => 'fam_' + renglonId;
export const esMarcaDePago = (marca) => String(marca.id).startsWith('fam_');
export const marcaDelFijo = (r) => ({ clave: claveFijo(r.personaId, r.fijoId), periodo: r.periodoFijo, nombre: r.concepto });

// ---------- cargar ----------
function textoConcepto(v) {
  const limpio = String(v || '').trim();
  if (!limpio) throw new Error('Escribí el concepto');
  if (limpio.length > 200) throw new Error('El concepto es muy largo');
  return limpio;
}

// Las cuentas desde las que se le puede pagar a un dueño. `reservadas`: { id: { nombre, moneda, activa } }, lo único que el
// empleado sabe de las cuentas solo del administrador. El saldo no se muestra nunca acá.
export function cuentasParaDueno(cuentas, reservadas, usuario) {
  const suyas = cuentasDeGasto(cuentas, usuario).map((c) => ({ ...c, pideAprobar: false }));
  if (esAdmin(usuario)) return [...suyas, ...cuentas.filter((c) => c.soloAdmin && c.activa !== false).map((c) => ({ ...c, pideAprobar: false }))];
  return [...suyas, ...Object.entries(reservadas || {}).filter(([, c]) => c.activa).sort((a, b) => a[1].nombre.localeCompare(b[1].nombre, 'es'))
    .map(([id, c]) => ({ id, nombre: c.nombre, moneda: c.moneda, soloAdmin: true, pideAprobar: true }))];
}
// Para una cuenta corriente: las solo del administrador, únicamente a él. El empleado no tiene pedidos acá.
export const cuentasParaCorriente = (cuentas, usuario) => cuentasParaDueno(cuentas, {}, usuario);
// Lo que se copia en config/cuentasReservadas. Solo las reservadas: nombre, moneda y si está activa.
export const espejoReservadas = (cuentas) => Object.fromEntries(cuentas.filter((c) => c.soloAdmin)
  .map((c) => [c.id, { nombre: c.nombre || '', moneda: moneda(c), activa: c.activa !== false }]));

const cuentaSinPlata = (cuentas, mon) => {
  const c = cuentaDeAdelanto(cuentas, mon);
  if (!c) throw new Error(`Para anotar lo que paga desde su banco hace falta una cuenta de banco o billetera activa en ${mon === 'USD' ? 'dólares' : 'pesos'}, que no sea solo del administrador`);
  return c;
};
export const cuentaDeSuBanco = cuentaSinPlata;

// Un movimiento que se pagó con plata de la cuenta corriente: no toca el saldo de ninguna cuenta nuestra.
export const desdeSuCuenta = (movimiento, personaId) => ({
  ...movimiento, monto: 0, valor: movimiento.monto, reparto: [{ titular: titularCC(personaId), monto: -movimiento.monto }, ...movimiento.reparto],
});

const movimientoFamilia = ({ id, cuenta: c, tipo, monto, reparto, fecha, detalle, uid }) => ({
  cuentaId: c.id, moneda: c.moneda, tipo, monto, fecha, reparto, origen: { tipo: 'familia', id, detalle }, soloAdmin: !!c.soloAdmin, creadoPor: uid,
});
const nombreDe = (persona) => (persona ? `${persona.nombre || ''} ${persona.apellido || ''}`.trim() : '') || 'sin datos';
const movimientoDueno = ({ id, cuenta: c, monto, fecha, concepto, persona, uid }) =>
  movimientoFamilia({ id, cuenta: c, tipo: 'egreso', monto, reparto: [{ titular: 'honorarios', monto }], fecha, detalle: `${nombreDe(persona)} – ${concepto}`, uid });

// Lo que se carga en la cuenta de una persona: { renglon, movimiento }. `movimiento` es null si no hay nada para la caja
// (o si es un pedido: nace cuando el administrador lo aprueba). `fijo`: { fijoId, periodoFijo }, si viene de "Servicios para pagar".
export function armarCarga({ id, familiar, persona, tipo, concepto, grupo, monto, moneda: mon, cuenta: c, cuentas = [], fecha, usuario, fechaArranque, hoy, fijo }) {
  if (!familiar?.activo) throw new Error('Esa persona no tiene la cuenta activa');
  const texto = textoConcepto(concepto);
  const valor = montoValido(monto);
  const conPlata = ['dueno', 'pagamos', 'transferencia'].includes(tipo);
  if (esDueno(familiar) !== (tipo === 'dueno') || !(conPlata || ['suBancoNuestro', 'suyo', 'informativo'].includes(tipo))) throw new Error('Elegí qué fue');
  if (conPlata || tipo === 'suBancoNuestro') validarFecha(fecha, fechaArranque, hoy, 'del pago');
  else if (!fecha) throw new Error('Escribí la fecha como dd/mm/aaaa');
  else if (fecha > hoy) throw new Error('La fecha no puede ser posterior a hoy');
  if (conPlata && !c) throw new Error('Elegí la cuenta');
  if (conPlata && tipo !== 'dueno' && !cuentasParaCorriente([c], usuario).length) throw new Error('Elegí una cuenta activa. Las que son solo del administrador las usa únicamente él');
  const monedaFinal = conPlata ? moneda(c) : mon === 'USD' ? 'USD' : 'ARS';
  const pedido = tipo === 'dueno' && !!c.soloAdmin && !esAdmin(usuario);
  // en una cuenta corriente nunca es reservado: el saldo tiene que ser el mismo para todos
  const renglon = {
    personaId: familiar.id, tipo, fecha, concepto: texto, monto: valor, moneda: monedaFinal, reservado: tipo === 'dueno' && !!c.soloAdmin && !pedido,
    ...(grupo ? { grupo } : {}), ...(conPlata ? { cuentaId: c.id } : {}), ...(tipo === 'dueno' ? { estado: pedido ? 'pendiente' : 'aprobado' } : {}),
    ...(fijo?.fijoId ? { fijoId: fijo.fijoId, periodoFijo: fijo.periodoFijo } : {}),
  };
  const uid = usuario.uid;
  const detalle = `${nombreDe(persona)} – ${texto}`;
  let movimiento = null;
  if (tipo === 'dueno' && !pedido) movimiento = movimientoDueno({ id, cuenta: c, monto: valor, fecha, concepto: texto, persona, uid });
  else if (tipo === 'pagamos' || tipo === 'transferencia') {
    movimiento = movimientoFamilia({ id, cuenta: c, tipo: tipo === 'pagamos' ? 'egreso' : 'ingreso', monto: valor, reparto: [{ titular: titularCC(familiar.id), monto: valor }], fecha, detalle, uid });
  } else if (tipo === 'suBancoNuestro') {
    movimiento = desdeSuCuenta(movimientoFamilia({ id, cuenta: cuentaSinPlata(cuentas, monedaFinal), tipo: 'egreso', monto: valor, reparto: [{ titular: 'honorarios', monto: valor }], fecha, detalle, uid }), familiar.id);
  }
  return { renglon, movimiento };
}

// Un gasto de una propiedad pagado desde el banco de la persona. `armado`: { gasto, movimiento } de armarGasto. El gasto entra
// igual en la liquidación del propietario; el renglón lleva el id del movimiento.
export function gastoDesdeSuBanco({ armado: { gasto, movimiento }, gastoId, familiar, grupo }) {
  if (!familiar?.activo || esDueno(familiar)) throw new Error('Esa persona no tiene la cuenta corriente activa');
  return {
    gasto: { ...gasto, pagadoPor: familiar.id },
    movimiento: desdeSuCuenta(movimiento, familiar.id),
    renglon: { personaId: familiar.id, tipo: 'suBancoNuestro', fecha: gasto.fecha, concepto: movimiento.origen.detalle + (gasto.detalle ? ` – ${gasto.detalle}` : ''), monto: gasto.monto, moneda: gasto.moneda, reservado: false, gastoId, ...(grupo ? { grupo } : {}) },
  };
}

// ---------- pedidos de pago (dueños) ----------
export const pedidosPendientes = (pedidos) => (pedidos || []).filter((r) => r.estado === 'pendiente' && !r.anulado).sort((a, b) => a.fecha.localeCompare(b.fecha));
export function totalPendiente(pedidos) {
  const t = { ARS: 0, USD: 0 };
  pedidosPendientes(pedidos).forEach((r) => { t[moneda(r)] += centavos(r.monto); });
  return enMonedas(t);
}
export const ESTADOS_PEDIDO = { pendiente: 'Pendiente de aprobar', aprobado: 'Aprobado', rechazado: 'Rechazado', cancelado: 'Cancelado' };

// Aprobar: el movimiento nace con el id del renglón y la fecha del pago.
export function armarAprobacion({ renglon, cuenta: c, persona, fecha, usuario, fechaArranque, hoy }) {
  if (!esAdmin(usuario)) throw new Error('Los pedidos los aprueba solo el administrador');
  if (renglon.estado !== 'pendiente') throw new Error('Ese pedido ya no está pendiente');
  if (!c || c.id !== renglon.cuentaId || c.activa === false) throw new Error('La cuenta de este pedido ya no está activa: rechazalo y que lo carguen de nuevo');
  validarFecha(fecha, fechaArranque, hoy, 'del pago');
  return {
    cambios: { estado: 'aprobado', fecha, fechaPedido: renglon.fecha },
    movimiento: movimientoDueno({ id: renglon.id, cuenta: c, monto: renglon.monto, fecha, concepto: renglon.concepto, persona, uid: usuario.uid }),
  };
}
export const puedeCancelar = (r, usuario) => r.estado === 'pendiente' && r.creadoPor === usuario.uid;

// ---------- anular y convertir ----------
// Los mismos permisos de firestore.rules. Lo importado se deshace entero.
export const puedeAnularRenglon = (r, usuario, ahora) => !r.importado && !r.anulado && (!r.estado || r.estado === 'aprobado')
  && (esAdmin(usuario) || (!r.resuelto && puedeAnularLoCargado(usuario, r, ahora)));
// Por qué no puede, para mostrarlo donde iría el botón; null si puede, o si no hay nada para anular (anulado o un pedido sin aprobar).
export function motivoNoAnularRenglon(r, usuario, ahora) {
  if (r.anulado || (r.estado && r.estado !== 'aprobado') || puedeAnularRenglon(r, usuario, ahora)) return null;
  if (r.importado) return 'Vino de la planilla: el administrador deshace la importación entera.';
  return motivoNoAnular(usuario, r, null, ahora) || 'Lo aprobó el administrador: lo anula él.';
}
// "Solo informativo" ↔ deuda: solo lo que no movió la caja.
export function conversionDe(r, usuario) {
  if (!esAdmin(usuario) || r.anulado) return null;
  if (r.importado) return r.tipo === 'informativo' ? 'gasto' : r.tipo === 'gasto' ? 'informativo' : null;
  return r.tipo === 'informativo' ? 'deuda' : r.tipo === 'deuda' ? 'informativo' : null;
}

// ---------- alquileres de los que es inquilina ----------
// Los meses por cobrar de sus contratos: lo que debe y el mes actual. [{ contrato, cobro }], el más viejo primero.
export function alquileresPorCargar(personaId, { contratos, pagos, cargos }, hoy) {
  const suyos = contratos.filter((c) => [c.tenantId, c.tenantId2].includes(personaId));
  const meses = new Map();
  deudas(suyos, pagos, hoy, cargos).forEach(({ contrato, items }) => items.forEach((i) => meses.set(i.id, { contrato, periodo: i.periodo })));
  suyos.filter((c) => c.estado === 'Activo').forEach((c) => meses.set(idPago(c.id, hoy.slice(0, 7)), { contrato: c, periodo: hoy.slice(0, 7) }));
  return [...meses.values()].map(({ contrato, periodo }) => ({ contrato, cobro: cobrosDelMes([contrato], pagos.filter((p) => p.contractId === contrato.id), periodo, hoy, cargos)[0] }))
    .filter(({ cobro }) => cobro && cobro.estado !== 'Pagado' && !cobro.deudaCerrada && saldoCobro(cobro) > 0)
    .sort((a, b) => a.cobro.periodo.localeCompare(b.cobro.periodo));
}

// Lo que ese mes ya tenía como deuda en la planilla importada, o null: al cargarlo no se suma de nuevo.
export function importadoDelMes(personaId, { contractId, periodo, moneda: mon }, importaciones) {
  const filas = (importaciones || []).filter((i) => i.personaId === personaId).flatMap(filasImportadas)
    .filter((f) => cuenta(f) > 0 && f.contractId === contractId && f.periodo === periodo && moneda(f) === moneda({ moneda: mon }));
  return filas.length ? { monto: filas.reduce((s, f) => s + centavos(f.monto), 0) / 100 } : null;
}

export const armarRenglonAlquiler = ({ familiar, contrato, periodo, monto, moneda: mon, fecha, grupo, direccion }) => ({
  personaId: familiar.id, tipo: 'alquiler', fecha, concepto: `Alquiler ${periodoLabel(periodo).toLowerCase()} – ${direccion || 'sin dirección'}`, monto: centavos(monto) / 100, moneda: mon === 'USD' ? 'USD' : 'ARS',
  reservado: false, contractId: contrato.id, periodo, ...(grupo ? { grupo } : {}),
});

// Lo que se pagó por cada dueño en un mes (solo administrador): sin anulados ni pedidos sin aprobar.
export function gastadoEnElMes(personaId, renglones, periodo) {
  const t = { ARS: 0, USD: 0 };
  renglones.filter((r) => r.personaId === personaId && r.tipo === 'dueno' && r.estado === 'aprobado' && !r.anulado && r.fecha.startsWith(periodo)).forEach((r) => { t[moneda(r)] += centavos(r.monto); });
  return enMonedas(t);
}
