import { api } from './services/api.js';

const token = new URLSearchParams(window.location.search).get('token') || '';
const loading = document.getElementById('setup-loading');
const errorBox = document.getElementById('setup-error');
const errorMessage = document.getElementById('setup-error-message');
const content = document.getElementById('setup-content');

function fail(message) {
  loading?.classList.add('hidden');
  content?.classList.add('hidden');
  errorBox?.classList.remove('hidden');
  if (errorMessage) errorMessage.textContent = message;
}

async function load() {
  if (!token) {
    fail('O link precisa incluir o token de configuração. Consulte o responsável pelo deploy.');
    return;
  }

  try {
    const data = await api.get(`/api/setup?token=${encodeURIComponent(token)}`);
    loading?.classList.add('hidden');
    content?.classList.remove('hidden');

    const qr = document.getElementById('setup-qr');
    if (qr) qr.src = data.qrDataUrl;
    const secret = document.getElementById('setup-secret');
    if (secret) secret.textContent = data.secret;
    const uri = document.getElementById('setup-uri');
    if (uri) uri.textContent = data.uri;
    const warning = document.getElementById('setup-warning');
    if (warning) warning.textContent = data.warning;

    const accounts = document.getElementById('setup-accounts');
    if (accounts) {
      accounts.innerHTML = data.accounts
        .map(
          (account) => `
            <div class="setup-account">
              <span class="truncate">${account.name} — ${account.email}</span>
              <span class="setup-account-role">${account.role}</span>
            </div>
          `,
        )
        .join('');
    }

    document.getElementById('copy-secret')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(data.secret);
        const button = document.getElementById('copy-secret');
        if (button) button.textContent = 'Copiado!';
      } catch {
        // Clipboard pode ser bloqueado; o segredo continua visível.
      }
    });
  } catch (error) {
    fail(error.status === 404 ? 'Token inválido ou configuração indisponível.' : error.message);
  }
}

await load();
if (typeof window.lucide?.createIcons === 'function') window.lucide.createIcons();
