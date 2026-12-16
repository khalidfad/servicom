'use strict';

const byId = (id) => document.getElementById(id);
const pageSize = 6;
const { entriesUrl, localStorageKey, localStatusKey } = window.servicomConfig;
const state = { entries: [], mode: '', page: 0, selected: null, loaded: false };
const typeViews = { complaints: 'Complaint', enquiries: 'Enquiry', feedback: 'Feedback' };
const stateFilter = document.getElementById('state-filter');
for (const name of Object.keys(window.servicomLocations)) stateFilter.add(new Option(name, name));
const queueDateFormat = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' });
const dateFormat = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' });
const numberFormat = new Intl.NumberFormat('en-NG');
const metrics = [
  ['Total entries', 'inbox', '', 'All mobile submissions'],
  ['New', 'alert', 'New', 'Awaiting review'],
  ['In progress', 'clock', 'In progress', 'Under review'],
  ['Resolved', 'check', 'Resolved', 'Closed entries'],
];
const sampleCases = [
  ['An accreditation queue formed before opening', 'Queues and delays', 'New', 0, 'The queue moved once a second desk opened.', 2],
  ['Clear instructions at the entrance', 'Voter information', 'Resolved', 0, 'Staff explained where to join the queue.', 5],
  ['Step at the polling station entrance', 'Accessibility', 'In progress', 1, 'The entrance had a step and no visible ramp.', 2],
  ['Accreditation device paused', 'Accreditation and equipment', 'New', 1, 'The device took several minutes to restart.', 3],
  ['Staff helped voters find the right line', 'Compliment', 'Resolved', 2, 'Staff directed people to the correct queue.', 5],
  ['Add signs for the priority queue', 'Suggestion', 'New', 3, 'A sign could make the shorter queue easier to find.', 4],
  ['Request for a quieter waiting area', 'Accessibility', 'In progress', 5, 'A quieter waiting area would help some voters.', 3],
  ['More signs at the road junction', 'Voter information', 'Resolved', 6, 'A sign could help people locate the polling place.', 4],
];

function element(tag, content, className) {
  const item = document.createElement(tag);
  if (content != null) item.textContent = content;
  if (className) item.className = className;
  return item;
}

function localEntries() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(localStatusKey) || '{}') || {}; } catch { /* Storage is optional. */ }
  let submissions = [];
  try {
    const stored = JSON.parse(localStorage.getItem(localStorageKey) || '[]');
    if (Array.isArray(stored)) submissions = stored;
  } catch { /* Storage is optional. */ }
  const samples = sampleCases.map(([title, category, status, daysAgo, description, rating], index) => {
    const id = 'SVC-' + String(index + 1).padStart(3, '0');
    const date = new Date(Date.now() - daysAgo * 86400000);
    return { id, title, category, description, status, submitted_at: date.toISOString(), reporter: '', region: 'Sample region', local_area: 'Sample district', polling_unit: 'Sample unit ' + (index + 1), rating };
  });
  return [...submissions, ...samples].map((entry) => ({
    ...entry,
    ...window.servicomConfig.readUpdate(saved[entry.id]),
    ...(window.eFeedbackChat.summary(entry.id) || {}),
  }));
}

async function api(options) {
  const response = await fetch(entriesUrl, { cache: 'no-store', ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'The entry service is unavailable.');
  return body;
}

const staffChatCounts = new Map();
let staffChatsLoaded = false;
let waitingToastId;

function checkStaffChatAlerts(entries) {
  if (waitingToastId && !entries.some((entry) =>
    entry.id === waitingToastId && entry.status !== 'Resolved' && entry.chat_agent_count === 0
  )) {
    window.eFeedbackChatAlerts.dismiss('staff-' + waitingToastId);
    waitingToastId = undefined;
  }
  const waiting = staffChatsLoaded ? null : entries.filter((entry) =>
    entry.chat_priority && entry.status !== 'Resolved' && entry.chat_agent_count === 0
  ).sort((a, b) => queueRank(b) - queueRank(a) || Date.parse(b.chat_requested_at || b.submitted_at) - Date.parse(a.chat_requested_at || a.submitted_at))[0];
  if (waiting) waitingToastId = waiting.id;
  for (const entry of entries) {
    if (!entry.chat_priority || entry.status === 'Resolved') continue;
    const count = entry.chat_voter_count || 0;
    const previous = staffChatCounts.get(entry.id);
    staffChatCounts.set(entry.id, count);
    if (!staffChatsLoaded ? entry !== waiting : previous !== undefined && previous >= count) continue;
    const detail = byId('detail');
    window.eFeedbackChatAlerts.show({
      key: 'staff-' + entry.id,
      title: !staffChatsLoaded ? 'A voter is waiting for live chat' : previous === undefined ? 'New live chat request' : 'New message from a voter',
      persistent: !staffChatsLoaded,
      detail: (entry.chat_region || entry.region || 'General support') + ' · Open conversation',
      dialog: document.querySelector('dialog[open]'),
      onOpen() {
        if (detail.open && state.selected?.id === entry.id) {
          byId('agent-message').focus();
          return;
        }
        document.querySelector('dialog[open]')?.close();
        openEntry(entry);
      },
    });
  }
  staffChatsLoaded = true;
}

async function load(announce = false) {
  if (byId('refresh').disabled) return;
  byId('refresh').disabled = true;
  try {
    const body = entriesUrl ? await api() : { entries: localEntries() };
    if (!Array.isArray(body.entries)) throw new Error('The entry service returned an invalid response.');
    state.mode = entriesUrl ? 'live' : 'local';
    const agentView = state.mode === 'local' && byId('admin-workspace').dataset.staffRole === 'agent';
    state.entries = agentView ? body.entries.filter((entry) => entry.chat_priority && ((entry.chat_region ?? entry.region ?? '') === byId('admin-workspace').dataset.staffRegion)) : body.entries;
    checkStaffChatAlerts(state.entries);
    state.loaded = true;
    byId('connection').dataset.mode = state.mode;
    byId('connection').textContent = state.mode === 'local' ? 'Local storage' : 'Live feed';
    byId('notice').hidden = state.mode !== 'local';
    byId('notice').textContent = 'Includes sample entries. Feedback entered here stays in this browser until a shared backend is configured.';
    if (announce) notify('Entries refreshed.');
  } catch (error) {
    byId('connection').dataset.mode = 'offline';
    byId('connection').textContent = 'Feed unavailable';
    byId('notice').hidden = false;
    byId('notice').textContent = error.message;
  } finally {
    byId('refresh').disabled = false;
    render();
  }
}

function categoryCounts() {
  const counts = new Map();
  for (const entry of state.entries) counts.set(entry.category, (counts.get(entry.category) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function statusTone(status) {
  return { New: 'status-new', 'In progress': 'status-progress', Resolved: 'status-resolved' }[status] || '';
}

function statusBadge(status) {
  return element('span', status, 'tag ' + statusTone(status));
}

function filteredEntries() {
  const query = byId('search').value.trim().toLowerCase();
  const referenceQuery = window.eFeedbackReferences.normalize(query).toLowerCase();
  return state.entries.filter((entry) =>
    (location.hash !== '#agents' || queueRank(entry) > 0) &&
    (!stateFilter.value || (location.hash === '#agents' ? (entry.chat_region ?? entry.region) : entry.region) === stateFilter.value) &&
    (!typeViews[location.hash.slice(1)] || (entry.request_type || 'Feedback') === typeViews[location.hash.slice(1)]) &&
    (!byId('request-type').value || (entry.request_type || 'Feedback') === byId('request-type').value) &&
    (!byId('status').value || entry.status === byId('status').value) &&
    (!byId('category').value || entry.category === byId('category').value) &&
    (entry.id.toLowerCase().includes(referenceQuery) ||
      [entry.title, entry.description, entry.reporter, entry.department, entry.region, entry.local_area, entry.polling_unit, entry.category, entry.request_type]
        .some((item) => String(item || '').toLowerCase().includes(query)))
  );
}

function showEntries(status = '', category = '') {
  byId('request-type').value = '';
  byId('status').value = status;
  byId('category').value = category;
  byId('search').value = '';
  state.page = 0;
  location.hash = 'entries';
  renderTable();
}

function render() {
  const byState = new Map();
  for (const entry of state.entries) {
    if (!entry.region) continue;
    const totals = byState.get(entry.region) || { open: 0, resolved: 0 };
    totals[entry.status === 'Resolved' ? 'resolved' : 'open']++;
    byState.set(entry.region, totals);
  }
  byId('state-summary').replaceChildren(...[...byState].sort((a, b) => b[1].open - a[1].open || a[0].localeCompare(b[0])).map(([region, { open, resolved }]) => {
    const button = element('button', region + ' · ' + open + ' open · ' + resolved + ' resolved', 'button');
    button.onclick = () => { stateFilter.value = region; showEntries(); };
    return button;
  }));
  if (!byState.size) byId('state-summary').append(element('p', 'No cases with a state recorded.', 'muted'));
  const counts = categoryCounts();
  const chosenCategory = byId('category').value;
  byId('nav-count').textContent = state.loaded ? numberFormat.format(state.entries.length) : '';
  byId('agent-count').textContent = state.loaded ? numberFormat.format(state.entries.filter((entry) => queueRank(entry) > 0).length) : '';
  byId('metrics').replaceChildren(...metrics.map(([label, icon, status, note]) => {
    const button = element('button', null, 'metric ' + statusTone(status));
    const head = element('span', label, 'metric-head');
    const glyph = element('i');
    glyph.append(window.eFeedbackIcon(icon));
    glyph.setAttribute('aria-hidden', 'true');
    head.append(glyph);
    const count = status ? state.entries.filter((entry) => entry.status === status).length : state.entries.length;
    button.append(head, element('strong', state.loaded ? numberFormat.format(count) : '—'), element('small', note));
    button.addEventListener('click', () => showEntries(status));
    return button;
  }));
  byId('category').replaceChildren(new Option('All categories', ''), ...counts.map(([category]) => new Option(category)));
  if (counts.some(([category]) => category === chosenCategory)) byId('category').value = chosenCategory;
  const colors = ['#27644f', '#497da5', '#54967b', '#b98042', '#7682a4'];
  byId('categories').replaceChildren(...counts.slice(0, 5).map(([category, count], index) => {
    const block = element('div', null, 'category-line');
    const button = element('button');
    button.append(element('span', category), element('span', numberFormat.format(count)));
    button.addEventListener('click', () => showEntries('', category));
    const track = element('div', null, 'bar');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('i');
    fill.style.width = (100 * count / state.entries.length) + '%';
    fill.style.setProperty('--bar', colors[index]);
    track.append(fill);
    block.append(button, track);
    return block;
  }));
  if (!counts.length) byId('categories').append(element('p', 'No categories to display.', 'muted'));
  const scores = state.entries.map(({ rating }) => Number(rating)).filter((score) => Number.isInteger(score) && score >= 1 && score <= 5);
  const average = scores.reduce((total, score) => total + score, 0) / scores.length;
  byId('rating-summary').replaceChildren(
    element('strong', scores.length ? average.toFixed(1) + ' / 5' : '—'),
    element('span', scores.length ? 'Average experience rating · ' + scores.length + ' rated' : 'No experience ratings yet')
  );
  renderTable();
  drawChart();
}

function queueRank(entry) {
  return entry.status === 'Resolved' ? 0 : entry.chat_priority === 'urgent' ? 2 : entry.chat_priority ? 1 : 0;
}

function queueTimestamp(entry) {
  for (const time of [entry.chat_requested_at, entry.submitted_at]) {
    const value = Date.parse(time);
    if (Number.isFinite(value)) return value;
  }
  return null;
}

function renderTable() {
  const agentQueue = location.hash === '#agents';
  const entries = filteredEntries().sort(agentQueue
    ? (a, b) => (queueTimestamp(b) ?? -Infinity) - (queueTimestamp(a) ?? -Infinity)
    : (a, b) => queueRank(b) - queueRank(a));
  const lastPage = Math.max(0, Math.ceil(entries.length / pageSize) - 1);
  state.page = Math.min(state.page, lastPage);
  const start = state.page * pageSize;
  const visible = entries.slice(start, start + pageSize);
  byId('rows').replaceChildren(...visible.map((entry) => {
    const label = element('button', entry.title, 'entry-link');
    label.addEventListener('click', () => openEntry(entry));
    const row = element('tr');
    const subject = element('td');
    subject.append(label, element('strong', entry.id, 'admin-reference'), element('small', (entry.request_type || 'Feedback') + ' · ' + (entry.reporter || 'Anonymous')));
    if (entry.chat_priority) {
      const urgent = entry.chat_priority === 'urgent';
      subject.append(element('span', urgent ? 'Urgent' : 'Standard', 'queue-priority' + (urgent ? ' is-urgent' : '')));
    }
    const details = element('button', null, 'button with-icon');
    details.append(window.eFeedbackIcon('search'), element('span', 'View'));
    details.setAttribute('aria-label', 'View ' + entry.id);
    details.addEventListener('click', () => openEntry(entry));
    const action = element('td');
    action.append(details);
    const status = element('td');
    status.append(statusBadge(entry.status));
    const dateCell = element('td');
    const timestamp = agentQueue ? queueTimestamp(entry) : Date.parse(entry.submitted_at);
    if (Number.isFinite(timestamp)) {
      const date = new Date(timestamp);
      const time = element('time', agentQueue ? queueDateFormat.format(date) : dateFormat.format(date));
      time.dateTime = date.toISOString();
      dateCell.append(time);
      if (agentQueue && !Number.isFinite(Date.parse(entry.chat_requested_at))) dateCell.append(element('small', 'Report submitted'));
    } else {
      dateCell.textContent = '—';
    }
    row.append(subject, element('td', entry.category), dateCell, status, action);
    return row;
  }));
  if (!visible.length) {
    const row = element('tr');
    const message = element('td', !state.loaded ? 'No entries loaded.' : location.hash === '#agents' && !state.entries.some((entry) => queueRank(entry) > 0)
      ? 'There are no open agent requests.'
      : state.entries.length ? 'No entries match your filters.' : 'Election feedback will appear here.', 'empty');
    message.colSpan = 5;
    row.append(message);
    byId('rows').append(row);
  }
  byId('results').textContent = entries.length ? (start + 1) + '–' + (start + visible.length) + ' of ' + numberFormat.format(entries.length) + ' entries' : '0 entries';
  byId('previous').disabled = state.page === 0;
  byId('next').disabled = state.page === lastPage;
  byId('export').disabled = !entries.length;
}

const chartSeries = [
  { type: 'Complaint', label: 'Complaints', color: '#bc5a3d' },
  { type: 'Enquiry', label: 'Enquiries', color: '#3766a5' },
  { type: 'Feedback', label: 'Feedback', color: '#257653' },
];
const chartDateOptions = { timeZone: 'Africa/Lagos' };
const chartDayKey = new Intl.DateTimeFormat('en-CA', { ...chartDateOptions, dateStyle: 'short' });
const chartDayLabel = new Intl.DateTimeFormat('en-NG', { ...chartDateOptions, month: 'short', day: 'numeric' });
const sum = (numbers) => numbers.reduce((total, count) => total + count, 0);

function drawChart() {
  const chart = byId('chart');
  const width = chart.clientWidth;
  const height = chart.clientHeight;
  if (!width || !height) return;
  const span = Number(byId('period').value);
  const dates = new Map();
  const now = Date.now();
  for (let offset = span - 1; offset >= 0; offset--) {
    const date = new Date(now - offset * 86400000);
    dates.set(chartDayKey.format(date), { label: chartDayLabel.format(date), counts: [0, 0, 0] });
  }
  for (const entry of state.entries) {
    const timestamp = new Date(entry.submitted_at);
    if (!Number.isFinite(timestamp.getTime())) continue;
    const day = dates.get(chartDayKey.format(timestamp));
    if (!day) continue;
    const series = chartSeries.findIndex(({ type }) => type === entry.request_type);
    day.counts[series < 0 ? chartSeries.length - 1 : series]++;
  }
  const days = [...dates.values()];
  const legend = chartSeries.map(({ color, label }, index) => {
    const total = sum(days.map(({ counts }) => counts[index]));
    const item = element('span');
    const marker = element('i');
    marker.style.backgroundColor = color;
    marker.setAttribute('aria-hidden', 'true');
    item.append(marker, label, element('strong', numberFormat.format(total)));
    return item;
  });
  byId('chart-legend').replaceChildren(...legend);
  byId('chart-days').replaceChildren(...[...days].reverse().map(({ label, counts }) => {
    const row = element('tr');
    const date = element('th', label);
    date.scope = 'row';
    row.append(date, ...[...counts, sum(counts)].map((count) => element('td', numberFormat.format(count))));
    return row;
  }));
  const total = sum(days.map(({ counts }) => sum(counts)));
  chart.setAttribute('aria-label', total
    ? numberFormat.format(total) + ' submissions in the last ' + span + ' days. Expand View daily totals for the breakdown.'
    : 'No submissions in the last ' + span + ' days.');

  const dpr = window.devicePixelRatio || 1;
  chart.width = Math.round(width * dpr);
  chart.height = Math.round(height * dpr);
  const ctx = chart.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.font = '12px Manrope, system-ui, sans-serif';
  const max = Math.max(4, Math.ceil(Math.max(...days.map(({ counts }) => sum(counts))) / 4) * 4);
  const left = Math.max(28, ctx.measureText(numberFormat.format(max)).width + 12);
  const floor = height - 29;
  const top = 14;
  const plotWidth = width - left - 10;
  if (plotWidth <= 0) return;
  const step = plotWidth / span;
  const barWidth = Math.min(34, step * .68);
  const labelInterval = Math.ceil(56 / step);
  for (let tick = 0; tick <= 4; tick++) {
    const y = floor - (floor - top) * tick / 4;
    ctx.strokeStyle = '#dfe9e3';
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(width - 10, y);
    ctx.stroke();
    ctx.fillStyle = '#50645b';
    ctx.fillText(numberFormat.format(max * tick / 4), 0, y + 4);
  }
  days.forEach(({ label, counts }, index) => {
    const center = left + step * (index + .5);
    let stackTop = floor;
    counts.forEach((count, series) => {
      if (!count) return;
      const barHeight = (floor - top) * count / max;
      stackTop -= barHeight;
      ctx.fillStyle = chartSeries[series].color;
      ctx.fillRect(center - barWidth / 2, stackTop, barWidth, barHeight);
    });
    if (index % labelInterval === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#50645b';
      ctx.fillText(label, Math.min(width - 24, Math.max(24, center)), floor + 20);
    }
  });
  if (!total) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#50645b';
    ctx.fillText(state.loaded ? 'No submissions in this period' : 'Loading submissions…', left + plotWidth / 2, (floor + top) / 2);
  }
}

function openEntry(entry) {
  state.selected = entry;
  byId('detail-id').textContent = entry.id;
  byId('detail-status').replaceChildren(statusBadge(entry.status));
  byId('detail-title').textContent = entry.title;
  byId('detail-meta').textContent = entry.category + ' · ' + dateFormat.format(new Date(entry.submitted_at));
  byId('detail-fields').replaceChildren(...[
    ['Request type', entry.request_type || 'Feedback'],
    ['Submitted by', entry.reporter || 'Anonymous'],
    ...(entry.phone ? [['Phone number', entry.phone]] : []),
    ...(entry.email ? [['Email', entry.email]] : []),
    ...(entry.vin ? [['Voter Identification Number', entry.vin]] : []),
    ['State or region', entry.region || '—'],
    ...(entry.chat_region ? [['Assigned chat state', entry.chat_region]] : []),
    ['Local area', entry.local_area || '—'],
    ['Polling unit', entry.polling_unit || '—'],
    ['Experience rating', entry.rating ? entry.rating + ' / 5' : '—'],
    ...(entry.department ? [['Department', entry.department]] : []),
    ...(entry.description ? [['Description', entry.description]] : []),
  ].flatMap(([label, value]) => [element('dt', label), element('dd', value)]));
  byId('new-status').value = entry.status;
  byId('public-reply').value = entry.reply || '';
  byId('save-error').textContent = '';
  byId('detail').showModal();
  byId('agent-chat').hidden = true;
  byId('agent-chat-form').reset();
  refreshAgentChat();
}

let toastTimer;
function notify(message) {
  clearTimeout(toastTimer);
  byId('toast').textContent = message;
  toastTimer = setTimeout(() => { byId('toast').textContent = ''; }, 3500);
}

function exportCsv() {
  const columns = ['id', 'title', 'request_type', 'category', 'reporter', 'department', 'region', 'local_area', 'polling_unit', 'rating', 'description', 'submitted_at', 'status'];
  const cell = (value) => {
    const raw = String(value ?? '');
    const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const csv = [columns.join(','), ...filteredEntries().map((entry) => columns.map((column) => cell(column === 'request_type' ? entry.request_type || 'Feedback' : entry[column])).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = element('a');
  link.href = url;
  link.download = 'servicom-entries.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setMenu(open) {
  byId('sidebar').classList.toggle('open', open);
  byId('menu').setAttribute('aria-expanded', String(open));
}

function route() {
  if (byId('admin-workspace').dataset.staffRole === 'agent' && location.hash !== '#agents') {
    history.replaceState(null, '', '#agents');
  }
  const requested = location.hash.slice(1);
  const view = ['agents', 'agent-directory', 'entries', ...Object.keys(typeViews)].includes(requested) ? requested : 'overview';
  const copy = {
    overview: ['Overview', 'Monitor polling-place feedback and follow up on issues.', 'Recent feedback', 'Latest submissions from the voter portal.'],
    entries: ['Inbox', 'Search, review and manage election feedback.', 'All entries', 'Complaints, enquiries and feedback from the voter portal.'],
    complaints: ['Complaints', 'Review issues reported by voters.', 'Complaint register', 'Search by reference, subject or state.'],
    enquiries: ['Enquiries', 'Review voter questions and replies.', 'Enquiry register', 'Search by reference, subject or state.'],
    feedback: ['Feedback', 'Review suggestions, compliments and ratings.', 'Feedback register', 'Search by reference, subject or state.'],
    'agent-directory': ['Agents', 'Manage agent accounts, state assignments and activity.', '', ''],
    agents: ['Agent queue', 'Review requests for human support and reply to voters.', 'Open conversations', 'Newest requests first. Open a report to reply.'],
  };
  const [title, subtitle, inbox, description] = copy[view];
  byId('request-type').hidden = Boolean(typeViews[view]);
  if (typeViews[view]) byId('request-type').value = '';
  byId('title').textContent = title;
  byId('crumb').textContent = title;
  byId('subtitle').textContent = subtitle;
  const directory = view === 'agent-directory';
  byId('overview').hidden = view !== 'overview';
  byId('agent-directory').hidden = !directory;
  byId('inbox').hidden = directory;
  byId('export').hidden = directory || byId('admin-workspace').dataset.staffRole === 'agent';
  byId('inbox-title').textContent = inbox;
  byId('inbox-description').textContent = description;
  byId('queue-date-heading').textContent = view === 'agents' ? 'Requested (WAT)' : 'Submitted';
  document.querySelectorAll('[data-view]').forEach((link) => {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  state.page = 0;
  setMenu(false);
  if (directory) window.dispatchEvent(new Event('efeedback-agent-directory'));
  renderTable();
  drawChart();
}

for (const id of ['search', 'status', 'request-type', 'state-filter', 'category']) {
  byId(id).addEventListener(id === 'search' ? 'input' : 'change', () => { state.page = 0; renderTable(); });
}
byId('previous').onclick = () => { state.page--; renderTable(); };
byId('next').onclick = () => { state.page++; renderTable(); };
byId('menu').onclick = () => setMenu(!byId('sidebar').classList.contains('open'));
document.querySelector('nav').addEventListener('click', ({ target }) => {
  const link = target.closest('[data-view]');
  if (!link) return;
  for (const id of ['search', 'status', 'request-type', 'state-filter', 'category']) byId(id).value = '';
  state.page = 0;
  setMenu(false);
  renderTable();
});
byId('period').onchange = drawChart;
byId('export').onclick = exportCsv;
byId('refresh').onclick = () => load(true);
byId('close').onclick = () => byId('detail').close();
byId('update').onsubmit = async (event) => {
  event.preventDefault();
  const selected = state.selected;
  const status = byId('new-status').value;
  const reply = byId('public-reply').value.trim();
  const save = event.currentTarget.querySelector('button');
  save.disabled = true;
  byId('save-error').textContent = '';
  try {
    if (state.mode === 'local') {
      const update = { status, reply, updated_at: new Date().toISOString() };
      const saved = JSON.parse(localStorage.getItem(localStatusKey) || '{}');
      localStorage.setItem(localStatusKey, JSON.stringify({ ...saved, [selected.id]: update }));
      Object.assign(selected, update);
    } else {
      await api({ method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Servicom-Admin': '1' }, body: JSON.stringify({ id: selected.id, status, reply }) });
      await load();
    }
    if (state.selected === selected) byId('detail').close();
    render();
    notify('Report update published.');
  } catch (error) {
    byId('save-error').textContent = error.message;
  } finally {
    save.disabled = false;
  }
};
window.addEventListener('hashchange', route);
window.addEventListener('storage', (event) => {
  if (!entriesUrl && (event.key === localStorageKey || event.key === localStatusKey || event.key?.startsWith(window.eFeedbackChat.prefix) || event.key === null)) load();
});
const chat = window.eFeedbackChat;
let displayedThread = '';
let readingChat = false;
async function refreshAgentChat() {
  if (readingChat || !byId('detail').open || !state.selected) return;
  const id = state.selected.id;
  readingChat = true;
  try {
    const thread = await chat.read(id, 'agent');
    if (!byId('detail').open || state.selected.id !== id || !thread) return;
    const signature = JSON.stringify(thread.messages);
    if (displayedThread !== id + signature) {
      chat.render(byId('agent-messages'), thread.messages);
      displayedThread = id + signature;
    }
    byId('agent-chat').hidden = false;
    byId('agent-chat-status').textContent = thread.priority === 'urgent' ? 'Urgent handoff' : 'Human support requested';
  } catch (error) {
    if (state.selected.id === id && state.selected.chat_priority) {
      byId('agent-chat').hidden = false;
      byId('agent-chat-status').textContent = error.message;
    }
  } finally {
    readingChat = false;
  }
}
byId('agent-chat-form').onsubmit = async (event) => {
  event.preventDefault();
  const input = byId('agent-message');
  const text = input.value.trim();
  if (!text) return;
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    await chat.send(state.selected.id, 'agent', text);
    if (input.value.trim() === text) input.value = '';
    await refreshAgentChat();
  } catch (error) {
    byId('agent-chat-status').textContent = error.message;
  } finally {
    button.disabled = false;
  }
};
window.addEventListener('storage', (event) => {
  if (event.key?.startsWith(chat.prefix)) refreshAgentChat();
});
setInterval(() => {
  refreshAgentChat();
  if (!chat.local && window.servicomConfig.adminChatUrl) load();
}, 4000);
new ResizeObserver(drawChart).observe(byId('chart'));
route();
load();
