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

// Antes de ir a otra pantalla: la ventana que se está guardando se cierra sola. Irse antes pregunta si se descarta y no cambia.
// Si la prueba la dejó abierta a propósito, se sigue a los 2 segundos.
export async function guardada(pg) {
  await pg.waitForFunction(() => !document.querySelector('#modalOverlay.show'), null, { timeout: 2000 }).catch((e) => { if (e.name !== 'TimeoutError') throw e; });
}
