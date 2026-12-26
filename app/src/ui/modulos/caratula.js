// Carátula del contrato: vista previa e impresión en papel oficio. Lo que dice cada parte, en domain/caratula.js.
import { datosCaratula, TIPOS_GARANTIA } from '../../domain/caratula.js';
import { esc } from '../../domain/formato.js';
import { abrirModal, hoyIso, imprimir } from '../base.js';
import { icon } from '../icons.js';

const LINEA = '<span class="car-linea"></span>';
const o = (v) => (v ? esc(v) : LINEA);
const numeroHtml = (n) => `<div class="car-numero">${o(n)}</div>`;
const personaHtml = (p) => `<div class="car-persona"><b>${o(p.nombre)}</b><div>Tel. ${o(p.telefono)}</div></div>`;

function hoja1(x) {
  const vigencia = `${o(x.inicio)} al ${o(x.fin)}`;
  return `<div class="car-hoja car-tapa">
    <div class="car-marco">
      ${numeroHtml(x.numero)}
      <h1>ALQUILER</h1>
      <div class="car-direccion">${o(x.direccion)}</div>
      <div class="car-centro"><h3>Vigencia del contrato</h3><div class="car-vigencia">${vigencia}</div></div>
      <div class="car-dos">
        <div><h3>PROPIETARIO</h3>${personaHtml(x.propietario)}</div>
        <div><h3>${x.inquilinos.length > 1 ? 'INQUILINOS' : 'INQUILINO'}</h3>${x.inquilinos.map(personaHtml).join('')}</div>
      </div>
      <h3>GARANTES</h3>
      ${x.garantes.length ? x.garantes.map((g) => `<div class="car-renglon"><b>${o(g.nombre)}</b> — Garantía: ${o(g.garantia)}</div>`).join('') : `<div class="car-renglon">${LINEA}</div>`}
      <h3>Detalles del contrato</h3>
      <div class="car-renglon">Duración: ${x.duracion ? `${x.duracion} ${x.duracion === 1 ? 'mes' : 'meses'}` : LINEA}</div>
      <div class="car-renglon">${esc(x.aumento)}</div>
      <div class="car-tramos">${x.tramos.map((t) => `<div>${esc(t.meses)}: ${o(t.importe)}</div>`).join('') || `<div>${LINEA}</div>`}</div>
      <h3>APARTE:</h3>
      ${(x.aparte.length ? x.aparte : ['']).map((t) => `<div class="car-renglon">${o(t)}</div>`).join('')}
    </div>
    <div class="car-solapa">
      <div class="car-solapa-datos">
        <b>ALQUILER</b>
        <div>${o(x.direccion)}</div>
        <div>Vigencia: ${vigencia}</div>
        <div>Locador: ${o(x.propietario.nombre)}</div>
      </div>
      ${numeroHtml(x.numero)}
    </div>
  </div>`;
}

function hojaDeMeses(x, filas) {
  return `<div class="car-hoja">
    <div class="car-cabeza">
      <div>
        ${x.inquilinos.map((p) => `<div class="car-renglon">Locatario: <b>${o(p.nombre)}</b> · Tel. ${o(p.telefono)}</div>`).join('')}
        <div class="car-cuentas">${x.cuentas.map(([k, v]) => `<div>${k} N°: ${o(v)}</div>`).join('')}</div>
      </div>
      <div class="car-aumento">${esc(x.aumento)}</div>
    </div>
    <table class="car-tabla"><thead><tr><th>N°</th><th>Mes</th><th>ALQUILER + SERVICIOS</th><th>RECIBIDO</th><th>FIRMA</th></tr></thead><tbody>
      ${filas.map((f) => `<tr><td>${f.n}</td><td>${esc(f.mes)}</td><td></td><td></td><td></td></tr>`).join('')}
    </tbody></table>
  </div>`;
}

export function caratulaHojas(d, c) {
  const x = datosCaratula(c, d, hoyIso());
  return [hoja1(x), ...x.hojas.map((filas) => hojaDeMeses(x, filas))];
}

export const acciones = {
  'ver-caratula': ({ d, ds }) => {
    const c = d.contratos.find((x) => x.id === ds.id);
    if (!c) return;
    const hojas = caratulaHojas(d, c);
    const box = abrirModal(`<div class="section-title" style="margin-bottom:10px;">Carátula del contrato N° ${esc(c.numero || '—')}</div>
      <div class="doc doc-preview" id="caratulaVista">${hojas.join('')}</div>
      <div class="cell-sub" style="margin-top:8px;">Se imprime en papel oficio (8,5 × 14 pulgadas).</div>
      <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:flex-end; margin-top:16px;">
        <button class="btn" data-cerrar>Cerrar</button>
        <button class="btn btn-primary" id="imprimirCaratula">${icon('printer')}Imprimir</button></div>`, true);
    box.querySelector('#imprimirCaratula').onclick = () => imprimir(hojas, { oficio: true });
  },
};

// ---------- tipo de garantía en un formulario ----------
// `attrs(campo)`: los atributos que cada pantalla le pone al control ("tipo" o "detalle").
const opcionesGarantia = (tipo) => `<option value="">Sin cargar</option>${TIPOS_GARANTIA.map((t) => `<option ${t === tipo ? 'selected' : ''}>${t}</option>`).join('')}`;
export const camposGarantia = (g, id, attrs = () => '') => `<div class="garantia-campos">
  <select id="${id}Tipo" aria-label="Tipo de garantía" ${attrs('tipo')}>${opcionesGarantia(g?.tipo)}</select>
  <input id="${id}Detalle" aria-label="Detalle de la garantía" placeholder="Detalle (si es Otro)" value="${esc(g?.detalle || '')}" ${attrs('detalle')}>
</div>`;
