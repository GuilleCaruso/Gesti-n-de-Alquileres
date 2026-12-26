// Reactivar un contrato finalizado por error: cuándo no se puede, qué deuda va a figurar y qué se guarda para deshacerlo.
// La deuda no se calcula acá: es la de Deudores, sobre el contrato tal como va a quedar.
import { boletaPendiente, esFinalizado, etiquetaBoleta } from './boletas-finalizados.js';
import { sumarDias } from './caru.js';
import { boletaServicioVigente, finDeServicios, noLlegoAEmpezar } from './cierre.js';
import { textoBoletaServicio } from './calculadora.js';
import { cobrosDelMes, contratoVigente, deudaDesde, deudas, mesesDeudaPosibles, saldoCobro } from './consultas.js';

// Lo que cambia al reactivar. Se guarda como estaba en `reactivado.antes`: es el registro, y con eso se deshace.
export const CAMPOS_REACTIVAR = ['estado', 'finalizadoEl', 'finalizadoFirma', 'entrega', 'deudaDesde', 'deudaCerrada', 'reactivado'];
export const antesDeReactivar = (c) => Object.fromEntries(CAMPOS_REACTIVAR.filter((k) => c[k] !== undefined).map((k) => [k, c[k]]));
export const contratoReactivado = (c, desde) => ({ ...Object.fromEntries(Object.entries(c).filter(([k]) => !CAMPOS_REACTIVAR.includes(k))), estado: 'Activo', deudaDesde: desde });

// Boletas repartidas contando con que este inquilino ya se había ido. Las que lo tomaron como "nuevo inquilino" siguen bien.
function repartidasDesdeElCierre(c, boletasServicios) {
  const fin = noLlegoAEmpezar(c) ? sumarDias(c.inicio, -1) : finDeServicios(c);
  return boletasServicios.filter((b) => b.propertyId === c.propertyId && boletaServicioVigente(b)
    && (b.contractId === c.id || (b.contratoNuevoId !== c.id && !!fin && b.hasta > fin)));
}

// Por qué no se puede reactivar (vacío = se puede). `contratos` y `boletasServicios`: los de la propiedad; `boletas`: las del contrato.
export function motivosNoReactivar(c, { propiedad, contratos, boletas, boletasServicios }) {
  if (!esFinalizado(c)) return ['El contrato ya no está finalizado.'];
  const motivos = [];
  if (!propiedad || propiedad.estado === 'Baja') motivos.push('La propiedad está dada de baja.');
  const otro = contratoVigente(contratos.filter((x) => x.id !== c.id), c.propertyId);
  if (otro) motivos.push(`La propiedad ya tiene otro contrato activo${otro.numero ? `, el N° ${otro.numero}` : ''}.`);
  const debe = boletas.filter((b) => b.contractId === c.id && boletaPendiente(b));
  if (debe.length) motivos.push(`Tiene deudas pendientes en Deudores → "Ya se fueron": ${debe.map(etiquetaBoleta).join('; ')}. Marcalas pagadas o anulalas primero.`);
  const repartidas = repartidasDesdeElCierre(c, boletasServicios);
  if (repartidas.length) {
    motivos.push(`Hay boletas de servicios repartidas desde que se cerró: ${repartidas.map(textoBoletaServicio).join('; ')}. Anulalas primero, en Deudores, en Gastos o en la ficha de la propiedad, según a quién le tocaron.`);
  }
  return motivos;
}

// "Controlar deuda desde": el mes actual, o el de inicio si todavía no empezó.
export function mesesParaReactivar(c, hoy) {
  const mes = hoy.slice(0, 7);
  const opciones = mesesDeudaPosibles(c.inicio, deudaDesde(c, hoy), hoy);
  return { opciones, valor: opciones.includes(mes) ? mes : opciones[0] };
}

// Lo que va a figurar al reactivar. `items`: la deuda de Deudores; `porVencer`: el mes actual, si todavía no venció;
// `dejan`: lo que hoy figura como deuda y deja de figurar, por ser anterior al mes elegido.
// `pagos`, `gastos` y `arreglos`: los del contrato, leídos del servidor.
export function deudaAlReactivar(c, desde, { pagos, gastos, arreglos }, hoy) {
  const nuevo = contratoReactivado(c, desde);
  const cargos = { gastos, arreglos };
  const mes = hoy.slice(0, 7);
  const deuda = deudas([nuevo], pagos, hoy, cargos)[0];
  const items = deuda?.items || [];
  const esta = (periodo) => items.some((i) => i.periodo === periodo);
  const actual = desde <= mes && !esta(mes) ? cobrosDelMes([nuevo], pagos, mes, hoy, cargos)[0] : null;
  return {
    moneda: c.moneda || 'ARS', items, saldo: deuda?.saldo || 0,
    porVencer: actual && actual.estado !== 'Pagado' && saldoCobro(actual) > 0 ? { periodo: mes, saldo: saldoCobro(actual), vencimiento: actual.vencimiento } : null,
    dejan: (deudas([c], pagos, hoy, cargos)[0]?.items || []).filter((i) => !esta(i.periodo)),
  };
}
