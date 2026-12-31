// Qué puede ver y hacer cada rol en pantalla.
// Ojo: esto solo ordena la interfaz. La seguridad real está en firestore.rules.
import { diaArgentina } from './hoy.js';

export const esAdmin = (usuario) => !!usuario && usuario.rol === 'admin' && usuario.activo === true;

// Para las fechas que no pueden ser futuras (cobros): hoy es el día de Argentina.
export const fechaPosteriorAHoy = (fecha, ahora = new Date()) => fecha > diaArgentina(ahora);

// Lo que se acaba de guardar todavía no tiene la hora del servidor: cuenta como de ahora.
export const cargadoHoy = (creadoEn, ahora = new Date()) => !creadoEn
  || diaArgentina(typeof creadoEn.toDate === 'function' ? creadoEn.toDate() : new Date(creadoEn)) === diaArgentina(ahora);

// El empleado anula solo lo que cargó él, el mismo día; lo demás, el administrador.
export const puedeAnularLoCargado = (usuario, { creadoPor, creadoEn }, ahora) => esAdmin(usuario) || (creadoPor === usuario.uid && cargadoHoy(creadoEn, ahora));

export const SOLO_LO_DE_HOY = 'Solo el administrador puede anular lo que cargó otra persona o lo de otro día.';

// Por qué este usuario no puede anular eso y quién puede, o null si puede. `nombre`: quien lo cargó.
export function motivoNoAnular(usuario, cargado, nombre, ahora) {
  if (puedeAnularLoCargado(usuario, cargado, ahora)) return null;
  if (cargado.creadoPor === usuario.uid) return 'Es de otro día: lo anula el administrador.';
  const quien = nombre ? `Lo cargó ${nombre}` : 'Lo cargó otra persona';
  return cargadoHoy(cargado.creadoEn, ahora) ? `${quien}: lo puede anular esa persona (hoy) o el administrador.` : `${quien}: lo anula el administrador.`;
}

export const DE_CUENTA_RESERVADA = 'Salió de una cuenta que maneja solo el administrador: lo anula él.';

// El empleado no ve la caja grande (cuentas soloAdmin).
export const cuentasVisibles = (cuentas, usuario) => cuentas.filter((c) => esAdmin(usuario) || !c.soloAdmin);

// Cuentas que se ofrecen al cobrar (ingreso) o al sacar plata en transferencias (egreso): el empleado no, desde efectivo.
// Gastos y arreglos son la excepción (PROJECT_RULES 15): usan cuentasDeGasto, en gastos.js.
export const cuentasPara = (cuentas, usuario, modo) =>
  cuentasVisibles(cuentas, usuario).filter((c) => modo === 'ingreso' || esAdmin(usuario) || !c.efectivo);

// Secciones del menú.
export const SECCIONES = [
  { key: 'inicio', label: 'Inicio', icon: 'dashboard' },
  { key: 'carmencita', label: 'Carmencita', icon: 'carmencita', enMenu: false }, // se abre con el botón de arriba
  { key: 'cobranzas', label: 'Cobranzas y recibos', icon: 'cobranzas' },
  { key: 'deudores', label: 'Deudores', icon: 'deudores' },
  { key: 'aumentos', label: 'Aumentos', icon: 'bolt' },
  { key: 'entrada', label: 'Entrada', icon: 'doc' },
  { key: 'contratos', label: 'Contratos', icon: 'contratos' },
  { key: 'propiedades', label: 'Propiedades', icon: 'propiedades' },
  { key: 'personas', label: 'Personas', icon: 'personas' },
  { key: 'tickets', label: 'Tickets', icon: 'doc' },
  { key: 'propietarios', label: 'Propietarios', icon: 'personas' },
  { key: 'gastos', label: 'Gastos', icon: 'servicios' },
  { key: 'servicios', label: 'Servicios', icon: 'bolt' },
  { key: 'arreglos', label: 'Arreglos', icon: 'arreglos' },
  { key: 'caja', label: 'Caja y bancos', icon: 'bank' },
  { key: 'familia', label: 'Cuentas de la familia', icon: 'personas' },
];

// Secciones del bloque "Sistema": Usuarios solo para el administrador.
export const seccionesSistema = (usuario) =>
  [{ key: 'importar', label: 'Importar datos', icon: 'inbox', soloAdmin: true }, { key: 'usuarios', label: 'Usuarios', icon: 'personas', soloAdmin: true }, { key: 'configuracion', label: 'Configuración', icon: 'configuracion' }]
    .filter((s) => !s.soloAdmin || esAdmin(usuario));

// La barra de arriba: tres grupos de trabajo con su nombre y Sistema como ícono. Inicio está en el logo y Carmencita en su campana.
export const GRUPOS = [
  { key: 'cobranza', label: 'Cobranza', secciones: ['cobranzas', 'deudores', 'aumentos'] },
  { key: 'administracion', label: 'Administración', secciones: ['entrada', 'contratos', 'propiedades', 'personas', 'tickets'] },
  { key: 'propietarios', label: 'Propietarios', secciones: ['propietarios', 'gastos', 'servicios', 'arreglos', 'caja', 'familia'] },
  { key: 'sistema', label: 'Sistema', icon: 'configuracion', secciones: ['importar', 'usuarios', 'configuracion'] },
];

// Los grupos de un usuario, cada uno con las secciones que puede ver. Un grupo sin ninguna no aparece.
export const menuDe = (usuario) => {
  const todas = [...SECCIONES, ...seccionesSistema(usuario)];
  return GRUPOS.map((g) => ({ ...g, items: g.secciones.map((k) => todas.find((s) => s.key === k)).filter(Boolean) })).filter((g) => g.items.length);
};

export const puedeEntrar = (key, usuario) =>
  SECCIONES.some((s) => s.key === key) || seccionesSistema(usuario).some((s) => s.key === key);
