// Cuentas de la familia: alta, gastos de un dueño (directo y con pedido), cuenta corriente, alquiler a la cuenta corriente
// desde Cobranzas con Deshacer, gasto de una propiedad pagado desde su banco y gastos fijos. Reloj fijo: 15/12/2026.
import { arrancar, cerrarVentana, cuandoSeVea, escribir, ir, ok, quieta } from './semilla.mjs';

const app = await arrancar({ puerto: 5245 });
try {
  // hay plata de honorarios y de otros en la caja reservada
  await escribir('movimientos/movGrande', { cuentaId: 'cta2', moneda: 'ARS', soloAdmin: true, tipo: 'ingreso', monto: 777000, fecha: '2026-12-01', reparto: [{ titular: 'honorarios', monto: 777000 }], origen: { tipo: 'saldoInicial', id: 'cta2', detalle: 'Saldo inicial' }, creadoPor: 'XbYkLAgjmKQQJB6kOuUnzTqxdnP2', creadoEn: { __ts: '2026-12-01T15:00:00Z' } });

  const admin = await app.nueva('admin');
  const emp = await app.nueva('empleado');
  const texto = async (pg, sel) => ((await pg.locator(sel).count()) ? (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '');
  const esperar = (pg, sel, cond) => cuandoSeVea(() => texto(pg, sel), cond);
  // el saldo de cada cuenta y de cada titular, y que cierren entre sí
  const caja = () => admin.evaluate(async () => {
    const m = (await (await import('/src/services/datos.js')).leerTodo()).movimientos.filter((x) => !x.anulado);
    const t = {};
    m.forEach((x) => {
      const s = x.tipo === 'egreso' ? -1 : 1;
      t[x.cuentaId] = (t[x.cuentaId] || 0) + s * x.monto;
      x.reparto.forEach((r) => { t[r.titular] = (t[r.titular] || 0) + s * r.monto; t['dif' + x.cuentaId] = (t['dif' + x.cuentaId] || 0) + s * r.monto; });
      t['dif' + x.cuentaId] -= s * x.monto;
    });
    return Object.fromEntries(Object.entries(t).filter(([, v]) => v).sort());
  });
  const cierra = (t) => !Object.keys(t).some((k) => k.startsWith('dif'));
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---------- alta ----------
  await ir(emp, '#/familia');
  ok('el empleado no da de alta personas', (await emp.locator('[data-accion="familia-alta"]').count()) === 0);
  await ir(admin, '#/familia');
  for (const [nombre, tipo, id] of [['Garante', 'dueno', 'per21'], ['Hipótesis', 'corriente', 'per12']]) {
    await ir(admin, '#/familia');
    await admin.click('[data-accion="familia-alta"]');
    await admin.fill('#alPersonaBuscar', nombre);
    await admin.keyboard.press('Enter');
    await admin.selectOption('#alTipo', tipo);
    await admin.click('#alOk');
    await cuandoSeVea(() => admin.evaluate(() => location.hash), (x) => x.endsWith(id));
  }
  let t = await esperar(emp, '#familiaLista', (x) => x.includes('Garante') && x.includes('Hipótesis'));
  ok('las dos personas, y el empleado no ve lo gastado por un dueño: ' + t, t.includes('Al día') && !t.includes('este mes'));

  // ---------- grupos ----------
  await ir(emp, '#/familia/per12');
  await emp.click('[data-accion="familia-grupos"]');
  await emp.fill('#grNuevo', 'Personal');
  await emp.click('#grAgregar');
  await emp.waitForSelector('#grLista [data-grupo]');
  await cerrarVentana(emp);

  // ---------- dueño ----------
  const alInicio = await caja();
  const cargar = async (pg, id, campos) => {
    await ir(pg, '#/familia/' + id);
    await pg.click('.page-head [data-accion="familia-cargar"]');
    for (const [sel, v] of Object.entries(campos)) { if (await pg.locator(sel).evaluate((e) => e.tagName) === 'SELECT') await pg.selectOption(sel, v); else await pg.fill(sel, v); }
  };
  await cargar(emp, 'per21', { '#faConcepto': 'Farmacia', '#faMonto': '1500.50', '#faCuenta': 'cta3' });
  await emp.click('#faGuardar');
  t = await esperar(emp, '#familiaDetalle', (x) => x.includes('Farmacia'));
  ok('desde una cuenta que ve, se registra en el momento: ' + t, t.includes('1.500,50') && !t.includes('Pendiente'));
  ok('el empleado no ve el total de honorarios ni lo gastado', (await emp.locator('#familiaMes').count()) === 0 && !(await texto(emp, '#view')).toLowerCase().includes('honorarios'));
  // el empleado ve lo suyo antes de que llegue a la base: se lee hasta que esté
  let ahora = await cuandoSeVea(caja, (x) => x.cta3 !== alInicio.cta3);
  ok('sale de honorarios y no toca a ningún propietario', cierra(ahora) && ahora.cta3 === alInicio.cta3 - 1500.5 && ahora.honorarios === alInicio.honorarios - 1500.5 && ahora['prop:per01'] === alInicio['prop:per01'] && ahora['prop:per02'] === alInicio['prop:per02']);

  const antesDelPedido = ahora;
  await cargar(emp, 'per21', { '#faConcepto': 'Viaje', '#faMonto': '20000', '#faCuenta': 'cta2' });
  const opciones = await emp.locator('#faCuenta').innerText();
  ok('de la cuenta reservada ve el nombre y nada más: ' + opciones.replace(/\n/g, ' | '), opciones.includes('Caja grande – la aprueba el administrador') && !opciones.includes('777'));
  ok('el botón dice que es un pedido', (await texto(emp, '#faGuardar')) === 'Enviar pedido' && (await texto(emp, '#faNota')).includes('No sale plata'));
  await emp.click('#faGuardar');
  t = await esperar(emp, '#familiaPedidos', (x) => x.includes('Viaje'));
  ok('queda pendiente de aprobar: ' + t, t.includes('Pendiente de aprobar') && t.includes('Cancelar pedido') && !t.includes('Aprobar '));
  ok('un pedido no mueve plata', igual(await caja(), antesDelPedido));
  for (const [concepto, monto] of [['Regalo', '300'], ['Error', '400']]) { await cargar(emp, 'per21', { '#faConcepto': concepto, '#faMonto': monto, '#faCuenta': 'cta2' }); await emp.click('#faGuardar'); await esperar(emp, '#familiaPedidos', (x) => x.includes(concepto)); }

  await ir(admin, '#/inicio');
  t = await esperar(admin, '#inicioPedidos', (x) => x.includes('(3)'));
  ok('al administrador le aparece en Inicio: ' + t, ['Fabián', 'Viaje', 'Caja grande', 'lo pidió Laura', 'Aprobar', 'Rechazar'].every((x) => t.includes(x)));
  ok('y junto a la caja: ' + await texto(admin, '#inicioPorAprobar'), (await texto(admin, '#inicioPorAprobar')).includes('20.700'));
  await ir(admin, '#/caja');
  ok('también en Caja y bancos', (await texto(admin, '#cajaPorAprobar')).includes('20.700'));

  await emp.locator('#familiaPedidos [data-pedido]:has-text("Error") [data-accion="pedido-cancelar"]').click();
  await emp.click('#confirmarBtn');
  t = await esperar(emp, '#familiaDetalle', (x) => x.includes('Cancelado'));
  ok('el empleado cancela uno suyo', t.includes('Cancelado'));
  await ir(admin, '#/inicio');
  await esperar(admin, '#inicioPedidos', (x) => x.includes('(2)'));
  await admin.locator('#inicioPedidos [data-pedido]:has-text("Regalo") [data-accion="pedido-rechazar"]').click();
  await admin.click('#reOk');
  ok('rechazar pide el motivo', await admin.locator('#reMotivo').isVisible());
  await admin.fill('#reMotivo', 'Ya estaba pagado');
  await admin.click('#reOk');
  t = await esperar(emp, '#familiaDetalle', (x) => x.includes('Rechazado'));
  ok('el empleado ve el rechazo con su motivo', t.includes('Rechazado') && t.includes('Ya estaba pagado'));
  ok('ni cancelado ni rechazado mueven plata', igual(await caja(), antesDelPedido));
  await admin.locator('#inicioPedidos [data-pedido]:has-text("Viaje") [data-accion="pedido-aprobar"]').click();
  await admin.fill('#apFecha', '14/12/2026');
  await admin.click('#apOk');
  t = await esperar(emp, '#familiaDetalle', (x) => x.includes('Aprobado'));
  ok('aprobado: el empleado lo ve, con la fecha del pago: ' + t, t.includes('Aprobado') && t.includes('14/12/2026'));
  ahora = await caja();
  ok('al aprobar sale de la cuenta y de honorarios, una vez', cierra(ahora) && ahora.cta2 === 757000 && ahora.honorarios === antesDelPedido.honorarios - 20000);
  await cuandoSeVea(() => admin.locator('#inicioPedidos').count(), (x) => x === 0);
  ok('y se va de Inicio', (await admin.locator('#inicioPedidos').count()) === 0);
  // por fuera de la app, el empleado tampoco lee lo reservado
  const lee = await emp.evaluate(async () => {
    const { leerDelServidor } = await import('/src/services/datos.js');
    const r = {};
    for (const [col, id] of [['cuentas', 'cta2'], ['movimientos', 'movGrande']]) { try { await leerDelServidor(col, id); r[col] = 'leyó'; } catch { r[col] = 'no'; } }
    return r;
  });
  ok('el empleado no lee la cuenta ni sus movimientos: ' + JSON.stringify(lee), lee.cuentas === 'no' && lee.movimientos === 'no');

  // ---------- cuenta corriente ----------
  const antesCC = await caja();
  const guardarYVer = async (concepto) => { await emp.click('#faGuardar'); await esperar(emp, '#familiaDetalle', (x) => x.includes(concepto)); };
  await cargar(emp, 'per12', { '#faTipo': 'pagamos', '#faConcepto': 'Tarjeta', '#faMonto': '5000', '#faCuenta': 'cta3', '#faGrupo': { label: 'Personal' } });
  ok('en una cuenta corriente, al empleado no se le ofrecen cuentas reservadas', !(await emp.locator('#faCuenta').innerText()).includes('grande'));
  await guardarYVer('Tarjeta');
  await cargar(emp, 'per12', { '#faTipo': 'transferencia', '#faConcepto': 'Nos pasó', '#faMonto': '2000', '#faCuenta': 'cta3' });
  await guardarYVer('Nos pasó');
  await cargar(emp, 'per12', { '#faTipo': 'suyo', '#faConcepto': 'Su súper', '#faMonto': '900' });
  await guardarYVer('Su súper');
  await cargar(emp, 'per12', { '#faTipo': 'informativo', '#faConcepto': 'Para saber', '#faMonto': '700' });
  await guardarYVer('Para saber');
  t = await esperar(admin, 'body', () => true) && await esperar(emp, '#familiaSaldoARS', (x) => x.includes('3.000'));
  ok('el saldo: ' + t, t.includes('Nos debe') && t.includes('3.000'));
  t = await texto(emp, '#familiaGrupos');
  ok('total por grupo: ' + t, t.includes('Personal') && t.includes('5.000') && t.includes('700'));
  await ir(admin, '#/familia/per12');
  await admin.locator('#familiaDetalle tr:has-text("Para saber") [data-accion="familia-convertir"]').click();
  t = await esperar(emp, '#familiaSaldoARS', (x) => x.includes('3.700'));
  ok('el administrador pasa el informativo a deuda y el empleado lo ve: ' + t, t.includes('3.700') && (await emp.locator('[data-accion="familia-convertir"]').count()) === 0);
  await admin.click('#toastUndo');
  ok('y vuelve con Deshacer', (await esperar(emp, '#familiaSaldoARS', (x) => x.includes('3.000'))).includes('3.000'));

  // ---------- un gasto de una propiedad desde su banco ----------
  await cargar(emp, 'per12', { '#faTipo': 'suBancoPropiedad', '#faConcepto': 'Boleta de agua', '#faMonto': '1200', '#faFecha': '12/12/2026' });
  await emp.click('#faGuardar');
  await emp.waitForSelector('#gaPropiedadBuscar');
  await emp.fill('#gaPropiedadBuscar', 'Lilas');
  await emp.keyboard.press('Enter');
  await emp.selectOption('#gaTipo', 'Agua');
  ok('sigue la fecha y el monto que se escribieron', (await emp.inputValue('#gaFecha')) === '12/12/2026' && (await emp.inputValue('#gaMonto')) === '1200');
  ok('paga su banco, no una cuenta nuestra: ' + await emp.locator('#gaCuenta').innerText(), (await emp.locator('#gaCuenta').innerText()).includes('Banco de') && !(await emp.locator('#gaCuenta').innerText()).includes('Caja chica'));
  await emp.click('#gaGuardar');
  t = await esperar(emp, '#familiaSaldoARS', (x) => x.includes('1.800'));
  ahora = await cuandoSeVea(caja, (x) => x['prop:per01'] !== antesCC['prop:per01'] && x.cta3 === antesCC.cta3 - 3000);
  ok('baja la deuda, lo paga el propietario y no mueve ninguna cuenta: ' + t, t.includes('1.800') && cierra(ahora) && ahora.cta3 === antesCC.cta3 - 3000 && ahora['prop:per01'] === antesCC['prop:per01'] - 1200);
  await ir(emp, '#/gastos');
  ok('en Gastos dice que lo pagó su banco', (await texto(emp, '#gastosLista')).includes('Banco de'));
  await ir(emp, '#/familia/per12');
  // lo anula el administrador: el empleado puede solo lo suyo de hoy, y acá el reloj del navegador no es el del servidor
  await ir(admin, '#/familia/per12');
  await admin.locator('#familiaDetalle tr:has-text("Agua") [data-accion="familia-anular"]').click();
  await admin.click('#confirmarBtn');
  t = await esperar(emp, '#familiaSaldoARS', (x) => x.includes('3.000'));
  ahora = await caja();
  ok('anulado desde su cuenta, vuelve todo: ' + t, t.includes('3.000') && ahora['prop:per01'] === antesCC['prop:per01'] && cierra(ahora));

  // ---------- alquiler a la cuenta corriente ----------
  const antesAlquiler = await caja();
  const pago = (id) => admin.evaluate(async (x) => { const p = await (await import('/src/services/datos.js')).leerDelServidor('pagos', x); return p && { estado: p.estado, medio: p.medio, pagado: p.pagado }; }, id);
  await ir(emp, '#/cobranzas?p=2026-10');
  ok('el botón sale solo para quien tiene cuenta corriente', (await emp.locator('[data-accion="cargar-a-cuenta"]').count()) === 1);
  await emp.click('[data-accion="cargar-a-cuenta"]');
  await emp.waitForSelector('#ccOk');
  ok('muestra el importe y que no entra plata', (await texto(emp, '#ccMonto')).includes('90.000'));
  await emp.click('#ccOk');
  await emp.waitForSelector('.receipt-print');
  t = await texto(emp, '.receipt-print');
  ok('el recibo dice "Cuenta corriente"', t.includes('Medio de pago Cuenta corriente'));
  await cerrarVentana(emp);
  ahora = await caja();
  ok('propietario y honorarios cobran su parte, sube la deuda y no se mueve ninguna cuenta', cierra(ahora) && ahora['prop:per01'] === antesAlquiler['prop:per01'] + 85500 && ahora.honorarios === antesAlquiler.honorarios + 4500
    && ahora['cc:per12'] === (antesAlquiler['cc:per12'] || 0) - 90000 && ['cta1', 'cta2', 'cta3', 'cta4', 'cta5'].every((c) => ahora[c] === antesAlquiler[c]));
  ok('el mes queda cobrado con ese medio', JSON.stringify(await pago('con03_2026-10')) === JSON.stringify({ estado: 'Pagado', medio: 'Cuenta corriente', pagado: 90000 }));
  await emp.click('#toastUndo');
  await cuandoSeVea(() => pago('con03_2026-10'), (p) => p.estado === 'Pendiente');
  ok('Deshacer deja la caja igual que antes', igual(await caja(), antesAlquiler));

  await ir(emp, '#/familia/per12');
  t = await esperar(emp, '#familiaAlquileres', (x) => x.includes('octubre') || x.includes('Octubre'));
  ok('en su cuenta están los meses por cobrar: ' + t, (t.match(/Cargar a su cuenta corriente/g) || []).length === 3);
  await emp.locator('#familiaAlquileres [data-accion="cargar-a-cuenta"]').first().click();
  await emp.click('#ccOk');
  await emp.waitForSelector('.receipt-print');
  await cerrarVentana(emp);
  t = await esperar(emp, '#familiaSaldoARS', (x) => x.includes('93.000'));
  ok('sube lo que nos debe: ' + t, t.includes('Nos debe') && t.includes('93.000'));
  await ir(admin, '#/deudores');
  await quieta(admin);
  const deudor = await admin.evaluate(async () => { const { datos } = await import('/src/services/datos.js'); const { deudas } = await import('/src/domain/consultas.js'); const d = datos(); return deudas(d.contratos.filter((c) => c.id === 'con03'), d.pagos, '2026-12-15', d.cargos).flatMap((x) => x.items.map((i) => i.periodo)); });
  ok('ese mes ya no figura en Deudores: ' + deudor, !deudor.includes('2026-10') && deudor.includes('2026-11'));
  await ir(admin, '#/familia/per12');
  await admin.locator('#familiaDetalle tr:has-text("Alquiler octubre") [data-accion="familia-anular"]').click();
  await admin.click('#confirmarBtn');
  t = await esperar(emp, '#familiaSaldoARS', (x) => x.includes('3.000') && !x.includes('93.000'));
  ok('se deshace también desde su cuenta, todo junto: ' + t, igual(await caja(), antesAlquiler) && (await pago('con03_2026-10')).estado === 'Pendiente');

  // ---------- gastos fijos ----------
  await emp.click('[data-accion="familia-fijos"]');
  await emp.fill('#fiConcepto', 'Seguro del auto');
  await emp.fill('#fiDia', '15');
  await emp.click('#fiAgregar');
  await emp.waitForSelector('#fiLista [data-sacar]');
  await cerrarVentana(emp);
  await ir(emp, '#/inicio');
  t = await esperar(emp, '#inicioServicios', (x) => x.includes('Seguro'));
  ok('el gasto fijo entra en "Servicios para pagar": ' + t, t.includes('Mirta') && t.includes('cuentas de la familia'));
  await emp.locator('#inicioServicios .srv-fila:has-text("Seguro") [data-accion="servicio-pagar"]').click();
  ok('viene completado', (await emp.inputValue('#faConcepto')) === 'Seguro del auto');
  await emp.fill('#faMonto', '100');
  await emp.selectOption('#faCuenta', 'cta3');
  await emp.click('#faGuardar');
  t = await cuandoSeVea(() => texto(emp, '#inicioServicios'), (x) => !x.includes('Seguro'));
  ok('pagado, deja de avisar', !t.includes('Seguro'));
  await ir(emp, '#/servicios');
  ok('y no figura como "no vino"', !(await texto(emp, '#view')).includes('Seguro'));

  // sin los pedidos leídos no se ofrece pagar un gasto fijo: podría estar pedido
  const conPedidos = (listos, error) => emp.evaluate(async ([familiaLista, errorFamilia]) => {
    const { datos } = await import('/src/services/datos.js');
    const { paraPagar, vista } = await import('/src/ui/modulos/servicios.js');
    const fijos = [{ id: 'x', concepto: 'Cochera', dia: 1, desde: '2026-12-01', activo: true }];
    const d = { ...datos(), familiaLista, errorFamilia, familiares: [{ id: 'per12', tipo: 'corriente', activo: true, grupos: [], fijos }] };
    return { avisa: paraPagar(d).some((y) => y.nombre === 'Cochera'), texto: vista({ d, perfil: { rol: 'empleado' }, params: new URLSearchParams() }) };
  }, [listos, error]);
  ok('con los pedidos leídos avisa; sin leer, no; y si fallaron, lo dice', (await conPedidos(true, false)).avisa && !(await conPedidos(false, false)).avisa && !(await conPedidos(true, true)).avisa && (await conPedidos(true, true)).texto.includes('No se pudieron leer los gastos fijos'));

  // ---------- en el celular ----------
  await emp.setViewportSize({ width: 375, height: 740 });
  await ir(emp, '#/familia/per12');
  ok('en el celular la pantalla no se va de ancho', await emp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

  ok('sin errores de JavaScript: ' + app.errores.join(' | '), app.errores.length === 0);
} catch (e) {
  console.log('FALLA ' + e.stack);
  process.exitCode = 1;
} finally {
  await app.cerrar();
}
process.exit(process.exitCode || 0);
