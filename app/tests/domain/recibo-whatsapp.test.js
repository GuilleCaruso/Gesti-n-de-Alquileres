import { describe, expect, it } from 'vitest';
import { celularValido, elegirCelular, mensajeRecibo, nombreArchivoRecibo, normalizarCelular } from '../../src/domain/recibo-whatsapp.js';

const inq = (id, telefono) => ({ id, nombre: id, telefono });

describe('normalizarCelular', () => {
  it('saca el 54, el 0 y el 9 de adelante', () => {
    expect(normalizarCelular('11 2233-4455')).toBe('1122334455');
    expect(normalizarCelular('+54 9 11 2233-4455')).toBe('1122334455');
    expect(normalizarCelular('011 2233-4455')).toBe('1122334455');
    expect(normalizarCelular('')).toBe('');
    expect(normalizarCelular(null)).toBe('');
  });
});

describe('celularValido', () => {
  it('pide 10 dígitos', () => {
    expect(celularValido('11 2233-4455')).toBe(true);
    expect(celularValido('011 2233-4455')).toBe(true);
    expect(celularValido('2233-4455')).toBe(false);
    expect(celularValido('')).toBe(false);
  });
  it('un 15 entre el código de área y el número no es válido (queda de 12 dígitos)', () => {
    expect(celularValido('011 15 2233-4455')).toBe(false);
  });
});

describe('elegirCelular', () => {
  it('sin celular cargado devuelve null', () => {
    expect(elegirCelular([inq('a', ''), inq('b', undefined)])).toBeNull();
    expect(elegirCelular([])).toBeNull();
    expect(elegirCelular([null])).toBeNull();
  });
  it('con un inquilino devuelve su celular', () => {
    expect(elegirCelular([inq('a', '11 2233-4455')]).persona.id).toBe('a');
  });
  it('con dos inquilinos elige el primero que tiene celular válido', () => {
    expect(elegirCelular([inq('a', ''), inq('b', '11 2233-4455')]).persona.id).toBe('b');
    expect(elegirCelular([inq('a', '011 15 2233-4455'), inq('b', '11 2233-4455')]).persona.id).toBe('b');
    expect(elegirCelular([inq('a', '11 1111-2222'), inq('b', '11 2233-4455')]).persona.id).toBe('a');
  });
});

describe('mensajeRecibo y archivo', () => {
  it('arma el texto pedido', () => {
    const t = mensajeRecibo({ nombre: 'Ana', periodo: '2026-12', direccion: 'Las Lilas 640', importe: 150000, moneda: 'ARS', operacion: 'ABC123' });
    expect(t).toMatch(/^Hola Ana, te enviamos el recibo del alquiler de Diciembre 2026 de Las Lilas 640: /);
    expect(t).toMatch(/\(transferencia, Op\. N° ABC123\)\. Gracias\. Caruso Propiedades$/);
    expect(t).toContain('150.000');
  });
  it('nombra el archivo con el contrato y el mes', () => {
    expect(nombreArchivoRecibo('101', '2026-12')).toBe('recibo-101-2026-12.png');
    expect(nombreArchivoRecibo('', '2026-12')).toBe('recibo-sin-numero-2026-12.png');
  });
});
