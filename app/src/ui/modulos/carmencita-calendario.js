// Las tarjetas del calendario de Carmencita (una por tipo, responsable y día), la franja de atrasadas,
// la semana y el mes. El panel lateral usa las mismas tarjetas en su agenda por día.
import { esc } from '../../domain/formato.js';
import { diaYFecha } from '../../domain/caru.js';
import { colorDe, correr, diasDelMes, diasDeLaSemana, nombreDelTipo } from '../../domain/caru-calendario.js';
import { deudas } from '../../domain/consultas.js';
import { hoyIso } from '../base.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const ddmm = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
// Estos dos tipos se hacen en su pantalla: la tarjeta lleva ahí.
const PANTALLA = { deudores: '/deudores', aumentos: '/aumentos?filtro=proximo' };

// Lo mismo que muestra Deudores: una fila por contrato que debe.
function deudasPendientes(d) {
  if (d.errorPagos || d.errorCargos) return 'No se pudieron leer las deudas';
  if (!d.pagosListos || !d.cargosListos) return 'Deudas: …';
  const n = deudas(d.contratos, d.pagos, hoyIso(), d.cargos).length;
  return n === 1 ? '1 deuda pendiente' : `${n} deudas pendientes`;
}

export function carta(d, g, casos) {
  const [t] = g.tareas;
  const n = g.tareas.length;
  const quien = g.responsableUid ? d.equipo.find((u) => u.uid === g.responsableUid)?.nombre || '—' : d.grupos[g.grupo]?.nombre || 'Grupo';
  const titulo = n > 1 ? nombreDelTipo(g.flujoId, n, d.caruFlujos?.find((f) => f.id === g.flujoId)) : t.casoTitulo || casos.get(t.casoId)?.titulo || t.titulo;
  const reprogramada = g.tareas.find((x) => x.alerta);
  const detalle = [
    n === 1 ? t.titulo : '',
    g.flujoId === 'deudores' ? deudasPendientes(d) : '',
    g.atrasada ? `desde el ${ddmm(g.dia)}` : '',
    n === 1 && t.hora ? t.hora : '',
    g.anticipada ? `Se crea el ${diaYFecha(t.seCrea)}` : '',
    reprogramada ? `Reprogramada ${reprogramada.reprogramaciones} veces` : '',
  ].filter(Boolean).map((x) => `<span class="car-det">${esc(x)}</span>`).join('');
  const dentro = `<span class="car-quien">${esc(quien)}</span><span class="car-que">${esc(titulo)}</span>${detalle}`;
  const clase = `car-carta car-c-${colorDe(g.flujoId)}`;
  if (g.anticipada) return `<div class="${clase} car-anticipada" data-anticipada="${esc(t.id)}" data-flujo="${esc(g.flujoId)}"><div class="car-carta-btn">${dentro}</div></div>`;
  const ids = esc(g.tareas.map((x) => x.id).join());
  const pantalla = PANTALLA[g.flujoId];
  return `<div class="${clase}" data-flujo="${esc(g.flujoId)}">
    <button type="button" class="car-carta-btn" ${pantalla ? `data-nav="${pantalla}"` : `data-car-grupo="${ids}"`}>${dentro}</button>
    ${pantalla ? `<button type="button" class="car-carta-responder" data-car-grupo="${ids}">Responder</button>` : ''}
  </div>`;
}

const cartas = (d, grupos, casos) => grupos.map((g) => carta(d, g, casos)).join('');
const cuantasEn = (grupos) => grupos.reduce((s, g) => s + g.tareas.length, 0);

// La franja de arriba, en rojo.
export function franja(d, grupos, casos, prefijo) {
  const lista = grupos.filter((g) => g.atrasada);
  return lista.length
    ? `<section id="${prefijo}Atrasadas" class="car-franja"><h2 class="section-title">Atrasadas (${cuantasEn(lista)})</h2><div class="car-franja-cartas">${cartas(d, lista, casos)}</div></section>`
    : '';
}

// Para el panel: hoy y los 7 días siguientes, un bloque por día.
export function agenda(d, grupos, casos, prefijo, hoy, hasta) {
  const lista = grupos.filter((g) => !g.atrasada && g.dia >= hoy && g.dia <= hasta);
  const bloque = (dia) => {
    const del = lista.filter((g) => g.dia === dia);
    return `<h2 class="section-title car-titulo">${dia === hoy ? 'Hoy' : esc(diaYFecha(dia))} (${cuantasEn(del)})</h2>${cartas(d, del, casos)}`;
  };
  const dias = [...new Set(lista.map((g) => g.dia))];
  const despues = dias.filter((x) => x !== hoy);
  return (dias.includes(hoy) ? `<section id="${prefijo}DeHoy">${bloque(hoy)}</section>` : '')
    + (despues.length ? `<section id="${prefijo}Proximas">${despues.map(bloque).join('')}</section>` : '');
}

function rotulo(dias, vista, ancla) {
  if (vista === 'mes') return `${MESES[Number(ancla.slice(5, 7)) - 1]} ${ancla.slice(0, 4)}`;
  const [a, b] = [dias[0], dias[6]];
  return `${ddmm(a)} al ${ddmm(b)}/${b.slice(0, 4)}`;
}

// Semana (lunes a domingo) o mes. `vista` y la fecha que se mira viven en la dirección (parámetros `vista` y `f`).
export function calendario(d, grupos, casos, params) {
  const hoy = hoyIso();
  const vista = params.get('vista') === 'mes' ? 'mes' : 'semana';
  const pedida = params.get('f');
  const ancla = /^\d{4}-\d{2}-\d{2}$/.test(pedida || '') ? pedida : hoy;
  const dias = vista === 'mes' ? diasDelMes(ancla) : diasDeLaSemana(ancla);
  const boton = (valor, texto, etiqueta = '') => `<button type="button" class="btn btn-sm" data-param="f" data-valor="${valor}" ${etiqueta ? `aria-label="${etiqueta}"` : ''}>${texto}</button>`;
  const pill = (valor, texto) => `<button type="button" class="pill ${(valor || 'semana') === vista ? 'active' : ''}" data-param="vista" data-valor="${valor}">${texto}</button>`;
  const nombre = vista === 'mes' ? 'Mes' : 'Semana';
  const celdas = dias.map((dia, i) => {
    const fuera = vista === 'mes' && dia.slice(0, 7) !== ancla.slice(0, 7);
    const del = fuera ? [] : grupos.filter((g) => !g.atrasada && g.dia === dia);
    const clases = ['car-dia', dia === hoy ? 'car-dia-hoy' : '', fuera ? 'car-fuera' : '', del.length ? '' : 'car-vacio'].filter(Boolean).join(' ');
    return `<div class="${clases}" data-dia="${dia}" ${dia === hoy ? 'id="carDeHoy"' : ''}><div class="car-dia-cab">${CORTOS[i % 7]} ${ddmm(dia)}${dia === hoy ? ' · hoy' : ''}</div>${cartas(d, del, casos)}</div>`;
  }).join('');
  return `<div class="car-cal-barra">
      <div class="pill-row">${pill('', 'Semana')}${pill('mes', 'Mes')}</div>
      <div class="car-botones">${boton(correr(ancla, vista, -1), '←', `${nombre} anterior`)}${boton('', vista === 'mes' ? 'Este mes' : 'Esta semana')}${boton(correr(ancla, vista, 1), '→', `${nombre} siguiente`)}</div>
      <b class="car-cal-titulo" id="carCalTitulo">${rotulo(dias, vista, ancla)}</b>
    </div>
    <div class="car-cal-caja"><div class="car-cal car-cal-${vista}" id="carCalendario">${celdas}</div></div>`;
}
