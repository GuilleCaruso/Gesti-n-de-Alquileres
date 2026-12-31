// Acceso a Firestore para "Entrada" (alquileres nuevos): borradores, envío, devolución, descarte y confirmación en lote.
import { collection, deleteField, doc, getDocFromServer, getDocsFromServer, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase.js';
import { leerDelServidor, nuevoId } from './datos.js';
import { escribir } from './tickets.js';

const firma = (u) => ({ actualizadoPor: u.uid, actualizadoNombre: u.nombre || '', actualizadoEn: serverTimestamp() });
const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

// Ante permission-denied, pregunta al servidor si otra persona cambió la versión o cerró la entrada.
async function errorConConflicto(id, versionEsperada, err) {
  if (err?.code === 'permission-denied') {
    try {
      const actual = await leerDelServidor('entradas', id);
      if (actual) {
        if (actual.estado === 'confirmada') {
          const e = new Error('Esta entrada ya fue confirmada por otra persona.');
          e.conflicto = true; e.actual = actual; return e;
        }
        if (actual.estado === 'descartada') {
          const e = new Error('Esta entrada ya fue descartada por otra persona.');
          e.conflicto = true; e.actual = actual; return e;
        }
        if (actual.version !== versionEsperada) {
          const e = new Error(`${actual.actualizadoNombre || 'Otra persona'} modificó esta entrada recién. Cargá la versión actual para no pisar sus cambios.`);
          e.conflicto = true; e.actual = actual; return e;
        }
      }
    } catch { /* sin conexión para revisar: devolvemos el error original */ }
  }
  return err;
}

const cuerpoContenido = (contenido) => ({
  propiedad: contenido.propiedad,
  propietario: contenido.propietario,
  inquilinos: contenido.inquilinos,
  garantes: contenido.garantes,
  condiciones: contenido.condiciones,
});

// Crea una entrada nueva como 'borrador' o 'para_confirmar'. Devuelve { id, version: 1 }.
export async function crearEntrada(contenido, usuario, estado = 'borrador') {
  const id = nuevoId('entradas');
  const data = {
    ...cuerpoContenido(contenido),
    estado,
    version: 1,
    creadoPor: usuario.uid,
    creadoNombre: usuario.nombre || '',
    creadoEn: serverTimestamp(),
    ...(estado === 'para_confirmar' ? { enviadoPor: usuario.uid, enviadoNombre: usuario.nombre || '', enviadoEn: serverTimestamp() } : {}),
    ...firma(usuario),
  };
  await escribir(estado === 'para_confirmar' ? 'entrada-enviar' : 'entrada-nueva', null, (lote) => lote.set(doc(db, 'entradas', id), data));
  return { id, version: 1 };
}

// Guarda cambios en borrador (si estaba enviada, vuelve a borrador limpiando enviadoPor/En; conserva `devolucion`).
export async function guardarBorradorEntrada(id, contenido, versionEsperada, usuario) {
  const version = versionEsperada + 1;
  try {
    await escribir('entrada-editar', null, (lote) => lote.update(doc(db, 'entradas', id), {
      ...cuerpoContenido(contenido),
      estado: 'borrador',
      version,
      enviadoPor: deleteField(),
      enviadoNombre: deleteField(),
      enviadoEn: deleteField(),
      ...firma(usuario),
    }));
    return { id, version };
  } catch (err) {
    throw await errorConConflicto(id, versionEsperada, err);
  }
}

// Envía un borrador a confirmar (limpia devolución previa si la había).
export async function enviarEntrada(id, contenido, versionEsperada, usuario) {
  const version = versionEsperada + 1;
  try {
    await escribir('entrada-enviar', null, (lote) => lote.update(doc(db, 'entradas', id), {
      ...cuerpoContenido(contenido),
      estado: 'para_confirmar',
      version,
      enviadoPor: usuario.uid,
      enviadoNombre: usuario.nombre || '',
      enviadoEn: serverTimestamp(),
      devolucion: deleteField(),
      ...firma(usuario),
    }));
    return { id, version };
  } catch (err) {
    throw await errorConConflicto(id, versionEsperada, err);
  }
}

// Solo el administrador devuelve una entrada enviada a borrador con un comentario.
export async function devolverEntrada(id, versionEsperada, comentario, usuario) {
  const version = versionEsperada + 1;
  try {
    await escribir('entrada-devolver', { detalle: String(comentario || '').trim() }, (lote) => lote.update(doc(db, 'entradas', id), {
      estado: 'borrador',
      version,
      enviadoPor: deleteField(),
      enviadoNombre: deleteField(),
      enviadoEn: deleteField(),
      devolucion: { por: usuario.uid, nombre: usuario.nombre || '', en: serverTimestamp(), comentario: String(comentario || '').trim() },
      ...firma(usuario),
    }));
    return { id, version };
  } catch (err) {
    throw await errorConConflicto(id, versionEsperada, err);
  }
}

// Descarta una entrada no confirmada, con motivo (no se borra).
export async function descartarEntrada(id, versionEsperada, motivo, usuario) {
  const version = versionEsperada + 1;
  try {
    await escribir('entrada-descartar', { motivo: String(motivo || '').trim() }, (lote) => lote.update(doc(db, 'entradas', id), {
      estado: 'descartada',
      version,
      descartada: { por: usuario.uid, nombre: usuario.nombre || '', en: serverTimestamp(), motivo: String(motivo || '').trim() },
      ...firma(usuario),
    }));
    return { id, version };
  } catch (err) {
    throw await errorConConflicto(id, versionEsperada, err);
  }
}

// Lee del servidor la entrada y las colecciones necesarias para validar antes de confirmar.
export async function leerContextoConfirmacion(entradaId) {
  const [snapEnt, snapCon, snapProp, snapPer] = await Promise.all([
    getDocFromServer(doc(db, 'entradas', entradaId)),
    getDocsFromServer(collection(db, 'contratos')),
    getDocsFromServer(collection(db, 'propiedades')),
    getDocsFromServer(collection(db, 'personas')),
  ]);
  return {
    entradaServidor: snapEnt.exists() ? { id: snapEnt.id, ...snapEnt.data() } : null,
    contratos: docs(snapCon),
    propiedades: docs(snapProp),
    personas: docs(snapPer),
  };
}

// Genera ids nuevos para las entidades que se crean en el lote de confirmación.
export function generarIdsConfirmacion(entrada) {
  return {
    contratoId: nuevoId('contratos'),
    propiedadId: entrada.propiedad.modo === 'nueva' ? nuevoId('propiedades') : null,
    propietarioId: entrada.propietario.modo === 'nueva' ? nuevoId('personas') : null,
    inquilinosIds: (entrada.inquilinos || []).map((x) => (x.modo === 'nueva' ? nuevoId('personas') : null)),
    garantesIds: (entrada.garantes || []).map((x) => (x.modo === 'nueva' ? nuevoId('personas') : null)),
  };
}

// Confirma la entrada creando/actualizando personas, propiedad y contrato en un solo lote atómico (todo o nada).
export async function confirmarEntradaLote(entradaId, plan, versionEsperada, estadoActual, usuario) {
  const f = { actualizadoPor: usuario.uid, actualizadoEn: serverTimestamp() };
  const alta = { ...f, creadoPor: usuario.uid, creadoEn: serverTimestamp() };

  const version = versionEsperada + 1;
  const llenar = (lote) => {
    plan.personasNuevas.forEach(({ id, data }) => lote.set(doc(db, 'personas', id), { ...data, ...alta }));
    plan.personasActualizar.forEach(({ id, cambios }) => lote.update(doc(db, 'personas', id), { ...cambios, ...f }));
    if (plan.propiedadNueva) lote.set(doc(db, 'propiedades', plan.propiedadNueva.id), { ...plan.propiedadNueva.data, ...alta });
    if (plan.propiedadActualizar) lote.update(doc(db, 'propiedades', plan.propiedadActualizar.id), { ...plan.propiedadActualizar.cambios, ...f });
    lote.set(doc(db, 'contratos', plan.contrato.id), { ...plan.contrato.data, ...alta });

    lote.update(doc(db, 'entradas', entradaId), {
      estado: 'confirmada',
      version,
      confirmadoPor: usuario.uid,
      confirmadoNombre: usuario.nombre || '',
      confirmadoEn: serverTimestamp(),
      ...(estadoActual === 'borrador' ? { enviadoPor: usuario.uid, enviadoNombre: usuario.nombre || '', enviadoEn: serverTimestamp() } : {}),
      resultado: plan.resultado,
      ...firma(usuario),
    });
  };

  try {
    await escribir('entrada-confirmar', { contratos: [plan.contrato.id] }, llenar);
    return { id: entradaId, version, resultado: plan.resultado };
  } catch (err) {
    throw await errorConConflicto(entradaId, versionEsperada, err);
  }
}
