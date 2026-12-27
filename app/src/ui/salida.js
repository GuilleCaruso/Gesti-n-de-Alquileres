// Salir y "Cambiar de usuario": antes de cerrar la sesión pregunta si se perdería algo.
// La recarga que deja todo limpio la hace main.js cuando cambia la sesión.
import { detenerDatos } from '../services/datos.js';
import { hayCambiosSinEnviar, salir } from '../services/sesion.js';
import { aviso, preguntarEnCapa, ventanaConDatos } from './base.js';
import { hayBorradoresSinGuardar } from './modulos/carmencita.js';
import { hayEntradaSinGuardar } from './modulos/entrada.js';

// campos escritos en la pantalla o en el panel (los filtros y buscadores no cuentan)
const tocados = (id) => [...(document.getElementById(id)?.querySelectorAll('input:not([data-filtro]), textarea:not([data-filtro])') || [])]
  .some((i) => !['file', 'checkbox', 'radio', 'hidden'].includes(i.type) && i.value !== i.defaultValue);

export const hayDatosSinGuardar = () => ventanaConDatos() || tocados('view') || tocados('caruPanel') || hayBorradoresSinGuardar() || hayEntradaSinGuardar();

async function cerrarSesion() {
  try {
    detenerDatos();
    await salir();
  } catch (e) {
    console.error(e);
    aviso('No se pudo cerrar la sesión. Recargá la página y volvé a intentar.');
  }
}

let preguntando = false;
export async function pedirSalir(accion) {
  if (preguntando || document.getElementById('capaSalida')) return;
  preguntando = true;
  try {
    const sinGuardar = hayDatosSinGuardar();
    const sinEnviar = await hayCambiosSinEnviar();
    if (!sinGuardar && !sinEnviar) { await cerrarSesion(); return; }
    preguntarEnCapa({ id: 'capaSalida', titulo: `¿${accion}?`, no: 'Seguir acá', si: accion, alSi: cerrarSesion, motivos: [
      sinGuardar ? 'Tenés datos sin guardar: lo que escribiste se pierde.' : '',
      sinEnviar ? 'Hay cambios que todavía no llegaron al servidor (revisá la conexión): si salís ahora se pierden.' : '',
    ].filter(Boolean) });
  } finally {
    preguntando = false;
  }
}
