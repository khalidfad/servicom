'use strict';

const adminSignin = document.getElementById('admin-signin');
const workspace = document.getElementById('admin-workspace');
const login = document.getElementById('admin-login-form');
const username = document.getElementById('admin-username');
const password = document.getElementById('admin-password');
const loginError = document.getElementById('admin-login-error');
const logout = document.getElementById('admin-logout');
const sessionKey = 'servicom-local-admin-session';
const isLocal = !window.servicomConfig.entriesUrl;
let dashboardLoaded = false;

function openWorkspace() {
  adminSignin.hidden = true;
  workspace.hidden = false;
  if (!dashboardLoaded) {
    dashboardLoaded = true;
    const script = document.createElement('script');
    script.src = 'app.js';
    document.body.append(script);
  }
  document.getElementById('title').tabIndex = -1;
  document.getElementById('title').focus();
}

function showSignin() {
  workspace.hidden = true;
  adminSignin.hidden = false;
  login.reset();
  loginError.textContent = '';
  document.getElementById('signin-title').focus();
}

document.getElementById('fill-admin-login').onclick = () => {
  username.value = 'admin';
  password.value = 'Admin2026!';
  login.querySelector('[type=submit]').focus();
};

login.addEventListener('submit', (event) => {
  event.preventDefault();
  if (username.value.trim().toLowerCase() !== 'admin' || password.value !== 'Admin2026!') {
    loginError.textContent = 'The username or passphrase is incorrect.';
    return;
  }
  try { sessionStorage.setItem(sessionKey, '1'); } catch { /* The current page still works. */ }
  login.reset();
  openWorkspace();
});

logout.onclick = () => {
  try { sessionStorage.removeItem(sessionKey); } catch { /* The current page still works. */ }
  showSignin();
};

let hasSession = false;
try { hasSession = sessionStorage.getItem(sessionKey) === '1'; } catch { /* Ask for local sign-in. */ }
logout.hidden = !isLocal;
if (!isLocal || hasSession) openWorkspace();
else showSignin();
