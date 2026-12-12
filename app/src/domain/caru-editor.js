// Editor de flujos de Carmencita (docs/caru.md, secciones 6, 10 y 11). Solo cálculo: arma, revisa y prepara
// lo que se guarda. Trabaja sobre un borrador del flujo; nunca cambia el que recibe.
import { responsableActual } from './caru-flujos.js';

export const MAX_PASOS = 40; // el mismo tope que las reglas
export const TIPOS = [['sino', 'Sí / No'], ['opciones', 'Opciones'], ['tilde', 'Tilde (hecho)'], ['checklist', 'Lista para marcar'], ['formulario', 'Formulario'],
  ['texto', 'Texto'], ['monto', 'Monto'], ['fecha', 'Fecha'], ['fechaHora', 'Fecha y hora'], ['usuario', 'Usuario de la app']];
export const TIPOS_CAMPO = [['texto', 'Texto'], ['numero', 'Número'], ['monto', 'Monto'], ['fecha', 'Fecha'], ['telefono', 'Teléfono']];
export const MODULOS_ENLACE = [['contratos', 'Contrato'], ['arreglos', 'Arreglos'], ['cobranzas', 'Cobranzas'], ['aumentos', 'Aumentos'], ['deudores', 'Deudores'],
  ['propietarios', 'Propietarios'], ['gastos', 'Gastos']];

// Renovación y reparación arrancan fijo desde la app: de esos flujos solo se editan los pasos.
export const arranqueFijo = (flujo) => ['renovacion', 'reparacion'].includes(flujo.arranque);
const conEleccion = (tipo) => tipo === 'sino' || tipo === 'opciones';
export const puedeSerOpcional = (tipo) => !['sino', 'opciones', 'tilde'].includes(tipo);
export const creaLead = (flujo) => flujo.pasos.some((p) => p.crearLead);

const texto = (v) => String(v ?? '').trim();
const entero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const repetidos = (lista) => new Set(lista).size !== lista.length;

// Qué puede pasar después de responder, tal como lo resuelve el motor: [cómo se llama la respuesta, destino].
function salidas(p) {
  if (p.tipo === 'sino') {
    return [['"Sí"', p.si || p.luego], p.reintentos ? ['"No" (al agotarse)', p.reintentos.alAgotar] : ['"No"', p.no || p.luego]];
  }
  if (p.tipo === 'opciones') return (p.opciones || []).map((o) => [`"${texto(o.valor)}"`, o.destino || p.luego]);
  return [['la respuesta', p.luego || p.si]];
}

function problemasDeResponsable(r, { flujo, usuarios }) {
  if (!r?.tipo) return ['falta el responsable'];
  if (flujo.soloAdmin && r.tipo !== 'admin') return ['en un flujo que solo ve el administrador, el responsable tiene que ser el administrador'];
  if (r.tipo === 'admin') return [];
  if (r.tipo === 'grupo') return r.valor === 'administracion' ? [] : ['elegí un grupo'];
  if (r.tipo === 'usuario') return usuarios.some((u) => u.uid === r.valor && u.activo === true) ? [] : ['elegí un usuario activo como responsable'];
  if (r.tipo === 'iniciador') return ['recurrente', 'renovacion'].includes(flujo.arranque) ? ['"Quien lo arranca" no va en flujos que arrancan solos'] : [];
  if (r.tipo === 'respuesta') return flujo.pasos.some((p) => p.id === r.valor && p.tipo === 'usuario') ? [] : ['el responsable tiene que ser alguien elegido en un paso de tipo usuario'];
  return ['falta el responsable'];
}

function problemasDePlazo(plazo, flujo) {
  const { dias = 0, desde = 'pasoAnterior' } = plazo || {};
  const out = [];
  if (!entero(dias, desde === 'finContrato' ? -3650 : 0, 3650)) out.push('los días del plazo tienen que ser un número entero (con signo menos solo desde el fin de contrato)');
  if (desde === 'finContrato' && flujo.arranque !== 'renovacion') out.push('el plazo desde el fin de contrato es solo para la renovación');
  if (desde.startsWith('respuesta:')) {
    const p = flujo.pasos.find((x) => x.id === desde.slice('respuesta:'.length));
    if (!p || !conFecha(p)) out.push('el plazo desde una respuesta necesita un paso con fecha');
  }
  return out;
}
export const conFecha = (p) => p.tipo === 'fecha' || p.tipo === 'fechaHora' || (p.tipo === 'formulario' && (p.campos || []).some((c) => c.id === 'fecha' && c.tipo === 'fecha'));

function problemasDeDestino(d, nombre, { paso, flujo, alAgotar }) {
  if (!d?.accion) return [`falta qué hacer si responde ${nombre}`];
  if (alAgotar && !['ir', 'terminar'].includes(d.accion)) return ['al agotarse solo puede ir a un paso o terminar'];
  if (d.accion === 'ir') return flujo.pasos.some((p) => p.id === d.paso) ? [] : [`${nombre} va a un paso que no existe`];
  if (d.accion === 'terminar') {
    if (!texto(d.resultado)) return ['falta el resultado con el que termina'];
    return d.lead && !['inactivo', 'convertido'].includes(d.lead) ? ['el lead solo puede quedar inactivo o convertido'] : [];
  }
  if (!conEleccion(paso.tipo)) return ['el recordatorio y la reprogramación van solo en preguntas de sí/no y de opciones'];
  if (d.accion === 'recordatorio') return entero(d.dias, 1, 3650) ? [] : ['falta en cuántos días vuelve a preguntar (1 o más)'];
  return d.accion === 'reprogramar' ? [] : [`falta qué hacer si responde ${nombre}`];
}

function problemasDeTipo(p) {
  if (!TIPOS.some(([k]) => k === p.tipo)) return ['elegí el tipo de respuesta'];
  if (p.tipo === 'checklist') {
    const items = (p.items || []).map(texto).filter(Boolean);
    if (!items.length) return ['agregá al menos un punto a la lista'];
    return repetidos(items) ? ['hay un punto repetido en la lista'] : [];
  }
  if (p.tipo === 'opciones') {
    const valores = (p.opciones || []).map((o) => texto(o.valor));
    if (valores.length < 2 || valores.some((v) => !v)) return ['poné al menos dos opciones, todas con texto'];
    return repetidos(valores) ? ['hay una opción repetida'] : [];
  }
  if (p.tipo === 'formulario') {
    const campos = p.campos || [];
    if (!campos.length) return ['agregá al menos un campo'];
    if (campos.some((c) => !texto(c.etiqueta))) return ['falta el nombre del campo'];
    // la ficha de la memoria de ventas se arma con la dirección
    if (p.crearLead && !campos.some((c) => c.id === 'direccion' && c.obligatorio)) return ['el campo "Dirección" tiene que quedar y ser obligatorio'];
  }
  return [];
}

// { errores: no se puede guardar; avisos: se puede, pero conviene mirar }
export function validarFlujo(flujo, { usuarios = [] } = {}) {
  const errores = [];
  const avisos = [];
  if (!texto(flujo.nombre)) errores.push('Falta el nombre del flujo');
  if (!['manual', 'recurrente', 'renovacion', 'reparacion'].includes(flujo.arranque)) errores.push('Elegí cuándo arranca');
  if (flujo.soloAdmin && flujo.arranque !== 'manual') errores.push('"Solo lo ve el administrador" es solo para flujos que se arrancan a mano');
  if (flujo.arranque === 'recurrente') {
    const r = flujo.recurrencia;
    if (!['semanal', 'mensual'].includes(r?.frecuencia)) errores.push('Elegí cada cuánto se repite');
    else {
      const max = r.frecuencia === 'semanal' ? 7 : 28;
      if (!entero(r.dia, 1, max)) errores.push(`El día de la recurrencia va de 1 a ${max}`);
      const mal = ['iniciador', 'respuesta'].includes(r.responsable?.tipo) ? ['elegí otro'] : problemasDeResponsable(r.responsable, { flujo, usuarios });
      if (mal.length) errores.push(`Falta el responsable de la recurrencia (${mal.join(', ')})`);
    }
  }
  const pasos = flujo.pasos || [];
  if (!pasos.length) errores.push('Agregá al menos un paso');
  if (pasos.length > MAX_PASOS) errores.push(`Un flujo puede tener hasta ${MAX_PASOS} pasos`);
  if (repetidos(pasos.map((p) => p.id))) errores.push('Hay un paso repetido');

  pasos.forEach((p, i) => {
    const del = [];
    if (!texto(p.titulo)) del.push('falta el título');
    if (!texto(p.pregunta)) del.push('falta la pregunta');
    del.push(...problemasDeTipo(p), ...problemasDeResponsable(p.responsable, { flujo, usuarios }), ...problemasDePlazo(p.plazo, flujo));
    for (const [nombre, destino] of salidas(p)) {
      del.push(...problemasDeDestino(destino, nombre, { paso: p, flujo, alAgotar: nombre.includes('agotarse') }));
    }
    if (p.reintentos && (p.tipo !== 'sino' || !entero(p.reintentos.max, 1, 20) || !entero(p.reintentos.cadaDias, 1, 3650))) {
      del.push('los reintentos necesitan un máximo y cada cuántos días (1 o más)');
    }
    errores.push(...del.map((m) => `Paso ${i + 1} "${texto(p.titulo)}": ${m}`));
  });
  if (errores.length) return { errores, avisos };

  const sigue = new Map(pasos.map((p) => [p.id, salidas(p).map(([, d]) => d)]));
  // los que llegan a un final, de atrás para adelante
  const terminan = new Set();
  for (let antes = -1; antes !== terminan.size;) {
    antes = terminan.size;
    for (const p of pasos) {
      if (sigue.get(p.id).some((d) => d.accion === 'terminar' || (d.accion === 'ir' && terminan.has(d.paso)))) terminan.add(p.id);
    }
  }
  pasos.filter((p) => !terminan.has(p.id)).forEach((p) => errores.push(`Paso "${texto(p.titulo)}": desde ahí no se llega nunca a un final`));

  const alcanzados = new Set([pasos[0].id]);
  for (const id of alcanzados) sigue.get(id).forEach((d) => { if (d.accion === 'ir') alcanzados.add(d.paso); });
  pasos.filter((p) => !alcanzados.has(p.id)).forEach((p) => avisos.push(`El paso "${texto(p.titulo)}" no se alcanza desde el primero`));
  return { errores, avisos };
}

// ---------- armar ----------
const FIN = () => ({ accion: 'terminar', resultado: 'Hecho' });

// pN que no use ningún paso ni ninguna referencia (así un paso nuevo no "revive" un destino viejo)
function idNuevo(flujo) {
  const usados = JSON.stringify(flujo.pasos);
  let n = flujo.pasos.length + 1;
  while (usados.includes(`"p${n}"`) || usados.includes(`:p${n}"`)) n += 1;
  return 'p' + n;
}

// Deja el paso con lo que el tipo necesita; lo que no es de ningún tipo (título, responsable, enlace…) queda.
export function cambiarTipo(paso, tipo) {
  const { si, no, luego, opciones, items, campos, reintentos, opcional, crearLead, ...base } = paso;
  const p = { ...base, tipo };
  if (tipo === 'sino') return { ...p, si: FIN(), no: FIN() };
  if (tipo === 'opciones') return { ...p, opciones: [{ valor: '', destino: FIN() }, { valor: '', destino: FIN() }] };
  const seguir = luego || si || FIN();
  p.luego = ['ir', 'terminar'].includes(seguir.accion) ? seguir : FIN();
  if (opcional && puedeSerOpcional(tipo)) p.opcional = true;
  if (tipo === 'checklist') p.items = [];
  if (tipo === 'formulario') p.campos = [{ id: 'c1', etiqueta: '', tipo: 'texto', obligatorio: false }];
  return p;
}

export function nuevoPaso(flujo) {
  const responsable = responsableActual(flujo) || flujo.recurrencia?.responsable || { tipo: 'admin' };
  return { id: idNuevo(flujo), titulo: '', pregunta: '', tipo: 'sino', responsable: { ...responsable }, plazo: { dias: 0, desde: 'pasoAnterior' }, si: FIN(), no: FIN() };
}

export function nuevoFlujo() {
  const vacio = { nombre: '', descripcion: '', activo: true, soloAdmin: false, arranque: 'manual', pasos: [] };
  return { ...vacio, pasos: [nuevoPaso(vacio)] };
}

export function moverPaso(flujo, id, delta) {
  const pasos = [...flujo.pasos];
  const i = pasos.findIndex((p) => p.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= pasos.length) return flujo;
  [pasos[i], pasos[j]] = [pasos[j], pasos[i]];
  return { ...flujo, pasos };
}

export const quitarPaso = (flujo, id) => ({ ...flujo, pasos: flujo.pasos.filter((p) => p.id !== id) });

// ---------- lo que se guarda ----------
const destinoLimpio = (d) => {
  if (d.accion === 'ir') return { accion: 'ir', paso: d.paso };
  if (d.accion === 'recordatorio') return { accion: 'recordatorio', dias: d.dias };
  if (d.accion === 'terminar') return { accion: 'terminar', resultado: texto(d.resultado), ...(d.lead ? { lead: d.lead } : {}) };
  return { accion: d.accion };
};

function pasoLimpio(p) {
  const out = {
    id: p.id, tipo: p.tipo, titulo: texto(p.titulo), pregunta: texto(p.pregunta), plazo: { dias: p.plazo?.dias || 0, desde: p.plazo?.desde || 'pasoAnterior' },
    responsable: { tipo: p.responsable.tipo, ...(p.responsable.valor ? { valor: p.responsable.valor } : {}) },
    ...(p.enlace?.modulo ? { enlace: { ...p.enlace } } : {}),
  };
  if (p.opcional && puedeSerOpcional(p.tipo)) out.opcional = true;
  if (p.tipo === 'sino') {
    out.si = destinoLimpio(p.si || p.luego);
    if (p.reintentos) out.reintentos = { max: p.reintentos.max, cadaDias: p.reintentos.cadaDias, alAgotar: destinoLimpio(p.reintentos.alAgotar) };
    else out.no = destinoLimpio(p.no || p.luego);
  } else if (p.tipo === 'opciones') {
    out.opciones = p.opciones.map((o) => ({ valor: texto(o.valor), destino: destinoLimpio(o.destino || p.luego) }));
  } else {
    out.luego = destinoLimpio(p.luego || p.si);
  }
  if (p.tipo === 'checklist') out.items = p.items.map(texto).filter(Boolean);
  if (p.tipo === 'formulario') {
    out.campos = p.campos.map((c) => ({ id: c.id, etiqueta: texto(c.etiqueta), tipo: c.tipo, obligatorio: !!c.obligatorio }));
    if (p.crearLead) out.crearLead = true;
  }
  return out;
}

// El flujo como se guarda (sin id, versión ni firma: los pone el servicio). Se llama después de validar.
export function prepararFlujo(flujo) {
  return {
    nombre: texto(flujo.nombre), descripcion: texto(flujo.descripcion), activo: flujo.activo !== false, soloAdmin: !!flujo.soloAdmin, arranque: flujo.arranque,
    ...(flujo.arranque === 'recurrente' ? { recurrencia: { frecuencia: flujo.recurrencia.frecuencia, dia: flujo.recurrencia.dia, responsable: { ...flujo.recurrencia.responsable } } } : {}),
    pasos: flujo.pasos.map(pasoLimpio),
  };
}
