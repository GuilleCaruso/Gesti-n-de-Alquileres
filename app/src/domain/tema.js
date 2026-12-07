// Tema de colores de la app: claro (por defecto) u oscuro. Se recuerda en cada computadora.
// El script de app/index.html que lo aplica al abrir usa la misma clave y los mismos valores.
export const CLAVE_TEMA = 'caruso.tema';
export const TEMAS = ['claro', 'oscuro'];

export const temaValido = (v) => (TEMAS.includes(v) ? v : 'claro');
export const siguienteTema = (actual) => (temaValido(actual) === 'oscuro' ? 'claro' : 'oscuro');
export const etiquetaBotonTema = (actual) => (temaValido(actual) === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro');
