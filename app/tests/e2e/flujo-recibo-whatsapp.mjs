// Enviar el recibo de una transferencia por WhatsApp: imagen, portapapeles o descarga, enlace del chat y botón sin celular.
// Lo que NO se puede probar acá: pegar de verdad en WhatsApp, navigator.share real en un celular, Edge y la app instalada.
import { mkdirSync, writeFileSync } from 'node:fs';
import { arrancar, ir, cerrarVentana, escribir, cuandoSeVea, ok } from './semilla.mjs';

const app = await arrancar({ puerto: 5240 });
try {
  const pg = await app.nueva('admin');
  await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  // anota en qué orden pasan las cosas y no abre nada de verdad
  const preparar = () => pg.evaluate(() => {
    window.__orden = []; window.__abiertos = []; window.__share = null;
    window.open = (u, n) => { window.__abiertos.push(u); window.__orden.push('chat'); };
    if (!window.__escribirOriginal) window.__escribirOriginal = navigator.clipboard.write.bind(navigator.clipboard);
    navigator.clipboard.write = async (x) => { await window.__escribirOriginal(x); window.__orden.push('portapapeles'); };
    delete navigator.share; delete navigator.canShare;
  });
  const abrirRecibo = async (fila) => {
    await cerrarVentana(pg);
    await ir(pg, '#/cobranzas');
    await pg.locator(`#view tr:has-text("${fila}") [data-accion="ver-recibo"]`).click();
    await pg.waitForSelector('#rwBloque');
  };
  const imagenCopiada = () => pg.evaluate(async () => {
    const [it] = await navigator.clipboard.read();
    if (!it.types.includes('image/png')) return { tipos: it.types };
    const blob = await it.getType('image/png');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const bmp = await createImageBitmap(blob);
    return { firma: [...bytes.slice(0, 4)].join(','), ancho: bmp.width, alto: bmp.height };
  });
  // Cuenta píxeles oscuros arriba y abajo del PNG: un recibo en blanco o cortado se nota acá. `fuente` es el PNG copiado.
  const pixelesDelPng = () => pg.evaluate(async () => {
    const [it] = await navigator.clipboard.read();
    const bmp = await createImageBitmap(await it.getType('image/png'));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const oscuros = (y0, y1) => { const d = g.getImageData(0, y0, c.width, y1 - y0).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 110 && d[i + 1] < 110 && d[i + 2] < 110 && d[i + 3] > 200) n++; return n; };
    const mitad = Math.floor(c.height / 2);
    return { ancho: c.width, alto: c.height, arriba: oscuros(0, mitad), abajo: oscuros(mitad, c.height), url: c.toDataURL('image/png') };
  });
  const aviso = () => pg.evaluate(() => document.getElementById('rwAviso')?.textContent || '');

  // ---- transferencia con dos inquilinos con celular: portapapeles y chat del primero
  await preparar();
  await abrirRecibo('Avenida del Ejemplo');
  const antes = await pg.evaluate(() => document.getElementById('printArea').innerHTML);
  ok('el botón está activo y dice lo que hace', await pg.locator('#rwBoton').isEnabled() && (await pg.locator('#rwBoton').textContent()).includes('Enviar recibo por WhatsApp'));
  ok('debajo del botón se explica cómo seguir', (await pg.locator('#rwBloque').textContent()).includes('Copia el recibo y abre el chat del inquilino. En WhatsApp: Ctrl+V y Enter.'));
  await pg.click('#rwBoton');
  await pg.waitForFunction(() => window.__abiertos.length > 0);
  const img = await imagenCopiada();
  ok('se copió un PNG al portapapeles', img.firma === '137,80,78,71');
  ok('la imagen sale del ancho del recibo impreso (720 px a doble resolución), no de la ventana', img.ancho === 1440 && img.alto > 300);
  const px = await pixelesDelPng();
  if (process.env.SHOTS) { mkdirSync(process.env.SHOTS, { recursive: true }); writeFileSync(`${process.env.SHOTS}/recibo-whatsapp.png`, Buffer.from(px.url.split(',')[1], 'base64')); }
  console.log('píxeles del PNG:', px.ancho, 'x', px.alto, 'oscuros arriba', px.arriba, 'abajo', px.abajo);
  ok('el PNG no está en blanco: tiene texto en la mitad de arriba', px.arriba > 10000);
  ok('el PNG no está cortado: tiene texto también en la mitad de abajo', px.abajo > 8000);
  ok('primero el portapapeles y después el chat', (await pg.evaluate(() => window.__orden)).join() === 'portapapeles,chat');
  const url = await pg.evaluate(() => window.__abiertos.at(-1));
  ok('abre WhatsApp Web con el celular del inquilino', url.startsWith('https://web.whatsapp.com/send?phone=5491100000000&text='));
  const texto = decodeURIComponent(url.split('text=')[1]);
  ok('el mensaje lleva nombre, mes, dirección, importe y operación', texto.startsWith('Hola María de los Ángeles, te enviamos el recibo del alquiler de Diciembre 2026 de Avenida del Ejemplo') && texto.includes('(transferencia, Op. N° ABCDEFGHIJ1234567890KLMNOPQRST0987654321). Gracias. Caruso Propiedades'));
  ok('el aviso explica Ctrl+V', (await aviso()).startsWith('Listo: el recibo está copiado y se abrió el chat de María de los Ángeles. En WhatsApp, apretá Ctrl+V'));
  await pg.waitForTimeout(3500);
  ok('el aviso no desaparece solo', (await aviso()).length > 0 && await pg.locator('#rwAviso').isVisible());
  ok('queda una sola copia del recibo en la página', await pg.locator('.receipt-print').count() === 1);
  ok('no se tocó lo que se imprime', (await pg.evaluate(() => document.getElementById('printArea').innerHTML)) === antes);

  // ---- "Copiar recibo": vuelve a copiar la imagen, sin abrir WhatsApp
  await preparar();
  await abrirRecibo('Avenida del Ejemplo');
  ok('hay botones Copiar recibo y Descargar recibo, activos', await pg.locator('#rwCopiar').isEnabled() && await pg.locator('#rwDescargar').isEnabled() && (await pg.locator('#rwCopiar').textContent()).includes('Copiar recibo') && (await pg.locator('#rwDescargar').textContent()).includes('Descargar recibo'));
  await pg.click('#rwCopiar');
  await pg.waitForFunction(() => window.__orden.includes('portapapeles'));
  const pxCopia = await pixelesDelPng();
  ok('Copiar recibo copia el mismo PNG, con el recibo completo', pxCopia.ancho === 1440 && pxCopia.arriba > 10000 && pxCopia.abajo > 8000);
  ok('Copiar recibo no abre WhatsApp', (await pg.evaluate(() => window.__abiertos.length)) === 0);
  const avCopia = await cuandoSeVea(aviso, (t) => t);
  ok('el aviso de copiar explica Ctrl+V y Enter', avCopia === 'Listo: el recibo está copiado. En WhatsApp, apretá Ctrl+V para pegar el recibo y Enter para enviarlo.');

  // ---- "Descargar recibo": baja el PNG, sin abrir WhatsApp
  const [bajada] = await Promise.all([pg.waitForEvent('download'), pg.click('#rwDescargar')]);
  ok('Descargar recibo baja recibo-<contrato>-<mes>.png', bajada.suggestedFilename() === 'recibo-102-2026-12.png');
  ok('Descargar recibo no abre WhatsApp', (await pg.evaluate(() => window.__abiertos.length)) === 0);
  ok('el aviso dice que se descargó', (await cuandoSeVea(aviso, (t) => t)).includes('recibo-102-2026-12.png'));

  // ---- si la copia falla, el aviso lo dice y sugiere "Descargar recibo"
  await preparar();
  await pg.evaluate(() => { navigator.clipboard.write = async () => { throw new Error('sin permiso'); }; });
  await abrirRecibo('Avenida del Ejemplo');
  await pg.click('#rwCopiar');
  const avFalla = await cuandoSeVea(aviso, (t) => t);
  ok('si falla la copia el aviso lo dice y sugiere Descargar recibo', avFalla.startsWith('No se pudo copiar el recibo') && avFalla.includes('Descargar recibo'));
  ok('si falla la copia no se abre WhatsApp', (await pg.evaluate(() => window.__abiertos.length)) === 0);

  // ---- con el tema oscuro el recibo sale igual: blanco con texto oscuro
  await preparar();
  await pg.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await abrirRecibo('Avenida del Ejemplo');
  await pg.click('#rwCopiar');
  await pg.waitForFunction(() => window.__orden.includes('portapapeles'));
  const pxOscuro = await pixelesDelPng();
  ok('con tema oscuro el PNG sigue siendo el recibo completo, igual que con el claro', pxOscuro.ancho === 1440 && pxOscuro.alto === px.alto && pxOscuro.arriba === px.arriba && pxOscuro.abajo === px.abajo);
  await pg.evaluate(() => document.documentElement.removeAttribute('data-theme'));

  // ---- con "aplicación" de escritorio
  await pg.evaluate(() => localStorage.setItem('caruso.whatsapp', 'app'));
  await preparar(); await abrirRecibo('Avenida del Ejemplo');
  await pg.click('#rwBoton');
  await pg.waitForFunction(() => window.__abiertos.length > 0);
  ok('con "aplicación" abre WhatsApp de escritorio', (await pg.evaluate(() => window.__abiertos.at(-1))).startsWith('whatsapp://send?phone=5491100000000'));
  await pg.evaluate(() => localStorage.removeItem('caruso.whatsapp'));

  // ---- el portapapeles falla: se descarga la imagen y se abre igual el chat
  await preparar();
  await pg.evaluate(() => { navigator.clipboard.write = async () => { throw new Error('sin permiso'); }; });
  await abrirRecibo('Avenida del Ejemplo');
  const [descarga] = await Promise.all([pg.waitForEvent('download'), pg.click('#rwBoton')]);
  ok('descarga recibo-<contrato>-<mes>.png', descarga.suggestedFilename() === 'recibo-102-2026-12.png');
  await pg.waitForFunction(() => window.__abiertos.length > 0);
  ok('igual abre el chat', (await pg.evaluate(() => window.__abiertos.length)) === 1);
  const av = await aviso();
  ok('el aviso dice que se descargó y que hay que adjuntar', av.startsWith('Recibo descargado: adjuntalo en WhatsApp') && av.includes('recibo-102-2026-12.png'));

  // ---- en la computadora, aunque el navegador ofrezca compartir, se usa el portapapeles
  await preparar();
  await pg.evaluate(() => { navigator.share = async () => { window.__share = 'llamado'; }; navigator.canShare = () => true; });
  await abrirRecibo('Avenida del Ejemplo');
  await pg.click('#rwBoton');
  await pg.waitForFunction(() => window.__abiertos.length > 0);
  ok('en escritorio no usa compartir', (await pg.evaluate(() => window.__share)) === null && (await pg.evaluate(() => window.__orden)).join() === 'portapapeles,chat');

  // ---- en el celular (puntero táctil) con compartir: adjunta imagen y texto, sin abrir el chat
  await preparar();
  await pg.evaluate(() => {
    const mq = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q.includes('pointer: coarse') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mq(q));
    navigator.share = async (x) => { window.__share = { archivos: x.files.map((f) => f.name + ':' + f.type), text: x.text }; };
    navigator.canShare = (x) => x.files.length === 1;
  });
  await abrirRecibo('Avenida del Ejemplo');
  await pg.click('#rwBoton');
  const share = await cuandoSeVea(() => pg.evaluate(() => window.__share), (v) => v);
  ok('en el celular comparte el PNG con el texto', share && share.archivos[0] === 'recibo-102-2026-12.png:image/png' && share.text.startsWith('Hola María de los Ángeles'));
  ok('al compartir no abre el chat', (await pg.evaluate(() => window.__abiertos.length)) === 0);
  await pg.reload(); await pg.waitForSelector('.page-title');
  await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']);

  // ---- un cobro en efectivo no tiene el botón
  await preparar();
  await ir(pg, '#/cobranzas');
  await pg.locator('#view tr:has-text("Las Lilas 640") [data-accion="ver-recibo"]').click();
  await pg.waitForSelector('#imprimirRecibo');
  ok('en efectivo no hay botón de WhatsApp', await pg.locator('#rwBloque').count() === 0);
  await cerrarVentana(pg);

  // ---- el primer inquilino sin celular: usa el del segundo (con 0 adelante)
  await escribir('personas/per16', { nombre: 'María de los Ángeles', apellido: 'Ensayo Supuesto Imaginario', roles: ['Inquilino'] });
  await escribir('personas/per18', { nombre: 'Elena', apellido: 'Muestra', roles: ['Inquilino'], telefono: '0 11 5555-1234' });
  await pg.reload(); await pg.waitForSelector('.page-title');
  await preparar();
  await abrirRecibo('Avenida del Ejemplo');
  await pg.click('#rwBoton');
  await pg.waitForFunction(() => window.__abiertos.length > 0);
  const url2 = await pg.evaluate(() => window.__abiertos.at(-1));
  ok('con el primero sin celular escribe al segundo', url2.includes('phone=5491155551234&') && decodeURIComponent(url2).startsWith('https://web.whatsapp.com/send?phone=5491155551234&text=Hola Elena,'));

  // ---- ninguno con celular válido (un 15 + 8 dígitos, sin característica): botón apagado y enlace a la ficha
  await escribir('personas/per18', { nombre: 'Elena', apellido: 'Muestra', roles: ['Inquilino'], telefono: '15 5555-1234' });
  await pg.reload(); await pg.waitForSelector('.page-title');
  await preparar();
  await abrirRecibo('Avenida del Ejemplo');
  ok('sin celular válido el botón de WhatsApp está deshabilitado', await pg.locator('#rwBloque button:has-text("Enviar recibo por WhatsApp")').isDisabled());
  ok('sin celular válido se puede copiar y descargar igual', await pg.locator('#rwCopiar').isEnabled() && await pg.locator('#rwDescargar').isEnabled());
  ok('dice que falta el celular', (await pg.locator('#rwBloque').textContent()).includes('El inquilino no tiene un celular válido cargado'));
  await pg.click('#rwFicha');
  await pg.waitForSelector('#peTel');
  ok('el enlace abre la ficha del inquilino', (await pg.locator('.section-title').last().textContent()).includes('María de los Ángeles'));
  await pg.click('[data-cerrar]');
  ok('sin celular no se abrió ningún chat', (await pg.evaluate(() => window.__abiertos.length)) === 0);

  ok('sin errores en la página', app.errores.length === 0);
  if (app.errores.length) console.log(app.errores);
} finally {
  await app.cerrar();
}
