// Calculadora de boletas: cuántos días (y cuánto, como guía) le toca a cada uno. La boleta va entera a uno solo.
// Los días del período son "hasta" menos "desde": del 17/11 al 16/12 son 29. El inquilino paga el día de la entrega.
import { boletaServicioVigente, esFinalizadoConFecha, noLlegoAEmpezar, siguienteContrato } from './cierre.js';
import { exacto, isoATexto } from './formato.js';
import { claveServicio, mismoServicio, nombreServicio } from './servicios.js';

const DIA = 86400000;
const dias = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DIA);
const cent = (n) => Math.round((Number(n) || 0) * 100);
const entre = (n, max) => Math.min(Math.max(n, 0), max);

export const QUIENES = { anterior: 'Inquilino que se fue', propietario: 'Propietario (desocupada)', nuevo: 'Nuevo inquilino' };

// Reparte centavos según los pesos, sin perder ni sumar ninguno (lo que sobra va a los restos más grandes).
export function repartirCentavos(total, pesos) {
  const suma = pesos.reduce((s, p) => s + p, 0);
  if (!(suma > 0)) return pesos.map(() => 0);
  const justos = pesos.map((p) => (total * p) / suma);
  const partes = justos.map(Math.floor);
  const orden = justos.map((v, i) => [v - partes[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let falta = total - partes.reduce((s, p) => s + p, 0), k = 0; falta > 0; falta--, k++) partes[orden[k % orden.length][1]] += 1;
  return partes;
}

// De quién es cada tramo: el último contrato terminado que alcanza el período y el que empezó después.
export function contratosDeBoleta(contratos, propertyId, hasta, contractId = null) {
  const suyos = contratos.filter((c) => c.propertyId === propertyId && !noLlegoAEmpezar(c));
  const anterior = contractId ? suyos.find((c) => c.id === contractId) || null
    : suyos.filter((c) => esFinalizadoConFecha(c) && (!hasta || (c.inicio || '') <= hasta)).sort((a, b) => (b.inicio || '').localeCompare(a.inicio || ''))[0] || null;
  const siguiente = anterior ? siguienteContrato(contratos, anterior)
    : suyos.filter((c) => c.estado === 'Activo')[0] || null;
  return { anterior, nuevo: siguiente && (!hasta || siguiente.inicio <= hasta) ? siguiente : null };
}

export function calcular({ desde, hasta, total, deudaAnterior = 0, incluida = false, entrega = null, inicioNuevo = null, lecturas = null }) {
  if (!desde || !hasta) throw new Error('Escribí desde y hasta cuándo es la boleta');
  const D = dias(desde, hasta);
  if (D <= 0) throw new Error('"Hasta" tiene que ser posterior a "Desde"');
  if (D > 400) throw new Error('El período es de más de un año: revisá las fechas');
  const t = cent(total);
  if (!(t > 0)) throw new Error('Escribí el total de la boleta');
  const deuda = cent(deudaAnterior);
  if (deuda < 0) throw new Error('La deuda anterior no puede ser negativa');
  if (incluida && deuda >= t) throw new Error('La deuda anterior incluida tiene que ser menor que el total');
  const periodo = t - (incluida ? deuda : 0);
  const anterior = entrega ? entre(dias(desde, entrega), D) : 0;
  const nuevo = inicioNuevo ? entre(dias(inicioNuevo, hasta) + 1, D - anterior) : 0;
  const pesos = [anterior, D - anterior - nuevo, nuevo];
  const claves = ['anterior', 'propietario', 'nuevo'];
  const armar = (partes) => claves.map((quien, i) => ({ quien, dias: pesos[i], monto: partes[i] / 100 }));
  const tramos = armar(repartirCentavos(periodo, pesos));
  // por consumo: lo que marcó el medidor hasta la entrega; el resto, por días entre el propietario y el nuevo inquilino
  let consumo = null;
  if (lecturas && anterior > 0 && [lecturas.desde, lecturas.entrega, lecturas.hasta].every((n) => typeof n === 'number')) {
    if (lecturas.entrega < lecturas.desde || lecturas.hasta < lecturas.entrega) throw new Error('Las lecturas del medidor tienen que ir de menor a mayor');
    const suyo = lecturas.entrega - lecturas.desde;
    const resto = lecturas.hasta - lecturas.entrega;
    if (suyo + resto > 0 && (resto === 0 || pesos[1] + pesos[2] > 0)) {
      const [a, b] = repartirCentavos(periodo, [suyo, resto]);
      const [p, n] = resto ? repartirCentavos(b, [pesos[1], pesos[2]]) : [0, 0];
      consumo = armar([a, p, n]);
    }
  }
  const mayor = Math.max(...pesos);
  return { dias: D, periodo: periodo / 100, deudaIncluida: incluida ? deuda / 100 : 0, tramos, consumo, sugerido: claves[pesos.indexOf(mayor)] };
}

// La misma boleta ya cargada: servicio, propiedad, período y parte. Una completa choca con cualquiera de sus partes.
const mismoPeriodo = (a, b) => a.propertyId === b.propertyId && mismoServicio(a, b) && a.desde === b.desde && a.hasta === b.hasta;
const mismaBoleta = (a, b) => mismoPeriodo(a, b) && (a.parte || 0) === (b.parte || 0);
export const boletaRepetida = (nueva, boletasServicios) => boletasServicios.find((b) => boletaServicioVigente(b) && (mismaBoleta(b, nueva) || (mismoPeriodo(b, nueva) && (!b.parte || !nueva.parte)))) || null;
// El id sale de la boleta: si dos personas cargan la misma a la vez, la base rechaza la segunda. Las anuladas corren el número.
export const idBoletaServicio = (b, boletasServicios) => encodeURIComponent([claveServicio(b.propertyId, b), b.desde, b.hasta, b.parte || 0, boletasServicios.filter((x) => mismaBoleta(x, b)).length].join('_'));

export const textoParte = (b) => (b.partes === 2 ? ` (${b.parte} de 2)` : '');
export const textoBoletaServicio = (b) => `${nombreServicio(b)} del ${isoATexto(b.desde)} al ${isoATexto(b.hasta)}${textoParte(b)}`;

// Lo que se guarda de la boleta. `quien`: a quién va entera.
export function armarBoletaServicio({ propiedad, servicio, desde, hasta, vencimiento, total, deudaAnterior, incluida, parte, lecturas, quien, anterior, nuevo, lecturaEntrega }) {
  if (!propiedad) throw new Error('Elegí la propiedad');
  if (!servicio?.tipo) throw new Error('Elegí el servicio');
  if (!QUIENES[quien]) throw new Error('Elegí a quién va la boleta');
  if (quien === 'anterior' && !anterior) throw new Error('No hay un contrato finalizado al que cargársela');
  if (quien === 'nuevo' && !nuevo) throw new Error('No hay un contrato nuevo que empiece antes de que termine la boleta');
  if (quien === 'propietario' && !propiedad.ownerId) throw new Error('La propiedad no tiene propietario cargado');
  const deuda = cent(deudaAnterior) / 100;
  const leidas = Object.fromEntries(Object.entries({ desde: lecturas?.desde, entrega: lecturaEntrega, hasta: lecturas?.hasta }).filter(([, v]) => typeof v === 'number'));
  return {
    propertyId: propiedad.id, contractId: anterior?.id || null, contratoNuevoId: nuevo?.id || null, tipo: servicio.tipo, ...(servicio.tipo === 'Otro' ? { nombre: nombreServicio(servicio) } : {}),
    desde, hasta, vencimiento: vencimiento || null, total: cent(total) / 100, deudaAnterior: deuda, incluida: deuda > 0 && !!incluida,
    ...(parte ? { parte, partes: 2 } : {}), ...(Object.keys(leidas).length ? { lecturas: leidas } : {}), quien,
  };
}

// La deuda del inquilino que se fue, con la forma de "Boletas de contratos finalizados" (que no tiene Inmobiliario ni "Otro" con nombre).
const CONCEPTOS = ['Luz', 'Gas', 'Agua', 'Municipal', 'Expensas'];
export function boletaParaAnterior(b) {
  const propio = CONCEPTOS.includes(b.tipo);
  const [de, a] = [b.desde.slice(0, 7), b.hasta.slice(0, 7)];
  const detalle = [propio ? '' : nombreServicio(b), `del ${isoATexto(b.desde)} al ${isoATexto(b.hasta)}${textoParte(b)}`, b.vencimiento ? `vence ${isoATexto(b.vencimiento)}` : ''].filter(Boolean).join(', ');
  return { contractId: b.contractId, concepto: propio ? b.tipo : 'Otro', periodoDesde: de, periodoHasta: a === de ? null : a, monto: b.total, moneda: 'ARS', detalle };
}

export const avisoDeudaAnterior = (b) => (b.quien !== 'anterior' && b.incluida && b.deudaAnterior > 0
  ? `La boleta trae ${exacto(b.deudaAnterior, 'ARS')} de deuda anterior incluida: puede ser del inquilino anterior.` : '');

export function mensajeNuevoInquilino({ nombre = '', direccion = '', b }) {
  return `Hola ${nombre}! Te escribimos de Caruso Propiedades. Te toca pagar la boleta de ${nombreServicio(b).toLowerCase()} de ${direccion}, del ${isoATexto(b.desde)} al ${isoATexto(b.hasta)}${textoParte(b)}: ${exacto(b.total, 'ARS')}${b.vencimiento ? `, vence el ${isoATexto(b.vencimiento)}` : ''}. Cuando la pagues, por favor envianos el comprobante. Cualquier consulta, quedamos a disposición.`;
}
