// El cierre del día: el resumen impreso y, después, la hoja de cada carpeta que cambió. Qué dice cada una, en
// domain/resumen-dia.js y domain/hoja-carpeta.js. Se lee todo antes de mostrar el botón: window.print() va en el mismo clic.
import { importesDe, textoSobre } from '../../domain/tickets-lista.js';
import { nombreCompleto } from '../../domain/consultas.js';
import { esc, exacto, isoATexto } from '../../domain/formato.js';
import { carpetasPendientes, datosHoja, faltaLaFinal, hastaDe, pisoDeLectura, textoDelTicket } from '../../domain/hoja-carpeta.js';
import { diaArgentina, fechaHoraArgentina } from '../../domain/hoy.js';
import { esFinalizado } from '../../domain/boletas-finalizados.js';
import { esAdmin } from '../../domain/permisos.js';
import { cuentasEnEfectivo, efectivo, porCarpeta, totalesDelDia } from '../../domain/resumen-dia.js';
import { unirDeshechos } from '../../domain/tickets.js';
import { boletasDelServidor, datos } from '../../services/datos.js';
import { arreglosAbiertosDelServidor, guardarImpresas, leerMarcas, movimientosDeCuentas, pagosDelContrato, todosLosTickets } from '../../services/hojas.js';
import { relacionados } from '../../services/tickets.js';
import { abrirModal, aviso, cerrarModal, docHead, hoyIso, imprimir, intentar } from '../base.js';
import { fecha, inputFecha } from '../campos.js';
import { icon } from '../icons.js';
import { paginar } from '../paginar.js';
import { CARGANDO } from '../piezas.js';

const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const marca = (texto) => `<span class="hc-marca">${texto}</span>`;
const deHoja = (n, total) => (total > 1 ? ` · Hoja ${n} de ${total}` : '');
const num = (texto) => `<td class="num">${texto}</td>`;

// ---------- el resumen del día ----------
function filaDelDia(t, deshechos, conSobre) {
  const porque = deshechos.get(t.id);
  const texto = [conSobre && textoSobre(t), textoDelTicket(t)].filter(Boolean).join(' · ');
  return `<tr><td>${(fechaHoraArgentina(t.en) || '').split(' ')[1] || ''}</td><td>${esc(t.nombre)}</td>
    <td><b class="${porque ? 'hc-deshecho' : ''}">${esc(t.hizo)}</b>${porque ? ` ${marca('DESHECHO')}` : ''}${texto ? `<br>${esc(texto)}` : ''}${porque ? `<br>Lo deshizo ${esc(porque.nombre)} el ${fechaHoraArgentina(porque.en) || 'recién'}` : ''} <small>${esc(t.id)}</small></td>
    <td class="num ${porque ? 'hc-deshecho' : ''}">${importesDe(t) || '—'}</td></tr>`;
}

function efectivoHtml(filas, ahora) {
  if (!filas.length) return '';
  return `<h3>Efectivo que tiene que haber</h3><table><thead><tr><th>Caja</th><th class="num">Tiene que haber</th><th class="num">Contado</th><th class="num">Diferencia</th></tr></thead><tbody>
    ${filas.map((f) => `${f.cuentas.length > 1 ? f.cuentas.map((c) => `<tr><td>${esc(c.nombre)}</td>${num(exacto(c.saldo, f.moneda))}<td></td><td></td></tr>`).join('') : ''}
    <tr class="doc-total"><td>${esc(f.cuentas.map((c) => c.nombre).join(' + '))}</td>${num(exacto(f.total, f.moneda))}<td class="num">__________</td><td class="num">__________</td></tr>`).join('')}
  </tbody></table><div>Es el saldo de la app al imprimir (${ahora}), no el del día elegido.</div>`;
}

function hojasDelResumen({ dia, tickets, otros, caja, perfil }) {
  const admin = esAdmin(perfil);
  const ahora = fechaHoraArgentina(new Date());
  const { deshechos } = unirDeshechos([...tickets, ...otros]);
  const totales = totalesDelDia(tickets);
  const sinDetalle = tickets.filter((t) => t.minimo && t.movioPlata).length;
  const cabeza = (n, total) => docHead('Resumen del día', `<b>${isoATexto(dia)}</b>${deHoja(n, total)}<br>Impreso el ${ahora} por ${esc(perfil.nombre)}`)
    + (admin ? '' : '<div class="doc-warn">No incluye movimientos del administrador</div>');
  return paginar(cabeza, [
    totales.length ? { titulo: 'Entró y salió, por cuenta', columnas: '<th>Cuenta</th><th class="num">Entró</th><th class="num">Salió</th><th class="num">Diferencia</th>',
      filas: totales.map((f) => `<tr><td>${esc(f.cuenta)}${f.moneda === 'USD' ? ' (dólares)' : ''}</td>${[f.entro, f.salio, f.diferencia].map((x) => num(exacto(x, f.moneda))).join('')}</tr>`) }
      : { html: '<h3>Entró y salió, por cuenta</h3><div>Ese día no se cargó ningún movimiento de plata.</div>' },
    { html: `<div>Según lo cargado ese día. Lo que se deshizo ese mismo día está restado; lo deshecho después se resta el día en que se deshizo.${sinDetalle ? ` <b>${cuantos(sinDetalle, 'ticket movió', 'tickets movieron')} plata y no tiene el importe: revisar.</b>` : ''}</div>` },
    ...(admin ? [{ html: efectivoHtml(caja, ahora) }] : []),
    ...(tickets.length ? porCarpeta(tickets, datos().contratos).map((g) => ({
      titulo: esc(g.titulo), columnas: '<th class="c-hora">Hora</th><th class="c-quien">Persona</th><th>Qué se hizo</th><th class="c-plata num">Importe</th>',
      filas: g.tickets.map((t) => filaDelDia(t, deshechos, ['varias', 'ninguna'].includes(g.clave))),
    })) : [{ html: '<h3>Qué se hizo</h3><div>Ese día no hay tickets.</div>' }]),
    { html: '<div class="doc-sign"><div>Revisado por</div><div>Firma</div></div>' },
  ].filter((b) => b.titulo || b.html));
}

// ---------- la hoja de una carpeta ----------
const MESES = '<th>Mes</th><th class="num">Alquiler + servicios</th><th class="num">Recibido</th><th>Fecha</th><th class="num">Falta</th>';
const HECHOS = '<th class="c-cuando">Fecha</th><th class="c-quien">Persona</th><th>Qué pasó</th><th class="c-plata num">Importe</th>';

function hojasDeCarpeta(carpeta, final) {
  const d = datos();
  const hoy = hoyIso();
  const anio = Number(hoy.slice(0, 4)) - (final ? 1 : 0);
  const { contrato, tickets, marca: ultima } = carpeta;
  const x = datosHoja(contrato, { ...d, pagos: final ? carpeta.pagosDeAntes : d.pagos, arreglosAbiertos: carpeta.arreglos, boletas: carpeta.boletas, tickets, deshechos: unirDeshechos(tickets).deshechos, marca: ultima, anio, hoy });
  const deEsteAnio = ultima && (final || diaArgentina(ultima.en).startsWith(String(anio)));
  const cabeza = (n, total) => docHead(final ? `Hoja final de ${anio}` : `Hoja de la carpeta ${anio}`, `Impresa el ${fechaHoraArgentina(new Date())}<br>${deEsteAnio ? `Reemplaza a la del ${fechaHoraArgentina(ultima.en)}` : `Primera hoja de ${anio}`}`)
    + `<div class="hc-carpeta">N° ${esc(x.numero)}${total > 1 ? ` <small>${n} de ${total}</small>` : ''}</div><div><b>${esc(x.direccion)}</b></div>`;
  return paginar(cabeza, [
    { html: `<h3>Cómo está hoy</h3><div class="hc-hoy">${x.hoy.map(([k, v]) => `<b>${k}</b><span>${esc(v)}</span>`).join('')}</div>` },
    x.meses.length ? { titulo: `Meses de ${anio}`, columnas: MESES, filas: x.meses.map((m) => `<tr><td>${esc(m.mes)}</td>${num(m.total)}${num(m.recibido)}<td>${esc(m.fecha)}</td>${num(m.falta)}</tr>`) }
      : { html: `<h3>Meses de ${anio}</h3><div>No hay meses para mostrar.</div>` },
    x.hechos.length ? { titulo: `Qué pasó en ${anio}`, columnas: HECHOS, filas: x.hechos.map(({ ticket: t, cuando, nuevo, deshecho }) => { const texto = textoDelTicket(t); return `<tr><td>${cuando}</td><td>${esc(t.nombre)}</td>
        <td>${nuevo ? `${marca('NUEVO')} ` : ''}<b class="${deshecho ? 'hc-deshecho' : ''}">${esc(t.hizo)}</b>${texto ? `<br>${esc(texto)}` : ''}${deshecho ? `<br>${marca('DESHECHO')} ${esc(deshecho)}` : ''} <small>${esc(t.id)}</small></td>
        <td class="num ${deshecho ? 'hc-deshecho' : ''}">${importesDe(t) || '—'}</td></tr>`; }) }
      : { html: `<h3>Qué pasó en ${anio}</h3><div>Todavía no hay nada anotado.</div>` },
    { html: '<div class="doc-foot">Lo anterior al registro de tickets no figura en “Qué pasó”. No detalla los movimientos reservados del administrador.</div>' },
  ]);
}

// ---------- leer antes de imprimir ----------
const faltaLeer = (d) => (d.errorPagos || d.errorCargos || d.errorFirmas ? 'No se pudieron leer los cobros. Revisá la conexión y volvé a entrar.'
  : !d.listo || !d.pagosListos || !d.cargosListos || !d.firmasListas ? 'Todavía se están leyendo los cobros. Probá de nuevo en unos segundos.' : '');

// Todo lo de una carpeta: sus tickets del año (y del anterior, si falta la hoja final).
async function prepararCarpeta(contrato, ultima, nuevos, arreglos) {
  const anio = Number(hoyIso().slice(0, 4));
  const conAnterior = !nuevos || faltaLaFinal(ultima, nuevos, hoyIso());
  const tickets = await todosLosTickets({ contrato: contrato.id, desde: `${conAnterior ? anio - 1 : anio}-01-01` });
  const final = faltaLaFinal(ultima, tickets, hoyIso());
  const [pagosDeAntes, boletas] = await Promise.all([final ? pagosDelContrato(contrato.id) : [], esFinalizado(contrato) ? boletasDelServidor(contrato.id) : []]);
  return { contrato, marca: ultima, tickets, arreglos, final, pagosDeAntes, boletas, hasta: hastaDe(tickets, nuevos, ultima) };
}

// Una ventana que lee y después muestra; si se la cerró o reemplazó mientras tanto, no hace nada.
async function ventana(id, titulo, leer, mostrar) {
  const box = abrirModal(`<div id="${id}"><div class="section-title mb-10">${titulo}</div><div class="cuerpo">${CARGANDO}</div><div class="mt-16 fila envuelve al-final" data-pie><button class="btn" data-cerrar>Cerrar</button></div></div>`);
  const raiz = box.querySelector(`#${id}`);
  const sigue = () => raiz.isConnected && document.getElementById('modalOverlay').classList.contains('show');
  try {
    const leido = await leer();
    if (sigue()) mostrar(raiz, leido);
  } catch (e) {
    console.error(e);
    if (!sigue()) return;
    raiz.querySelector('.cuerpo').innerHTML = `No se pudo leer lo que hay que imprimir. ${e?.code === 'failed-precondition' ? 'La base todavía se está preparando: probá en unos minutos.' : 'Revisá la conexión.'} <button class="btn btn-sm" data-reintentar>Reintentar</button>`;
    raiz.querySelector('[data-reintentar]').onclick = () => ventana(id, titulo, leer, mostrar);
  }
}
const pie = (raiz, html) => { raiz.querySelector('[data-pie]').innerHTML = html; };

// ---------- paso 1: el resumen ----------
function resumenModal(perfil) {
  const box = abrirModal(`<div id="cierreDia"><div class="section-title mb-10">Imprimir resumen del día</div>
    <div class="field mb-12"><label for="ciDia">Día</label>${inputFecha('ciDia', hoyIso())}</div>
    <div id="ciEstado">${CARGANDO}</div>
    <div class="mt-16 fila envuelve al-final"><button class="btn" data-cerrar>Cancelar</button><button class="btn btn-primary" id="ciImprimir" disabled>${icon('printer')}Imprimir resumen</button></div></div>`);
  const boton = box.querySelector('#ciImprimir');
  const estado = box.querySelector('#ciEstado');
  let pedido = null;
  const leer = async () => {
    const dia = fecha('ciDia');
    boton.disabled = true;
    pedido = dia;
    if (!dia || dia > hoyIso()) { estado.textContent = 'Escribí un día, hasta hoy (dd/mm/aaaa).'; return; }
    estado.innerHTML = CARGANDO;
    try {
      const admin = esAdmin(perfil);
      const tickets = await todosLosTickets({ desde: dia, hasta: dia });
      // sin las cuentas, el resumen saldría sin el efectivo y sin decirlo
      if (admin && (!datos().cuentasListas || datos().errorCuentas)) throw new Error('No se leyeron las cuentas');
      const cuentas = admin ? cuentasEnEfectivo(datos().cuentas) : [];
      const [otros, movimientos] = await Promise.all([relacionados(tickets), movimientosDeCuentas(cuentas.map((c) => c.id))]);
      if (pedido !== dia || !boton.isConnected) return;
      const carpetas = new Set(tickets.flatMap((t) => t.contratos)).size;
      estado.innerHTML = `<div id="ciCuantos">${tickets.length ? `${cuantos(tickets.length, 'ticket', 'tickets')} en ${cuantos(carpetas, 'carpeta', 'carpetas')}.` : 'Ese día no hay tickets. El resumen sale igual, y lo dice.'}</div>`;
      boton.disabled = false;
      boton.onclick = () => { imprimir(hojasDelResumen({ dia, tickets, otros, caja: efectivo(cuentas, movimientos), perfil })); preguntarHojas(perfil); };
    } catch (e) {
      console.error(e);
      if (pedido !== dia || !boton.isConnected) return;
      estado.innerHTML = 'No se pudo leer lo que hay que imprimir. Revisá la conexión. <button class="btn btn-sm" id="ciReintentar">Reintentar</button>';
      estado.querySelector('#ciReintentar').onclick = leer;
    }
  };
  box.querySelector('#ciDia').onchange = leer;
  leer();
}

// ---------- paso 2: las hojas ----------
async function leerPendientes(perfil) {
  const { marcas, piso } = await leerMarcas(perfil);
  const tickets = await todosLosTickets(piso ? { desde: diaArgentina(piso) } : {});
  return { marcas, tickets };
}
const queCarpeta = (c) => {
  const d = datos();
  const inquilino = d.personas.find((p) => p.id === c.tenantId);
  return [`N° ${c.numero || '—'}`, d.propiedades.find((p) => p.id === c.propertyId)?.direccion, inquilino && nombreCompleto(inquilino)].filter(Boolean).join(' · ');
};

function preguntarHojas(perfil) {
  ventana('cierreHojas', '¿Imprimir hoja por carpeta?', () => leerPendientes(perfil), (raiz, { marcas, tickets }) => {
    const cuerpo = raiz.querySelector('.cuerpo');
    // primero, que esté todo leído: sin los contratos parecería que ninguna carpeta cambió
    const falta = faltaLeer(datos());
    if (falta) { cuerpo.textContent = falta; return; }
    const pendientes = carpetasPendientes(tickets, marcas, datos().contratos);
    if (!pendientes.length) { cuerpo.innerHTML = '<div id="ciSinCambios">Ninguna carpeta cambió desde su última hoja.</div>'; return; }
    cuerpo.innerHTML = `<div class="mb-10" id="ciCarpetas">${cuantos(pendientes.length, 'carpeta tuvo cambios', 'carpetas tuvieron cambios')} desde su última hoja. La hoja nueva reemplaza a la que está en la carpeta.</div>
      <div class="con-tope hc-lista">${pendientes.map(({ contrato: c, tickets: t }) => `<label><input type="checkbox" value="${esc(c.id)}" checked><span>${esc(queCarpeta(c))} <span class="cell-sub">${cuantos(t.length, 'cambio', 'cambios')}</span></span></label>`).join('')}</div><div id="ciFinal"></div>`;
    pie(raiz, `<button class="btn" data-cerrar>No</button><button class="btn btn-primary" id="ciHojas" disabled>Preparando…</button>`);
    const boton = raiz.querySelector('#ciHojas');
    const elegidas = () => new Set([...raiz.querySelectorAll('.hc-lista input:checked')].map((x) => x.value));
    const preparar = async () => {
      try {
        const arreglos = await arreglosAbiertosDelServidor();
        const listas = await Promise.all(pendientes.map((p) => prepararCarpeta(p.contrato, marcas.get(p.contrato.id), p.tickets, arreglos)));
        if (!raiz.isConnected) return;
        const conFinal = listas.filter((x) => x.final).length;
        raiz.querySelector('#ciFinal').innerHTML = finalHtml(conFinal);
        const contar = () => { const n = elegidas().size; boton.disabled = !n; boton.innerHTML = `${icon('printer')}Sí, imprimir ${n === 1 ? 'la hoja' : `las ${n} hojas`}`; };
        raiz.querySelector('.hc-lista').onchange = contar;
        contar();
        boton.onclick = () => {
          const ids = elegidas();
          imprimirCarpetas(perfil, listas.filter((x) => ids.has(x.contrato.id)), raiz.querySelector('#ciConFinal')?.checked, pisoDeLectura(tickets, pendientes.filter((p) => !ids.has(p.contrato.id))));
        };
      } catch (e) {
        console.error(e);
        if (!raiz.isConnected) return;
        boton.textContent = 'Reintentar';
        boton.disabled = false;
        boton.onclick = () => { boton.disabled = true; boton.textContent = 'Preparando…'; preparar(); };
        aviso('No se pudo leer lo de las carpetas. Revisá la conexión.');
      }
    };
    preparar();
  });
}
const finalHtml = (n) => (n ? `<label class="fila mt-12"><input type="checkbox" id="ciConFinal" checked><span>Imprimir también la hoja final de ${Number(hoyIso().slice(0, 4)) - 1} (${cuantos(n, 'carpeta', 'carpetas')})</span></label>` : '');

function imprimirCarpetas(perfil, carpetas, conFinal, piso) {
  const hojas = [];
  for (const x of carpetas) {
    try {
      hojas.push(...(conFinal && x.final ? hojasDeCarpeta(x, true) : []), ...hojasDeCarpeta(x, false));
    } catch (e) {
      // un dato roto de una no puede dejar a las demás sin imprimir y sin saber por qué
      console.error('No se pudo armar la hoja de ' + x.contrato.id, e);
      aviso(`No se pudo armar la hoja de la carpeta N° ${x.contrato.numero || '—'}: revisá sus datos.${carpetas.length > 1 ? ' Sacala de la lista para imprimir las demás.' : ''}`);
      return;
    }
  }
  imprimir(hojas);
  // la app no sabe si salió bien: sin el "Sí" quedan para la próxima
  const box = abrirModal(`<div id="cierreSalieron"><div class="section-title mb-10">¿Salieron bien las hojas?</div>
    <div class="mb-10">${carpetas.length === 1 ? `Carpeta ${esc(queCarpeta(carpetas[0].contrato))}.` : `${carpetas.length} carpetas.`} Con “No” quedan para imprimir de nuevo.</div>
    <div class="mt-16 fila envuelve al-final"><button class="btn" id="ciOtraVez">${icon('printer')}Imprimir otra vez</button><button class="btn" id="ciNo">No</button><button class="btn btn-primary" id="ciSi">Sí</button></div></div>`);
  box.querySelector('#ciOtraVez').onclick = () => imprimirCarpetas(perfil, carpetas, conFinal, piso);
  box.querySelector('#ciNo').onclick = () => { cerrarModal(); aviso('Quedan pendientes para la próxima impresión'); };
  const si = box.querySelector('#ciSi');
  si.onclick = async () => {
    si.disabled = true;
    if (await intentar(() => guardarImpresas(carpetas.map((x) => ({ id: x.contrato.id, hasta: x.hasta })), piso, perfil), 'Listo: las hojas quedaron al día')) cerrarModal();
    else si.disabled = false;
  };
}

// ---------- una sola, desde la ficha ----------
function unaHoja(perfil, contrato) {
  ventana('cierreUna', `Hoja de la carpeta N° ${esc(contrato.numero || '—')}`, async () => {
    const [{ marcas }, arreglos] = await Promise.all([leerMarcas(perfil), arreglosAbiertosDelServidor()]);
    return prepararCarpeta(contrato, marcas.get(contrato.id), null, arreglos);
  }, (raiz, carpeta) => {
    const falta = faltaLeer(datos());
    const cuerpo = raiz.querySelector('.cuerpo');
    if (falta) { cuerpo.textContent = falta; return; }
    cuerpo.innerHTML = `<div>${carpeta.marca ? `Reemplaza a la impresa el ${fechaHoraArgentina(carpeta.marca.en)}.` : 'Es la primera hoja de esta carpeta.'}</div>${finalHtml(carpeta.final ? 1 : 0)}`;
    pie(raiz, `<button class="btn" data-cerrar>Cerrar</button><button class="btn btn-primary" id="ciHojas">${icon('printer')}Imprimir hoja</button>`);
    raiz.querySelector('#ciHojas').onclick = () => imprimirCarpetas(perfil, [carpeta], raiz.querySelector('#ciConFinal')?.checked, null);
  });
}

export const acciones = {
  'cierre-del-dia': ({ perfil }) => resumenModal(perfil),
  'imprimir-hoja': ({ d, perfil, ds }) => { const c = d.contratos.find((x) => x.id === ds.id); if (c) unaHoja(perfil, c); },
};
