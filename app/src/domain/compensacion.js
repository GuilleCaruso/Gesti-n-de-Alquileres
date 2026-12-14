// Compensación entre cuentas. Cuando a un propietario se le paga desde una cuenta donde no tenía esa plata, la cuenta
// que pagó puso plata de otros y en otra quedó plata suya que ya cobró. La compensación lo reasigna sin mover plata:
// lo suyo pasa a 0 (o deja de estar en negativo) y aparece el titular 'compensacion'. Positivo: esa cuenta le debe a
// otra; negativo: le deben. El saldo de cada cuenta no cambia (el movimiento es de monto 0).

import { ordenarCuentas, porTitular } from './caja.js';

export const COMPENSACION = 'compensacion';
// Las reglas revisan las compensaciones de una línea de a una al deshacerla (una por cuenta).
export const MAX_POR_LINEA = 8;

const centavos = (n) => Math.round((n || 0) * 100);
const moneda = (x) => (x.moneda === 'USD' ? 'USD' : 'ARS');
const mayorPrimero = (a, b) => b.monto - a.monto || a.id.localeCompare(b.id);

// Cruza lo que falta con lo que sobra, en orden: [{de, a, monto}] en centavos.
function cruzar(sobran, faltan) {
  const cruces = [];
  const s = sobran.map((x) => ({ ...x }));
  const f = faltan.map((x) => ({ ...x }));
  for (let i = 0, j = 0; i < s.length && j < f.length;) {
    const monto = Math.min(s[i].monto, f[j].monto);
    cruces.push({ de: s[i].id, a: f[j].id, monto });
    s[i].monto -= monto;
    f[j].monto -= monto;
    if (!s[i].monto) i++;
    if (!f[j].monto) j++;
  }
  return cruces;
}

// Las compensaciones de una línea de pago. `egreso` es {id, data}; `movimientos`, todo lo anterior a esa línea.
// Si el propietario queda en 0 en total, se llevan a 0 todas sus cuentas. Si todavía se le debe algo, solo se cubre
// el negativo que la línea dejó en la cuenta que pagó. Con una liquidación redondeada (`redondeo`, en centavos), queda
// saldada cuando su total es justo menos el redondeo: ese resto queda en una cuenta y las demás van a 0.
export function armarCompensaciones({ egreso, movimientos, cuentas, redondeo = 0 }) {
  const { data } = egreso;
  const titular = data.reparto[0].titular;
  const tiene = new Map();
  [...movimientos, data].filter((m) => !m.anulado && moneda(m) === moneda(data)).forEach((m) => {
    const suyo = (m.reparto || []).filter((r) => r.titular === titular).reduce((s, r) => s + centavos(r.monto), 0);
    if (suyo) tiene.set(m.cuentaId, (tiene.get(m.cuentaId) || 0) + (m.tipo === 'egreso' ? -suyo : suyo));
  });
  const todas = [...tiene].filter(([, c]) => c !== 0);
  const total = todas.reduce((s, [, c]) => s + c, 0);
  const enCero = total === 0 || (redondeo !== 0 && total === -redondeo);
  const faltan = todas.filter(([id, c]) => c < 0 && (enCero || id === data.cuentaId))
    .map(([id, c]) => ({ id, monto: enCero ? -c : Math.min(-c, centavos(data.monto)) })).sort(mayorPrimero);
  const sobran = todas.filter(([, c]) => c > 0).map(([id, c]) => ({ id, monto: c })).sort(mayorPrimero);
  const cambios = new Map();
  cruzar(sobran, faltan).forEach(({ de, a, monto }) => {
    cambios.set(de, (cambios.get(de) || 0) - monto);
    cambios.set(a, (cambios.get(a) || 0) + monto);
  });
  if (cambios.size > MAX_POR_LINEA) throw new Error(`Ese pago compensaría más de ${MAX_POR_LINEA} cuentas: pagá desde la cuenta donde tiene la plata o en partes`);
  return [...cambios].map(([cuentaId, c]) => {
    const cuenta = cuentas.find((x) => x.id === cuentaId);
    if (!cuenta) throw new Error('Falta una cuenta para anotar la compensación');
    return { id: `${egreso.id}-c-${cuentaId}`, data: {
      cuentaId, moneda: data.moneda, tipo: 'ingreso', monto: 0, fecha: data.fecha,
      reparto: [{ titular, monto: c / 100 }, { titular: COMPENSACION, monto: -c / 100 }],
      origen: { tipo: COMPENSACION, id: data.origen.id, pago: egreso.id, detalle: data.origen.detalle },
      soloAdmin: cuenta.soloAdmin, creadoPor: data.creadoPor,
    } };
  });
}

// "Cuánto le debe una cuenta a otra": [{de, a, monto, moneda}]. Con las cuentas que ve el usuario; lo que no cierra
// entre ellas va contra null ("Otras cuentas"). No se guarda: sale de lo que hay de 'compensacion' en cada una.
export function compensacionEntreCuentas(cuentas, movimientos) {
  const saldos = ordenarCuentas(cuentas).map((c) => ({ id: c.id, moneda: moneda(c), c: centavos(porTitular(movimientos, c.id).find((f) => f.titular === COMPENSACION)?.monto) }));
  return ['ARS', 'USD'].flatMap((mon) => {
    const suyas = saldos.filter((s) => s.moneda === mon && s.c !== 0);
    const deben = suyas.filter((s) => s.c > 0).map((s) => ({ id: s.id, monto: s.c }));
    const cobran = suyas.filter((s) => s.c < 0).map((s) => ({ id: s.id, monto: -s.c }));
    const resto = suyas.reduce((t, s) => t + s.c, 0);
    if (resto > 0) cobran.push({ id: null, monto: resto });
    if (resto < 0) deben.push({ id: null, monto: -resto });
    return cruzar(deben, cobran).map((x) => ({ ...x, monto: x.monto / 100, moneda: mon }));
  });
}
