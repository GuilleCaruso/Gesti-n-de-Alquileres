// Carátula de un contrato (dos hojas oficio): qué dice cada parte. Se calcula al abrirla; no se guarda nada.
// Lo que no está cargado, o no se sabe con certeza, queda en '' o null: la hoja deja un renglón para completar a mano.
import { alquilerDelPeriodo, garantesDe, mesDelContrato, nombreCompleto } from './consultas.js';
import { fdate, money, nextPeriodo, periodoLabel, prevPeriodo } from './formato.js';
import { mesArgentina } from './hoy.js';
import { sinAumento } from './negocio.js';

// ---------- tipo de garantía ----------
// Dato opcional por garante: `contratos.garantias` = [{ personaId, tipo, detalle }], solo los que lo tienen cargado.
export const TIPOS_GARANTIA = ['Escritura', 'Recibo de sueldo', 'Seguro de caución', 'Otro'];
const texto = (v) => String(v ?? '').trim();

export function garantiaDe(c, personaId) {
  const g = (Array.isArray(c?.garantias) ? c.garantias : []).find((x) => x?.personaId === personaId);
  return { tipo: g?.tipo || '', detalle: g?.detalle || '' };
}
export function textoGarantia({ tipo, detalle } = {}) {
  if (!tipo) return '';
  return tipo === 'Otro' ? texto(detalle) || 'Otro' : tipo;
}
// `filas`: [{ personaId, tipo, detalle }], una por garante del formulario.
export function normalizarGarantias(filas) {
  const vistas = new Set();
  return (filas || []).filter((f) => f?.personaId && TIPOS_GARANTIA.includes(f.tipo) && !vistas.has(f.personaId) && vistas.add(f.personaId))
    .map((f) => ({ personaId: f.personaId, tipo: f.tipo, detalle: f.tipo === 'Otro' ? texto(f.detalle) : '' }));
}

// ---------- alquiler por tramos ----------
// Los importes que se conocen, por meses del contrato ("1-3: $ ..."). Un tramo llega hasta el mes anterior a la próxima
// actualización: lo que sigue no se inventa. Si el contrato se cargó ya empezado, lo de antes no se sabe (monto null).
export function tramosDeAlquiler(c, hoy) {
  const total = mesDelContrato(c, hoy.slice(0, 7))?.total;
  if (!c.inicio || !c.fin || !total) return [];
  const mes = (iso) => iso.slice(0, 7);
  const mesHoy = mes(hoy);
  const historial = c.historial || [];
  const finalizado = c.estado !== 'Activo';
  const ultimaLinea = historial.map((h) => mes(h.fecha)).sort().at(-1) || '';
  // hasta dónde se sabe el alquiler
  let hasta;
  if (finalizado) hasta = c.finalizadoEl ? mes(c.finalizadoEl) : mes(c.fin);
  else if (sinAumento(c)) hasta = mes(c.fin);
  else {
    const antesDelProximo = c.proxAct ? prevPeriodo(mes(c.proxAct)) : '';
    hasta = [antesDelProximo, mesHoy, ultimaLinea].sort().at(-1);
  }
  if (hasta > mes(c.fin)) hasta = mes(c.fin);
  // desde cuándo: el mes de carga, o el primer aumento anotado si es anterior
  const carga = c.creadoEn ? mesArgentina(c.creadoEn) : null;
  const primeraLinea = historial.map((h) => mes(h.fecha)).sort()[0];
  const desde = [carga || mesHoy, primeraLinea].filter(Boolean).sort()[0];
  const tramos = [];
  let n = 1;
  for (let per = mes(c.inicio); per <= hasta; per = nextPeriodo(per), n++) {
    const monto = per < desde ? null : alquilerDelPeriodo(c, per);
    const previo = tramos.at(-1);
    if (previo && previo.monto === monto) previo.hasta = n;
    else tramos.push({ desde: n, hasta: n, monto });
  }
  return tramos;
}
export const textoTramo = (t) => (t.desde === t.hasta ? `${t.desde}` : `${t.desde}-${t.hasta}`);

// "AUMENTO C/3 MESES POR IPC"
export function textoAumento(c) {
  if (sinAumento(c)) return 'SIN AUMENTO';
  const cada = Number(c.frecuencia) > 0 ? ` C/${Number(c.frecuencia)} MESES` : '';
  if (c.tipoAumento === 'Fijo') return `AUMENTO${cada}${c.pctFijo ? ` DEL ${String(c.pctFijo).replace('.', ',')}%` : ' FIJO'}`;
  if (c.tipoAumento === 'Personalizado') return `AUMENTO${cada} PERSONALIZADO`;
  return `AUMENTO${cada}${c.tipoAumento ? ` POR ${c.tipoAumento}` : ''}`;
}

// ---------- hoja 2: una fila por mes ----------
export function mesesDeCaratula(c) {
  const lista = [];
  if (!c.inicio || !c.fin) return lista;
  for (let per = c.inicio.slice(0, 7); per <= c.fin.slice(0, 7) && lista.length < 240; per = nextPeriodo(per)) lista.push({ n: lista.length + 1, mes: periodoLabel(per) });
  return lista;
}
export const FILAS_POR_HOJA = 25;
export function enHojas(filas, porHoja = FILAS_POR_HOJA) {
  const hojas = [];
  for (let i = 0; i < filas.length || !hojas.length; i += porHoja) hojas.push(filas.slice(i, i + porHoja));
  return hojas;
}

export function datosCaratula(c, { personas, propiedades }, hoy) {
  const P = (id) => personas.find((x) => x.id === id);
  const persona = (id) => { const p = P(id); return { nombre: p ? nombreCompleto(p) : '', telefono: texto(p?.telefono) }; };
  const pr = propiedades.find((x) => x.id === c.propertyId) || {};
  const expensas = c.expensas?.aplica ? `Expensas${c.expensas.monto ? ` ${money(c.expensas.monto, c.moneda)}` : ''}` : '';
  return {
    numero: texto(c.numero),
    direccion: [texto(pr.direccion), texto(pr.localidad)].filter(Boolean).join(', '),
    inicio: c.inicio ? fdate(c.inicio) : '', fin: c.fin ? fdate(c.fin) : '',
    propietario: persona(c.ownerId),
    inquilinos: [persona(c.tenantId), ...(c.tenantId2 ? [persona(c.tenantId2)] : [])],
    garantes: garantesDe(c).map((id) => ({ nombre: persona(id).nombre, garantia: textoGarantia(garantiaDe(c, id)) })),
    duracion: mesDelContrato(c, hoy.slice(0, 7))?.total || null,
    aumento: textoAumento(c),
    tramos: tramosDeAlquiler(c, hoy).map((t) => ({ meses: textoTramo(t), importe: t.monto == null ? '' : money(t.monto, c.moneda) })),
    aparte: [texto(c.serviciosACargo), expensas, c.serviciosMes ? `Servicios por mes ${money(c.serviciosMes, c.moneda)}` : ''].filter(Boolean),
    // luz y gas van siempre (con renglón si faltan); agua y municipal, solo si están
    cuentas: [['Luz', texto(pr.nroLuz)], ['Gas', texto(pr.nroGas)], ['Agua', texto(pr.nroAgua)], ['Municipal', texto(pr.nroMunicipal)]].filter(([k, v]) => v || k === 'Luz' || k === 'Gas'),
    hojas: enHojas(mesesDeCaratula(c)),
  };
}
