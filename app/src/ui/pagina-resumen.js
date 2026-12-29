// Página /resumen: solo dibuja lo que arma domain/pagina-resumen.js. No escribe nada en la base.
// El último resumen queda en este teléfono, con su hora, para poder mostrarlo sin internet.
import { armarResumen } from '../domain/pagina-resumen.js';
import { esc, money } from '../domain/formato.js';
import { fechaHoraArgentina, hoyArgentina } from '../domain/hoy.js';
import { textoMillones } from '../domain/inicio.js';
import { esPruebas } from '../firebase-config.js';
import { escucharLector, leerTodo, tieneAlta } from '../services/pagina-resumen.js';
import { salir } from '../services/sesion.js';
import { pantallaIngreso } from './pantallas-sesion.js';

const CLAVE = 'caruso.resumen';
// Cada lectura completa gasta del cupo diario que comparte con la oficina: lo leído hace menos que esto se muestra, con su hora.
const VALE = 30 * 60 * 1000;
const root = document.getElementById('resumen');
let uid = null;
let ultimo = null; // { uid, cuando, r }
let leyendo = false;
const reciente = () => !!ultimo && ultimo.r.hoy === hoyArgentina() && Date.now() - ultimo.cuando < VALE;

const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(ultimo)); } catch (e) { console.error('No se pudo guardar para ver sin internet', e); } };
const olvidar = () => { ultimo = null; try { localStorage.removeItem(CLAVE); } catch (e) { console.error('No se pudo borrar lo guardado', e); } };
const recordar = () => { try { const g = JSON.parse(localStorage.getItem(CLAVE)); if (g && g.uid !== uid) { olvidar(); return null; } return g; } catch (e) { console.error('No se pudo leer lo guardado', e); return null; } };

// ---------- piezas ----------
const fechaLarga = (iso) => { const t = new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-AR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ''); return t[0].toUpperCase() + t.slice(1); };
const hora = (cuando) => fechaHoraArgentina(cuando).split(' ')[1];
const cuandoFue = ({ r, cuando }) => (r.hoy === hoyArgentina() ? `a las ${hora(cuando)}` : `el ${fechaLarga(r.hoy).toLowerCase()} a las ${hora(cuando)}`);
const enDolares = (n) => (n ? `<p class="chica">Y en dólares: <b>${money(n, 'USD')}</b></p>` : '');
const FLECHA = '<svg class="flecha" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

const filaDeLista = (f) => `<li><div><b>${esc(f.titulo)}</b>${f.monto ? `<b class="monto">${f.monto}</b>` : ''}</div><p class="chica">${esc(f.detalle)}</p></li>`;
// Una fila que se despliega ahí mismo; si no hay nada, lo dice en verde y no se toca.
function fila(id, tono, [uno, varios], detalle, nada, l) {
  if (!l.total) return `<div class="fila nada" id="${id}"><span class="numero" aria-hidden="true">✓</span><span><b>${nada}</b>${detalle ? `<span class="chica">${detalle}</span>` : ''}</span></div>`;
  return `<details id="${id}"><summary class="fila"><span class="numero ${tono}">${l.total}</span><span><b>${l.total === 1 ? uno : varios}</b><span class="chica">${detalle}</span></span>${FLECHA}</summary>
    <ul>${l.filas.map(filaDeLista).join('')}${l.mas ? `<li class="chica">${l.mas}</li>` : ''}</ul></details>`;
}

function tarjetaMes({ nombre, frase, pagados, total, porcentaje, falta }) {
  if (!total) return `<section class="mes"><h1>${nombre} ${frase}</h1><p>Este mes no hay alquileres para cobrar</p></section>`;
  const todo = falta.length === 1 && falta[0] === money(0);
  return `<section class="mes"><h1>${nombre} ${frase}</h1><p class="grande" id="cobrados">${pagados} de ${total}</p><p>alquileres cobrados</p>
    <div class="barra" aria-hidden="true"><i style="width:${porcentaje}%"></i></div>
    <p id="falta">${todo ? 'No falta cobrar nada' : `Falta cobrar ${falta.map((x) => `<b>${x}</b>`).join(' y ')}`}</p></section>`;
}

function tarjetaHonorarios({ mes, anterior }) {
  return `<section><h2>Honorarios de este mes</h2>
    ${mes ? `<p class="grande verde" id="honorarios">${money(mes.ARS)}</p>${enDolares(mes.USD)}` : '<p id="honorarios">Hoy no se pueden mostrar: faltan datos.</p>'}
    ${anterior ? `<p class="chica" id="honorariosAntes">En todo ${anterior.nombre}: ${money(anterior.ARS)}${anterior.USD ? ` y ${money(anterior.USD, 'USD')}` : ''}</p>` : ''}</section>`;
}

function tarjetaMeses({ meses, hayDolares }) {
  const max = Math.max(...meses.map((m) => m.pesos), 1);
  const enMillones = meses.every((m) => m.pesos >= 1e6);
  return `<section id="porMes"><h2>Alquileres cobrados por mes</h2>
    ${meses.map((m) => `<div class="fila-mes${m.actual ? ' actual' : ''}"><span>${m.nombre}</span><div aria-hidden="true"><i style="width:${(m.pesos / max) * 100}%"></i></div><b>$ ${textoMillones(m.pesos)}</b></div>`).join('')}
    <p class="chica">${enMillones ? 'En millones de pesos' : 'En pesos (M son millones)'}, hasta hoy.${hayDolares ? ' Lo cobrado en dólares no está acá.' : ''}</p></section>`;
}

const entraronYSeFueron = ({ entraron, seFueron }) => (!entraron && !seFueron ? 'Este mes no entró ni se fue nadie'
  : `Este mes ${!entraron ? 'no entró nadie' : entraron === 1 ? 'entró 1' : `entraron ${entraron}`} y ${!seFueron ? 'no se fue nadie' : seFueron === 1 ? 'se fue 1' : `se fueron ${seFueron}`}`);

function pagina({ r, cuando }, aviso) {
  const p = r.propiedades;
  return `<header><img src="/logo-caruso.png" alt="Caruso Propiedades"><div><b>${fechaLarga(hoyArgentina())}</b><p class="chica" id="actualizado">Actualizado ${cuandoFue({ r, cuando })}</p></div></header>
    ${esPruebas ? '<p class="aviso">Página de PRUEBAS: los datos son inventados.</p>' : ''}${aviso}
    ${tarjetaMes(r.mes)}${tarjetaHonorarios(r.honorarios)}
    <section class="al-tanto"><h2>Para estar al tanto</h2>
      ${fila('deben', 'naranja', ['inquilino debe', 'inquilinos deben'], r.deben.total ? r.deben.detalle : '', 'Ningún inquilino debe', r.deben)}
      ${fila('arreglos', 'rojo', ['arreglo urgente', 'arreglos urgentes'], r.arreglos.otros ? `${!r.arreglos.total ? `Hay ${r.arreglos.otros}` : r.arreglos.otros === 1 ? 'Hay otro' : `Otros ${r.arreglos.otros}`} sin urgencia` : r.arreglos.total ? 'No hay otros' : '', 'Ningún arreglo urgente', r.arreglos)}
      ${fila('contratos', 'azul', ['contrato por terminar', 'contratos por terminar'], r.contratos.detalle, 'Ningún contrato por terminar', r.contratos)}</section>
    <section id="propiedades"><h2>Propiedades</h2><div class="dos"><p><span class="grande verde">${p.alquiladas}</span>${p.alquiladas === 1 ? 'alquilada' : 'alquiladas'}</p><p><span class="grande">${p.desocupadas}</span>${p.desocupadas === 1 ? 'desocupada' : 'desocupadas'}</p></div>
      <p class="chica raya">${entraronYSeFueron(p)}</p></section>
    ${tarjetaMeses(r.porMes)}
    <button type="button" class="salir" data-salir>Cerrar sesión</button>`;
}

const mensaje = (titulo, texto, boton) => `<div class="mensaje"><img src="/logo-caruso.png" alt="Caruso Propiedades"><h1>${titulo}</h1><p>${texto}</p>${boton}</div>`;
const REINTENTAR = '<button type="button" class="reintentar" data-reintentar>Probar de nuevo</button>';
const SALIR = '<button type="button" class="salir" data-salir>Cerrar sesión</button>';

// `problema`: por qué no se pudo actualizar, o nada.
function pintar(problema) {
  if (!ultimo) {
    root.innerHTML = problema ? mensaje(problema, 'Todavía no hay datos guardados en este teléfono para mostrar.', REINTENTAR + SALIR) : mensaje('Buscando los datos…', 'Puede tardar unos segundos.', '');
    return;
  }
  const abiertas = [...root.querySelectorAll('details[open]')].map((x) => x.id);
  const aviso = problema ? `<div class="aviso" role="status" id="aviso"><b>${problema}.</b> Estos son los últimos datos, ${cuandoFue(ultimo).replace(/^a las/, 'de hoy a las').replace(/^el /, 'del ')}.${REINTENTAR}</div>` : '';
  root.innerHTML = pagina(ultimo, aviso);
  abiertas.forEach((id) => { const x = document.getElementById(id); if (x?.tagName === 'DETAILS') x.open = true; });
}

function sinAlta() {
  olvidar();
  root.innerHTML = mensaje('Todavía no tenés acceso', 'Avisale a quien te instaló esta página para que te lo habilite.', REINTENTAR + SALIR);
}

// con mala señal, a los 30 segundos se avisa en vez de seguir esperando
const conLimite = (lectura) => Promise.race([lectura, new Promise((_, no) => { setTimeout(() => no(Object.assign(new Error('Tardó demasiado'), { code: 'unavailable' })), 30000); })]);

async function actualizar() {
  if (leyendo || !uid) return;
  leyendo = true;
  const quien = uid;
  const hoy = hoyArgentina();
  try {
    if (!navigator.onLine) throw Object.assign(new Error('Sin conexión'), { code: 'unavailable' }); // sin esperar a que Firebase se dé cuenta
    const alta = await conLimite(tieneAlta(quien));
    const datos = alta && !reciente() ? await conLimite(leerTodo(hoy)) : null;
    if (uid !== quien) return; // cerró la sesión mientras se leía
    if (!alta) return sinAlta();
    if (datos) {
      ultimo = { uid: quien, cuando: Date.now(), r: armarResumen(datos, hoy) };
      guardar();
    }
    pintar();
  } catch (e) {
    console.error('No se pudo actualizar el resumen', e);
    if (uid !== quien) return;
    if (e.code === 'permission-denied') sinAlta();
    else pintar(!navigator.onLine ? 'No hay internet' : e.code === 'unavailable' ? 'No hay buena conexión' : 'No se pudieron traer los datos nuevos');
  } finally { leyendo = false; }
}

root.addEventListener('click', (e) => {
  if (e.target.closest('[data-reintentar]')) actualizar();
  if (e.target.closest('[data-salir]') && window.confirm('¿Cerrar la sesión? Para volver a entrar vas a necesitar el mail y la contraseña.')) salir();
});
window.addEventListener('online', actualizar);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !reciente()) actualizar(); });

escucharLector((user) => {
  uid = user?.uid || null;
  if (!uid) { olvidar(); pantallaIngreso(root); return; }
  ultimo = recordar();
  pintar();
  actualizar();
});
