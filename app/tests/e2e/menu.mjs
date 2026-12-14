// Cómo se usa la barra de arriba desde las pruebas: las secciones y el tema están dentro de desplegables.
export async function irPorMenu(pg, ruta) {
  await pg.click(`#navList [data-grupo~="${ruta.slice(1)}"]`);
  await pg.click(`#navList .nav-item[data-nav="${ruta}"]`);
}

export async function abrirMenuUsuario(pg) {
  if (!(await pg.locator('#menu-usuario').isVisible())) await pg.click('#usuarioBtn');
}

export async function cambiarTema(pg) {
  await abrirMenuUsuario(pg);
  await pg.click('#temaBtn');
  await pg.keyboard.press('Escape');
}
