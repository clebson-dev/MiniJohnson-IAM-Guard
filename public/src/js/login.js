import { api } from './services/api.js';

const nextParam = new URLSearchParams(window.location.search).get('next');
const next = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';

const form = document.getElementById('login-form');
const errorBox = document.getElementById('login-error');
const submit = document.getElementById('login-submit');
const emailInput = document.getElementById('login-email');
const passwordInput = document.getElementById('login-password');
const tokenInput = document.getElementById('login-token');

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

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideError();

  submit.disabled = true;
  submit.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Validando MFA...</span>';
  refreshIcons();

  try {
    await api.post('/api/auth/login', {
      email: emailInput.value.trim(),
      password: passwordInput.value,
      token: tokenInput.value.trim(),
    });
    window.location.replace(next);
  } catch (error) {
    showError(
      error.status === 401
        ? 'Credenciais inválidas ou código TOTP expirado. Verifique o horário do autenticador.'
        : error.message,
    );
    tokenInput.value = '';
    tokenInput.focus();
    submit.disabled = false;
    submit.innerHTML = '<i data-lucide="log-in" class="w-4 h-4"></i><span>Entrar com MFA</span>';
    refreshIcons();
  }
});

await redirectIfAuthenticated();
await loadDemoHints();
refreshIcons();
