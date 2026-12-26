// Importar la planilla de una cuenta corriente (solo administrador). Nada se guarda hasta confirmar.
import { armarImportacion, avisoSaldoEsperado, idImportacion, plantilla } from '../../domain/familia-importar.js';
import { familiarDe, textoSaldo } from '../../domain/familia.js';
import { esc, exacto, nombreMoneda } from '../../domain/formato.js';
import { datos, guardarImportacion, leerDelServidor, nuevoId } from '../../services/datos.js';
import { abrirModal, aviso, botonesModal, campo, cerrarModal, descargar, hoyIso, intentar, periodoActual } from '../base.js';
import { icon } from '../icons.js';
import { leerExcel } from './importar.js';

async function bajarPlantilla() {
  await intentar(async () => {
    const { default: escribirExcel } = await import('write-excel-file/universal');
    descargar(await escribirExcel(plantilla()).toBlob(), 'plantilla-cuenta-corriente.xlsx');
  });
}

// El id sale del contenido: si esa misma planilla ya está, no se importa de nuevo (una deshecha sí, con otro número).
async function idLibre(datosId) {
  for (let n = 0; ; n++) {
    const id = await idImportacion(datosId, n);
    const hay = await leerDelServidor('familiaImportaciones', id);
    if (!hay) return id;
    if (!hay.anulado) return null;
  }
}

const EN_VISTA = 8;
export function importarModal(f, quien) {
  const box = abrirModal(`<div class="section-title" style="margin-bottom:4px;">Importar planilla</div>
    <div class="page-sub" style="margin-bottom:12px;">${esc(quien)}. Arma el saldo de su cuenta con lo que ya pasó: no mueve la caja, los contratos, los honorarios ni las liquidaciones.</div>
    <div style="display:flex; gap:12px; flex-wrap:wrap; align-items:center; margin-bottom:12px;"><button class="btn" id="imPlantilla">${icon('doc')}Bajar plantilla</button><input type="file" id="imArchivo" accept=".xlsx" aria-label="Archivo de Excel"></div>
    <div class="form-grid">
      <div class="field"><label for="imMoneda">Moneda de la planilla</label><select id="imMoneda"><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></div>
      <div class="field"><label for="imSentido">Saldo esperado</label><select id="imSentido"><option value="1">Nos debe</option><option value="-1">A favor</option></select></div>
      <div class="field"><label for="imEsperado">Importe del saldo esperado (opcional)</label><input type="number" id="imEsperado" min="0" step="0.01" style="text-align:right;"></div>
      <div class="field" id="imMesFila" hidden><label for="imMes">Mes de los renglones sin fecha</label><input type="month" id="imMes" max="${periodoActual()}"></div>
    </div>
    <div id="imVista" style="margin-top:12px;"></div>
    ${botonesModal('Importar', 'imOk')}`, true);
  const el = (id) => box.querySelector('#' + id);
  const boton = el('imOk');
  let archivo = null;
  const armar = () => {
    const d = datos();
    const familiar = familiarDe(d.familiares, f.id);
    return { familiar, r: armarImportacion({ ...archivo, familiar, moneda: campo('imMoneda'), contratos: d.contratos, renglones: d.familiaRenglones || [], importaciones: d.familiaImportaciones || [], mesSinFecha: campo('imMes'), hoy: hoyIso(), idGrupo: () => nuevoId('familiares') }) };
  };
  const refrescar = () => {
    boton.disabled = true;
    if (!archivo) { el('imVista').innerHTML = ''; return; }
    const { r } = armar();
    const mon = campo('imMoneda');
    el('imMesFila').hidden = !r.sinFecha;
    const esperado = campo('imEsperado') === '' ? null : Number(campo('imSentido')) * parseFloat(campo('imEsperado'));
    const noCoincide = avisoSaldoEsperado(esperado, r.saldo[mon], mon);
    const lista = (items) => items.slice(0, EN_VISTA).map((x) => `<div>${esc(x)}</div>`).join('') + (items.length > EN_VISTA ? `<div>… y ${items.length - EN_VISTA} más.</div>` : '');
    el('imVista').innerHTML = `${r.errores.length ? `<div class="note-banner" id="imErrores">${icon('alert')}<div><b>Hay que corregir la planilla antes de importar:</b>${lista(r.errores)}</div></div>` : ''}
      ${r.avisos.length ? `<div class="note-banner info" id="imAvisos">${icon('alert')}<div>${lista(r.avisos)}</div></div>` : ''}
      ${r.errores.length ? '' : `<div class="stat-grid"><div class="stat-tile" id="imSaldo"><div class="stat-value tnum">${textoSaldo(r.saldo[mon], mon)}</div><div class="stat-label">Saldo que queda, en ${nombreMoneda(mon)} · ${r.filas.length} renglones</div></div></div>
        ${noCoincide === null ? '' : `<div class="note-banner ${noCoincide ? 'warn' : 'info'}" id="imEsperadoAviso">${icon(noCoincide ? 'alert' : 'check')}<div>${noCoincide ? esc(noCoincide) : 'Coincide con el saldo esperado.'}</div></div>`}
        <div class="table-wrap" id="imGrupos"><table><thead><tr><th>Grupo</th><th class="num">Saldo</th><th class="num">Solo informativo</th></tr></thead><tbody>${r.grupos.map((g) => `<tr><td>${esc(g.nombre)}</td><td class="num tnum">${textoSaldo(g[mon], mon)}</td><td class="num tnum">${g.informativo[mon] ? exacto(g.informativo[mon], mon) : ''}</td></tr>`).join('')}</tbody></table></div>`}`;
    boton.disabled = r.errores.length > 0;
  };
  el('imPlantilla').onclick = bajarPlantilla;
  el('imArchivo').onchange = async (e) => {
    const [x] = e.target.files;
    archivo = null;
    if (x) {
      try { archivo = { nombre: x.name, ...(await leerExcel(x)) }; } catch (err) { console.error(err); aviso('No se pudo leer el archivo. Tiene que ser un Excel .xlsx'); }
    }
    refrescar();
  };
  ['imMoneda', 'imSentido', 'imEsperado', 'imMes'].forEach((id) => { el(id).oninput = refrescar; });
  refrescar();
  boton.onclick = async () => {
    const { familiar, r } = armar();
    if (r.errores.length) { refrescar(); return; }
    const moneda = campo('imMoneda');
    boton.disabled = true;
    let repetida = false;
    const ok = await intentar(async () => {
      const id = await idLibre({ personaId: f.id, moneda, filas: r.filas, familiar, gruposNuevos: r.gruposNuevos });
      if (!id) { repetida = true; return; }
      await guardarImportacion(id, { personaId: f.id, moneda, archivo: archivo.nombre.slice(0, 120), filas: r.filas }, r.gruposNuevos.length ? [...(familiar.grupos || []), ...r.gruposNuevos] : null);
    });
    if (repetida) aviso('Esa planilla ya está importada: no se cargó de nuevo.');
    else if (ok) { aviso(`Planilla importada: ${r.filas.length} renglones`); cerrarModal(); return; }
    boton.disabled = false;
  };
}
