// N° de operación del comprobante en los cobros por transferencia (cobros[].operacion).
// Se busca solo entre los cobros vigentes: deshacer o revertir un cobro lo saca de la lista y libera el número.

// Sin espacios, guiones ni puntos, en mayúsculas.
export const normalizarOperacion = (texto) => String(texto || '').replace(/[\s.-]/g, '').toUpperCase();

// Sobre el número ya normalizado: solo letras y números, de 4 a 40.
export const operacionValida = (numero) => /^[A-Z0-9]{4,40}$/.test(numero);

// El primer cobro que ya tiene ese número: { contractId, periodo, firma? }, o null.
export function buscarOperacion(pagos, numero) {
  const pago = (pagos || []).find((p) => (p.cobros || []).some((x) => x.operacion === numero));
  return pago ? { contractId: pago.contractId, periodo: pago.periodo, ...(pago.firma ? { firma: pago.firma } : {}) } : null;
}

// El movimiento no copia el número (regla 8): se busca por movimientoId. { movimientoId: numero }
export const operacionesPorMovimiento = (pagos) => Object.fromEntries(
  (pagos || []).flatMap((p) => (p.cobros || []).filter((x) => x.movimientoId && x.operacion).map((x) => [x.movimientoId, x.operacion])),
);
