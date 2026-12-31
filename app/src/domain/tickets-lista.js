// Lo que muestra la pantalla Tickets: qué se pide a la base según la dirección, y cómo se lee cada ticket.
import { coincide } from './busqueda.js';
import { exacto, isoATexto, periodoLabel } from './formato.js';
import { fechaHoraArgentina } from './hoy.js';
import { esAdmin } from './permisos.js';
import { nombreTrabajo } from './tickets.js';

export const diasAntes = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
const DIAS_AL_BUSCAR = 30;
const dia = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');

// `params`: por (uid o 'todos'), tr (trabajo), desde y hasta (día, o 'todo'), plata, q.
// Sin elegir nada: el empleado ve su día y el administrador todo. Al buscar, los últimos 30 días de todos: quien busca
// una dirección no la quiere solo entre lo que cargó hoy.
export function filtrosDe(params, perfil, hoy) {
  const q = (params.get('q') || '').trim();
  const [por, desde, hasta] = ['por', 'desde', 'hasta'].map((k) => params.get(k) || '');
  const suDia = !q && !esAdmin(perfil);
  return {
    q, trabajo: params.get('tr') || '', plata: params.get('plata') === '1',
    por: por === 'todos' ? '' : por || (suDia ? perfil.uid : ''),
    desde: dia(desde) || (desde ? '' : q ? diasAntes(dia(hasta) || hoy, DIAS_AL_BUSCAR) : suDia ? hoy : ''),
    hasta: dia(hasta) || (suDia && !desde ? hoy : ''),
  };
}
export const esMiDia = (f, perfil, hoy) => f.por === perfil.uid && f.desde === hoy && f.hasta === hoy && !f.q && !f.trabajo && !f.plata;

export const textoFechas = ({ desde, hasta }, hoy) => {
  if (desde && desde === hasta) return desde === hoy ? 'hoy' : `el ${isoATexto(desde)}`;
  if (desde && hasta) return `del ${isoATexto(desde)} al ${isoATexto(hasta)}`;
  return desde ? `desde el ${isoATexto(desde)}` : hasta ? `hasta el ${isoATexto(hasta)}` : 'en todas las fechas';
};

export const textoPlata = (p) => `${p.sentido === 'salio' ? 'Salió' : 'Entró'} ${exacto(p.monto, p.moneda)} ${p.sentido === 'salio' ? 'de' : 'en'} ${p.cuenta}`;
// El importe de la lista: uno por moneda; de una cuenta a otra es la misma plata, no el doble.
export function importesDe(t) {
  const lados = { entro: {}, salio: {} };
  t.plata.forEach((p) => { lados[p.sentido][p.moneda] = (lados[p.sentido][p.moneda] || 0) + Math.round(p.monto * 100); });
  return ['ARS', 'USD'].flatMap((m) => { const n = Math.max(lados.entro[m] || 0, lados.salio[m] || 0); return n ? [exacto(n / 100, m)] : []; }).join(' + ');
}
const nombres = (t, que) => t.sobre.filter((x) => x.que === que).map((x) => x.nombre);
// "N° 101 · Calle Falsa 123 · Juan Pérez"; con muchos contratos, cuántos
export function textoSobre(t) {
  const contratos = nombres(t, 'Contrato');
  if (t.contratos.length > 3) return `${t.contratos.length} contratos`;
  const quien = nombres(t, 'Inquilino')[0] || nombres(t, 'Propietario')[0] || nombres(t, 'Persona')[0];
  return [contratos.join(', '), nombres(t, 'Propiedad').slice(0, 3).join(', '), quien].filter(Boolean).join(' · ');
}
export const textoMes = (t) => (t.periodo ? periodoLabel(t.periodo) : '');
export const coincideTicket = (q, t) => coincide(q, t.id, t.hizo, t.detalle, ...t.sobre.map((x) => x.nombre));

// Un renglón por ticket, para la hoja "Tickets" del Excel. Lo que se deshizo se ve por el ticket que lo deshace.
export const COLUMNAS_TICKETS = ['Código', 'Fecha y hora', 'Persona', 'Tipo', 'Qué hizo', 'Fecha del hecho', 'Mes', 'Sobre qué', 'Plata', 'Qué cambió', 'Detalle', 'Motivo', 'Deshace', 'Solo administrador'];
export const filaTicket = (t) => [t.id, fechaHoraArgentina(t.en) || '', t.nombre, nombreTrabajo(t.trabajo), t.hizo, isoATexto(t.fecha || ''), textoMes(t), t.sobre.map((x) => `${x.que}: ${x.nombre}`).join(' | '), t.plata.map(textoPlata).join(' | '),
  t.cambios.map((c) => `${c.campo}: ${c.antes || '—'} → ${c.ahora || '—'}`).join(' | '), t.detalle, t.motivo || '', (t.anula || []).join(', '), t.soloAdmin ? 'Sí' : 'No'];
