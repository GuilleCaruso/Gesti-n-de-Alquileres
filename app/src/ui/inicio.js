// Pantalla Inicio: qué atender primero. Los números salen de domain/inicio.js; acá solo se dibuja.
// El empleado nunca ve montos totales (regla 14): no recibe caja, gráfico, liquidaciones ni importes de deuda.
import { esc, exacto, money, periodoLabel, totalMonedas } from '../domain/formato.js';
import { cantidadPorCobrar, resumenCobros } from '../domain/cobranzas.js';
import { cobrosDelMes, contratosActivos, contratosPorVencer, contratoVencido, deudas, nombreCompleto } from '../domain/consultas.js';
import { diasDesde, resumenAbiertos, textoHace } from '../domain/arreglos.js';
import { diasSinCopia } from '../domain/copia.js';
import { datosEfectivosPersona, datosEfectivosPropiedad, ordenarEntradas } from '../domain/entrada.js';
import { cuentasEnLista } from '../domain/caja.js';
import { pedidosPendientes } from '../domain/familia.js';
import { avisosSinPagar, numeroTexto } from '../domain/liquidaciones.js';
import { resumenLiquidacion } from '../domain/resumen-liquidacion.js';
import { cuentasVisibles, esAdmin } from '../domain/permisos.js';
import { pendienteActualizacion } from '../domain/negocio.js';
import { atencionInmediata, cajaElegida, cobradoPorMes, contratosPorTerminar, honorariosDelMes, iniciales, porcentajeCobrado, porPagarAPropietarios, SELECCIONES_CAJA, seleccionCajaValida, textoHaceDias, textoMillones, tonoPorDias } from '../domain/inicio.js';
import { avisoSinCargos, esperaPagos, hoyIso, periodoActual } from './base.js';
import { linkCuenta, linkPropietario, linkRuta } from './enlaces.js';
import { filaPedido, textoPorAprobar } from './modulos/familia.js';
import { tarjetaServicios } from './modulos/servicios.js';
import { ultimaCopia } from './vistas.js';
import { icon } from './icons.js';
import { CARGANDO, noSeLeyo } from './piezas.js';

const CLAVE_CAJA = 'caruso.cajaInicio';
const seleccionGuardada = () => { try { return localStorage.getItem(CLAVE_CAJA) || 'todas'; } catch { return 'todas'; } };
const guardarSeleccion = (v) => { try { localStorage.setItem(CLAVE_CAJA, v); } catch { /* sin almacenamiento: la selección vale hasta recargar */ } };

const EN_BLOQUE = 4; // filas de cada lista antes de "Ver las N" o "Ver todos"
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const COLOR = { rojo: 'danger', ambar: 'warn', gris: 'neutral' };
const etiqueta = (tono, texto) => `<span class="badge badge-${COLOR[tono]}">${esc(texto)}</span>`;
const avatar = (texto) => `<span class="ini-avatar" aria-hidden="true">${esc(texto)}</span>`;
const nota = (texto) => `<div class="cell-sub">${texto}</div>`;
// `titulo`, `sub` y `cuerpo` son HTML; `link`: [texto, dirección]
const bloque = (id, titulo, { sub = '', link, clase = '' }, cuerpo) => `<section class="ini-card ${clase}" id="${id}"><div class="ini-titulo"><div><h2>${titulo}</h2>${sub ? nota(sub) : ''}</div>${link ? `<button type="button" class="ini-link" data-nav="${esc(link[1])}">${link[0]}</button>` : ''}</div>${cuerpo}</section>`;

// ---------- avisos ----------
const avisoFino = (texto, { id = '', tono = 'info', boton = '' } = {}) => `<div class="ini-aviso ini-aviso-${tono}"${id ? ` id="${id}"` : ''}><div>${texto}</div>${boton}</div>`;
const link = (nav, texto) => `<a data-nav="${nav}" class="enlace-texto">${texto}</a>`;

function avisoContratos(d, hoy) {
  const lista = contratosPorVencer(d.contratos, hoy);
  const vencidos = lista.filter((c) => contratoVencido(c, hoy)).length;
  const faltan = lista.length - vencidos;
  if (!lista.length) return '';
  const pronto = `${faltan === 1 ? 'termina' : 'terminan'} en los próximos 60 días`;
  const texto = vencidos
    ? `<b>${cuantos(vencidos, 'contrato vencido', 'contratos vencidos')}</b> sin renovar ni finalizar${faltan ? `, y ${faltan} más ${pronto}` : ''}`
    : `<b>${cuantos(faltan, 'contrato', 'contratos')}</b> ${pronto}`;
  return avisoFino(texto, { id: 'avisoContratos', tono: vencidos ? 'peligro' : 'info', boton: link('/contratos?filtro=porvencer', 'Ver lista') });
}

function avisoCopia(d, hoy) {
  const dias = diasSinCopia(ultimaCopia(), hoy);
  if (!d.contratos.length || (dias !== null && dias < 7)) return '';
  return avisoFino(`<b>Copia de seguridad:</b> ${dias === null ? 'todavía no hiciste ninguna en esta computadora' : `la última fue hace ${dias} días`}`,
    { id: 'avisoCopia', boton: '<button type="button" class="btn ini-btn-info" data-nav="/configuracion">Hacerla ahora</button>' });
}

function avisoErrores(d, admin) {
  const que = [
    d.errorArreglosAbiertos && 'los arreglos', d.errorServicios && 'los servicios para pagar', d.errorFamilia && 'los pagos y gastos fijos de las cuentas de la familia',
    admin && d.errorLiquidaciones && 'las liquidaciones', admin && d.errorEntradas && 'las entradas para confirmar', admin && (d.errorCuentas || d.errorMovimientos) && 'la caja', admin && d.errorCaja && 'la configuración de la caja',
  ].filter(Boolean);
  return que.length ? avisoFino(`<b>No se pudieron leer:</b> ${que.join(', ')}. Revisá la conexión y volvé a entrar.`, { id: 'avisoErrores', tono: 'ambar' }) : '';
}

function avisos(d, admin, hoy) {
  const contratos = avisoContratos(d, hoy);
  const hayVencidos = d.contratos.some((c) => contratoVencido(c, hoy));
  const lista = [
    d.errorCargos ? avisoSinCargos() : '',
    avisoErrores(d, admin),
    admin && d.cajaLista && !d.errorCaja && !d.caja?.fechaArranque ? avisoFino('<b>Caja sin configurar:</b> falta la fecha de arranque. Hasta cargarla no se anotan movimientos.', { id: 'avisoCaja', tono: 'ambar', boton: link('/configuracion', 'Cargarla') }) : '',
    d.contratos.length ? '' : avisoFino(`Todavía no hay contratos cargados. ${admin ? 'Podés importarlos desde <b>Importar datos</b> o cargarlos a mano en <b>Contratos</b>.' : 'Pedile al administrador que importe los datos.'}`),
    hayVencidos ? contratos : '',
    admin ? avisoCopia(d, hoy) : '',
    hayVencidos ? '' : contratos,
  ].filter(Boolean);
  return lista.length ? `<div class="ini-avisos">${lista.join('')}</div>` : '';
}

// ---------- tarjetas ----------
const tarjeta = (nav, label, valor, { sub, tonoSub = '', tono = '', extra = '' }) => `<button type="button" class="stat-tile ini-tile ${tono}" data-nav="${nav}"><span class="stat-label">${label}</span> <span class="stat-value tnum">${valor}</span> <span class="ini-sub ${tonoSub}">${sub}</span>${extra}</button>`;
const anillo = (parte) => `<span class="ini-anillo"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.915"/><circle class="lleno" cx="18" cy="18" r="15.915" stroke-dasharray="${parte} 100"/></svg><span class="tnum">${parte.toLocaleString('es-AR')}%</span></span>`;

function tarjetas(d, admin, hoy, listaDeudas) {
  const cobros = cobrosDelMes(d.contratos, d.pagos, periodoActual(), hoy, d.cargos);
  const pagados = cobros.filter((p) => p.estado === 'Pagado').length;
  const porCobrar = cantidadPorCobrar(cobros);
  const dosMeses = listaDeudas.filter((x) => x.items.length >= 2).length;
  const aumentos = contratosActivos(d.contratos).filter((c) => pendienteActualizacion(c, hoy)).length;
  let tercera;
  if (admin) {
    const [falta, dolares] = resumenCobros(cobros, hoy).falta.split(' + ');
    const de = porCobrar ? `de ${cuantos(porCobrar, 'alquiler', 'alquileres')}` : 'Nada por cobrar';
    tercera = tarjeta('/cobranzas', 'Falta cobrar este mes', falta, { sub: dolares ? `+ ${dolares}, ${de}` : de.replace(/^d/, 'D') });
  } else {
    const r = d.arreglosAbiertos ? resumenAbiertos(d.arreglosAbiertos, hoy) : null;
    tercera = tarjeta('/arreglos', 'Arreglos abiertos', r ? r.pendientes + r.enCurso : d.errorArreglosAbiertos ? '—' : '…',
      r?.urgentes ? { sub: cuantos(r.urgentes, 'urgente', 'urgentes'), tonoSub: 'ini-chip ini-chip-rojo' } : { sub: r ? 'Ninguno urgente' : '&nbsp;' });
  }
  return `<div class="stat-grid ini-tiles">
    ${tarjeta('/cobranzas', 'Alquileres cobrados', `${pagados} / ${cobros.length}`, { tono: cobros.length ? 'ini-tile-ok' : '', tonoSub: cobros.length ? 'ini-chip ini-chip-ok' : '',
      sub: porCobrar ? `${porCobrar} por cobrar` : pagados < cobros.length ? 'Nada por cobrar' : cobros.length ? 'Todos cobrados' : 'Sin alquileres este mes', extra: cobros.length ? anillo(porcentajeCobrado(pagados, cobros.length)) : '' })}
    ${listaDeudas.length ? tarjeta('/deudores', 'Inquilinos con deuda', listaDeudas.length, { tono: 'ini-tile-ambar', tonoSub: 'ini-chip ini-chip-ambar', sub: dosMeses ? `${dosMeses} ${dosMeses === 1 ? 'debe' : 'deben'} 2 meses o más` : 'Nadie debe más de 1 mes' })
      : tarjeta('/deudores', 'Inquilinos con deuda', 0, { tono: 'ini-tile-cero', tonoSub: 't-ok', sub: 'Al día' })}
    ${tercera}
    ${aumentos ? tarjeta('/aumentos', 'Aumentos pendientes', aumentos, { tono: 'ini-tile-ambar', tonoSub: 'ini-chip ini-chip-ambar', sub: 'Falta actualizar' })
      : tarjeta('/aumentos', 'Aumentos pendientes', 0, { tono: 'ini-tile-cero', tonoSub: 't-ok', sub: 'Al día' })}
  </div>`;
}

// ---------- lo primordial ----------
function atencion(d, admin, hoy, listaDeudas) {
  const lista = atencionInmediata({ deudas: listaDeudas, personas: d.personas, propiedades: d.propiedades, hoy, conMontos: admin });
  const tranquilo = !d.errorArreglosAbiertos && d.arreglosAbiertos && !resumenAbiertos(d.arreglosAbiertos, hoy).urgentes && !d.contratos.some((c) => contratoVencido(c, hoy));
  return bloque('inicioAtencion', 'Atención inmediata', { sub: lista.length ? 'Los más atrasados' : '', link: ['Ver deudores', '/deudores'] }, lista.length
    ? lista.map((x) => `<button type="button" class="ini-fila" data-nav="${esc(x.nav)}">${avatar(x.ini)}<span class="ini-fila-t"><b>${esc(x.nombre)}</b><span>${esc(x.detalle)}</span></span>${etiqueta(x.tono, x.chip)}</button>`).join('')
    : `<div class="ini-vacio">${tranquilo ? '<b>Nada urgente por hoy</b>' : ''}<span>Nadie tiene alquileres vencidos</span></div>`);
}

const corto = (t) => (String(t).length > 70 ? String(t).slice(0, 67).trimEnd() + '…' : String(t));
const PESTANA = { Pendiente: 'pendientes', 'En curso': 'encurso' };
function arreglos(d, hoy) {
  const marco = (sub, cuerpo) => bloque('inicioArreglos', 'Arreglos', { sub, link: ['Ver todos', '/arreglos'] }, cuerpo);
  if (d.errorArreglosAbiertos) return marco('', '<div class="ini-vacio"><span>No se pudieron leer</span></div>');
  if (!d.arreglosAbiertos) return marco('', CARGANDO);
  const r = resumenAbiertos(d.arreglosAbiertos, hoy, EN_BLOQUE);
  if (!r.destacados.length) return marco('', '<div class="ini-vacio"><span>Sin arreglos pendientes</span></div>');
  const dir = (id) => d.propiedades.find((p) => p.id === id)?.direccion || 'Propiedad sin dirección';
  return marco(`${cuantos(r.pendientes, 'pendiente', 'pendientes')}, ${r.enCurso} en curso${r.urgentes ? `, ${cuantos(r.urgentes, 'urgente', 'urgentes')}` : ''}`,
    r.destacados.map((a) => `<button type="button" class="ini-fila" data-nav="/arreglos?t=${PESTANA[a.etapa]}&pr=${encodeURIComponent(a.propertyId || '')}"><span class="ini-fila-t"><b>${esc(dir(a.propertyId))}${a.urgente ? ` ${etiqueta('rojo', 'Urgente')}` : ''}</b><span class="ini-que">${esc(corto(a.descripcion))}</span><span>${esc(a.etapa)} ${textoHace(a.dias)}</span></span></button>`).join(''));
}

// ---------- para confirmar (solo administrador) ----------
// "Ver las N" va en la dirección: así lo desplegado sigue igual cuando llegan datos o al volver con Atrás.
function grupo(id, clave, titulo, verTodas, filas, params) {
  if (!filas.length) return '';
  const todas = params.get(clave) === 'todas';
  const ver = filas.length > EN_BLOQUE ? `<button type="button" class="ini-link" id="ver-${clave}" data-param="${clave}" data-valor="${todas ? '' : 'todas'}" aria-expanded="${todas}">${todas ? 'Ver menos' : `${verTodas} ${filas.length}`}</button>` : '';
  return `<div class="ini-grupo" id="${id}"><h3>${titulo}</h3>${filas.slice(0, todas ? filas.length : EN_BLOQUE).map((f) => f()).join('')}${ver}</div>`;
}

function filaLiquidacion(d, { liquidacion: l, parcial, falta }, hoy, listaDeudas) {
  const quien = nombreCompleto(d.personas.find((p) => p.id === l.ownerId));
  const debe = Object.entries(falta).filter(([, v]) => v > 0).map(([m, v]) => exacto(v, m)).join(' + ');
  const res = resumenLiquidacion(l, d, { hoy, listaDeudas });
  const dias = diasDesde(l.fecha, hoy);
  const numero = numeroTexto(l.numero);
  return `<div class="ini-fila ini-confirma" data-liquidacion="${esc(l.id)}">${avatar(iniciales(quien))}
    <div class="ini-fila-t"><b>${linkPropietario(d, l.ownerId, quien)}</b><span>Emitida el ${l.fecha.slice(8, 10)}/${l.fecha.slice(5, 7)}. ${parcial ? `Falta pagarle ${debe}. ` : ''}${esc(res.textoCorto)}</span></div>
    ${etiqueta(tonoPorDias(dias), textoHaceDias(dias))}
    <div class="ini-botones"><button type="button" class="btn btn-primary" data-accion="pagar-liquidacion" data-id="${esc(l.id)}" aria-label="Sí, registrar pago de la ${numero}">Sí, registrar pago</button>
      <button type="button" class="btn" data-accion="todavia-no" data-id="${esc(l.id)}">Todavía no</button>
      ${res.estado === 'error' ? '' : `<button type="button" class="btn" data-accion="resumen-liquidacion" data-id="${esc(l.id)}"${res.estado === 'listo' ? '' : ' disabled'}>Ver resumen</button>`}</div></div>`;
}

function filaEntrada(d, e) {
  const inquilino = e.inquilinos?.[0] ? nombreCompleto(datosEfectivosPersona(e.inquilinos[0], d.personas)) : '';
  const quien = e.enviadoNombre || e.creadoNombre;
  return `<div class="ini-fila ini-confirma">${avatar(iniciales(inquilino))}
    <div class="ini-fila-t"><b>${esc(datosEfectivosPropiedad(e.propiedad, d.propiedades)?.direccion || 'Sin dirección')}</b><span>${[inquilino && `Alquila ${esc(inquilino)}`, quien && `la envió ${esc(quien)}`].filter(Boolean).join(', ')}</span></div>
    <div class="ini-botones"><button type="button" class="btn btn-primary" data-nav="/entrada/${esc(e.id)}">Revisar</button></div></div>`;
}

function paraConfirmar(d, perfil, params, hoy, listaDeudas) {
  const sinPagar = d.errorLiquidaciones ? [] : avisosSinPagar(d.liquidaciones);
  const pedidos = d.errorFamilia ? [] : pedidosPendientes(d.pedidosFamilia);
  const entradas = d.errorEntradas ? [] : ordenarEntradas(d.entradas).filter((e) => e.estado === 'para_confirmar');
  const nombre = (id) => nombreCompleto(d.personas.find((p) => p.id === id));
  const grupos = [
    grupo('avisoSinPagar', 'liquidaciones', 'Liquidaciones emitidas, falta registrar el pago', 'Ver las', sinPagar.map((x) => () => filaLiquidacion(d, x, hoy, listaDeudas)), params),
    grupo('inicioPedidos', 'pedidos', `Pagos para aprobar (${pedidos.length})`, 'Ver los', pedidos.map((r) => () => `<div class="ini-fila ini-confirma">${avatar(iniciales(nombre(r.personaId)))}${filaPedido(d, perfil, r, true)}</div>`), params),
    grupo('avisoEntradas', 'entradas', cuantos(entradas.length, 'entrada para confirmar', 'entradas para confirmar'), 'Ver las', entradas.map((e) => () => filaEntrada(d, e)), params),
  ].join('');
  return grupos && `<section class="ini-card" id="inicioConfirmar"><h2>Para confirmar</h2>${grupos}</section>`;
}

// ---------- caja y bancos (solo administrador) ----------
const enMonedas = (t) => totalMonedas([[t.ARS, 'ARS'], [t.USD, 'USD']]);
function caja(d, perfil, hoy) {
  const marco = (cuerpo, abre = '/caja') => bloque('inicioCaja', 'Caja y bancos', { link: ['Ver detalle', abre], clase: 'ini-caja' }, cuerpo);
  if (d.errorCuentas || d.errorMovimientos) return marco('<div class="ini-vacio"><span>No se pudo leer</span></div>');
  if (!d.cuentasListas || d.movimientosDe !== 'caja' || !d.movimientos) return marco(CARGANDO);
  // las mismas que se suman: las inactivas sin saldo no se ofrecen
  const visibles = cuentasEnLista(cuentasVisibles(d.cuentas, perfil), d.movimientos);
  const r = cajaElegida(visibles, d.movimientos, seleccionCajaValida(seleccionGuardada(), visibles));
  const opciones = SELECCIONES_CAJA.map(([k, l]) => `<option value="${k}" ${k === r.seleccion ? 'selected' : ''}>${l}</option>`).join('')
    + (visibles.length ? `<optgroup label="Una cuenta">${visibles.map((c) => `<option value="cuenta:${esc(c.id)}" ${'cuenta:' + c.id === r.seleccion ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</optgroup>` : '');
  const [total, dolares] = enMonedas(r.total).split(' + ');
  const resto = r.cuentas.slice(EN_BLOQUE);
  const enRojo = resto.filter((c) => c.saldo < 0).length;
  const linea = (que, monto, clase = '') => `<div class="ini-linea"><span>${que}</span>${monto === undefined ? '' : `<b class="tnum${clase}">${monto}</b>`}</div>`;
  return marco(`
    <label class="ini-sel"><span class="cell-sub">Mostrar</span><select id="inicioCajaSel">${opciones}</select></label>
    <div class="ini-total tnum" id="inicioCajaTotal">${r.cuentas.length ? `${total}${dolares ? ` <small>+ ${dolares}</small>` : ''}` : 'Sin cuentas'}</div>
    ${r.cuentas.length ? `<div class="ini-cuentas">${r.cuentas.slice(0, EN_BLOQUE).map((c) => linea(linkCuenta(d, c.id, perfil, c.nombre), money(c.saldo, c.moneda), c.saldo < 0 ? ' t-danger' : '')).join('')}</div>` : ''}
    ${resto.length ? `<div class="cell-sub${enRojo ? ' t-danger' : ''}" id="inicioMasCuentas">Y ${cuantos(resto.length, 'cuenta más', 'cuentas más')}${enRojo ? `, ${enRojo} con saldo negativo` : ''}</div>` : ''}
    <div class="ini-cuentas ini-resumen">
      ${textoPorAprobar(d) ? `<div class="ini-linea" id="inicioPorAprobar"><span>${linkRuta('/familia', textoPorAprobar(d))}</span></div>` : ''}
      <div class="ini-linea"><span>${linkRuta('/propietarios', 'Por pagar a propietarios')}</span><b class="tnum" id="inicioPorPagar">${enMonedas(porPagarAPropietarios(d.movimientos))}</b></div>
      <div class="ini-linea"><span>Honorarios del mes</span><b class="tnum" id="inicioHonorarios">${enMonedas(honorariosDelMes(d.movimientos, hoy.slice(0, 7)))}</b></div>
    </div>`, r.seleccion.startsWith('cuenta:') ? `/caja/${r.seleccion.slice(7)}` : '/caja');
}

// ---------- cobrado por mes (solo administrador) ----------
function grafico(d, hoy) {
  const g = cobradoPorMes(d.pagos, hoy, 6, d.contratos);
  const max = Math.max(...g.meses.map((m) => m.pesos), 1);
  return bloque('inicioGrafico', 'Cobrado por mes', { sub: 'En pesos, por fecha de pago, hasta hoy' }, `<div class="ini-meses">${g.meses.map((m) => `<div class="ini-mes${m.actual ? ' actual' : ''}" title="${esc(periodoLabel(m.periodo))}: ${money(m.pesos)}"><span>${m.nombre}</span><div><i style="width:${(m.pesos / max) * 100}%"></i></div><b class="tnum">$ ${textoMillones(m.pesos)}</b></div>`).join('')}</div>${g.hayDolares ? nota('Los cobros en dólares no están en el gráfico.') : ''}`);
}

// ---------- contratos por terminar (empleado) ----------
function porTerminar(d, hoy) {
  const lista = contratosPorTerminar({ contratos: d.contratos, propiedades: d.propiedades, hoy, max: EN_BLOQUE });
  return bloque('inicioPorTerminar', 'Contratos por terminar', { sub: lista.length ? 'Renovar o finalizar' : '', link: ['Ver contratos', '/contratos?filtro=porvencer'] }, lista.length
    ? lista.map((c) => `<button type="button" class="ini-fila" data-nav="${esc(c.nav)}"><span class="ini-fila-t"><b>${esc(c.direccion)}</b><span>N° ${esc(c.numero)}. ${c.chip === 'Vencido' ? 'Venció' : 'Termina'} el ${esc(c.fin)}</span></span>${etiqueta(c.tono, c.chip)}</button>`).join('')
    : '<div class="ini-vacio"><span>Ningún contrato termina en los próximos 60 días</span></div>');
}

const dos = (a, b) => `<div class="ini-doble">${a}${b}</div>`;

export function vistaInicio(perfil, d, params = new URLSearchParams()) {
  const admin = esAdmin(perfil);
  const hoy = hoyIso();
  const pantalla = (...bloques) => `<div class="ini"><h1 class="solo-lector" id="inicioTitulo">Inicio de ${esc(perfil.nombre)}</h1>${bloques.join('')}</div>`;
  if (d.errorPagos) return pantalla(esperaPagos(d));
  if (!d.listo || !d.pagosListos || (!d.cargosListos && !d.errorCargos) || (admin && !d.cajaLista && !d.errorCaja)) {
    return pantalla(navigator.onLine ? CARGANDO : noSeLeyo('Sin conexión', 'Los datos aparecen solos cuando vuelva internet.'));
  }
  const listaDeudas = deudas(d.contratos, d.pagos, hoy, d.cargos);
  // lo de abajo aparece junto, cuando ya se sabe qué hay: si no, cada lectura que llega correría lo que se está mirando
  const listo = (d.arreglosAbiertos || d.errorArreglosAbiertos) && (d.serviciosListos || d.errorServicios) && (d.familiaLista || d.errorFamilia)
    && (!admin || ((d.liquidaciones || d.errorLiquidaciones) && (d.entradas || d.errorEntradas)));
  return pantalla(
    `<div class="fila al-final"><button type="button" class="btn" data-accion="cierre-del-dia">${icon('printer')}Imprimir resumen del día</button></div>`,
    avisos(d, admin, hoy),
    tarjetas(d, admin, hoy, listaDeudas),
    dos(atencion(d, admin, hoy, listaDeudas), arreglos(d, hoy)),
    ...(!listo ? [CARGANDO] : [
      d.errorServicios ? '' : tarjetaServicios(d, 'inicioServicios'),
      ...(admin ? [paraConfirmar(d, perfil, params, hoy, listaDeudas), dos(caja(d, perfil, hoy), grafico(d, hoy))] : [porTerminar(d, hoy)]),
    ]),
  );
}

// El selector de caja: se recuerda en esta computadora y se vuelve a dibujar la pantalla.
export function montarInicio(redibujar) {
  const sel = document.getElementById('inicioCajaSel');
  if (sel) sel.onchange = () => { guardarSeleccion(sel.value); redibujar(); };
}
