// Cierre de un contrato: la entrega de llaves y el seguimiento de los servicios que pagaba el inquilino.
// La fecha de llaves corta los servicios, NO el alquiler: `finalizadoEl` y la deuda de alquiler no la miran.
// `contratos.entrega` = { fecha, cargada, lecturas { Luz, Gas, Agua }, servicios [{ tipo, nombre }], cerrados { clave: { motivo, por, en } }, por, en }
import { fijosDeFamilia } from './familia.js';
import { boletaPendiente, esFinalizado } from './boletas-finalizados.js';
import { respuestasDeCaso, sumarDias } from './caru.js';
import {
  claveMes, claveServicio, DIA_POR_DEFECTO, diaValido, fijosDePropiedades, mismoServicio, nombreServicio, numeroDeCuenta, pendientesFijos, resueltos, servicioDe, serviciosDe, TIPOS_FIJOS,
} from './servicios.js';

export const CON_MEDIDOR = ['Luz', 'Gas', 'Agua'];
const texto = (v) => String(v ?? '').trim();
const esFecha = (v) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v || '');

// "123,5" → 123.5; '' → null; algo que no es un número → error.
export function lecturaValida(v, que = 'La lectura') {
  const t = texto(v).replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${que} tiene que ser un número`);
  return n;
}

// ---------- la entrega ----------
export const serviciosSeguidos = (c) => (Array.isArray(c?.entrega?.servicios) ? c.entrega.servicios : []);
export const claveSeguido = (s) => claveServicio('', s).slice(1); // "Luz", "Otro|cable"

// Qué se puede seguir: lo configurado en la propiedad que existe y los servicios comunes sin configurar.
// Vienen marcados los que paga el inquilino (y los que ya se seguían).
export function serviciosParaSeguir(propiedad, contrato) {
  const seguidos = serviciosSeguidos(contrato);
  const todos = [...TIPOS_FIJOS.map((tipo) => ({ tipo })), ...serviciosDe(propiedad).filter((s) => s.tipo === 'Otro').map(({ tipo, nombre }) => ({ tipo, nombre }))];
  seguidos.filter((s) => !todos.some((t) => mismoServicio(t, s))).forEach((s) => todos.push(s));
  return todos.map((s) => {
    const conf = servicioDe(propiedad, s.tipo, s.nombre);
    const ya = seguidos.some((x) => mismoServicio(x, s));
    return { ...s, clave: claveSeguido(s), etiqueta: nombreServicio(s), ya, marcado: ya || (!contrato?.entrega && conf?.tiene === true && conf.paga === 'inquilino'), tiene: conf ? conf.tiene : null };
  }).filter((s) => s.tiene !== false || s.ya);
}

export function armarEntrega({ contrato, fecha, servicios, lecturas = {}, hoy }) {
  if (!esFecha(fecha)) throw new Error('Escribí la fecha de entrega de llaves como dd/mm/aaaa');
  if (contrato.inicio && fecha < contrato.inicio) throw new Error('La entrega de llaves no puede ser anterior al inicio del contrato');
  const antes = contrato.entrega;
  const leidas = {};
  CON_MEDIDOR.forEach((t) => { const n = lecturaValida(lecturas[t], `La lectura de ${t.toLowerCase()}`); if (n !== null) leidas[t] = n; });
  // lo que ya se seguía no se pierde: se cierra a mano, con motivo
  const elegidos = [...serviciosSeguidos(contrato)];
  servicios.forEach((s) => { if (!elegidos.some((x) => mismoServicio(x, s))) elegidos.push(s.tipo === 'Otro' ? { tipo: s.tipo, nombre: texto(s.nombre) } : { tipo: s.tipo }); });
  return { fecha, cargada: antes?.cargada || hoy, lecturas: leidas, servicios: elegidos, cerrados: antes?.cerrados || {} };
}

// Lo cargado en Carmencita sobre la entrega de este contrato (lo último de cada cosa), para proponerlo.
export function entregaDeCaso(eventos) {
  const { entrega, lecturas } = respuestasDeCaso(eventos);
  return {
    fecha: esFecha(entrega?.fecha) ? entrega.fecha : '',
    lecturas: Object.fromEntries(CON_MEDIDOR.map((t) => [t, texto(lecturas?.[t.toLowerCase()])]).filter(([, v]) => v)),
  };
}

// ---------- boletas de servicios (calculadora) ----------
// La deuda del inquilino que se fue nace con el id de su boleta: al anular una se anula la otra, en el mismo lote.
const PREFIJO = 'bs_';
export const idDeuda = (boletaServicioId) => PREFIJO + boletaServicioId;
export const boletaDeLaDeuda = (id) => (id.startsWith(PREFIJO) ? id.slice(PREFIJO.length) : null);
export const boletaServicioVigente = (b) => !b.anulado;
export const mesDeBoleta = (b) => (b.vencimiento || b.hasta).slice(0, 7);
// los días que cubre una boleta son los siguientes a "desde", hasta "hasta" inclusive
const cubreDia = (b, dia) => b.desde < dia && dia <= b.hasta;

// Cómo está un servicio en seguimiento: { cerrado, estado: 'esperando' | 'parte' | 'debe' | 'cerrado', texto, cerradoAMano }
export function estadoSeguido(contrato, s, { boletasServicios = [], boletas = [] }) {
  const nombre = nombreServicio(s).toLowerCase();
  const aMano = contrato.entrega?.cerrados?.[claveSeguido(s)];
  if (aMano) return { cerrado: true, estado: 'cerrado', cerradoAMano: aMano, texto: `Cerrado: ${aMano.motivo}` };
  const suyas = boletasServicios.filter((b) => b.contractId === contrato.id && mismoServicio(b, s) && boletaServicioVigente(b));
  const deEntrega = suyas.filter((b) => cubreDia(b, contrato.entrega.fecha));
  const partes = new Set(deEntrega.filter((b) => b.partes === 2).map((b) => b.parte));
  const completa = deEntrega.some((b) => b.partes !== 2) || partes.size === 2;
  // las que se cargaron a mano en "Agregar deuda" también son del inquilino
  const debe = boletas.some((b) => b.contractId === contrato.id && boletaPendiente(b) && (suyas.some((x) => idDeuda(x.id) === b.id) || (s.tipo !== 'Otro' && b.concepto === s.tipo)));
  if (!completa && partes.size === 1) return { cerrado: false, estado: 'parte', texto: `Esperando la parte ${partes.has(1) ? 2 : 1} de 2 de ${nombre}` };
  if (!completa) return { cerrado: false, estado: 'esperando', texto: `Esperando boleta de ${nombre}` };
  if (debe) return { cerrado: false, estado: 'debe', texto: `Falta que pague la boleta de ${nombre}` };
  return { cerrado: true, estado: 'cerrado', texto: 'Cerrado: boletas pagas' };
}
export const seguimientoDe = (c, datos) => (esFinalizado(c) && c.entrega ? serviciosSeguidos(c).map((s) => ({ ...s, clave: claveSeguido(s), ...estadoSeguido(c, s, datos) })) : []);
export const seguimientoAbierto = (c, datos) => seguimientoDe(c, datos).filter((s) => !s.cerrado);

// Hasta qué día los servicios fueron del inquilino. Un finalizado viejo sin entrega cargada: el día en que se finalizó.
export const finDeServicios = (c) => c?.entrega?.fecha || c?.finalizadoEl || null;
export const esFinalizadoConFecha = (c) => esFinalizado(c) && !!finDeServicios(c);

// ---------- mientras está desocupada ----------
// se dio de baja antes de empezar: nadie vivió ahí
export const noLlegoAEmpezar = (c) => esFinalizado(c) && !!c.finalizadoEl && !!c.inicio && c.finalizadoEl < c.inicio;
export const siguienteContrato = (contratos, c) => contratos.filter((x) => x.propertyId === c.propertyId && x.id !== c.id && x.inicio && x.inicio > (c.inicio || '') && !noLlegoAEmpezar(x))
  .sort((a, b) => a.inicio.localeCompare(b.inicio))[0] || null;

// Los servicios que pagaba el inquilino pasan al propietario desde el día siguiente a la entrega hasta que empieza otro
// contrato. No se avisa de meses anteriores al mes en que se cargó la entrega (no se inventan deudas viejas).
export function fijosDesocupada(propiedades, contratos) {
  return contratos.filter((c) => esFinalizado(c) && esFecha(c.entrega?.fecha)).flatMap((c) => {
    const pr = propiedades.find((p) => p.id === c.propertyId);
    if (!pr || pr.estado === 'Baja') return [];
    const nuevo = siguienteContrato(contratos, c);
    const hasta = nuevo ? sumarDias(nuevo.inicio, -1) : null;
    const primero = sumarDias(c.entrega.fecha, 1);
    const cargada = `${(c.entrega.cargada || c.entrega.fecha).slice(0, 7)}-01`;
    const desde = primero > cargada ? primero : cargada;
    if (hasta && hasta < desde) return [];
    const conf = serviciosDe(pr);
    const del = [...conf.filter((s) => s.tiene && s.paga === 'inquilino'), ...serviciosSeguidos(c).filter((s) => !conf.some((x) => mismoServicio(x, s)))];
    return del.map((s) => ({
      clave: claveServicio(pr.id, s), dia: diaValido(s.dia) || DIA_POR_DEFECTO, desde, ...(hasta ? { hasta } : {}),
      propertyId: pr.id, tipo: s.tipo, nombre: nombreServicio(s), nro: numeroDeCuenta(pr, s), desocupada: true,
    }));
  });
}

// Todo lo que hay para pagar: lo que paga siempre la inmobiliaria y lo de las desocupadas. Una boleta que se cargó y le
// tocó a un inquilino también resuelve su mes: no hay nada para pagar.
// También los gastos fijos de las cuentas de la familia (un pago deja su marca en `noVino`).
export function todoParaPagar({ propiedades, contratos, gastos, noVino, boletasServicios, familiares = [] }, hoy) {
  const listo = resueltos(gastos, noVino);
  boletasServicios.filter(boletaServicioVigente).forEach((b) => listo.add(claveMes(claveServicio(b.propertyId, b), mesDeBoleta(b))));
  return pendientesFijos([...fijosDePropiedades(propiedades), ...fijosDesocupada(propiedades, contratos), ...fijosDeFamilia(familiares)], listo, hoy);
}
