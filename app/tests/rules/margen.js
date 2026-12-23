// Mide cuántas expresiones de las 1000 que permite Firestore le sobran a una regla en su peor lote.
// Método: se le agrega relleno a una copia en memoria de las reglas (la de `pagos`, o la que se pida, al final de cada `allow create/update`)
// y se busca con búsqueda binaria el relleno más grande con el que el lote todavía entra.
// Calibrado en el emulador: un bloque `g10()` (10 `true` encadenados) cuesta 31 expresiones y `g1()` cuesta 4, así que el
// relleno se arma con bloques de 31 y de 4 (precisión de ±4). No es un conteo exacto: sirve para comparar versiones.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';

const LIMITE = 1000;

export function conRelleno(textoReglas, expresiones, coleccion = 'pagos') {
  const reglas = textoReglas.replace(/\r\n/g, '\n');
  const bloques = Math.floor(expresiones / 31);
  const sueltos = Math.floor((expresiones % 31) / 4);
  const llamadas = [...Array(bloques).fill('rellenoG10()'), ...Array(sueltos).fill('rellenoG1()')];
  const definiciones = `
      function rellenoG1() { return true; }
      function rellenoG10() { return ${Array(10).fill('true').join(' && ')}; }`;
  const inicio = reglas.indexOf(`match /${coleccion}/{id} {`);
  if (inicio < 0) throw new Error(`No encuentro match /${coleccion} en las reglas`);
  const fin = reglas.indexOf('\n    }\n', inicio);
  let bloque = reglas.slice(inicio, fin);
  const relleno = llamadas.length ? ' && ' + llamadas.join(' && ') : '';
  const cantidad = (bloque.match(/allow (create|update):[^;]*;/g) || []).length;
  if (cantidad !== 2) throw new Error('Esperaba un allow create y un allow update en ' + coleccion + ', hay ' + cantidad);
  bloque = bloque.replace(/(allow (?:create|update):[^;]*);/g, (_, a) => a + relleno + ';');
  bloque = bloque.replace(/(\n\s*allow read:)/, definiciones + '\n$1');
  return reglas.slice(0, inicio) + bloque + reglas.slice(fin);
}

// escenario: async (env) => { await sembrar...; return () => promesa del lote }.
// Devuelve cuántas expresiones libres quedan (0 si no entra ni sin relleno se marca como -1).
export async function medirMargen(reglas, escenario, coleccion) {
  const entra = async (n) => {
    const env = await initializeTestEnvironment({ projectId: 'demo-caruso-margen', firestore: { rules: conRelleno(reglas, n, coleccion), host: '127.0.0.1', port: 8080 } });
    try {
      await env.clearFirestore();
      const ejecutar = await escenario(env);
      await ejecutar();
      return true;
    } catch (e) {
      return false;
    } finally {
      await env.cleanup();
    }
  };
  if (!(await entra(0))) return -1;
  let bajo = 0;
  let alto = LIMITE;
  while (bajo < alto) {
    const medio = Math.ceil((bajo + alto) / 2);
    if (await entra(medio)) bajo = medio; else alto = medio - 1;
  }
  return bajo;
}
