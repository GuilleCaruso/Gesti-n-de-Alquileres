// Flujos de la versión 1 de Carmencita (docs/caru.md, sección 7), como datos. No llevan nombres ni UID de personas:
// la carga inicial pide al administrador el responsable de cada uno. Después se editan en Flujos.

const GRUPO = { tipo: 'grupo', valor: 'administracion' };
const ADMIN = { tipo: 'admin' };

const ir = (paso) => ({ accion: 'ir', paso });
const recordar = (dias) => ({ accion: 'recordatorio', dias });
const REPROGRAMAR = { accion: 'reprogramar' };
const terminar = (resultado, lead) => ({ accion: 'terminar', resultado, ...(lead ? { lead } : {}) });

// Un paso. Sin `plazo`, vence el día en que se llega a él.
const paso = (id, tipo, titulo, pregunta, extra = {}) => ({ id, tipo, titulo, pregunta, plazo: { dias: 0, desde: 'pasoAnterior' }, ...extra });
const campo = (id, etiqueta, tipo = 'texto', obligatorio = false) => ({ id, etiqueta, tipo, obligatorio });
const checklist = (titulo, pregunta, items, extra) => paso('lista', 'checklist', titulo, pregunta, { items, luego: terminar('Hecho'), ...extra });

const TASACION = [
  paso('pedido', 'formulario', 'Pedido', '¿Quién pide la tasación y de qué propiedad?', {
    crearLead: true, responsable: { tipo: 'iniciador' }, luego: ir('visita'),
    campos: [campo('direccion', 'Dirección', 'texto', true), campo('nombre', 'Nombre del contacto', 'texto', true), campo('telefono', 'Teléfono', 'telefono'),
      campo('tipo', 'Tipo de propiedad'), campo('motivo', 'Motivo (venta, alquiler, sucesión)')],
  }),
  paso('visita', 'fechaHora', 'Fecha de la visita', '¿Cuándo es la visita?', { luego: ir('hecha') }),
  paso('hecha', 'sino', 'Visita', '¿Se hizo la visita?', { plazo: { dias: 0, desde: 'respuesta:visita' }, si: ir('datos'), no: REPROGRAMAR }),
  paso('datos', 'formulario', 'Datos de la visita', 'Cargá los datos de la visita', {
    luego: ir('informe'),
    campos: [campo('m2cubiertos', 'm² cubiertos', 'numero'), campo('m2totales', 'm² totales', 'numero'), campo('ambientes', 'Ambientes', 'numero'),
      campo('dormitorios', 'Dormitorios', 'numero'), campo('banos', 'Baños', 'numero'), campo('antiguedad', 'Antigüedad'), campo('estado', 'Estado'),
      campo('cochera', 'Cochera'), campo('servicios', 'Servicios'), campo('observaciones', 'Observaciones'), campo('valor', 'Valor estimado', 'monto')],
  }),
  paso('informe', 'sino', 'Informe', '¿Está el informe?', { plazo: { dias: 2, desde: 'pasoAnterior' }, si: ir('enviada'), no: recordar(1) }),
  paso('enviada', 'sino', 'Envío', '¿Enviaste la tasación al propietario?', { si: ir('respondio'), no: recordar(1) }),
  paso('respondio', 'sino', 'Respuesta del propietario', '¿Respondió el propietario?', {
    plazo: { dias: 3, desde: 'pasoAnterior' }, si: ir('decidio'), reintentos: { max: 3, cadaDias: 3, alAgotar: terminar('Sin respuesta', 'inactivo') },
  }),
  paso('decidio', 'opciones', 'Decisión', '¿Qué decidió?', {
    opciones: [
      { valor: 'Trabaja con nosotros', destino: terminar('Aceptada', 'convertido') },
      { valor: 'No', destino: terminar('No aceptó', 'inactivo') },
      { valor: 'Lo piensa', destino: recordar(7) },
    ],
  }),
];

const QUIEN_FIRMA = { tipo: 'respuesta', valor: 'quienFirma' };
const QUIEN_ENTREGA = { tipo: 'respuesta', valor: 'quienEntrega' };
const EDITAR_CONTRATO = { modulo: 'contratos', accion: 'editar' };

const RENOVACION = [
  paso('renueva', 'sino', 'Propietario', '¿El propietario renueva?', { plazo: { dias: -60, desde: 'finContrato' }, si: ir('precio'), no: ir('entrega') }),
  paso('precio', 'monto', 'Precio', '¿A qué precio?', { luego: ir('acepta') }),
  paso('acepta', 'sino', 'Inquilino', '¿El inquilino acepta renovar en esas condiciones?', { plazo: { dias: -45, desde: 'finContrato' }, si: ir('redactado'), no: ir('entrega') }),
  paso('redactado', 'sino', 'Redacción', '¿Está redactado el contrato nuevo?', { si: ir('firma'), no: recordar(2) }),
  paso('firma', 'fechaHora', 'Fecha de la firma', '¿Cuándo es la firma?', { luego: ir('quienFirma') }),
  paso('quienFirma', 'usuario', 'Quién va a la firma', '¿Quién va a la firma?', { luego: ir('firmaron') }),
  paso('firmaron', 'sino', 'Firma', '¿Firmaron las dos partes?', { plazo: { dias: 0, desde: 'respuesta:firma' }, responsable: QUIEN_FIRMA, si: ir('registrar'), no: REPROGRAMAR }),
  paso('registrar', 'tilde', 'Registrar en la app', 'Registrá la renovación en el mismo contrato (nueva fecha de fin y nuevo alquiler)', { enlace: EDITAR_CONTRATO, luego: ir('avisados') }),
  paso('avisados', 'sino', 'Avisos', '¿Se avisó al propietario y al inquilino?', { si: terminar('Renovado'), no: recordar(1) }),
  // entrega de llaves
  paso('entrega', 'fechaHora', 'Fecha de la entrega', '¿Cuándo es la entrega de llaves?', { luego: ir('quienEntrega') }),
  paso('quienEntrega', 'usuario', 'Quién va a la entrega', '¿Quién va a la entrega?', { luego: ir('inspeccion') }),
  paso('inspeccion', 'texto', 'Inspección', '¿Se hizo la inspección? Escribí en qué estado está la propiedad', { plazo: { dias: 0, desde: 'respuesta:entrega' }, responsable: QUIEN_ENTREGA, luego: ir('lecturas') }),
  paso('lecturas', 'formulario', 'Medidores', 'Lecturas de los medidores', { responsable: QUIEN_ENTREGA, luego: ir('llaves'), campos: [campo('luz', 'Luz'), campo('gas', 'Gas'), campo('agua', 'Agua')] }),
  paso('llaves', 'sino', 'Llaves', '¿Se recibieron las llaves?', { responsable: QUIEN_ENTREGA, si: ir('pendientes'), no: REPROGRAMAR }),
  paso('pendientes', 'texto', 'Pendientes del final', '¿Queda algo por resolver al final del contrato (descuentos, daños)?', { opcional: true, luego: ir('finalizar') }),
  paso('finalizar', 'tilde', 'Finalizar en la app', 'Finalizá el contrato en la app', { enlace: EDITAR_CONTRATO, luego: terminar('Entregado') }),
];

const REPARACION = [
  paso('causa', 'texto', 'Causa', '¿Cuál es la causa?', { luego: ir('visita') }),
  paso('visita', 'formulario', 'Técnico y visita', '¿Qué técnico va y cuándo?', {
    luego: ir('presupuesto'), campos: [campo('tecnico', 'Técnico', 'texto', true), campo('fecha', 'Fecha de la visita', 'fecha', true)],
  }),
  paso('presupuesto', 'monto', 'Presupuesto', '¿De cuánto es el presupuesto?', { plazo: { dias: 0, desde: 'respuesta:visita' }, luego: ir('aprobo') }),
  paso('aprobo', 'opciones', 'Aprobación', '¿El propietario aprobó?', {
    opciones: [
      { valor: 'Sí', destino: ir('terminado') },
      { valor: 'No', destino: terminar('No aprobado') },
      { valor: 'Todavía no respondió', destino: recordar(2) },
    ],
  }),
  paso('terminado', 'sino', 'Trabajo', '¿El trabajo está terminado?', { si: ir('arreglado'), no: recordar(3) }),
  paso('arreglado', 'tilde', 'Registrar en Arreglos', 'Pasá el arreglo a "Arreglado" en Arreglos', { enlace: { modulo: 'arreglos' }, luego: terminar('Resuelto') }),
];

const semanal = (dia) => ({ frecuencia: 'semanal', dia });
const mensual = (dia) => ({ frecuencia: 'mensual', dia });
const def = (id, nombre, arranque, responsablePorDefecto, pasos, extra = {}) =>
  ({ id, nombre, descripcion: '', arranque, responsablePorDefecto, pasos, ...extra });

export const FLUJOS_V1 = [
  def('tasacion', 'Tasación', 'manual', ADMIN, TASACION),
  def('renovacion', 'Renovación y entrega de llaves', 'renovacion', GRUPO, RENOVACION),
  def('reparacion', 'Reparación', 'reparacion', GRUPO, REPARACION),
  def('avisos', 'Mejorar avisos publicados', 'recurrente', ADMIN, [
    checklist('Avisos', '¿Mejoraste los avisos publicados?', ['Revisar fotos y títulos', 'Actualizar precios', 'Dar de baja lo alquilado', 'Responder consultas']),
  ], { recurrencia: semanal(1) }),
  def('aumentos', 'Aumentos del mes siguiente', 'recurrente', GRUPO, [
    checklist('Aumentos', '¿Hiciste los aumentos del mes que viene?', ['Cargar ICL/IPC', 'Revisar Aumentos → Próximo mes', 'Aplicar los que rigen el mes que viene',
      'Actualizar a mano los contratos que no entran en Actualizar todos', 'Avisar por WhatsApp', 'Imprimir notas'], { enlace: { modulo: 'aumentos', filtro: 'proximo' } }),
  ], { recurrencia: mensual(25) }),
  def('deudores', 'Revisión de deudores', 'recurrente', GRUPO, [
    checklist('Deudores', '¿Revisaste los deudores?', ['Revisar Deudores', 'Mandar reclamos', 'Anotar promesas de pago'], { enlace: { modulo: 'deudores' } }),
  ], { recurrencia: mensual(11) }),
  def('arca', 'Facturación ARCA', 'recurrente', ADMIN, [
    checklist('ARCA', '¿Se emitieron las facturas?', ['Derivar', 'Emitir facturas', 'Confirmar']),
  ], { recurrencia: mensual(25) }),
  def('liquidaciones', 'Liquidaciones del mes', 'manual', GRUPO, [
    checklist('Liquidaciones', '¿Están las liquidaciones del mes?', ['Cobros del mes cargados', 'Gastos y arreglos cargados', 'Emitir liquidaciones', 'Imprimir y firmar', 'Avisar al administrador para pagar', 'Retiro de honorarios'],
      { enlace: { modulo: 'propietarios' } }),
  ]),
];

export const responsablePorDefecto = (d) => d.responsablePorDefecto;

// Los pasos que eligen responsable dentro del caso (quién va a la firma) y el Pedido no son "el responsable del flujo".
const fijo = (p) => !!p.responsable && p.responsable.tipo !== 'respuesta' && p.id !== 'pedido';
export const responsableActual = (flujo) => flujo.pasos.find(fijo)?.responsable || null;

export const cambiaronResponsables = (antes, despues) => {
  const quienes = (f) => JSON.stringify([f.recurrencia?.responsable, ...f.pasos.map((p) => p.responsable)].map((r) => r && [r.tipo, r.valor || '']));
  return quienes(antes) !== quienes(despues);
};

// "Quién se ocupa" del editor: cambia el responsable en todos los pasos que no tienen uno propio. No toca nada más.
export function cambiarResponsables(flujo, responsable, pedido) {
  const { actualizadoPor, actualizadoEn, ...resto } = flujo;
  return {
    ...resto, version: (flujo.version || 1) + 1,
    ...(flujo.recurrencia ? { recurrencia: { ...flujo.recurrencia, responsable } } : {}),
    pasos: flujo.pasos.map((p) => (fijo(p) ? { ...p, responsable } : p.id === 'pedido' && pedido ? { ...p, responsable: pedido } : p)),
  };
}

// La base ya tiene cargado el flujo del día 1: esto lo pasa al 25, con los textos del mes siguiente. Conserva quién se
// ocupa. Devuelve null si no hay nada que actualizar (o si ya le cambiaron el nombre o el día).
export function actualizarAumentos(flujo) {
  const { recurrencia } = flujo || {};
  if (flujo?.id !== 'aumentos' || flujo.nombre !== 'Aumentos del mes' || recurrencia?.frecuencia !== 'mensual' || recurrencia.dia !== 1) return null;
  const v1 = FLUJOS_V1.find((f) => f.id === 'aumentos');
  const [{ titulo, pregunta, items, enlace }] = v1.pasos;
  const { id, actualizadoPor, actualizadoEn, ...resto } = flujo;
  return {
    ...resto, nombre: v1.nombre, recurrencia: { ...recurrencia, dia: v1.recurrencia.dia },
    pasos: flujo.pasos.map((p) => (p.id === 'lista' ? { ...p, titulo, pregunta, items, enlace } : p)),
  };
}

// El flujo como se guarda: el responsable elegido va a todos los pasos que no tienen uno propio.
// `pedido`: quién carga el Pedido de la tasación (por defecto, quien la arranca).
export function armarFlujo(definicion, responsable, pedido) {
  const { responsablePorDefecto: porDefecto, pasos, recurrencia, ...resto } = definicion;
  const quien = responsable || porDefecto;
  return {
    ...resto, activo: true, version: 1, soloAdmin: false,
    ...(recurrencia ? { recurrencia: { ...recurrencia, responsable: quien } } : {}),
    pasos: pasos.map((p) => ({ ...p, responsable: (p.id === 'pedido' && pedido) || p.responsable || quien })),
  };
}
