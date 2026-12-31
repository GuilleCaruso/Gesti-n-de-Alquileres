// Contratos: lista, alta/edición (N° interno, garante, honorarios, expensas, aumentos) y ficha.
import { coincide, primeroLoMejor } from '../../domain/busqueda.js';
import { esc, exacto, fdate, isoATexto, money, periodoLabel } from '../../domain/formato.js';
import { alquilerVigente, avisoRenovacion, deshacerRenovacion, finAntesDeRenovar, mesesRenovadosCobrados, motivoNoDeshacerRenovacion, historialAlEditar, compararNumero, compararTexto, mesDelContrato, textoMesContrato, deudaDesde, selectorDeuda, addMonths, contratosPorVencer, contratoVencido, contratoVigente, diasParaVencer, deshacerUltimoAumento, finPorDefecto, garantesDe, motivoNoCambiarMoneda, nombreCompleto, normalizarGarantes, numeroExacto } from '../../domain/consultas.js';
import { HONORARIOS_DEFAULT, honorariosLabel, pendienteActualizacion, sinAumento } from '../../domain/negocio.js';
import { textoPrimerMesFirma } from '../../domain/entrada.js';
import { garantiaDe, normalizarGarantias, textoGarantia } from '../../domain/caratula.js';
import { proximaDesde } from '../../domain/importar.js';
import { actualizar, borrar, guardar, restaurarContrato, tieneCobros, contratoConArreglos, contratoConBoletas, contratoConHistoria, historiasContratosDelServidor } from '../../services/datos.js';
import { esAdmin } from '../../domain/permisos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, confirmar, hoyIso, intentar, marcarConDatos, modalAbierto, motivosHtml, numero, ordenElegido, ponerMotivos, selectorOrden, perfilEnUso, siSeCancela, tildado } from '../base.js';
import { comboPersona, fecha, inputFecha, ponerFecha, prepararCampos } from '../campos.js';
import { familiarDe } from '../../domain/familia.js';
import { rutaCuentaCorriente } from '../../domain/rutas.js';
import { linkContrato, linkPersona, linkPropiedad, linkPropietario, linkRuta } from '../enlaces.js';
import { icon } from '../icons.js';
import { personaModal } from './personas.js';
import { badgeEstado } from './propiedades.js';
import { imprimirNotaAumento } from './aumentos.js';
import { camposGarantia } from './caratula.js';
import { botonHistorial } from './historial-alquiler.js';
import { boletasFichaHtml, deudaCerradaBannerHtml } from './boletas-finalizados.js';
import { entregaFichaHtml } from './cierre.js';
import { firmaFichaHtml } from './firma.js';
import { botonReactivar, reactivadoTexto } from './reactivar.js';
import { navegar } from '../historial.js';
import { buscadorLista, encabezado, porQueNo, vacia } from '../piezas.js';

export const TIPOS_AUMENTO = [['ICL', 'ICL'], ['IPC', 'IPC'], ['Fijo', 'Porcentaje fijo'], ['Personalizado', 'Personalizado / acuerdo'], ['SinAumento', 'Sin aumento']];
export const metodoLabel = (c) => (c.tipoAumento === 'Fijo' ? `Porcentaje fijo (${c.pctFijo}%)` : sinAumento(c) ? 'Sin aumento' : c.tipoAumento);

// El alquiler que rige hoy y, si ya se cargó el aumento de más adelante, desde cuándo cambia.
export function alquilerHtml(c, hoy) {
  const { monto, proximo } = alquilerVigente(c, hoy);
  return money(monto, c.moneda) + (proximo ? `<div class="cell-sub">Desde ${fdate(proximo.fecha)}: ${money(proximo.monto, c.moneda)}</div>` : '');
}
// En el formulario se edita el último monto cargado: si todavía no rige, se avisa para que no se "corrija".
function avisoRige(c) {
  const { monto, proximo } = c.id ? alquilerVigente(c, hoyIso()) : {};
  return proximo ? `<span class="cell-sub">Rige desde ${fdate(proximo.fecha)}; hasta entonces se cobra ${money(monto, c.moneda)}</span>` : '';
}

export function vista({ d, params }) {
  const filtro = params.get('filtro') || 'activos';
  const q = params.get('q') || '';
  const hoy = hoyIso();
  const P = (id) => d.personas.find((x) => x.id === id);
  const PR = (id) => d.propiedades.find((x) => x.id === id) || { direccion: '—', localidad: '' };
  let lista = d.contratos.slice();
  if (filtro === 'activos') lista = lista.filter((c) => c.estado === 'Activo');
  if (filtro === 'pendiente') lista = lista.filter((c) => c.estado === 'Activo' && pendienteActualizacion(c, hoy));
  if (filtro === 'finalizados') lista = lista.filter((c) => c.estado !== 'Activo');
  const porVencer = contratosPorVencer(d.contratos, hoy);
  if (filtro === 'porvencer') lista = porVencer.slice();
  if (filtro === 'revisar') lista = lista.filter((c) => c.estado === 'Activo' && c.revisarAumento);
  const aRevisar = d.contratos.filter((c) => c.estado === 'Activo' && c.revisarAumento).length;
  const exacto = numeroExacto(params);
  const buscable = (c) => [c.numero, PR(c.propertyId).direccion, PR(c.propertyId).localidad, nombreCompleto(P(c.tenantId)), nombreCompleto(P(c.ownerId))];
  if (exacto) lista = lista.filter((c) => String(c.numero) === exacto);
  else if (q) lista = lista.filter((c) => coincide(q, ...buscable(c)));
  const ORDENES = [['numero', 'N° de carpeta'], ['direccion', 'Dirección'], ['inquilino', 'Inquilino'], ['propietario', 'Propietario'], ['vence', 'Fecha de fin'], ['aumento', 'Próximo aumento']];
  const orden = ordenElegido('contratos', params, ORDENES, filtro === 'porvencer' ? 'vence' : 'numero');
  const claves = {
    numero: (a, b) => compararNumero(a.numero, b.numero),
    direccion: (a, b) => compararTexto(PR(a.propertyId).direccion, PR(b.propertyId).direccion),
    inquilino: (a, b) => compararTexto(nombreCompleto(P(a.tenantId)), nombreCompleto(P(b.tenantId))),
    propietario: (a, b) => compararTexto(nombreCompleto(P(a.ownerId)), nombreCompleto(P(b.ownerId))),
    vence: (a, b) => String(a.fin || '').localeCompare(String(b.fin || '')),
    aumento: (a, b) => Number(sinAumento(a)) - Number(sinAumento(b)) || String(a.proxAct || '').localeCompare(String(b.proxAct || '')),
  };
  lista.sort((a, b) => claves[orden](a, b) || compararNumero(a.numero, b.numero));
  lista = primeroLoMejor(q, lista, buscable);
  const mesHoy = hoy.slice(0, 7);
  const filas = lista.map((c) => `
    <tr class="clickable" data-nav="/propiedades/${esc(c.propertyId)}?tab=contrato${c.estado !== 'Activo' ? `&c=${esc(c.id)}` : ''}">
      <td class="cell-title tnum c-num">${linkContrato(d, c)}</td>
      <td class="c-prop"><div class="cell-title">${linkPropiedad(d, c.propertyId)}</div><div class="cell-sub">${esc(PR(c.propertyId).localidad)}</div></td>
      <td>${linkPersona(d, c.tenantId)}</td>
      <td class="num tnum c-monto">${alquilerHtml(c, hoy)}</td>
      <td class="tnum">${fdate(c.fin)}${c.estado === 'Activo' && textoMesContrato(mesDelContrato(c, mesHoy)) ? `<div class="mes-contrato">${textoMesContrato(mesDelContrato(c, mesHoy))}</div>` : ''}${c.estado === 'Activo' && c.fin && diasParaVencer(c, hoy) <= 60 ? `<div>${contratoVencido(c, hoy) ? '<span class="badge badge-danger">Vencido</span>' : `<span class="badge badge-warn">Vence en ${diasParaVencer(c, hoy)} días</span>`}</div>` : ''}</td>
      <td class="c-estado">${c.estado === 'Activo' && c.revisarAumento ? `<span class="badge badge-info">Revisar aumento</span> ` : ''}${c.estado !== 'Activo' ? `${badgeEstado(c.estado)} ${botonHistorial(c)}` : pendienteActualizacion(c, hoy) ? `<span class="badge badge-warn">${icon('alert')}Actualizar</span>` : `<span class="cell-sub">${sinAumento(c) ? 'Sin aumento' : 'Próx. ' + fdate(c.proxAct)}</span>`}</td>
    </tr>`).join('');
  const pills = [['activos', 'Activos'], ['pendiente', 'Actualización pendiente'], ...(porVencer.length ? [['porvencer', `Vencidos y por vencer (${porVencer.length})`]] : []), ...(aRevisar ? [['revisar', `Revisar aumento (${aRevisar})`]] : []), ['finalizados', 'Finalizados']]
    .map(([k, l]) => `<button class="pill ${filtro === k ? 'active' : ''}" data-param="filtro" data-valor="${k}">${l}</button>`).join('');
  return `
    ${encabezado('Contratos', `${lista.length} contratos`, `<button class="btn btn-primary" data-accion="nuevo-contrato">${icon('plus')}Nuevo contrato</button>`)}
    <div class="filtros">
      ${buscadorLista('filtroContratos', 'Buscar N°, propiedad, inquilino, propietario...', params)}
      <div class="pill-row">${pills}</div>
      ${selectorOrden(ORDENES, orden)}
    </div>
    <div class="table-wrap">${lista.length
      ? `<table class="fichas"><thead><tr><th>N°</th><th>Propiedad</th><th>Inquilino</th><th class="num">Alquiler</th><th>Vence</th><th>Actualización</th></tr></thead><tbody>${filas}</tbody></table>`
      : (d.contratos.length ? vacia('contratos', 'No hay contratos en este filtro', 'Elegí otro filtro o borrá lo que escribiste en el buscador.') : vacia('contratos', 'Todavía no hay contratos cargados', 'Cargá el primero con <b>Nuevo contrato</b>.'))}</div>`;
}

export function fichaContratoHtml(d, c) {
  const persona = (id) => linkPersona(d, id);
  const kv = (l, v) => `<div class="kv"><div class="kv-label">${l}</div><div class="kv-value">${v}</div></div>`;
  const hist = [...(c.historial || [])].reverse();
  const corrientes = [c.tenantId, c.tenantId2].map((id) => familiarDe(d.familiares, id)).filter((f) => f?.tipo === 'corriente');
  const garIds = garantesDe(c);
  const garantesHtml = garIds.length ? garIds.map((id) => { const g = textoGarantia(garantiaDe(c, id)); return persona(id) + (g ? ` (${esc(g)})` : ''); }).join(' · ') : '—';
  const pagoDias = c.diaPagoDesde ? `Del ${esc(c.diaPagoDesde)} al ${esc(c.diaVencimiento || 10)} de cada mes` : esc(c.diaVencimiento || 10);
  return `
    <div class="mb-16 fila envuelve">
      <button class="btn" data-accion="editar-contrato" data-id="${esc(c.id)}">Editar contrato</button>
      <button class="btn" data-accion="ver-caratula" data-id="${esc(c.id)}">${icon('printer')}Ver carátula</button>
      <button class="btn" data-accion="imprimir-hoja" data-id="${esc(c.id)}">${icon('printer')}Imprimir hoja</button>
      <button class="btn" data-nav="/tickets?ct=${esc(c.id)}">Ver tickets</button>
      ${c.estado === 'Activo' ? `<button class="btn btn-ghost" data-accion="finalizar-contrato" data-id="${esc(c.id)}">Finalizar contrato</button>` : ''}
      ${c.estado !== 'Activo' ? `<button class="btn" data-accion="historial-alquiler" data-id="${esc(c.id)}">Historial del alquiler</button>` : ''}
      ${c.estado !== 'Activo' && esAdmin(perfilEnUso()) ? `<button class="btn" data-accion="corregir-deuda" data-id="${esc(c.id)}">Corregir deuda</button>` : ''}
      ${botonReactivar(c)}
      ${c.estado === 'Activo' && c.fin ? `<button class="btn btn-ghost" data-accion="car-renovacion" data-id="${esc(c.id)}">Iniciar renovación</button>` : ''}
      ${esAdmin(perfilEnUso()) ? `<button class="btn btn-ghost btn-danger" data-accion="borrar-contrato" data-id="${esc(c.id)}">Borrar contrato</button>` : ''}
    </div>
    ${deudaCerradaBannerHtml(d, c)}
    ${contratoVencido(c, hoyIso()) ? `<div class="note-banner mb-14">${icon('alert')}<div><b>Contrato vencido el ${fdate(c.fin)}.</b> Se sigue cobrando hasta que lo resuelvas. Si se renovó, cargá la nueva fecha de fin con <b>Editar contrato</b>; si el inquilino se fue, tocá <b>Finalizar contrato</b>.</div></div>`
      : c.estado === 'Activo' && c.fin && diasParaVencer(c, hoyIso()) <= 60 ? `<div class="note-banner info mb-14">${icon('alert')}<div><b>Vence en ${diasParaVencer(c, hoyIso())} días</b> (${fdate(c.fin)}). Si se renueva, cargá la nueva fecha de fin con <b>Editar contrato</b>.</div></div>` : ''}
    ${c.revisarAumento && c.estado === 'Activo' ? `<div class="note-banner info mb-14">${icon('alert')}<div><b>Revisar aumento:</b> este contrato vino de Arcomercial sin "cada cuántos meses" o sin la fecha del próximo aumento. Confirmá la frecuencia y la próxima actualización con <b>Editar contrato</b> y guardá.</div></div>` : ''}
    <div class="kv-grid">
      ${kv('N° de contrato', esc(c.numero || '—'))}${kv('Estado', badgeEstado(c.estado))}
      ${kv('Inquilino', persona(c.tenantId))}${kv('Inquilino 2', persona(c.tenantId2))}
      ${corrientes.length ? kv('Cuenta corriente', corrientes.map((f) => linkRuta(rutaCuentaCorriente(d, f.id), `Cuenta de ${nombreCompleto(d.personas.find((p) => p.id === f.id))}`)).join(' · ')) : ''}
      ${kv(garIds.length > 1 ? 'Garantes' : 'Garante', garantesHtml)}${kv('Propietario', linkPropietario(d, c.ownerId))}
      ${c.destino ? kv('Destino', esc(c.destino)) : ''}${c.plazoMeses ? kv('Plazo', `${esc(c.plazoMeses)} meses`) : ''}
      ${kv('Inicio', fdate(c.inicio))}${kv('Fin', fdate(c.fin))}
      ${c.estado !== 'Activo' && c.finalizadoEl ? kv('Finalizado el', fdate(c.finalizadoEl)) : ''}
      ${c.reactivado ? kv('Reactivado', reactivadoTexto(d, c)) : ''}
      ${c.estado === 'Activo' && textoMesContrato(mesDelContrato(c, hoyIso().slice(0, 7))) ? kv('Mes del contrato', esc(textoMesContrato(mesDelContrato(c, hoyIso().slice(0, 7))).replace(/^mes/, 'Mes')) + ' (este mes)') : ''}
      ${kv('Alquiler actual', alquilerHtml(c, hoyIso()) + (c.moneda === 'USD' ? ' <span class="badge badge-info">Dólares</span>' : ''))}${kv('Depósito', c.deposito ? money(c.deposito, c.moneda) : '—')}
      ${kv('Actualización', sinAumento(c) ? 'Sin aumento' : `${esc(metodoLabel(c))} · cada ${c.frecuencia} meses`)}
      ${kv('Próxima actualización', fdate(c.proxAct) + (pendienteActualizacion(c, hoyIso()) ? ` <span class="badge badge-warn">${icon('alert')}Pendiente</span>` : ''))}
      ${kv('Expensas', c.expensas && c.expensas.aplica ? money(c.expensas.monto || 0, c.moneda) : 'No')}${kv('Servicios por mes', c.serviciosMes ? money(c.serviciosMes, c.moneda) : 'No')}${kv('Honorarios', esc(honorariosLabel(c.honorarios, c.moneda)))}
      ${kv(c.diaPagoDesde ? 'Días de pago' : 'Vence cada mes el día', pagoDias)}
      ${c.multaDiariaPct != null && c.multaDiariaPct !== '' ? kv('Multa diaria', `${esc(c.multaDiariaPct)}%`) : ''}
      ${c.primerMesFirma ? kv('Primer mes al firmar', esc(textoPrimerMesFirma(c.primerMesFirma))) : ''}
      ${c.serviciosACargo ? kv('Servicios a cargo del inquilino', esc(c.serviciosACargo)) : ''}
    </div>
    ${firmaFichaHtml(d, c)}
    ${c.obs ? `<div class="divider"></div><div class="kv-label">Observaciones</div><div class="mt-4">${esc(c.obs)}</div>` : ''}
    <div class="divider"></div>
    <div class="kv-label mb-8">Historial de aumentos</div>
    ${hist.length ? `<div class="table-wrap"><table><thead><tr><th>Rige desde</th><th class="num">Anterior</th><th class="num">Nuevo</th><th>Índice</th><th></th></tr></thead><tbody>
      ${hist.map((h, i) => `<tr><td class="tnum">${fdate(h.fecha)}</td><td class="num tnum">${money(h.anterior, c.moneda)}</td><td class="num tnum">${money(h.nuevo, c.moneda)}</td><td>${esc(h.indice)}</td>
        <td class="row-actions">${h.renovacion ? botonRenovacion(c, h) : `<button class="btn btn-sm" data-accion="nota-historial" data-id="${esc(c.id)}" data-i="${hist.length - 1 - i}">${icon('printer')}Nota</button>${i === 0 ? `<button class="btn btn-sm btn-ghost btn-danger" data-accion="deshacer-aumento" data-id="${esc(c.id)}">Deshacer</button>` : ''}`}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="page-sub">Todavía no hay aumentos registrados en este contrato.</div>'}
    ${entregaFichaHtml(d, c)}
    ${boletasFichaHtml(d, c)}`;
}

const botonRenovacion = (c, linea) => {
  const motivo = motivoNoDeshacerRenovacion(c, linea, perfilEnUso());
  return motivo ? porQueNo(motivo) : `<button class="btn btn-sm btn-ghost btn-danger" data-accion="deshacer-renovacion" data-id="${esc(c.id)}">Deshacer</button>`;
};

// Vuelven la fecha de fin, el alquiler y la próxima actualización de antes. Con meses renovados ya cobrados, no se puede.
async function deshacerRenovacionModal(d, id) {
  let c;
  let pagos;
  // como están ahora en el servidor, también los cobros que no se leen en pantalla
  const mirar = () => intentar(async () => { const h = await historiasContratosDelServidor([id]); c = h.contratos[0]; pagos = h.pagos; });
  if (!(await mirar()) || modalAbierto()) return;
  const linea = c?.historial?.at(-1);
  const motivo = !linea?.renovacion ? 'Esa renovación ya no está.' : motivoNoDeshacerRenovacion(c, linea, perfilEnUso());
  if (motivo) { aviso(motivo); return; }
  const cobrados = (fin) => mesesRenovadosCobrados(c, fin, pagos).map((p) => periodoLabel(p).toLowerCase()).join(', ');
  const sugerido = finAntesDeRenovar(linea);
  const quien = `${nombreCompleto(d.personas.find((x) => x.id === c.tenantId))} — contrato N° ${c.numero || '—'}`;
  const yaCobrados = cobrados(sugerido);
  if (linea.antes && yaCobrados) {
    abrirModal(`<div id="ventanaRenovacion"><div class="section-title mb-6">No se puede deshacer la renovación</div><div class="page-sub mb-12">${esc(quien)}</div>
      <div class="mb-12">Ya hay cobros de meses renovados: <b>${esc(yaCobrados)}</b>. Primero hay que deshacerlos en Cobranzas.</div>
      <div class="fila al-final"><button class="btn" data-cerrar>Cerrar</button></div></div>`);
    return;
  }
  const alquiler = linea.antes ? linea.antes.alquilerActual : linea.anterior;
  const box = abrirModal(`<div id="ventanaRenovacion"><div class="section-title mb-6">Deshacer renovación</div><div class="page-sub mb-12">${esc(quien)}</div>
    <div class="mb-12">El alquiler pasa de ${exacto(c.alquilerActual, c.moneda)} a <b>${exacto(alquiler, c.moneda)}</b>${linea.antes
    ? `, el fin del contrato de ${fdate(c.fin)} a <b>${fdate(sugerido)}</b> y la próxima actualización de ${fdate(c.proxAct)} a <b>${fdate(linea.antes.proxAct)}</b>.` : `. Hoy termina el ${fdate(c.fin)}.`}</div>
    ${linea.antes ? '' : `<div class="field"><label for="reFin">¿Cuándo terminaba antes de renovar?</label>${inputFecha('reFin', sugerido)}</div>
    <div class="cell-sub mb-12">Esta renovación es de antes de que se guardara. La próxima actualización queda como está (${fdate(c.proxAct)}): revisala en Editar contrato.</div>`}
    ${motivosHtml()}${botonesModal('Deshacer renovación', 'reOk')}</div>`);
  const ticket = ponerMotivos(box);
  const ok = box.querySelector('#reOk');
  ok.onclick = async () => {
    const fin = linea.antes ? sugerido : fecha('reFin');
    if (!fin || fin >= c.fin || fin < c.inicio) { aviso('Poné la fecha en que terminaba: después del inicio y antes del fin de ahora'); return; }
    ok.disabled = true;
    const visto = JSON.stringify([c.fin, c.alquilerActual, c.proxAct, c.historial]);
    const leido = await mirar();
    if (!ok.isConnected) return;
    ok.disabled = false;
    if (!leido) return;
    if (!c || JSON.stringify([c.fin, c.alquilerActual, c.proxAct, c.historial]) !== visto) { cerrarModal(); aviso('El contrato cambió, volvé a intentarlo.'); return; }
    if (cobrados(fin)) { aviso(`Ya hay cobros de meses renovados: ${cobrados(fin)}. Primero hay que deshacerlos en Cobranzas.`); return; }
    const antes = { fin: c.fin, alquilerActual: c.alquilerActual, proxAct: c.proxAct || '', historial: c.historial };
    ok.disabled = true;
    if (await intentar(() => actualizar('contratos', id, deshacerRenovacion(c, fin), 'renovacion-deshacer', ticket()), 'Renovación deshecha', () => intentar(() => actualizar('contratos', id, antes, 'renovacion-restaurar'), 'Renovación restaurada'))) cerrarModal();
    else ok.disabled = false;
  };
}

// Alta (sin id) o edición. `propiedadId` precarga la propiedad.
export function contratoModal(d, id, propiedadId, borrador) {
  const c = id ? d.contratos.find((x) => x.id === id)
    : { propertyId: propiedadId || '', inicio: hoyIso(), fin: finPorDefecto(hoyIso()), tipoAumento: 'ICL', frecuencia: 3, diaVencimiento: 10, honorarios: HONORARIOS_DEFAULT, expensas: { aplica: false } };
  const v = { ...c, ...(borrador || {}) };
  const disponibles = d.propiedades.filter((pr) => pr.estado !== 'Baja' && (!contratoVigente(d.contratos, pr.id) || pr.id === c.propertyId))
    .sort((a, b) => a.direccion.localeCompare(b.direccion));
  const selPersona = (idSel, valor, rol) => `<div class="fila">${comboPersona(idSel, d.personas, valor)}<button class="btn" type="button" data-nueva-persona="${idSel}" data-rol="${rol}">${icon('plus')}Nueva</button></div>`;
  const garIniciales = garantesDe(v);
  // cada garante adicional, con su tipo de garantía
  let garantesExtras = garIniciales.slice(1).map((gid) => ({ id: gid, garantia: garantiaDe(v, gid) }));
  const filaGaranteExtra = (idx, { id: valor, garantia }) => `<div class="field field-ancho" data-gar-extra="${idx}"><label for="ctGaranteExtra${idx}Buscar">Garante ${idx + 2}</label><div class="fila">${comboPersona(`ctGaranteExtra${idx}`, d.personas, valor)}<button class="btn" type="button" data-nueva-persona="ctGaranteExtra${idx}" data-rol="Garante">${icon('plus')}Nueva</button><button class="btn btn-ghost btn-danger" type="button" data-quitar-gar="${idx}" aria-label="Quitar garante ${idx + 2}">Quitar</button></div>${camposGarantia(garantia, `ctGarantiaExtra${idx}`)}</div>`;
  const h = v.honorarios || HONORARIOS_DEFAULT;
  // en un contrato ya creado, el empleado no cambia ni el propietario ni los honorarios
  const reservado = !!id && !esAdmin(perfilEnUso());
  const noEditar = reservado ? 'disabled' : '';
  // meses posibles para arrancar el control de deuda: los últimos 12 (y el que ya tenga, si es más viejo), nunca antes del inicio
  const deudaActual = id ? deudaDesde(c, hoyIso()) : null;
  let deudaPreferida = id ? (borrador?.deudaDesde || deudaActual) : null;
  const deudaInicial = id ? selectorDeuda(v.inicio, deudaPreferida, hoyIso()) : { opciones: [], valor: '' };
  const box = abrirModal(`
    <div class="section-title mb-4">${id ? 'Editar contrato N° ' + esc(c.numero || '') : 'Nuevo contrato'}</div>
    ${id ? `<div id="ctEstado" class="mb-10 mt-6">${badgeEstado(c.estado)}${c.estado === 'Activo' ? '' : `<div class="note-banner mt-8">${icon('alert')}<div>Contrato finalizado${c.finalizadoEl ? ` el ${isoATexto(c.finalizadoEl)}` : ''}. Guardar no lo reactiva</div></div>`}</div>` : ''}
    <div class="page-sub mb-14">${id ? 'El alquiler se puede corregir acá si se cargó mal. Un aumento se aplica desde Aumentos, para que quede en el historial.' : 'Para un contrato que ya viene corriendo, cargá el alquiler actual y la fecha de la próxima actualización.'}</div>
    <div class="form-grid mb-12">
      <div class="field field-ancho"><label for="ctProp">Propiedad</label><select id="ctProp" ${id ? 'disabled' : ''}><option value="">Elegir…</option>${disponibles.map((pr) => `<option value="${esc(pr.id)}" ${pr.id === v.propertyId ? 'selected' : ''}>${esc(pr.direccion)} — ${esc(pr.localidad)}</option>`).join('')}</select></div>
      <div class="field"><label>Propietario</label><input id="ctOwner" disabled><span class="cell-sub" id="ctOwnerNota"></span></div>
      <div class="field"><label for="ctNumero">N° de contrato</label><input id="ctNumero" value="${esc(v.numero || '')}" placeholder="Número interno"></div>
      <div class="field"><label for="ctTenantBuscar">Inquilino</label>${selPersona('ctTenant', v.tenantId, 'Inquilino')}</div>
      <div class="field"><label for="ctTenant2Buscar">Inquilino 2 (opcional)</label>${selPersona('ctTenant2', v.tenantId2, 'Inquilino')}</div>
      <div class="field"><label for="ctGaranteBuscar">Garante (opcional)</label>${selPersona('ctGarante', garIniciales[0] || '', 'Garante')}${camposGarantia(garantiaDe(v, garIniciales[0]), 'ctGarantia')}<button class="btn btn-sm btn-ghost mt-4" type="button" id="ctAgregarGarante" style="align-self:flex-start;">${icon('plus')}Agregar otro garante</button></div>
      <div class="field"><label for="ctDia">Vence cada mes el día</label><input type="number" id="ctDia" min="1" max="28" value="${v.diaVencimiento || 10}"></div>
      <div id="ctGarantesExtras" class="field-ancho" style="display:${garantesExtras.length ? 'grid' : 'none'}; grid-template-columns:1fr; gap:10px;">${garantesExtras.map((g, i) => filaGaranteExtra(i, g)).join('')}</div>
    </div>
    <div class="divider"></div>
    <div class="form-grid mb-12">
      <div class="field"><label for="ctInicio">Fecha de inicio</label>${inputFecha('ctInicio', v.inicio)}</div>
      <div class="field"><label for="ctFin">Fecha de fin</label>${inputFecha('ctFin', v.fin)}<span class="cell-sub">Vacío = 2 años desde el inicio</span></div>
      <div class="field"><label for="ctMoneda">Moneda</label><select id="ctMoneda"><option value="ARS" ${v.moneda !== 'USD' ? 'selected' : ''}>Pesos ($)</option><option value="USD" ${v.moneda === 'USD' ? 'selected' : ''}>Dólares (US$)</option></select></div>
      <div class="field"><label for="ctAlquiler">Alquiler actual</label><input type="number" id="ctAlquiler" min="0" step="any" value="${v.alquilerActual ?? ''}">${avisoRige(v)}<span class="cell-sub" id="ctRige" hidden></span></div>
      <div class="field"><label for="ctDeposito">Depósito</label><input type="number" id="ctDeposito" min="0" step="500" value="${v.deposito ?? ''}" placeholder="Opcional"></div>
      <div class="field"><label for="ctHonFirma">Honorarios de la firma</label><input type="number" id="ctHonFirma" min="0" step="any" value="${v.honorariosFirma ?? ''}" placeholder="Opcional" ${noEditar}><span class="cell-sub">${reservado ? 'Los cambia el administrador.' : 'Los paga el inquilino una sola vez, al firmar.'}</span></div>
      <div class="field"><label for="ctTipo">Tipo de aumento</label><select id="ctTipo">${TIPOS_AUMENTO.map(([k, l]) => `<option value="${k}" ${k === v.tipoAumento ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field" data-con-aumento><label for="ctPct">% fijo (solo si aplica)</label><input type="number" id="ctPct" min="0" step="0.5" value="${v.pctFijo ?? ''}"></div>
      <div class="field" data-con-aumento><label for="ctFrec">Cada cuántos meses</label><select id="ctFrec">${[3, 4, 6, 12, 24].map((n) => `<option value="${n}" ${n === Number(v.frecuencia) ? 'selected' : ''}>${n === 24 ? 'Cada 24 meses (sin aumento en un contrato de 2 años)' : `Cada ${n} meses`}</option>`).join('')}</select></div>
      <div class="field" data-con-aumento><label for="ctProx">Próxima actualización</label>${inputFecha('ctProx', v.proxAct)}<span class="cell-sub">Vacío = inicio + frecuencia</span></div>
      ${id ? `<div class="field"><label for="ctDeuda">Controlar deuda desde</label><select id="ctDeuda">${deudaInicial.opciones.map((m) => `<option value="${m}" ${m === deudaInicial.valor ? 'selected' : ''}>${periodoLabel(m)}</option>`).join('')}</select><span class="cell-sub">Desde ese mes, lo que no figure cobrado aparece en Deudores.</span></div>` : ''}
    </div>
    <div class="divider"></div>
    <div class="form-grid mb-12">
      <div class="field"><label class="fila al-centro"><input type="checkbox" id="ctExpAplica" ${v.expensas && v.expensas.aplica ? 'checked' : ''}> Paga expensas</label><input type="number" id="ctExpMonto" min="0" step="100" value="${(v.expensas && v.expensas.monto) || ''}" placeholder="Monto de expensas"></div>
      <div class="field"><label for="ctServ">Servicios por mes (opcional)</label><input type="number" id="ctServ" min="0" step="100" value="${v.serviciosMes || ''}" placeholder="Monto fijo que se suma cada mes"></div>
      <div class="field"><label for="ctHonTipo">Honorarios</label><div class="fila"><select id="ctHonTipo" ${noEditar}><option value="porcentaje" ${h.tipo === 'porcentaje' ? 'selected' : ''}>Porcentaje</option><option value="fijo" ${h.tipo === 'fijo' ? 'selected' : ''}>Monto fijo</option></select><input type="number" id="ctHonValor" min="0" step="0.5" value="${h.valor}" class="crece" ${noEditar}></div>${reservado ? '<span class="cell-sub">Los cambia el administrador.</span>' : ''}</div>
      <div class="field field-ancho"><label for="ctServCargo">Servicios a cargo del inquilino</label><input id="ctServCargo" value="${esc(v.serviciosACargo || '')}" placeholder="Ej: luz, gas, agua y tasas municipales"></div>
      <div class="field field-ancho"><label for="ctObs">Observaciones</label><input id="ctObs" value="${esc(v.obs || '')}" placeholder="Opcional"></div>
    </div>
    ${botonesModal(id ? 'Guardar cambios' : 'Crear contrato', 'ctGuardar')}`, true);

  const propSel = box.querySelector('#ctProp');
  const pintarOwner = () => {
    const pr = d.propiedades.find((x) => x.id === propSel.value);
    const dueno = reservado ? c.ownerId : pr?.ownerId;
    const o = dueno && d.personas.find((x) => x.id === dueno);
    box.querySelector('#ctOwner').value = o ? nombreCompleto(o) : '';
    box.querySelector('#ctOwnerNota').textContent = reservado && pr && (pr.ownerId || null) !== (c.ownerId || null)
      ? 'Es distinto del dueño de la propiedad: el propietario del contrato lo actualiza el administrador.' : '';
  };
  propSel.addEventListener('change', pintarOwner);
  pintarOwner();

  // fin a 2 años: se completa solo mientras no lo toquen a mano
  const finEl = box.querySelector('#ctFin');
  let finAuto = !id && (!v.fin || v.fin === finPorDefecto(v.inicio || ''));
  finEl.addEventListener('input', () => { finAuto = !finEl.value.trim(); });
  const deudaSel = box.querySelector('#ctDeuda');
  if (deudaSel) deudaSel.addEventListener('change', () => { deudaPreferida = deudaSel.value; });
  const pintarDeuda = () => {
    if (!deudaSel) return;
    const { opciones, valor } = selectorDeuda(fecha('ctInicio') || c.inicio, deudaPreferida, hoyIso());
    deudaSel.innerHTML = opciones.map((m) => `<option value="${m}" ${m === valor ? 'selected' : ''}>${periodoLabel(m)}</option>`).join('');
  };
  const alCambiarInicio = () => {
    const ini = fecha('ctInicio');
    if (finAuto && ini) ponerFecha('ctFin', finPorDefecto(ini));
    pintarDeuda();
  };
  box.querySelector('#ctInicio').addEventListener('input', alCambiarInicio);
  box.querySelector('#ctInicio').addEventListener('change', alCambiarInicio);

  const leerGarantia = (idCampo) => ({ tipo: campo(idCampo + 'Tipo'), detalle: campo(idCampo + 'Detalle') });
  const leerExtras = () => [...box.querySelectorAll('#ctGarantesExtras [data-gar-extra]')]
    .map((el) => ({ id: campo(`ctGaranteExtra${el.dataset.garExtra}`), garantia: leerGarantia(`ctGarantiaExtra${el.dataset.garExtra}`) }));
  const leerGarantes = () => {
    const filas = [{ id: campo('ctGarante'), garantia: leerGarantia('ctGarantia') }, ...leerExtras()];
    return { ...normalizarGarantes(filas.map((f) => f.id)), garantias: normalizarGarantias(filas.map((f) => ({ personaId: f.id, ...f.garantia }))) };
  };

  const leer = () => {
    const { guarantorIds, guarantorId, garantias } = leerGarantes();
    return {
      propertyId: campo('ctProp'), numero: campo('ctNumero'), tenantId: campo('ctTenant'), tenantId2: campo('ctTenant2') || null,
      guarantorId, guarantorIds, garantias, serviciosACargo: campo('ctServCargo'), diaVencimiento: Math.min(28, Math.max(1, numero('ctDia') || 10)),
      inicio: fecha('ctInicio'), fin: fecha('ctFin'), alquilerActual: numero('ctAlquiler'), deposito: numero('ctDeposito') || null,
      // en blanco, un contrato de antes sigue sin el dato: su depósito no pasa a figurar como pendiente
      ...(campo('ctHonFirma') || typeof c.honorariosFirma === 'number' ? { honorariosFirma: Math.max(0, numero('ctHonFirma')) } : {}),
      tipoAumento: campo('ctTipo'), pctFijo: numero('ctPct') || null, frecuencia: Number(campo('ctFrec')), proxAct: fecha('ctProx'),
      expensas: { aplica: tildado('ctExpAplica'), monto: numero('ctExpMonto') }, serviciosMes: numero('ctServ'), honorarios: { tipo: campo('ctHonTipo'), valor: numero('ctHonValor') },
      obs: campo('ctObs'), revisarAumento: false, moneda: campo('ctMoneda') || 'ARS',
    };
  };

  const repintarExtras = () => {
    const cont = box.querySelector('#ctGarantesExtras');
    cont.style.display = garantesExtras.length ? 'grid' : 'none';
    cont.innerHTML = garantesExtras.map((g, i) => filaGaranteExtra(i, g)).join('');
    prepararCampos(cont);
    conectarBotonesPersona(cont);
    cont.querySelectorAll('[data-quitar-gar]').forEach((b) => {
      b.onclick = () => {
        const actuales = leerExtras();
        actuales.splice(Number(b.dataset.quitarGar), 1);
        garantesExtras = actuales;
        repintarExtras();
      };
    });
  };
  box.querySelector('#ctAgregarGarante').onclick = () => {
    garantesExtras = [...leerExtras(), { id: '', garantia: null }];
    repintarExtras();
  };

  // al renovar (o corregir el alquiler de un contrato renovado) se dice desde qué mes rige
  const pintarRige = () => {
    const a = id ? avisoRenovacion(c, { fin: fecha('ctFin'), alquilerActual: numero('ctAlquiler') }, hoyIso()) : null;
    const mes = (p) => periodoLabel(p).toLowerCase();
    box.querySelector('#ctRige').hidden = !a;
    box.querySelector('#ctRige').textContent = !a ? '' : `El alquiler nuevo rige desde ${mes(a.desde)}. ${a.aumentoDesde
      ? `Ojo: hay un aumento cargado desde ${mes(a.aumentoDesde)}: revisalo en Aumentos.` : 'Los meses anteriores conservan su importe.'}`;
  };
  ['#ctFin', '#ctAlquiler'].forEach((sel) => ['input', 'change'].forEach((ev) => box.querySelector(sel).addEventListener(ev, pintarRige)));
  pintarRige();

  // un contrato "Sin aumento" no tiene porcentaje, frecuencia ni próxima actualización
  const tipoSel = box.querySelector('#ctTipo');
  const pintarAumento = () => box.querySelectorAll('[data-con-aumento]').forEach((el) => { el.style.display = sinAumento({ tipoAumento: tipoSel.value }) ? 'none' : ''; });
  tipoSel.addEventListener('change', pintarAumento);
  pintarAumento();

  // persona nueva sin perder lo cargado (conservando todos los garantes)
  function conectarBotonesPersona(raiz) {
    raiz.querySelectorAll('[data-nueva-persona]').forEach((b) => {
      b.onclick = () => {
        const borr = { ...leer(), ...(deudaPreferida ? { deudaDesde: deudaPreferida } : {}) };
        const destino = b.dataset.nuevaPersona;
        // el tipo de garantía elegido en esa fila queda para la persona nueva
        const suGarantia = destino.startsWith('ctGarante') ? leerGarantia(destino.replace('ctGarante', 'ctGarantia')) : null;
        personaModal(d, null, (nueva) => {
          const sig = { ...borr };
          if (suGarantia) sig.garantias = normalizarGarantias([...(borr.garantias || []), { personaId: nueva, ...suGarantia }]);
          if (destino === 'ctTenant') sig.tenantId = nueva;
          else if (destino === 'ctTenant2') sig.tenantId2 = nueva;
          else if (destino === 'ctGarante') {
            const { guarantorIds, guarantorId } = normalizarGarantes([nueva, ...(borr.guarantorIds || []).slice(1)]);
            sig.guarantorIds = guarantorIds; sig.guarantorId = guarantorId;
          } else if (destino.startsWith('ctGaranteExtra')) {
            const idx = Number(destino.slice('ctGaranteExtra'.length));
            const lista = [borr.guarantorId || '', ...(borr.guarantorIds || []).slice(1)];
            lista[idx + 1] = nueva;
            const { guarantorIds, guarantorId } = normalizarGarantes(lista);
            sig.guarantorIds = guarantorIds; sig.guarantorId = guarantorId;
          }
          setTimeout(() => contratoModal(d, id, propiedadId, sig), 300);
        }, b.dataset.rol);
        siSeCancela(() => contratoModal(d, id, propiedadId, borr));
      };
    });
  }
  conectarBotonesPersona(box);
  if (borrador) marcarConDatos();
  if (garantesExtras.length) repintarExtras();

  const guardarBtn = box.querySelector('#ctGuardar');
  guardarBtn.onclick = async () => {
    if (guardarBtn.disabled) return;
    const x = leer();
    if (!id) x.propertyId = campo('ctProp');
    else x.propertyId = c.propertyId;
    const pr = d.propiedades.find((p) => p.id === x.propertyId);
    if (!pr) { aviso('Elegí la propiedad'); return; }
    if (sinAumento(x)) x.proxAct = '';
    if (!x.tenantId) { aviso('Elegí el inquilino (o crealo con "Nueva")'); return; }
    if ([x.inicio, x.fin, x.proxAct].includes(null)) { aviso('Hay una fecha mal escrita: usá dd/mm/aaaa (ej: 01/09/2025)'); return; }
    if (x.inicio && !x.fin) x.fin = finPorDefecto(x.inicio);
    if (!x.inicio || !x.fin || x.fin <= x.inicio) { aviso('Revisá las fechas de inicio y fin'); return; }
    if (x.alquilerActual <= 0) { aviso('Cargá el alquiler actual'); return; }
    if (x.tipoAumento === 'Fijo' && !x.pctFijo) { aviso('Cargá el % fijo de aumento'); return; }
    if (x.numero && d.contratos.some((o) => o.id !== id && o.numero === x.numero)) { aviso('Ya existe otro contrato con el N° ' + x.numero); return; }
    if (!(x.honorarios.valor >= 0)) { aviso('Revisá los honorarios'); return; }
    // pasar a 24 meses sin tocar la fecha: el próximo aumento se recalcula desde el inicio (cae al terminar el contrato)
    if (id && x.frecuencia === 24 && Number(c.frecuencia) !== 24 && x.proxAct === c.proxAct) x.proxAct = '';
    // al dejar de ser "Sin aumento", la fecha vacía se completa con la primera desde hoy
    if (!x.proxAct && !sinAumento(x)) x.proxAct = id && sinAumento(c) ? proximaDesde(x.inicio, x.frecuencia, hoyIso()) : addMonths(x.inicio, x.frecuencia);
    if (reservado) { delete x.honorarios; delete x.honorariosFirma; }
    else x.ownerId = id ? pr.ownerId || c.ownerId || null : pr.ownerId ?? null;
    // una renovación queda en el historial, con lo que hace falta para deshacerla
    const historial = id ? historialAlEditar(c, x, hoyIso()) : null;
    const antes = historial && historial.length > (c.historial || []).length
      ? { fin: c.fin, alquilerActual: c.alquilerActual, proxAct: c.proxAct || '', historial: c.historial || [] } : null;
    if (historial) x.historial = historial;
    // en una edición el monto solo se corrige (un aumento se carga desde Aumentos, para que quede en el historial)
    if (id && x.alquilerActual === c.alquilerActual) delete x.alquilerActual;
    const deudaElegida = id ? campo('ctDeuda') : '';
    if (id && deudaElegida && deudaElegida >= x.inicio.slice(0, 7) && deudaElegida !== deudaActual) x.deudaDesde = deudaElegida;
    const cambiaMoneda = !!id && x.moneda !== (c.moneda || 'ARS');
    if (id && !cambiaMoneda) delete x.moneda;
    const datosC = id ? x : { ...x, alquilerInicial: x.alquilerActual, historial: [], estado: 'Activo' };
    let nuevoId = id;
    guardarBtn.disabled = true;
    if (cambiaMoneda) {
      let historia;
      try {
        historia = await historiasContratosDelServidor([id]);
      } catch (e) {
        console.error(e);
        if (!guardarBtn.isConnected || !modalAbierto()) return;
        aviso('No se pudo revisar si el contrato tiene historia. Revisá la conexión e intentá de nuevo.');
        guardarBtn.disabled = false;
        return;
      }
      if (!guardarBtn.isConnected || !modalAbierto()) return;
      const actual = historia.contratos[0] || c;
      const nuevasLineas = historial ? historial.slice((c.historial || []).length) : [];
      const paraRevisar = nuevasLineas.length ? { ...actual, historial: [...(actual.historial || []), ...nuevasLineas] } : actual;
      const motivo = motivoNoCambiarMoneda(paraRevisar, x.moneda, historia);
      if (motivo) {
        aviso(motivo);
        guardarBtn.disabled = false;
        return;
      }
    }
    const ok = await intentar(async () => {
      // el inquilino y todos los garantes quedan con su rol en Personas
      const roles = [[x.tenantId, 'Inquilino'], [x.tenantId2, 'Inquilino'], ...garantesDe(x).map((gid) => [gid, 'Garante'])].filter(([pid]) => pid);
      nuevoId = await guardar('contratos', id, datosC, { roles, ...(antes ? { ticket: 'contrato-renovar' } : {}) });
    }, id ? 'Contrato actualizado' : 'Contrato creado', antes && (() => intentar(() => actualizar('contratos', id, antes, 'renovacion-deshacer'), 'Renovación deshecha')));
    if (ok) { cerrarModal(); if (!id) navegar(`/propiedades/${x.propertyId}?tab=contrato`); }
    else guardarBtn.disabled = false;
  };
}

export const acciones = {
  'nuevo-contrato': ({ d, ds }) => contratoModal(d, null, ds.propiedad),
  'editar-contrato': ({ d, ds }) => contratoModal(d, ds.id),
  'borrar-contrato': async ({ d, ds }) => {
    const c = d.contratos.find((x) => x.id === ds.id);
    if (!esAdmin(perfilEnUso())) return;
    let conCobros = true;
    if (!(await intentar(async () => { conCobros = await tieneCobros(c.id); }))) return;
    if (conCobros) { aviso('Este contrato tiene cobros registrados: no se puede borrar. Usá "Finalizar contrato".'); return; }
    let conHistoria, conArreglos, conBoletas;
    try {
      conHistoria = await contratoConHistoria(c.id);
      conArreglos = !conHistoria && await contratoConArreglos(c.id);
      conBoletas = !conHistoria && !conArreglos && await contratoConBoletas(c.id);
    } catch (e) {
      console.error(e); aviso('No se pudo revisar si el contrato tiene historia. Intentá de nuevo.'); return;
    }
    if (conHistoria || conArreglos || conBoletas) {
      const que = conHistoria ? 'gastos o movimientos registrados' : conArreglos ? 'arreglos registrados' : 'boletas registradas';
      aviso(`Este contrato tiene ${que}: no se puede borrar.${c.estado === 'Activo' ? ' Usá "Finalizar contrato".' : ''}`);
      return;
    }
    const pr = d.propiedades.find((x) => x.id === c.propertyId);
    confirmar(`¿Borrar el contrato N° ${c.numero || ''}${pr ? ' de ' + pr.direccion : ''}? Usalo solo si se cargó por error.`, async () => {
      const { id, ...copia } = c;
      const ok = await intentar(() => borrar('contratos', c.id), 'Contrato borrado', () => intentar(() => restaurarContrato(c.id, copia), 'Contrato recuperado'));
      if (ok && pr) navegar(`/propiedades/${pr.id}`);
    });
  },
  'deshacer-aumento': ({ d, ds }) => {
    const c = d.contratos.find((x) => x.id === ds.id);
    const cambios = deshacerUltimoAumento(c);
    if (!cambios) return;
    const ultimo = c.historial[c.historial.length - 1];
    confirmar(`¿Deshacer el aumento del ${fdate(ultimo.fecha)} (${money(ultimo.anterior, c.moneda)} → ${money(ultimo.nuevo, c.moneda)})? El alquiler vuelve a ${money(ultimo.anterior, c.moneda)} y el contrato queda otra vez para actualizar desde el ${fdate(ultimo.fecha)}.`, (ticket) => {
      const prev = { alquilerActual: c.alquilerActual, proxAct: c.proxAct, historial: c.historial };
      intentar(() => actualizar('contratos', c.id, cambios, 'aumento-deshacer', ticket), 'Aumento deshecho', () => intentar(() => actualizar('contratos', c.id, prev, 'aumento-restaurar'), 'Aumento restaurado'));
    }, { conMotivo: true });
  },
  'deshacer-renovacion': ({ d, ds }) => deshacerRenovacionModal(d, ds.id),
  'nota-historial': ({ d, ds }) => {
    const c = d.contratos.find((x) => x.id === ds.id);
    const linea = c.historial[Number(ds.i)];
    if (linea && !linea.renovacion) imprimirNotaAumento(d, c, linea);
  },
};
