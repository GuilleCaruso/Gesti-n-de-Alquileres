// El motor diario de Carmencita (docs/caru.md, sección 5): qué casos hay que crear. Solo cálculo.
// Los ids son fijos (por período, contrato o arreglo): si el caso ya existe, quien escribe lo saltea.
import { habil, idRecurrente, idRenovacion, idReparacion, iniciarCaso, sumarDias } from './caru.js';
import { isoATexto, periodoLabel } from './formato.js';

const direccionDe = (propiedades, id) => propiedades.find((p) => p.id === id)?.direccion || 'Propiedad sin dirección';

export function casoDeRenovacion({ flujo, contrato, propiedades, usuario, usuarios, hoy }) {
  const casoId = idRenovacion(contrato.id, contrato.fin);
  const r = iniciarCaso({
    flujo, casoId, titulo: `Renovación – ${direccionDe(propiedades, contrato.propertyId)}`, origen: { tipo: 'renovacion', id: contrato.id },
    usuario, usuarios, hoy, contractId: contrato.id, finContrato: contrato.fin,
  });
  return { casoId, ...r };
}

export function casoDeReparacion({ flujo, arreglo, propiedades, usuario, usuarios, hoy }) {
  const casoId = idReparacion(arreglo.id);
  const r = iniciarCaso({
    flujo, casoId, titulo: `${flujo.nombre} – ${direccionDe(propiedades, arreglo.propertyId)}: ${arreglo.descripcion}`, origen: { tipo: 'reparacion', id: arreglo.id },
    usuario, usuarios, hoy, arregloId: arreglo.id, contractId: arreglo.contractId,
  });
  return { casoId, ...r };
}

// 1 = lunes … 7 = domingo
const diaDeSemana = (iso) => ((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
const toca = ({ frecuencia, dia }, iso) => (frecuencia === 'semanal' ? diaDeSemana(iso) === dia : Number(iso.slice(8)) === dia);

function casoRecurrente({ flujo, fecha, usuario, usuarios, hoy }) {
  const { frecuencia } = flujo.recurrencia;
  const casoId = idRecurrente(flujo.id, frecuencia, fecha);
  const cuando = frecuencia === 'semanal' ? isoATexto(fecha) : periodoLabel(fecha.slice(0, 7)).toLowerCase();
  const r = iniciarCaso({ flujo, casoId, titulo: `${flujo.nombre} – ${cuando}`, origen: { tipo: 'recurrente', id: flujo.id }, usuario, usuarios, hoy: fecha });
  // se está poniendo al día: lo que ya pasó vence hoy y queda marcado
  if (r.tarea.vence < hoy) Object.assign(r.tarea, { vence: habil(hoy), atrasada: true });
  return { casoId, ...r };
}

// La fecha de arranque no se adelanta una vez puesta (la base también lo rechaza): '' o el motivo.
export function problemaConArranque(nueva, actual) {
  if (!nueva) return 'Escribí la fecha como dd/mm/aaaa';
  if (actual && nueva < actual) return `La fecha de arranque no se puede adelantar: tiene que ser el ${isoATexto(actual)} o más adelante.`;
  return '';
}

// `config` es config/caru; `casosAbiertos`, los casos abiertos que ve el usuario. Devuelve qué casos crear
// y si, al terminar sin errores, hay que anotar la corrida de hoy.
export function planDelMotor({ config, flujos, contratos, propiedades, casosAbiertos, usuario, usuarios, hoy }) {
  const nada = { casos: [], marcar: false };
  const { fechaArranque, ultimaCorrida } = config || {};
  if (!fechaArranque || fechaArranque > hoy || (ultimaCorrida && ultimaCorrida >= hoy)) return nada;
  const activos = flujos.filter((f) => f.activo && !f.soloAdmin);
  if (!activos.length) return nada;

  const casos = [];
  const desde = ultimaCorrida && sumarDias(ultimaCorrida, 1) > fechaArranque ? sumarDias(ultimaCorrida, 1) : fechaArranque;
  for (let fecha = desde; fecha <= hoy; fecha = sumarDias(fecha, 1)) {
    for (const flujo of activos) {
      if (flujo.arranque === 'recurrente' && toca(flujo.recurrencia, fecha)) casos.push(casoRecurrente({ flujo, fecha, usuario, usuarios, hoy }));
    }
  }

  // renovaciones: se revisan todos los contratos cada vez (uno cargado hoy puede haber cruzado los 60 días ayer)
  const renovacion = activos.find((f) => f.arranque === 'renovacion');
  const yaAbierta = new Set(casosAbiertos.filter((c) => c.origen?.tipo === 'renovacion').map((c) => c.contractId));
  if (renovacion) {
    for (const contrato of contratos) {
      if (contrato.estado !== 'Activo' || !contrato.fin || yaAbierta.has(contrato.id)) continue;
      const cruza = sumarDias(contrato.fin, -60);
      if (cruza < fechaArranque || cruza > hoy) continue;
      casos.push(casoDeRenovacion({ flujo: renovacion, contrato, propiedades, usuario, usuarios, hoy }));
    }
  }
  return { casos, marcar: true };
}
