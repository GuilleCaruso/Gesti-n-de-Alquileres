// El resumen del día: lo que entró y salió por cuenta, y los tickets agrupados por carpeta. Sale de los tickets de ese día.
import { compararNumero } from './consultas.js';
import { nombreDe, momento } from './hoja-carpeta.js';
import { ordenarCuentas, saldoCuenta } from './caja.js';

const centavos = (n) => Math.round((Number(n) || 0) * 100);

// Lo deshecho se resta: un cobro cargado y deshecho el mismo día no entró. Si lo deshecho era de otro día, queda en menos.
// Un saldo inicial no es plata que entró.
const DE_SALDO = ['saldo', 'saldo-anular'];
export function totalesDelDia(tickets) {
  const filas = new Map();
  tickets.filter((t) => !DE_SALDO.includes(t.accion)).forEach((t) => t.plata.filter((p) => p.cuentaId && !p.sinCaja).forEach((p) => {
    const clave = `${p.cuentaId}|${p.moneda}`;
    const f = filas.get(clave) || { cuentaId: p.cuentaId, cuenta: p.cuenta, moneda: p.moneda, entro: 0, salio: 0 };
    f[p.sentido] += (t.deshace ? -1 : 1) * centavos(p.monto);
    filas.set(clave, f);
  }));
  return [...filas.values()].map((f) => ({ ...f, entro: f.entro / 100, salio: f.salio / 100, diferencia: (f.entro - f.salio) / 100 }))
    .sort((a, b) => a.moneda.localeCompare(b.moneda) || a.cuenta.localeCompare(b.cuenta, 'es'));
}

// Por N° de carpeta; después lo que es de varias a la vez y, al final, lo que no es de ninguna. Adentro, por hora.
export function porCarpeta(tickets, contratos) {
  const grupos = new Map();
  [...tickets].sort((a, b) => momento(a.en) - momento(b.en)).forEach((t) => {
    const clave = t.contratos.length > 1 ? 'varias' : t.contratos[0] || 'ninguna';
    if (!grupos.has(clave)) {
      const c = contratos.find((x) => x.id === clave);
      const numero = c?.numero || nombreDe(t, 'Contrato').replace(/^N° /, '');
      grupos.set(clave, { clave, numero, titulo: clave === 'varias' ? 'De varias carpetas a la vez' : clave === 'ninguna' ? 'Sin carpeta'
        : [`Carpeta N° ${numero || '—'}`, nombreDe(t, 'Propiedad'), nombreDe(t, 'Inquilino')].filter(Boolean).join(' · '), tickets: [] });
    }
    grupos.get(clave).tickets.push(t);
  });
  const lugar = (g) => ({ varias: 1, ninguna: 2 }[g.clave] || 0);
  return [...grupos.values()].sort((a, b) => lugar(a) - lugar(b) || compararNumero(a.numero, b.numero));
}

// "Efectivo que tiene que haber": todas las cajas en efectivo juntas, porque físicamente es una sola.
export const cuentasEnEfectivo = (cuentas) => ordenarCuentas(cuentas.filter((c) => c.efectivo && c.activa !== false));
export function efectivo(cuentas, movimientos) {
  return ['ARS', 'USD'].map((moneda) => {
    const suyas = cuentasEnEfectivo(cuentas).filter((c) => (c.moneda || 'ARS') === moneda).map((c) => ({ nombre: c.nombre, saldo: saldoCuenta(movimientos, c.id) }));
    return { moneda, cuentas: suyas, total: suyas.reduce((s, c) => s + centavos(c.saldo), 0) / 100 };
  }).filter((x) => x.cuentas.length);
}
