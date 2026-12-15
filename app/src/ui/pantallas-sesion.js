// Pantallas fuera del sistema: falta configurar, ingreso y "sin acceso".
import { esc } from '../domain/formato.js';
import { mensajeAlIngresar } from '../domain/errores.js';
import { entrar, recuperarClave, salir } from '../services/sesion.js';
import { icon } from './icons.js';
import { quitarReciente, recientes } from './recientes.js';

const marco = (contenido) => `<div class="login-wrap"><div class="login-box"><img class="login-logo" src="/logo-caruso.png" alt="Caruso Propiedades">${contenido}</div></div>`;

export function pantallaSinConfigurar(root) {
  root.innerHTML = marco(`
    <div class="section-title" style="margin-bottom:8px;">Falta conectar Firebase</div>
    <div class="page-sub">La app todavía no tiene los datos de conexión. Seguí el Paso 1 del instructivo y pasale a Claude el bloque <b>firebaseConfig</b>.</div>`);
}

// "Usuarios de esta computadora": un clic completa el mail; la contraseña la pone la persona o el navegador.
function listaRecientes(lista) {
  if (!lista.length) return '';
  return `<div class="recientes-titulo">Usuarios de esta computadora</div>
    <ul class="recientes-lista">${lista.map((u) => `<li>
      <button type="button" class="reciente" data-email="${esc(u.email)}"><b>${esc(u.nombre || u.email)}</b><span>${esc(u.email)}</span></button>
      <button type="button" class="reciente-quitar" data-quitar="${esc(u.email)}" title="Quitar de la lista" aria-label="Quitar a ${esc(u.nombre || u.email)} de la lista">${icon('x')}</button></li>`).join('')}</ul>
    <button type="button" class="btn btn-ghost btn-block" id="otraCuentaBtn">Usar otra cuenta</button>`;
}

export function pantallaIngreso(root) {
  root.innerHTML = marco(`
    <div class="recientes" id="recientes">${listaRecientes(recientes())}</div>
    <form id="loginForm">
      <div class="field" style="margin-bottom:12px;"><label for="loginEmail">Email</label><input id="loginEmail" name="username" type="email" autocomplete="username" required></div>
      <div class="field"><label for="loginClave">Contraseña</label><input id="loginClave" name="password" type="password" autocomplete="current-password" required></div>
      <div class="login-error" id="loginError"></div>
      <button class="btn btn-primary btn-block" type="submit" id="loginBtn">Entrar</button>
      <button class="btn btn-ghost btn-block" type="button" id="olvideBtn" style="margin-top:8px;">Olvidé mi contraseña</button>
    </form>`);
  const error = root.querySelector('#loginError');
  const caja = root.querySelector('#recientes');
  const campoEmail = root.querySelector('#loginEmail');
  const campoClave = root.querySelector('#loginClave');
  const completar = (email, foco) => {
    campoEmail.value = email;
    campoClave.value = ''; // que no quede la de otro
    error.textContent = '';
    foco.focus();
  };
  caja.addEventListener('click', (e) => {
    const elegido = e.target.closest('[data-email]');
    const fuera = e.target.closest('[data-quitar]');
    if (elegido) completar(elegido.dataset.email, campoClave);
    else if (fuera) {
      quitarReciente(fuera.dataset.quitar);
      caja.innerHTML = listaRecientes(recientes());
    } else if (e.target.closest('#otraCuentaBtn')) completar('', campoEmail);
  });
  root.querySelector('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = root.querySelector('#loginBtn');
    btn.disabled = true; error.textContent = '';
    try {
      await entrar(root.querySelector('#loginEmail').value, root.querySelector('#loginClave').value);
    } catch (err) {
      console.error(err);
      error.textContent = mensajeAlIngresar(err);
      btn.disabled = false;
    }
  });
  root.querySelector('#olvideBtn').addEventListener('click', async () => {
    const email = root.querySelector('#loginEmail').value;
    if (!email) { error.textContent = 'Escribí tu email y volvé a tocar "Olvidé mi contraseña".'; return; }
    try { await recuperarClave(email); } catch { /* no revelamos si el email existe */ }
    error.textContent = 'Si el email está registrado, te llega un correo para elegir una contraseña nueva.';
  });
}

export function pantallaSinConexion(root) {
  root.innerHTML = marco(`
    <div class="section-title" style="margin-bottom:8px;">No se pudo conectar</div>
    <div class="page-sub" style="margin-bottom:16px;">No se pudo leer tu usuario. Revisá la conexión a internet y volvé a intentar.</div>
    <button class="btn btn-primary btn-block" id="reintentarBtn">Reintentar</button>
    <button class="btn btn-block" id="salirBtn" style="margin-top:8px;">Salir</button>`);
  root.querySelector('#reintentarBtn').addEventListener('click', () => location.reload());
  root.querySelector('#salirBtn').addEventListener('click', () => salir());
}

export function pantallaSinAcceso(root, user) {
  root.innerHTML = marco(`
    <div class="section-title" style="margin-bottom:8px;">Todavía no tenés acceso</div>
    <div class="page-sub" style="margin-bottom:12px;">Tu usuario existe, pero el administrador todavía no te dio acceso (o te lo quitó). Pasale este código para que te habilite desde <b>Usuarios</b>:</div>
    <div class="field" style="margin-bottom:16px;"><label>Tu código (UID)</label><input value="${esc(user.uid)}" readonly onclick="this.select()"></div>
    <button class="btn btn-block" id="salirBtn">Salir</button>`);
  root.querySelector('#salirBtn').addEventListener('click', () => salir());
}
