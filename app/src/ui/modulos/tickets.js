// Tickets: qué hizo cada uno. Se lee solo al entrar acá (nada queda escuchando) y se suelta al salir.
import { esc, isoATexto } from '../../domain/formato.js';
import { nombreCompleto } from '../../domain/consultas.js';
import { diaArgentina, fechaHoraArgentina } from '../../domain/hoy.js';
import { esAdmin } from '../../domain/permisos.js';
import { rutaPropietario } from '../../domain/rutas.js';
import { leerCodigo, TRABAJOS, unirDeshechos } from '../../domain/tickets.js';
import { coincideTicket, diasAntes, esMiDia, filtrosDe, hojaTickets, importesDe, textoFechas, textoMes, textoPlata, textoSobre } from '../../domain/tickets-lista.js';
import { datos } from '../../services/datos.js';
import { todosLosTickets } from '../../services/hojas.js';
import { leerTickets, leerUnTicket, relacionados } from '../../services/tickets.js';
import { listarUsuarios } from '../../services/usuarios.js';
import { abrirModal, aviso, descargar, hoyIso, perfilEnUso } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { linkContrato, linkCuenta, linkPersona, linkPropiedad, linkRuta } from '../enlaces.js';
import { cambiarDireccion, direccionActual, redibujar } from '../historial.js';
import { icon } from '../icons.js';
import { montarQuien, olvidarQuien, vistaQuien } from './tickets-quien.js';
import { CARGANDO, encabezado, lupa, noSeLeyo, SIN_RESULTADOS, vacia } from '../piezas.js';

const DE_A = 50;
// al buscar se leen de a muchos; cada "Seguir buscando" mira hasta esta cantidad
const AL_BUSCAR = 200;
const TOPE_BUSQUEDA = 1000;

// lo leído: { clave, tickets, otros, ultimo, hayMas, leyendo, error, preparando }
let leido = null;
let usuarios = null;
export function olvidarTickets() { leido = null; usuarios = null; olvidarQuien(); }

const enPantalla = () => /^#\/tickets(\?|$)/.test(direccionActual());
const nombreDe = (t) => usuarios?.find((u) => u.uid === t.por)?.nombre || t.nombre;

async function buscar(f, despues) {
  const codigo = !despues && leerCodigo(f.q);
  const directo = codigo && await leerUnTicket(codigo);
  if (directo) return { tickets: [directo], ultimo: null, hayMas: false };
  const tickets = [];
  let ultimo = despues;
  let hayMas = true;
  for (let mirados = 0; hayMas && tickets.length < DE_A && mirados < TOPE_BUSQUEDA; mirados += AL_BUSCAR) {
    const r = await leerTickets(f, { despues: ultimo, cuantos: AL_BUSCAR });
    tickets.push(...r.tickets.filter((t) => coincideTicket(f.q, t)));
    ultimo = r.tickets.at(-1) || ultimo;
    hayMas = r.hayMas;
  }
  return { tickets, ultimo, hayMas };
}

async function traer(f, clave, mas = false) {
  const actual = { ...(mas ? leido : { tickets: [], otros: [], ultimo: null }), clave, leyendo: true, error: false, preparando: false };
  leido = actual;
  const seguir = () => leido === actual; // cambió el filtro o se fue mientras se leía
  try {
    if (!usuarios) listarUsuarios().then((l) => { usuarios = l; if (enPantalla() && !leido?.leyendo) redibujar(); }).catch((e) => console.error('No se pudieron leer los usuarios para los tickets', e));
    const r = f.q ? await buscar(f, actual.ultimo) : await leerTickets(f, { despues: actual.ultimo, cuantos: DE_A }).then((x) => ({ ...x, ultimo: x.tickets.at(-1) || null }));
    const otros = await relacionados(r.tickets);
    if (!seguir()) return;
    leido = { ...actual, leyendo: false, tickets: [...actual.tickets, ...r.tickets], otros: [...actual.otros, ...otros], ultimo: r.ultimo, hayMas: r.hayMas };
  } catch (e) {
    console.error(e);
    if (!seguir()) return;
    // recién publicado, la base tarda unos minutos en preparar cada filtro
    leido = { ...actual, leyendo: false, error: true, preparando: e?.code === 'failed-precondition' };
  }
  if (enPantalla()) redibujar();
}

// ---------- la pantalla ----------
const opcion = (elegido) => ([v, t]) => `<option value="${esc(v)}" ${v === elegido ? 'selected' : ''}>${esc(t)}</option>`;

function filtrosHtml(f, perfil, hoy) {
  // sin la lista de usuarios, las personas de los tickets que se ven
  const gente = usuarios ? usuarios.map((u) => [u.uid, u.nombre]) : [...new Map((leido?.tickets || []).map((t) => [t.por, t.nombre]))];
  if (f.por && !gente.some(([uid]) => uid === f.por)) gente.push([f.por, f.por === perfil.uid ? perfil.nombre : 'Otra persona']);
  const pastilla = (texto, ruta, activa) => `<button type="button" class="pill${activa ? ' active' : ''}" aria-pressed="${activa}" data-accion="tickets-ver" data-ruta="${esc(ruta)}">${texto}</button>`;
  const quien = esAdmin(perfil) ? pastilla('Quién hace qué', 'ver=quien', false) : '';
  const miDia = `por=${encodeURIComponent(perfil.uid)}&desde=${hoy}&hasta=${hoy}`;
  return `<div class="pill-row mb-12">
      ${pastilla('Mi día', miDia, esMiDia(f, perfil, hoy))}
      ${pastilla('Todos', 'por=todos&desde=todo', !f.por && !f.desde && !f.hasta && !f.q && !f.trabajo && !f.plata && !deFicha(f))}
      ${quien}
    </div>
    <form class="fila envuelve mb-12" id="tkBuscar"><div class="search-wrap buscador-lista">${lupa}<input class="search-input" id="tkTexto" aria-label="Buscar tickets" placeholder="Código, N° de contrato, nombre o dirección" autocomplete="off" value="${esc(f.q)}"></div><button class="btn">Buscar</button></form>
    <div class="filtros">
      <label class="orden-wrap"><span>Persona</span><select id="tkPersona" data-filtro="por">${[['todos', 'Todas'], ...gente].map(opcion(f.por || 'todos')).join('')}</select></label>
      <label class="orden-wrap"><span>Tipo</span><select id="tkTrabajo" data-filtro="tr">${[['', 'Todos'], ...TRABAJOS].map(opcion(f.trabajo)).join('')}</select></label>
      <label class="orden-wrap"><span>Desde</span>${inputFecha('tkDesde', f.desde)}</label>
      <label class="orden-wrap"><span>Hasta</span>${inputFecha('tkHasta', f.hasta)}</label>
      <label class="fila al-centro"><input type="checkbox" id="tkPlata" ${f.plata ? 'checked' : ''}> Solo los que movieron plata</label>
    </div>`;
}

// desde una ficha se ven solo los suyos: se dice de cuál y se puede sacar
const deFicha = (f) => !!(f.contrato || f.propiedad || f.persona);
function deQue(f) {
  const d = datos();
  const c = d.contratos.find((x) => x.id === f.contrato);
  const p = d.personas.find((x) => x.id === f.persona);
  return f.contrato ? `contrato N° ${c?.numero || '—'}` : f.propiedad ? d.propiedades.find((x) => x.id === f.propiedad)?.direccion || 'esa propiedad' : p ? nombreCompleto(p) : 'esa persona';
}

const DESHECHO = '<span class="badge badge-neutral">deshecho</span>';
function fila(t, deshecho) {
  const [diaTexto, hora] = (fechaHoraArgentina(t.en) || 'recién ').split(' ');
  return `<tr class="clickable" data-accion="ver-ticket" data-id="${esc(t.id)}" data-ticket="${esc(t.accion)}">
    <td class="tnum">${diaTexto}<div class="cell-sub">${hora}</div></td>
    <td>${esc(nombreDe(t))}</td>
    <td><div class="cell-title">${esc(t.hizo)}${deshecho ? ` ${DESHECHO}` : ''}</div><div class="cell-sub">${esc([textoMes(t), t.parte, t.detalle].filter(Boolean).join(' · '))}</div></td>
    <td>${esc(textoSobre(t)) || '—'}</td>
    <td class="num tnum${deshecho ? ' anulado' : ''}">${importesDe(t) || '—'}</td>
    <td class="tnum cell-sub">${esc(t.id)}</td>
  </tr>`;
}

function listaHtml(f, perfil, hoy) {
  if (!leido || (leido.leyendo && !leido.tickets.length)) return CARGANDO;
  if (leido.error && !leido.tickets.length) {
    const reintentar = '<button class="btn" data-accion="tickets-actualizar">Reintentar</button>';
    return leido.preparando ? vacia('alert', 'La base todavía está preparando este filtro', 'Tarda unos minutos la primera vez, después de publicar la app. Los tickets están guardados.', reintentar)
      : vacia('alert', 'No se pudieron leer los tickets', 'Revisá la conexión.', reintentar);
  }
  const hastaDonde = f.q && leido.hayMas && leido.ultimo ? `<div class="page-sub mt-10">Se buscó hasta el ${isoATexto(diaArgentina(leido.ultimo.en))}. Puede haber más antes.</div>` : '';
  const mas = leido.leyendo ? CARGANDO : leido.hayMas ? `<div class="mt-12"><button class="btn" id="tkMas" data-accion="tickets-mas">${f.q ? 'Seguir buscando' : 'Ver más'}</button></div>` : '';
  if (!leido.tickets.length) {
    return (f.q ? vacia('search', 'Ningún ticket con eso', SIN_RESULTADOS) : vacia('doc', esMiDia(f, perfil, hoy) ? 'Hoy todavía no cargaste nada' : 'No hay tickets con esos filtros',
      'El registro empezó el día que se publicó esta pantalla: lo de antes no tiene ticket.')) + hastaDonde + mas;
  }
  const { deshechos } = unirDeshechos([...leido.tickets, ...leido.otros]);
  return `<div class="table-wrap" id="tkLista"><table><thead><tr><th>Fecha y hora</th><th>Persona</th><th>Qué hizo</th><th>Sobre qué</th><th class="num">Importe</th><th>Código</th></tr></thead>
    <tbody>${leido.tickets.map((t) => fila(t, deshechos.has(t.id))).join('')}</tbody></table></div>${leido.error ? `<div class="page-sub mt-10">No se pudieron leer los que siguen. Revisá la conexión.</div>` : ''}${hastaDonde}${mas}`;
}

// los números de cada uno son solo del administrador
const deQuien = (params, perfil) => params.get('ver') === 'quien' && esAdmin(perfil);
export function vista({ perfil, params }) {
  if (deQuien(params, perfil)) return vistaQuien(params);
  const hoy = hoyIso();
  const f = filtrosDe(params, perfil, hoy);
  const sub = f.q ? `Busca “${esc(f.q)}” ${textoFechas(f, hoy)}.` : esMiDia(f, perfil, hoy) ? 'Lo que cargaste hoy, para revisar si falta algo.' : `Cada cosa que alguien guardó, cambió, anuló o borró, ${textoFechas(f, hoy)}.`;
  return `${encabezado('Tickets', `<span id="tkSub">${sub}</span>`, `<button class="btn" data-accion="cierre-del-dia">${icon('printer')}Imprimir resumen del día</button><button class="btn" data-accion="tickets-excel">Bajar a Excel</button><button class="btn" data-accion="tickets-actualizar">Actualizar</button>`)}
    ${deFicha(f) ? `<div class="note-banner info mb-12" id="tkDe"><div>Solo los de: ${esc(deQue(f))}. <button type="button" class="btn btn-sm" data-accion="tickets-sin-ficha">Ver los demás</button></div></div>` : ''}
    ${filtrosHtml(f, perfil, hoy)}
    ${listaHtml(f, perfil, hoy)}`;
}

function cambiar(cambios) {
  const params = new URLSearchParams(direccionActual().split('?')[1] || '');
  Object.entries(cambios).forEach(([k, v]) => { if (v) params.set(k, v); else params.delete(k); });
  const qs = params.toString();
  cambiarDireccion('#/tickets' + (qs ? '?' + qs : ''));
  redibujar();
}

export function montar({ perfil, params }) {
  if (deQuien(params, perfil)) { montarQuien(params, enPantalla); return; }
  const f = filtrosDe(params, perfil, hoyIso());
  const clave = JSON.stringify(f);
  document.getElementById('tkBuscar').onsubmit = (e) => { e.preventDefault(); cambiar({ q: document.getElementById('tkTexto').value.trim() }); };
  document.getElementById('tkPlata').onchange = (e) => cambiar({ plata: e.target.checked ? '1' : '' });
  // las dos juntas: lo que se ve en pantalla es lo que se pide
  const fechas = () => {
    const [desde, hasta] = [fecha('tkDesde'), fecha('tkHasta')];
    if (desde === null || hasta === null) { aviso('Revisá la fecha: usá dd/mm/aaaa'); return; }
    if (desde && hasta && desde > hasta) { aviso('"Desde" tiene que ser antes que "Hasta"'); return; }
    cambiar({ desde: desde || 'todo', hasta });
  };
  document.getElementById('tkDesde').onchange = fechas;
  document.getElementById('tkHasta').onchange = fechas;
  if (leido?.clave !== clave) traer(f, clave);
}

// ---------- un ticket entero ----------
// Lo que ya no está queda escrito, sin enlace.
function parteHtml(d, x, perfil) {
  if (x.que === 'Contrato') return linkContrato(d, d.contratos.find((c) => c.id === x.id), x.nombre);
  if (x.que === 'Propiedad') return linkPropiedad(d, x.id, x.nombre);
  if (x.que === 'Propietario') return linkRuta(rutaPropietario(d, x.id), x.nombre);
  return linkPersona(d, x.id, x.nombre);
}
const renglon = (titulo, html) => (html ? `<div class="kv-label mt-12 mb-4">${titulo}</div><div>${html}</div>` : '');
const otroTicket = (t) => `<button type="button" class="btn btn-sm" data-accion="ver-ticket" data-id="${esc(t.id)}">${esc(t.id)}</button>`;

function ticketModal(t, { deshechos, originales }) {
  const d = datos();
  const perfil = perfilEnUso();
  const porque = deshechos.get(t.id);
  const suyos = originales.get(t.id) || [];
  // el código quedó escrito al deshacer; si no, se lo encuentra por lo que tocó
  const nombrados = [...new Set([...(t.anula || []), ...suyos.map((x) => x.id)])];
  abrirModal(`<div id="ventanaTicket" data-codigo="${esc(t.id)}">
    <div class="section-title mb-4">${esc(t.hizo)} ${porque ? DESHECHO : ''}</div>
    <div class="page-sub mb-12"><b class="tnum">${esc(t.id)}</b> · ${esc(nombreDe(t))} · ${fechaHoraArgentina(t.en) || 'recién'}${t.parte ? ` · ${esc(t.parte)}` : ''}</div>
    ${porque ? `<div class="note-banner warn mb-12"><div>Lo deshizo ${esc(nombreDe(porque))} el ${fechaHoraArgentina(porque.en) || 'recién'}. ${otroTicket(porque)}</div></div>` : ''}
    ${t.deshace ? renglon('Deshace', nombrados.length ? nombrados.map((id) => otroTicket({ id })).join(' ') : 'No se encontró el ticket original: puede ser de antes de que hubiera tickets.') : ''}
    ${renglon('Motivo', esc(t.motivo || ''))}
    ${renglon('Detalle', esc(t.detalle))}
    ${renglon('Mes', esc(textoMes(t)))}
    ${t.fecha ? renglon('Fecha del hecho', isoATexto(t.fecha)) : ''}
    ${renglon('Plata', t.plata.map((p) => `<div class="tnum">${p.cuentaId && !p.sinCaja ? `${esc(textoPlata({ ...p, cuenta: '' }))}${linkCuenta(d, p.cuentaId, perfil, p.cuenta)}` : esc(textoPlata(p))}</div>`).join(''))}
    ${t.cambios.length ? `<div class="kv-label mt-12 mb-4">Qué cambió</div><div class="table-wrap con-tope"><table id="tkCambios"><thead><tr><th>Dato</th><th>Antes</th><th>Ahora</th></tr></thead><tbody>${t.cambios.map((c) => `<tr><td>${esc(c.campo)}</td><td>${esc(c.antes) || '—'}</td><td>${esc(c.ahora) || '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${t.recortado ? '<div class="page-sub mt-8">Era muy largo: se guardó lo principal.</div>' : ''}
    ${renglon('Sobre qué', t.sobre.length ? `<div class="con-tope">${t.sobre.map((x) => `<div>${esc(x.que)}: ${parteHtml(d, x, perfil)}</div>`).join('')}</div>` : '')}
    ${t.soloAdmin && esAdmin(perfil) ? '<div class="page-sub mt-12">Este ticket lo ve solo el administrador.</div>' : ''}
    <div class="mt-16 fila al-final"><button class="btn" data-cerrar>Cerrar</button></div></div>`, true);
}

async function verTicket({ ds }) {
  const cargados = () => [...(leido?.tickets || []), ...(leido?.otros || [])];
  let t = cargados().find((x) => x.id === ds.id);
  try {
    let otros = [];
    // los de la lista ya tienen lo suyo; uno al que se llega por otro, no
    if (!leido?.tickets.includes(t)) {
      t = t || await leerUnTicket(ds.id);
      if (!t) { aviso('Ese ticket no se encontró'); return; }
      otros = await relacionados([t]);
    }
    if (enPantalla()) ticketModal(t, unirDeshechos([...cargados(), ...otros, t]));
  } catch (e) {
    console.error(e);
    aviso('No se pudo leer el ticket. Revisá la conexión e intentá de nuevo.');
  }
}

// Todos los que cumplen el filtro, no solo los que ya se ven.
async function bajarExcel({ perfil, el }) {
  const f = filtrosDe(new URLSearchParams(direccionActual().split('?')[1] || ''), perfil, hoyIso());
  el.disabled = true;
  try {
    const codigo = leerCodigo(f.q);
    const uno = codigo && await leerUnTicket(codigo);
    const tickets = uno ? [uno] : (await todosLosTickets(f)).filter((t) => !f.q || coincideTicket(f.q, t));
    if (!tickets.length) { aviso('No hay tickets con esos filtros'); return; }
    // por tandas: cada una son varias consultas
    const otros = [];
    for (let i = 0; i < tickets.length; i += 200) otros.push(...await relacionados(tickets.slice(i, i + 200)));
    const conNombre = (l) => l.map((t) => ({ ...t, nombre: nombreDe(t) }));
    const { deshechos } = unirDeshechos(conNombre([...new Map([...tickets, ...otros].map((t) => [t.id, t])).values()]));
    const { default: escribirExcel } = await import('write-excel-file/universal');
    descargar(await escribirExcel([hojaTickets(conNombre(tickets), deshechos)]).toBlob(), `caruso-tickets-${hoyIso()}.xlsx`);
    aviso(`${tickets.length === 1 ? '1 ticket' : `${tickets.length} tickets`} en el Excel`);
  } catch (e) {
    console.error(e);
    aviso('No se pudo armar el Excel. Revisá la conexión e intentá de nuevo.');
  } finally {
    el.disabled = false;
  }
}

export const acciones = {
  'ver-ticket': verTicket,
  'tickets-ver': ({ ds }) => { cambiarDireccion('#/tickets?' + ds.ruta); redibujar(); },
  'tickets-sin-ficha': () => cambiar({ ct: '', pr: '', pe: '' }),
  'tickets-excel': bajarExcel,
  'tickets-actualizar': () => { leido = null; olvidarQuien(); redibujar(); },
  'tickets-mas': ({ perfil }) => {
    if (!leido || leido.leyendo) return;
    const f = filtrosDe(new URLSearchParams(direccionActual().split('?')[1] || ''), perfil, hoyIso());
    traer(f, leido.clave, true);
    redibujar();
  },
};
