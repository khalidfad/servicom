'use strict';

(() => {
  const get = (id) => document.getElementById(id);
  const dialog = get('tracking');
  const form = get('tracking-form');
  const code = get('tracking-code');
  const result = get('tracking-result');
  const message = get('tracking-message');
  const { trackingUrl, submissionUrl, localStorageKey, localStatusKey, readUpdate } = window.servicomConfig;
  const local = !submissionUrl && !trackingUrl;
  const references = window.eFeedbackReferences;
  const dateFormat = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' });
  const typeNames = { CMP: 'Complaint', ENQ: 'Enquiry', FDB: 'Feedback', CHT: 'Support conversation' };

  function trackingTitle(title, type, reference) {
    return (typeof title === 'string' && title.trim()) || typeNames[reference.slice(0, 3).toUpperCase()] || type || 'Election report';
  }

  let lastReference = '';
  let requestNumber = 0;

  async function findReport(reference) {
    if (local) {
      const entries = JSON.parse(localStorage.getItem(localStorageKey) || '[]');
      const entry = entries.find(({ id }) => id.toUpperCase() === reference.toUpperCase());
      if (!entry) return null;
      const updates = JSON.parse(localStorage.getItem(localStatusKey) || '{}');
      return { ...entry, ...readUpdate(updates[entry.id]) };
    }
    if (!trackingUrl) throw new Error('Tracking is unavailable until a tracking service is connected.');
    const url = new URL(trackingUrl, location.href);
    url.searchParams.set('reference', reference);
    const response = await fetch(url, { cache: 'no-store' });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('Could not check the report right now. Try again shortly.');
    return response.json();
  }

  async function check() {
    const reference = references.normalize(code.value);
    code.value = reference;
    const request = ++requestNumber;
    lastReference = reference;
    result.hidden = true;
    if (!reference) {
      message.textContent = 'Enter your report reference.';
      return;
    }
    message.textContent = 'Checking status…';
    try {
      const report = await findReport(reference);
      if (request !== requestNumber) return;
      if (!report) {
        message.textContent = local ? 'Reference not found in this browser.' : 'Reference not found.';
        return;
      }
      const steps = [...get('tracking-steps').children];
      const current = steps.findIndex((step) => step.textContent === report.status);
      if (current < 0) throw new Error('This report’s status is currently unavailable.');
      steps.forEach((step, index) => {
        step.classList.toggle('reached', index <= current);
        if (index === current) step.setAttribute('aria-current', 'step');
        else step.removeAttribute('aria-current');
      });
      const reportReference = report.id || reference;
      get('tracking-report-title').textContent = trackingTitle(report.title, report.request_type, reportReference);
      get('tracking-reference').textContent = 'Reference ' + reportReference;
      const updated = Date.parse(report.updated_at);
      get('tracking-updated').textContent = Number.isFinite(updated)
        ? 'Updated ' + new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }).format(updated)
        : '';
      get('tracking-reply').textContent = report.reply || 'No reply yet.';
      get('tracking-chat').dataset.reference = reportReference;
      result.hidden = false;
      message.textContent = 'Current status: ' + report.status;
    } catch (error) {
      if (request === requestNumber) {
        message.textContent = error instanceof TypeError || error instanceof SyntaxError
          ? 'Could not check the report right now. Try again shortly.'
          : error.message;
      }
    }
  }

  function renderRecent() {
    const items = references.recent();
    get('recent-references').hidden = !items.length;
    get('recent-reference-list').replaceChildren(...items.map(({ id, type, date, title }) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'button';
      button.type = 'button';
      const label = document.createElement('strong');
      label.textContent = trackingTitle(title, type, id);
      const detail = document.createElement('small');
      detail.textContent = id + (Number.isFinite(Date.parse(date)) ? ' · ' + dateFormat.format(new Date(date)) : '');
      button.append(label, detail);
      button.onclick = () => {
        code.value = id;
        check();
      };
      item.append(button);
      return item;
    }));
  }

  function open(reference = '') {
    renderRecent();
    code.value = reference;
    lastReference = '';
    result.hidden = true;
    message.textContent = '';
    dialog.showModal();
    get('open-tracking').setAttribute('aria-expanded', 'true');
    if (reference) check();
  }

  get('open-tracking').onclick = () => open();
  window.addEventListener('efeedback-track-reference', (event) => open(event.detail));
  get('track-receipt').onclick = (event) => open(event.currentTarget.dataset.reference);
  get('close-tracking').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    requestNumber++;
    get('open-tracking').setAttribute('aria-expanded', 'false');
  });
  form.addEventListener('submit', (event) => { event.preventDefault(); check(); });
  window.addEventListener('storage', (event) => {
    if (local && dialog.open && lastReference && code.value.trim() === lastReference &&
        (event.key === localStatusKey || event.key === null)) check();
  });
})();
