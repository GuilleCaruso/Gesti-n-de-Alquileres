// Renderizado HTML de los 6 pasos del asistente "Entrada" y de sus bloques de revisión / comparación.
import { esc, exacto, fdate, leerFecha, money, periodoLabel } from '../../domain/formato.js';
import { contratoVigente, nombreCompleto } from '../../domain/consultas.js';
import { fechaHoraArgentina } from '../../domain/hoy.js';
import { HONORARIOS_DEFAULT, honorariosLabel, sinAumento } from '../../domain/negocio.js';
import { esAdmin } from '../../domain/permisos.js';
import {
  buscarPersonaPorDni,
  cambiosEnExistentes,
  datosEfectivosPersona,
  datosEfectivosPropiedad,
  DESTINOS_SUGERIDOS,
  ESTADOS_ENTRADA,
  mesesPrimerMesFirma,
  PASOS_ENTRADA,
  revisarEntrada,
  textoPrimerMesFirma,
  TIPOS_PROPIEDAD,
  TRATAMIENTOS,
} from '../../domain/entrada.js';
import { importesAlFirmar, mesesDeImporte } from '../../domain/firma.js';
import { comboPersona, comboPropiedad, inputFecha } from '../campos.js';
import { textoGarantia } from '../../domain/caratula.js';
import { botonVolver } from '../enlaces.js';
import { icon } from '../icons.js';
import { camposGarantia } from './caratula.js';
import { metodoLabel, TIPOS_AUMENTO } from './contratos.js';

const fechaSegura = (v) => { const iso = leerFecha(v); return iso ? fdate(iso) : esc(v || '—'); };

export function badgeEstadoEntrada(estado) {
  const mapa = { borrador: 'neutral', para_confirmar: 'warn', confirmada: 'ok', descartada: 'danger' };
  return `<span class="badge badge-${mapa[estado] || 'neutral'}">${esc(ESTADOS_ENTRADA[estado] || estado || '—')}</span>`;
}

export function avisoDniHtml(personas, slot, prefijo, soloLectura) {
  if (soloLectura || slot.modo !== 'nueva') return '';
  const coincidencia = buscarPersonaPorDni(personas, slot.datos?.dni);
  if (!coincidencia) return '';
  const roles = (coincidencia.roles || []).join(', ') || 'sin rol';
  return `<div class="note-banner info ent-dni-aviso mt-6">${icon('alert')}<div class="crece">Ya existe <b>${esc(nombreCompleto(coincidencia))}</b> con ese DNI (${esc(roles)}).</div><button type="button" class="btn btn-sm btn-primary" data-usar-persona="${esc(coincidencia.id)}" data-slot="${esc(prefijo)}">Usar esta persona</button></div>`;
}

function bloquePersona({ prefijo, titulo, slot, personas, soloLectura, pedirDomicilio, puedeQuitar = false, indice = 0, extra = '' }) {
  const dis = soloLectura ? 'disabled' : '';
  const d = datosEfectivosPersona(slot, personas);
  const mostrarCampos = slot.modo === 'nueva' || !!slot.id;
  const existente = slot.modo === 'existente' && slot.id ? personas.find((x) => x.id === slot.id) : null;
  return `
    <div class="card card-pad ent-bloque" data-persona-bloque="${esc(prefijo)}">
      <div class="ent-bloque-head">
        <div class="section-title">${esc(titulo)}</div>
        <div class="fila envuelve al-centro">
          ${soloLectura ? `<span class="badge badge-neutral">${slot.modo === 'existente' ? 'Existente' : 'Nueva'}</span>` : `
            <div class="pill-row">
              <button type="button" class="pill ${slot.modo === 'nueva' ? 'active' : ''}" data-modo-persona="${esc(prefijo)}" data-modo="nueva">Nueva</button>
              <button type="button" class="pill ${slot.modo === 'existente' ? 'active' : ''}" data-modo-persona="${esc(prefijo)}" data-modo="existente">Elegir existente</button>
            </div>
            ${puedeQuitar ? `<button type="button" class="btn btn-sm btn-ghost btn-danger" data-quitar-persona="${esc(prefijo)}" data-idx="${indice}">Quitar</button>` : ''}`}
        </div>
      </div>
      ${slot.modo === 'existente' ? `
        <div class="field mb-12">
          <label for="${esc(prefijo)}SelBuscar">Persona ya cargada</label>
          ${soloLectura
            ? `<input value="${esc(existente ? nombreCompleto(existente) : nombreCompleto(d))}" disabled>`
            : comboPersona(`${prefijo}Sel`, personas, slot.id, 'Buscar persona por nombre, apellido o DNI…')}
          ${!soloLectura && slot.id ? '<span class="cell-sub">Si completás o corregís algún campo acá, se actualiza en Personas recién al confirmar.</span>' : ''}
        </div>` : ''}
      ${mostrarCampos ? `
        <div class="form-grid">
          <div class="field"><label for="${esc(prefijo)}Nombre">Nombre *</label><input id="${esc(prefijo)}Nombre" data-ent-campo="${esc(prefijo)}.nombre" value="${esc(d.nombre || '')}" ${dis}></div>
          <div class="field"><label for="${esc(prefijo)}Apellido">Apellido *</label><input id="${esc(prefijo)}Apellido" data-ent-campo="${esc(prefijo)}.apellido" value="${esc(d.apellido || '')}" ${dis}></div>
          <div class="field">
            <label for="${esc(prefijo)}Dni">DNI</label>
            <input id="${esc(prefijo)}Dni" data-ent-campo="${esc(prefijo)}.dni" data-dni-slot="${esc(prefijo)}" value="${esc(d.dni || '')}" placeholder="Ej: 30.123.456" ${dis}>
            <div data-dni-aviso="${esc(prefijo)}">${avisoDniHtml(personas, slot, prefijo, soloLectura)}</div>
          </div>
          <div class="field"><label for="${esc(prefijo)}Cuit">CUIT / CUIL</label><input id="${esc(prefijo)}Cuit" data-ent-campo="${esc(prefijo)}.cuit" value="${esc(d.cuit || '')}" placeholder="Opcional" ${dis}></div>
          <div class="form-grid-3 field-ancho">
            <div class="field"><label for="${esc(prefijo)}Trat">Tratamiento</label><select id="${esc(prefijo)}Trat" data-ent-campo="${esc(prefijo)}.tratamiento" ${dis}><option value="">—</option>${TRATAMIENTOS.map((t) => `<option value="${t}" ${d.tratamiento === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
            <div class="field"><label for="${esc(prefijo)}Nac">Nacionalidad</label><input id="${esc(prefijo)}Nac" data-ent-campo="${esc(prefijo)}.nacionalidad" value="${esc(d.nacionalidad || '')}" placeholder="Ej: Argentina" ${dis}></div>
            <div class="field"><label for="${esc(prefijo)}EstCiv">Estado civil</label><input id="${esc(prefijo)}EstCiv" data-ent-campo="${esc(prefijo)}.estadoCivil" value="${esc(d.estadoCivil || '')}" placeholder="Ej: Soltero/a" ${dis}></div>
          </div>
          <div class="field"><label for="${esc(prefijo)}Tel">Teléfono / WhatsApp</label><input id="${esc(prefijo)}Tel" data-ent-campo="${esc(prefijo)}.telefono" value="${esc(d.telefono || '')}" placeholder="Ej: 11 2233-4455" ${dis}></div>
          <div class="field"><label for="${esc(prefijo)}Email">Email</label><input id="${esc(prefijo)}Email" data-ent-campo="${esc(prefijo)}.email" value="${esc(d.email || '')}" placeholder="Opcional" ${dis}></div>
          <div class="field field-ancho">
            <label for="${esc(prefijo)}Dom">Domicilio${pedirDomicilio ? ' (para el contrato)' : ''}</label>
            <input id="${esc(prefijo)}Dom" data-ent-campo="${esc(prefijo)}.domicilio" value="${esc(d.domicilio || '')}" placeholder="${pedirDomicilio ? 'Domicilio real para el contrato' : 'Opcional'}" ${dis}>
          </div>
        </div>` : '<div class="cell-sub">Elegí una persona de la lista para ver y completar sus datos.</div>'}
      ${extra}
    </div>`;
}

function paso1Propiedad(borrador, d, soloLectura) {
  const pr = borrador.propiedad;
  const pd = datosEfectivosPropiedad(pr, d.propiedades);
  const dis = soloLectura ? 'disabled' : '';
  const disponibles = d.propiedades.filter((x) => x.estado !== 'Baja');
  const activo = pr.modo === 'existente' && pr.id ? contratoVigente(d.contratos, pr.id) : null;
  const mostrarCampos = pr.modo === 'nueva' || !!pr.id;
  const existente = pr.modo === 'existente' && pr.id ? d.propiedades.find((x) => x.id === pr.id) : null;
  return `
    <div class="card card-pad ent-bloque">
      <div class="ent-bloque-head">
        <div>
          <div class="section-title">1. Propiedad</div>
          <div class="cell-sub">Elegí una propiedad ya cargada o escribí los datos de una nueva.</div>
        </div>
        ${soloLectura ? `<span class="badge badge-neutral">${pr.modo === 'existente' ? 'Existente' : 'Nueva'}</span>` : `
          <div class="pill-row">
            <button type="button" class="pill ${pr.modo === 'nueva' ? 'active' : ''}" data-modo-prop="nueva">Nueva</button>
            <button type="button" class="pill ${pr.modo === 'existente' ? 'active' : ''}" data-modo-prop="existente">Elegir existente</button>
          </div>`}
      </div>
      ${pr.modo === 'existente' ? `
        <div class="field mb-12">
          <label for="entP1PropBuscar">Propiedad ya cargada</label>
          ${soloLectura
            ? `<input value="${esc(existente ? `${existente.direccion} — ${existente.localidad}` : pd.direccion || '—')}" disabled>`
            : comboPropiedad('entP1Prop', disponibles, d.personas, pr.id)}
          ${activo ? `<div class="note-banner mt-8">${icon('alert')}<div>Esta propiedad ya tiene el contrato activo <b>N° ${esc(activo.numero || '—')}</b>. No se puede confirmar un alquiler nuevo sobre ella hasta finalizar el actual.</div></div>` : ''}
          ${!soloLectura && pr.id && !activo ? '<span class="cell-sub">Si completás o corregís datos acá, se aplican a la propiedad recién al confirmar.</span>' : ''}
        </div>` : ''}
      ${mostrarCampos ? `
        <div class="form-grid">
          <div class="field"><label for="entP1Tipo">Tipo *</label><select id="entP1Tipo" data-ent-campo="propiedad.tipo" ${dis}>${TIPOS_PROPIEDAD.map((t) => `<option ${t === pd.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="field"><label for="entP1Dir">Dirección *</label><input id="entP1Dir" data-ent-campo="propiedad.direccion" value="${esc(pd.direccion || '')}" placeholder="Ej: Los Robles 420, 1°B" ${dis}></div>
          <div class="field"><label for="entP1Loc">Localidad *</label><input id="entP1Loc" data-ent-campo="propiedad.localidad" value="${esc(pd.localidad || '')}" placeholder="Ej: Paso del Rey" ${dis}></div>
          <div class="field"><label for="entP1Partido">Partido (para el contrato)</label><input id="entP1Partido" data-ent-campo="propiedad.partido" value="${esc(pd.partido || '')}" placeholder="Ej: Moreno" ${dis}></div>
          <div class="field"><label for="entP1Amb">Ambientes</label><input type="number" id="entP1Amb" data-ent-campo="propiedad.ambientes" min="0" value="${pd.ambientes ?? ''}" ${dis}></div>
          <div class="field"><label for="entP1Dorm">Dormitorios</label><input type="number" id="entP1Dorm" data-ent-campo="propiedad.dormitorios" min="0" value="${pd.dormitorios ?? ''}" ${dis}></div>
          <div class="field"><label for="entP1Banos">Baños</label><input type="number" id="entP1Banos" data-ent-campo="propiedad.banos" min="0" value="${pd.banos ?? ''}" ${dis}></div>
          <div class="field"><label for="entP1M2">Superficie (m²)</label><input type="number" id="entP1M2" data-ent-campo="propiedad.m2" min="0" value="${pd.m2 ?? ''}" ${dis}></div>
          <div class="field"><label for="entP1Gas">Cuenta de gas</label><input id="entP1Gas" data-ent-campo="propiedad.nroGas" value="${esc(pd.nroGas || '')}" placeholder="Opcional" ${dis}></div>
          <div class="field"><label for="entP1Luz">Cuenta de luz</label><input id="entP1Luz" data-ent-campo="propiedad.nroLuz" value="${esc(pd.nroLuz || '')}" placeholder="Opcional" ${dis}></div>
          <div class="field"><label for="entP1Agua">Cuenta de agua</label><input id="entP1Agua" data-ent-campo="propiedad.nroAgua" value="${esc(pd.nroAgua || '')}" placeholder="Opcional" ${dis}></div>
          <div class="field"><label for="entP1Muni">Partida municipal</label><input id="entP1Muni" data-ent-campo="propiedad.nroMunicipal" value="${esc(pd.nroMunicipal || '')}" placeholder="Opcional" ${dis}></div>
        </div>
        <div class="mb-14 fila aire envuelve mt-14">
          ${[['cochera', 'Cochera'], ['patio', 'Patio'], ['terraza', 'Terraza'], ['balcon', 'Balcón']]
            .map(([k, l]) => `<label class="fuerte fila al-centro"><input type="checkbox" id="entP1_${k}" data-ent-campo="propiedad.${k}" ${pd[k] ? 'checked' : ''} ${dis}> ${l}</label>`).join('')}
        </div>
        <div class="form-grid">
          <div class="field field-ancho"><label for="entP1Desc">Descripción para el contrato</label><textarea id="entP1Desc" data-ent-campo="propiedad.descripcionContrato" rows="3" placeholder="Ej: un dúplex que consta en planta baja de living-comedor y cocina, y en planta alta de 2 dormitorios y baño" ${dis}>${esc(pd.descripcionContrato || '')}</textarea></div>
          <div class="field field-ancho"><label for="entP1Inst">Instalaciones (para el contrato)</label><textarea id="entP1Inst" data-ent-campo="propiedad.instalaciones" rows="3" placeholder="Ej: agua de motor, pozo negro, instalación de luz" ${dis}>${esc(pd.instalaciones || '')}</textarea></div>
          <div class="field field-ancho"><label for="entP1Obs">Observaciones</label><input id="entP1Obs" data-ent-campo="propiedad.obs" value="${esc(pd.obs || '')}" placeholder="Opcional" ${dis}></div>
        </div>` : '<div class="cell-sub">Elegí una propiedad de la lista para ver y completar sus datos.</div>'}
    </div>`;
}

function paso2Propietario(borrador, d, soloLectura) {
  return bloquePersona({
    prefijo: 'p2',
    titulo: '2. Propietario',
    slot: borrador.propietario,
    personas: d.personas,
    soloLectura,
    pedirDomicilio: true,
  });
}

function paso3Inquilinos(borrador, d, soloLectura) {
  const lista = borrador.inquilinos || [];
  return `
    ${lista.map((inq, i) => bloquePersona({
      prefijo: `p3_${i}`,
      titulo: lista.length > 1 ? `Inquilino ${i + 1}` : '3. Inquilino',
      slot: inq,
      personas: d.personas,
      soloLectura,
      pedirDomicilio: false,
      puedeQuitar: lista.length > 1,
      indice: i,
    })).join('')}
    ${!soloLectura && lista.length < 2 ? `<div class="mt-12"><button type="button" class="btn" id="entAgregarInquilino">${icon('plus')}Agregar segundo inquilino</button></div>` : ''}`;
}

function paso4Garantes(borrador, d, soloLectura) {
  const lista = borrador.garantes || [];
  return `
    ${lista.length ? lista.map((g, i) => bloquePersona({
      extra: `<div class="field mt-12"><label for="p4_${i}GarantiaTipo">Tipo de garantía (opcional)</label>${camposGarantia(g.garantia, `p4_${i}Garantia`, (k) => `data-ent-campo="p4_${i}.garantia.${k}" ${soloLectura ? 'disabled' : ''}`)}</div>`,
      prefijo: `p4_${i}`,
      titulo: `Garante ${i + 1}`,
      slot: g,
      personas: d.personas,
      soloLectura,
      pedirDomicilio: true,
      puedeQuitar: true,
      indice: i,
    })).join('') : `
      <div class="card card-pad ent-bloque">
        <div class="section-title">4. Garantes</div>
        <div class="page-sub mt-4">Todavía no cargaste ningún garante. Podés agregar uno o más ahora, o seguir y completarlos después (para el contrato hace falta al menos uno).</div>
      </div>`}
    ${!soloLectura ? `<div class="mt-12"><button type="button" class="btn" id="entAgregarGarante">${icon('plus')}Agregar garante</button></div>` : ''}`;
}

// Un importe que también se puede escribir en meses de alquiler.
export const mesesMostrados = (c, k) => c[k + 'Meses'] ?? (mesesDeImporte(c[k], c.alquiler) || '');
const enMeses = (k, nombre, id, c, dis) => `<div class="field"><label for="${id}">${nombre}</label><div class="fila">
          <input id="${id}Meses" inputmode="decimal" data-ent-campo="condiciones.${k}Meses" value="${String(mesesMostrados(c, k)).replace('.', ',')}" class="ent-meses" aria-label="${nombre}, en meses de alquiler" ${dis}><span class="cell-sub">meses</span>
          <input type="number" id="${id}" data-ent-campo="condiciones.${k}" min="0" step="any" value="${c[k] ?? ''}" class="crece" placeholder="Importe" ${dis}></div></div>`;
export const totalFirmaHtml = (c) => { const t = importesAlFirmar(c); return `<b>${exacto(t.total, c.moneda)}</b>${t.mes ? `<div class="cell-sub">con ${exacto(t.mes, c.moneda)} del primer mes</div>` : ''}`; };

function paso5Condiciones(borrador, soloLectura) {
  const c = borrador.condiciones;
  const dis = soloLectura ? 'disabled' : '';
  const h = c.honorarios || HONORARIOS_DEFAULT;
  const esSinAumento = sinAumento(c);
  const esFijo = c.tipoAumento === 'Fijo';
  return `
    <div class="card card-pad ent-bloque">
      <div class="section-title mb-4">5. Condiciones del alquiler</div>
      <div class="cell-sub mb-14">El día de pago "hasta" es el vencimiento del contrato. La multa diaria y los servicios a cargo se guardan como dato (no calculan ni mueven caja).</div>
      <div class="form-grid">
        <div class="field"><label for="entP5Numero">N° de contrato *</label><input id="entP5Numero" data-ent-campo="condiciones.numero" value="${esc(c.numero || '')}" placeholder="Ej: 412" ${dis}></div>
        <div class="field"><label for="entP5Destino">Destino</label><input id="entP5Destino" list="entDestinos" data-ent-campo="condiciones.destino" value="${esc(c.destino || '')}" placeholder="Ej: Vivienda familiar" ${dis}><datalist id="entDestinos">${DESTINOS_SUGERIDOS.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
        <div class="field"><label for="entP5Inicio">Fecha de inicio *</label>${soloLectura ? `<input value="${fdate(c.inicio)}" disabled>` : inputFecha('entP5Inicio', c.inicio)}</div>
        <div class="field"><label for="entP5Plazo">Plazo (en meses)</label><input type="number" id="entP5Plazo" data-ent-campo="condiciones.plazoMeses" min="1" max="120" value="${c.plazoMeses ?? ''}" ${dis}></div>
        <div class="field"><label for="entP5Fin">Fecha de fin *</label>${soloLectura ? `<input value="${fdate(c.fin)}" disabled>` : inputFecha('entP5Fin', c.fin)}<span class="cell-sub">Se calcula desde inicio + plazo; podés editarla.</span></div>
        <div class="field"><label for="entP5Moneda">Moneda *</label><select id="entP5Moneda" data-ent-campo="condiciones.moneda" ${dis}><option value="ARS" ${c.moneda !== 'USD' ? 'selected' : ''}>Pesos ($)</option><option value="USD" ${c.moneda === 'USD' ? 'selected' : ''}>Dólares (US$)</option></select></div>
        <div class="field"><label for="entP5Alquiler">Alquiler mensual *</label><input type="number" id="entP5Alquiler" data-ent-campo="condiciones.alquiler" min="0" step="any" value="${c.alquiler ?? ''}" ${dis}></div>
        <div class="field"><label for="entP5TipoAum">Tipo de aumento</label><select id="entP5TipoAum" data-ent-campo="condiciones.tipoAumento" ${dis}>${TIPOS_AUMENTO.map(([k, l]) => `<option value="${k}" ${k === c.tipoAumento ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field" id="entWrapPct" style="${esFijo ? '' : 'display:none;'}"><label for="entP5Pct">% fijo de aumento *</label><input type="number" id="entP5Pct" data-ent-campo="condiciones.pctFijo" min="0" step="0.5" value="${c.pctFijo ?? ''}" ${dis}></div>
        <div class="field" id="entWrapFrec" style="${esSinAumento ? 'display:none;' : ''}"><label for="entP5Frec">Frecuencia de aumento</label><select id="entP5Frec" data-ent-campo="condiciones.frecuencia" ${dis}>${[3, 4, 6, 12, 24].map((n) => `<option value="${n}" ${n === Number(c.frecuencia) ? 'selected' : ''}>${n === 24 ? 'Cada 24 meses' : `Cada ${n} meses`}</option>`).join('')}</select></div>
      </div>
      <div class="divider"></div>
      <div class="form-grid">
        <div class="field"><label for="entP5DiaDesde">Días de pago — desde</label><input type="number" id="entP5DiaDesde" data-ent-campo="condiciones.diaPagoDesde" min="1" max="28" value="${c.diaPagoDesde ?? ''}" ${dis}></div>
        <div class="field"><label for="entP5DiaHasta">Días de pago — hasta (vencimiento) *</label><input type="number" id="entP5DiaHasta" data-ent-campo="condiciones.diaPagoHasta" min="1" max="28" value="${c.diaPagoHasta ?? ''}" ${dis}></div>
        <div class="field"><label for="entP5Multa">Multa diaria (%)</label><input type="number" id="entP5Multa" data-ent-campo="condiciones.multaDiariaPct" min="0" step="0.1" value="${c.multaDiariaPct ?? ''}" placeholder="Ej: 0.5" ${dis}></div>
        <div class="field"><label class="fila al-centro"><input type="checkbox" id="entP5ExpAplica" data-ent-campo="condiciones.expensas.aplica" ${c.expensas?.aplica ? 'checked' : ''} ${dis}> Paga expensas</label><input type="number" id="entP5ExpMonto" data-ent-campo="condiciones.expensas.monto" min="0" step="100" value="${c.expensas?.monto || ''}" placeholder="Monto de expensas" ${dis}></div>
        <div class="field field-ancho"><label for="entP5ServCargo">Servicios a cargo del inquilino</label><input id="entP5ServCargo" data-ent-campo="condiciones.serviciosACargo" value="${esc(c.serviciosACargo || '')}" placeholder="Ej: Luz, gas, agua, municipal" ${dis}></div>
        <div class="field"><label for="entP5HonTipo">Honorarios</label><div class="fila"><select id="entP5HonTipo" data-ent-campo="condiciones.honorarios.tipo" ${dis}><option value="porcentaje" ${h.tipo === 'porcentaje' ? 'selected' : ''}>Porcentaje (%)</option><option value="fijo" ${h.tipo === 'fijo' ? 'selected' : ''}>Monto fijo</option></select><input type="number" id="entP5HonValor" data-ent-campo="condiciones.honorarios.valor" min="0" step="0.5" value="${h.valor ?? ''}" class="crece" ${dis}></div></div>
        <div class="field field-ancho"><label for="entP5Obs">Observaciones</label><textarea id="entP5Obs" data-ent-campo="condiciones.obs" rows="2" placeholder="Opcional" ${dis}>${esc(c.obs || '')}</textarea></div>
      </div>
    </div>
    <div class="card card-pad ent-bloque" id="entAlFirmar">
      <div class="section-title mb-4">Al firmar</div>
      <div class="cell-sub mb-14">Lo que paga el inquilino al entrar. Se puede cargar en meses de alquiler (acepta 1,5) o en importe. Acá no se cobra: al confirmar la entrada se ofrece cobrarlo.</div>
      <div class="form-grid">
        <div class="field"><label for="entP5PrimerMes">Primer mes que se paga al firmar</label><select id="entP5PrimerMes" data-ent-campo="condiciones.primerMesFirma" ${dis}><option value="" ${!c.primerMesFirma ? 'selected' : ''}>— Sin definir —</option><option value="ninguno" ${c.primerMesFirma === 'ninguno' ? 'selected' : ''}>Ninguno</option>${mesesPrimerMesFirma(c.inicio, c.primerMesFirma).map((m) => `<option value="${m}" ${c.primerMesFirma === m ? 'selected' : ''}>${esc(periodoLabel(m))}</option>`).join('')}</select><span class="cell-sub">Cualquier detalle aparte va en Observaciones.</span></div>
        ${enMeses('deposito', 'Depósito', 'entP5Deposito', c, dis)}
        ${enMeses('honorariosFirma', 'Honorarios de la firma', 'entP5HonFirma', c, dis)}
        <div class="field"><label>Total al firmar</label><div class="tnum" id="entP5TotalFirma" aria-live="polite">${totalFirmaHtml(c)}</div></div>
      </div>
    </div>`;
}

export function tablaDiffHtml(diffs) {
  if (!diffs.length) return '';
  return diffs.map((bloque) => `
    <div class="ent-diff-bloque">
      <div class="cell-title mb-6">${esc(bloque.titulo)}</div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Campo</th><th>Antes</th><th>Después</th></tr></thead>
          <tbody>${bloque.cambios.map((c) => `<tr><td>${esc(c.etiqueta)}${c.cambioTambienEnFicha ? ' <span class="badge badge-warn">Cambió también en la ficha</span>' : ''}</td><td class="cell-sub">${esc(String(c.antes))}</td><td><b>${esc(String(c.despues))}</b></td></tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`).join('');
}

function resumenPersonaLinea(slot, personas) {
  const d = datosEfectivosPersona(slot, personas);
  const nom = `${d.tratamiento ? d.tratamiento + ' ' : ''}${nombreCompleto(d)}`;
  const extra = [d.dni && `DNI ${d.dni}`, d.domicilio, slot.modo === 'existente' ? 'existente' : 'nueva'].filter(Boolean).join(' · ');
  return `<div><b>${esc(nom)}</b>${extra ? ` <span class="cell-sub">(${esc(extra)})</span>` : ''}</div>`;
}

function paso6Revision(actual, docSrv, d, perfil) {
  const b = actual.borrador;
  const estado = actual.estadoBase;
  const soloLectura = estado === 'confirmada' || estado === 'descartada';
  const admin = esAdmin(perfil);
  const rev = revisarEntrada(b, { personas: d.personas, propiedades: d.propiedades, contratos: d.contratos });
  const diffs = soloLectura ? [] : cambiosEnExistentes(b, { personas: d.personas, propiedades: d.propiedades });
  const c = b.condiciones;
  const kv = (l, v) => `<div class="kv"><div class="kv-label">${l}</div><div class="kv-value">${v}</div></div>`;
  const editar = (paso) => (soloLectura ? '' : `<button type="button" class="btn btn-sm btn-ghost" data-ir-paso="${paso}">Editar</button>`);

  const trazas = [];
  if (docSrv?.creadoNombre || docSrv?.creadoPor) trazas.push(`Creada por <b>${esc(docSrv.creadoNombre || docSrv.creadoPor)}</b>${fechaHoraArgentina(docSrv.creadoEn) ? ` el ${esc(fechaHoraArgentina(docSrv.creadoEn))}` : ''}`);
  if (docSrv?.enviadoNombre || docSrv?.enviadoPor) trazas.push(`Enviada por <b>${esc(docSrv.enviadoNombre || docSrv.enviadoPor)}</b>${fechaHoraArgentina(docSrv.enviadoEn) ? ` el ${esc(fechaHoraArgentina(docSrv.enviadoEn))}` : ''}`);
  if (docSrv?.confirmadoNombre || docSrv?.confirmadoPor) trazas.push(`Confirmada por <b>${esc(docSrv.confirmadoNombre || docSrv.confirmadoPor)}</b>${fechaHoraArgentina(docSrv.confirmadoEn) ? ` el ${esc(fechaHoraArgentina(docSrv.confirmadoEn))}` : ''}`);

  const bannerEstado = estado === 'confirmada'
    ? `<div class="ent-banner-ok"><div><b>Entrada confirmada.</b> Se crearon/actualizaron los datos y el contrato quedó activo.</div>${docSrv?.resultado?.propertyId ? `<button type="button" class="btn btn-primary btn-sm" data-nav="/propiedades/${esc(docSrv.resultado.propertyId)}?tab=contrato">Ver contrato creado →</button>` : ''}</div>`
    : estado === 'descartada'
      ? `<div class="note-banner peligro">${icon('alert')}<div><b>Entrada descartada</b> por ${esc(docSrv?.descartada?.nombre || docSrv?.descartada?.por || '—')}${fechaHoraArgentina(docSrv?.descartada?.en) ? ` el ${esc(fechaHoraArgentina(docSrv.descartada.en))}` : ''}. Motivo: <b>${esc(docSrv?.descartada?.motivo || '—')}</b></div></div>`
      : '';

  const cajasFaltantes = soloLectura ? '' : `
    <div class="ent-rev-grid">
      <div class="card card-pad ${rev.faltanApp.length ? 'ent-falta-app' : 'ent-falta-ok'}">
        <div class="section-title">Hace falta para la app ${rev.faltanApp.length ? `(${rev.faltanApp.length})` : ''}</div>
        <div class="cell-sub mb-8">${rev.faltanApp.length ? 'Sin estos datos no se puede enviar ni confirmar.' : 'Todo lo necesario para cargar el alquiler en la app está completo.'}</div>
        ${rev.faltanApp.length ? `<ul class="ent-lista-falta">${rev.faltanApp.map((f) => `<li><button type="button" class="ent-link-paso" data-ir-paso="${f.paso}">${esc(f.texto)} →</button></li>`).join('')}</ul>` : ''}
      </div>
      <div class="card card-pad ${rev.faltanContrato.length ? 'ent-falta-con' : 'ent-falta-ok'}">
        <div class="section-title">Hace falta para el contrato ${rev.faltanContrato.length ? `(${rev.faltanContrato.length})` : ''}</div>
        <div class="cell-sub mb-8">${rev.faltanContrato.length ? 'Avisa lo que faltará para armar el contrato en Word (no impide enviar ni confirmar).' : 'Todos los datos para el contrato están completos.'}</div>
        ${rev.faltanContrato.length ? `<ul class="ent-lista-falta">${rev.faltanContrato.map((f) => `<li><button type="button" class="ent-link-paso" data-ir-paso="${f.paso}">${esc(f.texto)} →</button></li>`).join('')}</ul>` : ''}
      </div>
    </div>`;

  const bloqueDiffs = diffs.length ? `
    <div class="card card-pad ent-bloque" id="entCambiosExistentes">
      <div class="section-title mb-4">Cambios en datos que ya existían (antes y después)</div>
      <div class="cell-sub mb-12">Al confirmar, estos campos se actualizarán en la base.</div>
      ${tablaDiffHtml(diffs)}
    </div>` : '';

  const bloquearAcciones = actual.guardando || !!actual.conflicto;
  const accionesHtml = soloLectura ? '' : `
    <div class="card card-pad ent-acciones-rev">
      ${estado === 'borrador' ? `
        <div class="separa fila envuelve al-centro">
          <div class="fila envuelve">
            <button type="button" class="btn" id="entGuardarBtn" ${bloquearAcciones ? 'disabled' : ''}>Guardar borrador</button>
            <button type="button" class="btn btn-primary" id="entEnviarBtn" ${bloquearAcciones || !rev.listaParaEnviar ? 'disabled' : ''}>Enviar a confirmar</button>
            ${admin ? `<button type="button" class="btn" id="entConfirmarBtn" ${bloquearAcciones || !rev.listaParaEnviar ? 'disabled' : ''}>Confirmar y crear alquiler</button>` : ''}
          </div>
          <button type="button" class="btn btn-ghost btn-danger" id="entDescartarBtn" ${bloquearAcciones ? 'disabled' : ''}>Descartar entrada</button>
        </div>` : `
        <div class="separa fila envuelve al-centro">
          <div class="fila envuelve al-centro">
            ${admin ? `
              <button type="button" class="btn btn-primary" id="entConfirmarBtn" ${bloquearAcciones || !rev.listaParaEnviar ? 'disabled' : ''}>Confirmar y crear alquiler</button>
              <button type="button" class="btn" id="entDevolverBtn" ${bloquearAcciones ? 'disabled' : ''}>Devolver con comentario</button>`
              : '<span class="cell-sub">Enviada para confirmar. Solo el administrador puede confirmarla o devolverla.</span>'}
          </div>
          <button type="button" class="btn btn-ghost btn-danger" id="entDescartarBtn" ${bloquearAcciones ? 'disabled' : ''}>Descartar entrada</button>
        </div>`}
    </div>`;

  return `
    ${bannerEstado}
    ${trazas.length ? `<div class="cell-sub mb-14">${trazas.join(' · ')}</div>` : ''}
    ${cajasFaltantes}
    ${bloqueDiffs}
    <div class="card card-pad ent-bloque">
      <div class="ent-bloque-head"><div class="section-title">Resumen de la entrada</div></div>
      <div class="ent-resumen-sec">
        <div class="ent-resumen-tit"><b>1. Propiedad</b>${editar(1)}</div>
        ${(() => { const pd = datosEfectivosPropiedad(b.propiedad, d.propiedades); return `<div class="kv-grid">
          ${kv('Dirección', esc(`${pd.direccion || '—'}${pd.localidad ? ', ' + pd.localidad : ''}`))}
          ${kv('Tipo / Partido', esc(`${pd.tipo || '—'}${pd.partido ? ' · ' + pd.partido : ''}`))}
          ${kv('Origen', b.propiedad.modo === 'existente' ? 'Propiedad existente' : 'Propiedad nueva')}
          ${pd.descripcionContrato ? kv('Descripción contrato', esc(pd.descripcionContrato)) : ''}
        </div>`; })()}
      </div>
      <div class="divider"></div>
      <div class="ent-resumen-sec">
        <div class="ent-resumen-tit"><b>2. Propietario</b>${editar(2)}</div>
        ${resumenPersonaLinea(b.propietario, d.personas)}
      </div>
      <div class="divider"></div>
      <div class="ent-resumen-sec">
        <div class="ent-resumen-tit"><b>3. Inquilinos (${(b.inquilinos || []).length})</b>${editar(3)}</div>
        ${(b.inquilinos || []).length ? b.inquilinos.map((x) => resumenPersonaLinea(x, d.personas)).join('') : '<div class="cell-sub">Sin inquilinos</div>'}
      </div>
      <div class="divider"></div>
      <div class="ent-resumen-sec">
        <div class="ent-resumen-tit"><b>4. Garantes (${(b.garantes || []).length})</b>${editar(4)}</div>
        ${(b.garantes || []).length ? b.garantes.map((x) => resumenPersonaLinea(x, d.personas) + (textoGarantia(x.garantia) ? `<div class="cell-sub">Garantía: ${esc(textoGarantia(x.garantia))}</div>` : '')).join('') : '<div class="cell-sub">Sin garantes cargados</div>'}
      </div>
      <div class="divider"></div>
      <div class="ent-resumen-sec">
        <div class="ent-resumen-tit"><b>5. Condiciones</b>${editar(5)}</div>
        <div class="kv-grid">
          ${kv('N° de contrato', esc(c.numero || '—'))}
          ${kv('Destino', esc(c.destino || '—'))}
          ${kv('Vigencia', `${fechaSegura(c.inicio)} al ${fechaSegura(c.fin)}${c.plazoMeses ? ` (${esc(c.plazoMeses)} meses)` : ''}`)}
          ${kv('Alquiler', c.alquiler ? money(c.alquiler, c.moneda) : '—')}
          ${kv('Actualización', sinAumento(c) ? 'Sin aumento' : `${esc(metodoLabel(c))} · cada ${esc(c.frecuencia)} meses`)}
          ${kv('Días de pago', `${c.diaPagoDesde ? `Del ${esc(c.diaPagoDesde)} al ` : 'Hasta el '}${esc(c.diaPagoHasta || '—')}`)}
          ${kv('Expensas', c.expensas?.aplica ? money(c.expensas.monto || 0, c.moneda) : 'No')}
          ${kv('Honorarios', esc(honorariosLabel(c.honorarios, c.moneda)))}
          ${kv('Depósito', c.deposito ? exacto(c.deposito, c.moneda) : '—')}
          ${kv('Honorarios de la firma', c.honorariosFirma ? exacto(c.honorariosFirma, c.moneda) : '—')}
          ${kv('Multa diaria', c.multaDiariaPct != null && c.multaDiariaPct !== '' ? `${esc(c.multaDiariaPct)}%` : '—')}
          ${kv('Primer mes al firmar', esc(textoPrimerMesFirma(c.primerMesFirma)))}
          ${kv('Servicios a cargo', esc(c.serviciosACargo || '—'))}
        </div>
        ${c.obs ? `<div class="mt-8"><span class="kv-label">Observaciones:</span> ${esc(c.obs)}</div>` : ''}
      </div>
    </div>
    ${accionesHtml}`;
}

export function vistaAsistenteHtml(actual, docSrv, d, perfil) {
  const b = actual.borrador;
  const paso = actual.paso;
  const estado = actual.estadoBase;
  const soloLectura = estado === 'confirmada' || estado === 'descartada';
  const rev = soloLectura ? { faltanApp: [], faltanContrato: [] } : revisarEntrada(b, { personas: d.personas, propiedades: d.propiedades, contratos: d.contratos });
  const pasosMalApp = new Set(rev.faltanApp.map((f) => f.paso));
  const pasosMalCon = new Set(rev.faltanContrato.map((f) => f.paso));

  const prEf = datosEfectivosPropiedad(b.propiedad, d.propiedades);
  const titulo = prEf?.direccion
    ? `${prEf.direccion}${b.condiciones?.numero ? ' · N° ' + b.condiciones.numero : ''}`
    : (actual.id === 'nueva' ? 'Nueva entrada' : 'Entrada sin dirección');

  const bannerConflicto = actual.conflicto ? `
    <div class="note-banner peligro mb-14" id="entConflicto">
      ${icon('alert')}
      <div class="crece"><b>${esc(actual.conflicto.quien)} modificó esta entrada mientras la estabas editando.</b> Para no pisar sus cambios, cargá la versión actual.</div>
      <button type="button" class="btn btn-sm btn-primary" id="entRecargarBtn">Cargar versión actual</button>
    </div>` : '';

  const bannerDevolucion = estado === 'borrador' && docSrv?.devolucion?.comentario ? `
    <div class="note-banner mb-14" id="entDevolucionBanner">
      ${icon('alert')}
      <div><b>Devuelta por ${esc(docSrv.devolucion.nombre || 'el administrador')}:</b> ${esc(docSrv.devolucion.comentario)}</div>
    </div>` : '';

  const bannerEnviada = estado === 'para_confirmar' && paso < 6 ? `
    <div class="note-banner info mb-14">
      ${icon('alert')}
      <div>Esta entrada está <b>enviada para confirmar</b>. Si modificás algún campo y guardás, vuelve a borrador y habrá que enviarla de nuevo.</div>
    </div>` : '';

  const barraPasos = `
    <nav class="ent-pasos" aria-label="Pasos de la entrada">
      ${PASOS_ENTRADA.map(([n, label]) => {
        const marca = soloLectura || n === 6 ? '' : pasosMalApp.has(n) ? '<span class="ent-dot ent-dot-app" title="Faltan datos para la app"></span>' : pasosMalCon.has(n) ? '<span class="ent-dot ent-dot-con" title="Faltan datos para el contrato"></span>' : '<span class="ent-dot ent-dot-ok" title="Completo"></span>';
        return `<button type="button" class="ent-paso ${paso === n ? 'active' : ''}" data-ir-paso="${n}"><span class="ent-paso-num">${n}</span><span>${esc(label)}</span>${marca}</button>`;
      }).join('')}
    </nav>`;

  let cuerpo = '';
  if (paso === 1) cuerpo = paso1Propiedad(b, d, soloLectura);
  else if (paso === 2) cuerpo = paso2Propietario(b, d, soloLectura);
  else if (paso === 3) cuerpo = paso3Inquilinos(b, d, soloLectura);
  else if (paso === 4) cuerpo = paso4Garantes(b, d, soloLectura);
  else if (paso === 5) cuerpo = paso5Condiciones(b, soloLectura);
  else cuerpo = paso6Revision(actual, docSrv, d, perfil);

  const pieNavegacion = `
    <div class="ent-nav-pie">
      <div>${paso > 1 ? `<button type="button" class="btn" id="entAnteriorBtn" ${actual.guardando ? 'disabled' : ''}>← Anterior</button>` : ''}</div>
      <div class="fila envuelve al-centro">
        ${!soloLectura && paso < 6 ? `<button type="button" class="btn" id="entGuardarPasoBtn" ${actual.guardando || actual.conflicto ? 'disabled' : ''}>Guardar borrador</button>` : ''}
        ${paso < 6 ? `<button type="button" class="btn btn-primary" id="entSiguienteBtn" ${actual.guardando ? 'disabled' : ''}>Siguiente →</button>` : ''}
      </div>
    </div>`;

  return `
    <div id="entWizard">
      ${botonVolver(d, '/entrada')}
      <div class="page-head mb-12">
        <div>
          <h1 class="page-title">${esc(titulo)}</h1>
          <div class="page-sub fila envuelve al-centro">
            <span id="entEstadoBadge">${badgeEstadoEntrada(estado)}</span>
            <span id="entEstadoGuardado">${actual.guardando ? '<span class="badge badge-neutral">Guardando…</span>' : actual.sucio && !soloLectura ? '<span class="badge badge-info">Cambios sin guardar</span>' : ''}</span>
          </div>
        </div>
      </div>
      ${bannerConflicto}
      ${bannerDevolucion}
      ${bannerEnviada}
      ${barraPasos}
      ${cuerpo}
      ${pieNavegacion}
    </div>`;
}
