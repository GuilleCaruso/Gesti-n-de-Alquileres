// Enviar el recibo de una transferencia por WhatsApp: qué número usar, qué texto escribir y cómo se llama el archivo.
import { money, periodoLabel } from './formato.js';

// Los dígitos del teléfono sin el 54 del país, sin el 0 de larga distancia y sin el 9 de celular.
// Es lo que usan los links de WhatsApp de Deudores y Aumentos.
export function normalizarCelular(telefono) {
  let d = String(telefono || '').replace(/\D/g, '');
  if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.startsWith('9')) d = d.slice(1);
  return d;
}

// Un celular argentino usable: código de área + número = 10 dígitos.
// Un "15" cargado entre el código de área y el número deja más de 10 dígitos y no es válido.
export const celularValido = (telefono) => normalizarCelular(telefono).length === 10;

// El primer inquilino del contrato con celular válido: { persona, telefono } o null.
export function elegirCelular(inquilinos) {
  const persona = (inquilinos || []).filter(Boolean).find((x) => celularValido(x.telefono));
  return persona ? { persona, telefono: persona.telefono } : null;
}

export const mensajeRecibo = ({ nombre, periodo, direccion, importe, moneda, operacion }) =>
  `Hola ${nombre}, te enviamos el recibo del alquiler de ${periodoLabel(periodo)} de ${direccion}: ${money(importe, moneda)} (transferencia, Op. N° ${operacion}). Gracias. Caruso Propiedades`;

export const nombreArchivoRecibo = (numeroContrato, periodo) => `recibo-${numeroContrato || 'sin-numero'}-${periodo}.png`;
