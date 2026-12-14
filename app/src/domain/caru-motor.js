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
// La ocurrencia de la semana (o del mes) en curso, si su día ya llegó; si no, null. Las de antes no se acumulan.
function ocurrencia({ frecuencia, dia }, hoy) {
  const fecha = frecuencia === 'semanal' ? sumarDias(hoy, dia - diaDeSemana(hoy)) : `${hoy.slice(0, 7)}-${String(dia).padStart(2, '0')}`;
  return fecha <= hoy ? fecha : null;
}

// ¿El próximo día hábil ya nace la siguiente? Pasa un domingo: lo de la semana que termina no se crea.
function laReemplazanManana({ id, recurrencia }, fecha, hoy) {
  const siguiente = ocurrencia(recurrencia, habil(hoy));
  return !!siguiente && idRecurrente(id, recurrencia.frecuencia, siguiente) !== idRecurrente(id, recurrencia.frecuencia, fecha);
}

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

// Lo que los flujos programados tienen pendiente el día `hoy`, salvo lo que ya está abierto: la ocurrencia en curso de
// cada recurrente (salvo la que se reemplaza al día hábil siguiente) y la renovación de cada contrato activo a 60 días o menos del final (los vencidos, no). Lo ya
// cerrado lo saltea quien escribe, por el id fijo.
function pendientes({ flujos, contratos, propiedades, casosAbiertos, usuario, usuarios, hoy }) {
  const activos = flujos.filter((f) => f.activo && !f.soloAdmin);
  const abiertos = new Set(casosAbiertos.map((c) => c.id));
  const casos = [];
  for (const flujo of activos) {
    const fecha = flujo.arranque === 'recurrente' && ocurrencia(flujo.recurrencia, hoy);
    if (fecha && !laReemplazanManana(flujo, fecha, hoy) && !abiertos.has(idRecurrente(flujo.id, flujo.recurrencia.frecuencia, fecha))) casos.push(casoRecurrente({ flujo, fecha, usuario, usuarios, hoy }));
  }

  const renovacion = activos.find((f) => f.arranque === 'renovacion');
  const yaAbierta = new Set(casosAbiertos.filter((c) => c.origen?.tipo === 'renovacion').map((c) => c.contractId));
  if (renovacion) {
    for (const contrato of contratos) {
      if (contrato.estado !== 'Activo' || !contrato.fin || yaAbierta.has(contrato.id)) continue;
      if (sumarDias(contrato.fin, -60) > hoy || contrato.fin < hoy || abiertos.has(idRenovacion(contrato.id, contrato.fin))) continue;
      casos.push(casoDeRenovacion({ flujo: renovacion, contrato, propiedades, usuario, usuarios, hoy }));
    }
  }
  return casos;
}

// `config` es config/caru; `casosAbiertos`, los casos abiertos que ve el usuario. Devuelve qué casos crear
// y si, al terminar sin errores, hay que anotar la corrida de hoy. Corre aunque hoy ya haya corrido: los ids
// fijos evitan duplicar, y así lo que se cargó después aparece en la próxima apertura.
export function planDelMotor({ config, hoy, ...datos }) {
  const { fechaArranque, ultimaCorrida } = config || {};
  if (!fechaArranque || fechaArranque > hoy || !datos.flujos.some((f) => f.activo && !f.soloAdmin)) return { casos: [], marcar: false };
  return { casos: pendientes({ ...datos, hoy }), marcar: !ultimaCorrida || ultimaCorrida < hoy };
}

// Las tareas que los flujos programados van a crear en los próximos 7 días, para mostrarlas antes (no se guardan).
export function anticipadas({ config, hoy, ...datos }) {
  const { fechaArranque } = config || {};
  if (!fechaArranque) return [];
  // lo pendiente de hoy se está creando: no se anuncia
  const vistos = new Set(fechaArranque <= hoy ? pendientes({ ...datos, hoy }).map((c) => c.casoId) : []);
  const tareas = [];
  for (let n = 1; n <= 7; n++) {
    const dia = sumarDias(hoy, n);
    if (dia < fechaArranque) continue;
    for (const { casoId, caso, tarea } of pendientes({ ...datos, hoy: dia })) {
      if (vistos.has(casoId)) continue;
      vistos.add(casoId);
      tareas.push({ ...tarea, id: casoId, casoId, casoTitulo: caso.titulo, flujoId: caso.flujoId, seCrea: dia });
    }
  }
  return tareas;
}
