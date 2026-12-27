// Pantalla Inicio (diseño aprobado por Guillermo). Los números salen de domain/inicio.js; acá solo se dibuja.
// El empleado nunca ve montos totales (regla 14): no recibe caja, gráfico ni importes de deuda.
import { esc, exacto, money, periodoLabel, totalMonedas } from '../domain/formato.js';
import { cantidadPorCobrar, resumenCobros } from '../domain/cobranzas.js';
import { cobrosDelMes, contratosActivos, contratosPorVencer, contratoVencido, deudas } from '../domain/consultas.js';
import { resumenAbiertos, textoHace } from '../domain/arreglos.js';
import { diasSinCopia } from '../domain/copia.js';
import { contarParaConfirmar } from '../domain/entrada.js';
import { cuentasEnLista } from '../domain/caja.js';
import { nombreCompleto } from '../domain/consultas.js';
import { avisosSinPagar, numeroTexto } from '../domain/liquidaciones.js';
import { resumenLiquidacion } from '../domain/resumen-liquidacion.js';
import { cuentasVisibles, esAdmin } from '../domain/permisos.js';
import { pendienteActualizacion } from '../domain/negocio.js';
import { atencionInmediata, cajaElegida, cobradoPorMes, contratosPorTerminar, deudoresSinMontos, honorariosDelMes, porPagarAPropietarios, SELECCIONES_CAJA, seleccionCajaValida, textoMillones } from '../domain/inicio.js';
import { avisoSinCargos, esperaPagos, hoyIso, periodoActual } from './base.js';
import { linkCuenta, linkPropietario, linkRuta } from './enlaces.js';
import { icon } from './icons.js';
import { avisoPedidos, textoPorAprobar } from './modulos/familia.js';
import { avisoServicios } from './modulos/servicios.js';
import { ultimaCopia } from './vistas.js';

const CLAVE_CAJA = 'caruso.cajaInicio';
const seleccionGuardada = () => { try { return localStorage.getItem(CLAVE_CAJA) || 'todas'; } catch { return 'todas'; } };
const guardarSeleccion = (v) => { try { localStorage.setItem(CLAVE_CAJA, v); } catch { /* sin almacenamiento: la selección vale hasta recargar */ } };

const CASA = '<svg class="casa" viewBox="0 0 520 190" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M0 186H520"/><path d="M196 20H472" stroke-width="5"/><path d="M138 70H392" stroke-width="5"/><rect x="210" y="22" width="252" height="48"/><path d="M262 30v34M314 30v34M366 30v34M418 30v34" stroke-width="1.5"/><rect x="150" y="72" width="230" height="114"/><rect x="168" y="94" width="94" height="92" fill="currentColor" fill-opacity=".08"/><path d="M199 94v92M230 94v92" stroke-width="1.5"/><rect x="276" y="94" width="54" height="58" fill="currentColor" fill-opacity=".08"/><rect x="342" y="116" width="28" height="70"/><rect x="380" y="108" width="112" height="78"/><rect x="394" y="120" width="84" height="66"/><path d="M394 136h84M394 152h84M394 168h84" stroke-width="1.5"/><circle cx="78" cy="112" r="36"/><path d="M78 148v38"/><circle cx="114" cy="138" r="20"/><path d="M114 158v28"/><path d="M24 186c4-14 16-14 20 0M520 186c-4-12-14-12-18 0" stroke-width="1.5"/></svg>';

const tarjeta = (valor, label, sub, nav, tono) => `<button class="stat-tile ini-tile" data-nav="${nav}"><span class="stat-label">${label}</span><span class="stat-value tnum" style="color:var(--${tono});">${valor}</span><span class="ini-sub">${sub || '&nbsp;'}</span></button>`;
const fila = (x) => `<button class="ini-fila" data-nav="${esc(x.nav)}"><span class="ini-avatar">${esc(x.ini)}</span><span class="ini-fila-t"><b>${esc(x.titulo || x.nombre)}</b><span>${esc(x.detalle)}</span></span><span class="ini-chip ini-chip-${x.tono}">${esc(x.chip)}</span></button>`;
const vacioTarjeta = (texto) => `<div class="cell-sub">${texto}</div>`;

// ---------- Arreglos ----------
const corto = (t) => (String(t).length > 70 ? String(t).slice(0, 67).trimEnd() + '…' : String(t));
const PESTANA = { Pendiente: 'pendientes', 'En curso': 'encurso' };
function tarjetaArreglos(d, hoy, empleado) {
  const marco = (cuerpo, urgente) => `<section class="ini-card ${empleado && urgente ? 'ini-card-alerta' : ''}" id="inicioArreglos">${cuerpo}</section>`;
  if (d.errorArreglosAbiertos) return marco(`<h2>Arreglos</h2>${vacioTarjeta('No se pudieron leer los arreglos. Revisá la conexión y volvé a entrar.')}`);
  if (!d.arreglosAbiertos) return marco(`<h2>Arreglos</h2>${vacioTarjeta('Cargando…')}`);
  const r = resumenAbiertos(d.arreglosAbiertos, hoy);
  const cabecera = `<div class="ini-cab" data-nav="/arreglos"><h2>${empleado ? 'Arreglos para resolver' : 'Arreglos'}</h2>
    <div class="cell-sub"><b>${r.pendientes}</b> pendiente${r.pendientes === 1 ? '' : 's'} · <b>${r.enCurso}</b> en curso${r.urgentes ? ` · <b style="color:var(--danger-600);">${r.urgentes} urgente${r.urgentes === 1 ? '' : 's'}</b>` : ''}</div></div>`;
  if (!r.destacados.length) return marco(`${cabecera}${vacioTarjeta('Sin arreglos pendientes')}`);
  const dir = (id) => d.propiedades.find((p) => p.id === id)?.direccion || 'Propiedad sin dirección';
  const filas = r.destacados.map((a) => `<button class="ini-arreglo" data-nav="/arreglos?t=${PESTANA[a.etapa]}&pr=${encodeURIComponent(a.propertyId || '')}">
      <span class="ini-punto" style="background:var(${a.urgente ? '--danger-600' : a.etapa === 'Pendiente' ? '--saffron-500' : '--accent'});"></span>
      <span class="ini-fila-t"><b>${esc(dir(a.propertyId))}${a.urgente ? ' <span class="badge badge-danger">urgente</span>' : ''}</b><span>${esc(corto(a.descripcion))}</span><span>${esc(a.etapa)} · ${textoHace(a.dias)}</span></span></button>`).join('');
  return marco(`${cabecera}${filas}<button class="ini-link" data-nav="/arreglos?t=pendientes">Ver arreglos →</button>`, r.urgentes > 0);
}

// ---------- Caja y bancos (solo administrador) ----------
function tarjetaCaja(d, perfil, hoy) {
  const marco = (cuerpo) => `<section class="ini-card" id="inicioCaja"><h2>Caja y bancos</h2>${cuerpo}</section>`;
  if (d.errorCuentas || d.errorMovimientos) return marco(vacioTarjeta('No se pudo leer la caja. Revisá la conexión y volvé a entrar.'));
  if (!d.cuentasListas || d.movimientosDe !== 'caja' || !d.movimientos) return marco(vacioTarjeta('Cargando…'));
  // las mismas que se suman: las inactivas sin saldo no se ofrecen
  const visibles = cuentasEnLista(cuentasVisibles(d.cuentas, perfil), d.movimientos);
  const r = cajaElegida(visibles, d.movimientos, seleccionCajaValida(seleccionGuardada(), visibles));
  const opciones = SELECCIONES_CAJA.map(([k, l]) => `<option value="${k}" ${k === r.seleccion ? 'selected' : ''}>${l}</option>`).join('')
    + (visibles.length ? `<optgroup label="Una cuenta">${visibles.map((c) => `<option value="cuenta:${esc(c.id)}" ${'cuenta:' + c.id === r.seleccion ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</optgroup>` : '');
  const porPagar = porPagarAPropietarios(d.movimientos);
  const hon = honorariosDelMes(d.movimientos, hoy.slice(0, 7));
  const enMonedas = (t) => totalMonedas([[t.ARS, 'ARS'], [t.USD, 'USD']]);
  const abre = r.seleccion.startsWith('cuenta:') ? `/caja/${esc(r.seleccion.slice(7))}` : '/caja';
  return marco(`
    <label class="ini-sel"><span class="cell-sub">Mostrar</span><select id="inicioCajaSel">${opciones}</select></label>
    ${r.cuentas.length ? `<div class="ini-total tnum" id="inicioCajaTotal">${enMonedas(r.total)}</div>
      <div class="ini-cuentas">${r.cuentas.map((c) => `<div class="ini-linea"><span>${linkCuenta(d, c.id, perfil, c.nombre)}</span><b class="tnum" ${c.saldo < 0 ? 'style="color:var(--danger-600);"' : ''}>${money(c.saldo, c.moneda)}</b></div>`).join('')}</div>`
      : `<div class="ini-total" id="inicioCajaTotal">Sin cuentas</div>`}
    ${textoPorAprobar(d) ? `<div class="ini-linea" id="inicioPorAprobar"><span>${linkRuta('/familia', textoPorAprobar(d))}</span></div>` : ''}
    <div class="ini-linea"><span>${linkRuta('/propietarios', 'Por pagar a propietarios')}</span><b class="tnum" id="inicioPorPagar">${enMonedas(porPagar)}</b></div>
    <div class="ini-linea"><span>Honorarios del mes</span><b class="tnum" id="inicioHonorarios">${enMonedas(hon)}</b></div>
    <div class="ini-links"><button class="ini-link" data-nav="${abre}">Ver en Caja y bancos →</button><button class="ini-link" data-nav="/caja">Resumen del mes</button></div>`);
}

// ---------- Cobrado por mes (solo administrador) ----------
function tarjetaGrafico(d, hoy) {
  const g = cobradoPorMes(d.pagos, hoy, 6, d.contratos);
  const max = Math.max(...g.meses.map((m) => m.pesos), 1);
  return `<section class="ini-card ini-grafico" id="inicioGrafico">
    <div class="ini-cab"><h2>Cobrado por mes (por fecha de pago)</h2><span class="cell-sub">En pesos · ${periodoLabel(hoy.slice(0, 7)).split(' ')[0].toLowerCase()}, hasta hoy</span></div>
    <div class="ini-barras">${g.meses.map((m) => `<div class="ini-barra" title="${esc(periodoLabel(m.periodo))}: ${money(m.pesos)}"><span class="tnum">${textoMillones(m.pesos)}</span><div style="height:${m.pesos ? Math.max(3, Math.round((m.pesos / max) * 150)) : 0}px; background:var(${m.actual ? '--bar-soft' : '--bar'});"></div></div>`).join('')}</div>
    <div class="ini-meses">${g.meses.map((m) => `<span>${m.etiqueta}${m.actual ? ' (hoy)' : ''}</span>`).join('')}</div>
    ${g.hayDolares ? '<div class="cell-sub" style="margin-top:8px;">Los cobros en dólares no están en el gráfico.</div>' : ''}</section>`;
}

// ---------- Entradas para confirmar (solo administrador) ----------
function avisoEntradas(d) {
  if (d.errorEntradas) return `<div class="note-banner" id="avisoEntradas">${icon('alert')}<div>No se pudieron leer las entradas para confirmar. Revisá la conexión y volvé a entrar.</div></div>`;
  const n = d.entradas ? contarParaConfirmar(d.entradas) : 0;
  if (!n) return '';
  return `<div class="note-banner" id="avisoEntradas">${icon('alert')}<div><b>${n === 1 ? '1 entrada para confirmar' : `${n} entradas para confirmar`}.</b> <a data-nav="/entrada?filtro=para_confirmar" style="text-decoration:underline; cursor:pointer;">Revisar</a></div></div>`;
}

// ---------- Liquidaciones sin pagar (solo administrador) ----------
function avisoSinPagar(d, listaDeudas, hoy) {
  if (d.errorLiquidaciones) return `<div class="note-banner">${icon('alert')}<div>No se pudieron leer las liquidaciones. Revisá la conexión y volvé a entrar.</div></div>`;
  const lista = d.liquidaciones ? avisosSinPagar(d.liquidaciones) : [];
  if (!lista.length) return '';
  const filas = lista.map(({ liquidacion: l, parcial, falta }) => {
    const quien = nombreCompleto(d.personas.find((p) => p.id === l.ownerId));
    const debe = Object.entries(falta).filter(([, v]) => v > 0).map(([m, v]) => exacto(v, m)).join(' · ');
    const res = resumenLiquidacion(l, d, { hoy, listaDeudas });
    const botonResumen = res.estado === 'listo'
      ? ` <button class="btn btn-sm" data-accion="resumen-liquidacion" data-id="${esc(l.id)}">Ver resumen</button>`
      : '';
    return `<div class="aviso-liq-fila" data-liquidacion="${esc(l.id)}">
      <div class="aviso-liq-linea">
        <span>Liquidación emitida a <b>${linkPropietario(d, l.ownerId, quien)}</b> el ${l.fecha.slice(8, 10)}/${l.fecha.slice(5, 7)}${parcial ? `: falta pagarle ${debe}` : ''}. ¿Se le pagó?</span>
        <button class="btn btn-sm btn-primary" data-accion="pagar-liquidacion" data-id="${esc(l.id)}" aria-label="Sí, registrar pago de la ${numeroTexto(l.numero)}">Sí, registrar pago</button>
        <button class="btn btn-sm" data-accion="todavia-no">Todavía no</button>
      </div>
      <div class="aviso-liq-resumen"><span>${esc(res.textoCorto)}</span>${botonResumen}</div>
    </div>`;
  });
  return `<div class="note-banner" id="avisoSinPagar">${icon('alert')}<div class="aviso-liq-lista">${filas.join('')}</div></div>`;
}

const rapidos = (lista) => `<section class="ini-card"><h2>Accesos rápidos</h2><div class="ini-rapidos">${lista.map(([etq, nav]) => `<button class="ini-rapido" data-nav="${nav}">${etq}</button>`).join('')}</div></section>`;

export function vistaInicio(perfil, d) {
  const admin = esAdmin(perfil);
  const periodo = periodoActual();
  const hoy = hoyIso();
  const cabecera = `<div class="ini-head">${CASA}<div><h1 class="page-title">Hola, ${esc(perfil.nombre)}</h1><div class="page-sub">${admin ? 'Administrador' : 'Empleado'} · ${periodoLabel(periodo)}</div></div></div>`;
  if (d.errorPagos) return `${cabecera}${esperaPagos(d)}`;
  if (!d.listo || !d.pagosListos || (!d.cargosListos && !d.errorCargos)) return `${cabecera}<div class="empty-state">Cargando datos…</div>`;

  const cobros = cobrosDelMes(d.contratos, d.pagos, periodo, hoy, d.cargos);
  const listaDeudas = deudas(d.contratos, d.pagos, hoy, d.cargos);
  const porVencer = contratosPorVencer(d.contratos, hoy);
  const yaVencidos = porVencer.filter((c) => contratoVencido(c, hoy)).length;
  const sinCopia = diasSinCopia(ultimaCopia(), hoy);
  const pagados = cobros.filter((p) => p.estado === 'Pagado').length;
  const aumentos = contratosActivos(d.contratos).filter((c) => pendienteActualizacion(c, hoy)).length;
  const abiertos = d.arreglosAbiertos ? resumenAbiertos(d.arreglosAbiertos, hoy) : null;

  const t1 = tarjeta(`${pagados} / ${cobros.length}`, 'Alquileres cobrados este mes', `${cantidadPorCobrar(cobros)} por cobrar`, '/cobranzas', 'accent');
  const t2 = tarjeta(listaDeudas.length, 'Inquilinos con deuda', 'Alquileres vencidos sin pagar', '/deudores', listaDeudas.length ? 'danger-600' : 'accent');
  const t4 = tarjeta(aumentos, 'Aumentos pendientes', '', '/aumentos', aumentos ? 'warn-600' : 'accent');
  let t3;
  if (admin) {
    const falta = resumenCobros(cobros, hoy).falta.split(' + ');
    t3 = tarjeta(falta[0], 'Falta cobrar este mes', falta[1] ? '+ ' + falta[1] : '', '/cobranzas', 'ink-900');
  } else {
    t3 = tarjeta(abiertos ? abiertos.pendientes + abiertos.enCurso : '…', 'Arreglos abiertos', abiertos && abiertos.urgentes ? `${abiertos.urgentes} urgente${abiertos.urgentes === 1 ? '' : 's'}` : '', '/arreglos', abiertos && abiertos.urgentes ? 'danger-600' : 'ink-900');
  }

  const avisos = `${d.errorCargos ? avisoSinCargos() : ''}
    ${admin ? avisoEntradas(d) : ''}
    ${admin ? avisoSinPagar(d, listaDeudas, hoy) : ''}
    ${porVencer.length ? `<div class="note-banner ${yaVencidos ? '' : 'info'}">${icon('alert')}<div>${yaVencidos ? `<b>${yaVencidos} contrato(s) vencido(s)</b> sin renovar ni finalizar` : ''}${yaVencidos && porVencer.length > yaVencidos ? ' y ' : ''}${porVencer.length > yaVencidos ? `<b>${porVencer.length - yaVencidos}</b> que vence(n) en los próximos 60 días` : ''}. <a data-nav="/contratos?filtro=porvencer" style="text-decoration:underline; cursor:pointer;">Ver la lista</a></div></div>` : ''}
    ${admin && d.contratos.length && (sinCopia === null || sinCopia >= 7) ? `<div class="note-banner info">${icon('alert')}<div>${sinCopia === null ? 'Todavía no hiciste ninguna copia de seguridad en esta computadora.' : `Hace ${sinCopia} días que no hacés una copia de seguridad.`} <a data-nav="/configuracion" style="text-decoration:underline; cursor:pointer;">Hacerla ahora</a> (un minuto).</div></div>` : ''}
    ${d.contratos.length ? '' : `<div class="note-banner info">${icon('alert')}<div>Todavía no hay contratos cargados. ${admin ? 'Podés importarlos desde <b>Importar datos</b> o cargarlos a mano en <b>Contratos</b>.' : 'Pedile al administrador que importe los datos.'}</div></div>`}
    ${admin && d.cajaLista && !d.errorCaja && !d.caja?.fechaArranque ? `<div class="note-banner" id="avisoCaja">${icon('alert')}<div><b>Caja sin configurar:</b> falta la fecha de arranque. Hasta cargarla no se anotan movimientos. <a data-nav="/configuracion" style="text-decoration:underline; cursor:pointer;">Cargarla en Configuración</a></div></div>` : ''}`;

  let cuerpo;
  if (admin) {
    const atencion = atencionInmediata({ deudas: listaDeudas, arreglos: d.arreglosAbiertos || [], contratos: d.contratos, personas: d.personas, propiedades: d.propiedades, hoy, conMontos: true });
    cuerpo = `<div class="ini-grid">
        <section class="ini-card ini-card-peligro" id="inicioAtencion"><h2 style="color:var(--danger-600);">Atención inmediata</h2>
          ${atencion.length ? atencion.map(fila).join('') : vacioTarjeta('Nada urgente por ahora')}
          <button class="ini-link" style="color:var(--danger-600);" data-nav="/deudores">Ver deudores →</button></section>
        ${tarjetaArreglos(d, hoy, false)}
        ${tarjetaCaja(d, perfil, hoy)}
      </div>
      <div class="ini-fila-doble">${tarjetaGrafico(d, hoy)}${rapidos([['Cobranzas', '/cobranzas'], ['Gastos', '/gastos'], ['Arreglos', '/arreglos'], ['Contratos', '/contratos']])}</div>`;
  } else {
    const sinPlata = deudoresSinMontos({ deudas: listaDeudas, personas: d.personas, propiedades: d.propiedades, hoy });
    const terminar = contratosPorTerminar({ contratos: d.contratos, propiedades: d.propiedades, hoy });
    cuerpo = `<div class="ini-grid">
        ${tarjetaArreglos(d, hoy, true)}
        <section class="ini-card ini-card-peligro" id="inicioDeudores"><h2 style="color:var(--danger-600);">Inquilinos con deuda</h2>
          ${sinPlata.length ? sinPlata.map(fila).join('') : vacioTarjeta('Nadie tiene alquileres vencidos')}
          <button class="ini-link" style="color:var(--danger-600);" data-nav="/deudores">Ver deudores →</button></section>
        <section class="ini-card" id="inicioPorTerminar"><h2>Contratos por terminar</h2>
          ${terminar.length ? terminar.map((c) => `<button class="ini-arreglo" data-nav="${esc(c.nav)}"><span class="ini-fila-t"><b>N° ${esc(c.numero)} · ${esc(c.direccion)}</b><span>${c.chip === 'Vencido' ? 'Venció' : 'Termina'} el ${esc(c.fin)} · renovar o finalizar</span></span><span class="ini-chip ini-chip-${c.tono}">${esc(c.chip)}</span></button>`).join('') : vacioTarjeta('Ningún contrato termina en los próximos 60 días')}
          <button class="ini-link" data-nav="/contratos?filtro=porvencer">Ver contratos →</button></section>
      </div>
      ${rapidos([['Cobranzas', '/cobranzas'], ['Gastos', '/gastos'], ['Arreglos', '/arreglos'], ['Propietarios', '/propietarios']])}`;
  }
  return `${cabecera}
    <div class="stat-grid ini-tiles">${t1}${t2}${t3}${t4}</div>
    <div class="ini-avisos">${avisos}</div>
    ${admin ? avisoPedidos(d, perfil, 'inicioPedidos') : ''}
    ${avisoServicios(d, 'inicioServicios')}
    ${cuerpo}`;
}

// El selector de caja: se recuerda en esta computadora y se vuelve a dibujar la pantalla.
export function montarInicio(redibujar) {
  const sel = document.getElementById('inicioCajaSel');
  if (sel) sel.onchange = () => { guardarSeleccion(sel.value); redibujar(); };
}
