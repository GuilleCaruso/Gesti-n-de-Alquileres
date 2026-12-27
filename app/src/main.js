// Punto de entrada: decide qué pantalla mostrar según la sesión.
import './ui/tema.css';
import './ui/styles.css';
import { vigilarPantalla } from './ui/al-dibujar.js';
import { configurado } from './services/firebase.js';
import { pantallaIngreso, pantallaSinAcceso, pantallaSinConexion, pantallaSinConfigurar } from './ui/pantallas-sesion.js';
import { montarShell } from './ui/shell.js';
import { olvidarAvisos } from './ui/modulos/carmencita.js';
import { recordarIngreso } from './ui/recientes.js';

const root = document.getElementById('app');
vigilarPantalla();

if (!configurado) {
  pantallaSinConfigurar(root);
} else {
  const { escucharSesion } = await import('./services/sesion.js');
  const { detenerDatos } = await import('./services/datos.js');
  // Quién estuvo en esta página. Cuando se va (Salir, Cambiar de usuario, otra pestaña) o entra otro, se recarga:
  // así no queda nada suyo en memoria ni en pantalla (datos, filtros, ventanas, borradores, lo último impreso).
  let anterior = null;
  escucharSesion((s) => {
    const uid = s.user?.uid || null;
    if (anterior && uid !== anterior) {
      detenerDatos();
      olvidarAvisos(); // antes de recargar: después ya no se los puede cerrar
      // sin los filtros que iban en la dirección; se conserva su lugar en el historial (ui/historial.js)
      history.replaceState({ n: history.state?.n || 0 }, '', location.pathname + location.search);
      location.reload();
      return;
    }
    anterior = uid;
    if (s.estado !== 'dentro') detenerDatos();
    if (s.estado === 'fuera') pantallaIngreso(root);
    else if (s.estado === 'sinAcceso') pantallaSinAcceso(root, s.user);
    else if (s.estado === 'sinConexion') pantallaSinConexion(root);
    else {
      recordarIngreso({ nombre: s.perfil.nombre, email: s.user.email });
      montarShell(root, s.perfil);
    }
  });
}
