import { api } from './services/api.js';
import { getBranding, applyBranding, defaultBrandName } from './services/branding.js';

const nextParam = new URLSearchParams(window.location.search).get('next');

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
const next = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';

const errorBox = document.getElementById('login-error');
const credentialsForm = document.getElementById('credentials-form');
const mfaForm = document.getElementById('mfa-form');
const enrollForm = document.getElementById('enroll-form');
const recoveryPanel = document.getElementById('recovery-panel');

const emailInput = document.getElementById('login-email');
const passwordInput = document.getElementById('login-password');
const mfaInput = document.getElementById('login-token');
const enrollInput = document.getElementById('enroll-token');

const submitButton = document.getElementById('login-submit');
const verifyButton = document.getElementById('login-verify');
const enrollButton = document.getElementById('enroll-verify');

const mfaLabel = document.getElementById('mfa-label');
const mfaHint = document.getElementById('mfa-hint');
const recoveryToggle = document.getElementById('recovery-toggle');

let recoveryMode = false;

function refreshIcons() {
  if (typeof window.lucide?.createIcons === 'function') window.lucide.createIcons();
}

function showError(message) {
  if (!errorBox) return;
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
}

function hideError() {
  errorBox?.classList.add('hidden');
}

function setStep(step) {
  credentialsForm?.classList.toggle('hidden', step !== 'credentials');
  mfaForm?.classList.toggle('hidden', step !== 'mfa');
  enrollForm?.classList.toggle('hidden', step !== 'enroll');
  recoveryPanel?.classList.toggle('hidden', step !== 'recovery');
  hideError();
  if (step === 'mfa') mfaInput?.focus();
  if (step === 'enroll') enrollInput?.focus();
}

function setBusy(button, busy, label, icon) {
  if (!button) return;
  button.disabled = busy;
  button.innerHTML = busy
    ? '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Validando...</span>'
    : `<i data-lucide="${icon}" class="w-4 h-4"></i><span>${label}</span>`;
  refreshIcons();
}

function setRecoveryMode(enabled) {
  recoveryMode = enabled;
  if (!mfaInput || !mfaLabel || !mfaHint || !recoveryToggle) return;
  mfaInput.value = '';
  if (enabled) {
    mfaLabel.textContent = 'Código de recuperação';
    mfaHint.textContent = 'Informe um dos códigos exibidos no enrolment (formato XXXX-XXXX).';
    mfaInput.placeholder = 'XXXX-XXXX';
    mfaInput.maxLength = 9;
    mfaInput.inputMode = 'text';
    mfaInput.removeAttribute('pattern');
    mfaInput.classList.remove('tracking-[0.35em]');
    recoveryToggle.textContent = 'Usar código TOTP';
  } else {
    mfaLabel.textContent = 'Código TOTP (6 dígitos)';
    mfaHint.textContent = 'Abra o aplicativo autenticador e informe o código atual.';
    mfaInput.placeholder = '000000';
    mfaInput.maxLength = 6;
    mfaInput.inputMode = 'numeric';
    mfaInput.setAttribute('pattern', '[0-9]{6}');
    mfaInput.classList.add('tracking-[0.35em]');
    recoveryToggle.textContent = 'Usar código de recuperação';
  }
  mfaInput.focus();
}

function renderRecoveryCodes(codes) {
  const list = document.getElementById('recovery-codes');
  if (!list) return;
  list.innerHTML = '';
  for (const code of codes) {
    const item = document.createElement('li');
    item.className = 'login-recovery-code';
    item.textContent = code;
    list.appendChild(item);
  }
  document.getElementById('recovery-continue')?.setAttribute('href', next);
}

async function redirectIfAuthenticated() {
  try {
    const session = await api.get('/api/auth/session');
    if (session?.user) {
      window.location.replace(next);
      return true;
    }
  } catch {
    // Sem sessão: segue para o formulário.
  }
  return false;
}

async function loadDemoHints() {
  try {
    const config = await api.get('/api/config');
    if (!config.demoHints) return;

    const hints = document.getElementById('demo-hints');
    const password = document.getElementById('demo-password');
    const list = document.getElementById('demo-accounts');
    if (!hints || !list) return;

    hints.classList.remove('hidden');
    if (password) password.textContent = config.demoPassword || '—';

    list.innerHTML = '';
    for (const account of config.demoAccounts || []) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'login-demo-account';
      const left = document.createElement('span');
      left.className = 'truncate min-w-0';
      left.textContent = `${account.name} — ${account.email}`;
      const right = document.createElement('span');
      right.className = 'account-role';
      right.textContent = account.roleLabel || account.role;
      button.append(left, right);
      button.addEventListener('click', () => {
        emailInput.value = account.email;
        passwordInput.focus();
      });
      list.appendChild(button);
    }
  } catch {
    // Dicas são opcionais.
  }
}

document.getElementById('toggle-password')?.addEventListener('click', () => {
  const isPassword = passwordInput.type === 'password';
  passwordInput.type = isPassword ? 'text' : 'password';
  refreshIcons();
});

credentialsForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideError();

  setBusy(submitButton, true, 'Continuar', 'log-in');
  try {
    const data = await api.post('/api/auth/login', {
      email: emailInput.value.trim(),
      password: passwordInput.value,
    });

    const email = data.email || emailInput.value.trim();
    if (data.status === 'enrollment_required') {
      document.getElementById('enroll-email').textContent = email;
      document.getElementById('enroll-qr').src = data.enrollment.qrDataUrl;
      document.getElementById('enroll-secret').textContent = data.enrollment.secret;
      document.getElementById('enroll-token').value = '';
      setStep('enroll');
    } else {
      document.getElementById('mfa-email').textContent = email;
      setRecoveryMode(false);
      setStep('mfa');
    }
  } catch (error) {
    showError(
      error.status === 401 ? 'E-mail ou senha inválidos.' : error.message,
    );
    passwordInput.focus();
    passwordInput.select();
  } finally {
    setBusy(submitButton, false, 'Continuar', 'log-in');
  }
});

mfaForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideError();

  setBusy(verifyButton, true, 'Entrar com MFA', 'shield-check');
  try {
    await api.post('/api/auth/login/totp', { token: mfaInput.value.trim() });
    window.location.replace(next);
  } catch (error) {
    if (
      error.code === 'MFA_CHALLENGE_EXPIRED' ||
      error.code === 'ENROLLMENT_REQUIRED' ||
      error.code === 'MFA_TOO_MANY_ATTEMPTS'
    ) {
      setStep('credentials');
      showError(error.message);
      passwordInput.focus();
    } else {
      showError(
        error.status === 401
          ? 'Código inválido ou expirado. Gere um novo código e tente novamente.'
          : error.message,
      );
      mfaInput.value = '';
      mfaInput.focus();
    }
  } finally {
    setBusy(verifyButton, false, 'Entrar com MFA', 'shield-check');
  }
});

enrollForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideError();

  setBusy(enrollButton, true, 'Ativar MFA', 'shield-check');
  try {
    const data = await api.post('/api/auth/enroll/verify', { token: enrollInput.value.trim() });
    renderRecoveryCodes(data.recoveryCodes || []);
    setStep('recovery');
  } catch (error) {
    if (error.code === 'MFA_CHALLENGE_EXPIRED' || error.code === 'MFA_TOO_MANY_ATTEMPTS') {
      setStep('credentials');
      showError(error.message);
      passwordInput.focus();
    } else {
      showError(error.message);
      enrollInput.value = '';
      enrollInput.focus();
    }
  } finally {
    setBusy(enrollButton, false, 'Ativar MFA', 'shield-check');
  }
});

recoveryToggle?.addEventListener('click', () => {
  setRecoveryMode(!recoveryMode);
});

document.getElementById('login-back')?.addEventListener('click', () => {
  setStep('credentials');
  passwordInput.focus();
});

document.getElementById('enroll-back')?.addEventListener('click', () => {
  setStep('credentials');
  passwordInput.focus();
});

document.getElementById('copy-enroll-secret')?.addEventListener('click', async () => {
  const secret = document.getElementById('enroll-secret')?.textContent ?? '';
  try {
    await navigator.clipboard.writeText(secret);
    const button = document.getElementById('copy-enroll-secret');
    if (button) button.textContent = 'Copiado!';
  } catch {
    // Clipboard pode ser bloqueado; o segredo continua visível.
  }
});

await redirectIfAuthenticated();
await loadDemoHints();
refreshIcons();
