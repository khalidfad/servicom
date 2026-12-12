'use strict';

(() => {
  const get = (id) => document.getElementById(id);
  const faq = window.eFeedbackFAQ;
  const chat = window.eFeedbackChat;
  const modelEndpoint = window.servicomConfig.modelChatUrl;
  const dialog = get('voter-chat');
  const region = get('chat-region');
  for (const name of Object.keys(window.servicomLocations)) region.add(new Option(name, name));
  const input = get('chat-input');
  const notice = get('chat-notice');
  const sessionKey = 'efeedback-last-chat';
  let reference = '';
  let thread = null;
  let messages = [];
  let busy = false;
  let displayed = '';
  let awaitingAnswer = false;
  let guidance = '';
  let faqDraft = [];
  let recent = '';
  try { recent = sessionStorage.getItem(sessionKey) || ''; } catch { /* Continue without a saved agent chat. */ }

  const welcome = chat.message('assistant', 'Hi, I’m the e-Feedback assistant. What can I help you with?');

  const controls = [...dialog.querySelectorAll('button')].filter((button) => button.id !== 'close-chat');
  function render() {
    const transcript = thread ? [...thread.messages] : [welcome, ...messages];
    if (awaitingAnswer) transcript.push(chat.message('assistant', 'Looking for an answer…'));
    const showSuggestion = !thread && !awaitingAnswer && Boolean(guidance);
    get('agent-suggestion').hidden = !showSuggestion;
    get('agent-suggestion-text').textContent = guidance === 'recommend'
      ? 'A human agent can help you with the next step.'
      : 'Still need a hand? You can talk to an agent.';
    const signature = JSON.stringify([transcript, showSuggestion, guidance]);
    if (signature !== displayed) {
      chat.render(get('chat-messages'), transcript);
      displayed = signature;
      const scroll = get('support-scroll');
      if (messages.length || thread || awaitingAnswer) scroll.scrollTop = scroll.scrollHeight;
    }
    const hasAgent = thread?.messages.some((item) => item.role === 'agent');
    get('chat-mode').textContent = thread
      ? (hasAgent ? 'Conversation with Servicom' : 'Waiting for an agent') + ' · ' + thread.reference
      : modelEndpoint
        ? 'AI voter support. Please leave personal details out of your message.'
        : 'Automatic answers from INEC FAQs. Ask for a human at any time.';
    get('faq-topics').hidden = Boolean(thread) || messages.length > 0;
    get('request-agent').hidden = Boolean(thread) || showSuggestion;
    get('resume-agent').hidden = !recent;
    get('resume-agent').setAttribute('aria-pressed', String(Boolean(thread)));
    get('show-faq').setAttribute('aria-pressed', String(!thread));
    input.placeholder = thread ? 'Message your human agent' : 'Ask a question about voting';
  }

  function remember(id) {
    recent = id;
    try { sessionStorage.setItem(sessionKey, id); } catch { /* The open conversation still works. */ }
  }

  async function run(operation) {
    if (busy) return;
    busy = true;
    controls.forEach((button) => { button.disabled = true; });
    try { await operation(); }
    catch (error) { notice.textContent = error.message || 'Something went wrong. Please try again.'; }
    finally {
      busy = false;
      awaitingAnswer = false;
      controls.forEach((button) => { button.disabled = false; });
      render();
    }
  }

  async function escalate(priority) {
    if (priority === 'urgent') {
      notice.textContent = 'If anyone is in immediate danger, seek help from local emergency services or nearby security personnel. Do not wait for a chat reply.';
    }
    const newConversation = !reference;
    thread = await chat.handoff({ reference, priority, messages, region: region.value });
    reference = thread.reference;
    remember(reference);
    if (newConversation) window.eFeedbackReferences.remember(reference, 'Chat');
    const queued = chat.local
      ? 'Agent request saved. Chat is available in the admin tab of this browser.'
      : 'Your request is in the agent queue.';
    notice.textContent = priority === 'urgent' ? notice.textContent + ' ' + queued : queued;
  }

  async function submit(text, quickAnswer) {
    if (!text) return;
    notice.textContent = '';
    guidance = '';
    if (thread) {
      thread = await chat.send(reference, 'voter', text);
      return;
    }
    messages.push(chat.message('voter', text));
    if (!reference) faqDraft = messages;
    if (faq.isUrgent(text) || faq.wantsAgent(text)) {
      render();
      await escalate(faq.isUrgent(text) ? 'urgent' : 'normal');
      return;
    }
    if (modelEndpoint && !quickAnswer) {
      awaitingAnswer = true;
      render();
      try {
        const response = await fetch(modelEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: text, history: messages.slice(0, -1).slice(-8) }),
          signal: AbortSignal.timeout(25000),
        });
        if (!response.ok) throw new Error('AI service is unavailable.');
        const answer = await response.json();
        if (answer.reply) messages.push(chat.message('assistant', answer.reply, answer.source));
        if (answer.handoff === 'urgent' || answer.handoff === 'normal') {
          awaitingAnswer = false;
          await escalate(answer.handoff);
          return;
        }
        if (answer.reply) {
          guidance = answer.needs_agent ? 'recommend' : 'offer';
          return;
        }
      } catch (error) {
        if (!awaitingAnswer) throw error;
        notice.textContent = 'AI is temporarily unavailable. I’ll check the voter guide.';
      } finally {
        awaitingAnswer = false;
      }
    }
    const history = messages.slice(0, -1);
    const conversational = !quickAnswer && faq.conversationalReply(text, history);
    if (conversational) {
      messages.push(chat.message('assistant', conversational.text, conversational.source));
      return;
    }
    let answers = quickAnswer ? [quickAnswer] : faq.match(text, history);
    const endpoint = window.servicomConfig.assistantUrl;
    if (!answers.length && endpoint) {
      awaitingAnswer = true;
      render();
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: text, recentQuestions: messages.slice(0, -1).filter((item) => item.role === 'voter').slice(-3).map((item) => item.text) }),
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok) {
          const { topics } = await response.json();
          if (Array.isArray(topics)) answers = faq.entries.filter((entry) => topics.includes(entry.title)).slice(0, 3);
        }
      } catch { /* Continue with the local clarification. */ }
      awaitingAnswer = false;
    }
    if (answers.length) {
      messages.push(...answers.map((answer) => chat.message('assistant', answer.text, answer.source)));
      guidance = 'offer';
    } else {
      messages.push(chat.message('assistant', faq.clarify(text)));
      guidance = 'recommend';
    }
  }

  function open(id = '') {
    if (busy) return;
    if (id !== reference) {
      reference = id;
      thread = null;
      messages = id ? [] : faqDraft;
      guidance = '';
    }
    notice.textContent = '';
    if (!dialog.open) {
      dialog.showModal();
      get('nav-support').setAttribute('aria-expanded', 'true');
      dismissTip();
    }
    render();
    if (reference) run(async () => {
      thread = await chat.read(reference, 'voter');
      if (thread) remember(thread.reference);
      else if (id === recent) {
        recent = '';
        try { sessionStorage.removeItem(sessionKey); } catch { /* Current tab still works. */ }
        notice.textContent = 'The previous agent conversation is unavailable. You can ask the FAQ assistant here.';
      }
    });
  }

  for (const entry of faq.entries.filter((_, index) => [0, 1, 3, 6].includes(index))) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.textContent = entry.title;
    button.onclick = () => run(() => submit(entry.title, entry));
    get('faq-topics').append(button);
    controls.push(button);
  }

  function openFaq() {
    if (busy) return;
    thread = null;
    reference = '';
    messages = faqDraft;
    open();
  }
  const nudge = get('chat-nudge');
  const nudgeKey = 'efeedback-chat-tip-dismissed';
  let dismissed = false;
  try { dismissed = sessionStorage.getItem(nudgeKey) === '1'; } catch { /* The tip can still be dismissed. */ }
  if (!dismissed) nudge.hidden = false;

  function dismissTip() {
    if (nudge.contains(document.activeElement)) get('open-chat').focus();
    nudge.hidden = true;
    try { sessionStorage.setItem(nudgeKey, '1'); } catch { /* Dismissed on this page. */ }
  }

  function launchFaq() {
    dismissTip();
    openFaq();
  }

  dialog.addEventListener('close', () => {
    get('nav-support').setAttribute('aria-expanded', 'false');
    dismissTip();
  });
  get('open-chat').onclick = launchFaq;
  get('chat-nudge-action').onclick = launchFaq;
  get('chat-nudge-dismiss').onclick = dismissTip;
  get('show-faq').onclick = openFaq;
  get('resume-agent').onclick = () => { if (recent) open(recent); };
  get('tracking-chat').onclick = (event) => {
    get('tracking').close();
    open(event.currentTarget.dataset.reference);
  };
  get('close-chat').onclick = () => dialog.close();
  get('request-agent').onclick = get('agent-suggestion-button').onclick = () => run(() => escalate('normal'));
  get('home-agent').onclick = () => {
    if (busy) return;
    launchFaq();
    run(async () => {
      if (recent) {
        const existing = await chat.read(recent, 'voter');
        if (existing) {
          reference = existing.reference;
          thread = existing;
          return;
        }
      }
      await escalate('normal');
    });
  };
  get('request-urgent').onclick = () => run(() => escalate('urgent'));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!busy && input.value.trim()) get('voter-chat-form').requestSubmit();
  });
  get('show-faq').querySelector('span').textContent = modelEndpoint ? 'AI assistant' : 'FAQ assistant';
  get('voter-chat-form').onsubmit = (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    input.value = '';
    run(async () => {
      try { await submit(text); }
      catch (error) {
        if (!input.value) input.value = text;
        throw error;
      }
    });
  };

  function refresh() {
    if (!dialog.open || !thread || busy) return;
    run(async () => { thread = await chat.read(reference, 'voter') || thread; });
  }
  if (!chat.local) setInterval(refresh, 4000);
  window.addEventListener('storage', (event) => {
    if (event.key === chat.prefix + reference.toUpperCase()) refresh();
  });
  window.addEventListener('efeedback-submitted', (event) => {
    const entry = event.detail;
    const question = entry.title + '\n' + entry.description;
    const urgent = entry.category === 'Safety or intimidation' || faq.isUrgent(question);
    if (entry.request_type !== 'Enquiry' && !urgent) return;
    reference = entry.reference;
    region.value = entry.region || '';
    thread = null;
    messages = [];
    guidance = '';
    if (!dialog.open) {
      dialog.showModal();
      get('nav-support').setAttribute('aria-expanded', 'true');
      dismissTip();
    }
    notice.textContent = '';
    run(async () => {
      if (urgent) {
        messages.push(chat.message('voter', question));
        await escalate('urgent');
      } else {
        await submit(question);
      }
    });
  });
  render();
})();
