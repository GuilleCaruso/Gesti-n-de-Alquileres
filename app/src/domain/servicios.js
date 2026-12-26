// Servicios para pagar: qué servicios tiene cada propiedad, quién los paga y cuáles hay que pagar este mes.
// El aviso se calcula, no se guarda una tarea por servicio. Lo no configurado no avisa: no se inventan deudas.
import { nextPeriodo, periodoLabel } from './formato.js';
import { detalleDelGrupo, TIPOS_GASTO } from './gastos.js';

export const TIPOS_FIJOS = TIPOS_GASTO.filter((t) => t !== 'Otro');
export const PAGA_SERVICIO = [['inmobiliaria', 'Inmobiliaria'], ['propietario', 'Propietario'], ['inquilino', 'Inquilino']];
export const DIA_POR_DEFECTO = 10;
// Hasta cuántos meses atrás se busca lo que quedó sin resolver (y se leen los gastos para saberlo).
export const MESES_ATRAS = 12;

const texto = (v) => String(v ?? '').trim();
export const parejo = (v) => texto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');
export const diaValido = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 28 ? n : null; };

// ---------- configuración: `propiedades.servicios` ----------
// [{ tipo, nombre (solo en "Otro"), tiene, paga, dia, desde, nro }]. Sin renglón = sin configurar.
export const mismoServicio = (a, b) => a.tipo === b.tipo && (a.tipo !== 'Otro' || parejo(a.nombre) === parejo(b.nombre));
export const serviciosDe = (propiedad) => (Array.isArray(propiedad?.servicios) ? propiedad.servicios : []);
export const servicioDe = (propiedad, tipo, nombre) => serviciosDe(propiedad).find((s) => mismoServicio(s, { tipo, nombre })) || null;
export const nombreServicio = (s) => (s.tipo === 'Otro' ? texto(s.nombre) || 'Otro' : s.tipo);
// lo que se elige en pantalla: '' (sin configurar), 'no' (no lo tiene) o quién lo paga
export const eleccionDe = (s) => (!s ? '' : s.tiene ? s.paga : 'no');
export const faltanConfigurar = (propiedad) => TIPOS_FIJOS.filter((t) => !servicioDe(propiedad, t));

// La lista con ese servicio cambiado. `desde`: el día en que pasó a pagarlo la inmobiliaria; de antes no se avisa.
// Cambiar solo el día de aviso lo conserva.
export function conServicio(servicios, { tipo, nombre, eleccion, dia, nro }, hoy) {
  if (!TIPOS_GASTO.includes(tipo)) throw new Error('Elegí el servicio');
  if (tipo === 'Otro' && !texto(nombre)) throw new Error('Escribí el nombre del otro servicio');
  const lista = Array.isArray(servicios) ? servicios : [];
  const antes = lista.find((s) => mismoServicio(s, { tipo, nombre }));
  const resto = lista.filter((s) => s !== antes);
  if (!eleccion) return resto;
  const nuevo = { tipo, ...(tipo === 'Otro' ? { nombre: texto(nombre) } : {}), tiene: eleccion !== 'no' };
  if (eleccion !== 'no') {
    if (!PAGA_SERVICIO.some(([k]) => k === eleccion)) throw new Error('Elegí quién lo paga');
    nuevo.paga = eleccion;
    const numero = texto(nro === undefined ? antes?.nro : nro);
    if (numero) nuevo.nro = numero;
  }
  if (eleccion === 'inmobiliaria') {
    const elegido = dia === undefined || dia === '' ? antes?.dia || DIA_POR_DEFECTO : dia;
    if (!diaValido(elegido)) throw new Error('El día de aviso va del 1 al 28');
    nuevo.dia = Number(elegido);
    nuevo.desde = (antes?.tiene && antes.paga === 'inmobiliaria' && antes.desde) || hoy;
  }
  const orden = (s) => TIPOS_GASTO.indexOf(s.tipo);
  return [...resto, nuevo].sort((a, b) => orden(a) - orden(b) || parejo(a.nombre).localeCompare(parejo(b.nombre)));
}

const NUMEROS = { Luz: 'nroLuz', Gas: 'nroGas', Agua: 'nroAgua', Municipal: 'nroMunicipal' };
export const campoNumero = (tipo) => NUMEROS[tipo] || null;
export const numeroDeCuenta = (propiedad, s) => texto(NUMEROS[s.tipo] ? propiedad?.[NUMEROS[s.tipo]] : s.nro);

// ---------- qué falta pagar ----------
export const claveServicio = (propertyId, { tipo, nombre }) => `${propertyId}|${tipo}${tipo === 'Otro' ? '|' + parejo(nombre) : ''}`;
export const claveMes = (clave, periodo) => `${clave}|${periodo}`;

// La cuenta, para cualquier gasto que se repite todos los meses. `fijos`: [{ clave, dia, desde, hasta?, ...datos }];
// `resueltos`: Set de claveMes. Un aviso por cada mes cuyo día ya llegó y que nadie resolvió; el más viejo primero.
export function pendientesFijos(fijos, resueltos, hoy) {
  const corte = primerPeriodo(hoy);
  const lista = [];
  fijos.forEach((f) => {
    const dia = String(f.dia).padStart(2, '0');
    const desde = f.desde || hoy;
    for (let per = desde.slice(0, 7) > corte ? desde.slice(0, 7) : corte; per <= hoy.slice(0, 7); per = nextPeriodo(per)) {
      const vence = `${per}-${dia}`;
      if (vence < desde || vence > hoy || (f.hasta && vence > f.hasta) || resueltos.has(claveMes(f.clave, per))) continue;
      lista.push({ ...f, periodo: per, vence, atrasado: vence < hoy });
    }
  });
  return lista.sort((a, b) => a.vence.localeCompare(b.vence));
}
export function primerPeriodo(hoy) {
  const [a, m] = hoy.split('-').map(Number);
  const n = a * 12 + m - 1 - MESES_ATRAS;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

// El mes que cubre un gasto: el del aviso desde el que se cargó, o el de su fecha.
export const mesDelGasto = (g) => g.periodoServicio || String(g.fecha || '').slice(0, 7);

// Lo resuelto: un gasto no anulado de esa propiedad y ese tipo ("Otro": con el mismo nombre), o "este mes no vino".
export function resueltos(gastos, noVino) {
  const s = new Set();
  gastos.filter((g) => !g.anulado).forEach((g) => s.add(claveMes(claveServicio(g.propertyId, { tipo: g.tipo, nombre: detalleDelGrupo(g) }), mesDelGasto(g))));
  noVino.filter((x) => !x.anulado).forEach((x) => s.add(claveMes(x.clave, x.periodo)));
  return s;
}

// Los servicios que paga la inmobiliaria, como gastos fijos. Una propiedad dada de baja no avisa.
export const fijosDePropiedades = (propiedades) => propiedades.filter((pr) => pr.estado !== 'Baja').flatMap((pr) => serviciosDe(pr)
  .filter((s) => s.tiene && s.paga === 'inmobiliaria' && diaValido(s.dia))
  .map((s) => ({ clave: claveServicio(pr.id, s), dia: s.dia, desde: s.desde, propertyId: pr.id, tipo: s.tipo, nombre: nombreServicio(s), nro: numeroDeCuenta(pr, s) })));

export const serviciosParaPagar = ({ propiedades, gastos, noVino }, hoy) => pendientesFijos(fijosDePropiedades(propiedades), resueltos(gastos, noVino), hoy);

export const textoVence = (x, hoy) => (!x.atrasado ? 'Hoy' : x.periodo === hoy.slice(0, 7) ? 'Atrasado' : `Atrasado · ${periodoLabel(x.periodo).toLowerCase()}`);

// "Este mes no vino": quién y cuándo los pone el servicio al guardar.
export const armarNoVino = (x) => ({ clave: x.clave, periodo: x.periodo, nombre: x.nombre, ...(x.propertyId ? { propertyId: x.propertyId } : {}) });
