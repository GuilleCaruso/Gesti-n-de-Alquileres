// Cerrar una ventana con datos escritos (Esc y clic afuera). Hoy se pierde lo escrito sin avisar.
import { arrancar, ir, cerrarVentana, ok, conocida } from './semilla.mjs';

const app = await arrancar({ puerto: 5233 });
try {
  const pg = await app.nueva('admin');
  const escribir = async () => {
    await ir(pg, '#/personas');
    await pg.click('[data-accion="nueva-persona"]');
    await pg.fill('#peNombre', 'Nombre escrito a medias');
    ok('se puede escribir en la ventana', (await pg.inputValue('#peNombre')) === 'Nombre escrito a medias');
  };
  // lo escrito sigue ahí si la ventana no se cerró (o preguntó antes) y el campo conserva el texto
  const sigue = async () => {
    await pg.waitForTimeout(400);
    return (await pg.locator('#modalOverlay.show #peNombre').count()) === 1 && (await pg.inputValue('#peNombre')) === 'Nombre escrito a medias';
  };

  await escribir();
  await pg.keyboard.press('Escape');
  conocida('con datos escritos, Esc no los tira', await sigue(), 'se corrige en el rediseño');

  await cerrarVentana(pg);
  await escribir();
  await pg.mouse.click(5, 5);
  conocida('con datos escritos, un clic afuera no los tira', await sigue(), 'se corrige en el rediseño');

  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
