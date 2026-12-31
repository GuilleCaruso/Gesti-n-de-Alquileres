// Tickets: qué hizo cada uno, escrito para que se entienda aunque después lo de adentro se borre.
// Un ticket se arma con lo que se está escribiendo en el lote y lo que ya está en memoria: no lee nada.
// Lo agrega services/tickets.js, en el mismo lote que el cambio.
import { nombreCompleto } from './consultas.js';
import { esDueno, familiarDe } from './familia.js';
import { exacto } from './formato.js';
import { esAdmin } from './permisos.js';
import { camposCambiados } from './tickets-campos.js';

// ---------- la lista única: tipos de trabajo y acciones ----------
export const TRABAJOS = [
  ['cobros', 'Cobros'], ['recibos', 'Recibos y WhatsApp'], ['gastos', 'Gastos'], ['arreglos', 'Arreglos'], ['caja', 'Caja y bancos'], ['liquidaciones', 'Liquidaciones'],
  ['familia', 'Cuentas de la familia'], ['aumentos', 'Aumentos'], ['contratos', 'Contratos'], ['personas', 'Personas'], ['propiedades', 'Propiedades'],
  ['servicios', 'Boletas y servicios'], ['entradas', 'Entradas'], ['carmencita', 'Tareas de Carmencita'], ['importaciones', 'Importaciones'],
  ['usuarios', 'Usuarios'], ['configuracion', 'Configuración'],
];
export const nombreTrabajo = (k) => TRABAJOS.find(([t]) => t === k)?.[1] || k;
// Los tickets de estos trabajos son siempre solo del administrador (la base también lo exige).
export const TRABAJOS_DEL_ADMIN = ['usuarios', 'configuracion'];

// clave: [trabajo, qué hizo, opciones]. `edita`: sin nada cambiado no hay ticket. `deshace`: resta en vez de sumar.
// `tema`: lo que cambia de estado sobre un documento que ya existía (un aumento, una finalización) se encuentra al
// deshacerlo por documento + tema; lo que nace con el ticket (un gasto, un movimiento), por el documento solo.
export const ACCIONES = {
  cobro: ['cobros', 'Cobró alquiler'],
  'cobro-cc': ['cobros', 'Cargó un alquiler a una cuenta corriente'],
  'cobro-deshacer': ['cobros', 'Deshizo un cobro', { deshace: true }],
  'cobro-restaurar': ['cobros', 'Restauró un cobro'],
  'cobro-importe': ['cobros', 'Corrigió el importe de un mes', { edita: true, tema: 'importe' }],
  'cobro-importe-deshacer': ['cobros', 'Volvió el importe de antes de un mes', { edita: true, deshace: true, tema: 'importe' }],
  firma: ['cobros', 'Cobró la firma'],
  'firma-anular': ['cobros', 'Anuló el cobro de la firma', { deshace: true }],

  'recibo-imprimir': ['recibos', 'Imprimió un recibo'],
  'recibos-del-mes': ['recibos', 'Imprimió los recibos del mes'],
  'recibo-enviar': ['recibos', 'Abrió el WhatsApp para enviar un recibo'],
  'recibo-compartir': ['recibos', 'Compartió un recibo'],
  'recibo-copiar': ['recibos', 'Copió un recibo'],
  'recibo-descargar': ['recibos', 'Descargó un recibo'],
  'whatsapp-reclamo': ['recibos', 'Abrió el WhatsApp para reclamar'],
  'whatsapp-aumento': ['recibos', 'Abrió el WhatsApp para avisar un aumento'],
  'whatsapp-boleta': ['recibos', 'Abrió el WhatsApp para avisar una boleta'],

  gasto: ['gastos', 'Cargó un gasto'],
  'gasto-complejo': ['gastos', 'Pagó un gasto de complejo'],
  'gasto-anular': ['gastos', 'Anuló un gasto', { deshace: true }],

  'arreglo-nuevo': ['arreglos', 'Cargó un arreglo'],
  'arreglo-editar': ['arreglos', 'Editó un arreglo', { edita: true }],
  'arreglo-etapa': ['arreglos', 'Cambió la etapa de un arreglo', { edita: true }],
  'arreglo-borrar': ['arreglos', 'Borró un arreglo', { tema: 'borrar' }],
  'arreglo-recuperar': ['arreglos', 'Recuperó un arreglo borrado', { deshace: true, tema: 'borrar' }],
  'arreglo-anular': ['arreglos', 'Anuló un arreglo', { deshace: true }],
  'arreglo-pagar': ['arreglos', 'Pagó un arreglo'],
  'arreglo-pago-anular': ['arreglos', 'Anuló el pago de un arreglo', { deshace: true }],

  transferencia: ['caja', 'Transfirió entre cuentas'],
  'transferencia-anular': ['caja', 'Anuló una transferencia', { deshace: true }],
  retiro: ['caja', 'Retiró honorarios', { soloAdmin: true }],
  'retiro-anular': ['caja', 'Anuló un retiro de honorarios', { deshace: true, soloAdmin: true }],
  saldo: ['caja', 'Cargó un saldo inicial'],
  'saldo-anular': ['caja', 'Anuló un saldo inicial', { deshace: true }],

  liquidacion: ['liquidaciones', 'Emitió una liquidación'],
  'liquidacion-anular': ['liquidaciones', 'Anuló una liquidación', { deshace: true }],
  'liquidacion-pagar': ['liquidaciones', 'Pagó una liquidación'],
  'liquidacion-pago-deshacer': ['liquidaciones', 'Deshizo el pago de una liquidación', { deshace: true }],

  'familia-alta': ['familia', 'Agregó a una persona en Cuentas de la familia'],
  'familia-editar': ['familia', 'Cambió una cuenta de la familia', { edita: true }],
  'familia-cargar': ['familia', 'Cargó un movimiento en una cuenta de la familia'],
  'familia-anular': ['familia', 'Anuló un movimiento de una cuenta de la familia', { deshace: true }],
  'familia-convertir': ['familia', 'Cambió si un renglón suma a lo que nos debe'],
  'familia-pedir': ['familia', 'Pidió un pago para aprobar'],
  'familia-aprobar': ['familia', 'Aprobó un pago'],
  'familia-rechazar': ['familia', 'Rechazó un pedido de pago', { deshace: true }],
  'familia-cancelar': ['familia', 'Canceló un pedido de pago', { deshace: true }],

  aumento: ['aumentos', 'Aplicó un aumento', { tema: 'aumento' }],
  'aumento-deshacer': ['aumentos', 'Deshizo un aumento', { deshace: true, tema: 'aumento' }],
  'aumento-restaurar': ['aumentos', 'Restauró un aumento', { tema: 'aumento' }],
  indices: ['aumentos', 'Cargó los índices', { edita: true }],
  'aumento-avisado': ['aumentos', 'Marcó un aumento como avisado', { tema: 'aviso' }],
  'aumento-avisado-whatsapp': ['aumentos', 'Abrió el WhatsApp para avisar un aumento y lo marcó como avisado', { tema: 'aviso' }],
  'aumento-desmarcar': ['aumentos', 'Desmarcó un aumento avisado', { deshace: true, tema: 'aviso' }],

  'contrato-nuevo': ['contratos', 'Cargó un contrato'],
  'contrato-editar': ['contratos', 'Editó un contrato', { edita: true }],
  'contrato-renovar': ['contratos', 'Renovó un contrato', { tema: 'renovar' }],
  'renovacion-deshacer': ['contratos', 'Deshizo una renovación', { deshace: true, tema: 'renovar' }],
  'renovacion-restaurar': ['contratos', 'Restauró una renovación', { tema: 'renovar' }],
  'contrato-borrar': ['contratos', 'Borró un contrato', { tema: 'borrar' }],
  'contrato-recuperar': ['contratos', 'Recuperó un contrato borrado', { deshace: true, tema: 'borrar' }],
  'contrato-finalizar': ['contratos', 'Finalizó un contrato', { tema: 'finalizar' }],
  'contrato-finalizar-deshacer': ['contratos', 'Deshizo la finalización de un contrato', { deshace: true, tema: 'finalizar' }],
  'contrato-reactivar': ['contratos', 'Reactivó un contrato', { tema: 'reactivar' }],
  'contrato-reactivar-deshacer': ['contratos', 'Deshizo la reactivación de un contrato', { deshace: true, tema: 'reactivar' }],
  entrega: ['contratos', 'Cargó la entrega de llaves', { tema: 'entrega' }],
  'entrega-deshacer': ['contratos', 'Volvió atrás la entrega de llaves', { deshace: true, tema: 'entrega' }],
  'seguimiento-cerrar': ['contratos', 'Cerró el seguimiento de un servicio', { tema: 'seguimiento' }],
  'seguimiento-reabrir': ['contratos', 'Reabrió el seguimiento de un servicio', { deshace: true, tema: 'seguimiento' }],
  'deuda-corregir': ['contratos', 'Corrigió la deuda de un contrato finalizado', { tema: 'deuda' }],
  'deuda-corregir-deshacer': ['contratos', 'Deshizo la corrección de una deuda', { deshace: true, tema: 'deuda' }],

  'persona-nueva': ['personas', 'Cargó una persona'],
  'persona-editar': ['personas', 'Editó una persona', { edita: true }],
  'persona-borrar': ['personas', 'Borró una persona', { tema: 'borrar' }],
  'persona-recuperar': ['personas', 'Recuperó una persona borrada', { deshace: true, tema: 'borrar' }],

  'propiedad-nueva': ['propiedades', 'Cargó una propiedad'],
  'propiedad-editar': ['propiedades', 'Editó una propiedad', { edita: true }],
  'propiedad-borrar': ['propiedades', 'Borró una propiedad', { tema: 'borrar' }],
  'propiedad-recuperar': ['propiedades', 'Recuperó una propiedad borrada', { deshace: true, tema: 'borrar' }],

  'servicios-configurar': ['servicios', 'Cambió los servicios de una propiedad', { edita: true }],
  'no-vino': ['servicios', 'Anotó que un servicio no vino'],
  'no-vino-anular': ['servicios', 'Sacó la marca de que un servicio no vino', { deshace: true }],
  boleta: ['servicios', 'Cargó una boleta de servicio'],
  'boleta-anular': ['servicios', 'Anuló una boleta de servicio', { deshace: true }],
  deuda: ['servicios', 'Cargó una deuda de un contrato finalizado'],
  'deuda-pagar': ['servicios', 'Marcó como pagada una deuda de un contrato finalizado', { tema: 'pagar' }],
  'deuda-pagar-deshacer': ['servicios', 'Deshizo el pago de una deuda de un contrato finalizado', { deshace: true, tema: 'pagar' }],
  'deuda-anular': ['servicios', 'Anuló una deuda de un contrato finalizado', { deshace: true }],

  'entrada-nueva': ['entradas', 'Empezó una entrada'],
  'entrada-editar': ['entradas', 'Guardó cambios en una entrada', { edita: true }],
  'entrada-enviar': ['entradas', 'Envió una entrada para confirmar'],
  'entrada-devolver': ['entradas', 'Devolvió una entrada para corregir'],
  'entrada-descartar': ['entradas', 'Descartó una entrada'],
  'entrada-confirmar': ['entradas', 'Confirmó una entrada: creó el contrato'],

  'tarea-responder': ['carmencita', 'Respondió una tarea', { tema: 'respuesta' }],
  'tarea-deshacer': ['carmencita', 'Deshizo la respuesta de una tarea', { deshace: true, tema: 'respuesta' }],
  'tarea-reprogramar': ['carmencita', 'Reprogramó una tarea'],
  'tarea-tomar': ['carmencita', 'Tomó una tarea'],
  'tarea-derivar': ['carmencita', 'Derivó una tarea'],
  'tarea-ayuda': ['carmencita', 'Avisó que una tarea le cuesta'],
  'caso-nuevo': ['carmencita', 'Empezó un caso'],
  'caso-cancelar': ['carmencita', 'Canceló un caso', { deshace: true }],
  'ventas-nota': ['carmencita', 'Agregó una nota en Ventas'],
  'ventas-reactivar': ['carmencita', 'Reactivó una ficha de Ventas'],

  importar: ['importaciones', 'Importó contratos'],
  'importar-actualizar': ['importaciones', 'Actualizó contratos desde una planilla', { tema: 'planilla' }],
  'importar-actualizar-deshacer': ['importaciones', 'Deshizo la actualización desde una planilla', { deshace: true, tema: 'planilla' }],
  'importar-familia': ['importaciones', 'Importó la planilla de una cuenta corriente'],
  'importar-familia-deshacer': ['importaciones', 'Deshizo la importación de una cuenta corriente', { deshace: true }],

  'usuario-nuevo': ['usuarios', 'Dio acceso a un usuario'],
  'usuario-editar': ['usuarios', 'Cambió un usuario', { edita: true }],

  'cuenta-nueva': ['configuracion', 'Cargó una cuenta de caja'],
  'cuenta-editar': ['configuracion', 'Editó una cuenta de caja', { edita: true }],
  arranque: ['configuracion', 'Cambió la fecha de arranque de la caja', { edita: true }],
  'arranque-carmencita': ['configuracion', 'Cambió la fecha de arranque de Carmencita', { edita: true }],
  grupos: ['configuracion', 'Cambió los grupos'],
  flujos: ['configuracion', 'Cargó los flujos de Carmencita'],
  flujo: ['configuracion', 'Guardó un flujo de Carmencita'],
};

// Lo que no entra en un lote va en tandas, cada una con su ticket.
export const parteDe = (i, tandas) => (tandas.length > 1 ? { parte: `parte ${i + 1} de ${tandas.length}` } : {});

export const MOTIVOS = ['Importe mal', 'Persona o contrato equivocado', 'Cuenta o medio equivocado', 'Fecha o mes equivocado', 'Cargado dos veces', 'Otro'];

// ---------- el código ----------
// Sin 0, 1, I, L, O ni U: no se confunden al leerlo en voz alta. Al azar y no correlativo: un contador trabaría a dos
// personas guardando a la vez. Si ya existe, services/tickets.js prueba con otro.
const LETRAS = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODIGO = /^T-[2-9A-HJKMNP-TV-Z]{6}$/;
export function nuevoCodigo(azar = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  let codigo = '';
  // 240 = 8 × 30: descartando lo de arriba, todas las letras salen con la misma frecuencia
  while (codigo.length < 6) codigo += [...azar(12)].filter((b) => b < 240).map((b) => LETRAS[b % LETRAS.length]).join('');
  return `T-${codigo.slice(0, 6)}`;
}
// Lo que alguien escribe en el buscador: "7k4m2q", "t-7k4m2q" → el código, o null.
export function leerCodigo(texto) {
  const limpio = String(texto || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const codigo = `T-${limpio.length === 7 && limpio[0] === 'T' ? limpio.slice(1) : limpio}`;
  return CODIGO.test(codigo) ? codigo : null;
}

// ---------- topes (los mismos que en firestore.rules) ----------
export const TOPES = { datos: 20000, ids: 500, docs: 1000, nombre: 120 };
const unicos = (lista, tope) => [...new Set(lista.filter((x) => typeof x === 'string' && x))].slice(0, tope);
const centavos = (n) => Math.round((Number(n) || 0) * 100);
// por letras enteras: cortar por la mitad un emoji daría un texto que la base no acepta
const corto = (s, n = 300) => { const t = [...String(s ?? '').trim()]; return t.length > n ? `${t.slice(0, n - 1).join('')}…` : t.join(''); };
const pesa = (x) => new TextEncoder().encode(JSON.stringify(x)).length;

const DE_CUAL = { contratos: (c) => `Contrato N° ${c.numero || '—'}`, pagos: () => 'Mes', propiedades: (x) => x.direccion || 'Propiedad', personas: (x) => nombreCompleto(x) || 'Persona' };

// ---------- lo que ya está en memoria ----------
const DONDE = {
  personas: ['personas'], propiedades: ['propiedades'], contratos: ['contratos'], pagos: ['pagos'], cuentas: ['cuentas'], movimientos: ['movimientos', 'adelantos'],
  serviciosPagados: ['gastos', 'gastosServicios'], arreglos: ['arreglos', 'arreglosAbiertos'], liquidaciones: ['liquidaciones'], entradas: ['entradas'],
  boletasFinalizados: ['boletasFinalizados'], boletasServicios: ['boletasServicios'], serviciosNoVino: ['serviciosNoVino'], cobrosFirma: ['cobrosFirma'], familiares: ['familiares'],
  familiaRenglones: ['familiaRenglones', 'pedidosFamilia'], familiaImportaciones: ['familiaImportaciones'], avisosAumento: ['avisosAumento'],
  caruTareas: ['caruTareas'], caruLeads: ['caruLeads'],
};
const CONFIG = { indices: (e) => e.indices, caja: (e) => e.caja, caru: (e) => e.caruConfig, grupos: (e) => ({ grupos: e.grupos }) };
// 'caruCasos/ID/eventos/ID' es de `eventos`
const partesDe = (ruta) => ruta.split('/').slice(-2);
export function enMemoria(ruta, estado) {
  const [coleccion, id] = partesDe(ruta);
  if (coleccion === 'config') return CONFIG[id] ? CONFIG[id](estado) || {} : null;
  const cargos = { serviciosPagados: estado.cargos?.gastos, arreglos: estado.cargos?.arreglos }[coleccion] || [];
  for (const lista of [...(DONDE[coleccion] || []).map((k) => estado[k]), cargos]) {
    const x = Array.isArray(lista) && lista.find((y) => y.id === id);
    if (x) return x;
  }
  return null;
}

// ---------- la plata ----------
// Un renglón por cuenta y sentido. Los movimientos de monto 0 (adelantos, ajustes, compensaciones) no mueven plata; los que
// salen o entran en la cuenta corriente de alguien (`valor`) se anotan, pero no son de la caja.
function platas(movimientos, estado) {
  const filas = new Map();
  movimientos.forEach((m) => {
    const monto = centavos(m.monto) || centavos(m.valor);
    if (!monto) return;
    const sinCaja = !centavos(m.monto);
    const sentido = m.tipo === 'egreso' ? 'salio' : 'entro';
    const clave = `${m.cuentaId}|${sentido}|${sinCaja}`;
    const c = (estado.cuentas || []).find((x) => x.id === m.cuentaId);
    const fila = filas.get(clave) || { cuentaId: m.cuentaId, cuenta: sinCaja ? 'Cuenta corriente (no mueve la caja)' : c?.nombre || m.cuenta || 'Cuenta', moneda: m.moneda === 'USD' ? 'USD' : 'ARS', sentido, monto: 0, ...(sinCaja ? { sinCaja } : {}) };
    fila.monto += monto;
    filas.set(clave, fila);
  });
  return [...filas.values()].map((f) => ({ ...f, monto: f.monto / 100 }));
}

// ---------- sobre qué ----------
const DETALLES = {
  serviciosPagados: (x) => [x.tipo, x.detalle].filter(Boolean).join(' – '), arreglos: (x) => x.descripcion, familiaRenglones: (x) => [x.concepto, x.monto && exacto(x.monto, x.moneda)].filter(Boolean).join(' – '), boletasServicios: (x) => [x.nombre || x.tipo, x.total && exacto(x.total, 'ARS')].filter(Boolean).join(' – '),
  boletasFinalizados: (x) => [x.concepto, x.detalle, x.monto && exacto(x.monto, x.moneda)].filter(Boolean).join(' – '), serviciosNoVino: (x) => x.nombre, liquidaciones: (x) => (x.numero ? `Liquidación N° ${String(x.numero).padStart(4, '0')}` : ''),
  familiaImportaciones: (x) => x.archivo, caruCasos: (x) => x.titulo, caruTareas: (x) => x.titulo, cuentas: (x) => x.nombre, usuarios: (x) => [x.nombre, x.email].filter(Boolean).join(' – '),
  entradas: (x) => [x.propiedad?.datos?.direccion, x.condiciones?.numero && `contrato N° ${x.condiciones.numero}`].filter(Boolean).join(' – '), caruFlujos: (x) => x.nombre,
};

function sobreQue({ documentos, info, estado }) {
  const nuevos = (col) => documentos.filter((x) => x.coleccion === col).map((x) => ({ id: x.id, ...x.doc }));
  // lo que se está creando o borrando todavía no está (o ya no) en memoria
  const buscar = (col, id) => [...nuevos(col), ...(estado[col] || [])].find((x) => x.id === id);
  const contratos = [...(info.contratos || []), ...nuevos('contratos').map((x) => x.id), ...documentos.flatMap(({ doc }) => [doc.contractId, doc.contratoNuevoId])];
  const propiedades = [...(info.propiedades || []), ...nuevos('propiedades').map((x) => x.id), ...documentos.map(({ doc }) => doc.propertyId)];
  const personas = [...(info.personas || []), ...nuevos('personas').map((x) => x.id), ...documentos.map(({ doc }) => doc.personaId), ...nuevos('familiares').map((x) => x.id)];
  // una liquidación es de los contratos de sus movimientos
  nuevos('liquidaciones').forEach((l) => {
    personas.push(l.ownerId);
    contratos.push(...(l.movimientos || []).map((id) => enMemoria(`movimientos/${id}`, estado)?.contractId));
  });
  let suyos = unicos(contratos, TOPES.ids);
  // lo de una propiedad o un inquilino va a la carpeta de su contrato vigente
  if (!suyos.length) {
    const vigentes = (estado.contratos || []).filter((c) => c.estado === 'Activo');
    suyos = unicos(vigentes.filter((c) => propiedades.includes(c.propertyId) || (!propiedades.length && [c.tenantId, c.tenantId2].some((id) => id && personas.includes(id)))).map((c) => c.id), TOPES.ids);
  }
  const fichas = suyos.map((id) => buscar('contratos', id) || { id });
  const inmuebles = unicos([...propiedades, ...fichas.map((c) => c.propertyId)], TOPES.ids);
  const partes = [];
  const poner = (que, id, nombre) => { if (id && !partes.some((x) => x.que === que && x.id === id)) partes.push({ que, id, nombre: corto(nombre || '—', 120) }); };
  const quien = (id) => { const p = buscar('personas', id); return p ? nombreCompleto(p) : ''; };
  fichas.forEach((c) => poner('Contrato', c.id, c.numero ? `N° ${c.numero}` : 'sin número'));
  inmuebles.forEach((id) => poner('Propiedad', id, buscar('propiedades', id)?.direccion));
  fichas.forEach((c) => { poner('Inquilino', c.tenantId, quien(c.tenantId)); poner('Inquilino', c.tenantId2, quien(c.tenantId2)); });
  fichas.forEach((c) => poner('Propietario', c.ownerId, quien(c.ownerId)));
  if (!fichas.length) inmuebles.forEach((id) => { const o = buscar('propiedades', id)?.ownerId; poner('Propietario', o, quien(o)); });
  unicos(personas, TOPES.ids).forEach((id) => { if (!partes.some((x) => x.id === id)) poner('Persona', id, quien(id)); });
  return { contratos: suyos, propiedades: inmuebles, personas: unicos([...personas, ...partes.filter((x) => ['Inquilino', 'Propietario'].includes(x.que)).map((x) => x.id)], TOPES.ids), sobre: partes };
}

// ---------- armar ----------
// Con qué se encuentra después lo que hizo este ticket: ver `tema` en ACCIONES.
const conTema = (docs, tema) => docs.filter((x) => x.coleccion === docs[0]?.coleccion).map((x) => `${x.ruta}#${tema}`);
const base = (perfil, accion) => {
  const [trabajo, hizo, opciones = {}] = ACCIONES[accion] || ['configuracion', accion];
  return { trabajo, hizo, opciones, comun: { por: perfil.uid, nombre: corto(perfil.nombre || perfil.email || 'Sin nombre', TOPES.nombre), trabajo, accion } };
};
// Recorta de lo menos a lo más importante hasta que entre: un ticket largo no puede frenar un guardado.
const ACHICAR = [(x) => ({ ...x, rutas: [], sobre: x.sobre.slice(0, 40) }), (x) => ({ ...x, cambios: x.cambios.slice(0, 80) }), (x) => ({ ...x, cambios: x.cambios.slice(0, 20) }), (x) => ({ ...x, cambios: x.cambios.slice(0, 5), sobre: x.sobre.slice(0, 8) }), (x) => ({ ...x, cambios: [], plata: x.plata.slice(0, 20) })];
const conDatos = (campos, datos) => {
  let quedan = datos;
  for (const achicar of ACHICAR) {
    if (pesa(quedan) <= TOPES.datos) break;
    quedan = { ...achicar(quedan), recortado: true };
  }
  return { ...campos, datos: JSON.stringify(quedan) };
};

// ¿Lo lee solo el administrador? Lo que toca una cuenta suya (alcanza con un movimiento, aunque sea de monto 0), la cuenta
// de un dueño, un caso de Carmencita reservado, usuarios o configuración. Si no se puede saber, sí.
function esReservado({ suyos, plata, info, opciones, trabajo, estado, perfil }) {
  if (opciones.soloAdmin || info.soloAdmin || TRABAJOS_DEL_ADMIN.includes(trabajo)) return true;
  const cuentaReservada = (id) => !!id && (!!(estado.cuentas || []).find((c) => c.id === id)?.soloAdmin || !!estado.reservadas?.[id]);
  if (plata.some((p) => cuentaReservada(p.cuentaId))) return true;
  return suyos.some(({ coleccion, antes, op, doc }) => {
    const conocido = !!antes || op === 'set';
    if (doc.soloAdmin || doc.reservado || cuentaReservada(doc.cuentaId)) return true;
    // el empleado solo puede tocar lo que ve
    if (!conocido && ['movimientos', 'caruCasos', 'caruTareas'].includes(coleccion)) return esAdmin(perfil);
    if (coleccion === 'familiares') return doc.tipo !== 'corriente';
    // "este mes no vino" de un gasto fijo de un dueño: la clave dice de quién es
    if (coleccion === 'serviciosNoVino' && (estado.familiares || []).some((f) => esDueno(f) && String(doc.clave || '').includes(f.id))) return true;
    const familiar = doc.personaId && familiarDe(estado.familiares, doc.personaId);
    if (esDueno(doc) || esDueno(familiar)) return true;
    return coleccion.startsWith('familia') && !familiar;
  });
}

// `escrituras`: [{ op: set|update|delete, ruta: 'coleccion/id', data }], ya sin los valores que pone el servidor (`undefined`
// = el campo se saca). `info`, lo que no se puede deducir: antes { ruta: documento }, movimientos (los que se anulan), contratos,
// propiedades, personas, fecha, periodo, detalle, motivo, plataSuelta (la que no pasa por la caja), clave y tema (con qué se lo encuentra al deshacerlo), anula (claves
// de lo que deshace), soloAdmin, cambios, equipo, parte. Devuelve el documento, o null si no cambió nada.
export function armarTicket({ accion, info = {}, escrituras = [], estado = {}, perfil, codigoDe = () => null }) {
  const { hizo, opciones, comun } = base(perfil, accion);
  const e = info.equipo ? { ...estado, equipo: info.equipo } : estado;
  const documentos = escrituras.map(({ op, ruta, data = {}, auto }) => {
    const [coleccion, id] = partesDe(ruta);
    const antes = info.antes?.[ruta] || info.movimientos?.find((m) => ruta === `movimientos/${m.id}`) || enMemoria(ruta, e);
    // un cobro de un mes viejo puede no estar en memoria: de qué contrato y mes es lo dice su id
    const deId = coleccion === 'pagos' ? { contractId: id.slice(0, -8), periodo: id.slice(-7) } : {};
    return { op, ruta, coleccion, id, auto, data, antes, doc: { ...deId, ...antes, ...(op === 'delete' ? {} : data) } };
  });
  const suyos = documentos.filter((x) => !x.auto);
  const conNuevas = { ...e, personas: [...documentos.filter((y) => y.coleccion === 'personas').map((y) => ({ id: y.id, ...y.doc })), ...(e.personas || [])] };
  const porDocumento = suyos.filter((x) => x.op !== 'delete').map((x) => [x, camposCambiados(x.coleccion, x.antes, x.data, conNuevas)]).filter(([, lista]) => lista.length);
  // con más de un documento, cada campo dice de cuál es
  const deCual = ({ coleccion, doc }) => (porDocumento.length > 1 && DE_CUAL[coleccion] ? `${DE_CUAL[coleccion](doc)}: ` : '');
  const cambios = [...(info.cambios || []), ...porDocumento.flatMap(([x, lista]) => lista.map((c) => ({ ...c, campo: deCual(x) + c.campo })))];

  const deCaja = suyos.filter((x) => x.coleccion === 'movimientos');
  const plata = [...platas(deCaja.map((x) => x.doc), e), ...(info.plataSuelta || [])];
  if (opciones.edita && !cambios.length && !plata.length && suyos.length && suyos.every((x) => x.antes && x.op !== 'delete')) return null;

  const { contratos, propiedades, personas, sobre } = sobreQue({ documentos: suyos, info, estado: e });
  const dePaso = (k) => suyos.map((x) => x.doc[k]).find(Boolean);
  const nacidos = suyos.filter((x) => x.op === 'set' && !x.antes).map((x) => x.ruta);
  const tema = info.tema || opciones.tema;
  const claves = info.clave || (tema ? conTema(suyos, tema) : []);
  const borrados = suyos.filter((x) => x.data.anulado || x.data.anulada).map((x) => x.ruta);
  const anulaDocs = opciones.deshace ? unicos(info.anula || (tema ? claves : borrados.length ? borrados : suyos.map((x) => x.ruta)), TOPES.ids) : [];
  const docs = unicos(opciones.deshace ? nacidos.filter((x) => !anulaDocs.includes(x)) : [...claves, ...nacidos], TOPES.docs);
  const fecha = info.fecha !== undefined ? info.fecha : deCaja[0]?.doc.fecha || dePaso('fecha');
  const periodo = info.periodo || dePaso('periodo');
  return conDatos({
    ...comun, soloAdmin: esReservado({ suyos, plata, info, opciones, trabajo: comun.trabajo, estado: e, perfil }), movioPlata: plata.length > 0, contratos, propiedades, personas, docs, anulaDocs,
  }, {
    hizo: info.hizo || hizo,
    ...(fecha ? { fecha: corto(fecha, 10) } : {}), ...(periodo ? { periodo: corto(periodo, 7) } : {}), ...(info.parte ? { parte: info.parte } : {}),
    plata, sobre, cambios,
    detalle: corto(info.detalle ?? suyos.map((x) => DETALLES[x.coleccion]?.(x.doc)).find(Boolean)),
    rutas: suyos.map((x) => x.ruta).slice(0, 30),
    ...(opciones.deshace ? { deshace: true, anula: unicos(anulaDocs.map(codigoDe), 50) } : {}),
    ...(info.motivo ? { motivo: corto(info.motivo) } : {}),
  });
}

// Si armar el ticket falla, el cambio se guarda igual con este: quién, cuándo, qué acción y qué documentos.
export function ticketMinimo({ accion, escrituras = [], perfil }) {
  const { hizo, opciones, comun } = base(perfil, accion);
  // la carpeta se saca de la dirección del documento, para que igual quede entre las que hay que imprimir
  const contratos = unicos(escrituras.map((x) => /^(?:contratos\/([^/]+)|pagos\/(.+)_\d{4}-\d{2})/.exec(x.ruta)).map((m) => m?.[1] || m?.[2]).filter(Boolean), TOPES.ids);
  return {
    ...comun, soloAdmin: true, movioPlata: escrituras.some((x) => x.ruta.startsWith('movimientos/')), contratos, propiedades: [], personas: [],
    docs: unicos(escrituras.map((x) => x.ruta), TOPES.docs), anulaDocs: [],
    datos: JSON.stringify({ hizo, plata: [], sobre: [], cambios: [], detalle: 'No se pudo escribir el detalle.', ...(opciones.deshace ? { deshace: true } : {}), minimo: true }),
  };
}

// El documento guardado, listo para mostrar. Uno que no se puede leer se muestra igual, con lo que se sabe.
export function leerTicket(x) {
  let datos = {};
  try { datos = JSON.parse(x.datos); } catch (e) { console.error('Ticket sin detalle: ' + x.id, e); }
  return { hizo: ACCIONES[x.accion]?.[1] || x.accion, plata: [], sobre: [], cambios: [], detalle: '', ...datos, ...x, datos: undefined };
}

// ---------- lo deshecho ----------
const ms = (t) => t.en?.toMillis?.() ?? Number.MAX_SAFE_INTEGER; // recién guardado: todavía sin la hora del servidor
// Une cada anulación con lo que deshizo: { deshechos: Map id → ticket que lo deshizo, originales: Map id → [tickets] }.
// Una anulación deshace el último ticket anterior de esa misma cosa que siguiera en pie.
export function unirDeshechos(tickets) {
  const enPie = new Map();
  const deshechos = new Map();
  const originales = new Map();
  [...new Map(tickets.map((t) => [t.id, t])).values()].sort((a, b) => ms(a) - ms(b)).forEach((t) => {
    if (t.deshace) {
      const suyos = [...new Set((t.anulaDocs || []).map((k) => enPie.get(k)).filter(Boolean))];
      suyos.forEach((x) => { deshechos.set(x.id, t); [...enPie].forEach(([k, y]) => { if (y === x) enPie.delete(k); }); });
      originales.set(t.id, suyos);
      return;
    }
    (t.docs || []).forEach((k) => enPie.set(k, t));
  });
  return { deshechos, originales };
}
