// Guardar, deshacer y restaurar un cobro: el pago y sus movimientos de caja, juntos.
// Los avisos los pone la pantalla, que los pasa en `crearCobros`.
import {
  armarMovimientoCobro, CAJA_SIN_LEER, DESHACER_DE_CUENTA_RESERVADA, DESHACER_SIN_CUENTA_DEL_ADMIN, mismosCobros, cobroSinCuentaSoloAdmin, motivoSinRestaurar, movimientosParaHonorarios, restaurarCobros, tandasRestaurar, tandasRevertir,
} from '../domain/caja.js';
import { alDeshacer, contratoAlDeshacer, fijosDe, loDeAntes, mismosFijos } from '../domain/deshacer-cobro.js';
import { pisoFirma } from '../domain/firma.js';
import { hoyArgentina } from '../domain/hoy.js';
import { pendienteDeRecuperar } from '../domain/adelantos.js';
import { importesDe } from '../domain/consultas.js';
import { avisoYaLiquidado } from '../domain/liquidaciones.js';
import { conEstado, montoPagado } from '../domain/negocio.js';
import { motivoNoAnular, puedeAnularLoCargado, SOLO_LO_DE_HOY } from '../domain/permisos.js';
import { armarRenglonAlquiler, desdeSuCuenta } from '../domain/familia.js';
import { parteDe } from '../domain/tickets.js';
import { datos, guardarCobro, leer, liquidacionesCon, nuevoId } from './datos.js';

export const pendiente = () => ({ estado: 'Pendiente', pagado: 0, fechaPago: null, medio: null, cobros: [] });
// lo que se vuelve a guardar al deshacer: lo pagado, siempre desde los cobros (la base lo exige)
export const antesDeRevertir = (p) => ({ ...importesDe(p), estado: conEstado(p).estado, pagado: montoPagado(p), fechaPago: p.fechaPago || null, medio: p.medio || null, cobros: p.cobros || [] });

// uno solo para toda la app: un mes no se puede estar revirtiendo dos veces
const revirtiendo = new Set();

const CONTRATO_CAMBIADO = 'Alguien cambió después las expensas o los servicios del contrato: eso no se pisó. Revisalo en Editar contrato.';

// `ventana(d, vista, alConfirmar)`: muestra qué se va a deshacer y pide confirmación (ui/modulos/deshacer-modal.js).
// `anularFirma(d, perfil, id)`: la ventana que anula un cobro de la firma, que se deshace entero.
export function crearCobros({ aviso, intentar, ventana, anularFirma }) {
  // Lee el cobro como está ahora en la base. Devuelve undefined (y avisa) si no se pudo.
  async function cobroActual(id) {
    try { return await leer('pagos', id); } catch (e) {
      console.error(e);
      aviso('No se pudo revisar el cobro. Revisá la conexión e intentá de nuevo.');
      return undefined;
    }
  }

  // Con honorarios fijos hay que saber cuánto se descontó ya este mes. Devuelve null (y avisa) si no se puede saber.
  async function movimientosPrevios(d, contrato, cobros) {
    const ids = movimientosParaHonorarios(contrato, cobros);
    if (!ids.length) return [];
    // las reglas no le dejan al empleado leer lo que entró en una cuenta reservada
    if (cobros.some((x) => x.movimientoId && !d.cuentas.some((c) => c.id === x.cuentaId))) {
      aviso('Este mes ya hay un cobro en una cuenta que maneja solo el administrador y el contrato tiene honorarios fijos: el resto lo tiene que cobrar el administrador.');
      return null;
    }
    try {
      const movs = await Promise.all(ids.map((id) => leer('movimientos', id)));
      if (movs.every(Boolean)) return movs;
      console.error('Faltan movimientos de cobros anteriores', ids);
    } catch (e) {
      console.error(e);
    }
    aviso('No se pudieron revisar los cobros anteriores del mes. Revisá la conexión e intentá de nuevo.');
    return null;
  }

  // Con qué se encuentra cada pago del mes en los tickets: el lugar que ocupa (tenga o no movimiento de caja).
  const lugares = (id, desde, hasta) => Array.from({ length: hasta - desde }, (_, i) => `pagos/${id}#${desde + i + 1}`);
  // la plata de los pagos que no pasan por la caja de la app
  const sinCuenta = (cobros, moneda) => {
    const total = cobros.filter((x) => !x.movimientoId).reduce((s, x) => s + Math.round((x.monto || 0) * 100), 0) / 100;
    return total ? [{ cuentaId: null, cuenta: `Sin cuenta de caja${cobros.length === 1 && cobros[0].medio ? ` (${cobros[0].medio.toLowerCase()})` : ''}`, moneda: moneda || 'ARS', sentido: 'entro', monto: total, sinCaja: true }] : [];
  };

  // "Deshacer" del aviso, recién cobrado: el mes y el contrato vuelven a como estaban y se anula su movimiento.
  async function deshacerCobroNuevo(id, previo, registro, movimientos) {
    const actual = await cobroActual(id);
    if (actual === undefined) return;
    if (!mismosCobros(actual, registro)) { aviso('Ese cobro cambió después: revisalo en Cobranzas.'); return; }
    const nuevo = registro.cobros.at(-1);
    const anular = nuevo.movimientoId ? [nuevo.movimientoId] : [];
    let conflicto = false;
    const ok = await intentar(async () => {
      const contrato = nuevo.contratoDespues ? contratoAlDeshacer([nuevo], await leer('contratos', registro.contractId)) : null;
      conflicto = !!contrato?.conflicto;
      await guardarCobro({ pagoId: id, pago: previo, anular, renglones: nuevo.cuentaCorriente ? anular : [], motivo: 'Cobro deshecho', contrato: contrato?.cambios && { id: registro.contractId, cambios: contrato.cambios },
        accion: 'cobro-deshacer', ticket: { anula: lugares(id, registro.cobros.length - 1, registro.cobros.length), movimientos: movimientos.map((n) => ({ id: n.id, ...n.data })), plataSuelta: sinCuenta([nuevo], registro.moneda), fecha: nuevo.fecha } });
    }, 'Cobro deshecho');
    if (ok && conflicto) aviso(`Cobro deshecho. ${CONTRATO_CAMBIADO}`);
  }

  // Guarda el cobro que armó la ventana (con su movimiento si hay cuenta). true si quedó guardado.
  // `familia`: { familiar, grupo } si va a su cuenta corriente: no entra plata a `cuenta`, sube lo que nos debe.
  // `prev`: cómo estaba el mes. `recordar`: las expensas y servicios (`fijos`) pasan al contrato para los próximos meses.
  async function registrarCobro({ d, perfil, contrato, propiedad, cobro, guardado, prev, registro, id, monto, aCargos, cargos, cuenta, familia, recordar, fijos, mensaje }) {
    // sin movimiento de caja, quién lo cargó queda en el mismo cobro
    // el contrato como está ahora: alguien pudo cambiarlo con la ventana abierta
    Object.assign(registro.cobros.at(-1), loDeAntes(prev, datos().contratos.find((x) => x.id === contrato.id) || contrato, recordar ? fijos : null), cuenta ? {} : { por: perfil.uid });
    const alContrato = recordar ? { id: contrato.id, cambios: fijos } : null;
    let nuevos = [];
    if (cuenta) {
      const actual = await cobroActual(id);
      if (actual === undefined) return false;
      if (!mismosCobros(actual, guardado || cobro)) { aviso('Este cobro cambió mientras tanto. Cerrá la ventana y volvé a abrirlo.'); return false; }
      const cobrosGuardados = actual?.cobros || [];
      // sin saber qué se adelantó, el propietario podría cobrar dos veces el mismo mes
      if (!d.adelantosListos) { aviso('Todavía no se pudieron leer los alquileres adelantados. Intentá de nuevo.'); return false; }
      const porRecuperar = pendienteDeRecuperar(contrato.id, cobro.periodo, d.adelantos, [{ contractId: contrato.id, periodo: cobro.periodo, cobros: cobrosGuardados }]);
      const previos = await movimientosPrevios(d, contrato, cobrosGuardados);
      if (!previos) return false;
      const movimientoId = nuevoId('movimientos');
      const deCobro = armarMovimientoCobro({
        contrato, pago: { id, periodo: cobro.periodo, cobros: cobrosGuardados }, previos, monto, fecha: registro.fechaPago, cuenta,
        propiedad, propietario: d.personas.find((x) => x.id === contrato.ownerId), uid: perfil.uid, aCargos, cargos, porRecuperar,
      });
      const movimiento = familia ? desdeSuCuenta(deCobro, familia.familiar.id) : deCobro;
      const renglon = familia ? armarRenglonAlquiler({ ...familia, contrato, periodo: cobro.periodo, monto, moneda: movimiento.moneda, fecha: registro.fechaPago, direccion: propiedad?.direccion }) : null;
      const vuelve = movimiento.reparto.find((r) => r.titular === 'adelantos')?.monto;
      Object.assign(registro.cobros.at(-1), { cuentaId: cuenta.id, movimientoId, ...(vuelve ? { adelanto: vuelve } : {}), ...(familia ? { cuentaCorriente: familia.familiar.id } : {}) });
      nuevos = [{ id: movimientoId, data: movimiento, renglon }];
    }
    return intentar(() => guardarCobro({
      pagoId: id, pago: registro, nuevos, contrato: alContrato, accion: familia ? 'cobro-cc' : 'cobro',
      ticket: { clave: lugares(id, registro.cobros.length - 1, registro.cobros.length), plataSuelta: sinCuenta(registro.cobros.slice(-1), registro.moneda), fecha: registro.fechaPago },
    }), mensaje, () => deshacerCobroNuevo(id, prev, registro, nuevos));
  }

  async function unaVez(id, fn) {
    if (revirtiendo.has(id)) return;
    revirtiendo.add(id);
    try { await fn(); } finally { revirtiendo.delete(id); }
  }

  const movimientosDe = (cobros) => Promise.all(cobros.map((x) => (x.movimientoId ? leer('movimientos', x.movimientoId) : null)));

  // Quita los cobros del mes desde el final hasta dejar `piso`. Con muchos va en tandas: si una falla, se avisa cómo quedó.
  // `final`: cómo queda el mes. Cada tanda devuelve también los importes y lo del contrato de los cobros que quita: si la
  // siguiente falla, lo que quedó está completo y se puede seguir después.
  async function revertir(perfil, id, actual, contrato, { piso, final, movimientos, mensaje, motivo }) {
    const prev = antesDeRevertir(actual);
    const anulados = [];
    let queda = prev.cobros.length;
    let dejado = null;
    let deshecho = null;
    const volver = () => unaVez(id, () => restaurar(perfil, id, prev, anulados, queda, dejado, deshecho));
    const ok = await intentar(async () => {
      const tandas = tandasRevertir(prev.cobros, final, piso);
      for (const [i, tanda] of tandas.entries()) {
        const suyos = movimientos.filter((m) => tanda.quitados.some((x) => x.movimientoId === m.id));
        const plan = alDeshacer({ pago: actual, contrato, cargos: datos().cargos, queda: tanda.queda, hoy: hoyArgentina() });
        const pago = tanda.queda === piso ? final : { ...tanda.pago, ...importesDe(plan.antes.pago) };
        const fijos = plan.contrato.cambios || fijosDe(contrato);
        const cambios = mismosFijos(fijos, deshecho?.ahora || fijosDe(contrato)) ? null : fijos;
        await guardarCobro({
          pagoId: id, pago, anular: suyos.map((m) => m.id), renglones: suyos.filter((m) => m.valor).map((m) => m.id),
          motivo: piso ? 'Pago deshecho' : 'Cobro revertido a pendiente', contrato: cambios && { id: contrato.id, cambios },
          accion: 'cobro-deshacer', ticket: { anula: lugares(id, tanda.queda, queda), movimientos: suyos, plataSuelta: sinCuenta(prev.cobros.length ? tanda.quitados : [{ monto: prev.pagado, medio: prev.medio }], actual.moneda), motivo, ...parteDe(i, tandas) },
        });
        anulados.push(...suyos);
        queda = tanda.queda;
        dejado = pago;
        if (cambios) deshecho = { id: contrato.id, antes: fijosDe(contrato), ahora: cambios };
      }
    }, mensaje, volver);
    if (!ok && dejado) aviso(`Se revirtió solo una parte: quedan ${queda} cobros de este mes.`, volver);
    return ok;
  }

  // Vuelve al cobro `prev`. `desde`: cuántos de sus cobros siguen guardados; `dejado`: cómo quedó el mes al revertir;
  // `deshecho`: lo que había vuelto en el contrato.
  async function restaurar(perfil, id, prev, anulados, desde, dejado, deshecho) {
    const actual = await cobroActual(id);
    if (actual === undefined) return;
    const sinCambios = desde ? mismosCobros(actual, dejado) : !!actual && !montoPagado(actual) && !(actual.cobros || []).length;
    if (!sinCambios) { aviso('Ese cobro cambió después: no se restauró.'); return; }
    const faltan = prev.cobros.slice(desde);
    const motivo = motivoSinRestaurar(faltan, anulados, datos().caja?.fechaArranque, cobroSinCuentaSoloAdmin(datos().caja, perfil));
    if (motivo) { aviso(motivo); return; }
    let restaurado;
    try { restaurado = restaurarCobros(faltan, anulados, perfil.uid, () => nuevoId('movimientos')); } catch (e) { aviso(e.message); return; }
    const completo = { ...prev, cobros: [...prev.cobros.slice(0, desde), ...restaurado.cobros] };
    let escritas = 0;
    let conflicto = false;
    const ok = await intentar(async () => {
      const contrato = deshecho ? await leer('contratos', deshecho.id) : null;
      conflicto = !!contrato && !mismosFijos(fijosDe(contrato), deshecho.ahora);
      const tandas = tandasRestaurar(completo, desde);
      for (const [i, tanda] of tandas.entries()) {
        const nuevos = restaurado.nuevos.filter((n) => tanda.agregados.some((x) => x.movimientoId === n.id));
        const ultima = tanda.pago.cobros.length === completo.cobros.length;
        await guardarCobro({ pagoId: id, pago: tanda.pago, nuevos, contrato: ultima && contrato && !conflicto ? { id: deshecho.id, cambios: deshecho.antes } : null,
          accion: 'cobro-restaurar', ticket: { clave: lugares(id, tanda.pago.cobros.length - tanda.agregados.length, tanda.pago.cobros.length), plataSuelta: sinCuenta(tanda.agregados, prev.moneda), ...parteDe(i, tandas) } });
        escritas += 1;
      }
    }, 'Cobro restaurado');
    if (ok && conflicto) aviso(`Cobro restaurado. ${CONTRATO_CAMBIADO}`);
    if (!ok && escritas) aviso('Se restauró solo una parte de los cobros de este mes: revisalo en Cobranzas.');
  }

  // el último cobro del mes vino con la firma: se anula ella entera
  const soloDeFirma = (p) => (p.cobros || []).length > 0 && pisoFirma(p.cobros) === p.cobros.length;
  const deFirma = (d, perfil, p) => (anularFirma ? anularFirma(d, perfil, p.cobros.at(-1).firma) : aviso('Eso se cobró con la firma: se anula desde Cobranzas o desde la ficha del contrato.'));

  // Lo que muestra la ventana: los pagos que se pueden quitar, quién cargó cada uno y cómo queda el mes con cada opción.
  async function mirar(d, perfil, actual) {
    const cobros = actual.cobros || [];
    const piso = pisoFirma(cobros);
    // un dato muy viejo puede tener lo pagado sin la lista de pagos
    const lista = cobros.length ? cobros.slice(piso) : [{ fecha: actual.fechaPago, monto: montoPagado(actual), medio: actual.medio }];
    const visible = (x) => d.cuentas.some((c) => c.id === x.cuentaId);
    // las reglas no le dejan al empleado leer ni anular lo que entró en una cuenta reservada
    const movs = await movimientosDe(lista.map((x) => (visible(x) ? x : {})));
    const autores = lista.map((x, i) => movs[i]?.creadoPor || x.por || null);
    const nombres = Object.fromEntries(await Promise.all([...new Set(autores.filter(Boolean))].map(async (uid) => [uid, uid === perfil.uid ? perfil.nombre : (await leer('usuarios', uid))?.nombre])));
    const motivoDe = (x, i) => {
      if (!x.movimientoId) return cobroSinCuentaSoloAdmin(d.caja, perfil) ? DESHACER_SIN_CUENTA_DEL_ADMIN : null;
      if (!visible(x)) return DESHACER_DE_CUENTA_RESERVADA;
      return movs[i] && !movs[i].anulado ? motivoNoAnular(perfil, movs[i], nombres[autores[i]]) : null;
    };
    const pagos = lista.map((x, i) => ({ ...x, quien: nombres[autores[i]] || null, reservada: !!x.movimientoId && !visible(x), motivo: motivoDe(x, i) }));
    const contrato = await leer('contratos', actual.contractId);
    // lo que ya se le liquidó al propietario: se puede deshacer igual, pero hay que saberlo
    const quitados = movs.filter((m) => m && !m.anulado);
    const liquidaciones = quitados.length ? await liquidacionesCon(quitados.map((x) => x.id)) : [];
    const opcion = (queda, suyos) => ({ queda, liquidado: avisoYaLiquidado(quitados.filter((q) => suyos.some((x) => x.movimientoId === q.id)), liquidaciones, datos().personas), motivo: suyos.findLast((x) => x.motivo)?.motivo || null, ...alDeshacer({ pago: actual, contrato, cargos: datos().cargos, queda, hoy: hoyArgentina() }) });
    const ultimo = opcion(Math.max(0, cobros.length - 1), pagos.slice(-1));
    return { pago: actual, contrato, pagos, firma: montoPagado({ cobros: cobros.slice(0, piso) }), ultimo, todos: pagos.length > 1 ? opcion(piso, pagos) : null };
  }

  // Lo que se confirmó en la ventana. `opcion`: ultimo | todos; `segun`: con qué importes queda el mes (antes | delContrato).
  async function ejecutar(d, perfil, vista, { opcion, segun, motivo }) {
    const { id } = vista.pago;
    const actual = await cobroActual(id);
    if (actual === undefined) return;
    if (!actual || !mismosCobros(actual, vista.pago)) { aviso('Cambió el cobro, volvé a intentarlo.'); return; }
    const { queda } = vista[opcion];
    const quitados = (actual.cobros || []).slice(queda);
    let contrato;
    let movs;
    if (!(await intentar(async () => { [contrato, movs] = await Promise.all([leer('contratos', actual.contractId), movimientosDe(quitados)]); }))) return;
    const plan = alDeshacer({ pago: actual, contrato, cargos: datos().cargos, queda, hoy: hoyArgentina() });
    // lo que se confirmó es lo que se vio: si cambió el contrato o un reintegro, se vuelve a mirar
    if (JSON.stringify([plan[segun], plan.contrato]) !== JSON.stringify([vista[opcion][segun], vista[opcion].contrato])) { aviso('Cambió el cobro o el contrato, volvé a intentarlo.'); return; }
    const movimientos = movs.filter((m) => m && !m.anulado);
    if (!movimientos.every((m) => puedeAnularLoCargado(perfil, m))) { aviso(SOLO_LO_DE_HOY); return; }
    const mensaje = !queda ? 'Cobro revertido a pendiente' : queda === pisoFirma(actual.cobros) ? 'Cobro deshecho: quedó lo cobrado con la firma' : 'Se deshizo el último pago';
    const ok = await revertir(perfil, id, actual, contrato, { piso: queda, final: plan[segun].pago, movimientos, mensaje, motivo });
    if (ok && plan.contrato.conflicto) aviso(`${mensaje}. ${CONTRATO_CAMBIADO}`);
  }

  // Deshace pagos de un mes, con o sin movimientos de caja: siempre muestra antes qué se va a deshacer.
  // `movimientoId`: el pago que se quiere sacar; si no es el último, hay que sacar también los que vinieron después.
  const deshacer = (d, perfil, p, movimientoId = null) => unaVez(p.id, async () => {
    if (!d.cajaLista || d.errorCaja) { aviso(CAJA_SIN_LEER); return; }
    if (!d.cuentasListas) { aviso('Todavía no se pudieron leer las cuentas. Intentá de nuevo.'); return; }
    if (!d.cargosListos || d.errorCargos) { aviso('Todavía no se pudieron leer los gastos a cargo de inquilinos. Revisá la conexión e intentá de nuevo.'); return; }
    const actual = await cobroActual(p.id);
    if (actual === undefined) return;
    if (!actual) { aviso('Ese cobro ya no está registrado.'); return; }
    if (!montoPagado(actual) && !(actual.cobros || []).length) { aviso('Ese cobro ya estaba pendiente.'); return; }
    if (soloDeFirma(actual)) { await deFirma(d, perfil, actual); return; }
    let vista;
    if (!(await intentar(async () => { vista = await mirar(d, perfil, actual); }))) return;
    const yaNoEsElUltimo = !!movimientoId && !!vista.todos && actual.cobros.at(-1).movimientoId !== movimientoId;
    ventana(d, { ...vista, conTodos: yaNoEsElUltimo }, (eleccion) => unaVez(p.id, () => ejecutar(d, perfil, vista, eleccion)));
  });

  return { registrarCobro, deshacer };
}
