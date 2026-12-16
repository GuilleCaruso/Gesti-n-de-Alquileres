// Prueba de punta a punta de "Entrada" en Administración:
// empleado completa, cierra, retoma y envía; admin ve aviso en Inicio y devuelve con comentario;
// empleado corrige y reenvía; editar enviada vuelve a borrador; admin confirma (con Antes -> Después);
// quedan creados propiedad, personas y contrato con varios garantes; aparece en Cobranzas en su primer mes;
// editar contrato no pierde garantes; borrado bloqueado para todos los garantes; concurrencia con 2 navegadores;
// descarte con motivo y vista celular.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ZONA } from './zona.mjs';
import { cuandoSeVea } from './esperas.mjs';
import { irPorMenu } from './menu.mjs';

const VITE_BIN = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite/bin/vite.js');
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const BASE = 'http://127.0.0.1:5246/';
const ok = (n, c) => { console.log((c ? 'OK    ' : 'FALLA ') + n); if (!c) process.exitCode = 1; };

async function crearUsuario(email, password, localId) {
  const r = await fetch(`${AUTH}/projects/demo-caruso/accounts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ localId, email, password }),
  });
  const j = await r.json();
  if (!j.localId) throw new Error('No se pudo crear ' + email + ': ' + JSON.stringify(j));
}

const vite = spawn(process.execPath, [VITE_BIN, '--port', '5246', '--strictPort', '--host', '127.0.0.1'], {
  env: { ...process.env, VITE_EMULADOR: '1' }, stdio: 'ignore',
});

try {
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-caruso/accounts', { method: 'DELETE' });
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-caruso/databases/(default)/documents', { method: 'DELETE' });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }

  await crearUsuario('guillermo@test.com', 'clave-admin-1', 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2');
  await crearUsuario('anto@test.com', 'clave-emp-1', 'empEntrada1');

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errores = [];
  const abrir = async (email, clave) => {
    const ctx = await browser.newContext({ timezoneId: ZONA, viewport: { width: 1366, height: 768 } });
    await ctx.addInitScript(() => { window.print = () => {}; });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
    await pg.goto(BASE);
    await pg.fill('#loginEmail', email);
    await pg.fill('#loginClave', clave);
    await pg.click('#loginBtn');
    await pg.waitForSelector('.page-title:has-text("Hola")');
    return pg;
  };
  const ir = async (pg, ruta) => { await pg.evaluate((r) => { location.hash = r; }, ruta); await pg.waitForTimeout(350); };
  const texto = async (pg, sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');

  const admin = await abrir('guillermo@test.com', 'clave-admin-1');
  await ir(admin, '#/usuarios');
  await admin.fill('#nuUid', 'empEntrada1');
  await admin.fill('#nuNombre', 'Anto');
  await admin.click('#nuGuardar');
  await admin.waitForSelector('td:has-text("Anto")');

  // Sembramos una persona existente para probar detección de DNI + "Usar esta persona" + Antes/Después
  await admin.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    await m.guardar('personas', 'propExist1', {
      nombre: 'Elena', apellido: 'Mendoza', dni: '22.333.444', telefono: '11 4000-1111', domicilio: 'Vieja 10', roles: ['Propietario'],
    });
  });

  const emp = await abrir('anto@test.com', 'clave-emp-1');

  // ---------- 1. Empleado entra por menú a Administración -> Entrada y carga pasos 1 a 4 ----------
  await irPorMenu(emp, '/entrada');
  await emp.waitForSelector('.page-title:has-text("Entrada")');
  await emp.click('button:has-text("Nueva entrada")');
  await emp.waitForSelector('#entP1Dir');

  // Paso 1: Propiedad nueva
  await emp.fill('#entP1Dir', 'Los Ceibos 742');
  await emp.fill('#entP1Loc', 'Villa Ficticia');
  await emp.fill('#entP1Partido', 'Moreno');
  await emp.fill('#entP1Desc', 'Casa de 3 ambientes con jardín al frente');
  await emp.fill('#entP1Inst', 'Cocina a gas, termotanque y dos aires');
  await emp.click('#entSiguienteBtn');
  await emp.waitForSelector('#p2Nombre');

  // Paso 2: Propietario — escribe DNI de Elena (ya existente) -> ofrece usar esa persona
  await emp.fill('#p2Dni', '22333444');
  await emp.waitForSelector('[data-usar-persona="propExist1"]');
  ok('detecta DNI existente y ofrece usar esa persona', (await texto(emp, '[data-dni-aviso="p2"]')).includes('Elena Mendoza'));
  await emp.click('[data-usar-persona="propExist1"]');
  await emp.waitForSelector('#p2Dom');
  // modifica domicilio y completa campos de contrato (deberá salir en Antes -> Después al confirmar)
  await emp.selectOption('#p2Trat', 'Señora');
  await emp.fill('#p2Nac', 'Argentina');
  await emp.fill('#p2EstCiv', 'Casada');
  await emp.fill('#p2Dom', 'Av. Ficticia 900');
  await emp.click('#entSiguienteBtn');
  await emp.waitForSelector('#p3_0Nombre');

  // Paso 3: Dos inquilinos nuevos
  await emp.fill('#p3_0Nombre', 'Lucas');
  await emp.fill('#p3_0Apellido', 'Rojas');
  await emp.fill('#p3_0Dni', '33.444.555');
  await emp.selectOption('#p3_0Trat', 'Señor');
  await emp.fill('#p3_0Nac', 'Argentina');
  await emp.fill('#p3_0EstCiv', 'Soltero');
  await emp.click('#entAgregarInquilino');
  await emp.waitForSelector('#p3_1Nombre');
  await emp.fill('#p3_1Nombre', 'Camila');
  await emp.fill('#p3_1Apellido', 'Ibarra');
  await emp.fill('#p3_1Dni', '34.555.666');
  await emp.selectOption('#p3_1Trat', 'Señora');
  await emp.fill('#p3_1Nac', 'Argentina');
  await emp.fill('#p3_1EstCiv', 'Soltera');
  await emp.click('#entSiguienteBtn');
  await emp.waitForSelector('#entAgregarGarante');

  // Paso 4: Dos garantes nuevos
  await emp.click('#entAgregarGarante');
  await emp.waitForSelector('#p4_0Nombre');
  await emp.fill('#p4_0Nombre', 'Martín');
  await emp.fill('#p4_0Apellido', 'Navarro');
  await emp.fill('#p4_0Dni', '25.666.777');
  await emp.selectOption('#p4_0Trat', 'Señor');
  await emp.fill('#p4_0Nac', 'Argentina');
  await emp.fill('#p4_0EstCiv', 'Casado');
  await emp.fill('#p4_0Dom', 'Calle Inventada 111');

  await emp.click('#entAgregarGarante');
  await emp.waitForSelector('#p4_1Nombre');
  await emp.fill('#p4_1Nombre', 'Paula');
  await emp.fill('#p4_1Apellido', 'Acosta');
  await emp.fill('#p4_1Dni', '26.777.888');
  await emp.selectOption('#p4_1Trat', 'Señora');
  await emp.fill('#p4_1Nac', 'Argentina');
  await emp.fill('#p4_1EstCiv', 'Divorciada');
  await emp.fill('#p4_1Dom', 'Calle Inventada 222');
  await emp.click('#entGuardarPasoBtn');
  await cuandoSeVea(() => emp.locator('#entWizard .badge:has-text("Cambios sin guardar")').count(), (n) => n === 0);

  // ---------- 2. Cierra/recarga (simula seguir otro día) y retoma el borrador ----------
  const urlEntrada = await emp.evaluate(() => location.hash);
  const entradaId = urlEntrada.match(/#\/entrada\/([^?]+)/)[1];
  await emp.reload();
  await emp.waitForSelector('#entWizard');
  // Navegamos a Paso 5 para completar Condiciones
  await emp.click('[data-ir-paso="5"]');
  await emp.waitForSelector('#entP5Numero');

  // Primer mes = mes actual para comprobar enseguida en Cobranzas
  const hoyMes = await emp.evaluate(async () => {
    const h = await import('/src/domain/hoy.js');
    return h.hoyArgentina().slice(0, 7);
  });
  const [anioIni, mesIni] = hoyMes.split('-');
  await emp.fill('#entP5Numero', '7701');
  await emp.fill('#entP5Destino', 'Vivienda familiar');
  await emp.fill('#entP5Inicio', `01/${mesIni}/${anioIni}`);
  await emp.dispatchEvent('#entP5Inicio', 'change');
  await emp.fill('#entP5Alquiler', '480000');
  await emp.fill('#entP5DiaDesde', '1');
  await emp.fill('#entP5DiaHasta', '10');
  await emp.fill('#entP5Multa', '0.5');
  await emp.fill('#entP5ServCargo', 'Luz, gas y agua');
  await emp.fill('#entP5Deposito', '480000');
  await emp.fill('#entP5PrimerMes', 'Primer mes completo');
  await emp.click('#entSiguienteBtn');
  await emp.waitForSelector('#entEnviarBtn');

  ok('en Paso 6 se muestra Antes y Después para el propietario existente', (await texto(emp, '#entCambiosExistentes')).includes('Vieja 10') && (await texto(emp, '#entCambiosExistentes')).includes('Av. Ficticia 900'));

  // Enviar a confirmar
  await emp.click('#entEnviarBtn');
  await cuandoSeVea(() => texto(emp, '#entWizard'), (t) => t.includes('Para confirmar'));
  ok('empleado envía la entrada a confirmar', true);

  // Verificar que editar una entrada enviada la vuelve a borrador
  await emp.click('[data-ir-paso="5"]');
  await emp.waitForSelector('#entP5Obs');
  await emp.fill('#entP5Obs', 'Nota inicial');
  await emp.click('#entSiguienteBtn');
  await cuandoSeVea(() => texto(emp, '#entWizard'), (t) => t.includes('Borrador'));
  ok('editar una entrada enviada la vuelve a borrador', true);

  // Vuelve a enviar a confirmar
  await emp.click('#entEnviarBtn');
  await cuandoSeVea(() => texto(emp, '#entWizard'), (t) => t.includes('Para confirmar'));

  // ---------- 3. Admin ve aviso en Inicio y devuelve con comentario ----------
  await ir(admin, '#/inicio');
  await cuandoSeVea(() => admin.locator('#avisoEntradas').count(), (n) => n === 1);
  ok('Inicio avisa al administrador cuántas entradas hay para confirmar', (await texto(admin, '#avisoEntradas')).includes('1 entrada para confirmar'));
  await admin.click('#avisoEntradas a');
  await admin.waitForSelector('td:has-text("Los Ceibos 742")');
  await admin.click('tr:has-text("Los Ceibos 742")');
  await admin.waitForSelector('#entDevolverBtn');

  await admin.click('#entDevolverBtn');
  await admin.waitForSelector('#entDevTexto');
  await admin.fill('#entDevTexto', 'Corregir el monto del alquiler a 500000');
  await admin.click('#entDevOk');
  await cuandoSeVea(() => texto(admin, '#entWizard'), (t) => t.includes('Borrador'));
  ok('administrador devuelve la entrada con comentario', true);

  // ---------- 4. Empleado ve comentario, corrige y reenvía ----------
  await cuandoSeVea(() => emp.locator('#entDevolucionBanner').count(), (n) => n === 1);
  ok('empleado ve el comentario de devolución', (await texto(emp, '#entDevolucionBanner')).includes('500000'));
  await emp.click('[data-ir-paso="5"]');
  await emp.waitForSelector('#entP5Alquiler');
  await emp.fill('#entP5Alquiler', '500000');
  await emp.click('#entSiguienteBtn');
  await emp.waitForSelector('#entEnviarBtn');
  await emp.click('#entEnviarBtn');
  await cuandoSeVea(() => texto(emp, '#entWizard'), (t) => t.includes('Para confirmar'));

  // ---------- 5. Antes de confirmar, nada se creó en propiedades/contratos ----------
  const antesConf = await admin.evaluate(async () => {
    const m = await import('/src/services/datos.js');
    return { props: m.datos().propiedades.length, contratos: m.datos().contratos.length, personas: m.datos().personas.length };
  });
  ok('nada se crea antes de confirmar', antesConf.props === 0 && antesConf.contratos === 0 && antesConf.personas === 1);

  // ---------- 6. Admin confirma y verifica creación en lote + Cobranzas + multi-garantes ----------
  await cuandoSeVea(() => admin.locator('#entConfirmarBtn').count(), (n) => n === 1);
  await admin.click('#entConfirmarBtn');
  await admin.waitForSelector('#entConfirmarDefBtn');
  const modalTxt = await texto(admin, '#modalOverlay .modal-box');
  ok('modal de confirmación muestra Antes y Después', modalTxt.includes('Vieja 10') && modalTxt.includes('Av. Ficticia 900'));
  await admin.click('#entConfirmarDefBtn');
  await cuandoSeVea(() => texto(admin, '#entWizard'), (t) => t.includes('Entrada confirmada'));
  ok('administrador confirma la entrada en un solo lote', true);

  // Verificar que propiedad, personas (1 existente actualizada + 2 inquilinos + 2 garantes) y contrato quedaron creados
  await admin.click('button:has-text("Ver contrato creado")');
  await admin.waitForSelector('.ficha-title:has-text("Los Ceibos 742")');
  const fichaTxt = await texto(admin, '#view');
  ok('la ficha del contrato muestra los dos garantes', fichaTxt.includes('Martín Navarro') && fichaTxt.includes('Paula Acosta'));
  ok('la ficha del contrato muestra destino, multa y servicios a cargo', fichaTxt.includes('Vivienda familiar') && fichaTxt.includes('0.5%') && fichaTxt.includes('Luz, gas y agua'));

  // Editar contrato NO pierde ninguno de los dos garantes
  await admin.click('[data-accion="editar-contrato"]');
  await admin.waitForSelector('#ctObs');
  await admin.fill('#ctObs', 'Editado desde Contratos');
  await admin.click('#ctGuardar');
  await admin.waitForSelector('#modalOverlay:not(.show)');
  await cuandoSeVea(() => texto(admin, '#view'), (t) => t.includes('Editado desde Contratos'));
  const fichaPostEdit = await texto(admin, '#view');
  ok('editar un contrato con varios garantes no pierde ninguno', fichaPostEdit.includes('Martín Navarro') && fichaPostEdit.includes('Paula Acosta'));

  // Verificar que el 2° garante figura en Personas ("Garante de") y no se puede borrar
  await ir(admin, '#/personas');
  await admin.waitForSelector('td:has-text("Acosta, Paula")');
  await admin.click('tr:has-text("Acosta, Paula")');
  await admin.waitForSelector('#modalOverlay.show');
  ok('en Personas el 2° garante figura como "Garante de"', (await texto(admin, '#modalOverlay .modal-box')).includes('Los Ceibos 742'));
  await admin.click('[data-accion="borrar-persona"]');
  await admin.waitForSelector('#toast.show');
  ok('no se puede borrar al 2° garante porque figura en el contrato', (await texto(admin, '#toast')).includes('No se puede borrar'));
  await admin.keyboard.press('Escape');

  // Verificar que el propietario existente fue actualizado con el nuevo domicilio
  await admin.click('tr:has-text("Mendoza, Elena")');
  await admin.waitForSelector('#peDom');
  ok('la persona existente quedó actualizada con el nuevo domicilio', (await admin.inputValue('#peDom')) === 'Av. Ficticia 900');
  await admin.keyboard.press('Escape');

  // Verificar que el contrato aparece en Cobranzas en su primer mes
  await ir(admin, '#/cobranzas');
  await cuandoSeVea(() => texto(admin, '#view'), (t) => t.includes('Los Ceibos 742'));
  const cobTxt = await texto(admin, '#view');
  ok('el contrato confirmado aparece en Cobranzas en su primer mes', cobTxt.includes('7701') && cobTxt.includes('500.000'));

  // ---------- 7. Concurrencia con 2 navegadores + Descarte con motivo ----------
  await ir(emp, '#/entrada/nueva');
  await emp.waitForSelector('#entP1Dir');
  await emp.fill('#entP1Dir', 'Calle Paralela 50');
  await emp.fill('#entP1Loc', 'Villa Ficticia');
  await emp.click('#entGuardarPasoBtn');
  await cuandoSeVea(() => emp.evaluate(() => location.hash), (h) => !h.includes('/nueva'));
  const id2 = (await emp.evaluate(() => location.hash)).match(/#\/entrada\/([^?]+)/)[1];

  // Admin abre la misma entrada y empieza a escribir (sucio = true)
  await ir(admin, `#/entrada/${id2}`);
  await admin.waitForSelector('#entP1Dir');
  await admin.fill('#entP1Obs', 'Edición de admin');

  // Mientras tanto, empleado modifica y guarda la misma entrada
  await emp.fill('#entP1Obs', 'Edición de empleado');
  await emp.click('#entGuardarPasoBtn');
  await cuandoSeVea(() => emp.locator('#entWizard .badge:has-text("Cambios sin guardar")').count(), (n) => n === 0);

  // Admin recibe aviso de conflicto sin perder lo escrito
  await cuandoSeVea(() => admin.locator('#entConflicto').count(), (n) => n === 1);
  ok('concurrencia: avisa sin pisar lo que estaba escribiendo el otro usuario', (await admin.inputValue('#entP1Obs')) === 'Edición de admin');
  await admin.click('#entRecargarBtn');
  await cuandoSeVea(() => admin.inputValue('#entP1Obs'), (v) => v === 'Edición de empleado');
  ok('cargar versión actual trae los cambios guardados', true);

  // Descartar con motivo
  await admin.click('[data-ir-paso="6"]');
  await admin.waitForSelector('#entDescartarBtn');
  await admin.click('#entDescartarBtn');
  await admin.waitForSelector('#entDescMotivo');
  await admin.fill('#entDescMotivo', 'El interesado desistió');
  await admin.click('#entDescOk');
  await cuandoSeVea(() => texto(admin, '#entWizard'), (t) => t.includes('Entrada descartada'));
  ok('se puede descartar una entrada no confirmada con motivo y queda guardada', (await texto(admin, '#entWizard')).includes('El interesado desistió'));

  // ---------- 8. Vista celular (390 px) sin desborde horizontal ----------
  await emp.setViewportSize({ width: 390, height: 800 });
  await ir(emp, `#/entrada/${entradaId}`);
  await emp.waitForSelector('#entWizard');
  const desborde = await emp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(`en celular (390 px) no se desplaza de costado (sobra ${desborde} px)`, desborde <= 1);

  ok('sin errores en la página: ' + JSON.stringify(errores), errores.length === 0);
  await browser.close();
} finally {
  vite.kill();
}
