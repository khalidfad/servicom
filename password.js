'use strict';

(() => {
  const fields = new Map();
  for (const button of document.querySelectorAll('[data-password-toggle]')) {
    const input = document.getElementById(button.getAttribute('aria-controls'));
    function setVisible(visible) {
      input.type = visible ? 'text' : 'password';
      button.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
      button.classList.toggle('is-revealed', visible);
    }
    fields.set(input.id, setVisible);
    button.addEventListener('click', () => setVisible(input.type === 'password'));
    input.form.addEventListener('reset', () => setVisible(false));
  }
  window.eFeedbackHidePassword = (id) => fields.get(id)?.(false);
})();
