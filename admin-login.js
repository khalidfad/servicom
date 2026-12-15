'use strict';

const adminSignin = document.getElementById('admin-signin');
const workspace = document.getElementById('admin-workspace');
const login = document.getElementById('admin-login-form');
const username = document.getElementById('admin-username');
const password = document.getElementById('admin-password');
const loginError = document.getElementById('admin-login-error');
const logout = document.getElementById('admin-logout');
const sessionKey = 'servicom-local-admin-session';
const staffUrl = window.servicomConfig.staffUrl;
const isLocal = !staffUrl && !window.servicomConfig.entriesUrl;
const localAgentsKey = 'efeedback-local-agents';
const localAdmin = { username: 'admin', role: 'admin' };
let dashboardLoaded = false;

const account = document.getElementById('staff-account');
const accountToggle = document.getElementById('staff-menu-toggle');
const accountMenu = document.getElementById('staff-menu');
const profileDialog = document.getElementById('staff-profile');
const profileForm = document.getElementById('staff-profile-form');
const profileName = document.getElementById('staff-profile-name');
const profileStatus = document.getElementById('staff-profile-status');
let profileKey = '';
let defaultStaffName = 'Servicom Admin';

function setAccountMenu(open) {
  accountMenu.hidden = !open;
  accountToggle.setAttribute('aria-expanded', String(open));
}

function displayStaffName(name) {
  const initials = name.trim().split(/\s+/).slice(0, 2)
    .map((word) => Array.from(word)[0]).join('').toUpperCase();
  document.getElementById('staff-name').textContent = name;
  accountToggle.textContent = initials || 'SC';
  accountToggle.setAttribute('aria-label', 'Account options for ' + name);
}

accountToggle.addEventListener('click', () => setAccountMenu(accountMenu.hidden));
document.addEventListener('click', (event) => {
  if (!accountMenu.hidden && !account.contains(event.target)) setAccountMenu(false);
});
account.addEventListener('focusout', (event) => {
  if (event.relatedTarget && !account.contains(event.relatedTarget)) setAccountMenu(false);
});
account.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || accountMenu.hidden) return;
  event.preventDefault();
  accountToggle.focus();
  setAccountMenu(false);
});
document.getElementById('open-staff-profile').addEventListener('click', () => {
  setAccountMenu(false);
  profileStatus.textContent = '';
  try { profileName.value = localStorage.getItem(profileKey) || ''; }
  catch { profileName.value = ''; }
  profileDialog.showModal();
});
profileDialog.addEventListener('close', () => accountToggle.focus());
profileForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = profileName.value.trim();
  try {
    if (name) localStorage.setItem(profileKey, name);
    else localStorage.removeItem(profileKey);
    displayStaffName(name || defaultStaffName);
    profileDialog.close();
  } catch {
    profileStatus.textContent = 'Could not save your display name in this browser.';
  }
});

function openWorkspace(staff = null) {
  workspace.dataset.staffRole = staff?.role || '';
  workspace.dataset.staffRegion = staff?.region || '';
  if (staff?.role === 'agent') location.hash = 'agents';
  if (staff) {
    document.getElementById('staff-role').textContent = staff.role === 'admin' ? 'Super Admin' : 'State Coordinator';
    document.getElementById('manage-agents').hidden = staff.role !== 'admin';
    for (const item of workspace.querySelectorAll('[data-super-admin]')) {
      item.hidden = staff.role !== 'admin';
    }
  }
  defaultStaffName = staff?.username || 'Servicom Admin';
  profileKey = 'efeedback-staff-display-name:' + defaultStaffName;
  try { profileName.value = localStorage.getItem(profileKey) || ''; }
  catch { profileName.value = ''; }
  displayStaffName(profileName.value || defaultStaffName);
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

function localAgents() {
  return JSON.parse(localStorage.getItem(localAgentsKey) || '[]');
}

async function localPasswordHash(secret, salt) {
  if (!crypto.subtle) throw new Error('Open e-Feedback on localhost or HTTPS to use local agent accounts.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new Uint8Array(salt), iterations: 600000, hash: 'SHA-256' }, key, 256);
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function localSignIn(name, secret) {
  const user = name.trim().toLowerCase();
  if (user === 'admin' && secret === 'Admin2026!') return localAdmin;
  const agent = localAgents().find((account) => account.username === user);
  if (!agent || await localPasswordHash(secret, agent.salt) !== agent.verifier) {
    throw new Error('The username or password is incorrect.');
  }
  return { username: agent.username, role: 'agent', region: agent.region };
}

async function createLocalAgent(data) {
  if (!isLocal || workspace.dataset.staffRole !== 'admin') throw new Error('Only admins can create agent accounts.');
  const username = data.username.trim().toLowerCase();
  const name = data.name.trim();
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username) || username === 'admin' ||
      !name || data.password.length < 12 || data.password.length > 128) {
    throw new Error('Enter a name, a valid username, and a password of at least 12 characters.');
  }
  const salt = [...crypto.getRandomValues(new Uint8Array(16))];
  const verifier = await localPasswordHash(data.password, salt);
  const existing = localAgents();
  if (existing.some((agent) => agent.username === username)) throw new Error('That username is already in use.');
  localStorage.setItem(localAgentsKey, JSON.stringify([...existing, { username, name, salt, verifier, region: data.region }]));
  return { username, name };
}

async function staffRequest(path, method = 'GET', data) {
  const response = await fetch(staffUrl + path, {
    method, cache: 'no-store',
    ...(data && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The staff service is unavailable.');
  return result;
}

login.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (staffUrl) {
    const button = login.querySelector('[type=submit]');
    button.disabled = true;
    loginError.textContent = '';
    try {
      const { staff } = await staffRequest('/session', 'POST', { username: username.value, password: password.value });
      if (staff.role === 'agent') location.hash = 'agents';
      login.reset();
      openWorkspace(staff);
    } catch (error) {
      loginError.textContent = error.message;
    } finally { button.disabled = false; }
    return;
  }
  const button = login.querySelector('[type=submit]');
  button.disabled = true;
  loginError.textContent = '';
  try {
    const staff = await localSignIn(username.value, password.value);
    try { sessionStorage.setItem(sessionKey, JSON.stringify(staff)); } catch { /* Current page still works. */ }
    login.reset();
    openWorkspace(staff);
  } catch (error) {
    loginError.textContent = error.message;
  } finally { button.disabled = false; }
});

logout.onclick = async () => {
  if (staffUrl) {
    logout.disabled = true;
    try {
      await staffRequest('/session', 'DELETE');
      location.reload();
    } catch {
      document.getElementById('connection').textContent = 'Could not log out. Try again.';
      logout.disabled = false;
    }
    return;
  }
  try { sessionStorage.removeItem(sessionKey); } catch { /* The current page still works. */ }
  location.reload();
};

const agentDialog = document.getElementById('agent-accounts');
const agentMessage = document.getElementById('agent-account-message');
const agentList = document.getElementById('agent-account-list');
const agentForm = document.getElementById('create-agent-form');
const agentRegion = document.getElementById('new-agent-region');
for (const name of Object.keys(window.servicomLocations)) agentRegion.add(new Option(name, name));

const supportState = document.getElementById('support-state');
const supportStatesKey = 'efeedback-support-states';
for (const name of Object.keys(window.servicomLocations)) supportState.add(new Option(name, name));

async function showSupportStates() {
  const states = isLocal ? JSON.parse(localStorage.getItem(supportStatesKey) || '[]') : (await staffRequest('/states')).states;
  document.getElementById('support-states').textContent = states.length ? states.join(', ') : 'No states added yet.';
}

document.getElementById('create-support-state').onsubmit = async (event) => {
  event.preventDefault();
  const name = supportState.value;
  try {
    if (isLocal) {
      const states = JSON.parse(localStorage.getItem(supportStatesKey) || '[]');
      localStorage.setItem(supportStatesKey, JSON.stringify([...new Set([...states, name])].sort()));
    } else await staffRequest('/states', 'POST', { name });
    await showSupportStates();
    agentMessage.textContent = name + ' added to the support directory.';
  } catch (error) { agentMessage.textContent = error.message; }
};

const activityTitle = document.getElementById('agent-activity-title');
const activityStatus = document.getElementById('agent-activity-status');
const activityList = document.getElementById('agent-activity-list');
const activityDate = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' });
let activityRequest = 0;
let selectedAgent = '';

async function showAgentActivity(name, username, region) {
  const request = ++activityRequest;
  selectedAgent = username;
  for (const button of agentList.querySelectorAll('[data-username]')) {
    if (button.dataset.username === username) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  activityTitle.textContent = name + ' · ' + (region || 'General support');
  activityList.replaceChildren();
  activityTitle.focus();
  if (isLocal) {
    activityStatus.textContent = 'Agent activity history is available on the shared server.';
    return;
  }
  activityStatus.textContent = 'Loading activity…';
  try {
    const { activity } = await staffRequest('/agents/activity?' + new URLSearchParams({ username }));
    if (request !== activityRequest) return;
    activityStatus.textContent = activity.length ? 'Latest activity · West Africa Time' : 'No activity recorded yet.';
    activityList.replaceChildren(...activity.map(({ action, reference, status, occurred_at }) => {
      const item = document.createElement('li');
      const time = document.createElement('time');
      time.dateTime = occurred_at;
      time.textContent = activityDate.format(new Date(occurred_at));
      const label = document.createElement('strong');
      label.textContent = action;
      item.append(label, time);
      if (reference || status) {
        const detail = document.createElement('small');
        detail.textContent = [reference, status].filter(Boolean).join(' · ');
        item.append(detail);
      }
      return item;
    }));
  } catch (error) {
    if (request === activityRequest) activityStatus.textContent = error.message;
  }
}

const directoryStatus = document.getElementById('agent-directory-status');
let directoryRequest = 0;

async function showAgents() {
  const request = ++directoryRequest;
  const agents = isLocal ? localAgents() : (await staffRequest('/agents')).agents;
  if (request !== directoryRequest) return;
  agentList.replaceChildren(...agents.map(({ name, username, region, signed_in, last_signed_in }) => {
    const item = document.createElement('li');
    const select = agentRegion.cloneNode(true);
    select.removeAttribute('id');
    select.setAttribute('aria-label', 'Assigned state for ' + username);
    select.value = region || '';
    select.onchange = async () => {
      select.disabled = true;
      try {
        if (isLocal) {
          const updated = localAgents().map((agent) => agent.username === username ? { ...agent, region: select.value } : agent);
          localStorage.setItem(localAgentsKey, JSON.stringify(updated));
        } else await staffRequest('/agents', 'PATCH', { username, region: select.value });
        await showAgents();
        directoryStatus.textContent = 'State assignment updated for ' + username + '.';
      } catch (error) {
        select.value = region || '';
        directoryStatus.textContent = error.message;
      } finally { select.disabled = false; }
    };
    const activityButton = document.createElement('button');
    activityButton.type = 'button';
    activityButton.className = 'agent-identity';
    activityButton.dataset.username = username;
    if (selectedAgent === username) activityButton.setAttribute('aria-current', 'true');
    const initials = document.createElement('span');
    initials.className = 'agent-initials';
    initials.setAttribute('aria-hidden', 'true');
    initials.textContent = name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('').toUpperCase();
    const identity = document.createElement('span');
    const displayName = document.createElement('strong');
    const handle = document.createElement('small');
    displayName.textContent = name;
    handle.textContent = '@' + username;
    identity.append(displayName, handle);
    activityButton.append(initials, identity);
    activityButton.setAttribute('aria-controls', 'agent-activity');
    activityButton.onclick = () => showAgentActivity(name, username, select.value);
    const state = document.createElement('span');
    state.className = 'agent-session-status';
    state.dataset.signedIn = String(Boolean(signed_in));
    state.textContent = isLocal ? 'Session status unavailable' : signed_in ? 'Signed in' : 'Signed out';
    const lastSignIn = document.createElement('small');
    if (last_signed_in) lastSignIn.textContent = 'Last sign-in ' + activityDate.format(new Date(last_signed_in));
    const session = document.createElement('div');
    session.className = 'agent-session';
    session.append(state);
    if (last_signed_in) session.append(lastSignIn);
    const assignment = document.createElement('label');
    assignment.className = 'agent-assignment';
    const assignmentLabel = document.createElement('span');
    assignmentLabel.textContent = 'Assigned state';
    assignment.append(assignmentLabel, select);
    item.className = 'agent-roster-row';
    item.append(activityButton, session, assignment);
    return item;
  }));
  if (!agents.length) {
    const item = document.createElement('li');
    item.className = 'agent-roster-empty';
    item.textContent = 'No agent accounts yet.';
    agentList.append(item);
  }
  directoryStatus.textContent = agents.length ? agents.length + (agents.length === 1 ? ' agent' : ' agents') : '';
}

async function refreshAgentDirectory() {
  directoryStatus.textContent = 'Loading agents…';
  try { await showAgents(); }
  catch (error) { directoryStatus.textContent = error.message; }
}
window.addEventListener('efeedback-agent-directory', refreshAgentDirectory);
document.getElementById('refresh-agents').onclick = refreshAgentDirectory;

document.getElementById('manage-agents').onclick = async () => {
  agentMessage.textContent = 'Loading accounts…';
  agentDialog.showModal();
  try { await showSupportStates(); agentMessage.textContent = ''; }
  catch (error) { agentMessage.textContent = error.message; }
};
document.getElementById('close-agent-accounts').onclick = () => agentDialog.close();
agentDialog.addEventListener('close', () => {
  agentForm.reset();
});
agentForm.onsubmit = async (event) => {
  event.preventDefault();
  const button = agentForm.querySelector('[type=submit]');
  button.disabled = true;
  agentMessage.textContent = '';
  try {
    const details = {
      name: document.getElementById('new-agent-name').value,
      region: agentRegion.value,
      username: document.getElementById('new-agent-username').value,
      password: document.getElementById('new-agent-password').value,
    };
    const account = isLocal ? await createLocalAgent(details) : await staffRequest('/agents', 'POST', details);
    agentForm.reset();
    agentMessage.textContent = 'Agent account created for ' + account.username + '.';
    try { await showAgents(); } catch { /* Reopen the dialog to refresh the list. */ }
  } catch (error) { agentMessage.textContent = error.message; }
  finally { button.disabled = false; }
};

if (staffUrl) {
  document.getElementById('staff-sample').hidden = true;
  document.getElementById('staff-login-hint').textContent = 'Sign in with your administrator or agent account.';
  staffRequest('/session').then(({ staff }) => {
    if (staff) openWorkspace(staff);
    else showSignin();
  }).catch(() => {
    showSignin();
    loginError.textContent = 'The staff sign-in service is unavailable.';
  });
} else {
  let staff = null;
  try {
    const saved = sessionStorage.getItem(sessionKey);
    staff = saved === '1' ? localAdmin : JSON.parse(saved);
  } catch { /* Ask for local sign-in. */ }
  document.getElementById('local-agent-note').hidden = !isLocal;
  logout.hidden = !isLocal;
  if (!isLocal || staff) openWorkspace(isLocal ? staff : null);
  else showSignin();
}
