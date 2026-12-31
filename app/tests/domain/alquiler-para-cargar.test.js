// Con qué alquiler se carga un mes a una cuenta corriente, y con cuál queda al deshacerlo. Importes inventados.
import { describe, expect, test } from 'vitest';
import { tandasRevertir } from '../../src/domain/caja.js';
import { alquilerParaCargar, cobroDelMes } from '../../src/domain/consultas.js';

const contrato = (extra = {}) => ({ id: 'c1', estado: 'Activo', moneda: 'ARS', alquilerActual: 80000, inicio: '2026-01-01', fin: '2027-12-31', diaVencimiento: 10, ...extra });
// un mes que se cargó y se anuló: pendiente, con el importe viejo
const anulado = (extra = {}) => ({ id: 'c1_2026-12', contractId: 'c1', periodo: '2026-12', moneda: 'ARS', importe: 90000, expensas: 5000, servicios: 0, estado: 'Pendiente', pagado: 0, cobros: [], ...extra });

describe('alquiler para cargar a una cuenta corriente', () => {
  test('un mes anulado conserva el importe viejo; se propone el del contrato y se dice cuál tenía', () => {
    const c = contrato();
    const mes = cobroDelMes(c, '2026-12', [anulado()]);
    expect(mes.importe).toBe(90000);
    expect(alquilerParaCargar(c, mes)).toEqual({ importe: 80000, editable: true, guardado: 90000 });
  });
  test('sin nada guardado, o si coincide, no hay nada que avisar', () => {
    const c = contrato();
    expect(alquilerParaCargar(c, cobroDelMes(c, '2026-12', []))).toEqual({ importe: 80000, editable: true, guardado: null });
    expect(alquilerParaCargar(c, anulado({ importe: 80000 }))).toEqual({ importe: 80000, editable: true, guardado: null });
  });
  test('con cobros no se cambia, tampoco en un dato viejo sin lista de cobros', () => {
    const fijo = { importe: 90000, editable: false, guardado: null };
    expect(alquilerParaCargar(contrato(), anulado({ pagado: 100, cobros: [{ monto: 100 }] }))).toEqual(fijo);
    expect(alquilerParaCargar(contrato(), anulado({ pagado: 100, cobros: undefined }))).toEqual(fijo);
  });
  test('un mes de solo cargos no tiene alquiler que corregir', () => {
    expect(alquilerParaCargar(contrato(), { ...anulado(), importe: 0, soloCargos: true })).toEqual({ importe: 0, editable: false, guardado: null });
  });
  test('usa el proporcional y el alquiler que regía ese mes', () => {
    expect(alquilerParaCargar(contrato({ inicio: '2026-12-17', alquilerActual: 310000 }), anulado()).importe).toBe(150000);
    const conAumento = contrato({ historial: [{ fecha: '2026-12-01', anterior: 70000, nuevo: 80000 }] });
    expect(alquilerParaCargar(conAumento, anulado()).importe).toBe(80000);
    expect(alquilerParaCargar(conAumento, anulado({ periodo: '2026-11' })).importe).toBe(70000);
  });
});

describe('deshacer un mes con el alquiler corregido', () => {
  const pendiente = { estado: 'Pendiente', pagado: 0, cobros: [] };
  const cobro = (extra) => ({ monto: 10, fecha: '2026-12-15', cuentaCorriente: 'x', ...extra });
  test('al quedar sin cobros vuelve el importe de antes, recién en la última tanda', () => {
    const t = tandasRevertir([cobro(), cobro(), cobro(), cobro()], { ...pendiente, importe: 90000 });
    expect(t.map((x) => x.pago.importe)).toEqual([undefined, 90000]);
    expect(t.at(-1).pago).toEqual({ ...pendiente, importe: 90000 });
  });
  test('sin corrección, el importe no se toca', () => {
    expect(tandasRevertir([cobro()], pendiente)[0].pago).toEqual(pendiente);
  });
});
