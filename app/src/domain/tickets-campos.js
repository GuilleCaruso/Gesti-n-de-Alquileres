// Los campos que muestra un ticket cuando algo cambió: con el nombre que tienen en pantalla y el valor como se lee.
// Se compara el TEXTO: sin dato, vacío y null son lo mismo, así guardar sin tocar nada no es un cambio.
import { textoGarantia } from './caratula.js';
import { garantesDe, nombreCompleto } from './consultas.js';
import { exacto, isoATexto, periodoLabel } from './formato.js';
import { HONORARIOS_DEFAULT } from './negocio.js';
import { nombreServicio, PAGA_SERVICIO } from './servicios.js';

const LARGO = 300;
const recortar = (s, desde = 0) => { const letras = [...s]; const corto = `${desde ? '…' : ''}${letras.slice(desde, desde + LARGO).join('')}`; return letras.length > desde + LARGO ? `${corto}…` : corto; };
// de un texto largo se muestra la parte donde empieza lo distinto
function diferencia(campo, a, b) {
  if (a === b) return [];
  const [x, y] = [[...a], [...b]];
  let i = 0;
  while (x[i] === y[i] && i < x.length && i < y.length) i += 1;
  const desde = i > LARGO - 40 ? i - 40 : 0;
  return [{ campo, antes: a && recortar(a, desde), ahora: b && recortar(b, desde) }];
}
const texto = (v) => (v === null || v === undefined ? '' : String(v).trim());
const siNo = (v) => (v ? 'Sí' : '');
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(texto(v)) ? isoATexto(v) : texto(v));
const mes = (v) => (/^\d{4}-\d{2}$/.test(texto(v)) ? periodoLabel(v) : texto(v));
const plata = (v, x) => (Number(v) ? exacto(Number(v), x.moneda) : '');
// donde 0 y "sin dato" no son lo mismo
const plataConCero = (v, x) => (typeof v === 'number' ? exacto(v, x.moneda) : '');
const num = (v) => (Number(v) ? String(v).replace('.', ',') : '');
const opcion = (nombres) => (v) => nombres[v] || texto(v);
const moneda = (v) => (v === 'USD' ? 'Dólares' : 'Pesos');
const persona = (id, _x, e) => (id ? nombreCompleto((e.personas || []).find((p) => p.id === id)) : '');
const propiedad = (id, _x, e) => (id ? (e.propiedades || []).find((p) => p.id === id)?.direccion || '—' : '');
const cuenta = (id, _x, e) => (id ? (e.cuentas || []).find((c) => c.id === id)?.nombre || e.reservadas?.[id]?.nombre || 'Cuenta del administrador' : '');
const activa = (v) => (v === false ? 'No' : 'Sí');
const lista = (v) => (Array.isArray(v) ? v.map(texto).filter(Boolean).join(', ') : texto(v));
const honorarios = (v, x) => { const h = v || HONORARIOS_DEFAULT; return h.tipo === 'fijo' ? `${exacto(h.valor || 0, x.moneda)} fijos` : `${num(h.valor) || '0'} %`; };
const expensas = (v, x) => (v?.aplica ? exacto(v.monto || 0, x.moneda) : 'No paga');
const AUMENTOS = { Fijo: 'Porcentaje fijo', Personalizado: 'Personalizado / acuerdo', SinAumento: 'Sin aumento' };
const servicios = (v) => (Array.isArray(v) ? v : []).map((s) => `${nombreServicio(s)}: ${!s.tiene ? 'no tiene' : `${PAGA_SERVICIO.find(([k]) => k === s.paga)?.[1] || '—'}${s.paga === 'inmobiliaria' ? ` (avisa el día ${s.dia})` : ''}`}${s.nro ? ` N° ${s.nro}` : ''}`).join('; ');

const DE_PERSONA = {
  nombre: ['Nombre'], apellido: ['Apellido'], dni: ['DNI'], cuit: ['CUIT / CUIL'], telefono: ['Teléfono / WhatsApp'], email: ['Email'], domicilio: ['Domicilio'],
  tratamiento: ['Tratamiento'], nacionalidad: ['Nacionalidad'], estadoCivil: ['Estado civil'], roles: ['Roles', (v) => lista(Array.isArray(v) ? v.slice().sort() : v)],
};
const DE_PROPIEDAD = {
  tipo: ['Tipo'], estado: ['Estado'], direccion: ['Dirección'], localidad: ['Localidad'], partido: ['Partido'], ownerId: ['Propietario', persona],
  ambientes: ['Ambientes', num], dormitorios: ['Dormitorios', num], banos: ['Baños', num], m2: ['Superficie (m²)', num],
  cochera: ['Cochera', siNo], patio: ['Patio', siNo], terraza: ['Terraza', siNo], balcon: ['Balcón', siNo],
  nroGas: ['Cuenta de gas'], nroLuz: ['Cuenta de luz'], nroAgua: ['Cuenta de agua'], nroMunicipal: ['Partida municipal'],
  descripcionContrato: ['Descripción para el contrato'], instalaciones: ['Instalaciones'], obs: ['Observaciones'], servicios: ['Servicios', servicios],
};

// [nombre en pantalla, cómo se lee(valor, documento, estado)]
export const CAMPOS = {
  personas: DE_PERSONA,
  propiedades: DE_PROPIEDAD,
  contratos: {
    propertyId: ['Propiedad', propiedad], ownerId: ['Propietario', persona], numero: ['N° de contrato'], estado: ['Estado'],
    tenantId: ['Inquilino', persona], tenantId2: ['Inquilino 2', persona],
    guarantorIds: ['Garantes', (_v, x, e) => garantesDe(x).map((id) => persona(id, x, e)).join(', ')],
    garantias: ['Garantías', (v, _x, e) => (Array.isArray(v) ? v : []).map((g) => `${persona(g.personaId, null, e)}: ${textoGarantia(g)}`).join('; ')],
    diaVencimiento: ['Vence cada mes el día', num], inicio: ['Fecha de inicio', fecha], fin: ['Fecha de fin', fecha], moneda: ['Moneda', moneda],
    alquilerActual: ['Alquiler actual', plataConCero], deposito: ['Depósito', plata], honorariosFirma: ['Honorarios de la firma', plataConCero],
    tipoAumento: ['Tipo de aumento', opcion(AUMENTOS)], pctFijo: ['% fijo', num], frecuencia: ['Cada cuántos meses', num], proxAct: ['Próxima actualización', fecha],
    revisarAumento: ['Revisar el aumento', siNo], deudaDesde: ['Controlar deuda desde', mes], expensas: ['Expensas', expensas], serviciosMes: ['Servicios por mes', plata],
    honorarios: ['Honorarios', honorarios], serviciosACargo: ['Servicios a cargo del inquilino'], obs: ['Observaciones'], finalizadoEl: ['Finalizado el', fecha],
    primerMesFirma: ['Primer mes que se paga al firmar', mes],
  },
  pagos: { importe: ['Alquiler del mes', plataConCero], expensas: ['Expensas', plata], servicios: ['Servicios', plata] },
  cuentas: { nombre: ['Nombre'], tipo: ['Tipo', opcion({ banco: 'Banco', billetera: 'Billetera', efectivo: 'Efectivo' })], moneda: ['Moneda', moneda], soloAdmin: ['Solo la ve el administrador', siNo], activa: ['Activa', activa], orden: ['Orden', num] },
  arreglos: {
    propertyId: ['Propiedad', propiedad], descripcion: ['Descripción'], especialista: ['Especialista'], urgente: ['Urgente', siNo], etapa: ['Etapa'],
    fechaAviso: ['Fecha de aviso', fecha], fechaArreglado: ['Fecha en que se arregló', fecha], costo: ['Costo', plata], moneda: ['Moneda', moneda],
    pagaQuien: ['Lo paga', opcion({ propietario: 'Propietario', inquilino: 'Inquilino' })], periodoCargo: ['Se suma al alquiler de', mes],
    fechaPago: ['Fecha de pago', fecha], cuentaId: ['Pagado desde', cuenta], obs: ['Observaciones'],
  },
  familiares: {
    tipo: ['Tipo de cuenta', opcion({ dueno: 'Dueño', corriente: 'Cuenta corriente' })], activo: ['Activa', activa],
    grupos: ['Grupos', (v) => (v || []).map((g) => g.nombre).join(', ')],
    fijos: ['Gastos fijos', (v) => (v || []).filter((f) => f.activo).map((f) => `${f.concepto} (día ${f.dia})`).join(', ')],
  },
  // de una tarea, solo para cuándo quedó y de quién es: lo demás lo mueve la app
  caruTareas: {
    vence: ['Vence', fecha], hora: ['Hora'],
    responsableUid: ['Responsable', (id, x, e) => (id ? (e.equipo || []).find((u) => u.uid === id)?.nombre || 'otra persona' : x.grupo ? `Grupo ${e.grupos?.[x.grupo]?.nombre || x.grupo}` : '')],
  },
  usuarios: { nombre: ['Nombre'], email: ['Email'], rol: ['Rol', opcion({ admin: 'Administrador', empleado: 'Empleado' })], activo: ['Activo', activa] },
  config: {
    grupos: ['Grupos', (v, _x, e) => Object.values(v || {}).map((g) => `${g.nombre || 'Grupo'}: ${(g.miembros || []).map((id) => (e.equipo || []).find((u) => u.uid === id)?.nombre || 'otra persona').join(', ') || 'nadie'}`).join('; ')],
    ICL: ['ICL (%)', num], IPC: ['IPC (%)', num], fechaArranque: ['Fecha de arranque', fecha],
  },
  // una entrada guarda todo junto, en partes (ver `partesDeEntrada`)
  entradas: {},
};

// Lo que la app guarda además y no es un cambio de nadie: firmas, copias y datos que salen de otros que sí se muestran.
const DE_LA_APP = new Set(['id', 'actualizadoPor', 'actualizadoEn', 'actualizadoNombre', 'creadoPor', 'creadoEn', 'creadoNombre', 'importado', 'historial', 'guarantorId',
  'alquilerInicial', 'finalizadoFirma', 'reactivado', 'entrega', 'deudaCerrada', 'efectivo', 'movimientoId', 'tuvoPago', 'contractId', 'estadoAnterior', 'anulado', 'anulada']);
// de estas no se arriesga un campo sin nombre: tienen datos propios de la app
const SOLO_LOS_CONOCIDOS = new Set(['pagos', 'config', 'entradas', 'caruTareas']);

const CONDICIONES = {
  numero: ['N° de contrato'], destino: ['Destino'], inicio: ['Fecha de inicio', fecha], plazoMeses: ['Plazo (en meses)', num], fin: ['Fecha de fin', fecha], moneda: ['Moneda', moneda],
  alquiler: ['Alquiler mensual', plata], tipoAumento: ['Tipo de aumento', opcion(AUMENTOS)], pctFijo: ['% fijo de aumento', num], frecuencia: ['Frecuencia de aumento', num],
  diaPagoDesde: ['Días de pago — desde', num], diaPagoHasta: ['Días de pago — hasta', num], multaDiariaPct: ['Multa diaria (%)', num], expensas: ['Expensas', expensas],
  serviciosACargo: ['Servicios a cargo del inquilino'], deposito: ['Depósito', plata], honorariosFirma: ['Honorarios de la firma', plata], honorarios: ['Honorarios', honorarios],
  primerMesFirma: ['Primer mes que se paga al firmar', mes], obs: ['Observaciones'],
};
const dePartes = (campos, parte, quien, x, estado) => Object.entries(campos).map(([k, [nombre, leer]]) => [`${quien}: ${nombre}`, leer ? leer(parte?.[k], parte || {}, estado) : lista(parte?.[k])]);
const elegida = (parte, de) => (parte?.modo === 'existente' && parte.id ? de(parte.id) : '');
// Los campos de una entrada, uno por uno: [[nombre, texto]].
function partesDeEntrada(x, estado) {
  const gente = [['Propietario', x.propietario], ...(x.inquilinos || []).map((p, i) => [`Inquilino ${i + 1}`, p]), ...(x.garantes || []).map((p, i) => [`Garante ${i + 1}`, p])];
  return [
    ['Propiedad: Ya cargada', elegida(x.propiedad, (id) => propiedad(id, null, estado))], ...dePartes(DE_PROPIEDAD, x.propiedad?.datos, 'Propiedad', x, estado),
    ...gente.flatMap(([quien, p]) => [[`${quien}: Ya cargado`, elegida(p, (id) => persona(id, null, estado))], ...dePartes(DE_PERSONA, p?.datos, quien, x, estado),
      [`${quien}: Garantía`, textoGarantia(p?.garantia || {})]]),
    ...dePartes(CONDICIONES, x.condiciones, 'Condiciones', x, estado),
  ];
}

// Lo guardado de verdad, para no perder un cambio que se lee igual (otra persona con el mismo nombre). Sin dato, vacío, 0,
// "no" y null son lo mismo: los formularios completan lo que a una ficha vieja le falta.
const pelar = (v) => {
  if (v === null || v === undefined || v === '' || v === false || v === 0) return undefined;
  if (typeof v !== 'object') return typeof v === 'string' ? v.trim() || undefined : v;
  if (Array.isArray(v)) return v.length ? v.map((x) => pelar(x) ?? null) : undefined;
  const partes = Object.keys(v).sort().map((k) => [k, pelar(v[k])]).filter(([, x]) => x !== undefined);
  return partes.length ? partes : undefined;
};
const DE_VERDAD = { guarantorIds: (x) => garantesDe(x), honorarios: (x) => x.honorarios || HONORARIOS_DEFAULT, roles: (x) => [...(x.roles || [])].sort() };
const iguales = (k, a, b) => { const v = (x) => JSON.stringify(pelar(DE_VERDAD[k] ? DE_VERDAD[k](x) : x[k])); return v(a) === v(b); };
const SE_LEE_IGUAL = '(otro, aunque se lea igual)';

// Qué cambió: [{ campo, antes, ahora }]. `antes`: el documento como estaba; `cambios`: lo que se escribe encima.
export function camposCambiados(coleccion, antes, cambios, estado = {}) {
  const campos = CAMPOS[coleccion];
  if (!campos || !antes) return [];
  const ahora = { ...antes, ...cambios };
  if (coleccion === 'entradas') {
    const viejo = new Map(partesDeEntrada(antes, estado));
    const nuevo = new Map(partesDeEntrada(ahora, estado));
    const lista_ = [...new Set([...viejo.keys(), ...nuevo.keys()])].flatMap((k) => diferencia(k, viejo.get(k) || '', nuevo.get(k) || ''));
    const partes = ['propiedad', 'propietario', 'inquilinos', 'garantes', 'condiciones'];
    return lista_.length || partes.every((k) => iguales(k, antes, ahora)) ? lista_ : [{ campo: 'Otros datos', antes: '', ahora: SE_LEE_IGUAL }];
  }
  const claves = Object.keys(cambios).filter((k) => !DE_LA_APP.has(k) && (campos[k] || !SOLO_LOS_CONOCIDOS.has(coleccion)));
  return claves.flatMap((k) => {
    // un dato nuevo que todavía no tiene nombre acá se muestra igual, con el nombre con que se guarda
    const [nombre, leer] = campos[k] || [k];
    const ver = (v, x) => (leer ? leer(v, x, estado) : v === false ? '' : v && typeof v === 'object' && !(Array.isArray(v) && v.every((y) => typeof y !== 'object')) ? JSON.stringify(v) : lista(v));
    const [a, b] = [ver(antes[k], antes), ver(ahora[k], ahora)];
    if (a === b) return iguales(k, antes, ahora) ? [] : [{ campo: nombre, antes: recortar(a), ahora: `${recortar(b)} ${SE_LEE_IGUAL}`.trim() }];
    return diferencia(nombre, a, b);
  });
}
