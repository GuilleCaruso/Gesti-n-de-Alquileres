import { describe, expect, test } from 'vitest';
import { aumentosParaAvisar, corteAvisos, mensajeAumento } from '../../src/domain/avisos-aumento.js';
import { deshacerUltimoAumento } from '../../src/domain/consultas.js';

const HOY = '2026-12-22';
const contrato = (id, fecha, extra = {}) => ({
  id, numero: id.slice(1), estado: 'Activo', tipoAumento: 'ICL', alquilerActual: 110000,
  historial: fecha ? [{ fecha, anterior: 100000, nuevo: 110000, indice: 'ICL 10%' }] : [], ...extra,
});
const ids = (lista) => lista.map((x) => x.contrato.id);

describe('a quién hay que avisar un aumento', () => {
  test('aplicado y sin aviso entra; con aviso registrado queda marcado', () => {
    const lista = aumentosParaAvisar([contrato('c2', '2026-12-01'), contrato('c1', '2027-01-01')], [{ id: 'c2_2026-12-01', nuevo: 110000 }], HOY);
    expect(ids(lista)).toEqual(['c1', 'c2']);
    expect(lista.map((x) => !!x.aviso)).toEqual([false, true]);
  });
  test('sin aumento, deshecho, renovación o contrato finalizado no entran', () => {
    const deshecho = contrato('c3', '2026-12-01');
    const renovado = contrato('c4', '2026-12-01', { historial: [{ fecha: '2026-12-01', anterior: 1, nuevo: 2, renovacion: true }] });
    const lista = aumentosParaAvisar([contrato('c1', ''), contrato('c2', '2026-12-01', { estado: 'Finalizado' }), { ...deshecho, ...deshacerUltimoAumento(deshecho) }, renovado], [], HOY);
    expect(lista).toEqual([]);
  });
  test('el aviso de un aumento anterior no cuenta para el último', () => {
    const [x] = aumentosParaAvisar([contrato('c1', '2026-12-01')], [{ id: 'c1_2026-09-01' }], HOY);
    expect(x.aviso).toBeNull();
  });
  test('rehecho en la misma fecha con otro monto: vuelve a pendiente y guarda lo que se le dijo', () => {
    const [x] = aumentosParaAvisar([contrato('c1', '2026-12-01')], [{ id: 'c1_2026-12-01', nuevo: 105000 }], HOY);
    expect(x.aviso).toBeNull();
    expect(x.viejo.nuevo).toBe(105000);
  });
  test('justo 60 días entra, 61 no', () => {
    expect(corteAvisos(HOY)).toBe('2026-10-23');
    expect(ids(aumentosParaAvisar([contrato('c1', '2026-10-23'), contrato('c2', '2026-10-22')], [], HOY))).toEqual(['c1']);
  });
  // sin teléfono igual está en la lista (la pantalla lo muestra "Sin teléfono")
  test('no depende del teléfono del inquilino', () => {
    expect(ids(aumentosParaAvisar([contrato('c1', '2026-12-01', { tenantId: 'sin-telefono' })], [], HOY))).toEqual(['c1']);
  });
  test('el mensaje empieza con el encabezado y sigue con el texto de siempre', () => {
    const texto = mensajeAumento({ nombre: 'Ana', direccion: 'Belgrano 1', nuevo: 656000, moneda: 'ARS', fecha: '2026-12-01' });
    expect(texto.startsWith('Notificación automática de aumento de alquiler:\nHola Ana! Te escribimos de Caruso Propiedades')).toBe(true);
    expect(texto).toContain('a partir del 1/12/2026 el alquiler de Belgrano 1 pasa a ser de $ 656.000. Cualquier consulta, quedamos a disposición.');
  });
});
