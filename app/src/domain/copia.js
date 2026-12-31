// Copia de seguridad: arma las hojas del Excel (para leer) y el archivo completo (para restaurar).
import { movimientosOrdenados, ordenarCuentas, saldoCuenta, textoTitular } from './caja.js';
import { fechaDePago } from './arreglos.js';
import { conCargos } from './cargos.js';
import { garantesDe } from './consultas.js';
import { ESTADOS_ENTRADA } from './entrada.js';
import { estadoBoleta, etiquetaPeriodoBoleta } from './boletas-finalizados.js';
import { QUIENES } from './calculadora.js';
import { ESTADOS_PEDIDO, nombreGrupo, renglonesDe, saldosDe, TIPOS_FAMILIAR, TIPOS_RENGLON } from './familia.js';
import { nombreServicio, numeroDeCuenta, PAGA_SERVICIO, serviciosDe } from './servicios.js';
import { CONCEPTOS, textoConcepto, totalConcepto, totalFirma } from './firma.js';
import { leerTicket } from './tickets.js';
import { COLUMNAS_TICKETS, filaTicket } from './tickets-lista.js';
import { aPagar, estadoLiquidacion, hayEnMoneda, pendiente, redondeoDe } from './liquidaciones.js';

const nombre = (p) => (p ? `${p.apellido || ''}, ${p.nombre || ''}` : '');
const fechaTexto = (iso) => (iso ? String(iso).split('-').reverse().join('/') : '');

// Fechas internas de Firestore (Timestamp) → texto ISO, para que el archivo sea legible y restaurable.
export function limpiar(v) {
  if (v == null) return v;
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(limpiar);
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpiar(x)]));
  return v;
}

const pesosODolares = (m) => (m === 'USD' ? 'Dólares' : 'Pesos');
const siNo = (v) => (v ? 'Sí' : 'No');

// Hojas de Caja y bancos: solo cuando ya hay cuentas cargadas.
function hojasCaja({ personas, cuentas = [], movimientos = [], config = [] }) {
  if (!cuentas.length) return [];
  const arranque = config.find((x) => x.id === 'caja')?.fechaArranque;
  const cuenta = (id) => cuentas.find((x) => x.id === id)?.nombre || '';
  const titular = (t) => textoTitular(t, personas, nombre, t);
  // la columna que une las dos mitades de una transferencia aparece cuando hay alguna
  const conTransferencias = movimientos.some((m) => m.transferenciaId);
  const columna = (valor) => (conTransferencias ? [valor] : []);
  // lo que se pagó con una cuenta corriente es de monto 0: su importe va aparte
  const conValor = movimientos.some((m) => m.valor);
  const importe = (valor) => (conValor ? [valor] : []);
  return [
    { sheet: 'Cuentas', data: [
      ['Nombre', 'Tipo', 'Moneda', 'Solo administrador', 'Activa', 'Saldo', 'Fecha de arranque'],
      ...ordenarCuentas(cuentas).map((c) => [c.nombre || '', c.tipo || '', pesosODolares(c.moneda), siNo(c.soloAdmin), siNo(c.activa), saldoCuenta(movimientos, c.id), fechaTexto(arranque)]),
    ] },
    { sheet: 'Movimientos', data: [
      ['Fecha', 'Cuenta', 'Moneda', 'Tipo', 'Monto', 'Origen', 'Detalle', 'Reparto', 'Anulado', ...columna('Transferencia (id)'), ...importe('Importe a cuenta corriente')],
      ...movimientosOrdenados(movimientos).map((m) => [fechaTexto(m.fecha), cuenta(m.cuentaId), pesosODolares(m.moneda), m.tipo === 'egreso' ? 'Egreso' : 'Ingreso', m.monto ?? null,
        m.origen?.tipo || '', m.origen?.detalle || '',(m.reparto || []).map((r) => `${titular(r.titular)}: ${r.monto}`).join(' | '), m.anulado ? `Anulado: ${m.anulado.motivo || ''}` : '', ...columna(m.transferenciaId || ''), ...importe(m.valor ?? null)]),
    ] },
  ];
}

// Gastos de propiedades: solo cuando ya hay alguno cargado.
function hojasGastos({ personas, propiedades, contratos, cuentas = [], serviciosPagados = [] }) {
  if (!serviciosPagados.length) return [];
  const buscar = (lista, id) => lista.find((x) => x.id === id);
  // la columna del mes aparece cuando hay algún gasto a cargo del inquilino
  const hayCargos = serviciosPagados.some((g) => g.periodoCargo);
  const columna = (valor) => (hayCargos ? [valor] : []);
  return [{ sheet: 'Gastos', data: [
    ['Fecha', 'Dirección', 'Propietario', 'Tipo', 'Detalle', 'Moneda', 'Monto', 'Cuenta', 'A cargo de', 'N° contrato', 'Observaciones', 'Anulado', ...columna('Mes del cargo')],
    ...serviciosPagados.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))).map((g) => [
      fechaTexto(g.fecha), buscar(propiedades, g.propertyId)?.direccion || '', g.ownerId ? nombre(buscar(personas, g.ownerId)) : 'Sin asignar', g.tipo || '', g.detalle || '',
      pesosODolares(g.moneda), g.monto ?? null, g.pagadoPor ? `Banco de ${nombre(buscar(personas, g.pagadoPor))}` : buscar(cuentas, g.cuentaId)?.nombre || '', g.aCargo || '', buscar(contratos, g.contractId)?.numero || '', g.obs || '',
      g.anulado ? `Anulado: ${g.anulado.motivo || ''}` : '', ...columna(g.periodoCargo || '')]),
  ] }];
}

// Arreglos: solo cuando ya hay alguno cargado.
function hojasArreglos({ personas, propiedades, contratos, cuentas = [], arreglos = [] }) {
  if (!arreglos.length) return [];
  const buscar = (lista, id) => lista.find((x) => x.id === id);
  return [{ sheet: 'Arreglos', data: [
    ['Fecha de aviso', 'Dirección', 'Propietario', 'Descripción', 'Especialista', 'Urgente', 'Etapa', 'Costo', 'Moneda', 'Paga', 'Mes del cargo', 'Fecha de arreglado', 'Fecha de pago', 'Cuenta', 'N° contrato', 'Historial', 'Observaciones', 'Anulado'],
    ...arreglos.slice().sort((a, b) => String(b.fechaAviso || '').localeCompare(String(a.fechaAviso || ''))).map((a) => [
      fechaTexto(a.fechaAviso), buscar(propiedades, a.propertyId)?.direccion || '', a.ownerId ? nombre(buscar(personas, a.ownerId)) : 'Sin asignar', a.descripcion || '', a.especialista || '', siNo(a.urgente),
      a.etapa || '', a.costo ?? null, pesosODolares(a.moneda), a.pagaQuien || '', a.periodoCargo || '', fechaTexto(a.fechaArreglado), fechaTexto(fechaDePago(a)), buscar(cuentas, a.cuentaId)?.nombre || '', buscar(contratos, a.contractId)?.numero || '',
      (a.historial || []).map((h) => `${fechaTexto(h.fecha)}: ${h.etapa}`).join(' | '), a.obs || '', a.anulado ? `Anulado: ${a.anulado.motivo || ''}` : '']),
  ] }];
}

// Liquidaciones: solo cuando ya hay alguna; una fila por moneda con algo.
function hojasLiquidaciones({ personas, liquidaciones = [] }) {
  if (!liquidaciones.length) return [];
  // la columna de adelantos aparece cuando alguna los tiene
  const conAdelantos = liquidaciones.some((l) => l.totales?.ARS?.adelantos || l.totales?.USD?.adelantos);
  const columna = (valor) => (conAdelantos ? [valor] : []);
  const conDepositos = liquidaciones.some((l) => l.totales?.ARS?.depositos || l.totales?.USD?.depositos);
  const deposito = (valor) => (conDepositos ? [valor] : []);
  const filas = liquidaciones.slice().sort((a, b) => (b.numero || 0) - (a.numero || 0)).flatMap((l) => ['ARS', 'USD'].filter((m) => hayEnMoneda(l, m)).map((m) => {
    const t = l.totales[m];
    const pagado = (l.pagos || []).filter((p) => (p.moneda || 'ARS') === m).reduce((s, p) => s + Math.round(p.monto * 100), 0) / 100;
    return [l.numero, fechaTexto(l.fecha), nombre(personas.find((x) => x.id === l.ownerId)), estadoLiquidacion(l, liquidaciones), pesosODolares(m),
      t.cobrado, ...columna(t.adelantos || 0), ...deposito(t.depositos || 0), t.honorarios, t.gastos, t.arreglos, t.saldoAnterior, t.neto, redondeoDe(l, m), aPagar(l, m), pagado, pendiente(l)[m], (l.movimientos || []).length, l.anulada ? `Anulada: ${l.anulada.motivo || ''}` : ''];
  }));
  return [{ sheet: 'Liquidaciones', data: [['N°', 'Fecha', 'Propietario', 'Estado', 'Moneda', 'Cobrado', ...columna('Adelantos'), ...deposito('Depósitos'), 'Honorarios', 'Gastos', 'Arreglos', 'Saldo anterior', 'Neto', 'Redondeo', 'A pagar', 'Pagado', 'Pendiente', 'Movimientos', 'Anulada'], ...filas] }];
}

// Lo cobrado al firmar: solo cuando ya hay alguno.
function hojasFirmas({ personas, propiedades, contratos, cuentas = [], cobrosFirma = [] }) {
  if (!cobrosFirma.length) return [];
  const buscar = (lista, id) => lista.find((x) => x.id === id);
  return [{ sheet: 'Cobros de firma', data: [
    ['Fecha', 'N° contrato', 'Dirección', 'Inquilino', 'Moneda', 'Mes del alquiler', ...CONCEPTOS.map((k) => textoConcepto(k)), 'Total', 'Cuentas', 'N° de operación', 'Anulado'],
    ...cobrosFirma.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))).map((f) => {
      const c = buscar(contratos, f.contractId);
      return [fechaTexto(f.fecha), c?.numero || '', buscar(propiedades, f.propertyId)?.direccion || '', nombre(buscar(personas, c?.tenantId)), pesosODolares(f.moneda), f.periodo || '',
        ...CONCEPTOS.map((k) => totalConcepto(f, k)), totalFirma(f), f.partes.map((p) => buscar(cuentas, p.cuentaId)?.nombre || '').join(' | '), f.partes.map((p) => p.operacion).filter(Boolean).join(' | '),
        f.anulado ? `Anulado: ${f.anulado.motivo || ''}` : ''];
    }),
  ] }];
}

// Entradas de alquileres nuevos: solo cuando ya hay alguna cargada.
function hojasEntradas({ entradas = [] }) {
  if (!entradas.length) return [];
  const nom = (s) => (s?.datos ? `${s.datos.apellido || ''}, ${s.datos.nombre || ''}`.replace(/^,\s*|,\s*$/g, '') : '');
  return [{ sheet: 'Entradas', data: [
    ['Estado', 'N° contrato', 'Dirección', 'Localidad', 'Propietario', 'Inquilinos', 'Garantes', 'Moneda', 'Alquiler', 'Inicio', 'Fin', 'Creada por', 'Enviada por', 'Confirmada por', 'Descartada (motivo)'],
    ...entradas.map((e) => [
      ESTADOS_ENTRADA[e.estado] || e.estado || '',
      e.condiciones?.numero || '',
      e.propiedad?.datos?.direccion || '',
      e.propiedad?.datos?.localidad || '',
      nom(e.propietario),
      (e.inquilinos || []).map(nom).filter(Boolean).join(' | '),
      (e.garantes || []).map(nom).filter(Boolean).join(' | '),
      pesosODolares(e.condiciones?.moneda),
      e.condiciones?.alquiler ?? null,
      fechaTexto(e.condiciones?.inicio),
      fechaTexto(e.condiciones?.fin),
      e.creadoNombre || e.creadoPor || '',
      e.enviadoNombre || e.enviadoPor || '',
      e.confirmadoNombre || e.confirmadoPor || '',
      e.descartada?.motivo || '',
    ]),
  ] }];
}

// Boletas impagas de contratos finalizados (constancia): solo cuando ya hay alguna cargada.
function hojasBoletasFinalizados({ personas, propiedades, contratos, boletasFinalizados = [] }) {
  if (!boletasFinalizados.length) return [];
  const buscar = (lista, id) => lista.find((x) => x.id === id);
  const ESTADOS = { pendiente: 'Pendiente', pagada: 'Pagada', anulada: 'Anulada' };
  return [{ sheet: 'Boletas finalizados', data: [
    ['N° contrato', 'Dirección', 'Inquilino', 'Concepto', 'Detalle', 'Período', 'Moneda', 'Importe', 'Estado', 'Fecha de pago', 'Nota de pago', 'Anulada (motivo)'],
    ...boletasFinalizados.slice().sort((a, b) => String(b.periodoDesde || '').localeCompare(String(a.periodoDesde || ''))).map((b) => {
      const c = buscar(contratos, b.contractId) || {};
      const pr = buscar(propiedades, c.propertyId) || {};
      return [
        c.numero || '', pr.direccion || '', nombre(buscar(personas, c.tenantId)), b.concepto || '', b.detalle || '',
        etiquetaPeriodoBoleta(b), pesosODolares(b.moneda), b.monto ?? null, ESTADOS[estadoBoleta(b)] || '',
        fechaTexto(b.pagada?.fecha), b.pagada?.nota || '', b.anulada ? `Anulada: ${b.anulada.motivo || ''}` : '',
      ];
    }),
  ] }];
}

// Las entregas de llaves y las boletas de la calculadora: solo si se cargó alguna.
function hojasCierre({ personas, propiedades, contratos, boletasServicios = [] }) {
  const direccion = (id) => propiedades.find((p) => p.id === id)?.direccion || '';
  const contrato = (id) => contratos.find((c) => c.id === id);
  const conEntrega = contratos.filter((c) => c.entrega);
  const hojas = [];
  if (conEntrega.length) {
    hojas.push({ sheet: 'Entregas de llaves', data: [['N° contrato', 'Dirección', 'Inquilino', 'Entrega de llaves', 'Lecturas', 'Servicios en seguimiento', 'Cerrados a mano'],
      ...conEntrega.map((c) => [c.numero || '', direccion(c.propertyId), nombre(personas.find((p) => p.id === c.tenantId)), fechaTexto(c.entrega.fecha),
        Object.entries(c.entrega.lecturas || {}).map(([k, v]) => `${k}: ${v}`).join(' | '), (c.entrega.servicios || []).map(nombreServicio).join(' | '),
        Object.entries(c.entrega.cerrados || {}).map(([k, v]) => `${k}: ${v.motivo || ''}`).join(' | ')])] });
  }
  if (boletasServicios.length) {
    hojas.push({ sheet: 'Boletas de servicios', data: [['Dirección', 'Servicio', 'Desde', 'Hasta', 'Parte', 'Vencimiento', 'Total', 'Deuda anterior', 'Incluida en el total', 'Quién la paga', 'N° contrato', 'Anulada'],
      ...boletasServicios.map((b) => [direccion(b.propertyId), nombreServicio(b), fechaTexto(b.desde), fechaTexto(b.hasta), b.partes === 2 ? `${b.parte} de 2` : '', fechaTexto(b.vencimiento), b.total ?? null, b.deudaAnterior || 0, siNo(b.incluida),
        QUIENES[b.quien] || '', contrato(b.quien === 'nuevo' ? b.contratoNuevoId : b.contractId)?.numero || '', siNo(b.anulado)])] });
  }
  return hojas;
}

function hojasServicios({ propiedades, serviciosNoVino = [] }) {
  const con = propiedades.filter((p) => serviciosDe(p).length);
  const PAGA = Object.fromEntries(PAGA_SERVICIO);
  const hojas = [];
  if (con.length) {
    hojas.push({ sheet: 'Servicios', data: [['Dirección', 'Servicio', 'Lo tiene', 'Quién lo paga', 'Día de aviso', 'Avisa desde', 'N° de cuenta'],
      ...con.flatMap((p) => serviciosDe(p).map((s) => [p.direccion || '', nombreServicio(s), siNo(s.tiene), PAGA[s.paga] || '', s.dia ?? null, fechaTexto(s.desde), numeroDeCuenta(p, s)]))] });
  }
  if (serviciosNoVino.length) {
    hojas.push({ sheet: 'Servicios que no vinieron', data: [['Mes', 'Dirección', 'Servicio', 'Deshecho'],
      ...serviciosNoVino.map((x) => [x.periodo, propiedades.find((p) => p.id === x.propertyId)?.direccion || '', x.nombre || '', siNo(x.anulado)])] });
  }
  return hojas;
}

// Cuentas de la familia: quién tiene, su saldo y todos sus renglones, los cargados y los importados.
function hojasFamilia({ personas, cuentas = [], contratos, familiares = [], familiaRenglones = [], familiaImportaciones = [] }) {
  if (!familiares.length) return [];
  const TIPO = Object.fromEntries(TIPOS_FAMILIAR);
  const de = familiares.map((f) => ({ f, quien: nombre(personas.find((p) => p.id === f.id)) || f.id, lista: renglonesDe(f.id, familiaRenglones, familiaImportaciones) }));
  const estado = (r) => (r.anulado ? `Anulado: ${r.anulado.motivo || ''}` : r.yaImportado ? 'No suma: ya estaba en la planilla' : r.estado ? ESTADOS_PEDIDO[r.estado] : '');
  return [
    { sheet: 'Cuentas de la familia', data: [['Persona', 'Tipo', 'Activa', 'Nos debe en pesos (en menos: a favor)', 'Nos debe en dólares (en menos: a favor)', 'Grupos', 'Gastos fijos'],
      ...de.map(({ f, quien, lista }) => { const s = saldosDe(lista); const cc = f.tipo === 'corriente'; return [quien, TIPO[f.tipo] || '', siNo(f.activo), cc ? s.ARS : null, cc ? s.USD : null, (f.grupos || []).map((g) => g.nombre).join(' | '), (f.fijos || []).filter((x) => x.activo).map((x) => `${x.concepto} (día ${x.dia})`).join(' | ')]; })] },
    { sheet: 'Renglones de la familia', data: [['Persona', 'Fecha', 'Mes', 'Grupo', 'Concepto', 'Tipo', 'Moneda', 'Monto', 'Cuenta', 'N° contrato', 'Mes del alquiler', 'Importado', 'Estado'],
      ...de.flatMap(({ f, quien, lista }) => lista.map((r) => [quien, fechaTexto(r.fecha), r.mes, nombreGrupo(f, r.grupo), r.concepto, TIPOS_RENGLON[r.tipo]?.texto || r.tipo, pesosODolares(r.moneda), r.monto, cuentas.find((c) => c.id === r.cuentaId)?.nombre || '',
        contratos.find((c) => c.id === r.contractId)?.numero || '', r.periodo || '', siNo(r.importado), estado(r)]))] },
  ];
}

// Tickets de los últimos 12 meses: solo cuando ya hay alguno.
const hojasTickets = ({ tickets = [] }) => (tickets.length ? [{ sheet: 'Tickets', data: [COLUMNAS_TICKETS, ...tickets.map((t) => filaTicket(leerTicket(t)))] }] : []);

export function hojasCopia(datos) {
  const { personas, propiedades, contratos, pagos, serviciosPagados, arreglos } = datos;
  const P = (id) => personas.find((x) => x.id === id);
  const PR = (id) => propiedades.find((x) => x.id === id) || {};
  const C = (id) => contratos.find((x) => x.id === id) || {};
  const porNumero = (a, b) => String(a.numero || '').localeCompare(String(b.numero || ''), undefined, { numeric: true });
  // la columna del N° de operación aparece cuando algún cobro lo tiene
  const operaciones = (p) => (p.cobros || []).map((x) => x.operacion).filter(Boolean).join(' | ');
  const hayOperaciones = pagos.some(operaciones);
  const columna = (valor) => (hayOperaciones ? [valor] : []);
  const tipo = (c) => (c.tipoAumento === 'Fijo' ? `${c.pctFijo ?? ''}% fijo` : c.tipoAumento === 'SinAumento' ? 'Sin aumento' : c.tipoAumento || '');
  const hon = (h, m) => (!h ? '' : h.tipo === 'fijo' ? `${m === 'USD' ? 'US$' : '$'} ${h.valor} fijo` : `${h.valor}%`);
  return [
    { sheet: 'Contratos', data: [
      ['N°', 'Estado', 'Dirección', 'Localidad', 'Inquilino', 'Inquilino 2', 'Garante', 'Propietario', 'Inicio', 'Fin', 'Moneda', 'Alquiler actual', 'Depósito', 'Tipo de aumento', 'Cada (meses)', 'Próximo aumento', 'Expensas', 'Honorarios', 'Vence el día', 'Observaciones'],
      ...contratos.slice().sort(porNumero).map((c) => [c.numero || '', c.estado || '', PR(c.propertyId).direccion || '', PR(c.propertyId).localidad || '', nombre(P(c.tenantId)), nombre(P(c.tenantId2)), garantesDe(c).map((id) => nombre(P(id))).filter(Boolean).join(' | '), nombre(P(c.ownerId)),
        fechaTexto(c.inicio), fechaTexto(c.fin), c.moneda === 'USD' ? 'Dólares' : 'Pesos', c.alquilerActual ?? null, c.deposito ?? null, tipo(c), c.frecuencia ?? null, fechaTexto(c.proxAct),
        c.expensas && c.expensas.aplica ? c.expensas.monto || 0 : null, hon(c.honorarios, c.moneda), c.diaVencimiento ?? null, c.obs || '']),
    ] },
    { sheet: 'Cobros', data: [
      ['N° contrato', 'Dirección', 'Inquilino', 'Período', 'Estado', 'Moneda', 'Alquiler', 'Expensas', 'Servicios', 'Pagado', 'Fecha de pago', 'Medio', 'Detalle de pagos', ...columna('N° de operación')],
      ...pagos.map((x) => conCargos(x, { gastos: serviciosPagados, arreglos })).sort((a, b) => String(b.periodo).localeCompare(String(a.periodo)) || porNumero(C(a.contractId), C(b.contractId))).map((p) => {
        const c = C(p.contractId);
        return [c.numero || '', PR(c.propertyId).direccion || '', nombre(P(c.tenantId)), p.periodo || '', p.estado || '', (p.moneda || c.moneda) === 'USD' ? 'Dólares' : 'Pesos',
          p.importe ?? null, p.expensas || null, p.servicios || null, p.pagado ?? null, fechaTexto(p.fechaPago), p.medio || '',
          (p.cobros || []).map((x) => `${fechaTexto(x.fecha)}: ${x.monto} (${x.medio || ''})`).join(' | '), ...columna(operaciones(p))];
      }),
    ] },
    { sheet: 'Propiedades', data: [
      ['Dirección', 'Localidad', 'Tipo', 'Estado', 'Propietario', 'Ambientes', 'Dormitorios', 'Baños', 'm²', 'Gas', 'Luz', 'Agua', 'Partida municipal', 'Observaciones'],
      ...propiedades.slice().sort((a, b) => String(a.direccion || '').localeCompare(String(b.direccion || ''))).map((x) => [x.direccion || '', x.localidad || '', x.tipo || '', x.estado || '', nombre(P(x.ownerId)),
        x.ambientes ?? null, x.dormitorios ?? null, x.banos ?? null, x.m2 || null, x.nroGas || '', x.nroLuz || '', x.nroAgua || '', x.nroMunicipal || '', x.obs || '']),
    ] },
    { sheet: 'Personas', data: [
      ['Apellido', 'Nombre', 'DNI', 'CUIT', 'Teléfono', 'Email', 'Domicilio', 'Roles'],
      ...personas.slice().sort((a, b) => nombre(a).localeCompare(nombre(b))).map((x) => [x.apellido || '', x.nombre || '', x.dni || '', x.cuit || '', x.telefono || '', x.email || '', x.domicilio || '', (x.roles || []).join(', ')]),
    ] },
    ...hojasCaja(datos),
    ...hojasGastos(datos),
    ...hojasArreglos(datos),
    ...hojasLiquidaciones(datos),
    ...hojasFirmas(datos),
    ...hojasEntradas(datos),
    ...hojasBoletasFinalizados(datos),
    ...hojasServicios(datos),
    ...hojasCierre(datos),
    ...hojasFamilia(datos),
    ...hojasTickets(datos),
  ];
}

// Archivo completo, tal cual está en la base (con los ids), para poder restaurar.
export const copiaCompleta = (datos, hechaEl) => JSON.stringify({ app: 'caruso-propiedades', version: 1, hechaEl, ...limpiar(datos) });

// ¿Hace cuántos días se hizo la última copia? null = nunca.
export function diasSinCopia(ultimaIso, hoyIso) {
  if (!ultimaIso) return null;
  return Math.round((new Date(hoyIso + 'T00:00:00Z') - new Date(ultimaIso.slice(0, 10) + 'T00:00:00Z')) / 86400000);
}
