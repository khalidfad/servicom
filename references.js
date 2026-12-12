'use strict';

window.eFeedbackReferences = (() => {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const storageKey = 'efeedback-recent-references';
  const prefixes = { Enquiry: 'ENQ', Complaint: 'CMP', Feedback: 'FDB', Chat: 'CHT' };

  function create(type) {
    const characters = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => alphabet[byte & 31]).join('');
    return [prefixes[type] || 'FDB', ...characters.match(/.{4}/g)].join('-');
  }

  function normalize(value) {
    const trimmed = value.trim();
    const compact = trimmed.toUpperCase().replace(/[\s-]/g, '');
    if (!/^(?:ENQ|CMP|FDB|CHT)[0-9A-Z]{16}$/.test(compact)) return trimmed;
    const code = compact.slice(3).replace(/O/g, '0').replace(/[IL]/g, '1');
    if ([...code].some((character) => !alphabet.includes(character))) return trimmed;
    return [compact.slice(0, 3), ...code.match(/.{4}/g)].join('-');
  }

  function recent() {
    try {
      const items = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(items) ? items : [];
    } catch { return []; }
  }

  function remember(id, type, title) {
    try {
      const next = [{ id, type, title, date: new Date().toISOString() }, ...recent().filter((item) => item.id !== id)];
      localStorage.setItem(storageKey, JSON.stringify(next.slice(0, 12)));
    } catch { /* The receipt remains available even if storage is disabled. */ }
  }

  return { create, normalize, recent, remember };
})();
