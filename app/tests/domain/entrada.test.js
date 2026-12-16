// Pruebas de dominio de la pantalla "Entrada" y de contratos con varios garantes.
import { describe, expect, test } from 'vitest';
import { garantesDe, normalizarGarantes } from '../../src/domain/consultas.js';
import { copiaCompleta, hojasCopia } from '../../src/domain/copia.js';
import {
  armarLoteConfirmacion,
  buscarPersonaPorDni,
  calcularFinEntrada,
  cambiosEnExistentes,
  contarParaConfirmar,
  entradaVacia,
  mesesPrimerMesFirma,
  normalizarDni,
  ordenarEntradas,
  revisarEntrada,
  textoPrimerMesFirma,
  validarAntesDeConfirmar,
} from '../../src/domain/entrada.js';

const personaCompleta = (nombre, apellido, dni, extra = {}) => ({
  modo: 'nueva',
  id: null,
  datos: {
    tratamiento: 'Señor',
    nombre,
    apellido,
    dni,
    cuit: '',
    nacionalidad: 'Argentina',
    estadoCivil: 'Soltero',
    telefono: '11 5555-0000',
    email: '',
    domicilio: 'Calle Ficticia 100',
    ...extra,
  },
});

function entradaMinimaApp() {
  const e = entradaVacia('2027-01-01');
  e.id = 'ent1';
  e.propiedad.datos.direccion = 'Los Aromos 123';
  e.propiedad.datos.localidad = 'Villa Prueba';
  e.propietario.datos.nombre = 'Sofía';
  e.propietario.datos.apellido = 'Luna';
  e.inquilinos[0].datos.nombre = 'Mateo';
  e.inquilinos[0].datos.apellido = 'Paz';
  e.condiciones.numero = '501';
  e.condiciones.alquiler = 450000;
  return e;
}

function entradaCompleta() {
  const e = entradaMinimaApp();
  e.propiedad.datos.partido = 'Moreno';
  e.propiedad.datos.descripcionContrato = 'Casa de 3 ambientes con patio';
  e.propiedad.datos.instalaciones = 'Termotanque y cocina';
  e.propietario = personaCompleta('Sofía', 'Luna', '20.111.222', { tratamiento: 'Señora' });
  e.inquilinos = [personaCompleta('Mateo', 'Paz', '30.222.333', { domicilio: '' })];
  e.garantes = [personaCompleta('Bruno', 'Vega', '25.333.444')];
  e.condiciones.destino = 'Vivienda familiar';
  e.condiciones.multaDiariaPct = 0.5;
  e.condiciones.serviciosACargo = 'Luz, gas y agua';
  e.condiciones.deposito = 450000;
  e.condiciones.primerMesFirma = '2027-01';
  return e;
}

describe('fechas en Entrada', () => {
  test('calcula fin según inicio y plazo en meses, incluyendo bisiestos y fines de mes', () => {
    expect(calcularFinEntrada('2027-01-01', 24)).toBe('2028-12-31');
    expect(calcularFinEntrada('2026-03-01', 24)).toBe('2028-02-29'); // 2028 es bisiesto
    expect(calcularFinEntrada('2027-01-15', 12)).toBe('2028-01-14');
    expect(calcularFinEntrada('2027-01-01', 0)).toBe('');
    expect(calcularFinEntrada('fecha-mala', 24)).toBe('');
  });
});

describe('revisión en dos grupos (app vs contrato)', () => {
  test('una entrada mínima para la app se puede enviar, aunque falten datos para el contrato', () => {
    const e = entradaMinimaApp();
    e.condiciones.primerMesFirma = '';
    const rev = revisarEntrada(e);
    expect(rev.faltanApp).toEqual([]);
    expect(rev.listaParaEnviar).toBe(true);
    // faltan datos de contrato en propiedad, propietario, inquilino, garantes (0) y condiciones
    const campos = rev.faltanContrato.map((f) => f.campo);
    expect(campos).toContain('partido');
    expect(campos).toContain('descripcionContrato');
    expect(campos).toContain('instalaciones');
    expect(campos).toContain('Propietario.domicilio');
    expect(campos).toContain('garantes');
    expect(campos).toContain('destino');
    expect(campos).toContain('multaDiariaPct');
    expect(campos).toContain('serviciosACargo');
    expect(campos).toContain('deposito');
    expect(campos).toContain('primerMesFirma');
    // domicilio NO se pide al inquilino
    expect(campos).not.toContain('Inquilino.domicilio');
  });

  test('punto 4: primer mes que se paga al firmar propone el mes de inicio, acepta Ninguno y formatea AAAA-MM', () => {
    const vacia = entradaVacia('2027-01-01');
    expect(vacia.condiciones.primerMesFirma).toBe('2027-01');
    expect(mesesPrimerMesFirma('2027-01-01')).toEqual(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04']);
    expect(mesesPrimerMesFirma('2027-01-01', '2026-10')).toContain('2026-10');
    expect(textoPrimerMesFirma('2027-01')).toBe('Enero 2027');
    expect(textoPrimerMesFirma('ninguno')).toBe('Ninguno');
    expect(textoPrimerMesFirma('')).toBe('—');
    const e = entradaCompleta();
    e.condiciones.primerMesFirma = 'ninguno';
    expect(revisarEntrada(e).faltanApp).toEqual([]);
    expect(revisarEntrada(e).faltanContrato).toEqual([]);
  });

  test('una entrada completa no tiene faltantes en ningún grupo (aunque el inquilino no tenga domicilio)', () => {
    const rev = revisarEntrada(entradaCompleta());
    expect(rev.faltanApp).toEqual([]);
    expect(rev.faltanContrato).toEqual([]);
    expect(rev.listaParaEnviar).toBe(true);
  });

  test('domicilio se pide en "para el contrato" a propietario y garantes, nunca a inquilinos', () => {
    const e = entradaCompleta();
    e.propietario.datos.domicilio = '';
    e.inquilinos[0].datos.domicilio = '';
    e.garantes[0].datos.domicilio = '';
    const rev = revisarEntrada(e);
    expect(rev.faltanApp).toEqual([]);
    const campos = rev.faltanContrato.map((f) => f.campo);
    expect(campos).toEqual(['Propietario.domicilio', 'Garante.domicilio']);
  });

  test('bloquea en "para la app" cuando faltan obligatorios o hay errores de negocio', () => {
    const e = entradaVacia('2027-01-01');
    e.garantes = [{ modo: 'nueva', id: null, datos: { nombre: 'SoloNombre', apellido: '' } }];
    e.condiciones.fin = '2026-12-01'; // anterior al inicio
    e.condiciones.diaPagoDesde = 15;
    e.condiciones.diaPagoHasta = 10;
    e.condiciones.tipoAumento = 'Fijo';
    e.condiciones.pctFijo = null;
    e.condiciones.honorarios = { tipo: 'porcentaje', valor: 150 };
    const rev = revisarEntrada(e);
    expect(rev.listaParaEnviar).toBe(false);
    const textos = rev.faltanApp.map((f) => f.texto);
    expect(textos.some((t) => t.includes('dirección'))).toBe(true);
    expect(textos.some((t) => t.includes('Garante: falta el apellido'))).toBe(true);
    expect(textos.some((t) => t.includes('N° de contrato'))).toBe(true);
    expect(textos.some((t) => t.includes('posterior al inicio'))).toBe(true);
    expect(textos.some((t) => t.includes('desde" no puede ser mayor'))).toBe(true);
    expect(textos.some((t) => t.includes('% fijo'))).toBe(true);
    expect(textos.some((t) => t.includes('honorarios'))).toBe(true);
  });

  test('detecta DNI duplicado (contra la base o dentro de la misma entrada) y roles incompatibles', () => {
    const personas = [{ id: 'p1', nombre: 'Ana', apellido: 'Ejemplo', dni: '30.222.333', roles: ['Propietario'] }];
    const e = entradaCompleta();
    // Mateo (inquilino nuevo) tiene el mismo DNI que p1
    let rev = revisarEntrada(e, { personas });
    expect(rev.faltanApp.some((f) => f.texto.includes('30.222.333') && f.texto.includes('Ana Ejemplo'))).toBe(true);

    // Mismo DNI entre propietario nuevo y garante nuevo
    const e2 = entradaCompleta();
    e2.garantes[0].datos.dni = '20111222';
    rev = revisarEntrada(e2);
    expect(rev.faltanApp.some((f) => f.texto.includes('repetido'))).toBe(true);

    // Misma persona existente como propietario y garante
    const e3 = entradaCompleta();
    e3.propietario = { modo: 'existente', id: 'p1', datos: { nombre: 'Ana', apellido: 'Ejemplo', dni: '30.222.333' } };
    e3.garantes = [{ modo: 'existente', id: 'p1', datos: { nombre: 'Ana', apellido: 'Ejemplo', dni: '30.222.333' } }];
    rev = revisarEntrada(e3, { personas });
    expect(rev.faltanApp.some((f) => f.texto.includes('misma persona que el propietario'))).toBe(true);
  });

  test('buscarPersonaPorDni normaliza puntos y espacios', () => {
    const personas = [{ id: 'p1', nombre: 'Ana', apellido: 'Ejemplo', dni: '28.456.789' }];
    expect(normalizarDni('28.456.789')).toBe('28456789');
    expect(buscarPersonaPorDni(personas, '28456789')?.id).toBe('p1');
    expect(buscarPersonaPorDni(personas, '28 456 789', 'p1')).toBe(null);
  });
});

describe('cambios en existentes y validación previa en servidor', () => {
  const personas = [
    { id: 'pProp', nombre: 'Elena', apellido: 'Ríos', dni: '22.000.111', domicilio: 'Vieja 10', telefono: '11 1111', roles: ['Propietario'] },
    { id: 'pOtro', nombre: 'Diego', apellido: 'Sosa', dni: '24.000.222', roles: ['Propietario'] },
  ];
  const propiedades = [
    { id: 'pr1', direccion: 'Pinos 50', localidad: 'Paso del Rey', partido: '', ownerId: 'pProp', tipo: 'Casa', estado: 'Disponible' },
  ];

  test('muestra antes y después sin pisar campos con vacío, e incluye cambio de dueño', () => {
    const e = entradaCompleta();
    e.propiedad = {
      modo: 'existente',
      id: 'pr1',
      base: { ...propiedades[0], ownerId: 'pProp' },
      datos: { ...propiedades[0], partido: 'Moreno', descripcionContrato: 'Lote amplio' },
    };
    e.propietario = {
      modo: 'existente',
      id: 'pOtro',
      base: { nombre: 'Diego', apellido: 'Sosa', dni: '24.000.222', domicilio: '', telefono: '' },
      datos: { nombre: 'Diego', apellido: 'Sosa', dni: '24.000.222', domicilio: 'Nueva 200', telefono: '' },
    };
    const diffs = cambiosEnExistentes(e, { personas, propiedades });
    expect(diffs).toHaveLength(2);
    expect(diffs[0].cambios.map((c) => c.campo)).toEqual(['partido', 'descripcionContrato', 'ownerId']);
    expect(diffs[1].cambios).toEqual([{ campo: 'domicilio', etiqueta: 'Domicilio', antes: '—', despues: 'Nueva 200', cambioTambienEnFicha: false }]);
  });

  test('punto 1: no pisa cambios posteriores en la ficha si el campo no se tocó en la entrada, y valida con la ficha actual', () => {
    // Al elegir a Elena tenía tel '11 1111' y sin domicilio; luego alguien corrigió en Personas tel -> '11 9999' y domicilio -> 'Av. Actual 50'
    const baseElena = { tratamiento: 'Señora', nombre: 'Elena', apellido: 'Ríos', dni: '22.000.111', cuit: '', nacionalidad: 'Argentina', estadoCivil: 'Soltera', telefono: '11 1111', email: '', domicilio: '' };
    const fichaActual = [{ id: 'pProp', ...baseElena, telefono: '11 9999', domicilio: 'Av. Actual 50', roles: ['Propietario'] }];
    const e = entradaCompleta();
    e.propietario = { modo: 'existente', id: 'pProp', base: { ...baseElena }, datos: { ...baseElena } };

    // Ningún campo tocado en la entrada -> cero diffs y cero cambios en el lote (no pisa el tel '11 9999')
    expect(cambiosEnExistentes(e, { personas: fichaActual, propiedades: [] })).toEqual([]);
    const plan = armarLoteConfirmacion(e, {
      personas: fichaActual,
      propiedades: [],
      nuevosIds: { contratoId: 'c1', propiedadId: 'pr1', propietarioId: null, inquilinosIds: ['t1'], garantesIds: ['g1'] },
    });
    expect(plan.personasActualizar).toEqual([]);

    // Lo no tocado se valida con el valor actual de la ficha (Elena ya tiene domicilio en Personas -> no falta para el contrato)
    const rev = revisarEntrada(e, { personas: fichaActual });
    expect(rev.faltanContrato.some((f) => f.campo === 'Propietario.domicilio')).toBe(false);
  });

  test('punto 1: si un campo se tocó en la entrada y también cambió en la ficha, lo marca para que decida el administrador', () => {
    const baseElena = { tratamiento: 'Señora', nombre: 'Elena', apellido: 'Ríos', dni: '22.000.111', cuit: '', nacionalidad: 'Argentina', estadoCivil: 'Soltera', telefono: '11 1111', email: '', domicilio: 'Vieja 10' };
    const fichaActual = [{ id: 'pProp', ...baseElena, telefono: '11 9999', roles: ['Propietario'] }];
    const e = entradaCompleta();
    e.propietario = { modo: 'existente', id: 'pProp', base: { ...baseElena }, datos: { ...baseElena, telefono: '11 7777' } };

    const diffs = cambiosEnExistentes(e, { personas: fichaActual, propiedades: [] });
    expect(diffs).toHaveLength(1);
    expect(diffs[0].cambios).toEqual([
      { campo: 'telefono', etiqueta: 'Teléfono', antes: '11 9999', despues: '11 7777', cambioTambienEnFicha: true },
    ]);
  });

  test('punto 1: en propiedad existente respeta textos, números, tildes y avisa si cambió el propietario en la ficha', () => {
    const basePr = { tipo: 'Casa', direccion: 'Pinos 50', localidad: 'Paso del Rey', partido: '', ambientes: 2, dormitorios: 1, banos: 1, m2: 60, cochera: false, patio: true, terraza: false, balcon: false, nroGas: '', nroLuz: '', nroAgua: '', nroMunicipal: '', descripcionContrato: '', instalaciones: '', obs: '', ownerId: 'pProp' };
    // Luego alguien cambió en Propiedades: ambientes -> 3, cochera -> true, partido -> 'Moreno', ownerId -> 'pOtro'
    const prActual = [{ id: 'pr1', ...basePr, ambientes: 3, cochera: true, partido: 'Moreno', ownerId: 'pOtro', estado: 'Disponible' }];
    const e = entradaCompleta();
    // En la entrada solo se tocó 'patio' (a false) y 'dormitorios' (a 2); ambientes, cochera y partido NO se tocaron
    e.propiedad = { modo: 'existente', id: 'pr1', base: { ...basePr }, datos: { ...basePr, patio: false, dormitorios: 2 } };
    e.propietario = { modo: 'existente', id: 'pProp', base: { nombre: 'Elena', apellido: 'Ríos', dni: '22.000.111' }, datos: { nombre: 'Elena', apellido: 'Ríos', dni: '22.000.111' } };

    const diffs = cambiosEnExistentes(e, { personas, propiedades: prActual });
    const propDiff = diffs.find((x) => x.tipo === 'propiedad');
    const campos = propDiff.cambios.map((c) => c.campo);
    // ambientes, cochera y partido NO se tocaron en la entrada -> NO aparecen ni se pisan
    expect(campos).not.toContain('ambientes');
    expect(campos).not.toContain('cochera');
    expect(campos).not.toContain('partido');
    // dormitorios y patio sí se tocaron; ownerId cambió en la ficha después de elegirla -> se avisa
    expect(campos).toContain('dormitorios');
    expect(campos).toContain('patio');
    const ownerCambio = propDiff.cambios.find((c) => c.campo === 'ownerId');
    expect(ownerCambio.cambioTambienEnFicha).toBe(true);
  });

  test('validarAntesDeConfirmar rechaza versión vieja, número tomado, propiedad alquilada y DNI duplicado', () => {
    const e = entradaCompleta();
    e.version = 2;
    expect(validarAntesDeConfirmar(e, { entradaServidor: { ...e, version: 3 }, personas, propiedades, contratos: [] })[0]).toMatch(/modificó/);
    expect(validarAntesDeConfirmar(e, { entradaServidor: { ...e, estado: 'confirmada' }, personas, propiedades, contratos: [] })[0]).toMatch(/confirmada/);
    const errs = validarAntesDeConfirmar(e, {
      entradaServidor: { ...e, estado: 'para_confirmar' },
      personas,
      propiedades,
      contratos: [{ id: 'c1', numero: '501', propertyId: 'pr1', estado: 'Activo' }],
    });
    expect(errs.some((x) => x.includes('501'))).toBe(true);
  });
});

describe('armado del lote de confirmación', () => {
  test('todo nuevo con 2 inquilinos y 3 garantes: crea personas, propiedad y contrato con guarantorIds + guarantorId', () => {
    const e = entradaCompleta();
    e.inquilinos.push(personaCompleta('Clara', 'Díaz', '31.444.555'));
    e.garantes.push(personaCompleta('Raúl', 'Mora', '26.555.666'));
    e.garantes.push(personaCompleta('Nora', 'Salas', '27.666.777'));
    e.condiciones.diaPagoDesde = 1;
    e.condiciones.diaPagoHasta = 12;

    const plan = armarLoteConfirmacion(e, {
      personas: [],
      propiedades: [],
      nuevosIds: {
        contratoId: 'conNew',
        propiedadId: 'prNew',
        propietarioId: 'pOwner',
        inquilinosIds: ['pT1', 'pT2'],
        garantesIds: ['pG1', 'pG2', 'pG3'],
      },
    });

    expect(plan.personasNuevas).toHaveLength(6);
    expect(plan.propiedadNueva.id).toBe('prNew');
    expect(plan.propiedadNueva.data.ownerId).toBe('pOwner');
    expect(plan.propiedadNueva.data.partido).toBe('Moreno');
    expect(plan.contrato.id).toBe('conNew');
    expect(plan.contrato.data.tenantId).toBe('pT1');
    expect(plan.contrato.data.tenantId2).toBe('pT2');
    expect(plan.contrato.data.guarantorId).toBe('pG1');
    expect(plan.contrato.data.guarantorIds).toEqual(['pG1', 'pG2', 'pG3']);
    expect(plan.contrato.data.diaPagoDesde).toBe(1);
    expect(plan.contrato.data.diaVencimiento).toBe(12);
    expect(plan.contrato.data.proxAct).toBe('2027-04-01');
    expect(plan.contrato.data.deposito).toBe(450000);
    expect(plan.contrato.data.multaDiariaPct).toBe(0.5);
    expect(plan.contrato.data.serviciosACargo).toBe('Luz, gas y agua');
    expect(plan.contrato.data.primerMesFirma).toBe('2027-01');
    expect(plan.contrato.data.entradaId).toBe('ent1');
  });

  test('persona existente suma rol sin duplicar y no pisa campos con vacío', () => {
    const personas = [{ id: 'p1', nombre: 'Elena', apellido: 'Ríos', dni: '22.000.111', telefono: '11 9999', roles: ['Contacto'] }];
    const e = entradaCompleta();
    e.propietario = { modo: 'existente', id: 'p1', datos: { nombre: 'Elena', apellido: 'Ríos', dni: '22.000.111', telefono: '', domicilio: 'Av. Ficticia 99' } };
    const plan = armarLoteConfirmacion(e, {
      personas,
      propiedades: [],
      nuevosIds: { contratoId: 'c1', propiedadId: 'pr1', propietarioId: null, inquilinosIds: ['t1'], garantesIds: ['g1'] },
    });
    expect(plan.personasActualizar).toEqual([
      { id: 'p1', cambios: { domicilio: 'Av. Ficticia 99', roles: ['Contacto', 'Propietario'] } },
    ]);
  });

  test('SinAumento deja proxAct vacío y frecuencia null', () => {
    const e = entradaCompleta();
    e.condiciones.tipoAumento = 'SinAumento';
    const plan = armarLoteConfirmacion(e, {
      personas: [],
      propiedades: [],
      nuevosIds: { contratoId: 'c1', propiedadId: 'pr1', propietarioId: 'o1', inquilinosIds: ['t1'], garantesIds: ['g1'] },
    });
    expect(plan.contrato.data.proxAct).toBe('');
    expect(plan.contrato.data.frecuencia).toBe(null);
  });
});

describe('garantes nuevos y viejos + copia de seguridad', () => {
  test('garantesDe lee contratos viejos sin migrar y contratos nuevos con lista', () => {
    expect(garantesDe({ guarantorId: 'g1' })).toEqual(['g1']);
    expect(garantesDe({ guarantorId: 'g1', guarantorIds: ['g1', 'g2', 'g3'] })).toEqual(['g1', 'g2', 'g3']);
    expect(garantesDe({ guarantorId: null })).toEqual([]);
    expect(normalizarGarantes(['g1', 'g2', 'g1', ''])).toEqual({ guarantorIds: ['g1', 'g2'], guarantorId: 'g1' });
    expect(normalizarGarantes([])).toEqual({ guarantorIds: [], guarantorId: null });
  });

  test('copia de seguridad incluye todos los garantes en Contratos y suma la hoja Entradas', () => {
    const base = {
      personas: [
        { id: 'o1', nombre: 'Ana', apellido: 'Dueña', roles: ['Propietario'] },
        { id: 't1', nombre: 'Luis', apellido: 'Inq', roles: ['Inquilino'] },
        { id: 'g1', nombre: 'Uno', apellido: 'Gar', roles: ['Garante'] },
        { id: 'g2', nombre: 'Dos', apellido: 'Fiador', roles: ['Garante'] },
      ],
      propiedades: [{ id: 'pr1', direccion: 'Robles 1', localidad: 'Villa Prueba', ownerId: 'o1' }],
      contratos: [
        { id: 'c1', numero: '1', estado: 'Activo', propertyId: 'pr1', ownerId: 'o1', tenantId: 't1', guarantorId: 'g1', guarantorIds: ['g1', 'g2'], inicio: '2027-01-01', fin: '2028-12-31', alquilerActual: 100 },
        { id: 'c2', numero: '2', estado: 'Activo', propertyId: 'pr1', ownerId: 'o1', tenantId: 't1', guarantorId: 'g1', inicio: '2025-01-01', fin: '2026-12-31', alquilerActual: 100 },
      ],
      pagos: [],
      entradas: [{ ...entradaCompleta(), estado: 'para_confirmar', creadoNombre: 'Anto' }],
    };
    const hojas = hojasCopia(base);
    expect(hojas.find((h) => h.sheet === 'Contratos').data[1][6]).toBe('Gar, Uno | Fiador, Dos');
    expect(hojas.find((h) => h.sheet === 'Contratos').data[2][6]).toBe('Gar, Uno');
    const hojaEnt = hojas.find((h) => h.sheet === 'Entradas');
    expect(hojaEnt.data[1][0]).toBe('Para confirmar');
    expect(hojaEnt.data[1][1]).toBe('501');
    const json = JSON.parse(copiaCompleta(base, '2026-12-16T12:00:00.000Z'));
    expect(json.entradas).toHaveLength(1);
    expect(json.contratos[0].guarantorIds).toEqual(['g1', 'g2']);
  });

  test('ordenarEntradas y contarParaConfirmar priorizan para_confirmar', () => {
    const lista = [
      { id: 'a', estado: 'confirmada', actualizadoEn: '2026-12-16T10:00:00Z' },
      { id: 'b', estado: 'borrador', actualizadoEn: '2026-12-16T12:00:00Z' },
      { id: 'c', estado: 'para_confirmar', actualizadoEn: '2026-12-16T09:00:00Z' },
    ];
    expect(ordenarEntradas(lista).map((x) => x.id)).toEqual(['c', 'b', 'a']);
    expect(contarParaConfirmar(lista)).toBe(1);
  });
});
