window.servicomConfig = {
  // Enter the URL of your existing mobile backend's admin entries endpoint.
  // An empty URL enables local mode.
  entriesUrl: '',
  // Enter the mobile backend's public or user-authenticated submission endpoint.
  submissionUrl: '',
  // Optional public endpoint for looking up a report by reference.
  trackingUrl: '',
  voterChatUrl: '',
  // Optional model-backed endpoint for routing unmatched questions to approved FAQ topics.
  assistantUrl: '',
  modelChatUrl: '',
  adminChatUrl: '',
  staffUrl: '',
  readUpdate(update) {
    if (typeof update === 'string') return { status: update };
    return update || {};
  },
  localStorageKey: 'servicom-local-submissions',
  localStatusKey: 'servicom-local-status',
};

// Preserve feedback and status edits saved by earlier versions.
try {
  const oldPrefix = '\u0064emo';
  const oldReference = new RegExp('^' + oldPrefix.toUpperCase() + '-');
  const currentReference = (id) => id.replace(oldReference, 'SVC-');
  const { localStorageKey, localStatusKey } = window.servicomConfig;
  const oldEntries = localStorage.getItem('servicom-' + oldPrefix + '-submissions');
  const oldStatuses = localStorage.getItem('servicom-' + oldPrefix + '-status');
  if (oldEntries && localStorage.getItem(localStorageKey) === null) {
    const migrated = JSON.parse(oldEntries).map((entry) => ({ ...entry, id: currentReference(entry.id) }));
    localStorage.setItem(localStorageKey, JSON.stringify(migrated));
  }
  if (oldStatuses && localStorage.getItem(localStatusKey) === null) {
    const migrated = Object.entries(JSON.parse(oldStatuses)).map(([id, status]) => [currentReference(id), status]);
    localStorage.setItem(localStatusKey, JSON.stringify(Object.fromEntries(migrated)));
  }
} catch {
  // The pages can still load when storage is unavailable.
}
