// Adelantos de alquileres sin cobrar: la inmobiliaria le paga al propietario un mes que el inquilino todavía debe.
// Es un movimiento de monto 0 (no entra plata): la parte del propietario sube y el titular 'adelantos' ("Gastos
// absorbidos por la inmobiliaria") queda en negativo. Cuando el inquilino paga ese mes, esa parte del cobro va a
// 'adelantos' y no al propietario. El estado (pendiente o recuperado) no se guarda: sale de los cobros.

import { ordenarCuentas, repartoConCargos } from './caja.js';
import { iniciarCaso } from './caru.js';
import { parteDeCargos } from './cargos.js';
import { cobrosDelMes, deudas, nombreCompleto } from './consultas.js';
import { money, periodoLabel } from './formato.js';
import { numeroTexto } from './liquidaciones.js';
import { pagoBase, sumaCargos } from './negocio.js';
import { esAdmin } from './permisos.js';

export const ADELANTOS = 'adelantos';
// Por liquidación: es lo que la prueba de reglas asegura que entra en un solo lote.
export const MAX_ADELANTOS = 24;
const centavos = (n) => Math.round((n || 0) * 100);
const moneda = (x) => (x.moneda === 'USD' ? 'USD' : 'ARS');
const vigentes = (adelantos) => (adelantos || []).filter((m) => !m.anulado);
const delDueno = (m) => (m.reparto || []).find((r) => r.titular.startsWith('prop:'));

// Lo que los cobros de ese mes ya devolvieron, en centavos.
const devuelto = (contractId, periodo, pagos) => (pagos.find((p) => p.contractId === contractId && p.periodo === periodo)?.cobros || [])
  .reduce((s, x) => s + centavos(x.adelanto), 0);

export function pendienteDeRecuperar(contractId, periodo, adelantos, pagos) {
  const suyos = vigentes(adelantos).filter((m) => m.contractId === contractId && m.periodo === periodo);
  if (!suyos.length) return 0;
  const adelantado = suyos.reduce((s, m) => s + centavos(delDueno(m)?.monto), 0);
  return Math.max(0, adelantado - devuelto(contractId, periodo, pagos)) / 100;
}

// Los meses adeudados (lo mismo que Deudores) de los contratos de ese propietario, con lo que recibiría por cada uno:
// lo mismo que si el inquilino pagara ahora todo lo que falta.
// Si un contrato no se puede calcular (por ejemplo, honorarios fijos con un cobro previo en una cuenta solo del
// administrador que el empleado no ve), se omite ese contrato y se informa cuál es, sin cortar los demás.
export function evaluarCandidatos({ ownerId, contratos, pagos, cargos, personas, movimientos, adelantos, hoy }) {
  const yaAdelantados = new Set(vigentes(adelantos).map((m) => `${m.contractId}_${m.periodo}`));
  const disponibles = [];
  const omitidos = [];
  for (const { contrato, items } of deudas(contratos.filter((c) => c.ownerId === ownerId), pagos, hoy, cargos)) {
    const pendientes = items.filter((item) => !yaAdelantados.has(`${contrato.id}_${item.periodo}`));
    if (!pendientes.length) continue;
    const inquilino = nombreCompleto(personas.find((x) => x.id === contrato.tenantId));
    try {
      const calculados = pendientes.map((item) => {
        const p = cobrosDelMes([contrato], pagos.filter((x) => x.contractId === contrato.id), item.periodo, hoy, cargos)[0];
        if (!p) throw new Error('No se pudo armar el cobro del mes');
        const aCargos = parteDeCargos({ monto: item.saldo, base: pagoBase(p), cargos: sumaCargos(p), pagadoYa: item.pagado, cobros: p.cobros });
        const reparto = repartoConCargos(contrato, p.cobros || [], movimientos, item.saldo, aCargos, p.cargos);
        const recibe = reparto.find((r) => r.titular === 'prop:' + ownerId)?.monto || 0;
        const conHonorarios = reparto.some((r) => r.titular === 'honorarios');
        return {
          clave: `${contrato.id}_${item.periodo}`, contrato, periodo: item.periodo, saldo: item.saldo, moneda: moneda(contrato), recibe,
          detalle: `Adelanto – ${inquilino} – ${periodoLabel(item.periodo)} (no cobrado)${conHonorarios ? ' · honorarios ya descontados' : ''}`,
        };
      }).filter((c) => c.recibe > 0);
      disponibles.push(...calculados);
    } catch (e) {
      omitidos.push({ contrato, inquilino, motivo: e.message || 'No se pudo calcular el adelanto' });
    }
  }
  disponibles.sort((a, b) => a.periodo.localeCompare(b.periodo) || a.contrato.id.localeCompare(b.contrato.id));
  return { disponibles, omitidos };
}

export const candidatos = (params) => evaluarCandidatos(params).disponibles;

// Aviso claro con qué contrato(s) quedaron afuera de la lista de adelantos.
export function textoOmitidosAdelanto(omitidos, propiedades = []) {
  if (!omitidos?.length) return '';
  const etiqueta = ({ contrato, inquilino }) => {
    const dir = propiedades.find((x) => x.id === contrato.propertyId)?.direccion;
    const num = contrato.numero ? `N° ${contrato.numero}` : '';
    const ref = dir || (inquilino && inquilino !== '—' ? inquilino : '');
    return num && ref ? `${num} (${ref})` : num || ref || contrato.id;
  };
  if (omitidos.length === 1) return `No se pudo calcular el adelanto del contrato ${etiqueta(omitidos[0])}: no figura en la lista de adelantos.`;
  return `No se pudo calcular el adelanto de estos contratos: ${omitidos.map(etiqueta).join(', ')}. No figuran en la lista de adelantos.`;
}

// En qué cuenta queda anotado (no sale plata de ahí): un banco o billetera que todos ven.
export const cuentaDeAdelanto = (cuentas, mon) =>
  ordenarCuentas(cuentas.filter((c) => c.activa !== false && !c.soloAdmin && !c.efectivo && moneda(c) === mon))[0] || null;

// Los movimientos de los meses elegidos: [{id, data}]. Se guardan junto con la liquidación.
export function armarAdelantos({ elegidos, liquidacionId, ownerId, cuentas, usuario, fecha }) {
  if (elegidos.length > MAX_ADELANTOS) throw new Error(`Se pueden adelantar hasta ${MAX_ADELANTOS} meses por liquidación. Destildá algunos.`);
  return elegidos.map((e) => {
    const cuenta = cuentaDeAdelanto(cuentas, e.moneda);
    if (!cuenta) throw new Error('Para adelantar hace falta una cuenta de banco o billetera activa en esa moneda, que no sea solo del administrador');
    return { id: `adel-${liquidacionId}-${e.clave}`, data: {
      cuentaId: cuenta.id, moneda: e.moneda, tipo: 'ingreso', monto: 0, fecha,
      reparto: [{ titular: 'prop:' + ownerId, monto: e.recibe }, { titular: ADELANTOS, monto: -e.recibe }],
      origen: { tipo: 'adelanto', id: liquidacionId, detalle: e.detalle },
      propertyId: e.contrato.propertyId || null, contractId: e.contrato.id, periodo: e.periodo, soloAdmin: false, creadoPor: usuario.uid,
    } };
  });
}

// Cuando adelanta un empleado, el administrador se entera por una tarea de Carmencita que solo se marca "Visto".
// Una por liquidación, con id fijo, y se guarda en el mismo lote. Si adelanta el administrador no hay tarea.
export function avisoParaElAdmin({ adelantos, liquidacionId, ownerId, usuario, usuarios, personas, contratos, hoy }) {
  if (!adelantos.length || esAdmin(usuario)) return null;
  const nombre = (id) => nombreCompleto(personas.find((x) => x.id === id));
  const total = {};
  adelantos.forEach(({ data }) => { total[data.moneda] = (total[data.moneda] || 0) + centavos(delDueno(data).monto); });
  const meses = adelantos.map(({ data }) => `${nombre(contratos.find((c) => c.id === data.contractId)?.tenantId)}, ${periodoLabel(data.periodo)}`);
  const texto = `${usuario.nombre} adelantó ${Object.entries(total).map(([mon, v]) => money(v / 100, mon)).join(' + ')} a ${nombre(ownerId)} (${meses.join('; ')})`;
  const flujo = {
    id: 'adelanto', nombre: 'Alquiler adelantado', activo: true, soloAdmin: false, version: 1,
    pasos: [{
      id: 'visto', titulo: 'Alquiler adelantado', pregunta: texto, tipo: 'opciones', responsable: { tipo: 'admin' }, plazo: { dias: 0 },
      opciones: [{ valor: 'Visto', destino: { accion: 'terminar', resultado: 'Visto' } }],
      enlace: { modulo: 'propietarios', id: ownerId, liquidacion: liquidacionId },
    }],
  };
  const casoId = 'adel_' + liquidacionId;
  const { caso, tarea } = iniciarCaso({
    flujo, casoId, titulo: `Adelanto – ${nombre(ownerId)} (liquidación ${numeroTexto(Number(liquidacionId))})`,
    origen: { tipo: 'adelanto', id: liquidacionId }, usuario, usuarios, hoy,
  });
  return { casoId, caso, tarea };
}

// El detalle de "Gastos absorbidos": un renglón por adelanto vigente, del más nuevo al más viejo.
export function detalleAdelantos({ adelantos, pagos, contratos }) {
  return vigentes(adelantos).map((m) => {
    const monto = delDueno(m)?.monto || 0;
    const recuperado = Math.min(centavos(monto), devuelto(m.contractId, m.periodo, pagos)) / 100;
    return {
      id: m.id, ownerId: (delDueno(m)?.titular || '').slice(5), tenantId: contratos.find((c) => c.id === m.contractId)?.tenantId || null,
      contractId: m.contractId, periodo: m.periodo, moneda: moneda(m), monto, recuperado, fecha: m.fecha, liquidacion: m.origen.id,
      estado: recuperado >= monto ? 'Recuperado' : recuperado > 0 ? 'Recuperado en parte' : 'Pendiente',
    };
  }).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || a.id.localeCompare(b.id));
}

// ¿Ya volvió algo de los adelantos de esta liquidación? Entonces no se anula sin deshacer antes esos cobros.
export const recuperacionIniciada = (l, datos) => detalleAdelantos(datos).some((a) => a.liquidacion === l.id && a.recuperado > 0);

export const observacion = (a) => `Adelantado al propietario el ${a.fecha.slice(8, 10)}/${a.fecha.slice(5, 7)} (liquidación ${numeroTexto(Number(a.liquidacion))})`;
