// Cobrar y anular la firma (domain/firma.js). Los avisos los pone la pantalla, como en cobros.js.
import { pendienteDeRecuperar } from '../domain/adelantos.js';
import { movimientosParaHonorarios } from '../domain/caja.js';
import { conCargos } from '../domain/cargos.js';
import { idPago } from '../domain/consultas.js';
import { armarAnularFirma, armarFirma, estadoFirma, movimientosDeFirma } from '../domain/firma.js';
import { hoyArgentina } from '../domain/hoy.js';
import { puedeAnularLoCargado, SOLO_LO_DE_HOY } from '../domain/permisos.js';
import { anularFirma, datos, firmaDelServidor, guardarFirma, leerDelServidor } from './datos.js';

const FALTA_LEER = 'Todavía no se pudo leer todo lo que hace falta (cuentas, cargos y adelantos). Revisá la conexión e intentá de nuevo.';
export const listoParaFirma = (d) => d.cajaLista && !d.errorCaja && d.cuentasListas && !d.errorCuentas && d.cargosListos && !d.errorCargos && d.adelantosListos;

// Todo lo de un contrato para cobrar la firma, como está ahora en la base. Falla sin conexión.
export async function leerFirma(contratoId) {
  const { contrato, pagos, firmas } = await firmaDelServidor(contratoId);
  if (!contrato) throw new Error('No se encontró ese contrato');
  const d = datos();
  const estado = estadoFirma(contrato, { pagos, cargos: d.cargos, firmas, hoy: hoyArgentina() });
  const cobros = estado.cobroMes?.cobros || [];
  const leido = { contrato, pagos, firmas, estado, previos: [], sinPrevios: false, porRecuperar: 0 };
  if (!estado.falta.mes) return leido;
  leido.porRecuperar = pendienteDeRecuperar(contratoId, estado.periodo, d.adelantos, [{ contractId: contratoId, periodo: estado.periodo, cobros }]);
  const ids = movimientosParaHonorarios(contrato, cobros);
  // las reglas no le dejan al empleado leer lo que entró en una cuenta reservada
  if (ids.length && cobros.some((x) => x.movimientoId && !d.cuentas.some((c) => c.id === x.cuentaId))) return { ...leido, sinPrevios: true };
  return { ...leido, previos: (await Promise.all(ids.map((id) => leerDelServidor('movimientos', id)))).filter(Boolean) };
}

// El cobro armado con lo leído y lo que se escribió en la ventana. Tira el motivo si no se puede.
export function armarCobroFirma(leido, { partes, pactado, fecha }, perfil) {
  const d = datos();
  if (leido.sinPrevios && partes.some((p) => p.mes > 0)) throw new Error('Este mes ya hay un cobro en una cuenta que maneja solo el administrador y el contrato tiene honorarios fijos: el resto lo tiene que cobrar el administrador.');
  const { contrato } = leido;
  return armarFirma({
    ...leido, partes, pactado, fecha, cargos: d.cargos, cuentas: d.cuentas, fechaArranque: d.caja?.fechaArranque, hoy: hoyArgentina(), uid: perfil.uid,
    propiedad: d.propiedades.find((x) => x.id === contrato.propertyId), propietario: d.personas.find((x) => x.id === contrato.ownerId),
  });
}

// Lo que no puede haber cambiado entre que se abrió la ventana y se confirma.
const huella = ({ contrato: c, firmas, estado: e, porRecuperar }) => JSON.stringify([
  c.estado, c.ownerId, c.propertyId, c.moneda, c.honorarios, e.periodo, e.falta, e.pactado, e.enCurso, porRecuperar,
  firmas.map((f) => [f.id, !!f.anulado]), (e.cobroMes?.cobros || []).map((x) => [x.fecha, x.monto, x.movimientoId || null]), (e.cobroMes?.cargos || []).map((x) => [x.id, x.monto]),
]);

const anulando = new Set();

export function crearFirmas({ aviso, intentar }) {
  // Devuelve el cobro guardado ({ id, ... }) o null (ya avisó por qué).
  async function cobrar({ visto, entrada, perfil }) {
    if (!listoParaFirma(datos())) { aviso(FALTA_LEER); return null; }
    let leido;
    try { leido = await leerFirma(visto.contrato.id); } catch (e) {
      console.error(e);
      aviso('No se pudo revisar el contrato antes de cobrar. No se guardó nada: revisá la conexión e intentá de nuevo.');
      return null;
    }
    if (huella(leido) !== huella(visto)) { aviso('Este contrato cambió mientras tanto (puede que ya lo hayan cobrado). Cerrá la ventana y volvé a abrirla.'); return null; }
    let armado;
    try { armado = armarCobroFirma(leido, entrada, perfil); } catch (e) { aviso(e.message); return null; }
    const ok = await intentar(() => guardarFirma(armado), 'Firma cobrada', () => anular(perfil, armado.id, 'Cobro de la firma deshecho'));
    return ok ? { id: armado.id, ...armado.firma } : null;
  }

  // Anula el cobro entero: su documento, sus movimientos y el primer mes, juntos. true si quedó anulado.
  async function anular(perfil, id, motivo, ticket) {
    if (anulando.has(id)) return false;
    if (!listoParaFirma(datos())) { aviso(FALTA_LEER); return false; }
    anulando.add(id);
    try {
      let f = null;
      let pago = null;
      const leyo = await intentar(async () => {
        f = await leerDelServidor('cobrosFirma', id);
        if (f?.periodo) pago = await leerDelServidor('pagos', idPago(f.contractId, f.periodo));
      });
      if (!leyo) return false;
      if (!f) { aviso('Ese cobro ya no está registrado.'); return false; }
      if (!puedeAnularLoCargado(perfil, f)) { aviso(SOLO_LO_DE_HOY); return false; }
      let plan;
      try { plan = armarAnularFirma(f, pago && conCargos(pago, datos().cargos)); } catch (e) { aviso(e.message); return false; }
      return await intentar(() => anularFirma({ id, ...plan, motivo, ticket: { antes: { [`cobrosFirma/${id}`]: f }, movimientos: movimientosDeFirma(f).map((m) => ({ ...m, tipo: 'ingreso', moneda: f.moneda, fecha: f.fecha, contractId: f.contractId })), ...ticket } }), 'Cobro de la firma anulado');
    } finally { anulando.delete(id); }
  }

  return { cobrar, anular };
}
