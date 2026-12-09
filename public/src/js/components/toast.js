import { qs } from '../core/dom.js';

let hideTimer = null;

export const toast = {
  render() {
    return `
      <div id="toast" role="status" aria-live="polite" class="toast hidden">
        <i id="toast-icon-success" data-lucide="check-circle" class="toast-icon-success w-4 h-4"></i>
        <i id="toast-icon-error" data-lucide="alert-triangle" class="toast-icon-error w-4 h-4 hidden"></i>
        <span id="toast-msg">Ação concluída.</span>
      </div>
    `;
  },

  show(message, tone = 'success') {
    const element = qs('#toast');
    const messageElement = qs('#toast-msg');
    if (!element || !messageElement) return;

    messageElement.textContent = message;
    element.classList.remove('hidden');
    element.classList.add('flex');
    element.classList.toggle('toast-error', tone === 'error');

    qs('#toast-icon-success')?.classList.toggle('hidden', tone === 'error');
    qs('#toast-icon-error')?.classList.toggle('hidden', tone !== 'error');

    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      element.classList.add('hidden');
      element.classList.remove('flex');
    }, 4200);
  },
};
