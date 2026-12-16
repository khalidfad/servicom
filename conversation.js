'use strict';

window.eFeedbackChat = (() => {
  const config = window.servicomConfig;
  const local = !config.submissionUrl && !config.entriesUrl && !config.voterChatUrl && !config.adminChatUrl;
  const prefix = 'efeedback-conversation-';
  const key = (reference) => prefix + reference.toUpperCase();
  const message = (role, text, source = '') => ({ role, text, source });

  async function request(endpoint, reference, payload) {
    if (!endpoint) throw new Error('The shared conversation service has not been configured.');
    const url = new URL(endpoint, location.href);
    if (reference) url.searchParams.set('reference', reference);
    const response = await fetch(url, {
      cache: 'no-store',
      ...(payload && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
    });
    if (response.status === 404 && !payload) return null;
    if (!response.ok) throw new Error('The conversation service is unavailable. Please try again.');
    return response.json();
  }

  function readLocal(reference) {
    return JSON.parse(localStorage.getItem(key(reference)) || 'null');
  }

  function saveLocal(thread) {
    localStorage.setItem(key(thread.reference), JSON.stringify(thread));
    window.dispatchEvent(new CustomEvent('efeedback-chat-change', { detail: thread.reference }));
    return thread;
  }

  async function handoff({ reference, priority, messages, region }) {
    if (!local) return request(config.voterChatUrl, reference, { action: 'handoff', priority, messages, region });
    const existing = reference && readLocal(reference);
    if (existing) return saveLocal({ ...existing, priority: priority === 'urgent' ? priority : existing.priority });
    const entries = JSON.parse(localStorage.getItem(config.localStorageKey) || '[]');
    const id = reference || window.eFeedbackReferences.create('Chat');
    if (reference && !entries.some((entry) => entry.id === reference)) throw new Error('This reference is unavailable in this browser.');
    const thread = { reference: id, priority, requested_at: new Date().toISOString(), region: region || entries.find((entry) => entry.id === reference)?.region || '', messages };
    if (!reference) {
      const first = messages.find((item) => item.role === 'voter');
      const entry = { id, title: 'Agent conversation', description: first?.text || 'Voter requested a human agent.', request_type: 'Enquiry', category: 'Agent support', region, status: 'New', submitted_at: thread.requested_at };
      saveLocal(thread);
      try { localStorage.setItem(config.localStorageKey, JSON.stringify([entry, ...entries])); }
      catch (error) { localStorage.removeItem(key(id)); throw error; }
      return thread;
    }
    return saveLocal(thread);
  }

  async function read(reference, role) {
    if (local) return readLocal(reference);
    return request(role === 'agent' ? config.adminChatUrl : config.voterChatUrl, reference);
  }

  async function send(reference, role, text) {
    if (!local) return request(role === 'agent' ? config.adminChatUrl : config.voterChatUrl, reference, { action: 'message', text });
    const thread = readLocal(reference);
    if (!thread) throw new Error('This conversation could not be found.');
    thread.messages.push(message(role, text));
    if (role === 'voter' && window.eFeedbackFAQ.isUrgent(text)) thread.priority = 'urgent';
    return saveLocal(thread);
  }

  function render(container, messages) {
    const roleNames = { voter: 'Voter', agent: 'Servicom agent', assistant: 'FAQ assistant' };
    container.replaceChildren(...messages.map(({ role, text, source }) => {
      const item = document.createElement('li');
      item.dataset.role = role;
      const name = document.createElement('strong');
      name.textContent = roleNames[role] || 'Message';
      const copy = document.createElement('p');
      copy.textContent = text;
      item.append(name, copy);
      if (source) {
        try {
          const url = new URL(source);
          if (url.protocol === 'https:' && (url.hostname === 'inecnigeria.org' || url.hostname.endsWith('.inecnigeria.org'))) {
            const link = document.createElement('a');
            link.href = url.href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = 'Official INEC guidance';
            item.append(link);
          }
        } catch { /* Ignore invalid source URLs. */ }
      }
      return item;
    }));
    container.scrollTop = container.scrollHeight;
  }

  function summary(reference) {
    if (!local) return null;
    try {
      const thread = readLocal(reference);
      return thread ? { chat_priority: thread.priority, chat_requested_at: thread.requested_at, chat_region: thread.region, chat_voter_count: thread.messages.filter(({ role }) => role === 'voter').length, chat_agent_count: thread.messages.filter(({ role }) => role === 'agent').length } : null;
    } catch { return null; }
  }

  return { local, prefix, summary, message, handoff, read, send, render };
})();
