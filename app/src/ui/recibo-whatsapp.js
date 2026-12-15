// Mandar por WhatsApp la imagen del recibo. wa.me no adjunta archivos: se copia la imagen al portapapeles
// y se abre el chat con el texto escrito; quien lo manda pega con Ctrl+V. Nada se sube a internet.
import { abrirWhatsApp, descargar } from './base.js';

const ANCHO_RECIBO = 720; // el del recibo impreso: la imagen sale igual sin importar el tamaño de la ventana

// Dibuja el recibo en una copia fuera de pantalla y devuelve el PNG (blanco y negro: el recibo ya lo es en su CSS).
export async function imagenDelRecibo(recibo) {
  const { toBlob } = await import('html-to-image');
  const caja = document.createElement('div');
  caja.style.cssText = `position:fixed; left:-10000px; top:0; width:${ANCHO_RECIBO}px; background:#fff;`;
  caja.appendChild(recibo.cloneNode(true));
  document.body.appendChild(caja);
  try {
    const blob = await toBlob(caja, { backgroundColor: '#fff', pixelRatio: 2, width: ANCHO_RECIBO });
    if (!blob) throw new Error('El navegador no pudo dibujar el recibo');
    return blob;
  } finally {
    caja.remove();
  }
}

const esCelularTactil = () => !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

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
  let via = 'descargado';
  if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
    try {
      // primero el portapapeles y recién después el chat: al abrir WhatsApp la pestaña pierde el foco y el navegador lo rechazaría
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': imagen })]);
      via = 'copiado';
    } catch (e) {
      console.error(e);
    }
  }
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
