import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerRuta, mismaPantalla, nombrePantalla, origenAlIr, ORIGENES_CON_RUTA, LEIDOS, rutaCuenta, rutaMovimiento, rutaTitular } from '../../src/domain/rutas.js';

const admin = { rol: 'admin', activo: true };
const empleado = { rol: 'empleado', activo: true };
const d = {
  personas: [{ id: 'per1', nombre: 'Ana', apellido: 'Ejemplo' }, { id: 'per2', nombre: 'Mirta', apellido: 'Prueba' }],
  propiedades: [{ id: 'pro1', direccion: 'Las Lilas 640' }],
  contratos: [{ id: 'con1', numero: '101', propertyId: 'pro1' }, { id: 'con2', numero: '', propertyId: 'pro1' }],
  cuentas: [{ id: 'chica', nombre: 'Caja chica' }, { id: 'grande', nombre: 'Caja grande', soloAdmin: true }],
  familiares: [{ id: 'per2', tipo: 'corriente' }],
  movimientos: [{ id: 'tr1-a', transferenciaId: 'tr1', cuentaId: 'grande' }, { id: 'tr1-b', transferenciaId: 'tr1', cuentaId: 'chica' }],
};
const mov = (tipo, extra = {}) => ({ id: 'm', fecha: '2026-12-10', origen: { tipo, id: 'x' }, reparto: [{ titular: 'prop:per1', monto: 1 }], ...extra });

describe('pantallas y de dónde se vino', () => {
  it('lee la dirección', () => {
    expect(leerRuta('#/propiedades/pro1?tab=contrato')).toMatchObject({ seccion: 'propiedades', id: 'pro1' });
    expect(leerRuta('').seccion).toBe('inicio');
  });
  it('dice el nombre de cada pantalla', () => {
    expect(['#/cobranzas?p=2026-11', '#/propiedades/pro1?tab=cobros', '#/propietarios/per1', '#/familia/per2', '#/caja/chica', '#/propiedades/no-esta', '#/usuarios', ''].map((h) => nombrePantalla(h, d)))
      .toEqual(['Cobranzas y recibos', 'Las Lilas 640', 'Ana Ejemplo', 'Cuenta de Mirta Prueba', 'Caja chica', 'Propiedades', 'Usuarios', 'Inicio']);
  });
  it('se vuelve a la pantalla anterior con sus filtros, y las pestañas de una ficha no cuentan', () => {
    const cobranzas = { hash: '#/cobranzas?p=2026-11&q=lilas', desde: null, pasos: 0 };
    const enFicha = origenAlIr(cobranzas, '#/propiedades/pro1');
    expect(enFicha).toEqual({ desde: '#/cobranzas?p=2026-11&q=lilas', pasos: 1 });
    expect(origenAlIr({ hash: '#/propiedades/pro1', ...enFicha }, '#/propiedades/pro1?tab=contrato&c=con2')).toEqual({ desde: '#/cobranzas?p=2026-11&q=lilas', pasos: 2 });
  });
  it('si se entró directo por un link, sigue sin origen aunque se cambie de contrato', () => {
    expect(origenAlIr({ hash: '#/propiedades/pro1', desde: null, pasos: 0 }, '#/propiedades/pro1?c=con2')).toEqual({ desde: null, pasos: 0 });
  });
  it('las fichas de Ventas y los flujos de Carmencita son pantallas distintas de su lista', () => {
    expect(mismaPantalla('#/carmencita?t=ventas', '#/carmencita?t=ventas&l=1')).toBe(false);
    expect(mismaPantalla('#/cobranzas?p=2026-11', '#/cobranzas?p=2026-12')).toBe(true);
  });
});

describe('a qué lleva la caja', () => {
  it('el titular, a su ficha o a su cuenta corriente; los demás no llevan a nada', () => {
    expect(rutaTitular(d, 'prop:per1')).toBe('/propietarios/per1');
    expect(rutaTitular(d, 'cc:per2')).toBe('/familia/per2');
    for (const t of ['honorarios', 'sinAsignar', 'adelantos', 'compensacion', 'prop:borrada', 'cc:per1', '']) expect(rutaTitular(d, t)).toBe(null);
  });

  // cada tipo de movimiento de la caja tiene que estar decidido: uno nuevo hace fallar esta prueba
  it('todos los tipos de la pantalla están contemplados', () => {
    const [, objeto] = readFileSync(new URL('../../src/ui/modulos/caja.js', import.meta.url), 'utf8').match(/const ORIGENES = \{(.*?)\};/s);
    const tipos = [...objeto.matchAll(/(\w+):/g)].map((x) => x[1]);
    expect(tipos.length).toBeGreaterThan(8);
    expect([...ORIGENES_CON_RUTA].sort()).toEqual(tipos.sort());
  });

  const casos = [
    [mov('cobro', { contractId: 'con1', periodo: '2026-11' }), { ruta: '/cobranzas?p=2026-11&q=101' }],
    [mov('cobro', { contractId: 'con2', periodo: '2026-11' }), { ruta: '/cobranzas?p=2026-11&q=Las+Lilas+640' }],
    [mov('cobro', { contractId: 'borrado', periodo: '2026-11' }), null],
    [mov('gasto', { propertyId: 'pro1' }), { ruta: '/gastos?p=2026-12&pr=pro1' }],
    [mov('arreglo', { propertyId: 'pro1' }), { leer: 'arreglo', id: 'x' }],
    ...['liquidacion', 'adelanto', 'ajusteHonorarios', 'compensacion'].map((t) => [mov(t), { ruta: '/propietarios/per1?liq=x' }]),
    [mov('compensacion', { reparto: [{ titular: 'honorarios', monto: 1 }, { titular: 'compensacion', monto: -1 }] }), null],
    [mov('familia', { reparto: [{ titular: 'cc:per2', monto: 1 }] }), { ruta: '/familia/per2?p=2026-12' }],
    [mov('familia', { reparto: [{ titular: 'honorarios', monto: 1 }] }), { leer: 'renglon', id: 'x' }],
    [mov('retiroHonorarios'), null], [mov('saldoInicial'), null], [mov('desconocido'), null],
  ];
  it.each(casos)('movimiento %#: igual para el administrador y el empleado', (m, esperado) => {
    expect(rutaMovimiento(d, m, admin)).toEqual(esperado);
    expect(rutaMovimiento(d, m, empleado)).toEqual(esperado);
  });
  it('una cuenta, con el filtro del titular: el empleado nunca a una reservada', () => {
    expect(rutaCuenta(d, 'grande', admin, 'prop:per1')).toBe('/caja/grande?t=prop%3Aper1');
    expect(rutaCuenta(d, 'grande', empleado)).toBe(null);
    expect(rutaCuenta(d, 'chica', empleado)).toBe('/caja/chica');
  });
  it('una transferencia lleva a la otra cuenta, y el empleado nunca a una reservada', () => {
    const enChica = mov('transferencia', { id: 'tr1-b', transferenciaId: 'tr1' });
    expect(rutaMovimiento(d, enChica, admin)).toEqual({ ruta: '/caja/grande?p=2026-12' });
    expect(rutaMovimiento(d, enChica, empleado)).toBe(null);
  });
  it('lo que se lee al tocarlo: el arreglo por su etapa y el renglón por su mes', () => {
    expect(LEIDOS.arreglo[1](d, { etapa: 'Arreglado', movimientoId: 'm1', fechaArreglado: '2026-11-07', propertyId: 'pro1' })).toBe('/arreglos?t=arreglados&p=2026-11&pr=pro1');
    expect(LEIDOS.arreglo[1](d, { etapa: 'Arreglado', fechaArreglado: '2026-11-07', propertyId: 'pro1' })).toBe('/arreglos?t=apagar&pr=pro1');
    expect(LEIDOS.propiedadDelGasto[1](d, { propertyId: 'pro1' })).toBe('/propiedades/pro1');
    expect(LEIDOS.propiedadDelGasto[1](d, { propertyId: 'otra' })).toBe(null);
    expect(LEIDOS.arreglo[1](d, { etapa: 'En curso', propertyId: 'pro1' })).toBe('/arreglos?t=encurso&pr=pro1');
    expect(LEIDOS.renglon[1](d, { personaId: 'per2', fecha: '2026-10-01' })).toBe('/familia/per2?p=2026-10');
    expect(LEIDOS.renglon[1](d, { personaId: 'per1', fecha: '2026-10-01' })).toBe(null);
  });
});
