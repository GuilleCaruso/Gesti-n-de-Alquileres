// Página /resumen: cómo viene el negocio, en pocos números y de solo lectura. Las cuentas son las mismas que usa Inicio
// (acá no se calcula nada de plata); lo propio es la frase del mes, cuántos entraron y se fueron, y si los datos alcanzan.
import { resumenAbiertos, textoHace } from './arreglos.js';
import { noLlegoAEmpezar } from './cierre.js';
import { resumenCobros } from './cobranzas.js';
import { cobrosDelMes, contratoVencido, contratosPorVencer, deudas, estadoPropiedad, nombreCompleto } from './consultas.js';
import { money, periodoLabel, prevPeriodo } from './formato.js';
import { cobradoPorMes, contratosPorTerminar, honorariosDelMes, porcentajeCobrado } from './inicio.js';

const MAX = 5; // filas de cada lista antes de "Y N más"
export const nombreDelMes = (periodo) => periodoLabel(periodo).split(' ')[0];
const plural = (n, uno, varios) => (n === 1 ? uno : varios);
const meses = (n) => `${n} ${plural(n, 'mes', 'meses')}`;

// Hasta el día 10 todavía no se puede decir cómo viene: es cuando la mayoría paga.
export function comoViene(pagados, total, hoy) {
  if (Number(hoy.slice(8, 10)) <= 10) return 'recién empieza';
  const parte = total ? pagados / total : 1;
  return parte >= 0.95 ? 'viene muy bien' : parte >= 0.85 ? 'viene bien' : 'viene atrasado';
}

// Los cobros con fecha de ese mes: todos los que hicieron entrar honorarios tienen que tener su movimiento a la vista.
const cobrosConFecha = (pagos, periodo) => pagos.flatMap((p) => (p.cobros?.length ? p.cobros : p.pagado > 0 ? [{ fecha: p.fechaPago }] : []))
  .filter((c) => String(c.fecha || '').startsWith(periodo));

// `estricto`: tampoco alcanza si hay cobros sin movimiento (de antes de configurar la caja) o si no hay ninguno.
// Sin él, solo falta lo que está en una cuenta que esta persona no puede ver: Inicio tampoco cuenta los que no tienen movimiento.
export function honorariosCompletos(pagos, movimientos, periodo, estricto) {
  const vistos = new Set(movimientos.filter((m) => !m.anulado).map((m) => m.id));
  const cobros = cobrosConFecha(pagos, periodo);
  return (!estricto || cobros.length > 0) && cobros.every((c) => (c.movimientoId ? vistos.has(c.movimientoId) : !estricto));
}

// Entraron: contratos que empezaron este mes. Se fueron: los que se finalizaron este mes. Un contrato nuevo del mismo
// inquilino en la misma propiedad es una renovación, y uno dado de baja antes de empezar no se cuenta: no entró ni se fue nadie.
export function entraronYSeFueron(contratos, hoy) {
  const reales = contratos.filter((c) => !noLlegoAEmpezar(c));
  const esteMes = (f) => !!f && f.startsWith(hoy.slice(0, 7)) && f <= hoy;
  const otro = (c, cumple) => reales.some((x) => x.id !== c.id && x.propertyId === c.propertyId && x.tenantId === c.tenantId && cumple(x));
  return {
    entraron: reales.filter((c) => esteMes(c.inicio) && !otro(c, (x) => x.inicio < c.inicio)).length,
    seFueron: reales.filter((c) => c.estado !== 'Activo' && esteMes(c.finalizadoEl) && !otro(c, (x) => x.estado === 'Activo')).length,
  };
}

const lista = (filas, total, demas = '') => ({ total, filas: filas.slice(0, MAX), mas: total > MAX ? `Y ${total - MAX} más${demas}` : '' });

// Todo lo que muestra la página, ya listo para dibujar y para guardar en el teléfono (texto y números, nada más).
// `d`: { personas, propiedades, contratos, pagos, cargos, arreglos, movimientos }.
export function armarResumen(d, hoy) {
  const periodo = hoy.slice(0, 7);
  const anterior = prevPeriodo(periodo);
  const cobros = cobrosDelMes(d.contratos, d.pagos, periodo, hoy, d.cargos);
  const { pagados, falta } = resumenCobros(cobros, hoy);
  const debe = deudas(d.contratos, d.pagos, hoy, d.cargos);
  const dosMeses = debe.filter((x) => x.items.length >= 2).length;
  const abiertos = resumenAbiertos(d.arreglos, hoy, Infinity);
  const porVencer = contratosPorVencer(d.contratos, hoy);
  const vencidos = porVencer.filter((c) => contratoVencido(c, hoy)).length;
  const estados = d.propiedades.map((p) => estadoPropiedad(p, d.contratos));
  const direccion = (id) => d.propiedades.find((p) => p.id === id)?.direccion || 'Propiedad sin dirección';
  const restoDebe = debe.slice(MAX);
  const mesesResto = restoDebe[0]?.items.length;
  return {
    hoy,
    mes: { nombre: nombreDelMes(periodo), frase: comoViene(pagados, cobros.length, hoy), pagados, total: cobros.length, porcentaje: porcentajeCobrado(pagados, cobros.length), falta: falta.split(' + ') },
    honorarios: {
      mes: honorariosCompletos(d.pagos, d.movimientos, periodo, false) ? honorariosDelMes(d.movimientos, periodo) : null,
      anterior: honorariosCompletos(d.pagos, d.movimientos, anterior, true) ? { nombre: nombreDelMes(anterior).toLowerCase(), ...honorariosDelMes(d.movimientos, anterior) } : null,
    },
    deben: {
      detalle: dosMeses ? `${dosMeses} ${plural(dosMeses, 'debe', 'deben')} 2 meses o más` : 'Nadie debe más de 1 mes',
      ...lista(debe.map((x) => ({ titulo: nombreCompleto(d.personas.find((p) => p.id === x.contrato.tenantId)), detalle: `Debe ${meses(x.items.length)}`, monto: money(x.saldo, x.moneda) })), debe.length,
        restoDebe.every((x) => x.items.length === mesesResto) ? `, que ${plural(restoDebe.length, 'debe', 'deben')} ${meses(mesesResto)}` : ''),
    },
    arreglos: {
      otros: abiertos.pendientes + abiertos.enCurso - abiertos.urgentes,
      ...lista(abiertos.destacados.filter((a) => a.urgente).map((a) => ({ titulo: direccion(a.propertyId), detalle: `${a.descripcion} (avisado ${textoHace(a.dias)})` })), abiertos.urgentes),
    },
    contratos: {
      detalle: vencidos ? porVencer.length === 1 ? 'Ya venció' : `${vencidos} ya ${plural(vencidos, 'venció', 'vencieron')}` : 'En los próximos 60 días',
      ...lista(contratosPorTerminar({ contratos: d.contratos, propiedades: d.propiedades, hoy, max: MAX }).map((c) => ({ titulo: c.direccion, detalle: `${c.chip === 'Vencido' ? 'Venció' : 'Termina'} el ${c.fin}` })), porVencer.length),
    },
    propiedades: { alquiladas: estados.filter((e) => e === 'Alquilada').length, desocupadas: estados.filter((e) => e !== 'Alquilada' && e !== 'Baja').length, ...entraronYSeFueron(d.contratos, hoy) },
    porMes: cobradoPorMes(d.pagos, hoy, 6, d.contratos),
  };
}
