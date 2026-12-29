// Página /resumen: la frase del mes, si los honorarios están completos, quién entró y se fue, y las listas.
// Que los números sean los de Inicio lo controla además la prueba en el navegador (flujo-pagina-resumen).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { armarResumen, comoViene, entraronYSeFueron, honorariosCompletos } from '../../src/domain/pagina-resumen.js';

describe('cómo viene el mes', () => {
  test.each([
    [0, 185, '2026-12-01', 'recién empieza'], [185, 185, '2026-12-10', 'recién empieza'],
    [95, 100, '2026-12-11', 'viene muy bien'], [949, 1000, '2026-12-11', 'viene bien'], [85, 100, '2026-12-29', 'viene bien'],
    [849, 1000, '2026-12-29', 'viene atrasado'], [0, 10, '2026-12-11', 'viene atrasado'],
  ])('%i de %i el %s: %s', (pagados, total, hoy, frase) => expect(comoViene(pagados, total, hoy)).toBe(frase));
});

describe('honorarios con datos completos', () => {
  const mov = (id, extra = {}) => ({ id, tipo: 'ingreso', origen: { tipo: 'cobro' }, fecha: '2026-11-05', reparto: [], ...extra });
  const pago = (...cobros) => ({ cobros, pagado: 1 });
  const cobro = (movimientoId, fecha = '2026-11-05') => ({ monto: 1, fecha, ...(movimientoId ? { movimientoId } : {}) });
  const completos = (pagos, movs, estricto = true) => honorariosCompletos(pagos, movs, '2026-11', estricto);
  test('cada cobro del mes con su movimiento', () => expect(completos([pago(cobro('a'), cobro('b'))], [mov('a'), mov('b')])).toBe(true));
  test('un cobro a una cuenta corriente vale (su movimiento es de monto 0)', () => expect(completos([pago(cobro('a'))], [mov('a', { monto: 0, valor: 100 })])).toBe(true));
  test('falta un movimiento (una cuenta que no puede ver) o está anulado: no se muestra, ni este mes ni el anterior', () => {
    for (const estricto of [true, false]) {
      expect(completos([pago(cobro('a'), cobro('b'))], [mov('a')], estricto)).toBe(false);
      expect(completos([pago(cobro('a'))], [mov('a', { anulado: { por: 'x' } })], estricto)).toBe(false);
    }
  });
  test('un cobro sin movimiento, de antes de la caja: el mes anterior no está completo; en el actual Inicio tampoco lo cuenta', () => {
    expect(completos([pago(cobro('a'), cobro())], [mov('a')])).toBe(false);
    expect(completos([pago(cobro('a'), cobro())], [mov('a')], false)).toBe(true);
  });
  test('un pago viejo sin lista de cobros, o ningún cobro: no está completo', () => {
    expect(completos([{ pagado: 100, fechaPago: '2026-11-04' }, pago(cobro('a'))], [mov('a')])).toBe(false);
    expect(completos([], [])).toBe(false);
  });
  test('los cobros de otro mes no cuentan', () => expect(completos([pago(cobro('a'), cobro('z', '2026-12-02'))], [mov('a')])).toBe(true));
});

describe('entraron y se fueron', () => {
  const c = (id, extra) => ({ id, propertyId: 'p' + id, tenantId: 't' + id, estado: 'Activo', inicio: '2025-01-01', ...extra });
  const cuenta = (...lista) => entraronYSeFueron(lista, '2026-12-29');
  test('los que empezaron y los que se finalizaron este mes', () => {
    expect(cuenta(c(1, { inicio: '2026-12-01' }), c(2, { inicio: '2026-12-29' }), c(3, { inicio: '2026-12-30' }), c(4, { inicio: '2026-11-30' }),
      c(5, { estado: 'Finalizado', finalizadoEl: '2026-12-02' }), c(6, { estado: 'Finalizado', finalizadoEl: '2026-11-30' }))).toEqual({ entraron: 2, seFueron: 1 });
  });
  test('un contrato nuevo del mismo inquilino en la misma propiedad no cuenta, aunque empiece el mes que viene', () => {
    const viejo = c(1, { estado: 'Finalizado', finalizadoEl: '2026-12-15' });
    const nuevo = (inicio) => c(2, { propertyId: 'p1', tenantId: 't1', inicio });
    expect(cuenta(viejo, nuevo('2026-12-16'))).toEqual({ entraron: 0, seFueron: 0 });
    expect(cuenta(viejo, nuevo('2027-01-01'))).toEqual({ entraron: 0, seFueron: 0 });
  });
  test('uno dado de baja antes de empezar ni entró ni se fue', () => {
    expect(cuenta(c(1, { inicio: '2026-12-20', estado: 'Finalizado', finalizadoEl: '2026-12-10' }))).toEqual({ entraron: 0, seFueron: 0 });
  });
});

describe('armarResumen', () => {
  const contrato = (n, extra = {}) => ({ id: 'c' + n, numero: String(n), propertyId: 'p' + n, tenantId: 't' + n, estado: 'Activo', moneda: 'ARS', alquilerActual: 100000, inicio: '2026-01-01', fin: '2027-12-31', deudaDesde: '2026-12', diaVencimiento: 10, ...extra });
  const con = (contratos, extra = {}) => armarResumen({
    contratos, personas: contratos.map((c, i) => ({ id: c.tenantId, nombre: 'Persona', apellido: String(i + 1) })), propiedades: contratos.map((c, i) => ({ id: c.propertyId, direccion: 'Calle ' + (i + 1) })),
    pagos: [], cargos: { gastos: [], arreglos: [] }, arreglos: [], movimientos: [], ...extra,
  }, '2026-12-29');
  const siete = [1, 2, 3, 4, 5, 6, 7].map((n) => contrato(n, n <= 2 ? { deudaDesde: '2026-11' } : {}));

  test('muestra hasta 5 deudores, los de más meses primero, y cuántos quedan', () => {
    const { deben } = con(siete);
    expect(deben).toMatchObject({ total: 7, detalle: '2 deben 2 meses o más', mas: 'Y 2 más, que deben 1 mes' });
    expect(deben.filas).toHaveLength(5);
    expect(deben.filas[0]).toEqual({ titulo: 'Persona 1', detalle: 'Debe 2 meses', monto: '$ 200.000' });
  });
  test('si los que quedan no deben lo mismo, no dice cuántos meses', () => {
    expect(con(siete.map((c, i) => (i < 6 ? { ...c, deudaDesde: '2026-11' } : c))).deben.mas).toBe('Y 2 más');
  });
  test('los pesos y los dólares van aparte', () => {
    expect(con([contrato(1), contrato(2, { moneda: 'USD', alquilerActual: 500 })]).mes.falta).toEqual(['$ 100.000', 'US$ 500']);
  });
  test('arreglos: solo los urgentes en la lista, y cuántos hay sin urgencia', () => {
    const a = (id, urgente) => ({ id, propertyId: 'p1', descripcion: 'Gotea', etapa: 'Pendiente', urgente, fechaAviso: '2026-12-26' });
    expect(con([contrato(1)], { arreglos: [a('1', false), a('2', true), a('3', false)] }).arreglos).toEqual({ otros: 2, total: 1, filas: [{ titulo: 'Calle 1', detalle: 'Gotea (avisado hace 3 días)' }], mas: '' });
  });
  test('contratos por terminar: los vencidos primero', () => {
    const r = con([contrato(1, { fin: '2027-01-31' }), contrato(2, { fin: '2026-11-30' }), contrato(3)]).contratos;
    expect(r).toMatchObject({ total: 2, detalle: '1 ya venció', filas: [{ titulo: 'Calle 2', detalle: 'Venció el 30/11/2026' }, { titulo: 'Calle 1', detalle: 'Termina el 31/01/2027' }] });
  });
  test('propiedades: las dadas de baja no son desocupadas', () => {
    const propiedades = [{ id: 'p1' }, { id: 'x', estado: 'Disponible' }, { id: 'y', estado: 'En mantenimiento' }, { id: 'z', estado: 'Baja' }];
    expect(con([contrato(1)], { propiedades }).propiedades).toMatchObject({ alquiladas: 1, desocupadas: 2 });
  });
  test('sin nada cargado no se rompe', () => {
    expect(con([])).toMatchObject({ mes: { total: 0 }, deben: { total: 0, mas: '' }, honorarios: { mes: { ARS: 0, USD: 0 }, anterior: null } });
  });
  test('lo que se guarda en el teléfono no lleva documentos: ni teléfonos ni DNI', () => {
    const personas = [{ id: 't1', nombre: 'Persona', apellido: '1', dni: '20.000.000', telefono: '11 0000-0000' }];
    const texto = JSON.stringify(con([contrato(1)], { personas }));
    expect(texto).toContain('Persona 1');
    expect(texto).not.toMatch(/20\.000\.000|0000-0000|t1/);
  });
});

describe('la página instalada', () => {
  const leer = (...p) => readFileSync(resolve(__dirname, '../..', ...p), 'utf8');
  test('abre directo /resumen/ y es otra app que la de la oficina', () => {
    expect(JSON.parse(leer('public/resumen/manifest.webmanifest'))).toMatchObject({ id: '/resumen/', start_url: '/resumen/', scope: '/resumen/', display: 'standalone' });
  });
  test('la copia para abrir sin internet es solo de /resumen/ y no pasa por Firebase', () => {
    expect(leer('resumen/index.html')).toContain("register('/resumen/sw.js')");
    expect(leer('public/resumen/sw.js')).toMatch(/method !== 'GET' \|\| new URL\(e\.request\.url\)\.origin !== self\.location\.origin\) return/);
  });
});
