'use strict';

const form = document.getElementById('submission');
const receipt = document.getElementById('receipt');
const errorMessage = document.getElementById('submission-error');
const submit = form.querySelector('button[type=submit]');
const { submissionUrl, localStorageKey } = window.servicomConfig;
let pending = null;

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

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorMessage.textContent = '';
  const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
  if (!values.title || !values.description || !values.category) {
    errorMessage.textContent = 'Enter a category, subject and details.';
    return;
  }
  if (values.rating) values.rating = Number(values.rating);
  if (submissionUrl && !navigator.onLine) {
    errorMessage.textContent = 'Reconnect to send your feedback. Your answers are still on this page.';
    return;
  }
  const signature = JSON.stringify(values);
  if (!pending || pending.signature !== signature) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    pending = { signature, id, reference: window.eFeedbackReferences.create(values.request_type) };
  }
  submit.disabled = true;
  try {
    let reference;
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
    } else {
      reference = pending.reference;
      const entries = JSON.parse(localStorage.getItem(localStorageKey) || '[]');
      entries.unshift({ ...values, id: reference, status: 'New', submitted_at: new Date().toISOString() });
      localStorage.setItem(localStorageKey, JSON.stringify(entries));
    }
    pending = null;
    form.reset();
    window.dispatchEvent(new Event('servicom-report-saved'));
    const subject = { Complaint: 'Complaint', Enquiry: 'Enquiry', Feedback: 'Feedback' }[values.request_type] || 'Submission';
    document.getElementById('receipt-title').textContent = subject + (submissionUrl ? ' received' : ' saved on this device');
    document.getElementById('receipt-confirmation').textContent = 'Keep your reference to check progress and read replies.';
    window.eFeedbackReferences.remember(reference, values.request_type, values.title);
    document.getElementById('reference').textContent = reference;
    document.getElementById('copy-reference-result').textContent = '';
    document.getElementById('track-receipt').dataset.reference = reference;
    receipt.hidden = false;
    receipt.focus();
    window.dispatchEvent(new CustomEvent('efeedback-submitted', { detail: { ...values, reference } }));
  } catch (error) {
    errorMessage.textContent = error instanceof TypeError || error instanceof SyntaxError
      ? 'Servicom is unavailable. Please try again.'
      : error.name === 'QuotaExceededError' || error.name === 'SecurityError'
        ? 'This browser could not store your feedback.'
        : error.message;
  } finally {
    submit.disabled = false;
  }
});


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
