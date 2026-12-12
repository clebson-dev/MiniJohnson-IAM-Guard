import { api } from './services/api.js';
import { refreshIcons } from './core/icons.js';
import { getBranding, applyBranding, defaultBrandName } from './services/branding.js';

const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));

(async function applyPageBranding() {
  try {
    const branding = await getBranding();
    applyBranding(branding);
    const nameEl = document.querySelector('.brand-name');
    const markEl = document.querySelector('.brand-mark');
    if (branding?.displayName && nameEl) nameEl.textContent = branding.displayName;
    else if (nameEl) nameEl.textContent = defaultBrandName();
    if (branding?.displayName && markEl) markEl.textContent = branding.displayName.charAt(0);
    else if (markEl) markEl.textContent = defaultBrandName().charAt(0);
  } catch {
    // Sem marca customizada: usa padrão de fábrica.
  }
})();
const queryParams = new URLSearchParams(window.location.search);
const token = hashParams.get('token') || queryParams.get('token') || '';

// Remove o token da barra de endereço/histórico assim que ele é lido.
if (window.location.hash || window.location.search) {
  window.history.replaceState(null, '', window.location.pathname);
}

const loading = document.getElementById('enroll-loading');
const errorBox = document.getElementById('enroll-error');
const errorMessage = document.getElementById('enroll-error-message');
const passwordForm = document.getElementById('enroll-password-form');
const passwordInput = document.getElementById('enroll-password');
const passwordError = document.getElementById('enroll-password-error');
const passwordButton = document.getElementById('enroll-password-submit');
const qrForm = document.getElementById('enroll-qr-form');
const qrError = document.getElementById('enroll-qr-error');
const codeInput = document.getElementById('enroll-code');
const verifyButton = document.getElementById('enroll-verify');
const recoveryPanel = document.getElementById('enroll-recovery-panel');
const recoveryCodesList = document.getElementById('enroll-recovery-codes');

let recoveryCodes = [];

function formatDateTime(value) {
  if (!value) return 'poucos minutos';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'poucos minutos';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function showStep(step) {
  loading?.classList.add('hidden');
  passwordForm?.classList.toggle('hidden', step !== 'password');
  qrForm?.classList.toggle('hidden', step !== 'qr');
  recoveryPanel?.classList.toggle('hidden', step !== 'recovery');
  errorBox?.classList.add('hidden');
  refreshIcons();
}

function fail(message) {
  loading?.classList.add('hidden');
  passwordForm?.classList.add('hidden');
  qrForm?.classList.add('hidden');
  recoveryPanel?.classList.add('hidden');
  errorBox?.classList.remove('hidden');
  if (errorMessage) errorMessage.textContent = message;
}

function showError(element, message) {
  if (!element) return;
  element.textContent = message;
  element.classList.remove('hidden');
}

function hideError(element) {
  element?.classList.add('hidden');
}

function setBusy(button, busy, idleLabel, icon) {
  if (!button) return;
  button.disabled = busy;
  button.classList.toggle('opacity-60', busy);
  button.innerHTML = busy
    ? '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Aguarde...</span>'
    : `<i data-lucide="${icon}" class="w-4 h-4"></i><span>${idleLabel}</span>`;
  refreshIcons();
}

async function inspect() {
  if (!token) {
    fail('O link está incompleto. Solicite um novo link ao administrador.');
    return;
  }

  try {
    const data = await api.post('/api/enrollment/inspect', { token });
    document.getElementById('enroll-account').textContent = data.emailMasked || 'conta protegida';
    document.getElementById('enroll-expiry').textContent = formatDateTime(data.expiresAt);
    showStep('password');
    passwordInput?.focus();
  } catch (error) {
    fail(
      error.status === 404
        ? 'Link inválido, expirado ou já utilizado. Solicite um novo link ao administrador.'
        : error.message,
    );
  }
}

passwordForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideError(passwordError);
  setBusy(passwordButton, true, 'Continuar', 'key-round');

  try {
    const data = await api.post('/api/enrollment/start', {
      token,
      password: passwordInput.value,
    });

    document.getElementById('enroll-qr-email').textContent = data.email || 'sua conta';
    document.getElementById('enroll-qr').src = data.enrollment.qrDataUrl;
    document.getElementById('enroll-secret').textContent = data.enrollment.secret;
    codeInput.value = '';
    passwordInput.value = '';
    showStep('qr');
    codeInput.focus();
  } catch (error) {
    if (error.status === 401) {
      showError(passwordError, 'Senha incorreta. Confira e tente novamente.');
      passwordInput.focus();
      passwordInput.select();
    } else if (error.status === 404 || error.status === 429) {
      fail(error.message);
    } else {
      showError(passwordError, error.message);
    }
  } finally {
    setBusy(passwordButton, false, 'Continuar', 'key-round');
  }
});

qrForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideError(qrError);
  setBusy(verifyButton, true, 'Ativar autenticador', 'shield-check');

  try {
    const data = await api.post('/api/enrollment/verify', {
      token,
      code: codeInput.value.trim(),
    });

    recoveryCodes = data.recoveryCodes || [];
    if (recoveryCodesList) {
      recoveryCodesList.innerHTML = '';
      for (const code of recoveryCodes) {
        const item = document.createElement('li');
        item.textContent = code;
        recoveryCodesList.appendChild(item);
      }
    }
    showStep('recovery');
    document.getElementById('enroll-copy-codes')?.focus();
  } catch (error) {
    if (error.code === 'ENROLLMENT_PASSWORD_REQUIRED') {
      showStep('password');
      showError(passwordError, 'Confirme sua senha novamente para continuar.');
      passwordInput.focus();
    } else if (error.status === 404 || error.status === 429) {
      fail(error.message);
    } else {
      showError(qrError, 'Código inválido ou expirado. Gere um novo código e tente novamente.');
      codeInput.value = '';
      codeInput.focus();
    }
  } finally {
    setBusy(verifyButton, false, 'Ativar autenticador', 'shield-check');
  }
});

document.getElementById('enroll-back')?.addEventListener('click', () => {
  hideError(qrError);
  showStep('password');
  passwordInput.focus();
});

document.getElementById('enroll-copy-secret')?.addEventListener('click', async (event) => {
  const secret = document.getElementById('enroll-secret')?.textContent || '';
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(secret);
    button.textContent = 'Copiado!';
    setTimeout(() => {
      button.textContent = 'Copiar';
    }, 2000);
  } catch {
    // O segredo continua visível para cópia manual.
  }
});

document.getElementById('enroll-copy-codes')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(recoveryCodes.join('\n'));
    button.textContent = 'Códigos copiados!';
    setTimeout(() => {
      button.textContent = 'Copiar códigos';
    }, 2000);
  } catch {
    // A lista continua visível para cópia manual.
  }
});

await inspect();
