// Propietarios (docs/etapas-5-a-10.md, Etapa 7). El saldo no se guarda: se calcula desde los movimientos.

import { ordenarCuentas, porTitular } from './caja.js';
import { compararTexto, contratosActivos, contratoVigente } from './consultas.js';
import { cuentasVisibles, esAdmin } from './permisos.js';

// Lo que le suma o le resta al propietario. Las transferencias no cuentan porque no cambian el total.
// Ninguno de estos movimientos está en una cuenta solo del administrador: el empleado llega al mismo número.
const ORIGENES = ['cobro', 'gasto', 'arreglo', 'adelanto', 'deposito', 'ajusteHonorarios'];
const centavos = (n) => Math.round((n || 0) * 100);
const moneda = (x) => (x.moneda === 'USD' ? 'USD' : 'ARS');
const enPesos = (t) => ({ ARS: t.ARS / 100, USD: t.USD / 100 });

export const liquidacionVigente = (l) => l.estado !== 'Anulada' && !l.anulada;

// Su parte en cobros, gastos y arreglos no anulados, menos lo que ya se le pagó en liquidaciones.
export function saldoPropietario(ownerId, movimientos, liquidaciones = []) {
  const t = { ARS: 0, USD: 0 };
  movimientos.filter((m) => !m.anulado && ORIGENES.includes(m.origen?.tipo)).forEach((m) => {
    (m.reparto || []).filter((r) => r.titular === 'prop:' + ownerId).forEach((r) => { t[moneda(m)] += (m.tipo === 'egreso' ? -1 : 1) * centavos(r.monto); });
  });
  liquidaciones.filter((l) => l.ownerId === ownerId && liquidacionVigente(l))
    .forEach((l) => (l.pagos || []).forEach((p) => { t[moneda(p)] -= centavos(p.monto); }));
  return enPesos(t);
}

// En qué cuentas está su plata. El empleado ve las suyas y el resto junto, como "Otras cuentas".
export function saldoPorCuentas(ownerId, movimientos, cuentas, usuario, saldo) {
  const filas = ordenarCuentas(cuentasVisibles(cuentas, usuario)).map((c) => ({
    cuentaId: c.id, nombre: c.nombre, moneda: moneda(c), monto: porTitular(movimientos, c.id).find((f) => f.titular === 'prop:' + ownerId)?.monto || 0,
  })).filter((f) => f.monto !== 0);
  if (esAdmin(usuario)) return filas;
  ['ARS', 'USD'].forEach((m) => {
    const resto = centavos(saldo[m]) - filas.filter((f) => f.moneda === m).reduce((s, f) => s + centavos(f.monto), 0);
    if (resto) filas.push({ cuentaId: null, nombre: 'Otras cuentas', moneda: m, monto: resto / 100 });
  });
  return filas;
}

export const propiedadesDe = (ownerId, propiedades, contratos) =>
  propiedades.filter((p) => p.ownerId === ownerId).sort((a, b) => compararTexto(a.direccion, b.direccion))
    .map((propiedad) => ({ propiedad, contrato: contratoVigente(contratos, propiedad.id) }));

// Los que tienen el rol o una propiedad. Además, quien figura en un contrato activo o tiene saldo: no puede
// desaparecer plata por pagar. "Sin asignar" no es de nadie.
export function propietarios(personas, propiedades, contratos, movimientos, liquidaciones) {
  const duenos = new Set([...propiedades, ...contratosActivos(contratos)].map((x) => x.ownerId).filter(Boolean));
  return personas.map((persona) => ({ persona, saldo: saldoPropietario(persona.id, movimientos, liquidaciones) }))
    .filter(({ persona, saldo }) => (persona.roles || []).includes('Propietario') || duenos.has(persona.id) || saldo.ARS || saldo.USD)
    .map((x) => {
      const suyas = propiedadesDe(x.persona.id, propiedades, contratos);
      const alquiladas = suyas.filter((s) => s.contrato).length;
      return { ...x, total: suyas.length, alquiladas, vacias: suyas.length - alquiladas };
    });
}

const porNombre = (a, b) => compararTexto(a.persona.apellido, b.persona.apellido) || compararTexto(a.persona.nombre, b.persona.nombre);

export const ORDENES_PROPIETARIOS = [['nombre', 'Apellido'], ['saldo', 'Saldo a pagar'], ['propiedades', 'Cantidad de propiedades']];

export function ordenarPropietarios(lista, orden) {
  const claves = { saldo: (a, b) => b.saldo.ARS - a.saldo.ARS || b.saldo.USD - a.saldo.USD, propiedades: (a, b) => b.total - a.total };
  return lista.slice().sort((a, b) => (claves[orden]?.(a, b) || 0) || porNombre(a, b));
}

// El cobro usa el propietario del contrato y el gasto el de la propiedad: si no coinciden hay que corregirlo.
export const inconsistencias = (ownerId, contratos, propiedades) => contratosActivos(contratos)
  .map((contrato) => ({ contrato, propiedad: propiedades.find((p) => p.id === contrato.propertyId) }))
  .filter(({ contrato, propiedad }) => propiedad && (contrato.ownerId || null) !== (propiedad.ownerId || null)
    && (contrato.ownerId === ownerId || propiedad.ownerId === ownerId));
