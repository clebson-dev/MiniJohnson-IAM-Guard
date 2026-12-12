import { api } from './services/api.js';

const token = new URLSearchParams(window.location.search).get('token') || '';
const loading = document.getElementById('setup-loading');
const errorBox = document.getElementById('setup-error');
const errorMessage = document.getElementById('setup-error-message');
const content = document.getElementById('setup-content');
const accountsRoot = document.getElementById('setup-accounts');

function fail(message) {
  loading?.classList.add('hidden');
  content?.classList.add('hidden');
  errorBox?.classList.remove('hidden');
  if (errorMessage) errorMessage.textContent = message;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function accountCard(account) {
  const card = element('article', 'auth-card setup-account-card');

  const header = element('div', 'setup-account-head');
  const identity = element('div', 'min-w-0');
  identity.append(
    element('div', 'setup-account-name', account.name),
    element('div', 'setup-account-email', account.email),
  );
  const role = element('span', 'setup-account-role', account.roleLabel || account.role);
  header.append(identity, role);

  const qr = element('img', 'setup-qr');
  qr.src = account.qrDataUrl;
  qr.alt = `QR code do TOTP de ${account.email}`;
  qr.width = 180;
  qr.height = 180;

  const secretBox = element('div', 'alert alert-neutral');
  secretBox.appendChild(element('div', 'eyebrow', 'Segredo manual'));
  const secretRow = element('div', 'setup-secret-row');
  const secret = element('code', 'mono break-all text-xs', account.secret);
  const copy = element('button', 'btn btn-ghost btn-xs shrink-0', 'Copiar');
  copy.type = 'button';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(account.secret);
      copy.textContent = 'Copiado!';
    } catch {
      // Clipboard pode ser bloqueado; o segredo continua visível.
    }
  });
  secretRow.append(secret, copy);
  secretBox.append(secretRow);

  const hint = element('div', 'field-hint');
  hint.append(element('span', '', 'URI otpauth: '), element('span', 'mono break-all', account.uri));

  card.append(header, qr, secretBox, hint);
  return card;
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

    const warning = document.getElementById('setup-warning');
    if (warning) warning.textContent = data.warning;

    if (accountsRoot) {
      accountsRoot.innerHTML = '';
      for (const account of data.accounts || []) {
        accountsRoot.appendChild(accountCard(account));
      }
    }
  } catch (error) {
    fail(error.status === 404 ? 'Token inválido ou configuração indisponível.' : error.message);
  }
}

await load();
