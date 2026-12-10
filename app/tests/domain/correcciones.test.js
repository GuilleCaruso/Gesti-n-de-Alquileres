// Correcciones de la revisión general: una prueba por punto (el número es el del informe).
import { describe, expect, test } from 'vitest';
import { pendienteActualizacion } from '../../src/domain/negocio.js';
import { atencionInmediata, contratosPorTerminar, deudoresSinMontos } from '../../src/domain/inicio.js';
import { numeroALetras } from '../../src/domain/formato.js';
import { cobradoPorMes } from '../../src/domain/inicio.js';
import { compararDeuda } from '../../src/domain/consultas.js';
import { honorariosLabel } from '../../src/domain/negocio.js';
import { hojasCopia } from '../../src/domain/copia.js';
import { mensajeAlIngresar } from '../../src/domain/errores.js';
import { mensajeAlGuardar } from '../../src/domain/errores.js';
import { cobrosDeFicha } from '../../src/domain/consultas.js';
import { fechaPosteriorAHoy } from '../../src/domain/permisos.js';
import { periodoDesdeNecesario } from '../../src/domain/consultas.js';

describe('A1 · desde qué mes se leen los cobros', () => {
  const c = (extra) => ({ id: 'c', estado: 'Activo', inicio: '2024-01-01', ...extra });

  test('un año atrás alcanza si nadie controla desde antes', () => {
    expect(periodoDesdeNecesario([c({ deudaDesde: '2026-11' })], '2025-12', '2026-12-10')).toBe('2025-12');
    expect(periodoDesdeNecesario([], '2025-12', '2026-12-10')).toBe('2025-12');
  });

  test('si un contrato activo controla la deuda desde antes, se lee desde ahí', () => {
    expect(periodoDesdeNecesario([c({ deudaDesde: '2025-09' }), c({ deudaDesde: '2026-11' })], '2025-12', '2026-12-10')).toBe('2025-09');
  });

  test('sin el campo, cuenta el mes en que se cargó el contrato', () => {
    expect(periodoDesdeNecesario([c({ creadoEn: { toDate: () => new Date(2026, 10, 9) } })], '2027-06', '2028-06-01')).toBe('2026-11');
  });

  test('los contratos finalizados no alargan la lectura', () => {
    expect(periodoDesdeNecesario([c({ estado: 'Finalizado', deudaDesde: '2024-01' })], '2025-12', '2026-12-10')).toBe('2025-12');
  });
});

describe('A2 · fecha de pago futura', () => {
  const noche = new Date('2026-12-10T01:00:00Z'); // en Argentina todavía es el 9
  test('hoy y antes se aceptan; después, no', () => {
    expect(fechaPosteriorAHoy('2026-12-09', noche)).toBe(false);
    expect(fechaPosteriorAHoy('2026-11-30', noche)).toBe(false);
    expect(fechaPosteriorAHoy('2026-12-10', noche)).toBe(true);
  });
});

describe('M2 · cobros de la ficha', () => {
  const c = (extra) => ({ id: 'c', estado: 'Activo', inicio: '2025-01-01', fin: '2027-12-31', alquilerActual: 100, diaVencimiento: 10, ...extra });
  const meses = (contrato, pagos = []) => cobrosDeFicha(contrato, pagos, '2026-12-15').map((p) => p.periodo);

  test('no lista los meses anteriores a "Controlar deuda desde"', () => {
    expect(meses(c({ deudaDesde: '2026-10' }))).toEqual(['2026-12', '2026-11', '2026-10']);
  });

  test('un mes anterior con pago registrado se sigue viendo', () => {
    const pago = { id: 'c_2026-03', contractId: 'c', periodo: '2026-03', importe: 100, pagado: 100, cobros: [{ monto: 100 }] };
    expect(meses(c({ deudaDesde: '2026-11' }), [pago])).toEqual(['2026-12', '2026-11', '2026-03']);
  });

  test('vencido sin renovar: se sigue cobrando hasta hoy, y a lo sumo 12 meses', () => {
    expect(meses(c({ fin: '2026-10-31', deudaDesde: '2026-10' }))).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(meses(c({ deudaDesde: '2025-01' }))).toHaveLength(12);
  });
});

describe('M4 · sin permiso no es sin conexión', () => {
  test('un rechazo de la base lo dice', () => {
    expect(mensajeAlGuardar({ code: 'permission-denied' })).toContain('La base no permite este cambio');
    expect(mensajeAlGuardar({ code: 'permission-denied' })).not.toContain('conexión');
  });
  test('el resto sigue como hoy', () => {
    expect(mensajeAlGuardar({ code: 'unavailable' })).toBe('No se pudo guardar. Revisá la conexión e intentá de nuevo.');
    expect(mensajeAlGuardar(undefined)).toBe('No se pudo guardar. Revisá la conexión e intentá de nuevo.');
  });
});

describe('M11 · ingreso: conexión o contraseña', () => {
  test('distingue la falta de conexión de una clave mal escrita', () => {
    expect(mensajeAlIngresar({ code: 'auth/network-request-failed' })).toBe('No se pudo conectar. Revisá la conexión e intentá de nuevo.');
    expect(mensajeAlIngresar({ code: 'auth/invalid-credential' })).toBe('Email o contraseña incorrectos.');
    expect(mensajeAlIngresar({ code: 'auth/wrong-password' })).toBe('Email o contraseña incorrectos.');
    expect(mensajeAlIngresar({ code: 'auth/too-many-requests' })).toContain('Demasiados intentos');
    expect(mensajeAlIngresar({ code: 'auth/internal-error' })).toBe('No se pudo ingresar. Intentá de nuevo.');
  });
});

describe('B1 · honorarios fijos en dólares', () => {
  const h = { tipo: 'fijo', valor: 100 };
  test('en la ficha', () => {
    expect(honorariosLabel(h, 'USD')).toBe('monto fijo US$ 100');
    expect(honorariosLabel(h)).toBe('monto fijo $ 100');
  });
  test('en la copia', () => {
    const hojas = hojasCopia({ personas: [], propiedades: [], pagos: [], contratos: [{ id: 'c', moneda: 'USD', honorarios: h }] });
    expect(hojas[0].data[1]).toContain('US$ 100 fijo');
  });
});

describe('B2 · "Mayor deuda" por moneda', () => {
  test('primero pesos y después dólares, cada uno de mayor a menor', () => {
    const l = [{ moneda: 'USD', saldo: 500 }, { moneda: 'ARS', saldo: 100 }, { moneda: 'USD', saldo: 900 }, { moneda: 'ARS', saldo: 100000 }];
    expect(l.sort(compararDeuda).map((x) => x.moneda + x.saldo)).toEqual(['ARS100000', 'ARS100', 'USD900', 'USD500']);
  });
});

describe('B3 · un pago sin moneda es de la moneda de su contrato', () => {
  test('el gráfico no suma dólares viejos como pesos', () => {
    const r = cobradoPorMes([{ contractId: 'u', cobros: [{ monto: 300, fecha: '2026-12-01' }] }], '2026-12-10', 6, [{ id: 'u', moneda: 'USD' }]);
    expect(r.meses.at(-1).pesos).toBe(0);
    expect(r.hayDolares).toBe(true);
  });
});

describe('B5 · monto en letras con tildes', () => {
  test('veintiún, veintidós, veintitrés, veintiséis', () => {
    expect(numeroALetras(21000)).toBe('veintiún mil');
    expect(numeroALetras(22000)).toBe('veintidós mil');
    expect(numeroALetras(23023)).toBe('veintitrés mil veintitrés');
    expect(numeroALetras(26000000)).toBe('veintiséis millones');
    expect(numeroALetras(124)).toBe('ciento veinticuatro');
  });
});

describe('B8 · desde Inicio se llega al contrato exacto', () => {
  const contrato = { id: 'c1', numero: '1', estado: 'Activo', tenantId: 't', propertyId: 'p', fin: '2026-12-20', diaVencimiento: 10 };
  const deudas = [{ contrato, moneda: 'ARS', saldo: 10, items: [{ periodo: '2026-11' }] }];
  const base = { personas: [], propiedades: [], hoy: '2026-12-10' };
  test('los enlaces llevan el N° exacto', () => {
    const atencion = atencionInmediata({ ...base, deudas, arreglos: [], contratos: [contrato] }).map((x) => x.nav);
    expect(atencion).toContain('/deudores?q=1&n=1');
    expect(atencion).toContain('/contratos?filtro=porvencer&q=1&n=1');
    expect(deudoresSinMontos({ ...base, deudas })[0].nav).toBe('/deudores?q=1&n=1');
    expect(contratosPorTerminar({ ...base, contratos: [contrato] })[0].nav).toBe('/contratos?filtro=porvencer&q=1&n=1');
  });
});

describe('B11 · "cada 24 meses" en un contrato de dos años', () => {
  const c = { frecuencia: 24, fin: '2026-08-31', proxAct: '2026-09-01' };
  test('vencido, no queda como "actualización pendiente"', () => expect(pendienteActualizacion(c, '2026-12-10')).toBe(false));
  test('si el contrato sigue, sí', () => expect(pendienteActualizacion({ ...c, fin: '2028-08-31' }, '2026-12-10')).toBe(true));
  test('con otra frecuencia no cambia nada', () => expect(pendienteActualizacion({ ...c, frecuencia: 6 }, '2026-12-10')).toBe(true));
});
