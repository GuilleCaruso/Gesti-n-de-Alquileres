// Guardar, deshacer y restaurar un cobro: el pago y sus movimientos de caja, juntos.
// Los avisos los pone la pantalla, que los pasa en `crearCobros`.
import {
  armarMovimientoCobro, controlDeshacerCobro, DESHACER_SIN_CUENTA_DEL_ADMIN, mensajeConfirmarDeshacerSinCuenta, mismosCobros, cobroSinCuentaSoloAdmin, motivoSinRestaurar, movimientosParaHonorarios, restaurarCobros, tandasRestaurar, tandasRevertir,
} from '../domain/caja.js';
import { conCargos } from '../domain/cargos.js';
import { pisoFirma, resumenPago } from '../domain/firma.js';
import { pendienteDeRecuperar } from '../domain/adelantos.js';
import { nombreCompleto } from '../domain/consultas.js';
import { conEstado, montoPagado } from '../domain/negocio.js';
import { puedeAnularLoCargado, SOLO_LO_DE_HOY } from '../domain/permisos.js';
import { armarRenglonAlquiler, desdeSuCuenta } from '../domain/familia.js';
import { actualizar, datos, guardar, guardarCobro, leer, nuevoId } from './datos.js';

export const pendiente = () => ({ estado: 'Pendiente', pagado: 0, fechaPago: null, medio: null, cobros: [] });
export const idsMovimientos = (cobros) => (cobros || []).map((x) => x.movimientoId).filter(Boolean);
// lo que se vuelve a guardar al deshacer: lo pagado, siempre desde los cobros (la base lo exige)
export const antesDeRevertir = (p) => ({ estado: conEstado(p).estado, pagado: montoPagado(p), fechaPago: p.fechaPago || null, medio: p.medio || null, cobros: p.cobros || [] });

// uno solo para toda la app: un mes no se puede estar revirtiendo dos veces
const revirtiendo = new Set();

// Lo que se puede deshacer desde el mes: después del último cobro que vino con la firma.
const quitables = (p) => ({ ...p, cobros: (p.cobros || []).slice(pisoFirma(p.cobros)), ...(pisoFirma(p.cobros) ? { pagado: montoPagado({ cobros: p.cobros.slice(pisoFirma(p.cobros)) }) } : {}) });

// `anularFirma(d, perfil, id)`: la ventana que anula un cobro de la firma, que se deshace entero.
export function crearCobros({ aviso, intentar, confirmar, anularFirma }) {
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

  // "Deshacer" del aviso de un cobro con cuenta: vuelve el pago como estaba y anula su movimiento. true si se deshizo.
  async function deshacerCobroNuevo(id, anterior, movimientoId, enCuentaCorriente) {
    const actual = await cobroActual(id);
    if (actual === undefined) return;
    if (actual?.cobros?.at(-1)?.movimientoId !== movimientoId) { aviso('Ese cobro cambió después: revisalo en Cobranzas.'); return; }
    return intentar(() => guardarCobro({ pagoId: id, pago: anterior, anular: [movimientoId], renglones: enCuentaCorriente ? [movimientoId] : [], motivo: 'Cobro deshecho' }), 'Cobro deshecho');
  }

  // Guarda el cobro que armó la ventana (con su movimiento si hay cuenta). true si quedó guardado.
  // `familia`: { familiar, grupo } si va a su cuenta corriente: no entra plata a `cuenta`, sube lo que nos debe.
  // `recordar`: las expensas y servicios (`fijos`) pasan al contrato para los próximos meses.
  async function registrarCobro({ d, perfil, contrato, propiedad, cobro, guardado, prev, registro, id, monto, aCargos, cargos, cuenta, familia, recordar, fijos, mensaje }) {
    // lo que el contrato traía antes, por si se deshace el cobro que lo cambió
    const fijosAntes = { expensas: contrato.expensas || { aplica: false, monto: 0 }, serviciosMes: contrato.serviciosMes || 0 };
    const devolverFijos = async () => {
      const x = datos().contratos.find((y) => y.id === contrato.id);
      // si alguien los cambió después, no se pisan
      if (!recordar || !x || (x.expensas?.monto || 0) !== fijos.expensas.monto || (x.serviciosMes || 0) !== fijos.serviciosMes) return;
      try { await actualizar('contratos', contrato.id, fijosAntes); } catch (e) {
        console.error(e);
        aviso('El cobro se deshizo, pero las expensas y servicios del contrato no volvieron: corregilos en Editar contrato.');
      }
    };
    let escribir = () => guardar('pagos', id, registro);
    let deshacer = async () => { if (await intentar(() => guardar('pagos', id, prev || pendiente()), 'Cobro deshecho')) await devolverFijos(); };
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
      escribir = () => guardarCobro({ pagoId: id, pago: registro, nuevos: [{ id: movimientoId, data: movimiento, renglon }] });
      deshacer = async () => { if (await deshacerCobroNuevo(id, prev || pendiente(), movimientoId, !!familia)) await devolverFijos(); };
    }
    return intentar(async () => { await escribir(); if (recordar) await actualizar('contratos', contrato.id, fijos); }, mensaje, deshacer);
  }

  // "Deshacer" de un cobro que generó movimientos: pago a pendiente y movimientos anulados, todo junto.
  async function unaVez(id, fn) {
    if (revirtiendo.has(id)) return;
    revirtiendo.add(id);
    try { await fn(); } finally { revirtiendo.delete(id); }
  }

  async function revertirConMovimientos(d, perfil, id, actual) {
    const conCuenta = quitables(actual).cobros.filter((x) => x.movimientoId);
    if (!d.cuentasListas) { aviso('Todavía no se pudieron leer las cuentas. Intentá de nuevo.'); return; }
    // las reglas no le dejan al empleado anular lo que entró en una cuenta reservada
    if (conCuenta.some((x) => !d.cuentas.some((c) => c.id === x.cuentaId))) { aviso('Este cobro entró en una cuenta que maneja solo el administrador: lo tiene que deshacer él.'); return; }
    let movs = [];
    if (!(await intentar(async () => { movs = await Promise.all(idsMovimientos(conCuenta).map((m) => leer('movimientos', m))); }))) return;
    const vigentes = movs.filter((m) => m && !m.anulado);
    if (!vigentes.every((m) => puedeAnularLoCargado(perfil, m))) { aviso(SOLO_LO_DE_HOY); return; }
    await revertir(perfil, id, actual, vigentes);
  }

  // Pasa el mes a pendiente. Con muchos cobros va en tandas: si una falla, se avisa cómo quedó.
  // Lo cobrado con la firma queda: eso se anula aparte.
  async function revertir(perfil, id, actual, movimientos) {
    const prev = antesDeRevertir(actual);
    const piso = pisoFirma(prev.cobros);
    let final = pendiente();
    if (piso) {
      if (!datos().cargosListos) { aviso('Todavía no se pudieron leer los gastos a cargo de inquilinos. Revisá la conexión e intentá de nuevo.'); return; }
      const importe = prev.cobros.slice(piso).find((x) => x.importeAntes !== undefined)?.importeAntes ?? actual.importe;
      final = resumenPago(conCargos({ ...actual, importe }, datos().cargos), prev.cobros.slice(0, piso));
    }
    const mensaje = piso ? 'Cobro deshecho: quedó lo cobrado con la firma' : 'Cobro revertido a pendiente';
    const anulados = [];
    let queda = prev.cobros.length;
    let dejado = null;
    const volver = () => unaVez(id, () => restaurar(perfil, id, prev, anulados, queda, dejado));
    const ok = await intentar(async () => {
      for (const tanda of tandasRevertir(prev.cobros, final, piso)) {
        const suyos = movimientos.filter((m) => tanda.quitados.some((x) => x.movimientoId === m.id));
        await guardarCobro({ pagoId: id, pago: tanda.pago, anular: suyos.map((m) => m.id), renglones: suyos.filter((m) => m.valor).map((m) => m.id), motivo: 'Cobro revertido a pendiente' });
        anulados.push(...suyos);
        queda = tanda.queda;
        dejado = tanda.pago;
      }
    }, mensaje, volver);
    if (!ok && dejado) aviso(`Se revirtió solo una parte: quedan ${queda} cobros de este mes.`, volver);
  }

  // Vuelve al cobro `prev`. `desde`: cuántos de sus cobros siguen guardados; `dejado`: cómo quedó el mes al revertir.
  async function restaurar(perfil, id, prev, anulados, desde, dejado) {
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
    const ok = await intentar(async () => {
      for (const tanda of tandasRestaurar(completo, desde)) {
        const nuevos = restaurado.nuevos.filter((n) => tanda.agregados.some((x) => x.movimientoId === n.id));
        await guardarCobro({ pagoId: id, pago: tanda.pago, nuevos });
        escritas += 1;
      }
    }, 'Cobro restaurado');
    if (!ok && escritas) aviso('Se restauró solo una parte de los cobros de este mes: revisalo en Cobranzas.');
  }

  const mensajeConfirmarDeshacer = (d, p) => {
    const c = (d.contratos || []).find((x) => x.id === p.contractId);
    const inquilino = nombreCompleto((d.personas || []).find((x) => x.id === c?.tenantId));
    return mensajeConfirmarDeshacerSinCuenta({ pago: p, inquilino, moneda: p.moneda || c?.moneda || 'ARS' });
  };

  // el último cobro del mes vino con la firma: se anula ella entera
  const soloDeFirma = (p) => (p.cobros || []).length > 0 && pisoFirma(p.cobros) === p.cobros.length;
  const deFirma = (d, perfil, p) => (anularFirma ? anularFirma(d, perfil, p.cobros.at(-1).firma) : aviso('Eso se cobró con la firma: se anula desde Cobranzas o desde la ficha del contrato.'));

  // deshace el mes entero, con o sin movimientos de caja
  const deshacer = (d, perfil, p) => {
    if (soloDeFirma(p)) return deFirma(d, perfil, p);
    const control = controlDeshacerCobro({ pago: quitables(p), caja: d.caja, cajaLista: d.cajaLista, errorCaja: d.errorCaja, usuario: perfil });
    if (control.accion === 'bloquear') { aviso(control.aviso); return; }
    const ejecutar = (confirmado) => unaVez(p.id, async () => {
      const actual = await cobroActual(p.id);
      if (actual === undefined) return;
      if (!actual) { aviso('Ese cobro ya no está registrado.'); return; }
      if (!montoPagado(actual) && !(actual.cobros || []).length) { aviso('Ese cobro ya estaba pendiente.'); return; }
      if (confirmado && !mismosCobros(actual, confirmado)) { aviso('Cambió el cobro, volvé a intentarlo.'); return; }
      if (soloDeFirma(actual)) { deFirma(d, perfil, actual); return; }
      const controlActual = controlDeshacerCobro({ pago: quitables(actual), caja: d.caja, cajaLista: d.cajaLista, errorCaja: d.errorCaja, usuario: perfil });
      if (controlActual.accion === 'bloquear') { aviso(controlActual.aviso); return; }
      if (controlActual.accion === 'confirmar' && !confirmado) {
        if (!confirmar) { aviso(DESHACER_SIN_CUENTA_DEL_ADMIN); return; }
        confirmar(mensajeConfirmarDeshacer(d, quitables(actual)), () => ejecutar(actual));
        return;
      }
      if (idsMovimientos(quitables(actual).cobros).length) await revertirConMovimientos(d, perfil, p.id, actual);
      else await revertir(perfil, p.id, actual, []);
    });
    if (control.accion === 'confirmar') {
      if (!confirmar) { aviso(DESHACER_SIN_CUENTA_DEL_ADMIN); return; }
      confirmar(mensajeConfirmarDeshacer(d, quitables(p)), () => ejecutar(p));
      return;
    }
    return ejecutar(null);
  };

  return { registrarCobro, deshacer };
}
