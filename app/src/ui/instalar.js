// Instalar la app como programa (Chrome y Edge). Sin service worker: no se guarda ninguna copia para usar sin conexión.
import { estadoInstalacion } from '../domain/instalar.js';
import { aviso } from './base.js';
import { icon } from './icons.js';

// El navegador ofrece instalar con un aviso que llega una sola vez, muchas veces antes de entrar: se guarda desde el arranque.
let ofrecimiento = null;
let recienInstalada = false;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ofrecimiento = e; pintar(); });
window.addEventListener('appinstalled', () => { ofrecimiento = null; recienInstalada = true; pintar(); });

const estado = () => estadoInstalacion({ hayAviso: !!ofrecimiento, instalada: recienInstalada || window.matchMedia('(display-mode: standalone)').matches });

const CONTENIDO = {
  boton: () => `<button class="btn btn-primary" id="cfgInstalar">${icon('check')}Instalar en esta computadora</button>`,
  explicar: () => '<div class="cell-sub" id="cfgInstalarAyuda">En Chrome: menú ⋮ (arriba a la derecha) → “Transmitir, guardar y compartir” → “Instalar página como aplicación”. Si ahí dice “Abrir en Caruso”, ya está instalada.</div>',
  instalada: () => '<div class="cell-sub" id="cfgInstalada">Ya está instalada en esta computadora.</div>',
};

function pintar() {
  const caja = document.getElementById('cfgInstalacion');
  if (!caja) return;
  caja.innerHTML = CONTENIDO[estado()]();
  const boton = document.getElementById('cfgInstalar');
  if (boton) boton.onclick = instalar;
}

async function instalar() {
  const e = ofrecimiento;
  if (!e) return;
  ofrecimiento = null; // cada ofrecimiento sirve una sola vez
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === 'accepted') recienInstalada = true;
  } catch (err) {
    console.error('No se pudo instalar', err);
    aviso('No se pudo abrir la instalación. Probá desde el menú del navegador.');
  }
  pintar();
}

export const tarjetaInstalar = () => `<div class="card card-pad" style="margin-top:16px;">
  <div class="section-title" style="margin-bottom:4px;">Usar como programa</div>
  <div class="page-sub" style="margin-bottom:12px;">La app queda en el escritorio y en el menú Inicio, en su propia ventana. Sigue necesitando internet.</div>
  <div id="cfgInstalacion"></div></div>`;
export const montarInstalar = pintar;
