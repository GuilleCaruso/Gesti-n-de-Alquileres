// Tickets, "Quién hace qué" (solo administrador): por mes, cuántos tickets de cada tipo dejó cada persona. Tocar un número
// lleva a esos tickets.
import { esc, periodoLabel } from '../../domain/formato.js';
import { diasDelMes, quienHaceQue } from '../../domain/tickets-lista.js';
import { listarUsuarios } from '../../services/usuarios.js';
import { todosLosTickets } from '../../services/hojas.js';
import { periodoActual } from '../base.js';
import { redibujar } from '../historial.js';
import { CARGANDO, elegirMes, encabezado, noSeLeyo, vacia } from '../piezas.js';

let leido = null; // { mes, datos, error }
export const olvidarQuien = () => { leido = null; };
const mesDe = (params) => (/^\d{4}-\d{2}$/.test(params.get('p') || '') ? params.get('p') : periodoActual());

export function vistaQuien(params) {
  const mes = mesDe(params);
  const suyo = leido?.mes === mes ? leido : null;
  const [desde, hasta] = diasDelMes(mes);
  const numero = (n, uid, trabajo) => (n ? `<button type="button" class="btn btn-sm btn-ghost tnum" data-nav="/tickets?por=${encodeURIComponent(uid)}&tr=${trabajo}&desde=${desde}&hasta=${hasta}" aria-label="Ver esos ${n} tickets">${n}</button>` : '—');
  const tabla = ({ personas, filas }) => (!filas.length ? vacia('doc', 'No hay tickets en ese mes', 'El registro empezó el día que se publicó esta pantalla.')
    : `<div class="table-wrap" id="tkQuien"><table><thead><tr><th>Tipo de trabajo</th>${personas.map((p) => `<th class="num">${esc(p.nombre)}</th>`).join('')}</tr></thead>
      <tbody>${filas.map((f) => `<tr><td>${esc(f.nombre)}</td>${f.cantidades.map((n, i) => `<td class="num">${numero(n, personas[i].uid, f.trabajo)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
  return `${encabezado('Quién hace qué', `Cuántos tickets de cada tipo dejó cada persona en ${periodoLabel(mes).toLowerCase()}. Tocá un número para verlos.`, `${elegirMes(mes)}<button class="btn" data-accion="tickets-actualizar">Actualizar</button><button class="btn" data-nav="/tickets">Ver los tickets</button>`)}
    ${suyo?.error ? noSeLeyo('No se pudieron leer los tickets') : suyo?.datos ? tabla(suyo.datos) : CARGANDO}`;
}

export async function montarQuien(params, enPantalla) {
  const mes = mesDe(params);
  if (leido?.mes === mes) return;
  const actual = { mes };
  leido = actual;
  try {
    const [desde, hasta] = diasDelMes(mes);
    // el nombre de ahora, como en la lista; el del ticket, si el usuario ya no está
    const [tickets, usuarios] = await Promise.all([todosLosTickets({ desde, hasta }), listarUsuarios()]);
    actual.datos = quienHaceQue(tickets.map((t) => ({ ...t, nombre: usuarios.find((u) => u.uid === t.por)?.nombre || t.nombre })));
  } catch (e) {
    console.error(e);
    actual.error = true;
  }
  if (leido === actual && enPantalla()) redibujar();
}
