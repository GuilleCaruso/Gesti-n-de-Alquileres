// Deshacer un cobro: con qué importes vuelve el mes y qué vuelve en el contrato. No lee ni escribe la base.
// Cada cobro anota lo que había antes: `importeAntes`, `expensasAntes` y `serviciosAntes` del mes y, si cambió lo que el
// contrato trae todos los meses, `contratoAntes` y `contratoDespues`.
import { conCargos } from './cargos.js';
import { importesDe, importesDelContrato, mismosImportes } from './consultas.js';
import { resumenPago } from './firma.js';
import { pagoTotal } from './negocio.js';

const centavos = (n) => Math.round((n || 0) * 100);
export const fijosDe = (c) => ({ expensas: c?.expensas || { aplica: false, monto: 0 }, serviciosMes: c?.serviciosMes || 0 });
const expensasDe = (f) => (f.expensas?.aplica ? f.expensas.monto : 0);
export const mismosFijos = (a, b) => centavos(expensasDe(a)) === centavos(expensasDe(b)) && centavos(a.serviciosMes) === centavos(b.serviciosMes);

// Lo que se anota en un cobro nuevo. `previo`: el mes antes de cobrar; `fijos`: lo que pasa al contrato, si pasa.
export function loDeAntes(previo, contrato, fijos) {
  const { importe, expensas, servicios } = importesDe(previo);
  return { importeAntes: importe, expensasAntes: expensas, serviciosAntes: servicios, ...(fijos ? { contratoAntes: fijosDe(contrato), contratoDespues: fijos } : {}) };
}

// Las expensas y servicios del contrato al quitar esos cobros, del último hacia atrás. Lo que alguien cambió después no se pisa.
export function contratoAlDeshacer(quitados, contrato) {
  if (!contrato) return { cambios: null, conflicto: false };
  const ahora = fijosDe(contrato);
  let fijos = ahora;
  for (const x of quitados.slice().reverse()) {
    if (!x.contratoDespues || mismosFijos(fijos, x.contratoAntes)) continue;
    if (!mismosFijos(fijos, x.contratoDespues)) return { cambios: mismosFijos(fijos, ahora) ? null : fijos, conflicto: true };
    fijos = x.contratoAntes;
  }
  return { cambios: mismosFijos(fijos, ahora) ? null : fijos, conflicto: false };
}

// Cómo queda el mes si se dejan los primeros `queda` cobros. `pago`: como está en la base; `cargos`: { gastos, arreglos }.
// `elegir`: algún cobro es de antes de que se anotara lo que había y el contrato dice otra cosa: decide quien lo deshace.
export function alDeshacer({ pago, contrato, cargos, queda, hoy }) {
  const cobros = pago.cobros || [];
  let antes = importesDe(pago);
  let conocido = cobros.length > 0;
  for (const x of cobros.slice(queda).reverse()) {
    if (x.expensasAntes !== undefined) {
      antes = { importe: x.importeAntes, expensas: x.expensasAntes, servicios: x.serviciosAntes };
      conocido = true;
    } else if (x.cuentaCorriente) antes = { ...antes, importe: x.importeAntes ?? antes.importe }; // solo podía cambiar el alquiler, y lo anotaba
    else if (!x.firma) conocido = false;
  }
  const delContrato = importesDelContrato(contrato, { ...pago, ...antes }, hoy);
  const como = (importes) => {
    const mes = conCargos({ ...pago, ...importes }, cargos);
    const resumen = resumenPago(mes, cobros.slice(0, queda));
    return { pago: { ...resumen, ...importes }, debe: Math.max(0, centavos(pagoTotal(mes)) - centavos(resumen.pagado)) / 100, cargos: mes.cargos || [] };
  };
  return {
    antes: como(antes),
    delContrato: delContrato && como(delContrato),
    elegir: !conocido && !!delContrato && !mismosImportes(antes, delContrato),
    contrato: contratoAlDeshacer(cobros.slice(queda), contrato),
  };
}
