// Genera los íconos de la app instalada a partir de assets/logo-caruso.png. Se corre a mano si cambia el logo:
//   node scripts/iconos.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const logo = 'data:image/png;base64,' + readFileSync(join(app, '../assets/logo-caruso.png')).toString('base64');

const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const pg = await b.newPage();
for (const pruebas of [false, true]) {
  for (const lado of [192, 512]) {
    for (const recortable of [false, true]) {
      const png = await pg.evaluate(async ({ logo, lado, recortable, pruebas }) => {
        const img = new Image();
        img.src = logo;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = c.height = lado;
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        // el fondo del real es el verde del propio logo; el de pruebas, rojo, para que se vea de lejos
        g.drawImage(img, 0, 0, 1, 1, 0, 0, lado, lado);
        if (pruebas) { g.fillStyle = '#B3261E'; g.fillRect(0, 0, lado, lado); }
        // un ícono recortable deja lo importante dentro del círculo central (80 %)
        const ancho = lado * (recortable ? (pruebas ? 0.62 : 0.70) : 0.90);
        const alto = ancho * img.height / img.width;
        const y = pruebas ? lado * (recortable ? 0.42 : 0.39) - alto / 2 : (lado - alto) / 2;
        g.drawImage(img, (lado - ancho) / 2, y, ancho, alto);
        if (pruebas) {
          g.fillStyle = '#FFFFFF';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.font = `900 ${lado * (recortable ? 0.12 : 0.17)}px Arial`;
          g.fillText('PRUEBAS', lado / 2, lado * (recortable ? 0.70 : 0.79));
        }
        return c.toDataURL('image/png').split(',')[1];
      }, { logo, lado, recortable, pruebas });
      writeFileSync(join(app, 'public/iconos', `${pruebas ? 'pruebas-' : ''}${recortable ? 'recortable-' : ''}${lado}.png`), Buffer.from(png, 'base64'));
    }
  }
}
await b.close();
