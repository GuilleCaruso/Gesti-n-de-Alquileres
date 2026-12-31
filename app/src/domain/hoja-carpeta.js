// La hoja de cada carpeta: cómo está hoy, los meses del año y qué pasó. Reemplaza a la que estaba: muestra todo.
// No lleva nada reservado al administrador, la imprima quien la imprima: la carpeta la abre cualquiera de la oficina.
import { boletaPendiente, etiquetaBoleta, totalesBoletas } from './boletas-finalizados.js';
import { textoAumento } from './caratula.js';
import { alquilerVigente, cobrosDeFicha, compararNumero, deudas, nombreCompleto } from './consultas.js';
import { depositoCobrado, movimientosDeposito } from './firma.js';
import { exacto, fdate, isoATexto, money, periodoLabel } from './formato.js';
import { diaArgentina, fechaHoraArgentina } from './hoy.js';
import { pagoTotal, sinAumento } from './negocio.js';

export const momento = (en) => en?.toMillis?.() ?? (en ? 0 : Number.MAX_SAFE_INTEGER); // recién guardado: es lo último
export const nombreDe = (t, que) => t.sobre.find((x) => x.que === que)?.nombre || '';

// ---------- qué carpetas hay que volver a imprimir ----------
// `marca` = { hasta, en }: hasta qué ticket tiene la hoja que está en la carpeta. Sin marca nunca se imprimió.
export const esNuevo = (t, marca) => !marca || momento(t.en) > (marca.hasta ? momento(marca.hasta) : -1);
// Imprimir un recibo o abrir WhatsApp queda en la hoja, pero no cambia la carpeta: no obliga a imprimirla de nuevo.
const cambiaLaCarpeta = (t) => t.trabajo !== 'recibos';

// Lo reservado al administrador también cuenta (el cobro a su caja cambia los meses), aunque la hoja no lo detalle.
export function carpetasPendientes(tickets, marcas, contratos) {
  const porContrato = new Map();
  tickets.filter(cambiaLaCarpeta).forEach((t) => t.contratos.forEach((id) => {
    if (esNuevo(t, marcas.get(id))) porContrato.set(id, [...(porContrato.get(id) || []), t]);
  }));
  // la de un contrato borrado ya no se puede armar: lo que pasó queda en el resumen del día
  return contratos.filter((c) => porContrato.has(c.id)).map((contrato) => ({ contrato, tickets: porContrato.get(contrato.id) })).sort((a, b) => compararNumero(a.contrato.numero, b.contrato.numero));
}

// Hasta qué ticket tiene la hoja que se está por imprimir. Nunca antes que la anterior: quien imprime puede no ver el último
// (uno reservado, o uno del año pasado), y lo ya impreso volvería a salir como nuevo.
export const hastaDe = (tickets, nuevos, marca) => ultimoMomento([...tickets, ...(nuevos || []), ...(marca?.hasta ? [{ en: marca.hasta }] : [])]);
export const ultimoMomento = (tickets) => tickets.reduce((u, t) => (t.en && (!u || momento(t.en) > momento(u)) ? t.en : u), null);

// Hasta dónde ya no hace falta volver a leer: el ticket más viejo de lo que quedó sin imprimir o, si no quedó nada, lo último leído.
export function pisoDeLectura(tickets, pendientes) {
  const masViejo = pendientes.flatMap((p) => p.tickets).reduce((v, t) => (t.en && (!v || momento(t.en) < momento(v)) ? t.en : v), null);
  return masViejo || ultimoMomento(tickets);
}

// En la primera impresión del año se ofrece también la hoja final del anterior.
export function faltaLaFinal(marca, nuevos, hoy) {
  const antes = (en) => !!en && diaArgentina(en) < `${hoy.slice(0, 4)}-01-01`;
  return marca ? antes(marca.en) : nuevos.some((t) => antes(t.en));
}

// ---------- lo que dice ----------
const lista = (x) => x.filter(Boolean).join(' · ');
const LARGO = 600; // lo que sigue está en el ticket: una fila más alta que la hoja no se puede cortar
export function textoDelTicket(t) {
  const texto = lista([t.periodo && periodoLabel(t.periodo), t.parte, t.detalle, ...t.cambios.map((c) => `${c.campo}: ${c.antes || '—'} → ${c.ahora || '—'}`), t.anula?.length && `Deshace ${t.anula.join(', ')}`, t.motivo && `Motivo: ${t.motivo}`]);
  return texto.length > LARGO ? `${[...texto].slice(0, LARGO).join('')}… (sigue en el ticket ${t.id})` : texto;
}

export function datosHoja(contrato, { personas, propiedades, pagos, cargos, cobrosFirma, arreglosAbiertos, boletas = [], tickets, deshechos, marca, anio, hoy }) {
  const c = contrato;
  const persona = (id) => { const p = personas.find((x) => x.id === id); return p ? nombreCompleto(p) : ''; };
  const pr = propiedades.find((x) => x.id === c.propertyId) || {};
  const alquiler = alquilerVigente(c, hoy);
  const debe = deudas([c], pagos, hoy, cargos)[0];
  // de uno finalizado, también lo que muestra "Ya se fueron" en Deudores: boletas y otras deudas anotadas, aparte del alquiler
  const boletasDebe = boletas.filter((b) => b.contractId === c.id && boletaPendiente(b));
  const cobrado = depositoCobrado(movimientosDeposito(c.id, cobrosFirma), () => false).monto;
  const arreglos = arreglosAbiertos.filter((a) => a.propertyId === c.propertyId && !a.anulado);
  const deposito = c.deposito ? money(c.deposito, c.moneda) : '';
  return {
    numero: c.numero || '—', direccion: lista([pr.direccion, pr.localidad]) || 'Sin dirección',
    hoy: [
      ['Inquilino', [persona(c.tenantId), persona(c.tenantId2)].filter(Boolean).join(' y ') || '—'],
      ['Propietario', persona(c.ownerId) || '—'],
      ['Alquiler', money(alquiler.monto, c.moneda) + (alquiler.proximo ? ` (desde el ${fdate(alquiler.proximo.fecha)}: ${money(alquiler.proximo.monto, c.moneda)})` : '')],
      ['Próximo aumento', sinAumento(c) ? 'Sin aumento' : c.estado !== 'Activo' ? '—' : `${c.proxAct ? fdate(c.proxAct) : 'Sin fecha'} · ${textoAumento(c).toLowerCase().replace('icl', 'ICL').replace('ipc', 'IPC')}`],
      ['Fin del contrato', lista([c.fin ? fdate(c.fin) : '—', c.estado !== 'Activo' && `${c.estado}${c.finalizadoEl ? ` el ${fdate(c.finalizadoEl)}` : ''}`])],
      ['Debe', lista([debe && `${exacto(debe.saldo, debe.moneda)} (${debe.items.map((i) => periodoLabel(i.periodo).toLowerCase()).join(', ')})`,
        boletasDebe.length && `Boletas y otras deudas: ${totalesBoletas(boletasDebe).texto} (${boletasDebe.map((b) => etiquetaBoleta(b).replace(' · ', ' ')).join(', ')})`]) || 'Nada vencido'],
      ['Depósito', cobrado ? `${exacto(cobrado, c.moneda)} cobrado al firmar` : deposito || '—'],
      ['Arreglos abiertos', arreglos.length ? arreglos.map((a) => `${a.descripcion} (${a.etapa.toLowerCase()})`).join('; ') : 'Ninguno'],
    ],
    meses: cobrosDeFicha(c, pagos, hoy, cargos, 24).filter((p) => p.periodo.startsWith(String(anio))).reverse().map((p) => {
      const total = pagoTotal(p);
      const recibido = p.estado === 'Pagado' ? total : p.pagado || 0;
      const falta = Math.max(0, Math.round((total - recibido) * 100) / 100);
      return { mes: periodoLabel(p.periodo), total: exacto(total, p.moneda), recibido: recibido ? exacto(recibido, p.moneda) : '—',
        fecha: [...new Set((p.cobros || []).map((x) => isoATexto(x.fecha || '')).filter(Boolean))].join(', ') || (recibido && p.fechaPago ? fdate(p.fechaPago) : '—'),
        falta: p.deudaCerrada ? 'Deuda cerrada' : falta ? exacto(falta, p.moneda) : 'Nada' };
    }),
    hechos: tickets.filter((t) => !t.soloAdmin && (!t.en || diaArgentina(t.en).startsWith(String(anio)))).sort((a, b) => momento(b.en) - momento(a.en)).map((t) => {
      const porque = deshechos.get(t.id);
      return { ticket: t, cuando: fechaHoraArgentina(t.en) || 'recién', nuevo: !!marca && esNuevo(t, marca), deshecho: porque ? `Deshecho el ${fechaHoraArgentina(porque.en) || 'recién'} por ${porque.nombre}` : '' };
    }),
  };
}
