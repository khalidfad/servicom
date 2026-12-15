'use strict';

const el = (id) => document.getElementById(id);
const screens = new Map([...document.querySelectorAll('[data-step]')].map((screen) => [Number(screen.dataset.step), screen]));
const progressMarkers = [...document.querySelectorAll('.steps i')];
const fields = el('submission').elements;
const locationData = window.servicomLocations;
for (const state of Object.keys(locationData)) el('complaint-state').add(new Option(state, state));
const stepNames = ['Report type', 'State or territory', 'Local government', 'Report details'];
const categoryGroups = {
  Enquiry: [
    ['location', 'Registration and voter cards', 'Registration, collection or transfers'],
    ['file', 'Polling-unit information', 'Find out where to vote'],
    ['info', 'Voting process', 'Ask about procedures or accessibility'],
    ['more', 'Other', 'Ask another electoral service question'],
  ],

};
const portalActions = [
  ['alert', 'Submit a complaint', 'Report a problem with electoral services.', 'Complaint'],
  ['chat', 'Make an enquiry', 'Ask a question and receive guidance.', 'Enquiry'],
  ['search', 'Track complaints', 'Check a submission’s progress and read replies.', ''],
  ['star', 'Give feedback', 'Tell Servicom about your experience.', 'Feedback'],
];
let step = -1;
let homeView = 'overview';
let showingReceipt = false;
let signingUp = false;
let profile = sessionStorageValue();

function sessionStorageValue() {
  try { return sessionStorage.getItem('servicom-profile-session') || ''; }
  catch { return ''; }
}

function choiceCard(title, description, icon, onClick, selected = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'choice-card';
  button.setAttribute('aria-pressed', String(selected));
  if (icon) {
    const symbol = document.createElement('span');
    symbol.className = 'choice-icon';
    symbol.append(window.eFeedbackIcon(icon));
    symbol.setAttribute('aria-hidden', 'true');
    button.append(symbol);
  }
  const label = document.createElement('strong');
  label.textContent = title;
  button.append(label);
  if (description) {
    const hint = document.createElement('small');
    hint.textContent = description;
    button.append(hint);
  }
  button.addEventListener('click', onClick);
  return button;
}

function choices(container, options, query, current, select) {
  const normalized = query.trim().toLowerCase();
  const matches = options.filter((option) => option.toLowerCase().includes(normalized));
  el(container).replaceChildren(...matches.map((option) => choiceCard(option, '', '', () => select(option), option === current)));
  if (!matches.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No matches. Try a different spelling.';
    el(container).append(empty);
  }
}

function states() {
  choices('state-choices', Object.keys(locationData), el('state-search').value, fields.region.value, (region) => {
    if (fields.region.value !== region) fields.local_area.value = '';
    fields.region.value = region;
    el('area-search').value = '';
    showStep(2);
  });
}

function selectArea(area) {
  fields.local_area.value = area;
  showStep(3);
}

function areas() {
  const region = fields.region.value;
  el('area-title').textContent = region === 'Federal Capital Territory' ? 'Choose an area council' : 'Choose a local government area';
  el('area-context').textContent = 'Reporting from ' + region + '.';
  choices('area-choices', locationData[region] || [], el('area-search').value, fields.local_area.value, selectArea);
}

function renderHome() {
  const overview = homeView === 'overview';
  el('portal-overview').hidden = !overview;
  el('portal-services').hidden = overview;
  el('nav-overview').toggleAttribute('aria-current', overview);
  el('nav-services').toggleAttribute('aria-current', !overview);
  (overview ? el('nav-overview') : el('nav-services')).setAttribute('aria-current', 'page');

}

function showStep(next, focus = true) {
  step = next;
  showingReceipt = false;
  el('receipt').hidden = true;
  screens.forEach((screen, index) => { screen.hidden = index !== step; });
  progressMarkers.forEach((marker, index) => { marker.classList.toggle('active', index <= step); });
  el('progress').hidden = step < 0 || step >= 4;
  el('step-label').textContent = stepNames[step] ? 'Step ' + (step + 1) + ' of 4 · ' + stepNames[step] : '';
  el('step-back').hidden = step < 0;
  if (step < 0) renderHome();
  if (step === 0) {
    el('report-choices').replaceChildren(...categoryGroups[fields.request_type.value].map(([icon, title, hint]) =>
      choiceCard(title, hint, icon, () => { fields.category.value = title; showStep(1); }, title === fields.category.value)));
  }
  if (step === 1) {
    el('skip-state').hidden = fields.request_type.value !== 'Enquiry';
    states();
  }
  if (step === 2) areas();
  if (step === 3) {
    el('submission-heading').textContent = { Complaint: 'Tell us what happened', Enquiry: 'What would you like to know?', Feedback: 'Share your experience' }[fields.request_type.value];
    el('location-summary').textContent = [fields.request_type.value, fields.category.value, fields.region.value, fields.local_area.value].filter(Boolean).join(' · ');
  }
  if (focus) {
    const activeScreen = step < 0 ? el(homeView === 'overview' ? 'portal-overview' : 'portal-services') : screens.get(step);
    activeScreen.querySelector('h1, h2').focus({ preventScroll: true });
    if (step < 0) window.scrollTo({ top: 0 });
    else (step >= 4 ? activeScreen : el('progress')).scrollIntoView({ block: 'start' });
  }
}

el('state-search').addEventListener('input', states);
el('area-search').addEventListener('input', areas);
el('skip-area').onclick = () => selectArea('');
el('skip-state').onclick = () => {
  fields.region.value = '';
  selectArea('');
};
el('step-back').onclick = () => showStep(step >= 4 ? -1 : step === 3 && !fields.region.value ? 1 : step - 1);
window.addEventListener('servicom-report-saved', () => {
  showingReceipt = true;
  screens.get(step).hidden = true;
  el('progress').hidden = true;
  el('step-back').hidden = true;
});
el('again').onclick = () => {
  fields.category.value = '';
  fields.region.value = '';
  fields.local_area.value = '';
  el('state-search').value = '';
  el('area-search').value = '';
  showStep(-1);
};

function accountButton(id, icon, label) {
  const button = el(id);
  button.querySelector('use').setAttribute('href', 'icons.svg#' + icon);
  button.querySelector('span').textContent = label;
}

function showAccount(signUp) {
  signingUp = signUp;
  el('mobile-content').classList.add('voter-signin');
  el('voter-signin-brand').hidden = false;
  el('voter-sample').hidden = signUp;
  el('progress').hidden = true;
  el('report-flow').hidden = true;
  el('account-screen').hidden = false;
  el('voter-dock').hidden = true;
  document.body.classList.remove('has-voter-dock');
  el('account-title').textContent = signUp ? 'Create your profile' : 'Log in';
  el('account-description').textContent = signUp
    ? 'This optional profile stays in this browser. Choose a username and a password of at least 8 characters.'
    : 'Use the profile you created in this browser. You can also submit a report as a guest.';
  el('profile-password').autocomplete = signUp ? 'new-password' : 'current-password';
  accountButton('account-submit', signUp ? 'plus' : 'login', signUp ? 'Create profile' : 'Log in');
  accountButton('account-toggle', signUp ? 'login' : 'plus', signUp ? 'Already have a profile? Log in' : 'Create a profile');
  el('account-error').textContent = '';
  el('profile-password').value = '';
  window.eFeedbackHidePassword('profile-password');
  el('account-title').focus();
}

function closeAccount() {
  el('account-form').reset();
  el('mobile-content').classList.remove('voter-signin');
  el('voter-signin-brand').hidden = true;
  try { sessionStorage.setItem('servicom-voter-visited', '1'); } catch { /* The current tab still works. */ }
  el('account-screen').hidden = true;
  el('voter-dock').hidden = false;
  document.body.classList.add('has-voter-dock');
  el('report-flow').hidden = false;
  el('progress').hidden = showingReceipt || step < 0 || step >= 4;
  accountButton('account', profile ? 'logout' : 'login', profile ? 'Log out' : 'Log in');
  if (showingReceipt) el('receipt').focus();
  else if (step < 0) {
    const panel = el(homeView === 'overview' ? 'portal-overview' : 'portal-services');
    panel.querySelector('h1, h2').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  } else screens.get(step).querySelector('h2').focus();
}

function toHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function passphraseVerifier(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, key, 256);
  return toHex(new Uint8Array(bits));
}

accountButton('account', profile ? 'logout' : 'login', profile ? 'Log out' : 'Log in');
el('account').onclick = () => {
  if (!profile) {
    showAccount(false);
    return;
  }
  profile = '';
  try { sessionStorage.removeItem('servicom-profile-session'); } catch { /* Session storage is optional. */ }
  accountButton('account', 'login', 'Log in');
};
el('account-toggle').onclick = () => showAccount(!signingUp);
el('account-back').onclick = closeAccount;
el('account-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const action = signingUp;
  const name = el('profile-name').value.trim();
  const passphrase = el('profile-password').value;
  const error = el('account-error');
  error.textContent = '';
  if (!name) { error.textContent = 'Enter a username.'; return; }
  if (name.toLowerCase() === 'voter') {
    if (action) { error.textContent = 'Choose a different profile name.'; return; }
    if (passphrase !== 'Voter2026!') { error.textContent = 'The username or password is incorrect.'; return; }
    profile = 'voter';
    try { sessionStorage.setItem('servicom-profile-session', profile); } catch { /* The current tab still works. */ }
    closeAccount();
    return;
  }
  if (!crypto.subtle) { error.textContent = 'Open Servicom on HTTPS or localhost to use profiles.'; return; }
  const key = 'servicom-profile-' + name.toLowerCase();
  const controls = ['account-submit', 'account-toggle', 'account-back', 'account', 'fill-voter-login'];
  controls.forEach((id) => { el(id).disabled = true; });
  try {
    const saved = localStorage.getItem(key);
    if (action) {
      if (saved) { error.textContent = 'That profile already exists in this browser.'; return; }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const verifier = await passphraseVerifier(passphrase, salt);
      if (localStorage.getItem(key)) { error.textContent = 'That profile already exists in this browser.'; return; }
      localStorage.setItem(key, JSON.stringify({ name, salt: [...salt], verifier }));
      profile = name;
    } else {
      const record = saved ? JSON.parse(saved) : null;
      if (!record || await passphraseVerifier(passphrase, new Uint8Array(record.salt)) !== record.verifier) {
        error.textContent = 'The username or password is incorrect.';
        return;
      }
      profile = record.name;
    }
    try { sessionStorage.setItem('servicom-profile-session', profile); } catch { /* Current tab still works. */ }
    closeAccount();
  } catch {
    error.textContent = 'This browser could not open your local profile.';
  } finally {
    controls.forEach((id) => { el(id).disabled = false; });
  }
});

el('fill-voter-login').onclick = () => {
  el('profile-name').value = 'voter';
  el('profile-password').value = 'Voter2026!';
  el('account-submit').focus();
};
el('portal-actions').replaceChildren(...portalActions.map(([icon, title, hint, kind]) =>
  choiceCard(title, hint, icon, () => {
    if (!kind) {
      el('open-tracking').click();
      return;
    }
    if (kind === 'Feedback' || kind === 'Complaint') {
      showStep(kind === 'Feedback' ? 4 : 5);
      return;
    }
    if (fields.request_type.value !== kind) fields.category.value = '';
    fields.request_type.value = kind;
    showStep(0);
  })));
el('home-complaint').onclick = () => showStep(5);
el('home-feedback').onclick = () => showStep(4);
function selectHome(view) {
  homeView = view;
  showStep(-1);
}
el('nav-overview').onclick = () => selectHome('overview');
el('nav-services').onclick = () => selectHome('services');
el('nav-support').onclick = () => el('open-chat').click();
showStep(-1, false);
{
  el('voter-dock').hidden = false;
  document.body.classList.add('has-voter-dock');
}
const welcome = el('voter-welcome');
const photoButtons = [...welcome.querySelectorAll('button[data-photo]')];
let photoIndex = 0;
const autoplayButton = el('welcome-autoplay');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let autoplay = !reducedMotion.matches;
let photoTimer;

function scheduleWelcomePhoto() {
  window.clearTimeout(photoTimer);
  if (!welcome.open || !autoplay || document.hidden) return;
  photoTimer = window.setTimeout(() => {
    showWelcomePhoto(photoIndex + 1, false);
    scheduleWelcomePhoto();
  }, 5000);
}

function setWelcomeAutoplay(enabled) {
  autoplay = enabled;
  autoplayButton.setAttribute('aria-label', enabled ? 'Pause slideshow' : 'Play slideshow');
  autoplayButton.querySelector('path').setAttribute('d', enabled
    ? 'M7 5h3v14H7zm7 0h3v14h-3z'
    : 'M8 5v14l11-7z');
  scheduleWelcomePhoto();
}

function openWelcome() {
  welcome.showModal();
  setWelcomeAutoplay(autoplay);
}

autoplayButton.onclick = () => setWelcomeAutoplay(!autoplay);
document.addEventListener('visibilitychange', scheduleWelcomePhoto);
reducedMotion.addEventListener('change', (event) => {
  if (event.matches) setWelcomeAutoplay(false);
});

function showWelcomePhoto(index, announce = true) {
  photoIndex = (index + photoButtons.length) % photoButtons.length;
  const selected = photoButtons[photoIndex];
  welcome.dataset.photo = selected.dataset.photo;
  photoButtons.forEach((button) => button.setAttribute('aria-pressed', String(button === selected)));
  if (announce) el('welcome-photo-status').textContent = selected.getAttribute('aria-label') + ', photo ' +
    (photoIndex + 1) + ' of ' + photoButtons.length;
}

function selectWelcomePhoto(index) {
  setWelcomeAutoplay(false);
  showWelcomePhoto(index);
}

photoButtons.forEach((button, index) => button.addEventListener('click', () => selectWelcomePhoto(index)));
el('welcome-previous').addEventListener('click', () => selectWelcomePhoto(photoIndex - 1));
el('welcome-next').addEventListener('click', () => selectWelcomePhoto(photoIndex + 1));
el('welcome-photos').addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  selectWelcomePhoto(photoIndex + (event.key === 'ArrowLeft' ? -1 : 1));
});
el('open-welcome').addEventListener('click', openWelcome);
let welcomeSeen = false;
try { welcomeSeen = sessionStorage.getItem('servicom-welcome-seen') === '1'; }
catch { /* The welcome screen remains available without storage. */ }
welcome.addEventListener('close', () => {
  window.clearTimeout(photoTimer);
  try { sessionStorage.setItem('servicom-welcome-seen', '1'); }
  catch { /* Returning to the portal still works. */ }
  if (!welcomeSeen) el('mobile-content').focus();
  welcomeSeen = true;
});
if (!welcomeSeen && !location.hash.startsWith('#chat=')) openWelcome();
