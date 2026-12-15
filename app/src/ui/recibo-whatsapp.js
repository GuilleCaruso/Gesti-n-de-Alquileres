// Mandar por WhatsApp la imagen del recibo. wa.me no adjunta archivos: se copia la imagen al portapapeles
// y se abre el chat con el texto escrito; quien lo manda pega con Ctrl+V. Nada se sube a internet.
import { abrirWhatsApp, descargar } from './base.js';

const ANCHO_RECIBO = 720; // el del recibo impreso: la imagen sale igual sin importar el tamaño de la ventana

// html-to-image copia los estilos calculados del nodo que captura: si ese nodo está corrido fuera de la vista
// (position:fixed, left negativo) el PNG sale en blanco. Por eso el corrimiento va en un contenedor padre y se
// captura el hijo, que queda sin corrimiento y con fondo blanco.
const imagenesCargadas = (nodo) => Promise.all([...nodo.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((res) => {
  img.addEventListener('load', res, { once: true });
  img.addEventListener('error', res, { once: true }); // un logo que no carga no tiene que trabar el recibo
}))));

// Dibuja el recibo en una copia fuera de pantalla y devuelve el PNG (blanco y negro: el recibo ya lo es en su CSS).
export async function imagenDelRecibo(recibo) {
  const { toBlob } = await import('html-to-image');
  const fuera = document.createElement('div');
  fuera.style.cssText = 'position:fixed; left:-10000px; top:0;';
  const caja = document.createElement('div');
  caja.style.cssText = `width:${ANCHO_RECIBO}px; background:#fff;`;
  caja.appendChild(recibo.cloneNode(true));
  fuera.appendChild(caja);
  document.body.appendChild(fuera);
  try {
    await Promise.all([document.fonts ? document.fonts.ready : null, imagenesCargadas(caja)]);
    const blob = await toBlob(caja, { backgroundColor: '#fff', pixelRatio: 2, width: ANCHO_RECIBO });
    if (!blob) throw new Error('El navegador no pudo dibujar el recibo');
    return blob;
  } finally {
    fuera.remove();
  }
}

const esCelularTactil = () => !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

// Copia el PNG al portapapeles. Devuelve true si se pudo; si no, false (el motivo queda en la consola).
export async function copiarImagen(imagen) {
  if (!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem)) return false;
  try {
    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': imagen })]);
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

export const descargarImagen = async (imagen, archivo) => descargar(await imagen, archivo);

export const textoAvisoCopia = (copiado) => (copiado
  ? 'Listo: el recibo está copiado. En WhatsApp, apretá Ctrl+V para pegar el recibo y Enter para enviarlo.'
  : 'No se pudo copiar el recibo. Probá con "Descargar recibo" y adjuntalo en WhatsApp.');

// Todo dentro del mismo clic. `imagen` es la promesa del PNG (se empieza a armar al abrir el recibo).
// Devuelve cómo terminó: 'compartido' | 'copiado' | 'descargado' | 'cancelado'.
export async function enviarRecibo({ imagen, telefono, mensaje, archivo }) {
  if (esCelularTactil() && navigator.share && navigator.canShare) {
    const file = new File([await imagen], archivo, { type: 'image/png' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: mensaje });
        return { via: 'compartido' };
      } catch (e) {
        if (e && e.name === 'AbortError') return { via: 'cancelado' };
        console.error(e); // si compartir falla se prueba con el portapapeles
      }
    }
  }
  // primero el portapapeles y recién después el chat: al abrir WhatsApp la pestaña pierde el foco y el navegador lo rechazaría
  const via = (await copiarImagen(imagen)) ? 'copiado' : 'descargado';
  if (via === 'descargado') descargar(await imagen, archivo);
  abrirWhatsApp(telefono, mensaje);
  return { via, archivo };
}

export const textoAvisoEnvio = ({ via, archivo }, nombre) => ({
  copiado: `Listo: el recibo está copiado y se abrió el chat de ${nombre}. En WhatsApp, apretá Ctrl+V para pegar el recibo y Enter para enviarlo.`,
  descargado: `Recibo descargado: adjuntalo en WhatsApp. El recibo se descargó como ${archivo}. En WhatsApp, adjuntalo con el clip y envialo.`,
  compartido: 'Listo: el recibo se compartió. Si no lo viste salir, revisá el chat en WhatsApp.',
  cancelado: '',
}[via]);
