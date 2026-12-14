// La versión de pruebas se instala con otro nombre y otro ícono, para que no se confunda con la real.
// Solo es pruebas con VITE_ENTORNO=pruebas, el mismo criterio que src/firebase-config.js.
export const htmlPara = (html, entorno) => (entorno === 'pruebas' ? html.replace('href="/manifest.webmanifest"', 'href="/manifest-pruebas.webmanifest"') : html);

export const instalable = (entorno) => ({ name: 'caruso-instalable', transformIndexHtml: (html) => htmlPara(html, entorno) });
