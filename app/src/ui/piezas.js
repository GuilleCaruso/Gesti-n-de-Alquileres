// Lo que se repite en todas las pantallas, igual en todas: encabezado, mes, buscador de la lista, carga y pantallas vacías.
import { esc, nextPeriodo, periodoLabel, prevPeriodo } from '../domain/formato.js';
import { icon } from './icons.js';

// `sub` y `botones` son HTML
export const encabezado = (titulo, sub = '', botones = '') => `<div class="page-head"><div><h1 class="page-title">${titulo}</h1>${sub ? `<div class="page-sub">${sub}</div>` : ''}</div>${botones ? `<div class="fila envuelve">${botones}</div>` : ''}</div>`;

export const elegirMes = (periodo) => `<span class="elegir-mes"><button type="button" class="btn btn-sm btn-ghost" data-param="p" data-valor="${prevPeriodo(periodo)}" aria-label="Mes anterior">‹</button><b>${periodoLabel(periodo)}</b><button type="button" class="btn btn-sm btn-ghost" data-param="p" data-valor="${nextPeriodo(periodo)}" aria-label="Mes siguiente">›</button></span>`;

export const lupa = '<svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>';
export const buscadorLista = (id, ejemplo, params) => `<div class="search-wrap buscador-lista">${lupa}<input class="search-input" data-filtro="q" id="${id}" placeholder="${ejemplo}" aria-label="Buscar en la lista" value="${esc(params.get('q') || '')}"></div>`;

// Donde no está el botón de anular o deshacer: un botón chico que dice por qué y quién puede. Sin motivo, nada.
export const porQueNo = (motivo) => (motivo ? `<button type="button" class="btn btn-sm btn-ghost por-que-no" data-accion="por-que-no" data-motivo="${esc(motivo)}" title="${esc(motivo)}" aria-label="Por qué no se puede anular">${icon('info')}</button>` : '');

export const CARGANDO = '<div class="empty-state cargando" role="status">Cargando…</div>';
// Qué pasa y qué se puede hacer (`texto` y `boton` son HTML)
export const vacia = (icono, titulo, texto = '', boton = '') => `<div class="empty-state">${icon(icono)}<div class="empty-state-title">${titulo}</div>${texto ? `<div>${texto}</div>` : ''}${boton ? `<div class="mt-12">${boton}</div>` : ''}</div>`;
export const noSeLeyo = (titulo, texto = 'Revisá la conexión y volvé a entrar.') => vacia('alert', titulo, texto);
export const SIN_RESULTADOS = 'Probá con otra palabra o borrá lo que escribiste en el buscador.';
