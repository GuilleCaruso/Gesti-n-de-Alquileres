// Qué puede ver y hacer cada rol en pantalla.
// Ojo: esto solo ordena la interfaz. La seguridad real está en firestore.rules.

export const esAdmin = (usuario) => !!usuario && usuario.rol === 'admin' && usuario.activo === true;

// Día de calendario en Argentina (UTC-3), igual que lo cuenta firestore.rules.
const diaArgentina = (d) => new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
// Para las fechas que no pueden ser futuras (cobros): hoy es el día de Argentina.
export const fechaPosteriorAHoy = (fecha, ahora = new Date()) => fecha > diaArgentina(ahora);

// Lo que se acaba de guardar todavía no tiene la hora del servidor: cuenta como de ahora.
export const cargadoHoy = (creadoEn, ahora = new Date()) => !creadoEn
  || diaArgentina(typeof creadoEn.toDate === 'function' ? creadoEn.toDate() : new Date(creadoEn)) === diaArgentina(ahora);

// El empleado anula solo lo que cargó él, el mismo día; lo demás, el administrador.
export const puedeAnularLoCargado = (usuario, { creadoPor, creadoEn }, ahora) => esAdmin(usuario) || (creadoPor === usuario.uid && cargadoHoy(creadoEn, ahora));

export const SOLO_LO_DE_HOY = 'Solo el administrador puede anular lo que cargó otra persona o lo de otro día.';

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
  { key: 'contratos', label: 'Contratos', icon: 'contratos' },
  { key: 'propiedades', label: 'Propiedades', icon: 'propiedades' },
  { key: 'personas', label: 'Personas', icon: 'personas' },
  { key: 'propietarios', label: 'Propietarios', icon: 'personas' },
  { key: 'gastos', label: 'Gastos', icon: 'servicios' },
  { key: 'arreglos', label: 'Arreglos', icon: 'arreglos' },
  { key: 'caja', label: 'Caja y bancos', icon: 'bank' },
];

// Secciones del bloque "Sistema": Usuarios solo para el administrador.
export const seccionesSistema = (usuario) =>
  [{ key: 'importar', label: 'Importar datos', icon: 'inbox', soloAdmin: true }, { key: 'usuarios', label: 'Usuarios', icon: 'personas', soloAdmin: true }, { key: 'configuracion', label: 'Configuración', icon: 'configuracion' }]
    .filter((s) => !s.soloAdmin || esAdmin(usuario));

// La barra de arriba: las secciones van agrupadas detrás de 4 íconos. Inicio está en el logo y Carmencita en su campana.
export const GRUPOS = [
  { key: 'cobrar', label: 'Cobrar', icon: 'billete', secciones: ['cobranzas', 'deudores', 'aumentos'] },
  { key: 'alquileres', label: 'Alquileres', icon: 'llave', secciones: ['contratos', 'propiedades', 'personas'] },
  { key: 'plata', label: 'Plata', icon: 'billetera', secciones: ['propietarios', 'gastos', 'arreglos', 'caja'] },
  { key: 'sistema', label: 'Sistema', icon: 'ajustes', secciones: ['importar', 'usuarios', 'configuracion'] },
];

// Los grupos de un usuario, cada uno con las secciones que puede ver. Un grupo sin ninguna no aparece.
export const menuDe = (usuario) => {
  const todas = [...SECCIONES, ...seccionesSistema(usuario)];
  return GRUPOS.map((g) => ({ ...g, items: g.secciones.map((k) => todas.find((s) => s.key === k)).filter(Boolean) })).filter((g) => g.items.length);
};

export const puedeEntrar = (key, usuario) =>
  SECCIONES.some((s) => s.key === key) || seccionesSistema(usuario).some((s) => s.key === key);
