// Cada página escucha la base en vivo: lo que escribió otro navegador (u otro usuario) le llega unos instantes
// después. Se vuelve a leer hasta que se vea (hasta 10 s). Si no llega, devuelve lo último que leyó y la
// comprobación que sigue falla.
export async function cuandoSeVea(leer, listo) {
  const limite = Date.now() + 10000;
  let valor = await leer();
  while (!listo(valor) && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 200));
    valor = await leer();
  }
  return valor;
}
