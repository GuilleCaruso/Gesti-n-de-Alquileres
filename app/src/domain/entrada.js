// Lógica pura de la pantalla "Entrada" (carga completa de un alquiler nuevo, etapa 1 de 2).
// Sin Firebase ni DOM: se prueba en tests/domain/entrada.test.js.

import { addMonths, contratoVigente, finPorDefecto, nombreCompleto, normalizarGarantes } from './consultas.js';
import { normalizarGarantias } from './caratula.js';
import { importeDeMeses } from './firma.js';
import { leerFecha, nextPeriodo, periodoLabel, prevPeriodo } from './formato.js';
import { HONORARIOS_DEFAULT, sinAumento } from './negocio.js';

export const ESTADOS_ENTRADA = {
  borrador: 'Borrador',
  para_confirmar: 'Para confirmar',
  confirmada: 'Confirmada',
  descartada: 'Descartada',
};

export const PASOS_ENTRADA = [
  [1, 'Propiedad'],
  [2, 'Propietario'],
  [3, 'Inquilinos'],
  [4, 'Garantes'],
  [5, 'Condiciones'],
  [6, 'Revisión'],
];

export const TRATAMIENTOS = ['Señor', 'Señora'];
export const DESTINOS_SUGERIDOS = ['Vivienda familiar', 'Vivienda', 'Comercial', 'Profesional', 'Depósito'];
export const TIPOS_PROPIEDAD = ['Casa', 'Departamento', 'Duplex', 'PH', 'Local comercial', 'Galpón', 'Terreno', 'Cochera', 'Otro'];
export const FRECUENCIAS_VALIDAS = [3, 4, 6, 12, 24];
export const TIPOS_AUMENTO_VALIDOS = ['ICL', 'IPC', 'Fijo', 'Personalizado', 'SinAumento'];
export const ES_PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/;

export function mesesPrimerMesFirma(inicio, actualVal = '') {
  const iso = leerFecha(inicio);
  const lista = [];
  if (iso) {
    const m0 = iso.slice(0, 7);
    const m1 = nextPeriodo(m0);
    const m2 = nextPeriodo(m1);
    const m3 = nextPeriodo(m2);
    lista.push(prevPeriodo(m0), m0, m1, m2, m3);
  }
  if (ES_PERIODO.test(actualVal) && !lista.includes(actualVal)) lista.push(actualVal);
  return lista.sort();
}

export function textoPrimerMesFirma(val) {
  const v = texto(val);
  if (!v) return '—';
  if (v === 'ninguno') return 'Ninguno';
  if (ES_PERIODO.test(v)) return periodoLabel(v);
  return v;
}

const texto = (v) => String(v ?? '').trim();
const numONull = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const esEnteroEn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export const normalizarDni = (dni) => String(dni || '').replace(/\D/g, '');

export function buscarPersonaPorDni(personas, dni, excluirId = null) {
  const n = normalizarDni(dni);
  if (!n) return null;
  return (personas || []).find((p) => p.id !== excluirId && normalizarDni(p.dni) === n) || null;
}

export const datosPersonaVacios = () => ({
  tratamiento: '', nombre: '', apellido: '', dni: '', cuit: '',
  nacionalidad: '', estadoCivil: '', telefono: '', email: '', domicilio: '',
});

export const datosPropiedadVacios = () => ({
  tipo: 'Casa', direccion: '', localidad: 'Paso del Rey', partido: '',
  ambientes: null, dormitorios: null, banos: null, m2: null,
  cochera: false, patio: false, terraza: false, balcon: false,
  nroGas: '', nroLuz: '', nroAgua: '', nroMunicipal: '',
  descripcionContrato: '', instalaciones: '', obs: '',
});

export function copiarDatosPersona(p) {
  if (!p) return datosPersonaVacios();
  return {
    tratamiento: texto(p.tratamiento),
    nombre: texto(p.nombre),
    apellido: texto(p.apellido),
    dni: texto(p.dni),
    cuit: texto(p.cuit),
    nacionalidad: texto(p.nacionalidad),
    estadoCivil: texto(p.estadoCivil),
    telefono: texto(p.telefono),
    email: texto(p.email),
    domicilio: texto(p.domicilio),
  };
}

export function copiarDatosPropiedad(pr) {
  if (!pr) return datosPropiedadVacios();
  return {
    tipo: texto(pr.tipo) || 'Casa',
    direccion: texto(pr.direccion),
    localidad: texto(pr.localidad),
    partido: texto(pr.partido),
    ambientes: numONull(pr.ambientes),
    dormitorios: numONull(pr.dormitorios),
    banos: numONull(pr.banos),
    m2: numONull(pr.m2),
    cochera: !!pr.cochera,
    patio: !!pr.patio,
    terraza: !!pr.terraza,
    balcon: !!pr.balcon,
    nroGas: texto(pr.nroGas),
    nroLuz: texto(pr.nroLuz),
    nroAgua: texto(pr.nroAgua),
    nroMunicipal: texto(pr.nroMunicipal),
    descripcionContrato: texto(pr.descripcionContrato),
    instalaciones: texto(pr.instalaciones),
    obs: texto(pr.obs),
  };
}

export const personaEntradaVacia = () => ({ modo: 'nueva', id: null, base: null, datos: datosPersonaVacios() });

export function calcularFinEntrada(inicio, plazoMeses) {
  const iso = leerFecha(inicio);
  const meses = numONull(plazoMeses);
  if (!iso || !esEnteroEn(meses, 1, 120)) return '';
  return finPorDefecto(iso, meses);
}

export function entradaVacia(hoy = '') {
  const inicio = leerFecha(hoy) || '';
  const plazoMeses = 24;
  return {
    estado: 'borrador',
    version: 1,
    propiedad: { modo: 'nueva', id: null, base: null, datos: datosPropiedadVacios() },
    propietario: personaEntradaVacia(),
    inquilinos: [personaEntradaVacia()],
    garantes: [],
    condiciones: {
      numero: '',
      destino: '',
      inicio,
      plazoMeses,
      fin: inicio ? calcularFinEntrada(inicio, plazoMeses) : '',
      finManual: false,
      moneda: 'ARS',
      alquiler: null,
      tipoAumento: 'ICL',
      pctFijo: null,
      frecuencia: 3,
      diaPagoDesde: 1,
      diaPagoHasta: 10,
      multaDiariaPct: null,
      expensas: { aplica: false, monto: 0 },
      serviciosACargo: '',
      // al firmar: en meses de alquiler (el importe sigue al alquiler) o en importe (los meses quedan en null)
      deposito: null,
      depositoMeses: 1,
      honorariosFirma: null,
      honorariosFirmaMeses: 1.5,
      primerMesFirma: inicio ? inicio.slice(0, 7) : '',
      primerMesManual: false,
      honorarios: { ...HONORARIOS_DEFAULT },
      obs: '',
    },
  };
}

// "Al firmar": lo que se cargó en meses sigue al alquiler. Una entrada de antes no tiene los meses y no cambia sola.
export function recalcularAlFirmar(c) {
  ['deposito', 'honorariosFirma'].forEach((k) => {
    const meses = numONull(c[k + 'Meses']);
    if (meses !== null) c[k] = importeDeMeses(meses, numONull(c.alquiler)) || null;
  });
}

// ---------- valores efectivos (lo no tocado toma el valor actual de la ficha) ----------
export function datosEfectivosPersona(slot, personas = []) {
  const d = slot?.datos || datosPersonaVacios();
  if (slot?.modo !== 'existente' || !slot.id) return d;
  const actual = personas.find((x) => x.id === slot.id);
  if (!actual) return d;
  const base = slot.base || null;
  const res = {};
  for (const [k] of CAMPOS_TEXTO_PERSONA) {
    const n = texto(d[k]);
    const a = texto(actual[k]);
    if (base) {
      const b = texto(base[k]);
      res[k] = n !== b ? n : a;
    } else {
      res[k] = n || a;
    }
  }
  return res;
}

export function datosEfectivosPropiedad(pr, propiedades = []) {
  const d = pr?.datos || datosPropiedadVacios();
  if (pr?.modo !== 'existente' || !pr.id) return d;
  const actual = propiedades.find((x) => x.id === pr.id);
  if (!actual) return d;
  const base = pr.base || null;
  const res = {};
  for (const [k] of CAMPOS_TEXTO_PROPIEDAD) {
    const n = texto(d[k]);
    const a = texto(actual[k]);
    res[k] = base ? (n !== texto(base[k]) ? n : a) : (n || a);
  }
  for (const [k] of CAMPOS_NUM_PROPIEDAD) {
    const n = numONull(d[k]);
    const a = numONull(actual[k]);
    res[k] = base ? (n !== numONull(base[k]) ? n : a) : (n ?? a);
  }
  for (const [k] of CAMPOS_BOOL_PROPIEDAD) {
    const n = !!d[k];
    const a = !!actual[k];
    res[k] = base ? (n !== !!base[k] ? n : a) : n;
  }
  return res;
}

// ---------- revisión en dos grupos ----------
// `faltanApp`: impide enviar y confirmar. `faltanContrato`: avisa (etapa 2 Word), no impide.
export function revisarEntrada(entrada, { personas = [], propiedades = [], contratos = [] } = {}) {
  const faltanApp = [];
  const faltanContrato = [];
  const app = (paso, campo, textoMsg) => faltanApp.push({ paso, campo, texto: textoMsg });
  const con = (paso, campo, textoMsg) => faltanContrato.push({ paso, campo, texto: textoMsg });

  const pr = entrada?.propiedad || { modo: 'nueva', id: null, datos: {} };
  const prExist = pr.modo === 'existente' && pr.id ? propiedades.find((x) => x.id === pr.id) : null;
  const prD = datosEfectivosPropiedad(pr, propiedades);

  // Paso 1: Propiedad
  if (pr.modo === 'existente') {
    if (!pr.id) app(1, 'propiedad', 'Propiedad: elegí una propiedad existente o cargá una nueva');
    else if (propiedades.length && !prExist) app(1, 'propiedad', 'Propiedad: la propiedad elegida ya no existe');
    else {
      if (prExist?.estado === 'Baja') app(1, 'propiedad', 'Propiedad: está dada de baja');
      const activo = contratoVigente(contratos, pr.id);
      if (activo) app(1, 'propiedad', `Propiedad: ya tiene un contrato activo (N° ${activo.numero || '—'})`);
    }
  }
  if (!texto(prD.direccion)) app(1, 'direccion', 'Propiedad: falta la dirección');
  if (!texto(prD.localidad)) app(1, 'localidad', 'Propiedad: falta la localidad');
  if (pr.modo === 'nueva' && !texto(prD.tipo)) app(1, 'tipo', 'Propiedad: falta el tipo');

  if (!texto(prD.partido)) con(1, 'partido', 'Propiedad: falta el partido');
  if (!texto(prD.descripcionContrato)) con(1, 'descripcionContrato', 'Propiedad: falta la descripción para el contrato');
  if (!texto(prD.instalaciones)) con(1, 'instalaciones', 'Propiedad: faltan las instalaciones');

  // Helper para validar una persona (paso 2, 3 o 4)
  const dnisEntrada = new Map(); // dniNorm -> etiqueta
  const validarPersona = (slot, paso, etiqueta, { pedirDomicilio }) => {
    const s = slot || { modo: 'nueva', id: null, datos: {} };
    const exist = s.modo === 'existente' && s.id ? personas.find((x) => x.id === s.id) : null;
    const d = datosEfectivosPersona(s, personas);
    if (s.modo === 'existente') {
      if (!s.id) app(paso, etiqueta, `${etiqueta}: elegí una persona o cargá una nueva`);
      else if (personas.length && !exist) app(paso, etiqueta, `${etiqueta}: la persona elegida ya no existe`);
    }
    if (!texto(d.nombre)) app(paso, `${etiqueta}.nombre`, `${etiqueta}: falta el nombre`);
    if (!texto(d.apellido)) app(paso, `${etiqueta}.apellido`, `${etiqueta}: falta el apellido`);

    const dniRaw = texto(d.dni);
    const dniNorm = normalizarDni(dniRaw);
    if (dniNorm) {
      const otroDb = buscarPersonaPorDni(personas, dniNorm, s.modo === 'existente' ? s.id : null);
      if (otroDb) app(paso, `${etiqueta}.dni`, `${etiqueta}: el DNI ${dniRaw} ya pertenece a ${nombreCompleto(otroDb)}`);
      if (dnisEntrada.has(dniNorm)) app(paso, `${etiqueta}.dni`, `${etiqueta}: el DNI ${dniRaw} está repetido con ${dnisEntrada.get(dniNorm)}`);
      else dnisEntrada.set(dniNorm, etiqueta);
    }

    if (!texto(d.tratamiento)) con(paso, `${etiqueta}.tratamiento`, `${etiqueta}: falta el tratamiento (Señor / Señora)`);
    if (!dniNorm) con(paso, `${etiqueta}.dni`, `${etiqueta}: falta el DNI`);
    if (!texto(d.nacionalidad)) con(paso, `${etiqueta}.nacionalidad`, `${etiqueta}: falta la nacionalidad`);
    if (!texto(d.estadoCivil)) con(paso, `${etiqueta}.estadoCivil`, `${etiqueta}: falta el estado civil`);
    if (pedirDomicilio && !texto(d.domicilio)) con(paso, `${etiqueta}.domicilio`, `${etiqueta}: falta el domicilio`);
    return s.modo === 'existente' ? s.id : null;
  };

  // Paso 2: Propietario
  const ownerId = validarPersona(entrada?.propietario, 2, 'Propietario', { pedirDomicilio: true });

  // Paso 3: Inquilinos (1 o 2)
  const inquilinos = Array.isArray(entrada?.inquilinos) ? entrada.inquilinos : [];
  if (inquilinos.length < 1) app(3, 'inquilinos', 'Inquilinos: falta cargar al menos un inquilino');
  if (inquilinos.length > 2) app(3, 'inquilinos', 'Inquilinos: se admiten como máximo 2 inquilinos');
  const tenantIds = [];
  inquilinos.slice(0, 2).forEach((inq, i) => {
    const etq = inquilinos.length > 1 ? `Inquilino ${i + 1}` : 'Inquilino';
    const id = validarPersona(inq, 3, etq, { pedirDomicilio: false });
    if (id) {
      if (id === ownerId) app(3, `${etq}.rol`, `${etq}: no puede ser la misma persona que el propietario`);
      if (tenantIds.includes(id)) app(3, `${etq}.duplicado`, 'Inquilinos: no se puede repetir la misma persona');
      tenantIds.push(id);
    }
  });

  // Paso 4: Garantes (0..N; 0 avisa en faltanContrato, no bloquea app)
  const garantes = Array.isArray(entrada?.garantes) ? entrada.garantes : [];
  if (garantes.length === 0) {
    con(4, 'garantes', 'Garantes: falta cargar al menos un garante');
  } else {
    const garIds = [];
    garantes.forEach((g, i) => {
      const etq = garantes.length > 1 ? `Garante ${i + 1}` : 'Garante';
      const id = validarPersona(g, 4, etq, { pedirDomicilio: true });
      if (id) {
        if (id === ownerId) app(4, `${etq}.rol`, `${etq}: no puede ser la misma persona que el propietario`);
        if (tenantIds.includes(id)) app(4, `${etq}.rol`, `${etq}: no puede ser la misma persona que un inquilino`);
        if (garIds.includes(id)) app(4, `${etq}.duplicado`, 'Garantes: no se puede repetir la misma persona');
        garIds.push(id);
      }
    });
  }

  // Paso 5: Condiciones
  const c = entrada?.condiciones || {};
  const num = texto(c.numero);
  if (!num) app(5, 'numero', 'Condiciones: falta el N° de contrato');
  else if (contratos.some((x) => texto(x.numero) === num)) app(5, 'numero', `Condiciones: ya existe otro contrato con el N° ${num}`);

  const inicioIso = leerFecha(c.inicio);
  const finIso = leerFecha(c.fin);
  if (!inicioIso) app(5, 'inicio', 'Condiciones: falta una fecha de inicio válida');
  if (!finIso) app(5, 'fin', 'Condiciones: falta una fecha de fin válida');
  else if (inicioIso && finIso <= inicioIso) app(5, 'fin', 'Condiciones: la fecha de fin debe ser posterior al inicio');

  const plazo = numONull(c.plazoMeses);
  if (plazo !== null && !esEnteroEn(plazo, 1, 120)) app(5, 'plazoMeses', 'Condiciones: el plazo en meses debe ser un entero entre 1 y 120');
  else if (plazo === null) con(5, 'plazoMeses', 'Condiciones: falta el plazo en meses');

  if (!['ARS', 'USD'].includes(c.moneda || 'ARS')) app(5, 'moneda', 'Condiciones: elegí pesos o dólares');

  const alq = numONull(c.alquiler);
  if (!(alq > 0)) app(5, 'alquiler', 'Condiciones: cargá un alquiler mayor a cero');

  const tipoAum = c.tipoAumento || 'ICL';
  if (!TIPOS_AUMENTO_VALIDOS.includes(tipoAum)) app(5, 'tipoAumento', 'Condiciones: tipo de aumento inválido');
  if (tipoAum === 'Fijo') {
    const pct = numONull(c.pctFijo);
    if (!(pct > 0)) app(5, 'pctFijo', 'Condiciones: cargá el % fijo de aumento');
  }
  if (!sinAumento({ tipoAumento: tipoAum })) {
    const frec = Number(c.frecuencia);
    if (!FRECUENCIAS_VALIDAS.includes(frec)) app(5, 'frecuencia', 'Condiciones: elegí cada cuántos meses aumenta');
  }

  const diaHasta = numONull(c.diaPagoHasta);
  const diaDesde = numONull(c.diaPagoDesde);
  if (!esEnteroEn(diaHasta, 1, 28)) app(5, 'diaPagoHasta', 'Condiciones: el día de pago "hasta" (vencimiento) debe estar entre 1 y 28');
  if (diaDesde !== null) {
    if (!esEnteroEn(diaDesde, 1, 28)) app(5, 'diaPagoDesde', 'Condiciones: el día de pago "desde" debe estar entre 1 y 28');
    else if (esEnteroEn(diaHasta, 1, 28) && diaDesde > diaHasta) app(5, 'diaPagoDesde', 'Condiciones: el día de pago "desde" no puede ser mayor que "hasta"');
  } else {
    con(5, 'diaPagoDesde', 'Condiciones: falta el día de pago "desde"');
  }

  const multa = numONull(c.multaDiariaPct);
  if (c.multaDiariaPct !== null && c.multaDiariaPct !== undefined && c.multaDiariaPct !== '') {
    if (multa === null || multa < 0) app(5, 'multaDiariaPct', 'Condiciones: la multa diaria % no puede ser negativa');
  } else {
    con(5, 'multaDiariaPct', 'Condiciones: falta la multa diaria %');
  }

  if (c.expensas?.aplica) {
    const expM = numONull(c.expensas.monto);
    if (expM === null || expM < 0) app(5, 'expensas', 'Condiciones: el monto de expensas no puede ser negativo');
  }

  const dep = numONull(c.deposito);
  if (c.deposito !== null && c.deposito !== undefined && c.deposito !== '') {
    if (dep === null || dep < 0) app(5, 'deposito', 'Condiciones: el depósito no puede ser negativo');
    else if (dep === 0) con(5, 'deposito', 'Condiciones: falta el depósito');
  } else {
    con(5, 'deposito', 'Condiciones: falta el depósito');
  }

  const honFirma = numONull(c.honorariosFirma);
  if (honFirma !== null && honFirma < 0) app(5, 'honorariosFirma', 'Condiciones: los honorarios de la firma no pueden ser negativos');

  const hon = c.honorarios || HONORARIOS_DEFAULT;
  const honVal = numONull(hon.valor);
  if (!['porcentaje', 'fijo'].includes(hon.tipo) || honVal === null || honVal < 0 || (hon.tipo === 'porcentaje' && honVal > 100)) {
    app(5, 'honorarios', 'Condiciones: revisá los honorarios (porcentaje entre 0 y 100, o monto fijo mayor o igual a 0)');
  }

  if (!texto(c.destino)) con(5, 'destino', 'Condiciones: falta el destino');
  if (!texto(c.serviciosACargo)) con(5, 'serviciosACargo', 'Condiciones: faltan los servicios a cargo del inquilino');
  const pm = texto(c.primerMesFirma);
  if (!pm) con(5, 'primerMesFirma', 'Condiciones: falta el primer mes que se paga al firmar');
  else if (pm !== 'ninguno' && !ES_PERIODO.test(pm)) app(5, 'primerMesFirma', 'Condiciones: elegí un mes válido o "Ninguno" para el primer mes al firmar');

  return { faltanApp, faltanContrato, listaParaEnviar: faltanApp.length === 0 };
}

// ---------- cambios en datos existentes (antes y después) ----------
const CAMPOS_TEXTO_PERSONA = [
  ['tratamiento', 'Tratamiento'],
  ['nombre', 'Nombre'],
  ['apellido', 'Apellido'],
  ['dni', 'DNI'],
  ['cuit', 'CUIT / CUIL'],
  ['nacionalidad', 'Nacionalidad'],
  ['estadoCivil', 'Estado civil'],
  ['telefono', 'Teléfono'],
  ['email', 'Email'],
  ['domicilio', 'Domicilio'],
];

const CAMPOS_TEXTO_PROPIEDAD = [
  ['tipo', 'Tipo'],
  ['direccion', 'Dirección'],
  ['localidad', 'Localidad'],
  ['partido', 'Partido'],
  ['nroGas', 'Cuenta de gas'],
  ['nroLuz', 'Cuenta de luz'],
  ['nroAgua', 'Cuenta de agua'],
  ['nroMunicipal', 'Partida municipal'],
  ['descripcionContrato', 'Descripción para el contrato'],
  ['instalaciones', 'Instalaciones'],
  ['obs', 'Observaciones'],
];

const CAMPOS_NUM_PROPIEDAD = [
  ['ambientes', 'Ambientes'],
  ['dormitorios', 'Dormitorios'],
  ['banos', 'Baños'],
  ['m2', 'Superficie (m²)'],
];

const CAMPOS_BOOL_PROPIEDAD = [
  ['cochera', 'Cochera'],
  ['patio', 'Patio'],
  ['terraza', 'Terraza'],
  ['balcon', 'Balcón'],
];

// Solo cuenta como cambio lo modificado en la entrada respecto de `base` (cuando existe).
// Nunca sobrescribe con '' o null un campo que en el servidor ya tenía valor.
// Si además cambió en la ficha actual respecto de `base`, marca `cambioTambienEnFicha: true`.
function diffPersona(actual, slot) {
  const cambios = [];
  const patch = {};
  const nuevo = slot?.datos || {};
  const base = slot?.base || null;
  for (const [k, etq] of CAMPOS_TEXTO_PERSONA) {
    const a = texto(actual?.[k]);
    const n = texto(nuevo?.[k]);
    const b = base ? texto(base[k]) : null;
    if (base && n === b) continue; // no se tocó en la entrada
    if (n && n !== a) {
      cambios.push({ campo: k, etiqueta: etq, antes: a || '—', despues: n, cambioTambienEnFicha: !!base && a !== b });
      patch[k] = n;
    }
  }
  return { cambios, patch };
}

function diffPropiedad(actual, pr) {
  const cambios = [];
  const patch = {};
  const nuevo = pr?.datos || {};
  const base = pr?.base || null;
  for (const [k, etq] of CAMPOS_TEXTO_PROPIEDAD) {
    const a = texto(actual?.[k]);
    const n = texto(nuevo?.[k]);
    const b = base ? texto(base[k]) : null;
    if (base && n === b) continue;
    if (n && n !== a) {
      cambios.push({ campo: k, etiqueta: etq, antes: a || '—', despues: n, cambioTambienEnFicha: !!base && a !== b });
      patch[k] = n;
    }
  }
  for (const [k, etq] of CAMPOS_NUM_PROPIEDAD) {
    const a = numONull(actual?.[k]);
    const n = numONull(nuevo?.[k]);
    const b = base ? numONull(base[k]) : null;
    if (base && n === b) continue;
    if (n !== null && n !== a) {
      cambios.push({ campo: k, etiqueta: etq, antes: a ?? '—', despues: n, cambioTambienEnFicha: !!base && a !== b });
      patch[k] = n;
    }
  }
  for (const [k, etq] of CAMPOS_BOOL_PROPIEDAD) {
    const a = !!actual?.[k];
    const n = !!nuevo?.[k];
    const b = base ? !!base[k] : null;
    if (base && n === b) continue;
    if (n !== a) {
      cambios.push({ campo: k, etiqueta: etq, antes: a ? 'Sí' : 'No', despues: n ? 'Sí' : 'No', cambioTambienEnFicha: !!base && a !== b });
      patch[k] = n;
    }
  }
  return { cambios, patch };
}

export function cambiosEnExistentes(entrada, { personas = [], propiedades = [] } = {}) {
  const res = [];
  const pr = entrada?.propiedad;
  if (pr?.modo === 'existente' && pr.id) {
    const actual = propiedades.find((x) => x.id === pr.id);
    if (actual) {
      const { cambios } = diffPropiedad(actual, pr);
      // ¿cambia el propietario de la propiedad existente? (si cambió en la ficha después de elegirla, se marca)
      const prop = entrada?.propietario;
      const duenoActual = personas.find((x) => x.id === actual.ownerId);
      const tieneBaseOwner = !!pr.base && Object.prototype.hasOwnProperty.call(pr.base, 'ownerId');
      const baseOwnerId = tieneBaseOwner ? (pr.base.ownerId || null) : null;
      const cambioDuenoEnFicha = tieneBaseOwner && (actual.ownerId || null) !== baseOwnerId;
      if (prop?.modo === 'existente' && prop.id && prop.id !== actual.ownerId) {
        const duenoNuevo = personas.find((x) => x.id === prop.id);
        cambios.push({ campo: 'ownerId', etiqueta: 'Propietario', antes: nombreCompleto(duenoActual), despues: nombreCompleto(duenoNuevo), cambioTambienEnFicha: cambioDuenoEnFicha });
      } else if (prop?.modo === 'nueva' && (texto(prop.datos?.nombre) || texto(prop.datos?.apellido))) {
        cambios.push({ campo: 'ownerId', etiqueta: 'Propietario', antes: nombreCompleto(duenoActual), despues: `${nombreCompleto(prop.datos)} (nueva)`, cambioTambienEnFicha: cambioDuenoEnFicha });
      }
      if (cambios.length) res.push({ tipo: 'propiedad', id: actual.id, titulo: `Propiedad: ${actual.direccion || '—'}`, cambios });
    }
  }

  const revisar = (slot, rol) => {
    if (slot?.modo !== 'existente' || !slot.id) return;
    const actual = personas.find((x) => x.id === slot.id);
    if (!actual) return;
    const { cambios } = diffPersona(actual, slot);
    if (cambios.length) res.push({ tipo: 'persona', id: actual.id, rol, titulo: `${rol}: ${nombreCompleto(actual)}`, cambios });
  };
  revisar(entrada?.propietario, 'Propietario');
  (entrada?.inquilinos || []).forEach((inq, i) => revisar(inq, (entrada.inquilinos || []).length > 1 ? `Inquilino ${i + 1}` : 'Inquilino'));
  (entrada?.garantes || []).forEach((g, i) => revisar(g, (entrada.garantes || []).length > 1 ? `Garante ${i + 1}` : 'Garante'));
  return res;
}

// ---------- validación contra el servidor antes de confirmar ----------
export function validarAntesDeConfirmar(entrada, { entradaServidor, personas = [], propiedades = [], contratos = [] } = {}) {
  const errores = [];
  if (!entradaServidor) return ['La entrada no existe en el servidor.'];
  if (entradaServidor.estado === 'confirmada') return ['Esta entrada ya fue confirmada.'];
  if (entradaServidor.estado === 'descartada') return ['Esta entrada fue descartada y no se puede confirmar.'];
  if (entradaServidor.version !== entrada.version) {
    return ['Otra persona modificó esta entrada recién. Recargá la versión actual antes de confirmar.'];
  }
  const rev = revisarEntrada(entrada, { personas, propiedades, contratos });
  rev.faltanApp.forEach((f) => errores.push(f.texto));
  return errores;
}

// ---------- armado del lote único de confirmación ----------
function armarPersonaNueva(datos, rol) {
  const d = datos || {};
  return {
    tratamiento: texto(d.tratamiento),
    nombre: texto(d.nombre),
    apellido: texto(d.apellido),
    dni: texto(d.dni),
    cuit: texto(d.cuit),
    nacionalidad: texto(d.nacionalidad),
    estadoCivil: texto(d.estadoCivil),
    telefono: texto(d.telefono),
    email: texto(d.email),
    domicilio: texto(d.domicilio),
    roles: [rol],
  };
}

function armarPropiedadNueva(datos, ownerId) {
  const d = datos || {};
  return {
    tipo: texto(d.tipo) || 'Casa',
    direccion: texto(d.direccion),
    localidad: texto(d.localidad),
    partido: texto(d.partido),
    ownerId,
    estado: 'Disponible',
    ambientes: numONull(d.ambientes) ?? 0,
    dormitorios: numONull(d.dormitorios) ?? 0,
    banos: numONull(d.banos) ?? 0,
    m2: numONull(d.m2) ?? 0,
    cochera: !!d.cochera,
    patio: !!d.patio,
    terraza: !!d.terraza,
    balcon: !!d.balcon,
    nroGas: texto(d.nroGas),
    nroLuz: texto(d.nroLuz),
    nroAgua: texto(d.nroAgua),
    nroMunicipal: texto(d.nroMunicipal),
    descripcionContrato: texto(d.descripcionContrato),
    instalaciones: texto(d.instalaciones),
    obs: texto(d.obs),
  };
}

export function armarLoteConfirmacion(entrada, { personas = [], propiedades = [], nuevosIds }) {
  const personasNuevas = [];
  const cambiosPorPersona = new Map(); // id -> { patch, roles: Set }

  const resolverPersona = (slot, rol, nuevoId) => {
    if (slot.modo === 'nueva') {
      personasNuevas.push({ id: nuevoId, data: armarPersonaNueva(slot.datos, rol) });
      return nuevoId;
    }
    const actual = personas.find((x) => x.id === slot.id);
    if (actual) {
      const { patch } = diffPersona(actual, slot);
      const prev = cambiosPorPersona.get(actual.id) || { patch: {}, roles: new Set(actual.roles || []), rolesCambiaron: false };
      Object.assign(prev.patch, patch);
      if (!prev.roles.has(rol)) { prev.roles.add(rol); prev.rolesCambiaron = true; }
      cambiosPorPersona.set(actual.id, prev);
    }
    return slot.id;
  };

  const ownerId = resolverPersona(entrada.propietario, 'Propietario', nuevosIds.propietarioId);
  const tenantIds = (entrada.inquilinos || []).map((inq, i) => resolverPersona(inq, 'Inquilino', nuevosIds.inquilinosIds[i]));
  const rawGarIds = (entrada.garantes || []).map((g, i) => resolverPersona(g, 'Garante', nuevosIds.garantesIds[i]));
  const { guarantorIds, guarantorId } = normalizarGarantes(rawGarIds);

  const personasActualizar = [];
  for (const [id, info] of cambiosPorPersona.entries()) {
    const cambios = { ...info.patch };
    if (info.rolesCambiaron) cambios.roles = [...info.roles];
    if (Object.keys(cambios).length) personasActualizar.push({ id, cambios });
  }

  let propertyId;
  let propiedadNueva = null;
  let propiedadActualizar = null;
  if (entrada.propiedad.modo === 'nueva') {
    propertyId = nuevosIds.propiedadId;
    propiedadNueva = { id: propertyId, data: armarPropiedadNueva(entrada.propiedad.datos, ownerId) };
  } else {
    propertyId = entrada.propiedad.id;
    const actual = propiedades.find((x) => x.id === propertyId);
    if (actual) {
      const { patch } = diffPropiedad(actual, entrada.propiedad);
      if (actual.ownerId !== ownerId) patch.ownerId = ownerId;
      if (Object.keys(patch).length) propiedadActualizar = { id: propertyId, cambios: patch };
    }
  }

  const c = entrada.condiciones;
  const inicio = leerFecha(c.inicio);
  const plazoMeses = numONull(c.plazoMeses);
  const fin = leerFecha(c.fin) || (plazoMeses ? calcularFinEntrada(inicio, plazoMeses) : finPorDefecto(inicio));
  const tipoAumento = c.tipoAumento || 'ICL';
  const frecuencia = sinAumento({ tipoAumento }) ? null : Number(c.frecuencia || 3);
  const proxAct = sinAumento({ tipoAumento }) ? '' : addMonths(inicio, frecuencia);
  const alquilerActual = numONull(c.alquiler);
  const diaVencimiento = Math.min(28, Math.max(1, numONull(c.diaPagoHasta) || 10));
  const diaPagoDesde = numONull(c.diaPagoDesde);
  const multaDiariaPct = numONull(c.multaDiariaPct);
  const deposito = numONull(c.deposito);
  const hon = c.honorarios || HONORARIOS_DEFAULT;
  const exp = c.expensas?.aplica ? { aplica: true, monto: numONull(c.expensas.monto) || 0 } : { aplica: false, monto: 0 };

  const contratoData = {
    numero: texto(c.numero),
    propertyId,
    ownerId,
    tenantId: tenantIds[0],
    tenantId2: tenantIds[1] || null,
    guarantorId,
    guarantorIds,
    garantias: normalizarGarantias((entrada.garantes || []).map((g, i) => ({ personaId: rawGarIds[i], ...g.garantia }))),
    destino: texto(c.destino),
    inicio,
    plazoMeses: esEnteroEn(plazoMeses, 1, 120) ? plazoMeses : null,
    fin,
    moneda: c.moneda === 'USD' ? 'USD' : 'ARS',
    alquilerActual,
    alquilerInicial: alquilerActual,
    deposito: deposito > 0 ? deposito : null,
    honorariosFirma: Math.max(0, numONull(c.honorariosFirma) || 0),
    tipoAumento,
    pctFijo: tipoAumento === 'Fijo' ? numONull(c.pctFijo) : null,
    frecuencia,
    proxAct,
    diaPagoDesde: esEnteroEn(diaPagoDesde, 1, 28) ? diaPagoDesde : null,
    diaVencimiento,
    multaDiariaPct,
    expensas: exp,
    serviciosMes: 0,
    serviciosACargo: texto(c.serviciosACargo),
    primerMesFirma: texto(c.primerMesFirma),
    honorarios: { tipo: hon.tipo === 'fijo' ? 'fijo' : 'porcentaje', valor: numONull(hon.valor) ?? 0 },
    obs: texto(c.obs),
    revisarAumento: false,
    historial: [],
    estado: 'Activo',
    entradaId: entrada.id,
  };

  return {
    personasNuevas,
    personasActualizar,
    propiedadNueva,
    propiedadActualizar,
    contrato: { id: nuevosIds.contratoId, data: contratoData },
    resultado: { contratoId: nuevosIds.contratoId, propertyId, ownerId, tenantIds, guarantorIds },
  };
}

// ---------- lista y conteo ----------
const ORDEN_ESTADO = { para_confirmar: 0, borrador: 1, confirmada: 2, descartada: 3 };
const msDe = (t) => (!t ? 0 : typeof t.toMillis === 'function' ? t.toMillis() : typeof t.toDate === 'function' ? t.toDate().getTime() : new Date(t).getTime() || 0);

export function ordenarEntradas(lista) {
  return (lista || []).slice().sort((a, b) =>
    (ORDEN_ESTADO[a.estado] ?? 9) - (ORDEN_ESTADO[b.estado] ?? 9)
    || msDe(b.actualizadoEn || b.creadoEn) - msDe(a.actualizadoEn || a.creadoEn));
}

export const contarParaConfirmar = (lista) => (lista || []).filter((e) => e.estado === 'para_confirmar').length;
