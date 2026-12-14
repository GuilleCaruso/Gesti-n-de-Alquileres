// Botón de tema claro/oscuro. La elección se guarda en esta computadora (como la de WhatsApp) y
// solo cambia el atributo data-theme de <html>: no se vuelve a dibujar la pantalla ni se toca la ruta.
import { CLAVE_TEMA, etiquetaBotonTema, siguienteTema, temaValido } from '../domain/tema.js';

const leer = () => { try { return temaValido(localStorage.getItem(CLAVE_TEMA)); } catch { return 'claro'; } };
const aplicar = (t) => { if (t === 'oscuro') document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme'); };
const guardar = (t) => { try { localStorage.setItem(CLAVE_TEMA, t); } catch { /* sin almacenamiento: el tema vale hasta cerrar la pestaña */ } };

const SOL = '<svg class="sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const LUNA = '<svg class="luna" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

export const botonTema = () => `<button class="nav-item tema-btn" id="temaBtn" type="button" role="menuitem" tabindex="-1">${SOL}${LUNA}<span class="tema-texto"></span></button>`;

export function montarBotonTema(btn) {
  const pintar = (t) => {
    btn.setAttribute('aria-label', etiquetaBotonTema(t));
    btn.querySelector('.tema-texto').textContent = t === 'oscuro' ? 'Claro' : 'Oscuro';
  };
  let actual = leer();
  aplicar(actual);
  pintar(actual);
  btn.addEventListener('click', () => { actual = siguienteTema(actual); guardar(actual); aplicar(actual); pintar(actual); });
}
