// Enviar el recibo de una transferencia por WhatsApp: qué número usar, qué texto escribir y cómo se llama el archivo.
import { money, periodoLabel } from './formato.js';

// Los dígitos del teléfono sin el 54 del país, sin el 0 de larga distancia, sin el 9 de celular y sin el 15
// que se marca entre el código de área y el número (11 15 2233-4455 → 1122334455).
// Es lo que usan los links de WhatsApp del recibo, de Deudores y de Aumentos.
export function normalizarCelular(telefono) {
  let d = String(telefono || '').replace(/\D/g, '');
  if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.startsWith('9')) d = d.slice(1);
  // con código de área de 2, 3 o 4 dígitos y el 15 adelante del número hay 12 dígitos
  if (d.length === 12) {
    const i = [2, 3, 4].find((n) => d.slice(n, n + 2) === '15');
    if (i) d = d.slice(0, i) + d.slice(i + 2);
  }
  return d;
}

// Un celular argentino usable: código de área + número = 10 dígitos, y ningún código de área empieza con 15:
// un "15" + 8 dígitos es un celular sin código de área y no se sabe de dónde es.
export const celularValido = (telefono) => {
  const d = normalizarCelular(telefono);
  return d.length === 10 && !d.startsWith('15');
};

// El primer inquilino del contrato con celular válido: { persona, telefono } o null.
export function elegirCelular(inquilinos) {
  const persona = (inquilinos || []).filter(Boolean).find((x) => celularValido(x.telefono));
  return persona ? { persona, telefono: persona.telefono } : null;
}

export const mensajeRecibo = ({ nombre, periodo, direccion, importe, moneda, operacion }) =>
  `Hola ${nombre}, te enviamos el recibo del alquiler de ${periodoLabel(periodo)} de ${direccion}: ${money(importe, moneda)} (transferencia, Op. N° ${operacion}). Gracias. Caruso Propiedades`;

export const mensajeReciboFirma = ({ nombre, direccion, importe, operaciones }) =>
  `Hola ${nombre}, te enviamos el recibo de la firma del contrato de ${direccion}: ${importe} (transferencia, Op. N° ${operaciones.join(' y ')}). Gracias. Caruso Propiedades`;

export const nombreArchivoRecibo = (numeroContrato, periodo) => `recibo-${numeroContrato || 'sin-numero'}-${periodo}.png`;
