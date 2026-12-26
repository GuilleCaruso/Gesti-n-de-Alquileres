// Servicios para pagar: configurar (tabla y ventana), el aviso en Inicio, en Hoy de Carmencita y en su pantalla, pagar
// desde el aviso, "este mes no vino" con Deshacer, y que vuelva al anular el gasto. Reloj fijo: 15/12/2026.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok, quieta } from './semilla.mjs';

const app = await arrancar({ puerto: 5243 });
try {
  const luz = { tipo: 'Luz', tiene: true, paga: 'inmobiliaria', dia: 15, desde: '2026-12-01' };
  await escribir('propiedades/pro03', { direccion: 'Los Nogales 501', localidad: 'Pueblo Prueba', tipo: 'Departamento', estado: 'Disponible', ownerId: 'per01', nroLuz: '445566', servicios: [luz, { tipo: 'Otro', nombre: 'Cable', tiene: true, paga: 'inmobiliaria', dia: 5, desde: '2026-11-01', nro: '99' }] });
  // ya pagada este mes (gas01) y una que paga el inquilino: ninguna avisa
  await escribir('propiedades/pro01', { direccion: 'Las Lilas 640, PB A', localidad: 'Pueblo Prueba', tipo: 'Departamento', estado: 'Disponible', ownerId: 'per01', servicios: [luz, { tipo: 'Gas', tiene: true, paga: 'inquilino' }] });

  const admin = await app.nueva('admin');
  const emp = await app.nueva('empleado');
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).innerText()).replace(/\s+/g, ' ') : '');
  const esperar = (pg, sel, cond) => cuandoSeVea(() => texto(pg, sel), cond);

  for (const [quien, pg] of [['administrador', admin], ['empleado', emp]]) {
    const t = await esperar(pg, '#inicioServicios', (x) => x.includes('(3)'));
    ok(`${quien}: Inicio muestra lo que falta pagar: ${t}`, ['Servicios para pagar (3)', 'Los Nogales 501', 'Luz · N° de cuenta 445566', 'Hoy', 'Cable · N° de cuenta 99', 'Atrasado · noviembre 2026', 'No vino en noviembre 2026', 'Este mes no vino', 'Cargar pago'].every((x) => t.includes(x)) && !t.includes('Lilas'));
    await ir(pg, '#/carmencita');
    ok(`${quien}: también en Hoy de Carmencita`, (await esperar(pg, '#carServicios', (x) => x.includes('(3)'))).includes('445566'));
  }
  await emp.click('#caruBtn');
  ok('y en el panel', (await esperar(emp, '#caruPServicios', (x) => x.includes('(3)'))).includes('Cable'));
  await emp.click('#caruCerrar');

  // ---------- pagar desde el aviso ----------
  await ir(emp, '#/servicios');
  await emp.click('[data-servicio="pro03|Otro|cable"][data-mes="2026-11"] [data-accion="servicio-pagar"]');
  ok('Nuevo gasto viene completado', (await emp.inputValue('#gaPropiedadBuscar')) === 'Los Nogales 501' && (await emp.inputValue('#gaTipo')) === 'Otro' && (await emp.inputValue('#gaDetalle')) === 'Cable' && (await texto(emp, '#gaMesServicio')).includes('noviembre 2026'));
  await emp.fill('#gaMonto', '9000');
  await emp.selectOption('#gaCuenta', 'cta3');
  await emp.click('#gaGuardar');
  let t = await esperar(emp, '#serviciosLista', (x) => !x.includes('noviembre'));
  ok('pagado tarde resuelve noviembre y no diciembre: ' + t, t.includes('Cable') && t.includes('Atrasado') && t.includes('Luz'));
  ok('el otro usuario lo ve resuelto', !(await esperar(admin, '#carServicios', (x) => x.includes('(2)'))).includes('noviembre'));

  // ---------- anular el gasto lo trae de vuelta ----------
  await ir(admin, '#/gastos');
  await admin.locator('#gastosLista tr:has-text("Cable") [data-accion="anular-gasto"]').click();
  await admin.click('#confirmarBtn');
  ok('al anular el gasto vuelve a aparecer', (await esperar(emp, '#serviciosLista', (x) => x.includes('noviembre'))).includes('noviembre'));

  // ---------- este mes no vino ----------
  await emp.click('[data-servicio="pro03|Luz"] [data-accion="servicio-no-vino"]');
  t = await esperar(emp, '#serviciosNoVinieron', (x) => x.includes('Luz'));
  ok('"este mes no vino" queda con quién y cuándo: ' + t, t.includes('lo marcó Laura') && t.includes('Los Nogales 501') && !(await texto(emp, '#serviciosLista')).includes('Luz'));
  await emp.click('#toastUndo');
  ok('Deshacer desde el aviso', (await esperar(emp, '#serviciosLista', (x) => x.includes('Luz'))).includes('Luz'));
  await emp.click('[data-servicio="pro03|Luz"] [data-accion="servicio-no-vino"]');
  await esperar(admin, '#serviciosNoVinieron', () => true);
  await ir(admin, '#/servicios');
  await admin.click('#serviciosNoVinieron [data-accion="servicio-si-vino"]');
  ok('y más tarde, desde la lista (otra persona)', (await esperar(emp, '#serviciosLista', (x) => x.includes('Luz'))).includes('Luz'));

  // uno de un mes anterior también se deshace desde la lista, no solo en el momento
  await emp.click('[data-servicio="pro03|Otro|cable"][data-mes="2026-11"] [data-accion="servicio-no-vino"]');
  t = await esperar(admin, '#serviciosNoVinieron', (x) => x.includes('noviembre'));
  ok('"no vino en noviembre" queda en la lista, con su mes: ' + t, t.includes('Cable') && t.includes('noviembre 2026') && t.includes('lo marcó Laura'));
  await admin.click('#serviciosNoVinieron [data-accion="servicio-si-vino"]');
  ok('y al deshacerlo vuelve a avisar', (await esperar(emp, '#serviciosLista', (x) => x.includes('noviembre'))).includes('noviembre'));

  // ---------- configurar en la tabla, con el empleado ----------
  await ir(emp, '#/servicios?t=configurar');
  const guardado = (id) => emp.evaluate(async (x) => { const { datos } = await import('/src/services/datos.js'); return JSON.stringify(datos().propiedades.find((p) => p.id === x).servicios || []); }, id);
  await emp.selectOption('#srv_pro02_Gas', 'inmobiliaria');
  await emp.waitForSelector('#srvDia_pro02_Gas');
  await emp.fill('#srvDia_pro02_Gas', '20');
  await emp.press('#srvDia_pro02_Gas', 'Tab');
  let g = await cuandoSeVea(() => guardado('pro02'), (x) => x.includes('"dia":20'));
  ok('se guarda solo al elegir y al cambiar el día: ' + g, g.includes('"paga":"inmobiliaria"') && g.includes('"dia":20') && g.includes('"desde":"2026-12-15"'));
  // con el guardado anterior ya confirmado, y con el teclado: rellenar de un golpe mientras la pantalla se redibuja no avisa el cambio
  await esperar(emp, '#toast', (x) => x.includes('Gas guardado'));
  await emp.click('#srvDia_pro02_Gas');
  await emp.keyboard.press('Control+a');
  await emp.keyboard.type('31');
  await emp.press('#srvDia_pro02_Gas', 'Tab');
  await quieta(emp);
  ok('un día fuera de 1 a 28 no se guarda', (await esperar(emp, '#toast', (x) => x.includes('1 al 28'))).includes('1 al 28') && (await guardado('pro02')).includes('"dia":20'));
  await emp.selectOption('#srv_pro02_Luz', 'no');
  g = await cuandoSeVea(() => guardado('pro02'), (x) => x.includes('Luz'));
  ok('"No tiene"', g.includes('{"tipo":"Luz","tiene":false}'));
  await emp.click('#toastUndo');
  ok('Deshacer', !(await cuandoSeVea(() => guardado('pro02'), (x) => !x.includes('Luz'))).includes('Luz'));

  await emp.selectOption('#srvPropietario', 'per03');
  await quieta(emp);
  ok('filtro por propietario', (await emp.locator('#serviciosTabla tbody tr').count()) === 2);
  for (const tipo of ['Luz', 'Gas', 'Agua', 'Municipal', 'Inmobiliario', 'Expensas']) {
    await emp.selectOption(`#srv_pro04_${tipo}`, 'propietario');
    await cuandoSeVea(() => guardado('pro04'), (x) => x.includes(tipo));
  }
  await emp.click('#srvFaltan');
  await quieta(emp);
  ok('"Sin configurar" saca la que ya está completa', (await emp.locator('#serviciosTabla tbody tr').count()) === 1 && !(await texto(emp, '#serviciosTabla')).includes('Los Robles'));

  // ---------- la ventana de una propiedad, con otro servicio ----------
  await ir(emp, '#/propiedades/pro02');
  ok('la ficha dice qué falta', (await texto(emp, '#view')).includes('Sin configurar: Luz, Agua, Municipal, Inmobiliario, Expensas'));
  await emp.click('[data-accion="servicios-propiedad"]');
  await emp.click('#srvAgregar');
  const otro = emp.locator('#srvFilas [data-fila]').last();
  await otro.locator('[data-campo="nombre"]').fill('Alarma');
  await emp.click('#srvGuardar');
  ok('sin elegir quién lo paga avisa y no se pierde', (await cuandoSeVea(() => texto(emp, '#toast'), (x) => x.includes('Alarma'))).includes('Elegí quién paga Alarma') && await emp.isVisible('#srvGuardar'));
  await otro.locator('[data-campo="eleccion"]').selectOption('inmobiliaria');
  await otro.locator('[data-campo="dia"]').fill('28');
  await otro.locator('[data-campo="nro"]').fill('A-1');
  await emp.click('#srvGuardar');
  g = await cuandoSeVea(() => guardado('pro02'), (x) => x.includes('Alarma'));
  ok('otro servicio, sin perder los demás: ' + g, g.includes('"nro":"A-1"') && g.includes('"dia":28') && g.includes('"dia":20'));
  await cuandoSeVea(() => texto(emp, '#fichaServicios'), (x) => x.includes('Alarma'));
  ok('se ve en la ficha', (await texto(emp, '#fichaServicios')).includes('Inmobiliaria, avisa el día 28 · N° A-1'));
  await cerrarVentana(emp);

  // ---------- celular ----------
  await emp.setViewportSize({ width: 375, height: 740 });
  for (const ruta of ['#/inicio', '#/servicios', '#/servicios?t=configurar']) {
    await ir(emp, ruta);
    const ancho = await emp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(`en el celular no se desplaza de costado (${ruta}): ${ancho}`, ancho <= 1);
  }
  ok('sin errores en la página: ' + JSON.stringify(app.errores), app.errores.length === 0);
} finally {
  await app.cerrar();
}
