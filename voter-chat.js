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
  const pushButton = get('enable-chat-push');
  const { pushPublicKey, chatPushUrl } = window.servicomConfig;
  const browserAlertsAvailable = Boolean(window.isSecureContext && 'serviceWorker' in navigator && 'Notification' in window);
  const pushAvailable = Boolean(browserAlertsAvailable && pushPublicKey && chatPushUrl && 'PushManager' in window);
  const notificationStatus = get('chat-notification-status');
  const alerted = new Map();
  const pushRegistered = new Set();
  const pushRegistering = new Set();

  async function registerChatPush(id, prompt = false) {
    if (!pushAvailable || !id || pushRegistered.has(id) || pushRegistering.has(id)) return;
    if (!prompt && Notification.permission !== 'granted') return;
    pushRegistering.add(id);
    try {
      if (prompt && await Notification.requestPermission() !== 'granted') {
        notice.textContent = 'Allow notifications in your browser settings to receive device alerts.';
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) throw new Error('The app is still getting ready. Please try again.');
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const key = Uint8Array.from(atob(pushPublicKey.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      const url = new URL(chatPushUrl, location.href);
      url.searchParams.set('reference', id);
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(subscription) });
      if (!response.ok) throw new Error('Could not enable reply notifications. Please try again.');
      pushRegistered.add(id);
      if (prompt) notice.textContent = 'Device notifications are enabled for this chat.';
    } catch (error) {
      if (prompt) notice.textContent = error.message || 'Could not enable reply notifications.';
    } finally {
      pushRegistering.delete(id);
      render();
    }
  }

  pushButton.onclick = async () => {
    if (!thread || !browserAlertsAvailable) return;
    if (pushAvailable) {
      await registerChatPush(thread.reference, true);
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') notice.textContent = 'Allow notifications in your browser settings to receive alerts.';
    } catch {
      notice.textContent = 'This browser could not enable notifications.';
    }
    render();
  };

  async function showBrowserReply(conversation, count, newReplies) {
    const id = conversation.reference;
    if (!newReplies || !browserAlertsAvailable || Notification.permission !== 'granted' ||
        pushRegistered.has(id) || (alerted.get(id) || 0) >= count) return;
    alerted.set(id, count);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) throw new Error('Service worker unavailable');
      if (pushRegistered.has(id)) return;
      await registration.showNotification('New message from Servicom', {
        body: 'Tap to open your e-Feedback chat and reply.',
        icon: new URL('icon-192.png', registration.scope).href,
        tag: 'servicom-chat-' + id,
        data: { reference: id },
      });
    } catch {
      if (alerted.get(id) === count) alerted.delete(id);
    }
  }
  const agentUpdate = get('chat-agent-update');
  const sessionKey = 'efeedback-last-chat';
  let reference = '';
  let thread = null;
  let messages = [];
  let busy = false;
  let displayed = '';
  let awaitingAnswer = false;
  let guidance = '';
  let faqDraft = [];
  let draftReceipt = null;
  let receiptAttempt = null;
  let receiptText = '';
  const assistance = get('chat-assistance');
  let recent = '';
  let refreshing = false;
  let unread = 0;
  const seenKey = 'efeedback-agent-replies-seen';
  let seen = {};
  try { recent = sessionStorage.getItem(sessionKey) || ''; } catch { /* Continue without a saved agent chat. */ }

  try { seen = JSON.parse(sessionStorage.getItem(seenKey) || '{}') || {}; }
  catch { /* Unread counts still work on this page. */ }

  function showUnread(count) {
    unread = count;
    const badge = get('chat-unread');
    badge.hidden = !count;
    badge.textContent = count > 99 ? '99+' : String(count);
    get('open-chat').setAttribute('aria-label', count ? 'Open chat, ' + count + ' unread agent replies' : 'Ask for help');
    get('chat-reply-alert').hidden = !count;
    const status = get('chat-reply-status');
    const text = count ? (count === 1 ? 'New message from your Servicom agent.' : count + ' new messages from your Servicom agent.') : '';
    if (status.textContent !== text) status.textContent = text;
  }

  const soundedReplies = new Map();

  function observeReplies(conversation) {
    if (conversation.reference !== recent) return;
    const count = conversation.messages.filter(({ role }) => role === 'agent').length;
    const newReplies = Math.max(0, count - (seen[conversation.reference] || 0));
    if (newReplies && count > (soundedReplies.get(conversation.reference) || 0)) {
      soundedReplies.set(conversation.reference, count);
      const id = conversation.reference;
      if (dialog.open) {
        window.eFeedbackChatAlerts.show({
          key: 'voter-' + id,
          title: 'New message from Servicom',
          detail: 'Tap to reply',
          dialog,
          onOpen: () => {
            if (dialog.open && reference === id) input.focus();
            else replyToAgent();
          },
        });
      } else {
        window.eFeedbackChatAlerts.chime();
      }
    }
    void showBrowserReply(conversation, count, newReplies);
    if (dialog.open && !document.hidden && reference === conversation.reference && thread) {
      if (newReplies) {
        agentUpdate.hidden = false;
        agentUpdate.textContent = 'New message from your Servicom agent';
      }
      seen[conversation.reference] = count;
      try { sessionStorage.setItem(seenKey, JSON.stringify(seen)); }
      catch { /* The in-memory count still works. */ }
      showUnread(0);
    } else {
      showUnread(newReplies);
    }
  }

  const controls = [...dialog.querySelectorAll('button')].filter((button) => button.id !== 'close-chat');
  function render() {
    const transcript = thread ? [...thread.messages] : [...messages];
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
    if (thread?.region) region.value = thread.region;
    region.disabled = Boolean(thread);
    const hasAgent = thread?.messages.some((item) => item.role === 'agent');
    get('chat-mode').textContent = thread
      ? (hasAgent ? 'Conversation with Servicom' : 'Waiting for an agent') + (thread.region ? ' · ' + thread.region : '') + ' · ' + thread.reference
      : modelEndpoint
        ? 'AI voter support. Please leave personal details out of your message.'
        : 'Automatic answers from INEC FAQs. Ask for a human at any time.';
    const starting = !thread && !messages.length && !awaitingAnswer;
    get('chat-intro').hidden = !starting;
    get('chat-prompts').hidden = !starting;
    get('chat-region-label').hidden = Boolean(thread);
    get('request-agent').hidden = Boolean(thread);
    get('resume-agent').hidden = !recent;
    get('resume-agent').setAttribute('aria-pressed', String(Boolean(thread)));
    get('show-faq').setAttribute('aria-pressed', String(!thread));
    get('show-faq').hidden = !thread;
    get('chat-assistance-title').textContent = thread ? 'More support options' : 'Talk to a human agent';
    const receiptStatus = get('chat-receipt-status');
    receiptStatus.hidden = !receiptText;
    receiptStatus.textContent = receiptText;
    const devicePushEnabled = Boolean(thread && pushRegistered.has(thread.reference));
    const browserAlertsEnabled = browserAlertsAvailable && Notification.permission === 'granted';
    const browserAlertsBlocked = browserAlertsAvailable && Notification.permission === 'denied';
    pushButton.hidden = !thread || !browserAlertsAvailable || browserAlertsBlocked ||
      devicePushEnabled || (browserAlertsEnabled && !pushAvailable);
    get('chat-switch').hidden = !thread && !recent;
    notificationStatus.hidden = !thread;
    const notificationMessage = !browserAlertsAvailable
      ? 'Browser alerts are unavailable here. Chat still shows new replies.'
      : browserAlertsBlocked ? 'Browser notifications are blocked in your site settings.'
      : devicePushEnabled ? 'Device notifications are enabled.'
      : browserAlertsEnabled ? 'Browser alerts are enabled while e-Feedback stays open.'
      : 'Enable browser notifications to get an alert when an agent replies.';
    if (notificationStatus.textContent !== notificationMessage) notificationStatus.textContent = notificationMessage;
    if (thread) observeReplies(thread);
    input.placeholder = thread ? 'Message your human agent' : 'Ask a question about voting';
  }

  function remember(id) {
    if (recent !== id) showUnread(0);
    recent = id;
    void registerChatPush(id);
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

  async function ensureChatReceipt(description = '') {
    if (reference) return;
    const config = window.servicomConfig;
    if (!receiptAttempt) receiptAttempt = crypto.randomUUID();
    const fields = { region: region.value, description, request_type: 'Enquiry', submission_mode: 'chat' };
    let id;
    if (config.submissionUrl) {
      const response = await fetch(config.submissionUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, client_id: receiptAttempt }),
        signal: AbortSignal.timeout(10000),
      });
      const result = await response.json();
      if (!response.ok || !result.id) throw new Error(result.error || 'Could not start your chat. Please try again.');
      id = result.id;
    } else {
      id = window.eFeedbackReferences.create('Chat');
      const entries = JSON.parse(localStorage.getItem(config.localStorageKey) || '[]');
      entries.unshift({ ...fields, id, title: 'Support conversation', category: 'Agent support', status: 'New', submitted_at: new Date().toISOString() });
      localStorage.setItem(config.localStorageKey, JSON.stringify(entries));
    }
    reference = id;
    receiptAttempt = null;
    receiptText = 'Tracking No. ' + id;
    draftReceipt = { id, text: receiptText };
    window.eFeedbackReferences.remember(id, 'Chat', 'Support conversation');
    render();
  }

  async function escalate(priority) {
    if (priority === 'urgent') {
      notice.textContent = 'If anyone is in immediate danger, seek help from local emergency services or nearby security personnel. Do not wait for a chat reply.';
    }
    await ensureChatReceipt(messages.find(({ role }) => role === 'voter')?.text);
    thread = await chat.handoff({ reference, priority, messages, region: region.value });
    reference = thread.reference;
    remember(reference);
    draftReceipt = null;
    faqDraft = [];
    const queued = chat.local
      ? 'Agent request saved. Chat is available in the admin tab of this browser.'
      : thread.region ? 'Your request is in the ' + thread.region + ' coordinator queue.' : 'Your request is in the general support queue.';
    notice.textContent = priority === 'urgent' ? notice.textContent + ' ' + queued : queued;
    if (priority !== 'urgent') assistance.open = false;
    const id = thread.reference;
    window.eFeedbackChatAlerts.show({
      key: 'voter-start-' + id,
      title: 'Live chat requested',
      detail: thread.region ? 'Waiting for a ' + thread.region + ' coordinator' : 'Waiting for a Servicom agent',
      dialog,
      onOpen: () => {
        if (dialog.open && reference === id) input.focus();
        else open(id);
      },
    });
  }

  async function submit(text, quickAnswer) {
    if (!text) return;
    notice.textContent = '';
    guidance = '';
    if (thread) {
      thread = await chat.send(reference, 'voter', text);
      return;
    }
    await ensureChatReceipt(text);
    messages.push(chat.message('voter', text));
    if (draftReceipt?.id === reference) faqDraft = messages;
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
      assistance.open = false;
      agentUpdate.hidden = true;
      receiptText = '';
      reference = id;
      thread = null;
      messages = id ? [] : faqDraft;
      guidance = '';
    }
    notice.textContent = '';
    if (!dialog.open) {
      dialog.showModal();
      get('support-scroll').scrollTop = 0;
      get('nav-support').setAttribute('aria-expanded', 'true');
      dismissTip();
    }
    render();
    if (reference) run(async () => {
      thread = await chat.read(reference, 'voter');
      if (thread) remember(thread.reference);
      else if (id === recent) {
        recent = '';
        showUnread(0);
        try { sessionStorage.removeItem(sessionKey); } catch { /* Current tab still works. */ }
        notice.textContent = 'The previous agent conversation is unavailable. You can ask the FAQ assistant here.';
      }
    });
  }

  for (const entry of faq.entries.filter((_, index) => [0, 1, 3, 6].includes(index))) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    const label = document.createElement('span');
    label.textContent = entry.title;
    button.append(label, window.eFeedbackIcon('next'));
    button.onclick = () => run(() => submit(entry.title, entry));
    get('faq-topics').append(button);
    controls.push(button);
  }

  function openFaq() {
    if (busy) return;
    thread = null;
    reference = '';
    receiptText = '';
    messages = faqDraft;
    open();
    if (draftReceipt) {
      reference = draftReceipt.id;
      receiptText = draftReceipt.text;
      render();
    }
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
    agentUpdate.hidden = true;
    get('nav-support').setAttribute('aria-expanded', 'false');
    dismissTip();
  });
  function replyToAgent() {
    if (!recent || busy) return;
    open(recent);
    if (dialog.open) input.focus();
  }
  get('view-agent-reply').onclick = replyToAgent;
  get('open-chat').onclick = () => {
    if (unread && recent) replyToAgent();
    else if (thread && reference) open(reference);
    else launchFaq();
  };
  get('chat-nudge-action').onclick = launchFaq;
  get('chat-nudge-dismiss').onclick = dismissTip;
  get('show-faq').onclick = openFaq;
  get('resume-agent').onclick = () => { if (recent) open(recent); };
  get('tracking-chat').onclick = (event) => {
    get('tracking').close();
    open(event.currentTarget.dataset.reference);
  };
  get('close-chat').onclick = () => dialog.close();
  get('agent-suggestion-button').onclick = () => {
    assistance.open = true;
    region.focus();
  };
  get('request-agent').onclick = () => {
    if (!region.value) {
      notice.textContent = 'Select your state to request a state coordinator.';
      region.focus();
      return;
    }
    run(() => escalate('normal'));
  };
  get('home-agent').onclick = () => {
    if (busy) return;
    launchFaq();
    region.value = '';
    assistance.open = true;
    notice.textContent = 'Choose your state to connect.';
    region.focus();
  };
  get('receipt-agent').onclick = () => {
    const button = get('receipt-agent');
    open(button.dataset.reference);
    region.value = button.dataset.region || '';
    assistance.open = true;
  };
  const complaintChats = new Map();
  get('complaint-agent').onclick = () => {
    if (busy) return;
    const state = get('complaint-state');
    const selectedState = state.value;
    const error = get('complaint-form-error');
    if (!selectedState) {
      error.textContent = 'Select your state to talk to your assigned coordinator.';
      state.focus();
      return;
    }
    error.textContent = '';
    const previous = complaintChats.get(selectedState);
    if (previous) {
      open(previous);
      return;
    }
    dismissTip();
    reference = '';
    receiptText = '';
    draftReceipt = null;
    receiptAttempt = null;
    thread = null;
    messages = [];
    guidance = '';
    open();
    region.value = selectedState;
    run(async () => {
      await escalate('normal');
      complaintChats.set(selectedState, reference);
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
    agentUpdate.hidden = true;
    run(async () => {
      try { await submit(text); }
      catch (error) {
        if (!input.value) input.value = text;
        throw error;
      }
    });
  };

  async function refresh() {
    if (!recent || busy || refreshing) return;
    const id = recent;
    refreshing = true;
    try {
      const latest = await chat.read(id, 'voter');
      if (!latest || id !== recent || busy) return;
      if (reference === id && thread) {
        if (latest.messages.length < thread.messages.length) return;
        thread = latest;
        render();
      } else {
        observeReplies(latest);
      }
    } catch {
      // Keep the current conversation and retry on the next refresh.
    } finally {
      refreshing = false;
    }
  }
  if (!chat.local) setInterval(refresh, 2000);
  window.addEventListener('storage', (event) => {
    if (recent && event.key === chat.prefix + recent.toUpperCase()) refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  refresh();
  window.addEventListener('efeedback-submitted', (event) => {
    const entry = event.detail;
    const receiptAgent = get('receipt-agent');
    receiptAgent.hidden = entry.request_type !== 'Complaint';
    receiptAgent.dataset.reference = entry.reference;
    receiptAgent.dataset.region = entry.region || '';
    const question = entry.title + '\n' + entry.description;
    const urgent = entry.category === 'Safety or intimidation' || faq.isUrgent(question);
    if (entry.request_type !== 'Enquiry' && !urgent) return;
    reference = entry.reference;
    receiptText = '';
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
  const notificationLink = location.hash.match(/^#chat=([A-Z0-9-]+)$/);
  if (notificationLink) {
    history.replaceState(null, '', location.pathname + location.search);
    open(notificationLink[1]);
  }
  render();
})();
