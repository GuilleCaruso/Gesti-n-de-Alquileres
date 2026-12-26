// Todas las pruebas abren el navegador desde acá. No llega a las tipografías de Google: la página espera a que
// bajen, y si Google tarda más de 30 segundos la prueba falla y no se publica.
// `tipografias: true`: solo para la prueba que mide con ellas (flujo-cortes).
import { chromium } from 'playwright';

export const opcionesNavegador = ({ tipografias = false } = {}) => ({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: tipografias ? [] : ['--host-resolver-rules=MAP fonts.googleapis.com ~NOTFOUND, MAP fonts.gstatic.com ~NOTFOUND'],
});
export const abrirNavegador = (opciones) => chromium.launch(opcionesNavegador(opciones));

// El navegador anota en la consola el pedido bloqueado: no es un error de la app. Cualquier otro sigue contando.
export const esTipografiaBloqueada = (mensaje) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(mensaje.location().url);
