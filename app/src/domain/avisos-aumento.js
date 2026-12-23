// A qué inquilinos hay que avisarles un aumento ya aplicado, y el texto del WhatsApp.
import { compararNumero, contratosActivos, ultimoAumento } from './consultas.js';
import { fdate, money } from './formato.js';

export const DIAS_PARA_AVISAR = 60;

// Desde qué fecha de "rige desde" todavía se avisa: hoy menos 60 días.
export const corteAvisos = (hoy) => new Date(Date.parse(`${hoy}T12:00:00Z`) - DIAS_PARA_AVISAR * 86400000).toISOString().slice(0, 10);

export const idAviso = (contractId, fecha) => `${contractId}_${fecha}`;

// El último aumento de cada contrato activo que rige desde el corte, con su aviso (o null). Un aumento deshecho ya no
// es el último, así que su aviso deja de contar. Si se rehízo en la misma fecha con otro monto, el aviso queda en
// `viejo` y el contrato vuelve a estar pendiente.
export function aumentosParaAvisar(contratos, avisos, hoy) {
  const corte = corteAvisos(hoy);
  const porId = new Map((avisos || []).map((a) => [a.id, a]));
  return contratosActivos(contratos)
    .map((contrato) => ({ contrato, linea: ultimoAumento(contrato) }))
    .filter((x) => x.linea && x.linea.fecha >= corte)
    .map((x) => {
      const a = porId.get(idAviso(x.contrato.id, x.linea.fecha)) || null;
      const vale = a?.nuevo === x.linea.nuevo;
      return { ...x, aviso: vale ? a : null, viejo: vale ? null : a };
    })
    .sort((a, b) => compararNumero(a.contrato.numero, b.contrato.numero));
}

export const mensajeAumento = ({ nombre, direccion, nuevo, moneda, fecha }) =>
  `Notificación automática de aumento de alquiler:\nHola ${nombre || ''}! Te escribimos de Caruso Propiedades para avisarte que, según tu contrato, a partir del ${fdate(fecha)} el alquiler de ${direccion} pasa a ser de ${money(nuevo, moneda)}. Cualquier consulta, quedamos a disposición.`;
