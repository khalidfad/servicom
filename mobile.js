'use strict';

const receipt = document.getElementById('receipt');
const pendingByForm = new WeakMap();
const { submissionUrl, localStorageKey } = window.servicomConfig;

function updateConnection() {
  document.getElementById('mobile-mode').textContent = !submissionUrl
    ? 'Feedback stays in this browser.'
    : navigator.onLine
      ? 'Servicom will receive your feedback.'
      : 'You’re offline. Keep this page open and reconnect to send.';
}
window.addEventListener('online', updateConnection);
window.addEventListener('offline', updateConnection);
updateConnection();

async function submitReport(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type=submit]');
  const errorMessage = form.querySelector('[role=alert]');
  errorMessage.textContent = '';
  const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
  if (values.submission_mode === 'portal') {
    const complaint = values.request_type === 'Complaint';
    if (!values.description || (complaint && (!values.reporter || !values.vin || !values.region))) {
      errorMessage.textContent = complaint ? 'Complete the complaint fields.' : 'Enter your feedback.';
      return;
    }
    const digits = values.phone.replace(/\D/g, '');
    if (!/^\+?[0-9(). -]+$/.test(values.phone) ||
        !(values.phone.startsWith('+') ? /^[1-9]\d{7,14}$/.test(digits) : /^(?:0\d{10}|234\d{10})$/.test(digits))) {
      errorMessage.textContent = 'Enter a Nigerian phone number or an international number beginning with +.';
      return;
    }
    values.title = complaint ? 'Election complaint' : 'Election feedback';
    values.category = values.request_type;
  } else if (!values.title || !values.description || !values.category) {
    errorMessage.textContent = 'Enter a category, subject and details.';
    return;
  }
  if (values.rating) values.rating = Number(values.rating);
  if (submissionUrl && !navigator.onLine) {
    errorMessage.textContent = 'Reconnect to send your feedback. Your answers are still on this page.';
    return;
  }
  const signature = JSON.stringify(values);
  let pending = pendingByForm.get(form);
  if (!pending || pending.signature !== signature) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    pending = { signature, id, reference: window.eFeedbackReferences.create(values.request_type) };
    pendingByForm.set(form, pending);
  }
  submit.disabled = true;
  try {
    let reference;
    let sms;
    if (submissionUrl) {
      const response = await fetch(submissionUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, client_id: pending.id }),
      });
      const body = await response.json();
      if (!response.ok || typeof body.id !== 'string' || !body.id) {
        throw new Error(body.error || 'Servicom could not accept the entry. Please try again.');
      }
      reference = body.id;
      sms = body.sms;
    } else {
      reference = pending.reference;
      const entries = JSON.parse(localStorage.getItem(localStorageKey) || '[]');
      entries.unshift({ ...values, id: reference, status: 'New', submitted_at: new Date().toISOString() });
      localStorage.setItem(localStorageKey, JSON.stringify(entries));
    }
    pendingByForm.delete(form);
    form.reset();
    window.dispatchEvent(new Event('servicom-report-saved'));
    const subject = { Complaint: 'Complaint', Enquiry: 'Enquiry', Feedback: 'Feedback' }[values.request_type] || 'Submission';
    document.getElementById('receipt-title').textContent = subject + (submissionUrl ? ' received' : ' saved on this device');
    const smsNotice = values.submission_mode !== 'portal' ? '' : sms === 'accepted' || sms === 'pending'
      ? 'An SMS acknowledgement has been requested. '
      : 'An SMS acknowledgement is unavailable for this submission. ';
    document.getElementById('receipt-confirmation').textContent = smsNotice + 'Keep your reference to check progress and read replies.';
    window.eFeedbackReferences.remember(reference, values.request_type, values.title);
    document.getElementById('reference').textContent = reference;
    document.getElementById('copy-reference-result').textContent = '';
    document.getElementById('track-receipt').dataset.reference = reference;
    receipt.hidden = false;
    receipt.focus();
    window.dispatchEvent(new CustomEvent('efeedback-submitted', { detail: { reference, region: values.region, request_type: values.request_type, title: values.title, description: values.description || '', category: values.category } }));
  } catch (error) {
    errorMessage.textContent = error instanceof TypeError || error instanceof SyntaxError
      ? 'Servicom is unavailable. Please try again.'
      : error.name === 'QuotaExceededError' || error.name === 'SecurityError'
        ? 'This browser could not store your feedback.'
        : error.message;
  } finally {
    submit.disabled = false;
  }
}
for (const id of ['submission', 'feedback-contact', 'complaint-form']) {
  document.getElementById(id).addEventListener('submit', submitReport);
}

document.getElementById('copy-reference').onclick = async () => {
  const reference = document.getElementById('reference');
  const status = document.getElementById('copy-reference-result');
  try {
    await navigator.clipboard.writeText(reference.textContent);
    status.textContent = 'Reference copied.';
  } catch {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(reference);
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = 'Reference selected. Copy it using your browser or keyboard.';
  }
};
