// Pantalla "Entrada" en Administración: lista de entradas y asistente de 6 pasos para cargar un alquiler nuevo completo.
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import { esc, fdate, leerFecha, money, periodoLabel } from '../../domain/formato.js';
import { nombreCompleto } from '../../domain/consultas.js';
import { fechaHoraArgentina } from '../../domain/hoy.js';
import { mensajeAlGuardar } from '../../domain/errores.js';
import { esAdmin } from '../../domain/permisos.js';
import {
  armarLoteConfirmacion,
  calcularFinEntrada,
  cambiosEnExistentes,
  contarParaConfirmar,
  copiarDatosPersona,
  copiarDatosPropiedad,
  datosEfectivosPersona,
  datosEfectivosPropiedad,
  entradaVacia,
  ESTADOS_ENTRADA,
  mesesPrimerMesFirma,
  ordenarEntradas,
  personaEntradaVacia,
  recalcularAlFirmar,
  revisarEntrada,
  validarAntesDeConfirmar,
} from '../../domain/entrada.js';
import {
  confirmarEntradaLote,
  crearEntrada,
  descartarEntrada,
  devolverEntrada,
  enviarEntrada,
  generarIdsConfirmacion,
  guardarBorradorEntrada,
  leerContextoConfirmacion,
} from '../../services/entradas.js';
import { datos } from '../../services/datos.js';
import { abrirModal, aviso, cerrarModal, hoyIso, perfilEnUso } from '../base.js';
import { ponerFecha, prepararCampos } from '../campos.js';
import { botonVolver } from '../enlaces.js';
import { icon } from '../icons.js';
import { avisoDniHtml, badgeEstadoEntrada, mesesMostrados, tablaDiffHtml, totalFirmaHtml, vistaAsistenteHtml } from './entrada-pasos.js';
import { ofrecerCobroFirma } from './firma.js';
import { cambiarDireccion, navegar } from '../historial.js';
import { CARGANDO, buscadorLista, encabezado, noSeLeyo, vacia } from '../piezas.js';

let actual = null;
let persistirActivo = null;

export function olvidarEntrada() { actual = null; persistirActivo = null; cerrarCapaSalidaEntrada(); }
export const hayEntradaSinGuardar = () => Boolean(actual && actual.sucio);
export const rutaEntradaActual = () => (actual ? `#/entrada/${actual.id}?paso=${actual.paso}` : null);
export function debePreguntarSalidaEntrada(destinoHash) {
  if (!hayEntradaSinGuardar()) return false;
  const h = String(destinoHash || '');
  const prefijo = `#/entrada/${actual.id}`;
  return !(h === prefijo || h.startsWith(prefijo + '?'));
}

export function cerrarCapaSalidaEntrada() {
  const capa = document.getElementById('capaSalidaEntrada');
  if (!capa) return false;
  capa.remove();
  return true;
}

export function teclaEnCapaSalidaEntrada(e) {
  if (!document.getElementById('capaSalidaEntrada')) return false;
  if (e.key === 'Escape') { e.preventDefault(); cerrarCapaSalidaEntrada(); }
  return true;
}

export function confirmarSalidaEntrada(alSalir) {
  if (!hayEntradaSinGuardar()) { alSalir(); return; }
  if (document.getElementById('capaSalidaEntrada')) return;
  const esEnviada = actual.estadoBase === 'para_confirmar';
  const conConflicto = !!actual.conflicto;
  const capa = document.createElement('div');
  capa.className = 'modal-overlay capa-salida show';
  capa.id = 'capaSalidaEntrada';
  capa.innerHTML = `<div class="modal-box" role="alertdialog" aria-modal="true" aria-labelledby="entSalirTitulo">
    <div class="section-title mb-10" id="entSalirTitulo">Tenés cambios sin guardar</div>
    <div class="mb-12">${esEnviada
      ? 'Esta entrada está enviada para confirmar. Si guardás los cambios, vuelve a borrador y habrá que enviarla de nuevo.'
      : 'Si salís ahora sin guardar, se pierden los cambios que escribiste.'}</div>
    ${conConflicto ? '<div class="cell-sub mb-12 t-danger">Otra persona modificó esta entrada: no se puede guardar sobre sus cambios.</div>' : ''}
    <div class="mt-18 fila envuelve al-final">
      <button type="button" class="btn" id="entSalirQuedar">Quedarse</button>
      <button type="button" class="btn btn-ghost btn-danger" id="entSalirDescartar">Salir sin guardar</button>
      <button type="button" class="btn btn-primary" id="entSalirGuardar" ${conConflicto ? 'disabled' : ''}>Guardar borrador</button>
    </div></div>`;
  document.body.appendChild(capa);
  const btnQuedar = capa.querySelector('#entSalirQuedar');
  const btnDescartar = capa.querySelector('#entSalirDescartar');
  const btnGuardar = capa.querySelector('#entSalirGuardar');
  btnQuedar.onclick = (e) => { e.stopPropagation(); cerrarCapaSalidaEntrada(); };
  btnDescartar.onclick = (e) => {
    e.stopPropagation();
    if (actual) actual.sucio = false;
    cerrarCapaSalidaEntrada();
    alSalir();
  };
  btnGuardar.onclick = async (e) => {
    e.stopPropagation();
    if (btnGuardar.disabled || !persistirActivo) return;
    btnQuedar.disabled = true;
    btnDescartar.disabled = true;
    btnGuardar.disabled = true;
    const ok = await persistirActivo({ silencioso: false });
    cerrarCapaSalidaEntrada();
    if (ok) alSalir();
  };
  btnGuardar.disabled ? btnQuedar.focus() : btnGuardar.focus();
}

const clonarContenido = (doc) => structuredClone({
  propiedad: doc.propiedad,
  propietario: doc.propietario,
  inquilinos: doc.inquilinos || [],
  garantes: doc.garantes || [],
  condiciones: doc.condiciones,
});

const parsearNum = (v) => {
  const t = String(v ?? '').trim();
  if (!t) return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// ---------- vista lista (#/entrada) ----------
function vistaLista(d, params) {
  if (d.errorEntradas) return `${encabezado('Entrada')}${noSeLeyo('No se pudieron leer las entradas')}`;
  if (!d.entradas) return `${encabezado('Entrada')}${CARGANDO}`;

  const filtro = params.get('filtro') || 'activas';
  const q = params.get('q') || '';
  const todas = ordenarEntradas(d.entradas);
  const nParaConfirmar = contarParaConfirmar(todas);
  const nBorradores = todas.filter((e) => e.estado === 'borrador').length;
  const nConfirmadas = todas.filter((e) => e.estado === 'confirmada').length;
  const nDescartadas = todas.filter((e) => e.estado === 'descartada').length;

  let lista = todas;
  if (filtro === 'activas') lista = lista.filter((e) => e.estado !== 'descartada');
  else if (filtro !== 'todas') lista = lista.filter((e) => e.estado === filtro);

  const buscable = (e) => [
    e.condiciones?.numero,
    e.propiedad?.datos?.direccion,
    e.propiedad?.datos?.localidad,
    nombreCompleto(e.propietario?.datos),
    ...(e.inquilinos || []).map((x) => nombreCompleto(x.datos)),
    e.creadoNombre,
  ];
  if (q) lista = primeroLoMejor(q, lista.filter((e) => coincide(q, ...buscable(e))), buscable);

  const pills = [
    ['activas', `Todas (${todas.length - nDescartadas})`],
    ['borrador', `Borradores (${nBorradores})`],
    ['para_confirmar', `Para confirmar (${nParaConfirmar})`],
    ['confirmada', `Confirmadas (${nConfirmadas})`],
    ...(nDescartadas ? [['descartada', `Descartadas (${nDescartadas})`]] : []),
  ].map(([k, l]) => `<button type="button" class="pill ${filtro === k ? 'active' : ''}" data-param="filtro" data-valor="${k}">${esc(l)}</button>`).join('');

  const filas = lista.map((e) => {
    const prEf = datosEfectivosPropiedad(e.propiedad, d.propiedades);
    const dir = prEf?.direccion || 'Sin dirección';
    const loc = prEf?.localidad || '';
    const inq1 = e.inquilinos?.[0] ? nombreCompleto(datosEfectivosPersona(e.inquilinos[0], d.personas)) : '—';
    const extraInq = (e.inquilinos || []).length > 1 ? ` +${e.inquilinos.length - 1}` : '';
    const quien = e.actualizadoNombre || e.creadoNombre || '—';
    const cuando = fechaHoraArgentina(e.actualizadoEn || e.creadoEn) || 'Recién';
    const devuelta = e.estado === 'borrador' && e.devolucion?.comentario;
    return `
      <tr class="clickable" data-nav="/entrada/${esc(e.id)}">
        <td><div class="cell-title">${esc(dir)}</div><div class="cell-sub">${esc(loc)}</div></td>
        <td>${esc(inq1)}${extraInq ? `<span class="cell-sub">${extraInq}</span>` : ''}</td>
        <td class="tnum">${esc(e.condiciones?.numero || '—')}</td>
        <td>${badgeEstadoEntrada(e.estado)}${devuelta ? '<div class="cell-sub">Devuelta con comentario</div>' : ''}</td>
        <td><div class="cell-title">${esc(quien)}</div><div class="cell-sub tnum">${esc(cuando)}</div></td>
      </tr>`;
  }).join('');

  return `
    ${encabezado('Entrada', `Carga completa de alquileres nuevos (${lista.length} ${lista.length === 1 ? 'entrada' : 'entradas'})`, `<button type="button" class="btn btn-primary" data-nav="/entrada/nueva">${icon('plus')}Nueva entrada</button>`)}
    <div class="filtros">
      ${buscadorLista('filtroEntradas', 'Buscar dirección, N°, inquilino, propietario...', params)}
      <div class="pill-row">${pills}</div>
    </div>
    <div class="table-wrap">${lista.length
      ? `<table><thead><tr><th>Propiedad</th><th>Inquilino</th><th>N°</th><th>Estado</th><th>Último cambio</th></tr></thead><tbody>${filas}</tbody></table>`
      : (todas.length ? vacia('doc', 'No hay entradas en este filtro', 'Elegí otro filtro o borrá lo que escribiste en el buscador.') : vacia('doc', 'Todavía no hay entradas cargadas', 'Empezá una con <b>Nueva entrada</b>.'))}</div>`;
}

// ---------- vista asistente (#/entrada/nueva o #/entrada/<id>) ----------
export function vista({ d, perfil, id, params }) {
  if (!id) {
    actual = null;
    return vistaLista(d, params);
  }
  const pasoUrl = Number(params.get('paso'));
  const pasoValido = pasoUrl >= 1 && pasoUrl <= 6 ? pasoUrl : null;

  if (id === 'nueva') {
    if (!actual || actual.id !== 'nueva') {
      actual = {
        id: 'nueva',
        borrador: entradaVacia(hoyIso()),
        versionBase: 0,
        estadoBase: 'borrador',
        sucio: false,
        conflicto: null,
        guardando: false,
        versionEnVuelo: null,
        edicionSeq: 0,
        paso: pasoValido || 1,
      };
    } else if (pasoValido) {
      actual.paso = pasoValido;
    }
    return vistaAsistenteHtml(actual, null, d, perfil);
  }

  if (d.errorEntradas) return `${botonVolver(d, '/entrada')}${noSeLeyo('No se pudo leer la entrada')}`;
  if (!d.entradas) return `${botonVolver(d, '/entrada')}${CARGANDO}`;
  const docSrv = d.entradas.find((x) => x.id === id);
  if (!docSrv) {
    actual = null;
    return `${botonVolver(d, '/entrada')}${vacia('doc', 'Entrada no encontrada', 'Puede que se haya borrado. Buscala en la lista de entradas.')}`;
  }

  if (!actual || actual.id !== id) {
    const pasoDefault = docSrv.estado === 'borrador' ? 1 : 6;
    actual = {
      id,
      borrador: clonarContenido(docSrv),
      versionBase: docSrv.version || 1,
      estadoBase: docSrv.estado,
      sucio: false,
      conflicto: null,
      guardando: false,
      versionEnVuelo: null,
      edicionSeq: 0,
      paso: pasoValido || pasoDefault,
    };
  } else {
    if (pasoValido) actual.paso = pasoValido;
    const cambioExterno = !docSrv.local && (docSrv.version || 1) > actual.versionBase && (docSrv.version || 1) !== actual.versionEnVuelo;
    if (cambioExterno) {
      if (!actual.sucio && !actual.guardando) {
        actual.borrador = clonarContenido(docSrv);
        actual.versionBase = docSrv.version || 1;
        actual.estadoBase = docSrv.estado;
        actual.conflicto = null;
      } else {
        actual.conflicto = { quien: docSrv.actualizadoNombre || 'Otra persona', estado: docSrv.estado, version: docSrv.version };
      }
    }
  }

  return vistaAsistenteHtml(actual, docSrv, d, perfil);
}

// ---------- manejo de estado local y eventos ----------
function obtenerSlot(borrador, prefijo) {
  if (prefijo === 'p2') return borrador.propietario;
  if (prefijo.startsWith('p3_')) return borrador.inquilinos[Number(prefijo.slice(3))];
  if (prefijo.startsWith('p4_')) return borrador.garantes[Number(prefijo.slice(3))];
  return null;
}

function aplicarCampo(borrador, ruta, el) {
  const partes = ruta.split('.');
  if (partes[0] === 'propiedad') {
    const k = partes[1];
    if (['cochera', 'patio', 'terraza', 'balcon'].includes(k)) borrador.propiedad.datos[k] = el.checked;
    else if (['ambientes', 'dormitorios', 'banos', 'm2'].includes(k)) borrador.propiedad.datos[k] = parsearNum(el.value);
    else borrador.propiedad.datos[k] = el.value;
    return;
  }
  if (partes[0] === 'condiciones') {
    const c = borrador.condiciones;
    if (partes[1] === 'expensas') {
      if (!c.expensas) c.expensas = { aplica: false, monto: 0 };
      if (partes[2] === 'aplica') c.expensas.aplica = el.checked;
      else c.expensas.monto = parsearNum(el.value) ?? 0;
    } else if (partes[1] === 'honorarios') {
      if (!c.honorarios) c.honorarios = { tipo: 'porcentaje', valor: 5 };
      if (partes[2] === 'tipo') c.honorarios.tipo = el.value;
      else c.honorarios.valor = parsearNum(el.value);
    } else if (['plazoMeses', 'alquiler', 'pctFijo', 'frecuencia', 'diaPagoDesde', 'diaPagoHasta', 'multaDiariaPct', 'deposito', 'depositoMeses', 'honorariosFirma', 'honorariosFirmaMeses'].includes(partes[1])) {
      c[partes[1]] = parsearNum(el.value);
      // escrito en importe, deja de seguir al alquiler
      if (['deposito', 'honorariosFirma'].includes(partes[1])) c[partes[1] + 'Meses'] = null;
      if (['alquiler', 'depositoMeses', 'honorariosFirmaMeses'].includes(partes[1])) recalcularAlFirmar(c);
    } else {
      c[partes[1]] = el.value;
    }
    return;
  }
  const slot = obtenerSlot(borrador, partes[0]);
  if (slot && partes[1] === 'garantia') { slot.garantia = { tipo: '', detalle: '', ...slot.garantia, [partes[2]]: el.value }; return; }
  if (slot) slot.datos[partes[1]] = el.value;
}

function mensajeErrorEntrada(err) {
  if (err?.conflicto) return err.message;
  return mensajeAlGuardar(err);
}

function sincronizarUrl(id, paso) {
  cambiarDireccion(`#/entrada/${id}?paso=${paso}`);
}

export function montar({ d, perfil, id }) {
  if (!id || !actual) return;
  const raiz = document.getElementById('entWizard');
  if (!raiz) return;
  const docSrvActual = () => (actual.id === 'nueva' ? null : (datos().entradas || []).find((x) => x.id === actual.id) || null);
  const soloLectura = () => actual.estadoBase === 'confirmada' || actual.estadoBase === 'descartada';

  const repintar = () => {
    const contenedor = document.getElementById('entWizard');
    if (!contenedor || !actual) return;
    const ds = datos();
    contenedor.outerHTML = vistaAsistenteHtml(actual, docSrvActual(), ds, perfil);
    montar({ d: ds, perfil, id: actual.id });
  };

  const marcarSucio = () => {
    actual.sucio = true;
    actual.edicionSeq = (actual.edicionSeq || 0) + 1;
    actualizarBarraGuardado();
  };

  function actualizarBarraGuardado() {
    const cont = document.getElementById('entWizard');
    if (!cont || !actual) return;
    const estEl = cont.querySelector('#entEstadoBadge');
    if (estEl) estEl.innerHTML = badgeEstadoEntrada(actual.estadoBase);
    const gEl = cont.querySelector('#entEstadoGuardado');
    if (gEl) {
      gEl.innerHTML = actual.guardando
        ? '<span class="badge badge-neutral">Guardando…</span>'
        : actual.sucio && !soloLectura()
          ? '<span class="badge badge-info">Cambios sin guardar</span>'
          : '';
    }
    const bloq = actual.guardando || !!actual.conflicto;
    ['#entGuardarPasoBtn', '#entGuardarBtn', '#entDevolverBtn', '#entDescartarBtn'].forEach((s) => {
      const b = cont.querySelector(s);
      if (b) b.disabled = bloq;
    });
    ['#entAnteriorBtn', '#entSiguienteBtn'].forEach((s) => {
      const b = cont.querySelector(s);
      if (b) b.disabled = actual.guardando;
    });
  }

  prepararCampos(raiz);

  // "Al firmar": el importe y los meses se completan entre sí, sin tocar el campo donde se escribe
  const pintarAlFirmar = (escrito) => {
    const c = actual.borrador.condiciones;
    [['deposito', 'entP5Deposito'], ['honorariosFirma', 'entP5HonFirma']].forEach(([k, id]) => {
      [[document.getElementById(id), c[k] ?? ''], [document.getElementById(id + 'Meses'), String(mesesMostrados(c, k)).replace('.', ',')]].forEach(([x, v]) => { if (x && x !== escrito) { x.value = v; x.defaultValue = x.value; } });
    });
    const total = document.getElementById('entP5TotalFirma');
    if (total) total.innerHTML = totalFirmaHtml(c);
  };

  // Sincronización inmediata en cada escritura (actualiza defaultValue para que shell.js no pise al re-renderizar).
  const alEscribir = (e) => {
    if (soloLectura()) return;
    const el = e.target;
    if (el.id === 'entP5Inicio' || el.id === 'entP5Fin') {
      const iso = leerFecha(el.value);
      el.defaultValue = el.value;
      if (el.id === 'entP5Inicio') {
        actual.borrador.condiciones.inicio = iso === null ? el.value : iso;
        if (!actual.borrador.condiciones.finManual && iso) {
          const finCalc = calcularFinEntrada(iso, actual.borrador.condiciones.plazoMeses);
          if (finCalc) {
            actual.borrador.condiciones.fin = finCalc;
            ponerFecha('entP5Fin', finCalc);
            const finEl = document.getElementById('entP5Fin');
            if (finEl) finEl.defaultValue = finEl.value;
          }
        }
        if (iso) {
          if (!actual.borrador.condiciones.primerMesManual) actual.borrador.condiciones.primerMesFirma = iso.slice(0, 7);
          const pmSel = document.getElementById('entP5PrimerMes');
          if (pmSel) {
            const valPm = actual.borrador.condiciones.primerMesFirma || '';
            const ops = mesesPrimerMesFirma(iso, valPm);
            pmSel.innerHTML = `<option value="" ${!valPm ? 'selected' : ''}>— Sin definir —</option><option value="ninguno" ${valPm === 'ninguno' ? 'selected' : ''}>Ninguno</option>`
              + ops.map((m) => `<option value="${m}" ${valPm === m ? 'selected' : ''}>${esc(periodoLabel(m))}</option>`).join('');
          }
        }
      } else {
        actual.borrador.condiciones.fin = iso === null ? el.value : iso;
        actual.borrador.condiciones.finManual = !!el.value.trim();
      }
      pintarAlFirmar(null);
      marcarSucio();
      return;
    }

    const ruta = el.dataset.entCampo;
    if (!ruta) return;
    aplicarCampo(actual.borrador, ruta, el);
    if (ruta === 'condiciones.primerMesFirma') actual.borrador.condiciones.primerMesManual = true;
    marcarSucio();
    if (el.tagName === 'INPUT' && !['checkbox', 'radio', 'hidden'].includes(el.type)) el.defaultValue = el.value;
    if (el.tagName === 'TEXTAREA') el.defaultValue = el.value;

    pintarAlFirmar(el);
    // Recalcular fecha de fin cuando cambia plazoMeses y fin no fue editada a mano
    if (ruta === 'condiciones.plazoMeses' && !actual.borrador.condiciones.finManual) {
      const finCalc = calcularFinEntrada(actual.borrador.condiciones.inicio, actual.borrador.condiciones.plazoMeses);
      if (finCalc) {
        actual.borrador.condiciones.fin = finCalc;
        ponerFecha('entP5Fin', finCalc);
        const finEl = document.getElementById('entP5Fin');
        if (finEl) finEl.defaultValue = finEl.value;
      }
    }
    // Mostrar/ocultar % fijo y frecuencia según tipo de aumento
    if (ruta === 'condiciones.tipoAumento') {
      const wp = raiz.querySelector('#entWrapPct');
      const wf = raiz.querySelector('#entWrapFrec');
      if (wp) wp.style.display = el.value === 'Fijo' ? '' : 'none';
      if (wf) wf.style.display = el.value === 'SinAumento' ? 'none' : '';
    }
    // Detección inmediata de DNI existente al escribir en persona nueva (sin reemplazar el botón si sigue siendo la misma coincidencia,
    // para que el `change` al perder foco no destruya el botón justo antes del `click`)
    if (el.dataset.dniSlot) {
      const pref = el.dataset.dniSlot;
      const slot = obtenerSlot(actual.borrador, pref);
      const caja = raiz.querySelector(`[data-dni-aviso="${pref}"]`);
      if (slot && caja) {
        const html = avisoDniHtml(datos().personas, slot, pref, false);
        const matchId = html.match(/data-usar-persona="([^"]+)"/)?.[1] || '';
        if (caja.dataset.matchId !== matchId) {
          caja.dataset.matchId = matchId;
          caja.innerHTML = html;
        }
      }
    }
  };
  raiz.addEventListener('input', alEscribir);
  raiz.addEventListener('change', alEscribir);

  // Selector de propiedad existente (Paso 1)
  const propHidden = raiz.querySelector('#entP1Prop');
  if (propHidden) {
    propHidden.addEventListener('change', () => {
      const ds = datos();
      const prId = propHidden.value || null;
      actual.borrador.propiedad.id = prId;
      actual.sucio = true;
      if (prId) {
        const pr = ds.propiedades.find((x) => x.id === prId);
        if (pr) {
          const copiaPr = copiarDatosPropiedad(pr);
          actual.borrador.propiedad.datos = copiaPr;
          actual.borrador.propiedad.base = { ...copiaPr, ownerId: pr.ownerId || null };
          // si la propiedad ya tiene propietario y Paso 2 está vacío, lo precarga con su base
          const p2 = actual.borrador.propietario;
          const p2Vacio = p2.modo === 'nueva' && !p2.datos?.nombre && !p2.datos?.apellido;
          if (pr.ownerId && p2Vacio) {
            const dueno = ds.personas.find((x) => x.id === pr.ownerId);
            if (dueno) {
              const copiaDueno = copiarDatosPersona(dueno);
              actual.borrador.propietario = { modo: 'existente', id: dueno.id, base: { ...copiaDueno }, datos: copiaDueno };
            }
          }
        }
      } else {
        actual.borrador.propiedad.base = null;
      }
      actual.edicionSeq = (actual.edicionSeq || 0) + 1;
      repintar();
    });
  }

  // Selectores de personas existentes (Pasos 2, 3, 4)
  raiz.querySelectorAll('[data-persona-bloque]').forEach((bloque) => {
    const pref = bloque.dataset.personaBloque;
    const oculto = bloque.querySelector(`#${pref}Sel`);
    if (!oculto) return;
    oculto.addEventListener('change', () => {
      const slot = obtenerSlot(actual.borrador, pref);
      if (!slot) return;
      const pid = oculto.value || null;
      slot.id = pid;
      actual.sucio = true;
      if (pid) {
        const p = datos().personas.find((x) => x.id === pid);
        if (p) {
          const copia = copiarDatosPersona(p);
          slot.datos = copia;
          slot.base = { ...copia };
        }
      } else {
        slot.base = null;
      }
      actual.edicionSeq = (actual.edicionSeq || 0) + 1;
      repintar();
    });
  });

  // Guardar borrador (si estaba enviada, vuelve a borrador).
  // No destruye el DOM ni el cursor mientras guarda; si el usuario escribe en paralelo, conserva "Cambios sin guardar".
  async function persistirBorrador({ silencioso = false } = {}) {
    if (actual.guardando || soloLectura() || actual.conflicto) return false;
    const seqAlGuardar = actual.edicionSeq || 0;
    const copiaEnviar = structuredClone(actual.borrador);
    actual.guardando = true;
    const eraEnviada = actual.estadoBase === 'para_confirmar';
    const vSiguiente = actual.id === 'nueva' ? 1 : actual.versionBase + 1;
    actual.versionEnVuelo = vSiguiente;
    actualizarBarraGuardado();
    try {
      const u = perfilEnUso();
      let res;
      if (actual.id === 'nueva') {
        res = await crearEntrada(copiaEnviar, u, 'borrador');
        actual.id = res.id;
        sincronizarUrl(actual.id, actual.paso);
      } else {
        res = await guardarBorradorEntrada(actual.id, copiaEnviar, actual.versionBase, u);
      }
      actual.versionBase = res.version;
      actual.estadoBase = 'borrador';
      actual.sucio = (actual.edicionSeq || 0) !== seqAlGuardar;
      actual.conflicto = null;
      sincronizarUrl(actual.id, actual.paso);
      if (!silencioso || eraEnviada) {
        aviso(eraEnviada ? 'Cambios guardados: la entrada volvió a borrador' : 'Borrador guardado');
      }
      return true;
    } catch (err) {
      console.error(err);
      if (err?.conflicto && err.actual) {
        actual.conflicto = { quien: err.actual.actualizadoNombre || 'Otra persona', estado: err.actual.estado, version: err.actual.version, doc: err.actual };
      }
      aviso(mensajeErrorEntrada(err));
      return false;
    } finally {
      actual.guardando = false;
      actual.versionEnVuelo = null;
      if (actual.conflicto || eraEnviada) repintar();
      else actualizarBarraGuardado();
    }
  }
  persistirActivo = persistirBorrador;

  async function irAPaso(destino) {
    if (actual.guardando || destino === actual.paso) return;
    if (!soloLectura() && actual.sucio && !actual.conflicto) {
      const ok = await persistirBorrador({ silencioso: true });
      if (!ok) return;
    }
    actual.paso = destino;
    sincronizarUrl(actual.id, destino);
    repintar();
    window.scrollTo(0, 0);
  }

  async function accionEnviar() {
    if (actual.guardando || actual.conflicto) return;
    const ds = datos();
    const rev = revisarEntrada(actual.borrador, { personas: ds.personas, propiedades: ds.propiedades, contratos: ds.contratos });
    if (!rev.listaParaEnviar) { aviso('Todavía faltan datos obligatorios para la app'); return; }
    actual.guardando = true;
    actual.versionEnVuelo = actual.id === 'nueva' ? 1 : actual.versionBase + 1;
    repintar();
    try {
      const u = perfilEnUso();
      let res;
      if (actual.id === 'nueva') {
        res = await crearEntrada(actual.borrador, u, 'para_confirmar');
        actual.id = res.id;
      } else {
        res = await enviarEntrada(actual.id, actual.borrador, actual.versionBase, u);
      }
      actual.versionBase = res.version;
      actual.estadoBase = 'para_confirmar';
      actual.sucio = false;
      actual.conflicto = null;
      actual.paso = 6;
      sincronizarUrl(actual.id, 6);
      aviso('Entrada enviada para confirmar');
    } catch (err) {
      console.error(err);
      if (err?.conflicto && err.actual) {
        actual.conflicto = { quien: err.actual.actualizadoNombre || 'Otra persona', estado: err.actual.estado, version: err.actual.version, doc: err.actual };
      }
      aviso(mensajeErrorEntrada(err));
    } finally {
      actual.guardando = false;
      actual.versionEnVuelo = null;
      repintar();
    }
  }

  function modalDevolver() {
    if (!esAdmin(perfil) || actual.guardando || actual.conflicto) return;
    const box = abrirModal(`
      <div class="section-title mb-6">Devolver entrada a borrador</div>
      <div class="page-sub mb-12">Explicá qué falta corregir para que el equipo lo vea al abrirla.</div>
      <div class="field"><label for="entDevTexto">Comentario *</label><textarea id="entDevTexto" rows="3" placeholder="Ej: Revisar el DNI del garante y confirmar el monto de expensas"></textarea></div>
      <div class="mt-16 fila al-final envuelve">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="button" class="btn btn-primary" id="entDevOk">Devolver</button>
      </div>`);
    const btn = box.querySelector('#entDevOk');
    btn.onclick = async () => {
      if (btn.disabled) return;
      const comentario = box.querySelector('#entDevTexto').value.trim();
      if (!comentario) { aviso('Escribí un comentario para devolver la entrada'); return; }
      btn.disabled = true;
      actual.guardando = true;
      actual.versionEnVuelo = actual.versionBase + 1;
      try {
        const res = await devolverEntrada(actual.id, actual.versionBase, comentario, perfilEnUso());
        actual.versionBase = res.version;
        actual.estadoBase = 'borrador';
        actual.sucio = false;
        actual.conflicto = null;
        cerrarModal();
        aviso('Entrada devuelta a borrador');
      } catch (err) {
        console.error(err);
        if (err?.conflicto && err.actual) {
          actual.conflicto = { quien: err.actual.actualizadoNombre || 'Otra persona', estado: err.actual.estado, version: err.actual.version };
          cerrarModal();
        }
        aviso(mensajeErrorEntrada(err));
        btn.disabled = false;
      } finally {
        actual.guardando = false;
        actual.versionEnVuelo = null;
        repintar();
      }
    };
  }

  function modalDescartar() {
    if (actual.guardando || actual.conflicto) return;
    if (actual.id === 'nueva') {
      actual = null;
      navegar('/entrada');
      return;
    }
    const box = abrirModal(`
      <div class="section-title mb-6">Descartar entrada</div>
      <div class="page-sub mb-12">La entrada no se borra: queda marcada como descartada con el motivo.</div>
      <div class="field"><label for="entDescMotivo">Motivo *</label><textarea id="entDescMotivo" rows="3" placeholder="Ej: Se cayó la operación antes de firmar"></textarea></div>
      <div class="mt-16 fila al-final envuelve">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="button" class="btn btn-primary" id="entDescOk">Descartar</button>
      </div>`);
    const btn = box.querySelector('#entDescOk');
    btn.onclick = async () => {
      if (btn.disabled) return;
      const motivo = box.querySelector('#entDescMotivo').value.trim();
      if (!motivo) { aviso('Indicá el motivo para descartar la entrada'); return; }
      btn.disabled = true;
      actual.guardando = true;
      actual.versionEnVuelo = actual.versionBase + 1;
      try {
        const res = await descartarEntrada(actual.id, actual.versionBase, motivo, perfilEnUso());
        actual.versionBase = res.version;
        actual.estadoBase = 'descartada';
        actual.sucio = false;
        actual.conflicto = null;
        cerrarModal();
        aviso('Entrada descartada');
      } catch (err) {
        console.error(err);
        if (err?.conflicto && err.actual) {
          actual.conflicto = { quien: err.actual.actualizadoNombre || 'Otra persona', estado: err.actual.estado, version: err.actual.version };
          cerrarModal();
        }
        aviso(mensajeErrorEntrada(err));
        btn.disabled = false;
      } finally {
        actual.guardando = false;
        actual.versionEnVuelo = null;
        repintar();
      }
    };
  }

  async function iniciarConfirmacion() {
    if (!esAdmin(perfil) || actual.guardando || actual.conflicto) return;
    // Si es nueva o tiene cambios locales sin guardar, guardamos primero para que el servidor tenga lo último
    if (actual.id === 'nueva' || actual.sucio) {
      const ok = await persistirBorrador({ silencioso: true });
      if (!ok) return;
    }
    actual.guardando = true;
    repintar();
    let contexto;
    try {
      contexto = await leerContextoConfirmacion(actual.id);
    } catch (err) {
      console.error(err);
      actual.guardando = false;
      repintar();
      aviso('No se pudo revisar los datos contra el servidor. Revisá la conexión e intentá de nuevo.');
      return;
    }
    actual.guardando = false;

    const entradaParaValidar = { ...actual.borrador, id: actual.id, version: actual.versionBase, estado: actual.estadoBase };
    const errores = validarAntesDeConfirmar(entradaParaValidar, contexto);
    if (errores.length) {
      if (contexto.entradaServidor && contexto.entradaServidor.version !== actual.versionBase) {
        actual.conflicto = { quien: contexto.entradaServidor.actualizadoNombre || 'Otra persona', estado: contexto.entradaServidor.estado, version: contexto.entradaServidor.version, doc: contexto.entradaServidor };
      }
      repintar();
      abrirModal(`
        <div class="section-title mb-8">No se puede confirmar todavía</div>
        <div class="page-sub mb-10">Al revisar contra el servidor aparecieron estos problemas:</div>
        <ul class="ent-lista-falta mb-16">${errores.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
        <div class="envuelve fila al-final"><button type="button" class="btn btn-primary" data-cerrar>Entendido</button></div>`);
      return;
    }

    const diffsFrescos = cambiosEnExistentes(entradaParaValidar, contexto);
    const b = actual.borrador;
    const nuevasPersonas = [b.propietario, ...(b.inquilinos || []), ...(b.garantes || [])].filter((x) => x.modo === 'nueva').length;
    const c = b.condiciones;
    const box = abrirModal(`
      <div class="section-title mb-6">Confirmar y crear alquiler</div>
      <div class="page-sub mb-12">Se va a crear todo en un solo lote (propiedad, personas y contrato N° <b>${esc(c.numero)}</b>).</div>
      <div class="kv-grid mb-12">
        <div class="kv"><div class="kv-label">Propiedad</div><div class="kv-value">${esc(b.propiedad.datos?.direccion || '—')} (${b.propiedad.modo === 'nueva' ? 'se crea' : 'existente'})</div></div>
        <div class="kv"><div class="kv-label">Contrato</div><div class="kv-value">N° ${esc(c.numero)} · ${money(c.alquiler, c.moneda)}</div></div>
        <div class="kv"><div class="kv-label">Personas nuevas</div><div class="kv-value">${nuevasPersonas}</div></div>
        <div class="kv"><div class="kv-label">Garantes</div><div class="kv-value">${(b.garantes || []).length}</div></div>
      </div>
      ${diffsFrescos.length ? `<div class="divider"></div><div class="section-title mb-8">Cambios en datos existentes (antes y después)</div>${tablaDiffHtml(diffsFrescos)}` : ''}
      <div class="mt-18 fila al-final envuelve">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="button" class="btn btn-primary" id="entConfirmarDefBtn">Confirmar definitivamente</button>
      </div>`, true);
    repintar();

    const btn = box.querySelector('#entConfirmarDefBtn');
    btn.onclick = async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      actual.guardando = true;
      actual.versionEnVuelo = actual.versionBase + 1;
      try {
        const u = perfilEnUso();
        const nuevosIds = generarIdsConfirmacion(entradaParaValidar);
        const plan = armarLoteConfirmacion(entradaParaValidar, {
          personas: contexto.personas,
          propiedades: contexto.propiedades,
          nuevosIds,
        });
        const res = await confirmarEntradaLote(actual.id, plan, actual.versionBase, contexto.entradaServidor.estado, u);
        actual.versionBase = res.version;
        actual.estadoBase = 'confirmada';
        actual.sucio = false;
        actual.conflicto = null;
        cerrarModal();
        aviso(`Alquiler N° ${c.numero} confirmado y creado`);
        // cobrar es otro paso: si falla o se deja para después, el alquiler ya está creado
        ofrecerCobroFirma(u, { id: plan.contrato.id, ...plan.contrato.data });
      } catch (err) {
        console.error(err);
        if (err?.conflicto && err.actual) {
          actual.conflicto = { quien: err.actual.actualizadoNombre || 'Otra persona', estado: err.actual.estado, version: err.actual.version };
          cerrarModal();
        } else {
          btn.disabled = false;
        }
        aviso(mensajeErrorEntrada(err));
      } finally {
        actual.guardando = false;
        actual.versionEnVuelo = null;
        repintar();
      }
    };
  }

  // Clics dentro del asistente
  raiz.onclick = (e) => {
    const modoProp = e.target.closest('[data-modo-prop]');
    if (modoProp && !soloLectura()) {
      const m = modoProp.dataset.modoProp;
      if (actual.borrador.propiedad.modo !== m) {
        actual.borrador.propiedad.modo = m;
        if (m === 'nueva') { actual.borrador.propiedad.id = null; actual.borrador.propiedad.base = null; }
        actual.sucio = true;
        actual.edicionSeq = (actual.edicionSeq || 0) + 1;
        repintar();
      }
      return;
    }

    const modoPer = e.target.closest('[data-modo-persona]');
    if (modoPer && !soloLectura()) {
      const slot = obtenerSlot(actual.borrador, modoPer.dataset.modoPersona);
      const m = modoPer.dataset.modo;
      if (slot && slot.modo !== m) {
        slot.modo = m;
        if (m === 'nueva') { slot.id = null; slot.base = null; }
        actual.sucio = true;
        actual.edicionSeq = (actual.edicionSeq || 0) + 1;
        repintar();
      }
      return;
    }

    const usarPer = e.target.closest('[data-usar-persona]');
    if (usarPer && !soloLectura()) {
      const slot = obtenerSlot(actual.borrador, usarPer.dataset.slot);
      const existente = datos().personas.find((x) => x.id === usarPer.dataset.usarPersona);
      if (slot && existente) {
        const base = copiarDatosPersona(existente);
        const mezclados = { ...base };
        // conserva algún dato nuevo que ya se hubiera tipeado si en la ficha existente estaba vacío (queda registrado como cambio respecto de `base`)
        for (const [k, v] of Object.entries(slot.datos || {})) {
          if (!mezclados[k] && String(v || '').trim()) mezclados[k] = String(v).trim();
        }
        slot.modo = 'existente';
        slot.id = existente.id;
        slot.base = base;
        slot.datos = mezclados;
        actual.sucio = true;
        actual.edicionSeq = (actual.edicionSeq || 0) + 1;
        aviso(`Usando a ${nombreCompleto(existente)}`);
        repintar();
      }
      return;
    }

    const quitar = e.target.closest('[data-quitar-persona]');
    if (quitar && !soloLectura()) {
      const pref = quitar.dataset.quitarPersona;
      const idx = Number(quitar.dataset.idx);
      if (pref.startsWith('p3_') && actual.borrador.inquilinos.length > 1) actual.borrador.inquilinos.splice(idx, 1);
      else if (pref.startsWith('p4_')) actual.borrador.garantes.splice(idx, 1);
      actual.sucio = true;
      actual.edicionSeq = (actual.edicionSeq || 0) + 1;
      repintar();
      return;
    }

    if (e.target.closest('#entAgregarInquilino') && !soloLectura() && actual.borrador.inquilinos.length < 2) {
      actual.borrador.inquilinos.push(personaEntradaVacia());
      actual.sucio = true;
      actual.edicionSeq = (actual.edicionSeq || 0) + 1;
      repintar();
      return;
    }

    if (e.target.closest('#entAgregarGarante') && !soloLectura()) {
      actual.borrador.garantes.push(personaEntradaVacia());
      actual.sucio = true;
      actual.edicionSeq = (actual.edicionSeq || 0) + 1;
      repintar();
      return;
    }

    const irPasoBtn = e.target.closest('[data-ir-paso]');
    if (irPasoBtn) { irAPaso(Number(irPasoBtn.dataset.irPaso)); return; }
    if (e.target.closest('#entAnteriorBtn') && actual.paso > 1) { irAPaso(actual.paso - 1); return; }
    if (e.target.closest('#entSiguienteBtn') && actual.paso < 6) { irAPaso(actual.paso + 1); return; }
    if (e.target.closest('#entGuardarPasoBtn') || e.target.closest('#entGuardarBtn')) { persistirBorrador(); return; }
    if (e.target.closest('#entEnviarBtn')) { accionEnviar(); return; }
    if (e.target.closest('#entConfirmarBtn')) { iniciarConfirmacion(); return; }
    if (e.target.closest('#entDevolverBtn')) { modalDevolver(); return; }
    if (e.target.closest('#entDescartarBtn')) { modalDescartar(); return; }
    if (e.target.closest('#entRecargarBtn')) {
      const srv = docSrvActual();
      const confDoc = actual.conflicto?.doc || null;
      const elegido = confDoc && (!srv || (confDoc.version || 0) >= (srv.version || 0)) ? confDoc : srv;
      if (elegido) {
        actual.borrador = clonarContenido(elegido);
        actual.versionBase = elegido.version || 1;
        actual.estadoBase = elegido.estado;
        actual.sucio = false;
        actual.conflicto = null;
        aviso('Versión actual cargada');
        repintar();
      }
    }
  };
}
