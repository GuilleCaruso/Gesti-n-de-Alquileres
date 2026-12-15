// Vistas generales: Usuarios y Configuración (Inicio está en inicio.js).
import { esc } from '../domain/formato.js';
import { mensajeAlGuardar } from '../domain/errores.js';
import { copiaCompleta, hojasCopia } from '../domain/copia.js';
import { leerTodo } from '../services/datos.js';
import { esAdmin } from '../domain/permisos.js';
import { actualizarUsuario, darAcceso, listarUsuarios } from '../services/usuarios.js';
import { guardarGrupos, leerGrupos } from '../services/caru.js';
import { descargar, fijarModoWhatsApp, hoyIso, modoWhatsApp, aviso } from './base.js';
import { icon } from './icons.js';
import { montarCuentas, tarjetaCuentas } from './modulos/cuentas.js';
import { tarjetaConfiguracion as tarjetaCarmencita } from './modulos/carmencita.js';
import { montarInstalar, tarjetaInstalar } from './instalar.js';

// La fecha de la última copia se recuerda en esta computadora.
const CLAVE_COPIA = 'caruso.ultimaCopia';
export const ultimaCopia = () => { try { return localStorage.getItem(CLAVE_COPIA); } catch { return null; } };

export function vistaConfiguracion(perfil, d) {
  const ult = ultimaCopia();
  return `
    <div class="page-head"><div><h1 class="page-title">Configuración</h1><div class="page-sub">Datos de la inmobiliaria que aparecen en recibos y liquidaciones</div></div></div>
    <div class="card card-pad"><div class="form-grid">
      <div class="field"><label>Nombre</label><input value="Caruso Propiedades" disabled></div>
      <div class="field"><label>Localidad</label><input value="Paso del Rey, Moreno" disabled></div>
      <div class="field"><label>Teléfono</label><input value="11 3449-8819" disabled></div>
      <div class="field"><label>Email</label><input value="info@carusopropiedades.com" disabled></div>
      <div class="field"><label>Honorarios por defecto</label><input value="5% (se define en cada contrato)" disabled></div>
    </div></div>
    ${esAdmin(perfil) ? `<div class="card card-pad" style="margin-top:16px;">
      <div class="section-title" style="margin-bottom:4px;">Copia de seguridad</div>
      <div class="page-sub" style="margin-bottom:12px;">Baja todo lo cargado (contratos, cobros, propiedades, personas y caja) a tu computadora. Hacela una vez por semana y guardá los dos archivos en un lugar seguro (por ejemplo, tu Google Drive). ${ult ? `Última copia en esta computadora: <b>${esc(ult.slice(0, 10).split('-').reverse().join('/'))}</b>.` : '<b>Todavía no hiciste ninguna en esta computadora.</b>'}</div>
      <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
        <button class="btn btn-primary" id="cfgCopia">${icon('doc')}Descargar copia de seguridad</button>
        <span class="cell-sub">Son 2 archivos: un Excel para leer y un archivo ".json" que sirve para restaurar.</span>
      </div>
    </div>` : ''}
    ${esAdmin(perfil) ? tarjetaCuentas(d) : ''}
    ${esAdmin(perfil) ? tarjetaCarmencita(d) : ''}
    ${tarjetaInstalar()}
    <div class="card card-pad" style="margin-top:16px;">
      <div class="section-title" style="margin-bottom:4px;">WhatsApp en esta computadora</div>
      <div class="page-sub" style="margin-bottom:12px;">Dónde se abren los avisos de aumento. Se guarda en esta computadora: cada PC puede tener el suyo.</div>
      <div class="field" style="max-width:420px;"><label for="cfgWhatsapp">Abrir en</label>
        <select id="cfgWhatsapp">
          <option value="web" ${modoWhatsApp() === 'web' ? 'selected' : ''}>WhatsApp Web (en Chrome)</option>
          <option value="app" ${modoWhatsApp() === 'app' ? 'selected' : ''}>WhatsApp de escritorio (la aplicación)</option>
        </select></div>
    </div>`;
}

export function montarConfiguracion(perfil, alTerminar) {
  montarInstalar();
  if (esAdmin(perfil)) montarCuentas();
  const copia = document.getElementById('cfgCopia');
  if (copia) copia.onclick = async () => {
    copia.disabled = true;
    try {
      aviso('Preparando la copia…');
      const datos = await leerTodo();
      const ahora = new Date();
      const dia = hoyIso();
      const { default: escribirExcel } = await import('write-excel-file/universal');
      const excel = await escribirExcel(hojasCopia(datos)).toBlob();
      descargar(excel, `caruso-copia-${dia}.xlsx`);
      descargar(new Blob([copiaCompleta(datos, ahora.toISOString())], { type: 'application/json' }), `caruso-copia-${dia}.json`);
      try { localStorage.setItem(CLAVE_COPIA, dia); } catch { /* sin almacenamiento: no se recuerda la fecha */ }
      aviso(`Copia lista: ${datos.contratos.length} contratos y ${datos.pagos.length} cobros`);
      if (alTerminar) alTerminar();
    } catch (e) {
      console.error(e);
      aviso('No se pudo hacer la copia. Revisá la conexión e intentá de nuevo.');
    } finally {
      copia.disabled = false;
    }
  };
  const sel = document.getElementById('cfgWhatsapp');
  if (sel) sel.onchange = () => { fijarModoWhatsApp(sel.value); aviso('Listo: WhatsApp se abre en ' + (sel.value === 'app' ? 'la aplicación de escritorio' : 'WhatsApp Web')); };
}

export function vistaUsuarios() {
  return `
    <div class="page-head"><div><h1 class="page-title">Usuarios</h1><div class="page-sub">Quién entra a la app y con qué rol. Solo lo ve el administrador.</div></div></div>
    <div class="table-wrap" style="margin-bottom:22px;" id="usuariosTabla"><div class="empty-state">Cargando…</div></div>
    <div class="card card-pad" style="margin-bottom:22px;">
      <div class="section-title" style="margin-bottom:4px;">Grupo Administración</div>
      <div class="page-sub" style="margin-bottom:12px;">Quiénes reciben las tareas que Carmencita le asigna al grupo. Cualquiera de ellos las puede tomar. A quien le quites el acceso, sale del grupo al guardarlo.</div>
      <div id="grupoMiembros" style="display:flex; gap:16px; flex-wrap:wrap; margin-bottom:12px;">Cargando…</div>
      <button class="btn btn-primary" id="grupoGuardar" disabled>Guardar grupo</button>
    </div>
    <div class="card card-pad">
      <div class="section-title" style="margin-bottom:4px;">Dar acceso a un usuario nuevo</div>
      <div class="page-sub" style="margin-bottom:14px;">1) Crealo en Firebase → Authentication → Agregar usuario. 2) Copiá su <b>UID</b> (o pedile que entre a la app: le aparece en pantalla). 3) Completá acá.</div>
      <div class="form-grid" style="margin-bottom:14px;">
        <div class="field"><label>UID</label><input id="nuUid" placeholder="Ej: 8fK2…"></div>
        <div class="field"><label>Nombre</label><input id="nuNombre" placeholder="Ej: Laura"></div>
        <div class="field"><label>Email</label><input id="nuEmail" type="email"></div>
        <div class="field"><label>Rol</label><select id="nuRol"><option value="empleado">Empleado</option><option value="admin">Administrador</option></select></div>
      </div>
      <button class="btn btn-primary" id="nuGuardar">${icon('plus')}Dar acceso</button>
    </div>`;
}

// Miembros del grupo Administración (config/grupos). Solo se ofrecen usuarios activos.
// Recibe sus elementos tomados antes de esperar nada: si ya se cambió de pantalla, no están.
async function montarGrupo({ caja, boton }, usuarios, refrescar) {
  let grupos;
  try {
    grupos = await leerGrupos();
  } catch (e) {
    console.error(e);
    caja.textContent = 'No se pudo cargar el grupo. Revisá la conexión y volvé a entrar.';
    return;
  }
  const antes = grupos.administracion?.miembros || [];
  caja.innerHTML = usuarios.filter((u) => u.activo).map((u) => `<label style="display:flex; gap:6px; align-items:center;"><input type="checkbox" value="${esc(u.uid)}" ${antes.includes(u.uid) ? 'checked' : ''}> ${esc(u.nombre)}</label>`).join('');
  const escribir = async (miembros, mensaje, deshacer) => {
    try {
      await guardarGrupos({ ...grupos, administracion: { nombre: 'Administración', miembros } });
      aviso(mensaje, deshacer);
    } catch (e) {
      console.error(e);
      aviso(mensajeAlGuardar(e));
    }
    refrescar();
  };
  boton.disabled = false;
  boton.onclick = () => {
    boton.disabled = true;
    const miembros = [...caja.querySelectorAll('input:checked')].map((i) => i.value);
    escribir(miembros, 'Grupo guardado', () => escribir(antes, 'El grupo volvió a como estaba'));
  };
}

export async function montarUsuarios(perfil, refrescar) {
  const tabla = document.getElementById('usuariosTabla');
  const grupo = { caja: document.getElementById('grupoMiembros'), boton: document.getElementById('grupoGuardar') };
  // si falla, se avisa y la lista se vuelve a leer para no mostrar un cambio que no se guardó
  const cambiar = async (uid, cambios, mensaje) => {
    try {
      await actualizarUsuario(uid, cambios);
      aviso(mensaje);
    } catch (e) {
      console.error(e);
      aviso(mensajeAlGuardar(e));
    }
    refrescar();
  };
  // los botones se conectan antes de cargar la lista, para que respondan desde el primer clic
  tabla.onchange = async (e) => {
    const sel = e.target.closest('[data-rol]');
    if (!sel) return;
    await cambiar(sel.dataset.rol, { rol: sel.value }, 'Rol actualizado');
  };
  tabla.onclick = async (e) => {
    const b = e.target.closest('[data-activo]');
    if (!b) return;
    await cambiar(b.dataset.activo, { activo: b.dataset.valor === '1' }, b.dataset.valor === '1' ? 'Acceso devuelto' : 'Acceso quitado');
  };
  document.getElementById('nuGuardar').onclick = async () => {
    const v = (id) => document.getElementById(id).value.trim();
    if (!v('nuUid') || !v('nuNombre')) { aviso('Completá UID y nombre'); return; }
    try {
      await darAcceso(v('nuUid'), { nombre: v('nuNombre'), email: v('nuEmail'), rol: v('nuRol') });
      aviso('Acceso dado a ' + v('nuNombre'));
      // ya está guardado: si quedara escrito, al salir se preguntaría por datos sin guardar
      ['nuUid', 'nuNombre', 'nuEmail'].forEach((id) => { document.getElementById(id).value = ''; });
      refrescar();
    } catch {
      aviso('No se pudo guardar. Revisá el UID.');
    }
  };
  try {
    const lista = await listarUsuarios();
    tabla.innerHTML = `<table><thead><tr><th>Nombre</th><th>Email</th><th>Rol</th><th>Estado</th><th></th></tr></thead><tbody>
      ${lista.map((u) => {
        const yo = u.uid === perfil.uid;
        return `<tr>
          <td class="cell-title">${esc(u.nombre)}${yo ? ' <span class="cell-sub">(vos)</span>' : ''}</td>
          <td>${esc(u.email || '—')}</td>
          <td><select data-rol="${esc(u.uid)}" ${yo ? 'disabled' : ''}><option value="empleado" ${u.rol === 'empleado' ? 'selected' : ''}>Empleado</option><option value="admin" ${u.rol === 'admin' ? 'selected' : ''}>Administrador</option></select></td>
          <td>${u.activo ? '<span class="badge badge-ok">Activo</span>' : '<span class="badge badge-neutral">Sin acceso</span>'}</td>
          <td class="row-actions">${yo ? '' : `<button class="btn btn-sm" data-activo="${esc(u.uid)}" data-valor="${u.activo ? '0' : '1'}">${u.activo ? 'Quitar acceso' : 'Devolver acceso'}</button>`}</td>
        </tr>`;
      }).join('')}</tbody></table>`;
    montarGrupo(grupo, lista, refrescar);
  } catch (e) {
    console.error(e);
    tabla.innerHTML = `<div class="empty-state">No se pudo cargar la lista de usuarios.</div>`;
    grupo.caja.textContent = 'Sin la lista de usuarios no se puede editar el grupo.';
  }
}
