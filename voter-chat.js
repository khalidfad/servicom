'use strict';

(() => {
  const get = (id) => document.getElementById(id);
  const faq = window.eFeedbackFAQ;
  const chat = window.eFeedbackChat;
  const dialog = get('voter-chat');
  const input = get('chat-input');
  const notice = get('chat-notice');
  const sessionKey = 'efeedback-last-chat';
  let reference = '';
  let thread = null;
  let messages = [];
  let busy = false;
  let displayed = '';

  const controls = [...dialog.querySelectorAll('button')].filter((button) => button.id !== 'close-chat');
  function render() {
    const transcript = thread?.messages || messages;
    const signature = JSON.stringify(transcript);
    if (signature !== displayed) {
      chat.render(get('chat-messages'), transcript);
      displayed = signature;
    }
    const hasAgent = thread?.messages.some((item) => item.role === 'agent');
    get('chat-mode').textContent = thread
      ? (hasAgent ? 'Conversation with Servicom' : 'Waiting for an agent') + ' · ' + thread.reference
      : 'Automatic answers from INEC FAQs. Ask for a human at any time.';
    get('faq-topics').hidden = Boolean(thread);
    get('request-agent').hidden = Boolean(thread);
  }

  function remember(id) {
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
      controls.forEach((button) => { button.disabled = false; });
      render();
    }
  }

  async function escalate(priority) {
    if (priority === 'urgent') {
      notice.textContent = 'If anyone is in immediate danger, seek help from local emergency services or nearby security personnel. Do not wait for a chat reply.';
    }
    thread = await chat.handoff({ reference, priority, messages });
    reference = thread.reference;
    remember(reference);
    const queued = chat.local
      ? 'Agent request saved. Chat is available in the admin tab of this browser.'
      : 'Your request is in the agent queue.';
    notice.textContent = priority === 'urgent' ? notice.textContent + ' ' + queued : queued;
  }

  async function submit(text, quickAnswer) {
    if (!text) return;
    notice.textContent = '';
    if (thread) {
      thread = await chat.send(reference, 'voter', text);
      return;
    }
    messages.push(chat.message('voter', text));
    if (faq.isUrgent(text) || faq.wantsAgent(text)) {
      render();
      await escalate(faq.isUrgent(text) ? 'urgent' : 'normal');
      return;
    }
    const answer = quickAnswer || faq.match(text);
    messages.push(answer
      ? chat.message('assistant', answer.text, answer.source)
      : chat.message('assistant', 'I couldn’t match this question to an INEC FAQ. You can try another wording or ask a human agent.'));
  }

  function open(id = '') {
    if (busy) return;
    if (id !== reference) {
      reference = id;
      thread = null;
      messages = [];
    }
    notice.textContent = '';
    if (!dialog.open) dialog.showModal();
    render();
    if (reference) run(async () => {
      thread = await chat.read(reference, 'voter');
      if (thread) remember(thread.reference);
    });
  }

  for (const entry of faq.entries) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.textContent = entry.title;
    button.onclick = () => run(() => submit(entry.title, entry));
    get('faq-topics').append(button);
    controls.push(button);
  }

  get('open-chat').onclick = () => {
    let recent = '';
    try { recent = sessionStorage.getItem(sessionKey) || ''; } catch { /* Open a new conversation. */ }
    open(reference || recent);
  };
  get('tracking-chat').onclick = (event) => {
    get('tracking').close();
    open(event.currentTarget.dataset.reference);
  };
  get('close-chat').onclick = () => dialog.close();
  get('request-agent').onclick = () => run(() => escalate('normal'));
  get('request-urgent').onclick = () => run(() => escalate('urgent'));
  get('voter-chat-form').onsubmit = (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    run(async () => {
      await submit(text);
      if (input.value.trim() === text) input.value = '';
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
    thread = null;
    messages = [];
    if (!dialog.open) dialog.showModal();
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
