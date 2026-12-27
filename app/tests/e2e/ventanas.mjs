// Cerrar ventanas en las pruebas.
// La cierra la app, sin preguntar por lo escrito: así el historial queda como en el uso real.
export async function cerrarVentana(pg) {
  await pg.evaluate(async () => { (await import('/src/ui/base.js')).cerrarModal(); });
  await pg.waitForFunction(() => !history.state?.capa || document.querySelector('#caruFondo.show'));
}

// Cancelar una ventana con datos escritos: la app pregunta, y acá se descarta.
export async function cancelarYDescartar(pg) {
  await pg.click('#modalOverlay.show [data-cerrar]');
  await pg.click('#capaDescartar #capaSalir');
}
