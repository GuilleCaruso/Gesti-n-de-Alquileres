// La planilla que se llevaba en Excel de una cuenta corriente. Lo importado es historia: arma el saldo, no mueve la caja.
import { exacto } from './formato.js';
import { adivinarMapeo, normalizarFecha, normalizarMonto } from './importar.js';
import { filasImportadas, nombreGrupo, saldosDe, totalesPorGrupo } from './familia.js';
import { parejo } from './servicios.js';

export const COLUMNAS = ['Fecha', 'Grupo', 'Concepto', 'Tipo', 'Monto', 'N° de contrato', 'Mes'];
export const TIPOS_PLANILLA = [['favor', 'Saldo inicial a favor'], ['contra', 'Saldo inicial en contra'], ['gasto', 'Gasto'], ['transferencia', 'Transferencia'], ['informativo', 'Informativo']];
const CAMPOS = [
  { k: 'fecha', claves: ['fecha'] }, { k: 'grupo', claves: ['grupo'] }, { k: 'concepto', claves: ['concepto', 'detalle'] }, { k: 'tipo', claves: ['tipo'] },
  { k: 'monto', claves: ['monto', 'importe'] }, { k: 'numero', claves: ['n° de contrato', 'nro de contrato', 'numero de contrato', 'contrato'] }, { k: 'mes', claves: ['mes'] },
];
// Una planilla es un solo documento (se importa y se deshace entera): Firestore admite 1 MB.
export const MAX_FILAS = 2000;
const MAX_BYTES = 900000;

// Las hojas de la plantilla, para write-excel-file. Los ejemplos son inventados.
export const plantilla = () => [
  { sheet: 'Planilla', data: [COLUMNAS, ['01/12/2026', 'Personal', 'Saldo anterior', 'Saldo inicial en contra', 1000, '', ''], ['05/12/2026', 'Personal', 'Tarjeta', 'Gasto', 500, '', ''], ['10/12/2026', 'Personal', 'Transferencia', 'Transferencia', 300, '', '']] },
  { sheet: 'Cómo se completa', data: [
    ['Columna', 'Qué va'], ['Fecha', 'dd/mm/aaaa. Puede faltar: al importar se pide el mes.'], ['Grupo', 'Por ejemplo: Personal. Si no existe, se crea.'], ['Concepto', 'Qué fue.'],
    ['Tipo', TIPOS_PLANILLA.map(([, t]) => t).join(' / ')], ['Monto', 'Siempre positivo: si suma o resta lo dice el tipo.'], ['N° de contrato', 'Solo si es un alquiler.'], ['Mes', 'El mes del alquiler, por ejemplo 12/2026.'],
    ['Importante', 'Borrá los renglones de ejemplo antes de cargar los tuyos.'],
  ] },
];

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesValido = (p) => /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(p);
export function normalizarMes(v) {
  const s = parejo(v);
  let m = s.match(/^(\d{1,2})[/.-](\d{4})$/);
  let p = m ? `${m[2]}-${m[1].padStart(2, '0')}` : '';
  if (!p && (m = s.match(/^(\d{4})-(\d{1,2})$/))) p = `${m[1]}-${m[2].padStart(2, '0')}`;
  if (!p && (m = s.match(/^([a-z]+) (?:de |del )?(\d{4})$/))) {
    const i = MESES.findIndex((x) => m[1].length >= 3 && x.startsWith(m[1] === 'setiembre' ? 'septiembre' : m[1]));
    if (i >= 0) p = `${m[2]}-${String(i + 1).padStart(2, '0')}`;
  }
  if (!p) p = normalizarFecha(v)?.slice(0, 7) || '';
  return mesValido(p) ? p : null;
}
const fechaReal = (f) => { const d = new Date(`${f}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f; };
const tipoDe = (v) => TIPOS_PLANILLA.find(([, t]) => parejo(t) === parejo(v))?.[0] || null;

// Lee la planilla entera sin guardar nada: { filas, gruposNuevos, errores, avisos, sinFecha, saldo, grupos }. Con un solo error
// no se importa: un saldo armado con parte de la planilla estaría mal. `mesSinFecha`: el mes de los renglones sin fecha.
export function armarImportacion({ encabezados, filas, familiar, moneda, contratos, renglones = [], importaciones = [], mesSinFecha = '', hoy, idGrupo }) {
  const mapeo = adivinarMapeo(encabezados, CAMPOS);
  const errores = [];
  const avisos = [];
  const faltan = ['concepto', 'tipo', 'monto'].filter((k) => mapeo[k] == null);
  if (faltan.length) return { filas: [], gruposNuevos: [], errores: [`Faltan columnas: ${faltan.join(', ')}. Usá la plantilla.`], avisos, sinFecha: 0, saldo: { ARS: 0, USD: 0 }, grupos: [] };
  const gruposNuevos = [];
  const grupoDe = (nombre) => {
    if (!nombre) return null;
    const hay = [...(familiar.grupos || []), ...gruposNuevos].find((g) => parejo(g.nombre) === parejo(nombre));
    if (hay) return hay.id;
    const nuevo = { id: idGrupo(), nombre: nombre.slice(0, 60) };
    gruposNuevos.push(nuevo);
    return nuevo.id;
  };
  let sinFecha = 0;
  const listas = filas.map((celdas, i) => {
    const v = (k) => (mapeo[k] == null ? '' : String(celdas[mapeo[k]] ?? '').trim());
    const mal = (msg) => { errores.push(`Fila ${i + 2}: ${msg}`); };
    const tipo = tipoDe(v('tipo'));
    if (!tipo) mal(`el tipo "${v('tipo')}" no es ninguno de los de la plantilla`);
    const monto = normalizarMonto(v('monto'));
    if (!(monto > 0) || monto >= 1e12) mal(`el monto "${v('monto')}" tiene que ser un número mayor que cero`);
    if (!v('concepto')) mal('falta el concepto');
    const fecha = v('fecha') ? normalizarFecha(v('fecha')) : null;
    if (v('fecha') && !(fecha && fechaReal(fecha))) mal(`la fecha "${v('fecha')}" no se entiende (dd/mm/aaaa)`);
    else if (fecha && fecha > hoy) mal(`la fecha ${v('fecha')} es posterior a hoy`);
    const periodo = v('mes') ? normalizarMes(v('mes')) : null;
    if (v('mes') && !periodo) mal(`el mes "${v('mes')}" no se entiende (por ejemplo 12/2026)`);
    let contractId = null;
    if (v('numero')) {
      const suyos = contratos.filter((c) => [c.tenantId, c.tenantId2].includes(familiar.id) && parejo(c.numero) === parejo(v('numero')));
      if (suyos.length !== 1) mal(suyos.length ? `hay más de un contrato N° ${v('numero')} suyo` : `el contrato N° ${v('numero')} no es de esta persona`);
      else if (!periodo) mal('tiene N° de contrato: falta el mes del alquiler');
      else {
        contractId = suyos[0].id;
        if ((suyos[0].moneda || 'ARS') !== moneda) avisos.push(`Fila ${i + 2}: el contrato N° ${v('numero')} no es en la moneda de la planilla.`);
        else if (tipo && !['favor', 'transferencia'].includes(tipo) && renglones.some((r) => r.tipo === 'alquiler' && !r.anulado && r.contractId === contractId && r.periodo === periodo)) avisos.push(`Fila ${i + 2}: ese alquiler ya está cargado a su cuenta. No se suma dos veces: vale el importe de la planilla.`);
      }
    }
    if (!fecha && !v('fecha')) {
      if (!periodo) sinFecha += 1;
      if (!periodo && !mesSinFecha) mal('no tiene fecha: elegí el mes para los renglones sin fecha');
    }
    return { fecha, mes: fecha ? fecha.slice(0, 7) : periodo || mesSinFecha || hoy.slice(0, 7), grupo: grupoDe(v('grupo')), concepto: v('concepto').slice(0, 200), tipo: tipo || 'informativo', monto, ...(contractId ? { contractId, periodo } : {}) };
  });
  const conMesPuesto = listas.filter((f) => !f.fecha).length;
  if (conMesPuesto) avisos.push(`${conMesPuesto === 1 ? 'Un renglón no tiene' : `${conMesPuesto} renglones no tienen`} fecha: ${conMesPuesto === 1 ? 'queda' : 'quedan'} en el mes que dice la planilla o en el que elijas.`);
  if (listas.length > MAX_FILAS || new TextEncoder().encode(JSON.stringify(listas)).length > MAX_BYTES) errores.push(`La planilla es muy larga (hasta ${MAX_FILAS} renglones): dividila en dos.`);
  if (!listas.length) errores.push('La planilla no tiene renglones.');
  // la misma planilla corregida tiene otro contenido: se avisa cuántos renglones ya estaban
  const igual = (f) => [f.fecha || f.mes, parejo(f.concepto), f.monto].join('|');
  const vigentes = new Set(importaciones.filter((x) => x.personaId === familiar.id && !x.anulado && x.moneda === moneda).flatMap(filasImportadas).map(igual));
  const repetidos = listas.filter((f) => vigentes.has(igual(f))).length;
  if (repetidos) avisos.push(`${repetidos === 1 ? 'Un renglón ya está' : `${repetidos} renglones ya están`} en otra importación de esta persona. Si es la misma planilla corregida, primero deshacé la anterior.`);
  const vista = { ...familiar, grupos: [...(familiar.grupos || []), ...gruposNuevos] };
  const comoRenglones = listas.map((f) => ({ ...f, moneda }));
  return { filas: listas, gruposNuevos, errores, avisos, sinFecha, saldo: saldosDe(comoRenglones), grupos: totalesPorGrupo(vista, comoRenglones) };
}

// Lo que se guarda y el id: el mismo contenido da el mismo id, así no se importa dos veces. `anuladas`: cuántas veces ya se deshizo.
export async function idImportacion({ personaId, moneda, filas, familiar, gruposNuevos = [] }, anuladas = 0) {
  const grupos = { grupos: [...(familiar.grupos || []), ...gruposNuevos] };
  // el grupo va por su nombre: el id de uno nuevo cambia en cada intento
  const texto = JSON.stringify([personaId, moneda, filas.map((f) => [f.fecha, f.mes, parejo(nombreGrupo(grupos, f.grupo)), parejo(f.concepto), f.tipo, f.monto, f.contractId || null, f.periodo || null])]);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));
  return [...bytes.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('') + (anuladas ? `-${anuladas}` : '');
}

// "Saldo esperado" (positivo: nos debe). null si no se escribió; '' si coincide; si no, el aviso.
export function avisoSaldoEsperado(esperado, saldo, moneda) {
  if (esperado === null) return null;
  const dif = Math.round((saldo - esperado) * 100) / 100;
  return dif ? `No coincide: hay ${exacto(Math.abs(dif), moneda)} de diferencia con el saldo esperado.` : '';
}
