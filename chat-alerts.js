'use strict';

window.eFeedbackChatAlerts = (() => {
  const Audio = window.AudioContext || window.webkitAudioContext;
  let audio;
  let queuedSound = false;
  const toasts = new Map();

  function chime() {
    if (!Audio) return;
    if (audio?.state !== 'running') {
      queuedSound = true;
      return;
    }
    const start = audio.currentTime;
    for (const [offset, pitch] of [[0, 659], [.11, 880]]) {
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.frequency.value = pitch;
      volume.gain.setValueAtTime(.075, start + offset);
      volume.gain.exponentialRampToValueAtTime(.001, start + offset + .15);
      note.connect(volume).connect(audio.destination);
      note.start(start + offset);
      note.stop(start + offset + .15);
    }
  }

  function unlock() {
    if (!Audio || audio?.state === 'running') return;
    try {
      audio ||= new Audio();
      audio.resume().then(() => {
        if (audio.state === 'running' && queuedSound) {
          queuedSound = false;
          chime();
        }
      }).catch(() => {});
    } catch { /* Visual alerts still work without audio. */ }
  }
  document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  document.addEventListener('keydown', unlock, { capture: true });

  function show({ key, title, detail, onOpen, dialog, sound = true, persistent = false }) {
    const existing = toasts.get(key);
    if (existing) existing();
    const parent = dialog?.open ? dialog : document.body;
    let region = parent.querySelector(':scope > .chat-toast-region');
    if (!region) {
      region = document.createElement('div');
      region.className = 'chat-toast-region';
      parent.append(region);
    }
    const box = document.createElement('div');
    box.className = 'chat-toast';
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'chat-toast-open';
    const heading = document.createElement('strong');
    heading.textContent = title;
    const description = document.createElement('span');
    description.textContent = detail;
    action.append(heading, description);
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'chat-toast-dismiss';
    dismiss.setAttribute('aria-label', 'Dismiss chat notification');
    dismiss.append(window.eFeedbackIcon('close'));
    const announcement = document.createElement('span');
    announcement.className = 'sr-only';
    announcement.setAttribute('role', 'status');
    let timer;
    function remove() {
      window.clearTimeout(timer);
      box.remove();
      dialog?.removeEventListener('close', moveToPage);
      if (!region.childElementCount) region.remove();
      toasts.delete(key);
    }
    function moveToPage() {
      if (!dialog.open && region.parentElement === dialog) document.body.append(region);
    }
    action.onclick = () => { remove(); onOpen(); };
    dismiss.onclick = remove;
    box.append(action, dismiss, announcement);
    region.prepend(box);
    announcement.textContent = title;
    if (dialog?.open) dialog.addEventListener('close', moveToPage);
    if (!persistent) timer = window.setTimeout(remove, 15000);
    toasts.set(key, remove);
    if (sound) chime();
  }

  return { show, chime, dismiss: (key) => toasts.get(key)?.() };
})();
